/* 本地可编辑数据层：项目 / 任务 / 状态 / 统计。数据存 localStorage，附件存 IndexedDB。 */
(function(){
  const KEY='pm_workbench_v1';
  let STORAGE=null, STORAGE_MODE='memory';
  try{ localStorage.setItem('__pm_test__','1'); localStorage.removeItem('__pm_test__'); STORAGE=localStorage; STORAGE_MODE='local'; }
  catch(e){
    try{ sessionStorage.setItem('__pm_test__','1'); sessionStorage.removeItem('__pm_test__'); STORAGE=sessionStorage; STORAGE_MODE='session'; }catch(e2){}
  }
  let MEM_DB=null;
  window.PM_STORAGE=STORAGE;
  const BACKUP_KEY='pm_last_backup';
  function markBackup(){ try{ if(STORAGE) STORAGE.setItem(BACKUP_KEY,String(Date.now())); }catch(e){} }
  function lastBackup(){ try{ return STORAGE?Number(STORAGE.getItem(BACKUP_KEY)||0):0; }catch(e){ return 0; } }
  const readRaw=()=>{ if(STORAGE) return STORAGE.getItem(KEY); if(window.name&&window.name.indexOf('PMDB:')===0) return window.name.slice(5); return MEM_DB; };
  const writeRaw=v=>{ if(STORAGE){ STORAGE.setItem(KEY,v); return; } MEM_DB=v; try{ window.name='PMDB:'+v; }catch(e){} };
  function showStorageBanner(msg){
    if(document.getElementById('pm-storage-banner')){
      if(msg) document.getElementById('pm-storage-banner-msg').textContent=msg;
      return;
    }
    const d=document.createElement('div'); d.id='pm-storage-banner';
    d.style.cssText='position:relative;z-index:300;background:#FEF3C7;color:#78350F;border-bottom:1px solid #FDE68A;padding:8px 14px;font-size:12px;line-height:1.55;display:flex;gap:12px;align-items:center;flex-wrap:wrap;font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif';
    d.innerHTML=`<b>存储受限：</b><span id="pm-storage-banner-msg">${msg||''}</span><button id="pm-storage-exp" style="border:1px solid #F59E0B;background:#fff;color:#92400E;border-radius:6px;padding:3px 9px;font-size:11px;cursor:pointer">导出当前项目 JSON</button>`;
    document.body.insertBefore(d,document.body.firstChild);
    d.querySelector('#pm-storage-exp').onclick=()=>{
      const p=window.Store.current(); const data=window.Store.exportProject(p.id);
      const b=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
      const a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download=(p.name||'项目')+'_项目数据.json'; a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1200);
    };
  }
  // 浅拷贝保留 data/plan.js 的初始数据；setGlobal 会原地更新 window.PM，
  // 这样 common.js / 页面里持有的 PM 引用始终是最新数据（撤销、原地更新都依赖这一点）。
  const SEED=window.PM?{...window.PM}:null;
  const TPL=window.TEMPLATE;            // data/template.js 的标准模板
  // 仅自定义工作台（非项目工作）使用的阶段；标准项目不显示
  const NONPROJECT_STAGE={id:'N0',name:'非项目工作',short:'非项目',type:'custom',order:99,color:'#2F7D78',
    purpose:'制度建设、研究学习、供方管理、汇报材料、临时交办等非项目工作'};
  const stagesFor=p=>(p&&p.kind==='custom')?[NONPROJECT_STAGE]:(SEED.stages||[]);

  /* ---------- 模板库：内置 curated + 自定义/覆盖（localStorage + 服务器 JSON） ---------- */
  const TPL_STORE_KEY='pm_tpl_custom_v1';
  function loadTplStore(){
    let remote=null;
    if(false){
      try{
        const xhr=new XMLHttpRequest(); xhr.open('GET','/api/templates_custom',false); xhr.send(null);
        if(xhr.status===200) remote=JSON.parse(xhr.responseText);
      }catch(e){}
    }
    let local=null; try{ local=JSON.parse(localStorage.getItem(TPL_STORE_KEY)||'null'); }catch(e){}
    let store=remote||local||{custom:[],overrides:{}};
    if(remote&&local){
      // 两边都有时合并，避免从 file:// 切到服务器后丢自定义条目
      const map=new Map([...(remote.custom||[]),...(local.custom||[])].map(x=>[x.id,x]));
      store={custom:[...map.values()],overrides:{...(remote.overrides||{}),...(local.overrides||{})}};
    }
    if(!Array.isArray(store.custom)) store.custom=[];
    if(!store.overrides||typeof store.overrides!=='object') store.overrides={};
    try{ localStorage.setItem(TPL_STORE_KEY,JSON.stringify(store)); }catch(e){}
    return store;
  }
  let TPL_STORE=loadTplStore();
  function applyTemplateStore(store){
    const lib=window.TPL; if(!lib||!Array.isArray(lib.curated)) return;
    if(!lib._baseCurated) lib._baseCurated=lib.curated.slice();
    if(!lib._baseFiles&&Array.isArray(lib.files)) lib._baseFiles=lib.files.slice();
    if(!lib._baseFolders&&Array.isArray(lib.folders)) lib._baseFolders=lib.folders.slice();
    if(!lib._baseCounts&&lib.counts) lib._baseCounts={...lib.counts};
    const ov=store.overrides||{}, custom=store.custom||[];
    const merged=[];
    lib._baseCurated.forEach(t=>{
      const o=ov[t.id];
      if(o&&o.hidden) return;
      merged.push(o?{...t,...o,id:t.id,source:t.source||'builtin',overridden:true}:{...t,source:t.source||'builtin'});
    });
    custom.forEach(t=>{ if(!t.hidden) merged.push({...t,source:'custom'}); });
    lib.curated=merged;
    if(Array.isArray(lib._baseFiles)){
      const customFiles=custom.map(t=>({...t,folder:'自定义模板',mtime:String(t.createdAt||'').slice(0,10),source:'custom',isTemplate:true}));
      lib.files=lib._baseFiles.concat(customFiles);
    }
    if(Array.isArray(lib._baseFolders)){
      lib.folders=lib._baseFolders.concat(custom.length?[{name:'自定义模板',category:'自定义'}]:[]);
    }
    if(lib.counts&&lib._baseCounts){
      lib.counts.curated=merged.length;
      lib.counts.all=(lib._baseCounts.all||0)+custom.length;
      lib.counts.templates=(lib._baseCounts.templates||0)+custom.filter(t=>['模板','制度','清单','指引'].includes(t.kind)).length;
    }
  }
  function saveTplStore(){
    try{ localStorage.setItem(TPL_STORE_KEY,JSON.stringify(TPL_STORE)); }catch(e){}
    if(false){
      try{ fetch('/api/templates_custom',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(TPL_STORE),keepalive:true}); }catch(e){}
    }
  }
  const tplUid=()=>'C_'+Math.random().toString(36).slice(2,8)+Date.now().toString(36).slice(-4);
  window.TemplateStore={
    store:()=>TPL_STORE,
    refresh(){ TPL_STORE=loadTplStore(); applyTemplateStore(TPL_STORE); return TPL_STORE; },
    add(fields){
      const t={id:tplUid(),label:fields.label||'未命名模板',tag:fields.tag||'自定义',kind:fields.kind||'模板',
        path:fields.path||'',name:fields.name||'',ext:fields.ext||'',sizeText:fields.sizeText||'',
        createdAt:new Date().toISOString(),source:'custom'};
      TPL_STORE.custom.push(t); applyTemplateStore(TPL_STORE); saveTplStore(); return t;
    },
    update(id,patch){
      const custom=TPL_STORE.custom.find(x=>x.id===id);
      if(custom) Object.assign(custom,patch);
      else TPL_STORE.overrides[id]={...(TPL_STORE.overrides[id]||{}),...patch};
      applyTemplateStore(TPL_STORE); saveTplStore();
    },
    remove(id,hard){
      const i=TPL_STORE.custom.findIndex(x=>x.id===id);
      if(i>=0) TPL_STORE.custom.splice(i,1);
      else if(hard) delete TPL_STORE.overrides[id];
      else TPL_STORE.overrides[id]={...(TPL_STORE.overrides[id]||{}),hidden:true};
      applyTemplateStore(TPL_STORE); saveTplStore();
      try{ if(window.Store&&window.Store.removeTemplateFromTasks) window.Store.removeTemplateFromTasks(id); }catch(e){}
    },
    restore(id){
      const o=TPL_STORE.overrides[id];
      if(o){ const {hidden,...rest}=o; if(Object.keys(rest).length) TPL_STORE.overrides[id]=rest; else delete TPL_STORE.overrides[id]; }
      applyTemplateStore(TPL_STORE); saveTplStore();
    },
    exportJSON(){ return JSON.parse(JSON.stringify(TPL_STORE)); },
    importJSON(obj){
      if(!obj||typeof obj!=='object'||!Array.isArray(obj.custom)||typeof obj.overrides!=='object') throw new Error('模板库文件格式不正确');
      TPL_STORE={custom:obj.custom,overrides:obj.overrides};
      applyTemplateStore(TPL_STORE); saveTplStore();
    }
  };
  applyTemplateStore(TPL_STORE);
  try{ window.addEventListener('storage',e=>{ if(e.key===TPL_STORE_KEY){ TPL_STORE=loadTplStore(); applyTemplateStore(TPL_STORE); } }); }catch(e){}

  if(!SEED) return;

  // 专业口径：设计专业 + 职能专业；展示/招采/报建/销售不再作为专业，分别归入营销/成本/开发
  const DISCIPLINES=["建筑","结构","水暖","电气","园林","室内","精装","设备","工程","开发","营销","客关","成本","勘察","市政","全专业"];
  const DEPARTMENTS=["项目部","项目管理部/产品组","项目管理部/工程客关组","项目管理部/生产支持组","营销管理部"];
  const TRACK_DEPT={"建筑":"项目管理部/产品组","结构":"项目管理部/产品组","机电":"项目管理部/产品组","园林":"项目管理部/产品组","精装":"项目管理部/产品组","报建":"项目管理部/生产支持组","招采":"项目管理部/生产支持组","展示":"营销管理部","销售":"营销管理部","勘察":"项目管理部/产品组","市政":"项目管理部/产品组","综合":"项目管理部/产品组","专项":"项目管理部/产品组"};
  // 示例项目表里的通用补充（项目专属的楼号/日期备注不并入模板，避免混项目）
  const SUPPLEMENT={
    remark:{
      "1.7":"考核时间为定位前3天，方案比选形成会议纪要会签，明确下一步方向",
      "1.8":"考核时间为定位前3天",
      "9.5":"需确定施工单位"
    },
    statusNote:{
      "7.1":"总包牵头，技术配合审核",
      "8.2":"营销牵头",
      "8.9":"开发牵头",
      "11.1":"这几项工程开发牵头对接市政及政府部门，前置条件对图纸影响比较大，时间暂时无法确定。"
    },
    rename:{
      "3.8":["通过最终规划审批确定会","通过最终规划审批确定会（含城市设计）"],
      "9.6":["完成新风系统方案会签","完成新风、空调系统方案会签"]
    }
  };
  // 10 条代表性任务：检查表 + 红线 + 历史案例（案例为行业常见情形示意，可替换为项目真实案例）
  const DEEP={
    "1.2":{
      checklist:["上位规划/控规指标：容积率、密度、绿地率、限高、退界逐项对照","定位报告/产品线标准/客群画像与户型配比一致","成本限额：钢筋、混凝土、窗墙比、墙地比、车位、精装标准","设计范围与界面：红线内外、地库、人防、园林、精装、市政接驳","成果清单、设计深度、报建/交付标准、时间节点","前置条件：地勘、文勘、管线、日照、周边道路标高","风险清单、责任矩阵、会签栏齐全"],
      redlines:["未取得规划条件/红线图，不得锁定方案指标","任务书未明确成本限额和产品线标准，不得启动方案设计","地下管线/文勘未探明，不得进行总图定位和基坑设计"],
      cases:["某项目未核实用地红线与周边道路标高，总图退界不足，报建退回重做（示意）","某项目任务书未锁精装标准，方案反复修改，后续成本超限（示意）","某项目未做日照预判，报建阶段调整楼栋排布（示意）"]
    },
    "3.8":{
      checklist:["报建图、蓝审图、建规证数据三者一致（面积/户数/车位/配套/公摊）","总图、单体、立面、配套、人防、园林报建图完整","规划指标复核表：容积率、密度、绿地率、限高、退界、车位、日照","消防/人防/园林/市政专项意见闭环","规划局意见书面化、会议纪要会签","报建版图纸与模型/文本同版"],
      redlines:["指标未复核一致，不得上会","专项意见未闭环，不得报批","报建版与后续施工图版本不一致，不得下发"],
      cases:["某项目总图与单体面积口径不一致，规划核验整改（示意）","某项目人防分区调整未同步报建图，报批退回（示意）","某项目车位/配套口径变化未更新文本，审批会重开（示意）"]
    },
    "4.10":{
      checklist:["输入依据：方案定案/扩初/报建图/地勘/限额/产品线标准","强条、构造、节点、材料、设备参数、预留预埋","建筑-结构-机电-精装-园林-幕墙接口交圈","图审/内审/第三方精审/BIM碰撞问题闭环","送审版、锁定版、下发版编号清晰","各专业会签、跨条线会签齐全"],
      redlines:["未完成四图核对，不得送审","强条/消防/人防问题未闭环，不得送审","版本号/出图章/会签不全，不得下发"],
      cases:["某项目机电管综与结构梁冲突，施工阶段大量返工（示意）","某项目送审版未更新建筑条件，结构图滞后（示意）","某项目图签版本混乱，现场用错版（示意）"]
    },
    "4.11":{
      checklist:["施工图强条/错漏碰缺/与报建图蓝审图一致（四图核对第一阶段）","消防：防火分区、疏散距离、登高面、消防水源、联动","人防：防护单元、口部、平战转换、面积核减","节能/绿建：围护结构、能耗、星级、材料","审查意见逐条回复、复审/备案","审查合格书/备案表归档"],
      redlines:["消防/人防强条未通过，不得开工","审查意见未闭环，不得进入下一阶段","备案版本与现场施工版本必须一致"],
      cases:["某项目消防登高面被景观占用，验收整改（示意）","某项目人防口部与车位冲突，返工（示意）","某项目节能材料变更未重新备案，验收受阻（示意）"]
    },
    "4.15":{
      checklist:["建筑/结构/机电/精装/园林/幕墙全专业版本统一","图审意见/内审意见/BIM碰撞/四图核对闭环","六条线会签齐全，意见逐条闭环","锁定版与招标图/合同附图/施工版一致","变更预留机制与版本台账"],
      redlines:["未完成六条线会签，不得锁定","图审/内审问题未闭环，不得锁定","锁定后变更必须走变更审批，不得口头改图"],
      cases:["某项目锁定版后仍改图，招标清单与图纸不一致（示意）","某项目幕墙/精装接口未会签，现场收口返工（示意）","某项目锁定版未同步园林，展示区效果偏差（示意）"]
    },
    "8.7":{
      checklist:["合同附图：户型/公摊/交付标准/装修配置","与报建图/施工图/样板间/销售物料一致","会签：营销/技术/客关/法务","不利因素/红线内外/赠送面积口径","合同附图版本与网签版本一致"],
      redlines:["合同附图与交付标准不一致，不得发布","未经客关/法务会签，不得对外","赠送/改造承诺不得超出报建范围"],
      cases:["某项目合同附图与样板间不一致，交付群诉（示意）","某项目赠送面积口径不清，网签纠纷（示意）","某项目不利因素未披露，客诉（示意）"]
    },
    "10.1":{
      checklist:["技术条件：参数、品牌、档次、接口、供货范围、验收标准","图纸：招标图、技术规格书、工程量清单、界面划分","限额：与目标成本、产品线标准、集采价格匹配","井道/机房/预留/荷载/电源/消防联动","供货周期、安装、调试、验收节点"],
      redlines:["井道尺寸/荷载未确认，不得定标","技术条件未会签，不得发招标文件","品牌档次不得低于产品线/集采要求"],
      cases:["某项目电梯井道尺寸偏差，招标后土建返工（示意）","某项目电梯品牌降档，交付标准争议（示意）","某项目供货周期未锁定，交付节点延误（示意）"]
    },
    "13.5":{
      checklist:["选址：红线内/外、临时/永久、报建合规","功能：展示/洽谈/办公/样板间/后勤","立面：形象/材质/夜景/广告位","结构/机电/消防/无障碍/疏散","与展示区园林/软装/标识/运营交接","拆除/恢复/临建手续"],
      redlines:["红线外/临建未报批，不得施工","消防疏散/结构安全不满足，不得开放","与后期永久建筑冲突未解决，不得定版"],
      cases:["某项目售楼部压红线，开放前整改（示意）","某项目售楼部消防疏散不足，验收整改（示意）","某项目售楼部与地库出入口冲突，后期拆改（示意）"]
    },
    "14.6":{
      checklist:["实体条件：结构改造/荷载/机电预留","方案：户型/风格/材料/点位","与交付标准/合同附图一致","材料样板/封样/编号/色差","精装与土建/机电/园林/门窗收口","施工顺序/成品保护/开放节点"],
      redlines:["材料未封样，不得批量下单","与交付标准/合同附图不一致，不得施工","结构改造未复核荷载，不得开工"],
      cases:["某项目样板间材料未封样，批量色差返工（示意）","某项目样板间与交付标准不一致，交付争议（示意）","某项目样板间改造未复核荷载，加固返工（示意）"]
    },
    "12.1":{
      checklist:["变更分类：I类设计优化/II类外部需求/其他","原因：设计缺陷、现场条件、需求调整、客户风险","影响：成本、工期、交付、已售客户","现场与图纸一致性、变更闭环","责任界定与索赔/反索赔依据","台账/照片/会议纪要归档"],
      redlines:["未走变更审批，不得现场实施","影响已售客户/交付标准的变更不得隐瞒","变更未闭环，不得进入下一道工序"],
      cases:["某项目现场擅自变更未走审批，结算争议（示意）","某项目设计缺陷变更未及时通知营销，交付投诉（示意）","某项目变更台账缺失，成本超支无法追溯（示意）"]
    }
  };
  const uniq=a=>Array.from(new Set((a||[]).map(x=>String(x||'').trim()).filter(Boolean)));
  function parseDiscRaw(raw){
    const s=String(raw||'').replace(/\s+/g,'');
    if(!s) return [];
    if(/各专业|全专业/.test(s)) return ["全专业"];
    const out=[];
    if(/建筑|建组/.test(s)) out.push("建筑");
    if(/结构/.test(s)) out.push("结构");
    if(/水暖|水工/.test(s)) out.push("水暖");
    if(/电气|强电|弱电|水暖电/.test(s)) out.push("电气");
    if(/园林|景观/.test(s)) out.push("园林");
    if(/室内/.test(s)) out.push("室内");
    if(/精装/.test(s)) out.push("精装");
    if(/设备|空调|暖通/.test(s)) out.push("设备");
    if(/勘察|地勘/.test(s)) out.push("勘察");
    if(/市政/.test(s)) out.push("市政");
    if(/开发/.test(s)) out.push("开发");
    if(/工程/.test(s)) out.push("工程");
    if(/营销|销售/.test(s)) out.push("营销");
    if(/客关|客服|交付|物业/.test(s)) out.push("客关");
    if(/成本|造价|招采|采购|招标/.test(s)) out.push("成本");
    return uniq(out).filter(d=>DISCIPLINES.includes(d));
  }
  function deriveDisc(t){
    const out=parseDiscRaw(t.discipline);
    if(out.includes("全专业")) return out;
    const add=x=>{ if(DISCIPLINES.includes(x)&&!out.includes(x)) out.push(x); };
    const tr=t.track||"", n=String(t.name||"");
    if(tr==="报建") add("开发");
    if(tr==="招采") add("成本");
    if(tr==="展示"||tr==="销售") add("营销");
    if(tr==="勘察") add("勘察");
    if(tr==="市政") add("市政");
    if(/报建|报批|报审|许可|审批|备案|规划局|建工证|施工证|拿地|交地|土地|用地|红线/.test(n)) add("开发");
    if(/招采|招标|定标|采购|合同|限额|造价|成本|预算|结算/.test(n)) add("成本");
    if(/展示|销售|售楼|样板|沙盘|户型图|案场|软装|摆场|合同贴图|定位|产品策划|定位报告|预售|开盘/.test(n)) add("营销");
    if(/交付|物业|前介|客关|客服|维修|投诉|一房五验|使用说明书/.test(n)) add("客关");
    if(/现场|巡查|开工|桩基施工|基坑|主体施工|封顶|竣工|工程验收|工程变更|施工配合|施工交底|工程策划|工程管理/.test(n)) add("工程");
    if(!out.length) out.push("全专业");
    return uniq(out);
  }
  function deriveDepts(discs){
    const out=[], d=new Set(discs||[]);
    if(["全专业","建筑","结构","水暖","电气","园林","室内","精装","设备","勘察","市政"].some(x=>d.has(x))) out.push("项目管理部/产品组");
    if(d.has("工程")) out.push("项目部","项目管理部/工程客关组");
    if(d.has("客关")) out.push("项目管理部/工程客关组");
    if(d.has("开发")||d.has("成本")) out.push("项目管理部/生产支持组");
    if(d.has("营销")) out.push("营销管理部");
    if(!out.length) out.push("项目管理部/产品组");
    return uniq(out);
  }
  const LABEL={done:"已完成",delayed:"延期完成",ongoing:"进行中",notstarted:"未开始",overdue:"已到期未报",na:"不适用",unscheduled:"待排期"};
  const todayISO=()=>new Date().toISOString().slice(0,10);
  const uid=p=>p+Math.random().toString(36).slice(2,8)+Date.now().toString(36).slice(-4);
  const D=s=>{if(!s)return null;const [y,m,d]=String(s).slice(0,10).split('-').map(Number);return new Date(Date.UTC(y,m-1,d));};
  const addDays=(s,n)=>{if(!s)return null;const d=new Date(D(s).getTime()+n*86400000);return d.toISOString().slice(0,10);};
  const calcEnd=(start,duration)=>{ if(!start||duration===''||duration==null) return null; const n=Number(duration); if(!Number.isFinite(n)||n<0) return null; return addDays(start,n); };
  const diffDays=(a,b)=>{if(!a||!b)return null;return Math.round((D(b)-D(a))/86400000);};
  const defaultDept=track=>TRACK_DEPT[track]||"项目管理部/产品组";
  function renumber(p){ p.tasks.forEach((t,i)=>{ t.order=i+1; t.seq=String(i+1); }); }
  function migrate(p){
    p.tasks.sort((a,b)=>(a.row||1e9)-(b.row||1e9)||(a.order||0)-(b.order||0));
    p.tasks.forEach((t,i)=>{
      if(t.legacySeq===undefined) t.legacySeq=t.seq||"";
      t.order=i+1; t.seq=String(i+1);
    });
  }

  function statusFor(t,today){
    if(t.statusManual && t.status) return t.status;
    if(t.na) return "na";
    if(t.actual){
      if(t.end){const late=diffDays(t.end,t.actual); if(late>7) return "delayed";}
      return "done";
    }
    if(t.actualText && String(t.actualText).includes("已完成")) return "done";
    if(!t.end) return "unscheduled";
    if(today>t.end) return "overdue";
    if(t.start && today>=t.start) return "ongoing";
    return "notstarted";
  }

  function normalizeTask(t,p){
    t.attachments=t.attachments||[];
    if(!Array.isArray(t.disciplines)) t.disciplines=deriveDisc(t);
    t.disciplines=uniq(t.disciplines).filter(d=>DISCIPLINES.includes(d));
    if(!Array.isArray(t.depts)) t.depts=deriveDepts(t.disciplines);
    t.depts=uniq(t.depts).filter(d=>DEPARTMENTS.includes(d));
    delete t.positions;
    if(t.depts.length) t.deptRole=t.depts.join('、');
    if(t.owner===undefined||t.owner===null) t.owner='';
    t.statusNote=t.statusNote||"";
    t.checklist=t.checklist||[]; t.redlines=t.redlines||[]; t.cases=t.cases||[];
    t.focus=t.focus||[]; t.actions=t.actions||[]; t.outputs=t.outputs||[]; t.templates=t.templates||[]; t.resultFiles=t.resultFiles||[]; t.workCategory=t.workCategory||'其他'; t.workPriority=t.workPriority||'中';
    t.reportUnit=t.reportUnit||''; t.reportCoord=t.reportCoord||'';
    t.reportFiles=Array.isArray(t.reportFiles)?t.reportFiles:[];
    t.reportUpdatedAt=t.reportUpdatedAt||''; t.reportSource=t.reportSource||'';
    t.reportBlocked=!!t.reportBlocked;
    t.startOffset=diffDays(p.landDate,t.start);
    t.endOffset=diffDays(p.landDate,t.end);
    t.status=statusFor(t,todayISO()); t.statusLabel=LABEL[t.status]||t.status;
    return t;
  }

  function makeShiGongTask(p){
    const end=addDays(p.landDate,150);
    const stage=(SEED.stages.find(s=>s.id==="S2")||{}).name||"报建取证";
    const typeName=(SEED.types.find(x=>x.id==="T3")||{}).name||"报建/证照";
    return {id:uid("T"),seq:"",row:9,legacySeq:"施工证",order:0,chapter:"M",chapterName:"关键里程碑",
      name:"施工证",level:"",opLevel:"一级",assess:"是",discipline:"",techRole:"core",optional:false,na:false,
      stage:"S2",stageName:stage,track:"报建",type:"T3",typeName,
      start:end,end,duration:0,actual:null,actualText:"",status:"notstarted",statusLabel:"",
      progressNote:"",deliverableRaw:"",outputs:["施工许可证","申报材料","审批意见"],
      focus:["施工许可申报条件：建工证、施工图审查合格、施工/监理合同已定标",
        "申报材料：施工合同、中标通知书、施工图审查合格书、安全文明施工措施、农民工工资保证金",
        "现场条件：场地移交、临水临电、施工道路、围挡、地勘/基坑条件",
        "审批跟踪：受理、补正、现场踏勘、发证节点倒排",
        "证照归档：施工许可证、批复、平台填报截图"],
      actions:[{name:"前置条件确认",at:0,owner:"开发+工程",output:"材料清单"},{name:"材料编制/申报",at:0.45,owner:"开发",output:"申报材料"},{name:"审批跟踪/补正",at:0.8,owner:"开发",output:"补正完成"},{name:"取证/归档",at:1,owner:"开发",output:"施工许可证"}],
      templates:[],risk:"前置手续不齐导致受理退回；现场不具备开工条件",pre:"建工证、施工图审查合格、施工/监理合同定标",
      remark:"",statusNote:"",dateFlags:[],assessRaw:null,deptRaw:null,attachments:[],
      disciplines:["开发","工程"],depts:["项目部","项目管理部/工程客关组","项目管理部/生产支持组"],
      deptRole:"项目部、项目管理部/工程客关组、项目管理部/生产支持组",owner:"",
      statusManual:false,startOffset:150,endOffset:150,source:"01-技术部项目计划大表-示例项目20240223.xlsx"};
  }
  function applySupplement(p){
    if(!p||!Array.isArray(p.tasks)) return;
    const sv=Number(p.supplementVersion||0);
    if(sv<1&&!p.tasks.some(t=>t.name==="施工证")){
      const ref=p.tasks.find(t=>t.name==="建工证获取")||p.tasks.find(t=>/施工图审查合格证/.test(t.name||""));
      if(ref) p.tasks.splice(p.tasks.indexOf(ref)+1,0,makeShiGongTask(p));
    }
    if(sv<2){
      p.tasks.forEach(t=>{
        const seq=String(t.legacySeq||t.seq||"");
        if(!t.remark&&SUPPLEMENT.remark[seq]) t.remark=SUPPLEMENT.remark[seq];
        if(!t.statusNote&&SUPPLEMENT.statusNote[seq]) t.statusNote=SUPPLEMENT.statusNote[seq];
        const ren=SUPPLEMENT.rename[seq];
        if(ren&&t.name===ren[0]) t.name=ren[1];
      });
      p.supplementVersion=2;
    }
    p.tasks.forEach(t=>{
      if(t.name==="施工证"&&!t.row) t.row=9;
      delete t.positions;
      if(Array.isArray(t.depts)&&t.depts.length) t.deptRole=t.depts.join('、');
      // 清掉之前自动生成的“部门 · 专业”责任人占位，责任人保持空白等真实姓名
      const ow=String(t.owner||'').trim();
      if(ow==='待定') t.owner='';
      else if(ow){
        const parts=ow.split(' · ');
        if(parts.length===2 && DEPARTMENTS.includes(parts[0]) &&
           (DISCIPLINES.includes(parts[1]) || parts[1].split('/').every(x=>DISCIPLINES.includes(x)))){
          t.owner='';
        }
      }
      const d=DEEP[String(t.legacySeq||t.seq||"")];
      if(d&&!t.deepSeeded){
        t.checklist=d.checklist.slice(); t.redlines=d.redlines.slice(); t.cases=d.cases.slice();
        t.deepSeeded=true;
      }
    });
    renumber(p);
  }

  function computeStats(p){
    const today=todayISO();
    p.tasks.forEach(t=>normalizeTask(t,p));
    const T=p.tasks;
    const count=fn=>T.filter(fn).length;
    const done=count(t=>t.status==="done");
    const byStage=stagesFor(p).map(s=>{
      const arr=T.filter(t=>t.stage===s.id);
      return {id:s.id,name:s.name,total:arr.length,done:arr.filter(t=>t.status==="done").length,
        overdue:arr.filter(t=>["overdue","delayed"].includes(t.status)).length,assess:arr.filter(t=>t.assess==="是").length};
    });
    const byType=SEED.types.map(x=>({id:x.id,name:x.name,total:T.filter(t=>t.type===x.id).length}));
    const warnings=T.filter(t=>["overdue","delayed"].includes(t.status)&&!t.optional)
      .sort((a,b)=>(a.end||"9999").localeCompare(b.end||"9999"))
      .slice(0,20).map(t=>({id:t.id,seq:t.seq,name:t.name,end:t.end,stage:t.stageName,status:t.statusLabel,days:t.end?Math.max(0,diffDays(t.end,today)):0}));
    const issues=[];
    T.forEach(t=>{
      if(!t.deliverableRaw && !(t.outputs||[]).length) issues.push({row:t.row,seq:t.seq,name:t.name,field:"成果",value:"",issue:"成果栏为空"});
      if(t.actual && t.start && t.actual<t.start) issues.push({row:t.row,seq:t.seq,name:t.name,field:"实际完成日期",value:t.actual,issue:"早于计划开始，需核实"});
      if(!t.end) issues.push({row:t.row,seq:t.seq,name:t.name,field:"计划日期",value:"",issue:"无计划日期"});
      if(typeof t.assessRaw==="number") issues.push({row:t.row,seq:t.seq,name:t.name,field:"公司考核计划日期",value:t.assessRaw,issue:"填的是天数，不是日期"});
      if(t.assessRaw===""||t.assessRaw===null||t.assessRaw===undefined){/* ignore */}
      (t.dateFlags||[]).forEach(f=>issues.push({row:t.row,seq:t.seq,name:t.name,field:f.includes("实际完成")?"实际完成日期":"标准计划日期",value:t.actual||t.end||"",issue:f}));
    });
    return {total:T.length,core:count(t=>t.techRole==="core"),support:count(t=>t.techRole==="support"),external:count(t=>t.techRole==="external"),
      milestones:count(t=>t.level==="里程碑"),level1:count(t=>t.level==="一级"),level2:count(t=>t.level==="二级"),
      assess:count(t=>t.assess==="是"),done,delayed:count(t=>t.status==="delayed"),ongoing:count(t=>t.status==="ongoing"),
      notstarted:count(t=>t.status==="notstarted"),overdue:count(t=>t.status==="overdue"),na:count(t=>t.status==="na"),
      unscheduled:count(t=>t.status==="unscheduled"),noDeliverable:count(t=>!t.deliverableRaw),
      focusPoints:T.reduce((a,t)=>a+(t.focus||[]).length,0),byStage,byType,warnings,issues,
      milestoneList:T.filter(t=>t.level==="里程碑").map(t=>({seq:t.seq||t.name,name:t.name,end:t.end,actual:t.actual,status:t.status}))};
  }

  function makeSeed(){
    const tasks=SEED.tasks.map(t=>({...t,attachments:[],statusManual:false,
      startOffset:diffDays(SEED.project.landDate,t.start),endOffset:diffDays(SEED.project.landDate,t.end)}));
    const p={id:"proj_demo",name:SEED.project.name||"示例项目",version:SEED.project.version||"2026-08 版",
      landDate:SEED.project.landDate||todayISO(),openDate:SEED.project.openDate||"",preSaleDate:SEED.project.preSaleDate||"",
      source:SEED.project.source||"示例数据",note:"示例项目（原示例项目 202608 版）",createdAt:todayISO(),updatedAt:todayISO(),dailyPlans:{},tasks,reportDay:5,mergeLog:[]};
    migrate(p); applySupplement(p); return p;
  }
  function makeTemplateProject(){
    const land=todayISO();
    const tasks=(TPL?TPL.tasks:[]).map(t=>{
      const start=addDays(land,t.startOffset), end=addDays(land,t.endOffset);
      return {...t,id:uid("T"),start,end,actual:null,actualText:"",status:end?"notstarted":"unscheduled",
        statusManual:false,attachments:[],dateFlags:[],assessRaw:null,deptRaw:null};
    });
    const p={id:"proj_std",name:"标准项目（202 条）",version:"2026版",landDate:land,
      openDate:addDays(land,200),preSaleDate:addDays(land,260),source:"技术条线标准模板",
      note:"从标准模板生成，可直接改用；右上角可切换到示例项目",createdAt:todayISO(),updatedAt:todayISO(),dailyPlans:{},tasks,reportDay:5,mergeLog:[]};
    migrate(p); applySupplement(p); return p;
  }
  // 2026-11-11 计划口径调整：实体样板间（14.x）转标准；公寓调整专项（15.x）整组删除。
  function applyOptionalRevision(p){
    if(!p||(p.optionalRevision||0)>=2) return false;
    const is15=t=>String(t.chapter)==='15'||/^15\./.test(String(t.legacySeq||t.seq||''))||/公寓规划调整/.test(String(t.chapterName||''));
    const is14=t=>String(t.chapter)==='14'||/^14\./.test(String(t.legacySeq||t.seq||''))||/实体样板间/.test(String(t.chapterName||''));
    const before=(p.tasks||[]).length;
    const removed=new Set((p.tasks||[]).filter(is15).map(t=>t.id));
    if(removed.size){
      // 保留已有的推进事项/工作记录，但解除对已删除任务的关联，避免悬空。
      if(Array.isArray(p.workItems)) p.workItems.forEach(w=>{ if(removed.has(w.taskId)) w.taskId=''; });
      if(p.dailyPlans&&typeof p.dailyPlans==='object') Object.values(p.dailyPlans).forEach(d=>{
        (d.items||[]).forEach(it=>{ if(removed.has(it.taskId)) it.taskId=''; });
      });
    }
    p.tasks=(p.tasks||[]).filter(t=>!is15(t));
    p.tasks.forEach(t=>{ if(is14(t)) t.optional=false; });
    p.optionalRevision=2;
    if(p.tasks.length!==before) renumber(p);
    p.updatedAt=todayISO();
    return true;
  }
  function load(){
    try{const raw=readRaw(); if(raw){const db=JSON.parse(raw); if(db&&db.projects&&db.projects.length){
      if((db.version||1)<2){
        if(!db.projects.some(p=>p.id==='proj_std')) db.projects.unshift(makeTemplateProject());
        db.version=2;
      }
      if((db.version||1)<3){
        db.projects.forEach(migrate);
        db.version=3;
        try{writeRaw(JSON.stringify(db));}catch(e){}
      }
      if((db.version||1)<4){
        db.projects.forEach(p=>{applySupplement(p);p.tasks.forEach(t=>normalizeTask(t,p));renumber(p);});
        db.version=4;
        try{writeRaw(JSON.stringify(db));}catch(e){}
      }
      // 专业/部门口径与示例项目补充按项目版本幂等应用，已有 v4 数据也能补上
      try{ db.projects.forEach(p=>applySupplement(p)); writeRaw(JSON.stringify(db)); }catch(e){ console.warn(e); }
      // 可选任务口径调整：老项目在下次打开时一次性迁移
      try{ let opt=false; db.projects.forEach(p=>{ if(applyOptionalRevision(p)) opt=true; }); if(opt){ db.version=Math.max(db.version||4,5); writeRaw(JSON.stringify(db)); } }catch(e){ console.warn(e); }
      return db;
    }}}catch(e){console.warn(e);}
    const std=makeTemplateProject();
    // 示例模板由 ensureDemoProject() 统一创建（带示例文件），保证只有一个、不可删除。
    const db={version:5,currentId:std.id,projects:[std]};
    try{writeRaw(JSON.stringify(db));}catch(e){}
    return db;
  }
  let db=load();
  const save=()=>{ try{writeRaw(JSON.stringify(db));}catch(e){ showStorageBanner('本地存储空间不足或不可写，请导出 JSON 备份并清理项目。'); } try{ window.PMBackup && window.PMBackup.schedule(); }catch(e){} };
  const byId=id=>db.projects.find(p=>p.id===id);
  const current=()=>byId(db.currentId)||db.projects[0];
  const currentId=()=>current().id;

  // 撤销栈：每次改动任务前保存当前项目的任务快照（不含附件二进制，只含元数据）
  let history=[];
  const HISTORY_MAX=20;
  function snap(label,restore){
    const p=current();
    history.push({projectId:p.id,label,tasks:JSON.parse(JSON.stringify(p.tasks)),restore:restore||null});
    if(history.length>HISTORY_MAX) history.shift();
  }
  function undoLabel(){
    for(let i=history.length-1;i>=0;i--){ if(history[i].projectId===currentId()) return history[i].label; }
    return '';
  }
  function undo(){
    while(history.length){
      const h=history.pop();
      if(h.projectId!==currentId()) continue;
      const p=current();
      p.tasks=h.tasks;
      if(typeof h.restore==='function'){ try{ h.restore(p); }catch(e){ console.warn(e); } }
      renumber(p);
      p.updatedAt=todayISO();
      save(); setGlobal();
      return h.label;
    }
    return '';
  }
  const FIELD_LABEL={name:'任务名',stage:'阶段/专线',track:'专线',disciplines:'专业',deptRole:'部门',depts:'部门',owner:'责任人',type:'类型',level:'级别',assess:'考核',
    start:'计划开始',end:'计划完成',actual:'实际完成',actualText:'实际完成说明',remark:'备注',status:'状态',statusManual:'状态',
    optional:'如适用',focus:'关注点',outputs:'成果',templates:'模板',pre:'前置条件',risk:'风险',duration:'标准工期',opLevel:'运营级别'};
  function patchLabel(t,patch){
    const keys=Object.keys(patch).filter(k=>!['seq','order','legacySeq','attachments'].includes(k));
    if(!keys.length) return '';
    // statusManual / actualText 常与“实际完成”一起出现，不作为主字段，避免标签变成泛泛的“编辑任务”
    const main=keys.filter(k=>k!=='statusManual'&&k!=='actualText');
    if(main.length===1){
      const k=main[0];
      if(k==='name') return `修改任务名「${t.name}」`;
      return `修改${FIELD_LABEL[k]||k}「${t.name}」`;
    }
    if(main.length===0){
      if(keys.includes('actualText')) return `修改实际完成说明「${t.name}」`;
      if(keys.includes('statusManual')) return `修改状态「${t.name}」`;
    }
    return `编辑任务「${t.name}」`;
  }

  function setGlobal(){
    const p=current();
    const tasks=p.tasks.map(t=>normalizeTask(t,p));
    const stats=computeStats(p);
    const next={project:{name:p.name,fullName:p.name,version:p.version,kind:p.kind||'project',isDemo:!!p.isDemo,landDate:p.landDate,openDate:p.openDate,
      preSaleDate:p.preSaleDate,today:todayISO(),source:p.source||"标准模板",scope:"技术条线（技术主责 + 技术配合）"},
      stages:stagesFor(p),tracks:SEED.tracks,disciplines:DISCIPLINES,departments:DEPARTMENTS,
      types:SEED.types,chapters:SEED.chapters,tasks,stats};
    // 原地更新，保持页面里已有的 window.PM / PMU.PM 引用有效
    if(window.PM) Object.assign(window.PM,next); else window.PM=next;
    return window.PM;
  }

  // 标准模板任务选项：供“新建项目 → 选择任务”使用。key 为该预览列表中的位置，
  // createProject 会按同样顺序构建完整任务后按 key 过滤，保证勾选与实际生成一一对应。
  function standardTaskOptions(){
    const p=makeTemplateProject();
    return p.tasks.map((t,i)=>({key:i,name:t.name,chapter:t.chapter||'',chapterName:t.chapterName||t.stageName||'未分组',
      seq:t.seq||'',level:t.level||'',optional:!!t.optional,stage:t.stage||'',stageName:t.stageName||''}));
  }
  function createProject({name,landDate,version,includeOptional=true,template='standard',reportDay=5,openDate,preSaleDate,keepKeys,renames}={}){
    const custom=template==='custom', blank=template==='blank';
    const baseDate=landDate||todayISO();
    const tasks=(custom||blank)?[]:(TPL?TPL.tasks:[]).map(t=>{
      const start=addDays(baseDate,t.startOffset), end=addDays(baseDate,t.endOffset);
      return {...t,id:uid("T"),start,end,actual:null,actualText:"",status:end?"notstarted":"unscheduled",
        statusManual:false,attachments:[],dateFlags:[],assessRaw:null,deptRaw:null};
    });
    const p={id:uid("proj_"),name:name||(custom?"自定义工作台":blank?"空白项目":"新项目"),version:version||"2026版",
      kind:custom?'custom':'project',landDate:baseDate,
      openDate:custom?null:(openDate||addDays(baseDate,200)),preSaleDate:custom?null:(preSaleDate||addDays(baseDate,260)),
      source:custom?"自定义工作台":blank?"空白项目":"技术条线标准模板",
      note:blank?"空白项目：从 0 条任务开始，按项目实际自行新增。":"",
      createdAt:todayISO(),updatedAt:todayISO(),dailyPlans:{},tasks,reportDay:Number(reportDay)||5,mergeLog:[]};
    migrate(p); applySupplement(p);
    if(!custom&&!blank){
      if(Array.isArray(keepKeys)){
        const keep=new Set(keepKeys.map(x=>Number(x)));
        const nm=renames||{};
        p.tasks=p.tasks.filter((t,i)=>{
          if(!keep.has(i)) return false;
          const nv=nm[i]!==undefined?nm[i]:nm[String(i)];
          if(nv!==undefined&&String(nv).trim()) t.name=String(nv).trim();
          return true;
        });
        renumber(p);
      }else if(!includeOptional){
        p.tasks=p.tasks.filter(t=>!t.optional); renumber(p);
      }
    }
    db.projects.push(p); db.currentId=p.id; history=[]; save(); setGlobal(); return p;
  }
  function buildDemoProject({name,version,id}={}){
    const today=todayISO(), land=addDays(today,-120);
    const base=n=>JSON.parse(JSON.stringify((TPL&&TPL.tasks||[]).find(t=>t.name===n)||(TPL&&TPL.tasks||[])[0]||{}));
    const mk=(baseName,taskName,overrides)=>{
      const t=base(baseName);
      Object.assign(t,{id:uid('T'),seq:'',legacySeq:'',order:0,row:0,name:taskName,owner:'示例：项目负责人',
        attachments:[],resultFiles:[],custom:true,statusManual:true},overrides||{});
      t.startOffset=diffDays(land,t.start); t.endOffset=diffDays(land,t.end);
      if(t.startOffset===null||t.startOffset===undefined) t.startOffset=0;
      if(t.endOffset===null||t.endOffset===undefined) t.endOffset=0;
      const st=(SEED.stages||[]).find(s=>s.id===t.stage); if(st) t.stageName=st.name;
      return t;
    };
    const t1=mk('最终版施工图出图','示例 01 · 点任务看“推进事项”',{stage:'S1',start:addDays(today,-10),end:addDays(today,15),status:'ongoing',level:'一级',assess:'是',techRole:'core',
      remark:'示例：点任务行打开右侧抽屉；默认看“推进事项”，每日记录在“工作记录”页。',focus:['示例关注点：看清当前事项、协同方和最新进展'],actions:[],templates:[]});
    const t2=mk('报批总图盖章（规划批前公示）','示例 02 · 在“任务概况 → 成果物”添加成果',{stage:'S3',start:addDays(today,-30),end:addDays(today,-2),actual:null,status:'overdue',level:'里程碑',assess:'是',techRole:'core',
      outputs:['示例成果：施工图V2.pdf','示例成果：审查意见回复'],remark:'示例：任务概况最上方是成果物，可上传/打开成果文件；这里的文件也会随“保存”导出。',focus:['示例关注点：成果物应在任务完成前归档'],actions:[],templates:[]});
    const t3=mk('项目设计资料梳理','示例 03 · 参考附件放在“模板附件”',{stage:'S0',start:addDays(today,-5),end:addDays(today,5),status:'ongoing',level:'二级',assess:'否',techRole:'core',
      remark:'示例：参考资料、制度模板放“模板附件 → 参考附件”；成果文件放“任务概况 → 成果物”。',focus:['示例关注点：区分参考附件与成果文件'],actions:[],templates:[]});
    const t4=mk('展示区开放','示例 04 · “如适用”任务（按项目选用）',{stage:'L1',start:addDays(today,10),end:addDays(today,30),status:'notstarted',level:'里程碑',assess:'是',optional:true,techRole:'core',
      remark:'示例：这就是“如适用”：只有本项目有展示区范围才做。计划表顶部可隐藏/显示。',focus:['示例关注点：没有这个范围就不用做'],actions:[],templates:[]});
    const t5=mk('施工图审查合格证','示例 05 · 逾期与卡点',{stage:'S2',start:addDays(today,-20),end:addDays(today,-1),status:'overdue',level:'里程碑',assess:'是',techRole:'core',
      remark:'示例：在推进事项里把状态设为“等反馈/受阻”，每日页会自动提醒。',focus:['示例关注点：卡点要写清卡在谁/哪份资料'],actions:[],templates:[]});
    const t6=mk('预售证','示例 06 · 在编辑任务里填实际完成',{stage:'S4',start:addDays(today,-40),end:addDays(today,-10),actual:addDays(today,-12),status:'done',level:'里程碑',assess:'是',techRole:'core',
      remark:'示例：任务完成后点右上角铅笔图标，在编辑任务里填“实际完成/完成情况”；记录完成或事项闭环不会自动改任务状态。',focus:['示例关注点：实际完成要单独确认'],actions:[],templates:[]});
    const p={id:id||uid('proj_'),name:name||'示例模板 · 操作演示',version:version||'2026版',kind:'project',isDemo:true,
      landDate:land,openDate:addDays(land,200),preSaleDate:addDays(land,260),source:'示例模板',
      note:'这是一个示例模板：每个功能都有示例数据，可直接练习；正式项目请另建，不要在这里改。',
      createdAt:today,updatedAt:today,dailyPlans:{},workItems:[],tasks:[t1,t2,t3,t4,t5,t6],supplementVersion:2};
    const W1={id:uid('W'),taskId:t1.id,title:'示例事项：会所净高交圈',party:'装修',discipline:'室内',scope:'首开区 3# 楼',status:'waiting',nextFollowUp:today,promiseDate:today,targetDate:t1.end,source:'demo',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),closedAt:null,files:[]};
    const W2={id:uid('W'),taskId:t5.id,title:'示例事项：人防叠图受阻',party:'人防院',discipline:'',scope:'全期',status:'blocked',nextFollowUp:today,promiseDate:addDays(today,-1),targetDate:t5.end,source:'demo',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),closedAt:null,files:[]};
    p.workItems=[W1,W2];
    const F1={id:'F1',text:'锁定总图报建版'},F2={id:'F2',text:'推动地库与人防叠图'};
    const now=new Date().toISOString();
    const M1={id:uid('M'),title:'示例会议：甲方产品例会',time:'09:30',type:'甲方会',attendees:'甲方设计部 / 建筑院 / 机电 / 成本',host:'项目总',place:'甲方会议室 / 线上',
      decisions:'示例：确认外立面材料按封样执行；结构专业本周出叠图；下周三前回复现场问题。',
      followUps:[
        {text:'示例：催结构院出叠图',date:today,actionId:null,actionDate:null},
        {text:'示例：把会议纪要发参会单位',date:today,actionId:null,actionDate:null},
        {text:'示例：跟进现场问题回复',date:addDays(today,2),actionId:null,actionDate:null}
      ],files:[],fav:false,createdAt:now,updatedAt:now};
    p.dailyPlans[today]={
      date:today,focus:'锁定总图报建版；推动地库与人防叠图',focusNote:'锁定总图报建版\n推动地库与人防叠图',focusItems:[F1,F2],
      items:[
        {id:uid('L'),title:'催建筑方案院反馈总图意见',category:'design',party:'建筑方案院',discipline:'建筑',taskId:t1.id,workId:W1.id,focusId:F1.id,priority:'high',status:'doing',time:'10:00',result:'建筑院已回复总图意见，待规划局确认',blocker:'',blocked:false,waiting:false,createdAt:now,updatedAt:now},
        {id:uid('L'),title:'整理总图报建版成果并上传',category:'drawing',party:'建筑方案院',discipline:'建筑',taskId:t2.id,workId:'',focusId:F2.id,priority:'normal',status:'todo',time:'',result:'',blocker:'',blocked:false,waiting:false,createdAt:now,updatedAt:now},
        {id:uid('L'),title:'协调人防院叠图（示例卡点）',category:'drawing',party:'人防院',discipline:'',taskId:t5.id,workId:W2.id,focusId:F1.id,priority:'high',status:'todo',time:'',result:'',blocker:'人防院图纸未到，需开发协调',blocked:true,waiting:true,createdAt:now,updatedAt:now},
        {id:uid('L'),title:'未归入事项的记录：回复营销交付标准',category:'market',party:'公司内部',discipline:'',taskId:t1.id,workId:'',focusId:'',priority:'normal',status:'todo',time:'',result:'',blocker:'',blocked:false,waiting:false,createdAt:now,updatedAt:now},
        {id:uid('L'),title:'整理今日会议纪要',category:'meeting',party:'公司内部',discipline:'',taskId:'',workId:'',focusId:F2.id,priority:'low',status:'done',time:'',result:'已发参会方确认',blocker:'',blocked:false,waiting:false,createdAt:now,updatedAt:now}
      ],
      meetings:[M1],
      review:{done:'示例：完成总图意见回复，会议纪要已发。',undone:'示例：人防叠图仍卡在人防院。',tomorrow:'示例：跟进人防院图纸，确认总图报建版。',help:'示例：需开发协调人防院出图时间。',note:''},
      createdAt:now,updatedAt:now};
    const y=addDays(today,-1);
    p.dailyPlans[y]={date:y,focus:'',focusItems:[],items:[
      {id:uid('L'),title:'收到建筑院净高V1图并记录',category:'drawing',party:'建筑方案院',discipline:'建筑',taskId:t1.id,workId:W1.id,focusId:'',priority:'normal',status:'done',time:'',result:'收到V1图，已转装修复核',blocker:'',blocked:false,waiting:false,createdAt:now,updatedAt:now}
    ],meetings:[],review:{done:'',undone:'',tomorrow:'',help:'',note:''},createdAt:now,updatedAt:now};
    migrate(p); applySupplement(p);
    return {p,refs:{t1,t2,t3,M1,W1}};
  }
  // 放入几个可打开的小示例文件，演示“成果物 / 参考附件 / 事项成果”
  async function addDemoFiles(p,refs){
    if(!window.Attachments||!refs) return;
    const {t1,t2,t3,M1,W1}=refs;
    const now=new Date().toISOString();
    try{
      const mkfile=async(text,fname,taskId)=>window.Attachments.add(new File([text],fname,{type:'text/plain'}),taskId,p.id);
      const f2=await mkfile('这是示例成果文件。\n\n在“任务概况 → 成果物”里可以看到它；删除/重新上传都可以。','示例成果说明.txt',t2.id);
      const f3=await mkfile('这是示例参考附件。\n\n参考附件放在“模板附件”，成果文件放在“任务概况 → 成果物”。','示例参考附件.txt',t3.id);
      const f0=await mkfile('这是示例事项成果的旧版，已被 V1 取代。\n\n在事项成果文件里会显示为“历史/已作废”。','示例事项成果-旧版.txt',t1.id);
      const f1=await mkfile('这是示例事项成果文件。\n\n在“推进事项 → 示例事项：会所净高交圈”里可以看到版本和作废状态。','示例事项成果.txt',t1.id);
      const fm=await mkfile('这是示例会议纪要。\n\n会议结论：外立面材料按封样执行；结构专业本周出叠图；下周三前回复现场问题。\n会后待办：催结构院出叠图、把会议纪要发参会单位、跟进现场问题回复。','示例会议纪要.txt','');
      M1.files=[{id:uid('MF'),name:fm.name,kind:'upload',attId:fm.id,size:fm.size,createdAt:now}];
      t2.resultFiles=[f2]; t3.attachments=[f3];
      W1.files=[
        {id:uid('WF'),name:f0.name,kind:'upload',path:'',attId:f0.id,version:'V0',status:'作废',note:'示例：旧版已作废',at:now,who:'示例'},
        {id:uid('WF'),name:f1.name,kind:'upload',path:'',attId:f1.id,version:'V1',status:'送审',note:'示例：事项成果文件',at:now,who:'示例'}
      ];
      p.updatedAt=todayISO(); save(); setGlobal();
    }catch(e){ console.warn('示例文件创建失败',e); }
  }
  async function createDemoProject({name,version}={}){
    const {p,refs}=buildDemoProject({name,version});
    db.projects.push(p); db.currentId=p.id; history=[]; save(); setGlobal();
    await addDemoFiles(p,refs);
    return p;
  }
  // 保证工作台里始终只有一个示例模板（第一次打开或以前删掉了都会补一个）。
  function ensureDemoProject(){
    const demos=db.projects.filter(p=>p.isDemo);
    if(demos.length>1){ demos.slice(1).forEach(p=>{ p.isDemo=false; }); save(); }
    if(demos.length) return null;
    const {p,refs}=buildDemoProject();
    db.projects.push(p); save();
    setTimeout(()=>{ addDemoFiles(p,refs).then(()=>setGlobal()).catch(()=>{}); },0);
    return p;
  }
  function duplicateProject(id,name){
    const src=byId(id)||current();
    const p={...src,id:uid("proj_"),name:name||(src.name+" 副本"),isDemo:false,
      source:src.isDemo?"示例模板副本":src.source,note:src.isDemo?"":src.note,
      createdAt:todayISO(),updatedAt:todayISO(),
      dailyPlans:JSON.parse(JSON.stringify(src.dailyPlans||{})),
      workItems:(src.workItems||[]).map(w=>({...w,id:uid("W"),files:(w.files||[]).filter(f=>f.kind==='path')})),
      tasks:src.tasks.map(t=>({...t,id:uid("T"),attachments:[],resultFiles:(t.resultFiles||[]).filter(f=>f.kind==='path'),startOffset:t.startOffset,endOffset:t.endOffset}))};
    // 副本里的每日动作/事项仍指向原任务 id，按位置映射到新任务 id
    const taskIdMap=new Map(src.tasks.map((t,i)=>[t.id,p.tasks[i]&&p.tasks[i].id]));
    const workIdMap=new Map((src.workItems||[]).map((w,i)=>[w.id,p.workItems[i]&&p.workItems[i].id]));
    p.workItems.forEach(w=>{ if(w.taskId&&taskIdMap.get(w.taskId)) w.taskId=taskIdMap.get(w.taskId); });
    Object.values(p.dailyPlans).forEach(d=>(d.items||[]).forEach(it=>{
      if(it.taskId&&taskIdMap.get(it.taskId)) it.taskId=taskIdMap.get(it.taskId);
      if(it.workId&&workIdMap.get(it.workId)) it.workId=workIdMap.get(it.workId);
    }));
    renumber(p); db.projects.push(p); db.currentId=p.id; history=[]; save(); setGlobal(); return p;
  }
  function updateProject(id,patch,recalc){
    const p=byId(id)||current();
    if(recalc && patch.landDate) snap('重算项目日期');
    Object.assign(p,patch); p.updatedAt=todayISO();
    if(recalc && patch.landDate){
      p.tasks.forEach(t=>{
        if(t.startOffset!=null) t.start=addDays(p.landDate,t.startOffset);
        if(t.endOffset!=null) t.end=addDays(p.landDate,t.endOffset);
        if(!t.statusManual) t.status=statusFor(t,todayISO());
      });
    }
    save(); setGlobal(); return p;
  }
  /* ---------- 每日计划 / 每日管理动作 ---------- */
  function dailyStore(p){
    const proj=p||current();
    if(!proj.dailyPlans||typeof proj.dailyPlans!=='object'||Array.isArray(proj.dailyPlans)) proj.dailyPlans={};
    return proj.dailyPlans;
  }
  function blankDaily(date){
    return {date,focus:'',focusNote:'',focusItems:[],autoCarried:[],items:[],meetings:[],review:{done:'',undone:'',tomorrow:'',help:'',note:''},createdAt:null,updatedAt:null};
  }
  // 旧数据只有一段 focus 文本；这里一次性拆成 1–3 个可管理的“今日重点”。
  function splitFocusText(s){
    const text=String(s||'').trim();
    if(!text) return [];
    let parts=text.split(/\n+/).map(x=>x.trim()).filter(Boolean);
    if(parts.length<=1) parts=text.split(/[；;]+/).map(x=>x.trim()).filter(Boolean);
    return parts.map(x=>({id:uid('F'),text:x}));
  }
  function normalizeDaily(d){
    d=d||{};
    const hasLegacyText=!!String(d.focus||'').trim();
    if(Array.isArray(d.focusItems)&&(d.focusItems.length||!hasLegacyText)){
      d.focusItems=d.focusItems.map(x=>typeof x==='string'?{id:uid('F'),text:x}:{id:(x&&x.id)||uid('F'),text:String((x&&x.text)||'')}).filter(x=>x.id);
    }else{
      d.focusItems=splitFocusText(d.focus);
    }
    if(typeof d.focusNote!=='string'||(!d.focusNote&&hasLegacyText)){
      d.focusNote=d.focusItems.map(x=>String(x.text||'').trim()).filter(Boolean).join('\n')||String(d.focus||'');
    }
    return d;
  }
  function getDaily(date){
    const d=dailyStore()[date];
    return normalizeDaily(d ? JSON.parse(JSON.stringify(d)) : blankDaily(date));
  }
  function putDaily(date,data){
    const p=current(), store=dailyStore(p), prev=store[date]||{};
    const now=new Date().toISOString();
    const clean={
      date,
      focus:String((data&&data.focusNote)||(data&&data.focus)||''),
      focusNote:String((data&&data.focusNote)||(data&&data.focus)||''),
      focusItems:Array.isArray(data&&data.focusItems)?data.focusItems.map(x=>({id:x.id,text:String(x.text||'')})):splitFocusText((data&&data.focusNote)||(data&&data.focus)),
      autoCarried:Array.isArray(data&&data.autoCarried)?data.autoCarried.map(String):[],
      items:Array.isArray(data&&data.items)?data.items.map(x=>({...x})):[],
      meetings:Array.isArray(data&&data.meetings)?data.meetings.map(x=>({...x})):[],
      review:Object.assign({done:'',undone:'',tomorrow:'',help:'',note:''},(data&&data.review)||{}),
      createdAt:prev.createdAt||now,
      updatedAt:now
    };
    store[date]=clean;
    p.updatedAt=todayISO(); save(); setGlobal();
    return JSON.parse(JSON.stringify(clean));
  }
  // 任务工作推进记录：直接复用每日动作；taskId 关联阶段节点，workId 关联持续事项
  function allTaskLogs(){
    const store=dailyStore(), out=[];
    Object.keys(store).forEach(date=>{
      (store[date].items||[]).forEach(it=>out.push({...it,date}));
    });
    out.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))
      ||String(b.time||'').localeCompare(String(a.time||''))
      ||String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
    return out;
  }
  function taskLogs(taskId,workId){
    return allTaskLogs().filter(it=>it.taskId===taskId&&(workId===undefined||it.workId===workId));
  }
  // 持续事项：跨天存在、可独立跟踪；记录挂在事项下，不再每天复制新事项
  function ensureWorkItems(p){
    const proj=p||current();
    if(!Array.isArray(proj.workItems)) proj.workItems=[];
    return proj.workItems;
  }
  function workItems(taskId){
    const items=ensureWorkItems(), logs=allTaskLogs();
    return items.filter(w=>!taskId||w.taskId===taskId).map(w=>{
      const records=logs.filter(r=>r.workId===w.id);
      return {...w,priority:w.priority||'normal',files:Array.isArray(w.files)?w.files:[],records,latest:records[0]||null};
    });
  }
  function openWorkItems(){
    const rank={blocked:0,waiting:1,open:2};
    return workItems().filter(w=>w.status!=='closed').sort((a,b)=>{
      const r=(rank[a.status]??9)-(rank[b.status]??9); if(r) return r;
      const ad=a.nextFollowUp||a.promiseDate||'9999', bd=b.nextFollowUp||b.promiseDate||'9999';
      return String(ad).localeCompare(String(bd))||String(b.updatedAt||'').localeCompare(String(a.updatedAt||''));
    });
  }
  function addWorkItem(taskId,input){
    const p=current(), t=taskId?p.tasks.find(x=>x.id===taskId):null;
    const q=input||{}, now=new Date().toISOString();
    const w={
      id:uid('W'), taskId:taskId||'', title:q.title||(t?t.name:'未命名事项'),
      party:q.party||'', discipline:q.discipline||'', scope:q.scope||'',
      priority:q.priority||'normal', status:q.status||'open', nextFollowUp:q.nextFollowUp||null, promiseDate:q.promiseDate||null,
      targetDate:q.targetDate||(t?t.end:null)||null, source:q.source||'manual',
      files:Array.isArray(q.files)?q.files:[],
      createdAt:now, updatedAt:now, closedAt:null
    };
    ensureWorkItems(p).push(w); p.updatedAt=todayISO(); save(); setGlobal();
    return {...w};
  }
  function updateWorkItem(id,patch){
    const p=current(), w=ensureWorkItems(p).find(x=>x.id===id); if(!w) return null;
    Object.assign(w,patch||{},{updatedAt:new Date().toISOString()});
    if(patch&&patch.status==='closed') w.closedAt=new Date().toISOString();
    else if(patch&&patch.status&&patch.status!=='closed') w.closedAt=null;
    p.updatedAt=todayISO(); save(); setGlobal(); return {...w};
  }
  function closeWorkItem(id){ return updateWorkItem(id,{status:'closed'}); }
  function reopenWorkItem(id){ return updateWorkItem(id,{status:'open'}); }
  function taskLogSummary(){
    const store=dailyStore(), map={};
    Object.keys(store).forEach(date=>{
      (store[date].items||[]).forEach(it=>{
        if(!it.taskId) return;
        const s=map[it.taskId]||(map[it.taskId]={count:0,lastDate:'',lastTime:'',lastTitle:'',lastStatus:''});
        s.count++;
        if(date>s.lastDate || (date===s.lastDate && String(it.time||'')>s.lastTime)){
          s.lastDate=date; s.lastTime=it.time||''; s.lastTitle=it.title||''; s.lastStatus=it.status||'';
        }
      });
    });
    return map;
  }
  function addTaskLog(taskId,input){
    const p=current(), t=p.tasks.find(x=>x.id===taskId);
    if(!t) throw new Error('任务不存在');
    const q=input||{}, date=q.date||todayISO(), d=getDaily(date), now=new Date().toISOString();
    const rec={
      id:uid('L'), title:q.title||('推进：'+t.name), category:q.category||'design',
      party:q.party||'', discipline:q.discipline||'', taskId, workId:q.workId||'',
      priority:q.priority||'normal', status:q.status||'doing', time:q.time||'',
      waiting:!!q.waiting, result:q.result||'', blocker:q.blocker||'', blocked:!!q.blocked,
      followUp:q.followUp||'', promiseDate:q.promiseDate||'',
      source:'task-log', createdAt:now, updatedAt:now
    };
    d.items.push(rec); putDaily(date,d);
    return {...rec,date};
  }
  function updateTaskLog(taskId,date,id,patch){
    const d=getDaily(date), it=(d.items||[]).find(x=>x.id===id&&x.taskId===taskId);
    if(!it) return null;
    Object.assign(it,patch||{},{updatedAt:new Date().toISOString()});
    putDaily(date,d);
    return {...it,date};
  }
  // 任务完成日期只由编辑任务/实际完成写入；日志完成/事项闭环都不自动写这个日期
  function completeTaskNode(taskId,date){
    return updateTask(taskId,{actual:date||todayISO()});
  }
  function deleteTaskLog(taskId,date,id){
    const d=getDaily(date), before=(d.items||[]).length;
    d.items=(d.items||[]).filter(x=>!(x.id===id&&x.taskId===taskId));
    if(d.items.length===before) return false;
    putDaily(date,d); return true;
  }
  function listDaily(){
    const store=dailyStore();
    return Object.keys(store).sort().reverse().map(date=>{
      const d=store[date]||{}, items=Array.isArray(d.items)?d.items:[];
      return {date,total:items.length,done:items.filter(x=>x.status==='done').length,
        doing:items.filter(x=>x.status==='doing').length,
        blocked:items.filter(x=>x.blocked).length,
        meetings:Array.isArray(d.meetings)?d.meetings.length:0,updatedAt:d.updatedAt||null};
    });
  }
  function deleteProject(id){
    const target=byId(id);
    if(target&&target.isDemo){alert("示例模板不可删除；如需恢复示例数据，请在设置页点“重置示例模板”。");return false;}
    if(db.projects.length<=1){alert("至少保留一个项目");return false;}
    db.projects=db.projects.filter(p=>p.id!==id);
    if(window.Attachments) window.Attachments.deleteByProject(id).catch(()=>{});
    if(db.currentId===id) db.currentId=db.projects[0].id;
    history=[]; save(); setGlobal(); return true;
  }
  function setCurrent(id){ if(byId(id)){db.currentId=id;history=[];save();setGlobal();} }
  function addTask(partial,afterId){
    const p=current();
    const stageName=(stagesFor(p).find(s=>s.id===(partial.stage||"S1"))||{}).name||"";
    const t={id:uid("T"),seq:"",legacySeq:"",order:0,chapter:partial.chapter||"1",chapterName:partial.chapterName||stageName||"新增",
      name:partial.name||"未命名任务",workCategory:partial.workCategory||"其他",workPriority:partial.workPriority||"中",level:partial.level!==undefined?partial.level:"二级",opLevel:partial.opLevel||"三级",assess:partial.assess||"否",
      discipline:partial.discipline||"",techRole:partial.techRole||"core",optional:!!partial.optional,
      stage:partial.stage||"S1",stageName,track:partial.track||"综合",type:partial.type||"T6",typeName:"",
      start:partial.start||null,end:partial.end||null,duration:partial.duration||0,actual:partial.actual||null,
      actualText:partial.actualText||"",status:partial.status||"notstarted",statusLabel:"",
      progressNote:partial.progressNote||"",deliverableRaw:partial.deliverableRaw||"",
      outputs:partial.outputs||[],focus:partial.focus||[],actions:partial.actions||[],templates:partial.templates||[],
      risk:partial.risk||"",pre:partial.pre||"",remark:partial.remark||"",
      attachments:[],custom:true,row:0,statusManual:!!partial.status};
    t.disciplines=Array.isArray(partial.disciplines)&&partial.disciplines.length?uniq(partial.disciplines):deriveDisc(t);
    t.depts=Array.isArray(partial.depts)&&partial.depts.length?uniq(partial.depts):deriveDepts(t.disciplines);
    t.deptRole=t.depts.join('、')||partial.deptRole||"";
    t.owner=partial.owner!==undefined?partial.owner:"";
    t.typeName=(SEED.types.find(x=>x.id===t.type)||{}).name||"";
    snap(`新增任务「${t.name}」`);
    let idx=afterId?p.tasks.findIndex(x=>x.id===afterId):-1;
    if(idx>=0) p.tasks.splice(idx+1,0,t); else p.tasks.push(t);
    renumber(p); save(); setGlobal(); return t;
  }
  function taskAt(pos,excludeId){
    const arr=current().tasks.filter(t=>t.id!==excludeId);
    return arr[Math.max(0,pos-1)]||null;
  }
  function moveToPosition(id,pos,replace){
    const p=current(); const idx=p.tasks.findIndex(t=>t.id===id); if(idx<0) return null;
    snap(`调整「${p.tasks[idx].name}」序号`);
    const [t]=p.tasks.splice(idx,1);
    let target=Math.max(1,Math.min(Number(pos)||p.tasks.length+1,p.tasks.length+1));
    if(replace && target<=p.tasks.length) p.tasks.splice(target-1,1);
    target=Math.max(1,Math.min(target,p.tasks.length+1));
    p.tasks.splice(target-1,0,t);
    renumber(p); save(); setGlobal(); return t;
  }
  function reorderTask(id,targetId,position){
    const p=current();
    const i=p.tasks.findIndex(t=>t.id===id);
    const j0=p.tasks.findIndex(x=>x.id===targetId);
    if(i<0||j0<0||id===targetId) return false;
    snap(`拖动「${p.tasks[i].name}」`);
    const [t]=p.tasks.splice(i,1);
    const j=p.tasks.findIndex(x=>x.id===targetId);
    if(j<0){ p.tasks.splice(i,0,t); return false; }
    p.tasks.splice(position==="after"?j+1:j,0,t);
    renumber(p); save(); setGlobal(); return true;
  }
  function updateTask(id,patch){
    const p=current(), t=p.tasks.find(x=>x.id===id); if(!t) return null;
    patch={...patch}; delete patch.seq; delete patch.order; delete patch.legacySeq;
    const label=patchLabel(t,patch);
    if(label) snap(label);
    Object.assign(t,patch);
    if(patch.disciplines!==undefined) t.disciplines=uniq(patch.disciplines).filter(d=>DISCIPLINES.includes(d));
    if(patch.depts!==undefined) t.depts=uniq(patch.depts).filter(d=>DEPARTMENTS.includes(d));
    delete t.positions;
    if(patch.depts!==undefined||patch.disciplines!==undefined)
      t.deptRole=(t.depts||[]).join('、')||patch.deptRole||"";
    if(patch.status!==undefined) t.statusManual=patch.status!=="auto";
    if(patch.stage) t.stageName=(SEED.stages.find(s=>s.id===patch.stage)||{}).name||t.stageName;
    if(patch.type) t.typeName=(SEED.types.find(x=>x.id===patch.type)||{}).name||t.typeName;
    t.startOffset=diffDays(p.landDate,t.start); t.endOffset=diffDays(p.landDate,t.end);
    t.status=statusFor(t,todayISO()); t.statusLabel=LABEL[t.status]||t.status;
    p.updatedAt=todayISO(); save(); setGlobal(); return t;
  }
  function applyUpdates(list){
    const p=current(); let n=0;
    const valid=(list||[]).filter(item=>p.tasks.some(x=>x.id===item.id));
    if(!valid.length) return 0;
    snap(`导入进度（${valid.length} 条）`);
    valid.forEach(item=>{
      const t=p.tasks.find(x=>x.id===item.id); if(!t) return;
      const q={...item.patch}; delete q.seq; delete q.order; delete q.legacySeq;
      Object.assign(t,q);
      if(q.disciplines!==undefined) t.disciplines=uniq(q.disciplines).filter(d=>DISCIPLINES.includes(d));
      if(q.depts!==undefined) t.depts=uniq(q.depts).filter(d=>DEPARTMENTS.includes(d));
      delete t.positions;
      if(q.disciplines!==undefined||q.depts!==undefined)
        t.deptRole=(t.depts||[]).join('、')||q.deptRole||"";
      if(q.stage) t.stageName=(SEED.stages.find(s=>s.id===q.stage)||{}).name||t.stageName;
      if(q.type) t.typeName=(SEED.types.find(x=>x.id===q.type)||{}).name||t.typeName;
      if(q.status!==undefined) t.statusManual=true;
      else if(q.actual!==undefined) t.statusManual=false;
      t.startOffset=diffDays(p.landDate,t.start); t.endOffset=diffDays(p.landDate,t.end);
      t.status=statusFor(t,todayISO()); t.statusLabel=LABEL[t.status]||t.status;
      n++;
    });
    if(n){ p.updatedAt=todayISO(); save(); setGlobal(); }
    return n;
  }
  // 周报合并：已有任务只更新执行字段；新增任务按锚点插入，保留稳定 ID。
  function mergeWeekly(payload){
    const p=current(), q=payload||{};
    const updates=Array.isArray(q.updates)?q.updates:[];
    const newTasks=Array.isArray(q.newTasks)?q.newTasks:[];
    if(!updates.length&&!newTasks.length) return {updated:0,added:0};
    const now=new Date().toISOString(), today=todayISO();
    snap(`合并周报：${(q.meta&&q.meta.source)||''}`);
    let updated=0, added=0;
    const before=[], newIds=[], seen=new Set();
    updates.forEach(u=>{
      const t=p.tasks.find(x=>x.id===u.id); if(!t) return;
      if(!seen.has(t.id)){
        seen.add(t.id);
        before.push({id:t.id,status:t.status,statusManual:t.statusManual,actual:t.actual,actualText:t.actualText,
          reportCoord:t.reportCoord,reportBlocked:t.reportBlocked,reportFiles:JSON.parse(JSON.stringify(t.reportFiles||[])),
          reportUnit:t.reportUnit,reportUpdatedAt:t.reportUpdatedAt,reportSource:t.reportSource});
      }
      if(u.status!==undefined) t.status=u.status;
      if(u.actual!==undefined) t.actual=u.actual||null;
      if(u.actualText!==undefined) t.actualText=u.actualText;
      if(u.reportCoord!==undefined) t.reportCoord=u.reportCoord;
      if(u.reportBlocked!==undefined) t.reportBlocked=!!u.reportBlocked;
      if(u.reportFiles!==undefined) t.reportFiles=Array.isArray(u.reportFiles)?u.reportFiles:[];
      if(u.reportUnit) t.reportUnit=u.reportUnit;
      if(u.status!==undefined) t.statusManual=true;
      if(u.actual) t.statusManual=false;
      t.reportUpdatedAt=now; t.reportSource=(q.meta&&q.meta.source)||'';
      t.status=statusFor(t,today); t.statusLabel=LABEL[t.status]||t.status;
      t.startOffset=diffDays(p.landDate,t.start); t.endOffset=diffDays(p.landDate,t.end);
      updated++;
    });
    newTasks.forEach(n=>{
      if(!n||!String(n.name||'').trim()) return;
      const stages=stagesFor(p);
      const st=stages.find(s=>s.id===n.stage||s.name===n.stage)||stages[0]||{id:'S1',name:'未分类'};
      const start=n.start||null, end=n.end||start||null;
      const t={id:uid('T'),seq:'',legacySeq:'',order:0,row:0,chapter:'',chapterName:st.name,
        name:String(n.name).trim(),workCategory:'其他',workPriority:'中',level:n.level||'三级',opLevel:'三级',assess:'否',
        discipline:n.discipline||'',techRole:'core',optional:false,na:false,stage:st.id,stageName:st.name,
        track:'',type:'',typeName:'',start,end,duration:(start&&end?Math.max(0,diffDays(start,end)):0),
        actual:n.actual||null,actualText:n.actualText||'',status:n.status||(n.actual?'done':(end?'notstarted':'unscheduled')),
        statusLabel:'',progressNote:'',deliverableRaw:'',outputs:[],focus:[],actions:[],templates:[],
        risk:'',pre:'',remark:n.reason?('专业新增：'+n.reason):'',statusNote:'',dateFlags:[],assessRaw:null,deptRaw:null,attachments:[],
        resultFiles:[],checklist:[],redlines:[],cases:[],custom:true,statusManual:!!(n.status&&n.status!=='notstarted'),
        reportUnit:n.reportUnit||(q.meta&&q.meta.unit)||'',reportCoord:n.reportCoord||'',
        reportFiles:Array.isArray(n.reportFiles)?n.reportFiles:[],reportUpdatedAt:now,
        reportSource:(q.meta&&q.meta.source)||'',reportBlocked:!!n.reportBlocked,
        startOffset:diffDays(p.landDate,start),endOffset:diffDays(p.landDate,end)};
      if(n.status) t.status=n.status;
      t.disciplines=Array.isArray(n.disciplines)&&n.disciplines.length?uniq(n.disciplines):deriveDisc(t);
      t.depts=deriveDepts(t.disciplines); t.deptRole=t.depts.join('、');
      let idx=-1;
      if(n.afterId) idx=p.tasks.findIndex(x=>x.id===n.afterId);
      if(idx<0&&n.afterSeq) idx=p.tasks.findIndex(x=>String(x.seq)===String(n.afterSeq));
      if(idx>=0) p.tasks.splice(idx+1,0,t);
      else{
        let last=-1; p.tasks.forEach((x,i)=>{ if(x.stage===st.id) last=i; });
        if(last>=0) p.tasks.splice(last+1,0,t); else p.tasks.push(t);
      }
      t.status=statusFor(t,today); t.statusLabel=LABEL[t.status]||t.status;
      newIds.push(t.id); added++;
    });
    if(updated||added){
      renumber(p); p.updatedAt=today; p.lastMergeAt=now;
      p.mergeLog=Array.isArray(p.mergeLog)?p.mergeLog:[];
      p.mergeLog.unshift({at:now,source:(q.meta&&q.meta.source)||'',unit:(q.meta&&q.meta.unit)||'',updated,added,conflicts:Number(q.meta&&q.meta.conflicts)||0});
      p.mergeLog=p.mergeLog.slice(0,50);
      p.mergeBackup={at:now,source:(q.meta&&q.meta.source)||'',unit:(q.meta&&q.meta.unit)||'',before,newIds};
      save(); setGlobal();
    }
    return {updated,added};
  }
  function undoMerge(){
    const p=current(), b=p.mergeBackup;
    if(!b) return {updated:0,removed:0};
    snap('撤销上次合并');
    (b.before||[]).forEach(x=>{
      const t=p.tasks.find(y=>y.id===x.id); if(!t) return;
      Object.assign(t,{status:x.status,statusManual:x.statusManual,actual:x.actual||null,actualText:x.actualText||'',
        reportCoord:x.reportCoord||'',reportBlocked:x.reportBlocked,reportFiles:JSON.parse(JSON.stringify(x.reportFiles||[])),
        reportUnit:x.reportUnit||'',reportUpdatedAt:x.reportUpdatedAt||'',reportSource:x.reportSource||''});
    });
    const ids=new Set(b.newIds||[]);
    if(ids.size) p.tasks=p.tasks.filter(t=>!ids.has(t.id));
    p.mergeBackup=null;
    if(Array.isArray(p.mergeLog)&&p.mergeLog.length) p.mergeLog.shift();
    p.lastMergeAt=(p.mergeLog&&p.mergeLog[0]&&p.mergeLog[0].at)||'';
    renumber(p); p.updatedAt=todayISO(); save(); setGlobal();
    return {updated:(b.before||[]).length,removed:ids.size};
  }
  function setReportUnits(map){
    const p=current(), entries=Object.entries(map||{});
    if(!entries.length) return 0;
    snap('调整填报单位');
    let n=0;
    entries.forEach(([id,u])=>{ const t=p.tasks.find(x=>x.id===id); if(t&&t.reportUnit!==u){ t.reportUnit=u||''; n++; } });
    if(n){ p.updatedAt=todayISO(); save(); setGlobal(); }
    return n;
  }
  // 记录任务被删除前的关联，撤销时恢复（snap 默认只快照 tasks）。
  function taskRefs(p,ids){
    const set=ids instanceof Set?ids:new Set(ids||[]);
    const work=[],items=[];
    if(Array.isArray(p.workItems)) p.workItems.forEach(w=>{ if(set.has(w.taskId)) work.push({id:w.id,taskId:w.taskId}); });
    if(p.dailyPlans&&typeof p.dailyPlans==='object') Object.entries(p.dailyPlans).forEach(([date,d])=>{
      (d.items||[]).forEach(it=>{ if(set.has(it.taskId)) items.push({date,id:it.id,taskId:it.taskId}); });
    });
    return {work,items};
  }
  function restoreTaskRefs(refs){
    return p=>{
      (refs.work||[]).forEach(r=>{ const w=(p.workItems||[]).find(x=>x.id===r.id); if(w) w.taskId=r.taskId; });
      (refs.items||[]).forEach(r=>{ const d=p.dailyPlans&&p.dailyPlans[r.date]; const it=((d&&d.items)||[]).find(x=>x.id===r.id); if(it) it.taskId=r.taskId; });
    };
  }
  // 删除任务时解除引用，但保留推进事项/每日记录本身（记录不随任务消失）。
  function unlinkTaskRefs(p,ids){
    const set=ids instanceof Set?ids:new Set(ids||[]);
    if(!set.size) return;
    if(Array.isArray(p.workItems)) p.workItems.forEach(w=>{ if(set.has(w.taskId)) w.taskId=''; });
    if(p.dailyPlans&&typeof p.dailyPlans==='object') Object.values(p.dailyPlans).forEach(d=>{
      (d.items||[]).forEach(it=>{ if(set.has(it.taskId)) it.taskId=''; });
    });
  }
  function deleteTask(id){
    const p=current(); const t=p.tasks.find(x=>x.id===id);
    if(!t) return false;
    snap(`删除任务「${t.name}」`,restoreTaskRefs(taskRefs(p,[id])));
    p.tasks=p.tasks.filter(x=>x.id!==id);
    unlinkTaskRefs(p,[id]);
    renumber(p); p.updatedAt=todayISO(); save(); setGlobal();
    if(window.Attachments) window.Attachments.deleteByTask(id).catch(()=>{});
    return true;
  }
  // 计划表“任务清单”：勾选=保留；未勾选的删除，勾选的按新名称保存。
  function applyTaskSelection({keepIds,renames}={}){
    const p=current();
    const keep=new Set((keepIds||[]).map(String));
    const removed=p.tasks.filter(t=>!keep.has(String(t.id)));
    const nm=renames||{};
    const changes=[];
    p.tasks.forEach(t=>{
      if(!keep.has(String(t.id))) return;
      const raw=nm[t.id]!==undefined?nm[t.id]:nm[String(t.id)];
      const name=String(raw??'').trim();
      if(name&&name!==t.name) changes.push([t,name]);
    });
    if(!removed.length&&!changes.length) return {removed:0,renamed:0};
    const removedIds=removed.map(t=>t.id);
    snap(removed.length?`调整任务清单（删除 ${removed.length} 条）`:`调整任务名（${changes.length} 条）`,restoreTaskRefs(taskRefs(p,removedIds)));
    p.tasks=p.tasks.filter(t=>keep.has(String(t.id)));
    changes.forEach(([t,name])=>{ t.name=name; });
    unlinkTaskRefs(p,removedIds);
    renumber(p); p.updatedAt=todayISO(); save(); setGlobal();
    removedIds.forEach(id=>{ if(window.Attachments) window.Attachments.deleteByTask(id).catch(()=>{}); });
    return {removed:removed.length,renamed:changes.length};
  }
  function removeTemplateFromTasks(id){
    let n=0;
    db.projects.forEach(p=>p.tasks.forEach(t=>{
      if(Array.isArray(t.templates)&&t.templates.includes(id)){
        t.templates=t.templates.filter(x=>x!==id); n++;
      }
    }));
    if(n){ save(); setGlobal(); }
    return n;
  }
  function exportProject(id,includeAttachments){
    const p=byId(id)||current();
    return {schema:"pm-workbench",version:1,exportedAt:new Date().toISOString(),includeAttachments:false,
      project:{...p,attachments:undefined},attachments:[]};
  }
  function importProject(obj){
    if(!obj||obj.schema!=="pm-workbench"||!obj.project) throw new Error("不是有效的工作台项目文件");
    const p={...obj.project,id:uid("proj_"),name:obj.project.name||"导入项目",isDemo:false,createdAt:todayISO(),updatedAt:todayISO(),
      tasks:(obj.project.tasks||[]).map(t=>({...t,attachments:t.attachments||[]}))};
    applySupplement(p); renumber(p); applyOptionalRevision(p); db.projects.push(p); db.currentId=p.id; history=[]; save(); setGlobal(); return p;
  }
  // “打开文件”语义：文件里的项目 id 已存在则原地替换，不存在则新增并设为当前项目。
  // 注意：不调用 migrate（migrate 会按原表 row 重排，会破坏用户手动拖动后的顺序）。
  function openProjectFile(obj){
    if(!obj||obj.schema!=="pm-workbench"||!obj.project||!Array.isArray(obj.project.tasks)) throw new Error("不是有效的计划表文件");
    const src=obj.project;
    let p=src.id?byId(src.id):null;
    const replaced=!!p, wasDemo=!!(p&&p.isDemo);
    const tasks=(src.tasks||[]).map(t=>({...t,attachments:(t.attachments||[]).slice()}));
    if(p){
      Object.keys(p).forEach(k=>{ if(k!=="id") delete p[k]; });
      Object.assign(p,src,{id:p.id,isDemo:wasDemo,attachments:undefined,updatedAt:todayISO(),tasks});
    }else{
      p={...src,id:src.id||uid("proj_"),isDemo:false,createdAt:src.createdAt||todayISO(),updatedAt:todayISO(),attachments:undefined,tasks};
      db.projects.push(p);
    }
    applySupplement(p); renumber(p); applyOptionalRevision(p); db.currentId=p.id; history=[]; save(); setGlobal();
    return {project:p,replaced};
  }
  async function resetDemo(){
    const existing=db.projects.find(p=>p.isDemo)||null;
    if(existing&&window.Attachments){ try{ await window.Attachments.deleteByProject(existing.id); }catch(e){} }
    const {p,refs}=buildDemoProject({id:existing?existing.id:undefined,name:existing?existing.name:undefined});
    if(existing) db.projects[db.projects.indexOf(existing)]=p; else db.projects.push(p);
    db.currentId=p.id; history=[]; save(); setGlobal();
    await addDemoFiles(p,refs);
    return p;
  }

  setGlobal();
  // 原有工作台升级后如果没有示例模板，自动补一个（不切换当前项目）。
  try{ ensureDemoProject(); }catch(e){ console.warn('示例模板创建失败',e); }
  if(STORAGE_MODE!=='local'){
    const tip=STORAGE_MODE==='session'
      ? '浏览器禁止长期本地存储，已使用“临时会话存储”：同一标签页内切换页面不丢，关闭标签页后丢失。建议双击“启动工作台（本地服务器）.bat”打开。'
      : '浏览器禁止本地存储，已改用本标签页临时缓存：切换页面不丢，关闭标签页后丢失。附件请用“启动工作台（本地服务器）.bat”打开后再上传。';
    showStorageBanner(tip);
  }
  window.Store={listProjects:()=>db.projects.map(p=>({id:p.id,name:p.name,version:p.version,kind:p.kind||'project',isDemo:!!p.isDemo,source:p.source||'',landDate:p.landDate,updatedAt:p.updatedAt,taskCount:p.tasks.length,reportDay:p.reportDay||5,lastMergeAt:p.lastMergeAt||''})),
    current,currentId,setCurrent,createProject,createDemoProject,duplicateProject,updateProject,deleteProject,
    getDaily,putDaily,listDaily,taskLogs,allTaskLogs,taskLogSummary,workItems,openWorkItems,addWorkItem,updateWorkItem,closeWorkItem,reopenWorkItem,completeTaskNode,addTaskLog,updateTaskLog,deleteTaskLog,
    addTask,updateTask,deleteTask,applyTaskSelection,standardTaskOptions,ensureDemoProject,removeTemplateFromTasks,applyUpdates,mergeWeekly,undoMerge,setReportUnits,reorderTask,moveToPosition,taskAt,exportProject,importProject,openProjectFile,resetDemo,save,computeStats,setGlobal,defaultDept,undo,undoLabel,
    statusFor,normalizeTask,todayISO,addDays,calcEnd,diffDays,uid,SEED,TPL,LABEL,
    storageMode:()=>STORAGE_MODE,pickStorage:()=>STORAGE,storageSize:()=>{try{const r=readRaw();return r?r.length:0;}catch(e){return 0;}},markBackup,lastBackup};
})();
