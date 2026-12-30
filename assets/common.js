/* 共享工具 */
(function(){
  /* 作品集发布版：纯静态托管，无本地服务；拦截 /api/* 请求并返回统一 JSON，避免 404 与控制台报错 */
  const IS_LOCAL_SERVER=false;
  (function(){ const __f=window.fetch; if(!__f) return; window.fetch=function(u,o){ if(typeof u==='string'&&u.indexOf('/api/')===0){ return Promise.resolve(new Response(JSON.stringify({ok:false,error:'作品集演示版不支持该本地功能'}),{status:200,headers:{'Content-Type':'application/json'}})); } return __f.apply(this,arguments); }; })();
  const PM = window.PM || {};
  const TPL = window.TPL || {curated:[],files:[],folders:[]};

  /* 切页淡出：同源 .html 链接先快速淡出 60ms 再跳转，避免整页硬切 */
  (function(){
    const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const noFade=()=>{ try{ return localStorage.getItem('pm_page_fade_v1')==='none'; }catch(e){ return false; } };
    document.addEventListener('click',e=>{
      if(reduce||noFade()||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey) return;
      const a=e.target&&e.target.closest&&e.target.closest('a[href]');
      if(!a) return;
      const href=a.getAttribute('href')||'';
      if(!href||/^(#|javascript:|mailto:|tel:)/i.test(href)) return;
      if((a.target&&a.target!=='_self')||a.hasAttribute('download')) return;
      let url; try{ url=new URL(a.href,location.href); }catch(x){ return; }
      if(url.origin!==location.origin||!/\.html$/i.test(url.pathname)) return;
      if(url.href===location.href) return;
      e.preventDefault();
      document.documentElement.classList.add('pm-page-leave');
      setTimeout(()=>{ location.href=url.href; },70);
      // 导航被 beforeunload 取消时恢复，避免页面一直全透明
      setTimeout(()=>{ document.documentElement.classList.remove('pm-page-leave'); },1000);
    },true);
  })();

  const $ = (s,r=document)=>r.querySelector(s);
  const $$ = (s,r=document)=>Array.from(r.querySelectorAll(s));
  const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = d => d ? String(d).slice(0,10) : '—';
  const fmtCN = d => {
    if(!d) return '—';
    const s=String(d).slice(0,10); const p=s.split('-');
    return `${+p[1]}月${+p[2]}日`;
  };
  const daysBetween=(a,b)=>Math.round((new Date(b)-new Date(a))/86400000);
  const today=()=>PM.project?.today || new Date().toISOString().slice(0,10);
  const ICON_EDIT='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 3H7a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4h10a4 4 0 0 0 4-4v-4"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4Z"/></svg>';
  const ICON_PENCIL=ICON_EDIT;
  window.PM_ICON_EDIT=ICON_EDIT;
  window.PM_ICON_PENCIL=ICON_PENCIL;
  const ICON_OPEN='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';
  const ICON_PLUS='<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

  const STATUS={
    done:{label:'已完成',cls:'st-done'},
    delayed:{label:'延期完成',cls:'st-delayed'},
    ongoing:{label:'进行中',cls:'st-ongoing'},
    notstarted:{label:'未开始',cls:'st-notstarted'},
    overdue:{label:'已到期未报',cls:'st-overdue'},
    na:{label:'不适用',cls:'st-na'},
    unscheduled:{label:'待排期',cls:'st-unscheduled'},
  };
  const statusBadge=t=>{
    const s=STATUS[t.status]||STATUS.unscheduled;
    return `<span class="st ${s.cls}">${s.label}</span>`;
  };
  const levelBadge=t=>{
    if(!t.level) return '';
    return `<span class="b b-level-${esc(t.level)}">${esc(t.level)}</span>`;
  };
  const roleBadge=t=>{
    if(!t.techRole) return '';
    const map={core:['技术主责','b-core'],support:['技术配合','b-support'],external:['外部前置','b-ext']};
    const m=map[t.techRole]||map.core;
    return `<span class="b ${m[1]}">${m[0]}</span>`;
  };
  const assessBadge=t=>t.assess==='是'?`<span class="b b-assess">公司考核</span>`:'';
  const optBadge=t=>t.optional?`<span class="b b-opt">如适用</span>`:'';


  /* ---------- 提醒中心：事项跟进/对方承诺/节点到期 → 页内清单 + 日历导出（不弹系统通知） ---------- */
  function remDays(d){ if(!d) return null; return Math.round((new Date(d+'T00:00:00')-new Date(logToday()+'T00:00:00'))/86400000); }
  function remRel(d){ const n=remDays(d); if(n===null) return ''; return n===0?'今天':n===1?'明天':n===-1?'昨天':n<0?`超期 ${-n} 天`:`${n} 天后`; }
  function reminderItems(){
    const p=window.Store&&window.Store.current?window.Store.current():null; if(!p) return [];
    const out=[];
    (p.tasks||[]).forEach(t=>{
      if(!t.end||t.actual||['done','na'].includes(t.status)) return;
      out.push({key:'task-'+t.id+'-'+t.end,date:t.end,type:'节点到期',title:t.name,meta:`${t.stageName||''}${t.owner?' · '+t.owner:''}`,latest:'',taskId:t.id});
    });
    try{
      (window.Store.openWorkItems?window.Store.openWorkItems():[]).forEach(w=>{
        const t=(p.tasks||[]).find(x=>x.id===w.taskId);
        const latest=w.latest?w.latest.title:'';
        if(w.nextFollowUp) out.push({key:'work-'+w.id+'-follow-'+w.nextFollowUp,date:w.nextFollowUp,type:'事项跟进',title:w.title,meta:`${t?t.name:''}${w.party?' · '+w.party:''}`,latest,taskId:w.taskId,workId:w.id});
        if(w.promiseDate) out.push({key:'work-'+w.id+'-promise-'+w.promiseDate,date:w.promiseDate,type:'对方承诺',title:w.title,meta:`${t?t.name:''}${w.party?' · '+w.party:''}`,latest,taskId:w.taskId,workId:w.id});
      });
    }catch(e){}
    return out.sort((a,b)=>a.date.localeCompare(b.date));
  }
  function reminderDue(){ const t=logToday(); return reminderItems().filter(x=>x.date<=t&&!remIsRead(x)); }
  const REM_READ_KEY='pm_reminder_read_v1';
  function remReadMap(){ try{ return JSON.parse(localStorage.getItem(REM_READ_KEY)||'{}'); }catch(e){ return {}; } }
  function remReadKey(it){ return (wecomProjectKey()||'')+'|'+((it&&it.key)||''); }
  function remIsRead(it){ const m=remReadMap(); return m[remReadKey(it)]===logToday(); }
  function remSetRead(items,read){
    const m=remReadMap(), t=logToday();
    Object.keys(m).forEach(k=>{ if(m[k]!==t) delete m[k]; });
    (Array.isArray(items)?items:[items]).forEach(it=>{ if(!it) return; const k=remReadKey(it); if(read) m[k]=t; else delete m[k]; });
    try{ localStorage.setItem(REM_READ_KEY,JSON.stringify(m)); }catch(e){}
  }
  function gotoReminder(it){
    if(!it||!it.taskId){ toast('这条提醒没有关联任务'); return; }
    location.href='plan.html?open='+encodeURIComponent(it.taskId)+(it.workId?'&work='+encodeURIComponent(it.workId):'');
  }
  const WECOM_PUSH_KEY='pm_wecom_pushed_v1';
  function wecomProjectKey(){ try{ return (window.Store&&Store.currentId)?(Store.currentId()||''):''; }catch(e){ return ''; } }
  function wecomPushedMap(){ try{ return JSON.parse(localStorage.getItem(WECOM_PUSH_KEY)||'{}'); }catch(e){ return {}; } }
  function wecomMarkPushed(list){
    if(!list||!list.length) return;
    const m=wecomPushedMap(), p=wecomProjectKey();
    list.forEach(x=>{ if(!x) return; const k=x.date?('digest|'+x.date):(x.key||''); if(k) m[p+'|'+k]={scheduleId:x.scheduleId||'',at:Date.now()}; });
    try{ localStorage.setItem(WECOM_PUSH_KEY,JSON.stringify(m)); }catch(e){}
  }
  function wecomDigestKey(it,todayStr){ return 'digest|'+(it.date<=todayStr?todayStr:it.date); }
  function updateReminderBadge(){
    const el=document.getElementById('pm-remind-count'); if(!el) return;
    const n=reminderDue().length; el.textContent=n>99?'99+':String(n); el.hidden=!n;
  }
  function icsEsc(s){ return String(s||'').replace(/\\/g,String.fromCharCode(92,92)).replace(/\n/g,String.fromCharCode(92,110)).replace(/,/g,String.fromCharCode(92,44)).replace(/;/g,String.fromCharCode(92,59)); }
  function icsDate(d){ return String(d||'').replace(/-/g,'')+'T090000'; }
  function downloadICS(){
    const items=reminderItems(); const stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//PM Workbench//CN','CALSCALE:GREGORIAN','METHOD:PUBLISH'];
    items.forEach(it=>{
      lines.push('BEGIN:VEVENT');
      lines.push('UID:'+icsEsc(it.key)+'@pm-workbench');
      lines.push('DTSTAMP:'+stamp);
      lines.push('DTSTART:'+icsDate(it.date));
      lines.push('DURATION:PT15M');
      lines.push('SUMMARY:'+icsEsc('['+it.type+'] '+it.title));
      lines.push('DESCRIPTION:'+icsEsc((it.meta||'')+(it.latest?'\n最新：'+it.latest:'')));
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push('DESCRIPTION:'+icsEsc(it.type+'：'+it.title));
      lines.push('TRIGGER:-PT15M');
      lines.push('END:VALARM');
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const blob=new Blob([lines.join('\r\n')],{type:'text/calendar;charset=utf-8'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='技术条线提醒_'+logToday()+'.ics'; document.body.appendChild(a); a.click();
    setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1500);
    toast('已导出日历文件：导入手机/Outlook 日历后会在到期前 15 分钟提醒');
  }
  function openReminderPanel(){
    const root=document.createElement('div'); root.id='pm-reminder'; root.className='modal-overlay open';
    const allItems=reminderItems();
    const items=allItems.filter(it=>remDays(it.date)<=14);
    const todayStr=logToday();
    const readMap=remReadMap();
    const isRead=it=>readMap[remReadKey(it)]===todayStr;
    const activeItems=items.filter(it=>!isRead(it));
    const todayItems=activeItems.filter(it=>it.date===todayStr);
    const overdueItems=activeItems.filter(it=>it.date<todayStr);
    const futureItems=activeItems.filter(it=>it.date>todayStr);
    const readCount=items.length-activeItems.length;
    const displayItems=[...items].sort((a,b)=>{const ra=isRead(a)?1:0,rb=isRead(b)?1:0;return ra-rb||a.date.localeCompare(b.date);});
    const pushed=wecomPushedMap(), pkey=wecomProjectKey();
    root.innerHTML=`<div class="modal-card" style="max-width:680px">
      <div class="modal-h"><div><h3>提醒中心</h3><div class="small muted">事项跟进 / 对方承诺 / 节点到期；这里只列清单，不弹系统通知</div></div><button class="x" data-close>×</button></div>
      <div class="modal-b">
        <div class="rem-summary"><span>今天 <b>${todayItems.length}</b></span><span>超期 <b>${overdueItems.length}</b></span><span>未来 14 天 <b>${futureItems.length}</b></span>${readCount?`<span>今日已读 <b>${readCount}</b></span>`:''}<span class="small muted">点一行可直接去处理</span></div>
        <div class="rem-list">${displayItems.length?displayItems.map(it=>{const n=remDays(it.date),cls=n<0?'over':n===0?'due':'',rd=isRead(it);return `<div class="rem-row ${cls} ${rd?'read':''}" data-rem-key="${esc(it.key)}" title="点击去处理">
          <div class="rem-date"><b>${String(it.date).slice(5)}</b><em>${esc(remRel(it.date))}</em></div>
          <div class="rem-main"><div class="rem-title">${esc(it.title)}</div><div class="rem-meta">${esc(it.type)} · ${esc(it.meta||'')}</div>${it.latest?`<div class="rem-latest">最新：${esc(it.latest)}</div>`:''}</div>
          <div class="rem-tags"><span class="rem-tag ${cls}">${esc(it.type)}</span>${pushed[pkey+'|'+wecomDigestKey(it,todayStr)]?'<span class="rem-tag ok">已有日程</span>':''}${rd?'<span class="rem-tag read">今日已读</span>':''}<button class="rem-link" data-rem-read="${esc(it.key)}" data-read="${rd?'1':'0'}">${rd?'撤销':'已读'}</button>${it.taskId?'<button class="rem-link go" data-rem-go="'+esc(it.key)+'">去处理</button>':''}</div>
        </div>`}).join(''):'<div class="rem-empty">未来 14 天没有到期/跟进事项。可以先去设置事项时间。</div>'}</div>
        <div class="rem-note">手机提醒：可导出 <b>.ics</b> 导入手机日历 / Outlook / Google 日历；页面内的提醒中心也会显示今天/超期。</div>
        <div id="rem-wecom-box" hidden>
          <div class="rem-note">企业微信日程：同一天的提醒合并成一条（超期并入今天），已存在则更新。配置放在本机用户目录的 <b>.pm_wecom.json</b>；机器人授权约 7 天到期，想免每周复制可改用自建应用（见 README）。</div>
          <div class="rem-scope-row">
            <label class="rem-scope"><input type="checkbox" id="rem-wecom-today"> 今天（${todayItems.length}）</label>
            <label class="rem-scope"><input type="checkbox" id="rem-wecom-over"> 超期（${overdueItems.length}）</label>
            <label class="rem-scope"><input type="checkbox" id="rem-wecom-future"> 未来 14 天（${futureItems.length}）</label>
            <span class="small muted">超期并入今天，按天合并</span>
          </div>
        </div>
      </div>
      <div class="modal-f"><button class="btn" id="rem-ics">导出到日历 (.ics)</button><button class="btn" id="rem-read-all" ${allItems.some(it=>!isRead(it))?'':'disabled'}>全部今日已读</button><button class="btn" id="rem-wecom" hidden>推送到企业微信日程</button><span style="flex:1"></span><button class="btn primary" data-close>关闭</button></div>
    </div>`;
    document.body.appendChild(root);
    root.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>root.remove());
    root.addEventListener('click',e=>{if(e.target===root) root.remove();});
    root.querySelector('#rem-ics').onclick=downloadICS;
    const byKey={}; items.forEach(it=>{byKey[it.key]=it;});
    root.querySelectorAll('.rem-row').forEach(row=>{ row.onclick=e=>{ if(e.target.closest('button')) return; const it=byKey[row.dataset.remKey]; if(it) gotoReminder(it); }; });
    root.querySelectorAll('[data-rem-go]').forEach(b=>b.onclick=e=>{ e.stopPropagation(); const it=byKey[b.dataset.remGo]; if(it) gotoReminder(it); });
    root.querySelectorAll('[data-rem-read]').forEach(b=>b.onclick=e=>{ e.stopPropagation(); const it=byKey[b.dataset.remRead]; remSetRead(it,b.dataset.read!=='1'); root.remove(); openReminderPanel(); updateReminderBadge(); });
    const readAll=root.querySelector('#rem-read-all'); if(readAll) readAll.onclick=()=>{ remSetRead(allItems,true); root.remove(); openReminderPanel(); updateReminderBadge(); };
    const wb=root.querySelector('#rem-wecom'), todayChk=root.querySelector('#rem-wecom-today'), overChk=root.querySelector('#rem-wecom-over'), futChk=root.querySelector('#rem-wecom-future');
    const scopeItems=()=>activeItems.filter(it=>(todayChk&&todayChk.checked&&it.date===todayStr)||(overChk&&overChk.checked&&it.date<todayStr)||(futChk&&futChk.checked&&it.date>todayStr));
    const daysOf=arr=>new Set(arr.map(it=>it.date<=todayStr?todayStr:it.date)).size;
    const updateWb=()=>{ if(wb){ const arr=scopeItems(); wb.textContent=`推送到企业微信日程（${arr.length} 条 / ${daysOf(arr)} 天）`; } };
    [todayChk,overChk,futChk].forEach(c=>{ if(c) c.onchange=updateWb; });
    const wbox=root.querySelector('#rem-wecom-box');
    if(IS_LOCAL_SERVER){
      fetch('/api/wecom/status',{cache:'no-store'}).then(r=>r.json()).then(j=>{
        if(!root.isConnected) return;
        if(j&&j.ok&&j.configured){ if(wbox)wbox.hidden=false; if(wb)wb.hidden=false; }
      }).catch(()=>{});
    }
    if(wb) wb.onclick=async()=>{
      if(true){ toast('作品集演示版不支持推送企业微信'); return; }
      const todo=scopeItems();
      if(!todo.length){ toast('请先勾选推送范围（今天 / 超期 / 未来 14 天）'); return; }
      const old=wb.textContent; wb.disabled=true; wb.textContent='正在推送…';
      try{
        const r=await fetch('/api/wecom/push',{method:'POST',headers:{'Content-Type':'application/json','X-PM-Wecom':'1'},body:JSON.stringify({mode:'digest',projectId:pkey,projectName:PM.project?.name||'',items:todo.map(it=>({key:it.key,date:it.date,type:it.type,title:it.title,meta:it.meta,latest:it.latest}))})});
        const j=await r.json().catch(()=>({ok:false,error:'接口返回异常'}));
        if(!j.ok&&j.error) throw Error(j.error);
        wecomMarkPushed(j.created||[]); wecomMarkPushed(j.updated||[]);
        const n=(j.created||[]).length,u=(j.updated||[]).length,e=(j.errors||[]).length;
        if(e) toast(`已生成 ${n} 天、更新 ${u} 天，失败 ${e} 天：${j.errors[0].error}`);
        else toast(`已生成 ${n} 项目C总日程、更新 ${u} 天（共 ${todo.length} 条提醒）`);
        root.remove(); openReminderPanel();
      }catch(err){ toast('推送失败：'+err.message); wb.disabled=false; wb.textContent=old; }
    };
  }
  function renderHeader(active){
    const el=document.getElementById('topbar');
    if(!el) return;
    const links=[['index.html','总览'],['stages.html','阶段'],['plan.html','计划表'],['daily.html','每日管理'],['gantt.html','甘特图'],['reports.html','周报/月报'],['templates.html','模板库'],['checklists.html','检查清单'],['about.html','作品说明'],['settings.html','设置']];
    const projects=window.Store?window.Store.listProjects():[];
    const curId=window.Store?window.Store.currentId():'';
    const projSel=projects.length?`<select id="proj-select" onchange="if(this.value){Store.setCurrent(this.value);location.href='${active||'index.html'}'}">${projects.map(p=>`<option value="${esc(p.id)}" ${p.id===curId?'selected':''}>${esc(p.name)}${p.isDemo?'（示例）':''}${p.kind==='custom'?'（自定义）':''} · ${esc(p.version)}</option>`).join('')}</select>`:'';
    el.className='topbar';
    el.innerHTML=`<div class="topbar-inner">
      <div class="brand"><span class="brand-mark">技术</span><div><div class="brand-title">技术条线 · 项目管理进度计划表</div><div class="brand-sub">${esc(PM.project?.name||'')} · ${esc(PM.project?.version||'')}</div></div></div>
      <nav class="nav">${links.map(([h,t])=>`<a href="${h}" class="${h===active?'active':''}">${t}</a>`).join('')}</nav>
      <div class="proj-switch">${projSel}<button class="btn remind-btn" id="pm-remind" title="事项跟进 / 对方承诺 / 节点到期提醒">提醒<span class="remind-badge" id="pm-remind-count" hidden>0</span></button><button class="btn" id="pm-save" title="保存当前项目到文件（Ctrl+S；含附件，首次选择位置，之后直接覆盖）">保存</button><button class="btn" id="pm-open" title="打开之前保存的计划表文件（Ctrl+O）">打开</button><a class="btn" href="settings.html?new=1" title="新建/管理项目">＋ 新建</a></div>
    </div>`;
    if(!document.getElementById('pm-showcase-bar')){
      const sb=document.createElement('div'); sb.id='pm-showcase-bar';
      sb.style.cssText='background:#EEF2F7;border-bottom:1px solid #DCE3EC;color:#475569;font-size:12px;line-height:1.5;text-align:center;padding:5px 10px';
      sb.innerHTML='作品集演示版 · 数据为示例数据，修改只保存在你的浏览器，不会上传 · <a href="about.html" style="color:#2F6F9F">查看作品说明</a>';
      el.insertAdjacentElement('afterend',sb);
    }
    const rb=document.getElementById('pm-remind');
    if(rb) rb.onclick=openReminderPanel;
    updateReminderBadge();
    if(!window.__pmReminderTimer){
      window.__pmReminderTimer=setInterval(updateReminderBadge,60000);
    }
    const sv=document.getElementById('pm-save');
    if(sv){ sv.onclick=saveProjectToFile; if(saveHandle&&saveHandleProjectId===(window.Store&&window.Store.currentId())) sv.title='保存到：'+saveHandle.name+'（Ctrl+S）'; }
    const op=document.getElementById('pm-open');
    if(op) op.onclick=openProjectFromFile;
    if(!window.__pmSaveOpenKeys){
      window.__pmSaveOpenKeys=true;
      document.addEventListener('keydown',e=>{
        if(!(e.ctrlKey||e.metaKey)||e.shiftKey||e.altKey) return;
        const k=String(e.key).toLowerCase();
        if(k==='s'){ e.preventDefault(); saveProjectToFile(); }
        else if(k==='o'){ e.preventDefault(); openProjectFromFile(); }
      });
    }
  }

  /* ---------- v0.13 保存到文件 / 打开文件 ---------- */
  const FILE_DB='pm_file_handle', FILE_STORE='handles', FILE_KEY='file:';
  let saveHandle=null, saveHandleProjectId=null, savingFile=false, openingFile=false, fdbp=null;
  const fileKey=projectId=>FILE_KEY+String(projectId||'');
  function fileDb(){
    if(fdbp) return fdbp;
    fdbp=new Promise((resolve,reject)=>{
      if(!window.indexedDB) return reject(new Error('浏览器不支持 IndexedDB'));
      const req=indexedDB.open(FILE_DB,1);
      req.onupgradeneeded=()=>{ const db=req.result; if(!db.objectStoreNames.contains(FILE_STORE)) db.createObjectStore(FILE_STORE); };
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    return fdbp;
  }
  async function handleGet(projectId){
    if(!projectId) return null;
    try{
      const db=await fileDb();
      return await new Promise((resolve,reject)=>{
        const t=db.transaction(FILE_STORE,'readonly'), r=t.objectStore(FILE_STORE).get(fileKey(projectId));
        r.onsuccess=()=>resolve(r.result||null); r.onerror=()=>reject(r.error);
      });
    }catch(e){ return null; }
  }
  async function handleSet(h,projectId){
    if(!projectId) return;
    try{
      const db=await fileDb();
      await new Promise((res,rej)=>{ const t=db.transaction(FILE_STORE,'readwrite'); t.objectStore(FILE_STORE).put(h,fileKey(projectId)); t.oncomplete=res; t.onerror=()=>rej(t.error); });
    }catch(e){}
  }
  async function handleDel(projectId){
    if(!projectId) return;
    try{
      const db=await fileDb();
      await new Promise((res,rej)=>{ const t=db.transaction(FILE_STORE,'readwrite'); t.objectStore(FILE_STORE).delete(fileKey(projectId)); t.oncomplete=res; t.onerror=()=>rej(t.error); });
    }catch(e){}
  }
  // 页面加载时把“当前项目”的保存文件句柄读进内存；不同项目各记各的文件，避免把 A 项目的文件存成 B 项目
  try{
    const pid=window.Store&&window.Store.currentId&&window.Store.currentId();
    if(pid) handleGet(pid).then(h=>{
      if(h){
        saveHandle=h; saveHandleProjectId=pid;
        const btn=document.getElementById('pm-save');
        if(btn) btn.title='保存到：'+h.name;
      }
    });
  }catch(e){}

  function safeName(s){ return String(s||'计划表').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').trim().slice(0,80)||'计划表'; }
  function todayCompact(){
    const d=new Date(), p=n=>String(n).padStart(2,'0');
    return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}`;
  }
  function blobDownload(blob,name){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click();
    setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1500);
  }
  async function pickSaveHandle(suggested){
    if(typeof window.showSaveFilePicker!=='function') return null;
    try{
      return await window.showSaveFilePicker({
        suggestedName:suggested,
        types:[{description:'计划表数据（JSON）',accept:{'application/json':['.json']}}]
      });
    }catch(e){
      if(e.name==='AbortError') return 'abort';
      return null;
    }
  }
  async function ensureSaveHandle(suggested,projectId){
    let h=(saveHandleProjectId===projectId)?saveHandle:null;
    if(h){
      let q='granted';
      try{ q=await h.queryPermission({mode:'readwrite'}); }catch(e){ q='denied'; }
      if(q!=='granted'){ try{ q=await h.requestPermission({mode:'readwrite'}); }catch(e){ q='denied'; } }
      if(q!=='granted') h=null;
    }
    if(!h){
      const picked=await pickSaveHandle(suggested);
      if(picked==='abort') return 'abort';
      if(!picked) return null;
      h=picked; saveHandle=h; saveHandleProjectId=projectId; handleSet(h,projectId);
    }
    return h;
  }
  async function buildSaveData(p){
    const data=window.Store.exportProject(p.id);
    data.app='技术条线项目管理进度计划表';
    data.savedAt=new Date().toISOString();
    let hadAttachments=false;
    if(window.Attachments){
      let size=0; try{ size=await Attachments.totalSize(p.id); }catch(e){}
      hadAttachments=size>0;
      let include=true;
      if(size>80*1024*1024){
        include=confirm(`当前项目附件约 ${Attachments.humanSize(size)}，保存文件会比较大。\n\n确定=连同附件一起保存（换电脑可完整恢复）\n取消=只保存任务数据`);
      }
      if(include){
        try{
          data.attachments=await Attachments.exportAll(p.id);
          data.includeAttachments=data.attachments.length>0;
        }catch(e){
          if(!confirm(`附件读取失败：${e.message}\n\n是否只保存任务数据？`)) throw e;
          data.attachments=[]; data.includeAttachments=false;
        }
      }else{ data.attachments=[]; data.includeAttachments=false; }
    }
    return {data,hadAttachments};
  }
  async function saveProjectToFile(){
    if(savingFile) return;
    const S=window.Store; if(!S) return;
    // 如果正在单元格里输入（尤其是 Ctrl+S），先让输入框失焦，确保这一笔改动已保存
    try{
      const ae=document.activeElement;
      if(ae&&typeof ae.blur==='function'&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) ae.blur();
    }catch(e){}
    const btn=document.getElementById('pm-save'), old=btn?btn.textContent:'保存';
    savingFile=true; if(btn){ btn.disabled=true; btn.textContent='保存中…'; }
    try{
      const p=S.current(), suggested=`${safeName(p.name)}_计划表_${todayCompact()}.json`;
      const h=await ensureSaveHandle(suggested,p.id);
      if(h==='abort'){ toast('已取消保存'); return; }
      const {data,hadAttachments}=await buildSaveData(p);
      const attNote=data.includeAttachments?`（含 ${(data.attachments||[]).length} 个附件）`:(hadAttachments?'（未含附件）':'');
      const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
      if(h){
        try{
          const w=await h.createWritable(); await w.write(blob); await w.close();
          toast(`已保存：${h.name||suggested}${attNote}`);
          if(btn) btn.title='保存到：'+(h.name||suggested);
        }catch(e){
          console.warn('写文件失败',e);
          await handleDel(p.id); saveHandle=null; saveHandleProjectId=null;
          blobDownload(blob,suggested);
          toast('原文件不可写，已下载新文件：'+suggested+attNote);
        }
      }else{
        blobDownload(blob,suggested);
        toast('已下载计划表文件：'+suggested+attNote);
      }
      S.markBackup();
    }catch(e){
      console.error(e);
      toast('保存失败：'+e.message);
    }finally{
      savingFile=false;
      if(btn){ btn.disabled=false; btn.textContent=old; }
    }
  }
  function pickOpenFile(){
    const fallback=()=>new Promise((resolve,reject)=>{
      const inp=document.createElement('input');
      inp.type='file'; inp.accept='.json,application/json'; inp.id='pm-open-file'; inp.style.display='none';
      document.body.appendChild(inp);
      let done=false;
      const finish=v=>{ if(done) return; done=true; inp.remove(); resolve(v); };
      inp.onchange=()=>finish(inp.files[0]?{file:inp.files[0],handle:null}:null);
      inp.onerror=()=>{ if(done) return; done=true; inp.remove(); reject(new Error('无法选择文件')); };
      inp.addEventListener('cancel',()=>finish(null));
      inp.click();
    });
    if(typeof window.showOpenFilePicker!=='function') return fallback();
    return window.showOpenFilePicker({multiple:false,types:[{description:'计划表数据（JSON）',accept:{'application/json':['.json']}}]})
      .then(async arr=>{ const h=arr&&arr[0]; return h?{file:await h.getFile(),handle:h}:null; })
      .catch(e=>{ if(e.name==='AbortError') return null; return fallback(); });
  }
  async function openProjectFromFile(){
    if(openingFile) return;
    const S=window.Store; if(!S) return;
    let picked;
    try{ picked=await pickOpenFile(); }catch(e){ alert('打开失败：'+e.message); return; }
    if(!picked) return;
    const btn=document.getElementById('pm-open'), old=btn?btn.textContent:'打开';
    openingFile=true; if(btn){ btn.disabled=true; btn.textContent='打开中…'; }
    try{
      const {file,handle}=picked;
      let obj;
      try{ obj=JSON.parse((await file.text()).replace(/^﻿/,'')); }
      catch(e){ throw new Error('文件内容不是有效的 JSON'); }
      if(!obj||obj.schema!=='pm-workbench'||!obj.project||!Array.isArray(obj.project.tasks)) throw new Error('不是本工作台保存的计划表文件');
      const existing=S.listProjects().find(x=>x.id===obj.project.id);
      if(existing){
        const when=obj.savedAt?new Date(obj.savedAt).toLocaleString():'未知';
        if(!confirm(`本机已有项目「${existing.name}」。\n\n文件保存时间：${when}\n打开后将用它替换本机项目；本机较新的修改会丢失。\n\n确定=替换并打开\n取消=不打开`)) return;
      }
      const res=S.openProjectFile(obj);
      if((obj.includeAttachments||(obj.attachments&&obj.attachments.length)) && window.Attachments){
        try{
          await Attachments.deleteByProject(res.project.id).catch(()=>{});
          await Attachments.importAll(res.project.id,obj.attachments||[]);
        }catch(e){ alert('项目已打开，但附件恢复失败：'+e.message); }
      }
      if(handle){ saveHandle=handle; saveHandleProjectId=res.project.id; handleSet(handle,res.project.id); }
      S.markBackup();
      toast(`已打开：${res.project.name}${res.replaced?'（已替换本机项目）':''}`);
      setTimeout(()=>{ location.href='plan.html'; },400);
    }catch(e){
      console.error(e);
      alert('打开失败：'+e.message);
    }finally{
      openingFile=false;
      if(btn){ btn.disabled=false; btn.textContent=old; }
    }
  }

  function showSyncBanner(){
    if(document.getElementById('pm-sync-banner')) return;
    const d=document.createElement('div'); d.id='pm-sync-banner';
    d.style.cssText='position:relative;z-index:290;background:#DBEAFE;color:#1E3A8A;border-bottom:1px solid #BFDBFE;padding:8px 14px;font-size:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-family:"Microsoft YaHei","PingFang SC",system-ui,sans-serif';
    d.innerHTML='<b>提示：</b>另一个标签页修改了项目数据，本页数据可能已过期。<button class="r" style="border:1px solid #93C5FD;background:#fff;color:#1E40AF;border-radius:6px;padding:3px 9px;font-size:11px;cursor:pointer">刷新本页</button><button class="x" style="border:0;background:none;color:#64748B;font-size:15px;cursor:pointer">×</button>';
    d.querySelector('.r').onclick=()=>location.reload();
    d.querySelector('.x').onclick=()=>d.remove();
    document.body.insertBefore(d,document.body.firstChild);
  }
  window.addEventListener('storage',e=>{ if(e.key==='pm_workbench_v1') showSyncBanner(); });

  function fileHref(p){ return encodeURI(String(p||'')).replace(/#/g,'%23').replace(/\?/g,'%3F'); }
  async function copyText(txt){
    try{ await navigator.clipboard.writeText(txt); return true; }
    catch(e){
      const ta=document.createElement('textarea'); ta.value=txt; document.body.appendChild(ta); ta.select();
      try{document.execCommand('copy');}catch(_){}
      document.body.removeChild(ta); return true;
    }
  }
  async function copyPath(p){
    if(location.protocol==='file:'){
      const abs=new URL(fileHref(p),location.href).href;
      await copyText(decodeURI(abs.replace('file:///','')).replace(/\//g,'\\'));
      toast('路径已复制');
      return;
    }
    try{
      const r=await fetch('/api/path?path='+encodeURIComponent(p),{cache:'no-store'});
      const j=await r.json();
      if(r.ok&&j&&j.ok){ await copyText(j.path); toast('路径已复制'); return; }
    }catch(e){}
    await copyText(p); toast('已复制相对路径');
  }
  async function openLocalFile(path, folder=false){
    if(!path) return;
    if(!IS_LOCAL_SERVER){ toast('作品集演示版：模板原件不随网页发布，此处仅展示模板库结构与字段'); return; }
    const p=String(path).trim().replace(/^"|"$/g,'');
    const isAbs=/^(?:[A-Za-z]:[\\/]|\\\\|\/\/)/.test(p);
    const looksFolder=/[\\/]$/.test(p);
    const wantFolder=!!folder||looksFolder;
    const what=wantFolder?'文件夹':'文件';
    if(location.protocol==='file:'){
      if(isAbs){ await copyText(p); toast('已复制'+what+'路径，请粘贴到资源管理器打开'); }
      else if(!wantFolder) window.open(fileHref(p),'_blank');
      return;
    }
    const openFolder=async()=>{
      const r=await fetch('/api/open-any?path='+encodeURIComponent(p)+'&folder=1',{cache:'no-store',headers:{'X-PM-Open':'1'}});
      const j=await r.json().catch(()=>null);
      if(r.ok&&j&&j.ok){ toast('已在资源管理器打开文件夹'); return {ok:true}; }
      return {ok:false,error:(j&&j.error)||('HTTP '+r.status)};
    };
    try{
      if(wantFolder){
        const fr=await openFolder();
        if(fr.ok) return;
        throw new Error(fr.error||'无法打开文件夹');
      }
      const r=await fetch('/api/open?path='+encodeURIComponent(p),{cache:'no-store'});
      const j=await r.json().catch(()=>null);
      if(r.ok&&j&&j.ok){ toast('已用本机默认程序打开'); return; }
      let lastErr=(j&&j.error)||('HTTP '+r.status);
      if(isAbs){
        const r2=await fetch('/api/open-any?path='+encodeURIComponent(p),{cache:'no-store',headers:{'X-PM-Open':'1'}});
        const j2=await r2.json().catch(()=>null);
        if(r2.ok&&j2&&j2.ok){ toast('已用本机默认程序打开'); return; }
        lastErr=(j2&&j2.error)||lastErr;
      }
      // 路径其实是文件夹时，自动按文件夹再试一次
      if(/文件夹/.test(lastErr)){
        const fr=await openFolder();
        if(fr.ok) return;
        lastErr=fr.error||lastErr;
      }
      throw new Error(lastErr);
    }catch(e){
      // 文件打不开时，尝试打开它所在的文件夹
      if(!wantFolder&&isAbs){
        try{
          const parent=p.replace(/[\\/][^\\/]*$/,'');
          if(parent&&parent!==p){
            const rp=await fetch('/api/open-any?path='+encodeURIComponent(parent)+'&folder=1',{cache:'no-store',headers:{'X-PM-Open':'1'}});
            const jp=await rp.json().catch(()=>null);
            if(rp.ok&&jp&&jp.ok){ toast('文件未能直接打开，已打开所在文件夹'); return; }
          }
        }catch(_){}
      }
      await copyText(p).catch(()=>{});
      toast('未能直接打开：'+(e&&e.message?e.message:'未知原因')+'；路径已复制');
    }
  }
  function openLocalPath(ev,el){
    if(ev&&ev.preventDefault) ev.preventDefault();
    const p=el&&el.getAttribute?el.getAttribute('data-path'):'';
    if(p) openLocalFile(p);
    return false;
  }
  let toastTimer=null;
  function toast(msg){
    let el=document.getElementById('toast');
    if(!el){ el=document.createElement('div'); el.id='toast'; el.style.cssText='position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#111827;color:#fff;padding:9px 16px;border-radius:8px;font-size:12.5px;z-index:99;box-shadow:0 8px 24px rgba(0,0,0,.2);transition:.2s;opacity:0'; document.body.appendChild(el); }
    el.textContent=msg; el.style.opacity='1';
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>{el.style.opacity='0';},1800);
  }

  function taskById(id){ return (PM.tasks||[]).find(t=>t.id===id); }
  function curatedById(id){ return (TPL.curated||[]).find(c=>c.id===id); }
  function stageOf(id){ return (PM.stages||[]).find(s=>s.id===id); }
  function stageColor(id){ return stageOf(id)?.color || '#64748B'; }

  function actionDate(t,at){
    if(!t.start||!t.end) return '—';
    const s=new Date(t.start+'T00:00:00'), e=new Date(t.end+'T00:00:00');
    const d=new Date(s.getTime()+(e.getTime()-s.getTime())*at);
    const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,'0'), day=String(d.getDate()).padStart(2,'0');
    return `${y}-${m}-${day}`;
  }

  function quickCalc(id){
    const root=document.getElementById('pm-quick-edit'); if(!root||root.dataset.id!==id) return;
    const s=root.querySelector('#qe-start').value, raw=root.querySelector('#qe-dur').value;
    if(!s||raw==='') return;
    const n=Number(raw); if(!Number.isFinite(n)||n<0) return;
    const end=window.Store.calcEnd(s,n); if(end) root.querySelector('#qe-end').value=end;
  }
  function quickDiscChange(el){
    const root=el.closest&&el.closest('#pm-quick-edit'); if(!root) return;
    const all=root.querySelector('.qe-disc[value="全专业"]'); if(!all) return;
    if(el.value==='全专业'&&el.checked){ root.querySelectorAll('.qe-disc').forEach(x=>{ if(x!==el) x.checked=false; }); }
    else if(el.value!=='全专业'&&el.checked){ all.checked=false; }
  }
  function saveQuickEdit(id){
    const root=document.getElementById('pm-quick-edit'); if(!root||root.dataset.id!==id) return;
    const t=(window.PM&&window.PM.tasks||[]).find(x=>x.id===id); if(!t) return;
    const start=root.querySelector('#qe-start').value||null;
    const durRaw=root.querySelector('#qe-dur').value;
    const duration=durRaw===''?null:Number(durRaw);
    if(duration!==null&&(!Number.isFinite(duration)||duration<0)){ alert('标准工期需为非负数字'); return; }
    let end=root.querySelector('#qe-end').value||null;
    if(!end&&start&&durRaw!=='') end=window.Store.calcEnd(start,duration);
    const actual=root.querySelector('#qe-actual').value||null;
    const owner=root.querySelector('#qe-owner').value.trim();
    let discs=[...root.querySelectorAll('.qe-disc:checked')].map(x=>x.value);
    if(discs.includes('全专业')) discs=['全专业'];
    const patch={start,end,duration,actual,owner,disciplines:discs};
    if(actual!==(t.actual||null)){ patch.statusManual=false; if(actual) patch.actualText=''; }
    window.Store.updateTask(id,patch);
    const card=document.getElementById('card');
    if(card){ const nt=(window.PM.tasks||[]).find(x=>x.id===id); card.innerHTML=renderTaskDetail(nt||t); }
    else { openTask(id); }
    document.dispatchEvent(new CustomEvent('pm:task-updated',{detail:{id}}));
    toast('已保存');
  }

  function refreshTaskDetail(id){
    const t=(window.PM&&window.PM.tasks||[]).find(x=>x.id===id);
    if(!t) return;
    const card=document.getElementById('card');
    if(card){
      card.innerHTML=renderTaskDetail(t);
    }else{
      ensureDrawer(); drawerTaskId=id; drawer.innerHTML=renderTaskDetail(t);
    }
    document.dispatchEvent(new CustomEvent('pm:task-updated',{detail:{id}}));
  }
  function removeTaskTemplate(taskId,tplId){
    const t=(window.PM&&window.PM.tasks||[]).find(x=>x.id===taskId); if(!t) return;
    if(!confirm('从当前任务移除该模板关联？不会删除模板库文件。')) return;
    window.Store.updateTask(taskId,{templates:(t.templates||[]).filter(x=>x!==tplId)});
    refreshTaskDetail(taskId); toast('已移除关联');
  }
  function replaceTemplateFile(taskId,tplId){
    if(true){ alert('作品集演示版：模板原件不随网页发布，不支持替换模板文件。'); return; }
    const inp=document.createElement('input'); inp.type='file';
    inp.onchange=async()=>{
      const f=inp.files[0]; if(!f) return;
      try{
        toast('上传中…');
        const r=await fetch('/api/template-upload?name='+encodeURIComponent(f.name),{method:'POST',body:f});
        const j=await r.json().catch(()=>null);
        if(!r.ok||!j||!j.ok) throw new Error((j&&j.error)||('HTTP '+r.status));
        window.TemplateStore.update(tplId,{path:j.path,name:j.name,ext:j.ext,sizeText:window.Attachments?Attachments.humanSize(j.size):''});
        toast('已替换文件：'+j.name);
        refreshTaskDetail(taskId);
      }catch(e){ alert('替换失败：'+e.message); }
    };
    inp.click();
  }
  function closeTplPicker(){ const el=document.getElementById('pm-tpl-picker'); if(el) el.remove(); }
  function openTplPicker(taskId){
    closeTplPicker();
    const t=(window.PM&&window.PM.tasks||[]).find(x=>x.id===taskId); if(!t) return;
    const cur=new Set(t.templates||[]);
    const list=(window.TPL.curated||[]).map(c=>`<label class="chk tpl-pick-item" data-label="${esc((c.label+' '+(c.tag||'')+' '+(c.name||'')).toLowerCase())}"><input type="checkbox" value="${esc(c.id)}" ${cur.has(c.id)?'checked':''}> <span>${esc(c.label)}</span> <span class="small muted">${esc(c.tag||'')}</span></label>`).join('');
    const root=document.createElement('div'); root.id='pm-tpl-picker'; root.className='modal-overlay open';
    root.innerHTML=`<div class="modal-card" style="max-width:760px">
      <div class="modal-h"><h3>添加/更新模板与制度</h3><button class="x" data-close>×</button></div>
      <div class="modal-b">
        <div class="small muted" style="margin-bottom:8px">勾选要关联到当前任务的模板；点“替换文件”可直接更新某个模板的文件；上传新文件会添加到模板库并自动关联。</div>
        <input class="input search" id="tpl-pick-q" placeholder="搜索模板 / 制度…" style="width:100%;margin-bottom:8px">
        <div class="tpl-pick-list" id="tpl-pick-list">${list||'<div class="muted small">模板库为空</div>'}</div>
        <div style="margin-top:12px;border-top:1px solid var(--line);padding-top:10px">
          <h4 style="margin:0 0 7px"><span class="bar"></span>上传新的制度/模板</h4>
          <div class="form-grid">
            <div class="field span2"><label>名称 *</label><input id="tp-label" placeholder="如 产品设计管理办法（2027版）"></div>
            <div class="field"><label>标签</label><input id="tp-tag" placeholder="如 总纲·制度"></div>
            <div class="field"><label>类型</label><select id="tp-kind"><option>制度</option><option>模板</option><option>流程</option><option>清单</option><option>指引</option><option>案例</option></select></div>
            <div class="field span4"><label>文件 *</label><input type="file" id="tp-file"><span id="tp-status" class="small muted"></span></div>
          </div>
          <button class="btn primary" id="tp-upload" style="margin-top:8px">上传并关联到当前任务</button>
        </div>
      </div>
      <div class="modal-f"><a class="btn" href="templates.html#manage" target="_blank">模板库管理</a><span style="flex:1"></span><button class="btn" data-close>取消</button><button class="btn primary" id="tp-save">保存关联</button></div>
    </div>`;
    document.body.appendChild(root);
    root.querySelectorAll('[data-close]').forEach(b=>b.onclick=closeTplPicker);
    root.addEventListener('click',e=>{ if(e.target===root) closeTplPicker(); });
    const q=root.querySelector('#tpl-pick-q');
    q.addEventListener('input',()=>{
      const s=q.value.trim().toLowerCase();
      root.querySelectorAll('.tpl-pick-item').forEach(el=>{ el.style.display=!s||el.dataset.label.includes(s)?'':'none'; });
    });
    root.querySelector('#tp-save').onclick=()=>{
      const ids=[...root.querySelectorAll('#tpl-pick-list input:checked')].map(x=>x.value);
      window.Store.updateTask(taskId,{templates:ids});
      closeTplPicker(); refreshTaskDetail(taskId); toast('模板关联已保存');
    };
    root.querySelector('#tp-upload').onclick=async()=>{
      const label=root.querySelector('#tp-label').value.trim();
      const file=root.querySelector('#tp-file').files[0];
      const status=root.querySelector('#tp-status');
      if(!label||!file){ alert('请填写名称并选择文件'); return; }
      if(true){ status.textContent='作品集演示版：不支持上传模板文件。'; return; }
      status.textContent='上传中…';
      try{
        const r=await fetch('/api/template-upload?name='+encodeURIComponent(file.name),{method:'POST',body:file});
        const j=await r.json().catch(()=>null);
        if(!r.ok||!j||!j.ok) throw new Error((j&&j.error)||('HTTP '+r.status));
        const nt=window.TemplateStore.add({label,tag:root.querySelector('#tp-tag').value.trim(),kind:root.querySelector('#tp-kind').value,path:j.path,name:j.name,ext:j.ext,sizeText:window.Attachments?Attachments.humanSize(j.size):''});
        const ids=new Set([...root.querySelectorAll('#tpl-pick-list input:checked')].map(x=>x.value)); ids.add(nt.id);
        window.Store.updateTask(taskId,{templates:[...ids]});
        closeTplPicker(); refreshTaskDetail(taskId); toast('已上传并关联：'+label);
      }catch(e){ status.textContent='上传失败：'+e.message; }
    };
  }

  let drawerTab='matters', drawerTaskId=null, logEdit=null, mattersShowAll=false;
  const LOG_LABEL={todo:'待办',doing:'推进中',done:'已完成',carried:'已转明日'};
  function logToday(){const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;}
  function logWeekday(date){return ['周日','周一','周二','周三','周四','周五','周六'][new Date(date+'T00:00:00Z').getUTCDay()];}
  function shortDate(s){const v=fmt(s); return v==='—'?'—':v.slice(5);}
  function logCategory(t){
    const s=[t.stageName,t.name,t.typeName].join(' ');
    if(/报建|证照|审批|规划许可|施工证|预售|备案|验收/.test(s)) return 'permit';
    if(/招采|招标|合约|采购|定标/.test(s)) return 'procure';
    if(/成本|指标|测算|限额|造价/.test(s)) return 'cost';
    if(/营销|销售|客关|客服|交付/.test(s)) return 'market';
    if(/图|方案|设计|深化|会签|审图|扩初/.test(s)) return 'drawing';
    if(/现场|施工|样板|巡查|变更|签证/.test(s)) return 'site';
    if(/会|汇报|沟通|评审|决策/.test(s)) return 'meeting';
    return 'design';
  }
  function logParty(t){
    const stage=t.stageName||'', d=(t.disciplines||[])[0]||'';
    if(/方案设计|投前与启动/.test(stage)) return '建筑方案院';
    if(/报建/.test(stage)) return '开发报建';
    if(d==='园林') return '园林';
    if(d==='室内'||d==='精装') return '装修';
    if(d==='勘察') return '勘察';
    if(d==='市政'||d==='开发') return '开发报建';
    if(d==='营销'||d==='客关'||d==='成本') return '公司内部';
    if(['建筑','结构','水暖','电气','设备'].includes(d)) return '施工图院';
    return '公司内部';
  }
  const WORK_PARTIES=['建筑方案院','城市设计','地库院','人防院','园林','装修','施工图院','交通咨询','勘察','装配式','开发报建','公司内部','其他'];
  const WI_LABEL={open:'推进中',waiting:'等反馈',blocked:'受阻/需决策',closed:'已闭环'};
  function wiLabel(s){ return WI_LABEL[s]||s||'推进中'; }
  function wiPartyOptions(sel){
    return `<option value="">不指定协同方</option>`+WORK_PARTIES.map(p=>`<option value="${esc(p)}" ${p===sel?'selected':''}>${esc(p)}</option>`).join('');
  }

  function quickEditHtml(t){
    return `<div class="sec" id="pm-quick-edit" data-id="${t.id}">
      <h4><span class="bar"></span>计划与责任</h4>
      <div class="qe-grid">
        <label class="qe-field">计划开始<input type="date" id="qe-start" value="${t.start||''}" onchange="PMU.quickCalc('${t.id}')"></label>
        <label class="qe-field">标准工期（天）<input type="number" min="0" step="1" id="qe-dur" value="${t.duration??''}" oninput="PMU.quickCalc('${t.id}')"></label>
        <label class="qe-field">计划完成<input type="date" id="qe-end" value="${t.end||''}"></label>
        <label class="qe-field">实际完成<input type="date" id="qe-actual" value="${t.actual||''}"></label>
        <label class="qe-field" style="grid-column:1/-1">责任人<input type="text" id="qe-owner" value="${esc(t.owner||'')}" placeholder="暂时可留空，后续直接填责任人姓名"></label>
      </div>
      <div class="qe-label">专业（可多选）</div>
      <div class="qe-check-grid">${(PM.disciplines||[]).map(d=>`<label class="chk"><input type="checkbox" class="qe-disc" value="${esc(d)}" ${(t.disciplines||[]).includes(d)?'checked':''} onchange="PMU.quickDiscChange(this)"> ${esc(d)}</label>`).join('')}</div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:9px;flex-wrap:wrap">
        <button class="btn primary" onclick="PMU.saveQuickEdit('${t.id}')">保存修改</button>
        <span class="small muted">改计划开始或标准工期，计划完成自动按“开始 + 工期（天）”计算</span>
      </div>
    </div>`;
  }

  function logFormHtml(t,rec){
    const statusVal=rec?(rec.blocked?'blocked':(rec.waiting?'waiting':(rec.status==='done'?'done':'doing'))):'doing';
    const d=rec?rec.date:logToday();
    return `<div class="log-form" id="task-log-form">
      <div class="log-form-h"><div><b>${rec?'编辑 '+esc(String(rec.date||'').slice(5))+' 的推进记录':'记录今天推进到哪一步'}</b><span>保存后同步到当天“每日管理”；这里只改这条过程记录</span></div>${rec?`<button class="btn sm" onclick="PMU.cancelTaskLogEdit('${t.id}')">取消编辑</button>`:''}</div>
      <div class="log-grid">
        <label>日期<input id="log-date" type="date" value="${esc(d)}" ${rec?'disabled':''}></label>
        <label>本次推进<select id="log-status"><option value="doing" ${statusVal==='doing'?'selected':''}>正常推进</option><option value="waiting" ${statusVal==='waiting'?'selected':''}>等对方反馈</option><option value="blocked" ${statusVal==='blocked'?'selected':''}>受阻/需决策</option><option value="done" ${statusVal==='done'?'selected':''}>本步已处理</option></select></label>
        <label>时间<input id="log-time" type="time" value="${esc(rec?(rec.time||''):'')}"></label>
      </div>
      <label class="log-text-label">推进内容 *<textarea id="log-text" rows="3" placeholder="例：完成总图意见回复，规划局确认间距；下一步补人防叠图。">${esc(rec?rec.title:'')}</textarea></label>
      <div class="log-grid2">
        <label>结果 / 输出<input id="log-result" value="${esc(rec?(rec.result||''):'')}" placeholder="例：规划局口头确认，待正式回复"></label>
        <label>卡点 / 需协调<input id="log-blocker" value="${esc(rec?(rec.blocker||''):'')}" placeholder="例：人防院图纸未到，需开发协调"></label>
      </div>
      <div class="log-submit"><button class="btn primary" onclick="PMU.saveTaskLog('${t.id}')">${rec?'保存修改':'保存推进记录'}</button><span class="small muted">${rec?'':'“本步已处理”只结束这条记录，不会把阶段节点设为完成'}</span></div>
    </div>`;
  }

  function taskLogTimeline(t,logs){
    if(!logs.length) return `<div class="log-empty">还没有工作记录。每天把这一段做完的事记一句，会自动进入当天“每日管理”，也能在这里回看整个推进过程。</div>`;
    const groups=[];
    logs.forEach(x=>{ let g=groups.find(y=>y.date===x.date); if(!g){g={date:x.date,items:[]};groups.push(g);} g.items.push(x); });
    return `<div class="log-timeline">${groups.map(g=>`<div class="log-day">
      <div class="log-day-h"><b>${esc(g.date)} ${logWeekday(g.date)}</b><span>${g.items.length} 条</span></div>
      ${g.items.map(x=>{
        const st=x.blocked?'blocked':(x.status||'doing');
        const label=x.blocked?'受阻':(x.waiting?'等反馈':(x.status==='done'?'本步已处理':(LOG_LABEL[x.status]||'推进中')));
        return `<div class="log-item">
          <span class="log-dot ${st==='done'?'done':st==='blocked'?'blocked':'doing'}"></span>
          <div class="log-main">
            <div class="log-meta"><span class="log-status ${st==='done'?'done':st==='blocked'?'blocked':''}">${esc(label)}</span><span>${esc(x.time||'—')}</span>${x.promiseDate?`<span>对方承诺 ${fmt(x.promiseDate)}</span>`:''}<span class="log-src">${x.source==='task-log'?'任务记录':'每日管理'}</span>${x.workId?`<span class="log-work">已归入事项</span>`:`<button class="log-work un" onclick="PMU.assignLog('${t.id}','${x.date}','${x.id}')">未归入事项 · 归入</button>`}</div>
            <div class="log-text">${esc(x.title)}</div>
            ${x.result?`<div class="log-result">结果：${esc(x.result)}</div>`:''}
            ${x.blocker?`<div class="log-blocker">卡点：${esc(x.blocker)}</div>`:''}
          </div>
          <div class="log-actions"><button class="btn sm" onclick="PMU.editTaskLog('${t.id}','${x.date}','${x.id}')">编辑</button><button class="btn sm danger" onclick="PMU.deleteTaskLog('${t.id}','${x.date}','${x.id}')">删除</button></div>
        </div>`;
      }).join('')}
    </div>`).join('')}</div>`;
  }

  function renderMattersPane(t){
    let items=[];
    try{ items=(window.Store.workItems?window.Store.workItems(t.id):[])||[]; }catch(e){ items=[]; }
    const open=items.filter(w=>w.status!=='closed');
    const closed=items.filter(w=>w.status==='closed');
    const logs=(window.Store.taskLogs?window.Store.taskLogs(t.id):[])||[];
    const unassigned=logs.filter(x=>!x.workId);
    const today=logToday();
    const ddiff=d=>{ if(!d) return null; return Math.round((new Date(d+'T00:00:00')-new Date(today+'T00:00:00'))/86400000); };
    const rel=d=>{const n=ddiff(d); if(n===null) return ''; return n===0?'今天':n===1?'明天':n===-1?'昨天':n<0?`超期 ${-n} 天`:`${n} 天后`;};
    const dcls=d=>{const n=ddiff(d); return n===null?'':n<0?'over':n===0?'due':'';};
    const short=d=>d?String(d).slice(5):'';
    const score=w=>{
      const ds=[w.nextFollowUp,w.promiseDate].filter(Boolean).map(ddiff);
      if(ds.some(n=>n<0)) return 0;
      if(ds.some(n=>n===0)) return 1;
      if(w.status==='blocked') return 2;
      if(w.status==='waiting') return 3;
      if(ds.length) return 4;
      return 5;
    };
    const prank=w=>({high:0,normal:1,low:2}[w.priority||'normal']??1);
    const sorted=open.slice().sort((a,b)=>score(a)-score(b)||prank(a)-prank(b)||String(a.nextFollowUp||a.promiseDate||'9999').localeCompare(String(b.nextFollowUp||b.promiseDate||'9999'))||String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
    const shown=mattersShowAll?sorted:sorted.slice(0,6);
    const overdue=open.filter(w=>[w.nextFollowUp,w.promiseDate].some(d=>d&&ddiff(d)<0)).length;
    const dueToday=open.filter(w=>[w.nextFollowUp,w.promiseDate].some(d=>d===today)).length;
    const card=w=>{
      const records=w.records||[];
      const latest=w.latest||records[0];
      const fs=(w.files||[]).filter(f=>f.status!=='作废');
      const lastFile=fs[0];
      const dates=[];
      if(w.nextFollowUp) dates.push(`<span class="wi-time ${dcls(w.nextFollowUp)}"><b>下次跟进</b>${short(w.nextFollowUp)} · ${rel(w.nextFollowUp)}</span>`);
      if(w.promiseDate) dates.push(`<span class="wi-time ${dcls(w.promiseDate)}"><b>对方承诺</b>${short(w.promiseDate)} · ${rel(w.promiseDate)}</span>`);
      return `<div class="wi-card ${w.status}" data-work-id="${esc(w.id)}">
        <div class="wi-top"><span class="wi-status ${w.status}">${wiLabel(w.status)}</span>${w.priority==='high'?'<span class="wi-pri" title="高优先级">高</span>':''}<b class="wi-title">${esc(w.title)}</b>${w.party?`<span class="wi-party">${esc(w.party)}</span>`:''}<button class="wi-edit" title="编辑事项名称/安排" aria-label="编辑事项" onclick="PMU.editWorkItem('${t.id}','${w.id}')">${ICON_EDIT}</button></div>
        <div class="wi-latest-block">
          <div class="wi-latest-date">${latest?`最新 ${short(latest.date)}`:'还没有记录'}</div>
          <div class="wi-latest-text">${latest?esc(latest.title):'点“记录”写今天推进到哪一步'}</div>
          ${latest&&latest.result?`<div class="wi-latest-result" title="${esc(latest.result)}">结果：${esc(latest.result)}</div>`:''}
        </div>
        <div class="wi-times">${dates.join('')||'<span class="wi-time muted">未设置跟进/承诺时间</span>'}${w.targetDate?`<span class="wi-time"><b>目标</b>${short(w.targetDate)}</span>`:''}</div>
        ${w.scope?`<div class="wi-sub">范围 ${esc(w.scope)}</div>`:''}
        <div class="wi-actions">
          ${w.status==='closed'?`<button class="btn sm" onclick="PMU.reopenWorkItem('${t.id}','${w.id}')">重开</button>`:`<button class="btn sm primary" onclick="PMU.openQuickLog('${t.id}',{workId:'${w.id}'})">记录</button>`}
          <button class="btn sm" title="添加成果文件：路径/文件夹/本机文件" onclick="PMU.workFiles('${t.id}','${w.id}')">成果 ${fs.length||''}${lastFile?` · ${esc(lastFile.version||'V1')}`:''}</button>
          <button class="btn sm" onclick="PMU.toggleWorkItemRecords('wi-tl-${w.id}')">展开记录 ${records.length}</button>
          ${w.status==='closed'?'':`<button class="btn sm wi-close" title="确认这件事项已闭环" onclick="PMU.closeWorkItem('${t.id}','${w.id}')">闭环</button>`}
        </div>
        <div class="wi-timeline" id="wi-tl-${w.id}" hidden>${taskLogTimeline(t,records)}</div>
      </div>`;
    };
    return `<div class="wi-head-actions"><button class="pane-add" title="新建一件推进事项并记下第一条进展" onclick="PMU.openQuickLog('${t.id}',{mode:'matter'})">${ICON_PLUS}<span>新建事项</span></button><span class="wi-summary">未闭环 <b>${open.length}</b>${dueToday?` · <b class="due">今日 ${dueToday}</b>`:''}${overdue?` · <b class="over">超期 ${overdue}</b>`:''}</span></div>
      ${shown.length?shown.map(card).join(''):'<div class="log-empty">还没有推进事项。点上方“＋ 新建事项”，记下第一条进展即可建立事项。</div>'}
      ${sorted.length>shown.length?`<button class="btn sm wi-more" onclick="PMU.mattersMore()">显示剩余 ${sorted.length-shown.length} 件</button>`:''}
      ${closed.length?`<details class="wi-closed"><summary>已闭环事项 ${closed.length}</summary>${closed.map(card).join('')}</details>`:''}
      ${unassigned.length?`<details class="wi-unassigned" open><summary>未归入事项的记录 ${unassigned.length} 条 <span>归入后就会出现在上面的推进事项里</span></summary>
        ${unassigned.slice(0,5).map(x=>`<div class="wi-unassigned-row">
          <div class="wi-unassigned-main"><b>${esc(x.title)}</b><div class="meta">${esc(x.date)}${x.result?' · '+esc(x.result):''}${x.blocker?' · 卡点：'+esc(x.blocker):''}</div></div>
          <button class="btn sm primary" onclick="PMU.assignLog('${t.id}','${x.date}','${x.id}')">归入事项</button>
        </div>`).join('')}
        ${unassigned.length>5?`<div class="small muted" style="padding:5px 2px">还有 ${unassigned.length-5} 条，可在“工作记录”查看</div>`:''}
      </details>`:''}`;
  }

  function renderLogsPane(t,logs){
    const days=new Set(logs.map(x=>x.date)).size;
    const last=logs[0];
    const rec=logEdit?logs.find(x=>x.date===logEdit.date&&x.id===logEdit.id):null;
    return `<div class="pane-head"><button class="pane-add" title="新增一条工作记录" onclick="PMU.openQuickLog('${t.id}',{mode:'record'})">${ICON_PLUS}<span>新建记录</span></button><span class="small muted">按日期汇总，与“每日管理”同一份数据</span></div>
    <div class="pane-meta">共 <b>${logs.length}</b> 条 · 覆盖 <b>${days}</b> 天 · 最近 <b>${last?esc(String(last.date||'').slice(5)):'—'}</b></div>
    ${rec?logFormHtml(t,rec):''}
    ${taskLogTimeline(t,logs)}`;
  }

  function renderOverviewPane(t){
    const custom=window.PM?.project?.kind==='custom';
    const actions=(t.actions||[]).map(a=>`<div class="step"><div class="t">${esc(actionDate(t,a.at))} · ${esc(a.owner||'')}</div><div class="n">${esc(a.name)}</div><div class="o">输出：${esc(a.output||'')}</div></div>`).join('');
    const resultFiles=t.resultFiles||[];
    const outputs=t.outputs||[];
    const pathRefs=resultFiles.filter(f=>f.kind==='path');
    const ext=name=>{const m=String(name||'').match(/\.([a-z0-9]{1,6})$/i);return m?m[1].toUpperCase():'FILE';};
    return `<div class="sec result-sec">
        <div class="sec-head"><h4><span class="bar"></span>成果物 <span class="pill">${outputs.length+resultFiles.length}</span></h4>
          <div style="display:flex;align-items:center;gap:6px">${pathRefs.length?`<button class="btn sm" title="检查路径当前是否可访问" onclick="PMU.checkPaths(this)">检查路径</button>`:''}
          <button class="btn sm" title="可粘贴共享盘文件/文件夹路径，也可选择本机文件" onclick="PMU.uploadTaskResults('${t.id}')">＋ 添加成果</button></div></div>
        <div class="result-tags">${outputs.map(o=>`<span class="pill">${esc(o)}</span>`).join('')||'<span class="muted small">未明确成果物名称，可先用下方“添加成果”引用路径或上传文件</span>'}</div>
        ${resultFiles.length?`<div class="result-files">${resultFiles.map(f=>{
          const isPath=f.kind==='path';
          return `<div class="result-file">
          <span class="rf-ext ${isPath?'rf-path':''}">${isPath?esc(f.isFolder?'DIR':'PATH'):esc(ext(f.name))}</span>
          <div class="rf-main"><div class="rf-name" title="${esc(isPath?(f.path||f.name):f.name)}">${esc(f.name)}</div><div class="rf-meta" ${isPath?`title="${esc(f.path||'')}"`:''}>${isPath?`<span class="path-check" data-path-check="${esc(f.path||'')}">${f.isFolder?'文件夹':'路径'}</span> ${esc(f.path||'')}`:((window.Attachments?Attachments.humanSize(f.size):'')||'')}${f.createdAt?' · '+esc(String(f.createdAt).slice(0,10)):''}</div></div>
          <div class="rf-actions"><button class="btn sm" onclick="PMU.openTaskFile('${t.id}','resultFiles','${f.id}')">${f.isFolder?'打开文件夹':'打开'}</button>
          ${isPath?`<button class="btn sm" title="修改这条成果的路径" onclick="PMU.editTaskPath('${t.id}','resultFiles','${f.id}')">改路径</button>`:''}
          <button class="btn sm danger" onclick="PMU.deleteTaskResult('${t.id}','${f.id}')">删除</button></div>
        </div>`;}).join('')}</div>`:`<div class="result-empty">还没有成果文件。节点的图纸、批复、文本等成果可粘贴共享盘文件/文件夹路径，也可选择本机小文件上传；上传文件随右上角“保存”导出，自动备份不含附件。</div>`}
      </div>
      ${custom?`<div class="sec"><h4><span class="bar"></span>工作信息</h4>
        <p style="font-size:12.5px;color:#374151;margin:0">分类：${esc(t.workCategory||'其他')} · 责任人：${esc(t.owner||'未指定')} · 计划完成：${esc(t.end||'未定')} · 实际完成：${esc(t.actual||'—')}</p>
        ${t.remark?`<p class="small muted" style="margin:6px 0 0">备注 / 下一步：${esc(t.remark)}</p>`:''}
        <p class="small muted" style="margin:6px 0 0">名称、分类、责任人、截止在计划表“工作清单”卡片的“编辑”里修改。</p>
      </div>`:`<div class="sec"><h4><span class="bar"></span>前置条件</h4>
        <p style="font-size:12.5px;color:#374151;margin:0">${esc(t.pre||'上道设计成果/会签版完成，具备启动条件')}</p>
        ${t.progressNote?`<p class="small muted" style="margin:6px 0 0">原表进度说明：${esc(t.progressNote)}</p>`:''}
      </div>`}
      ${actions?`<div class="sec"><h4><span class="bar"></span>计划动作链</h4><div class="chain">${actions}</div></div>`:''}
      ${t.risk?`<div class="sec"><h4><span class="bar"></span>风险提示</h4><p style="font-size:12.5px;color:#B4424E;margin:0">${esc(t.risk)}</p></div>`:''}
      <details class="drawer-details"><summary>原表信息 / 数据提示</summary>
        <div class="small muted" style="margin:6px 0">原表行号：第 ${t.row} 行</div>
        <table style="width:100%;font-size:11.5px;color:#475569;border-collapse:collapse">
          <tr><td style="padding:3px 0;width:110px">运营节点级别</td><td>${esc(t.opLevel||'—')}</td></tr>
          <tr><td style="padding:3px 0">是否公司考核</td><td>${esc(t.assess||'—')}</td></tr>
          <tr><td style="padding:3px 0">成果栏原文</td><td>${esc(t.deliverableRaw||'（空）')}</td></tr>
          <tr><td style="padding:3px 0">原表备注</td><td>${esc(t.remark||'—')}</td></tr>
          <tr><td style="padding:3px 0">情况说明</td><td>${esc(t.statusNote||'—')}</td></tr>
          <tr><td style="padding:3px 0">原表专业</td><td>${esc(t.discipline||'—')}</td></tr>
          <tr><td style="padding:3px 0">数据提示</td><td>${esc((t.dateFlags||[]).join('；')||'—')}</td></tr>
        </table>
      </details>`;
  }

  function uploadTaskResults(taskId){ return addTaskFiles(taskId,'resultFiles'); }
  function deleteTaskResult(taskId,fileId){
    const t=taskById(taskId); if(!t) return;
    const f=(t.resultFiles||[]).find(x=>x.id===fileId); if(!f) return;
    if(!confirm(`删除成果“${f.name}”？${f.kind==='path'?'只删记录，不会删除共享盘上的文件。':''}`)) return;
    if(f.kind!=='path'&&window.Attachments) window.Attachments.del(fileId).catch(()=>{});
    const arr=(t.resultFiles||[]).filter(x=>x.id!==fileId);
    window.Store.updateTask(taskId,{resultFiles:arr});
    refreshTaskDetail(taskId);
    document.dispatchEvent(new CustomEvent('pm:task-updated',{detail:{id:taskId}}));
    toast('已删除成果');
  }

  function renderPointsPane(t){
    return `<div class="sec"><h4><span class="bar"></span>关注点 <span class="pill">${(t.focus||[]).length}</span></h4>
        <ol>${(t.focus||[]).map(f=>`<li>${esc(f)}</li>`).join('')||'<li class="muted">暂无</li>'}</ol></div>
      ${(t.checklist||[]).length?`<div class="sec"><h4><span class="bar"></span>检查表 <span class="pill">${t.checklist.length}</span></h4><ul class="deep-list">${t.checklist.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}
      ${(t.redlines||[]).length?`<div class="sec"><h4><span class="bar"></span>红线 <span class="pill">${t.redlines.length}</span></h4><ul class="deep-list redline-list">${t.redlines.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}
      ${(t.cases||[]).length?`<div class="sec"><h4><span class="bar"></span>历史案例 <span class="pill">${t.cases.length}</span> <span class="small muted">（行业常见情形示意，可替换为项目真实案例）</span></h4><ul class="deep-list case-list">${t.cases.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}`;
  }

  function renderFilesPane(t){
    const tpls=(t.templates||[]).map(curatedById).filter(Boolean);
    const attPaths=(t.attachments||[]).filter(a=>a.kind==='path');
    return `<div class="sec">
        <div style="display:flex;align-items:center;gap:7px;margin-bottom:7px;flex-wrap:wrap">
          <h4 style="margin:0"><span class="bar"></span>模板与制度</h4>
          <button class="btn sm" style="margin-left:auto" onclick="PMU.openTplPicker('${t.id}')">＋ 添加/更新模板</button>
        </div>
        <div class="tpl-list">${tpls.map(c=>`<div class="tpl-item"><span class="ext">${esc((c.ext||'').toUpperCase())}</span><span class="nm" title="${esc(c.name)}">${esc(c.label)}</span><a class="go" href="${fileHref(c.path)}" target="_blank" data-path="${esc(c.path)}" onclick="return PMU.openLocalPath(event,this)">打开</a><button class="go" style="background:none;border:0;color:#8C1D2F;cursor:pointer" onclick="PMU.replaceTemplateFile('${t.id}','${c.id}')">替换文件</button><button class="go" style="background:none;border:0;color:#64748B;cursor:pointer" onclick="PMU.removeTaskTemplate('${t.id}','${c.id}')">移除</button></div>`).join('')||'<div class="muted small">暂无对应模板；点“＋ 添加/更新模板”。</div>'}</div>
      </div>
      <div class="sec">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:7px">
          <h4 style="margin:0"><span class="bar"></span>参考附件 <span class="pill">${(t.attachments||[]).length}</span></h4>
          <div style="margin-left:auto;display:flex;align-items:center;gap:6px">
            ${attPaths.length?`<button class="btn sm" title="检查路径当前是否可访问" onclick="PMU.checkPaths(this)">检查路径</button>`:''}
            <button class="btn sm" title="可粘贴共享盘文件/文件夹路径，也可选择本机文件" onclick="PMU.addAttachments('${t.id}')">＋ 添加附件</button>
          </div>
        </div>
        <div class="att-list">${(t.attachments||[]).map(a=>{
          const isPath=a.kind==='path';
          return `<div class="att-row"><span class="att-name" title="${esc(isPath?(a.path||a.name):a.name)}">${esc(a.name)}</span><span class="att-size">${isPath?`<span class="path-check" data-path-check="${esc(a.path||'')}">${a.isFolder?'文件夹':'路径'}</span>`:(window.Attachments?Attachments.humanSize(a.size):'')}</span><button class="btn sm" onclick="PMU.openTaskFile('${t.id}','attachments','${a.id}')">${a.isFolder?'打开文件夹':'打开'}</button>${isPath?`<button class="btn sm" title="修改这条附件的路径" onclick="PMU.editTaskPath('${t.id}','attachments','${a.id}')">改路径</button>`:''}<button class="btn sm danger" onclick="PMU.deleteAttachment('${t.id}','${a.id}')">删除</button></div>`;}).join('')||'<span class="muted small">暂无参考附件；点上方“＋ 添加附件”，可粘贴共享盘文件/文件夹路径或上传本机文件。成果文件请到“任务概况 → 成果物”。</span>'}</div>
      </div>`;
  }

  function taskDue(t){
    if(t.actual) return {cls:'done',txt:'已完成 '+fmt(t.actual)};
    if(t.status==='done') return {cls:'done',txt:'已完成'};
    if(!t.end) return {cls:'muted',txt:'未排期'};
    const d=daysBetween(today(),t.end);
    if(d<0) return {cls:'over',txt:`逾期 ${-d} 天`};
    if(d===0) return {cls:'due',txt:'今天到期'};
    if(d<=7) return {cls:'soon',txt:`还剩 ${d} 天`};
    return {cls:'normal',txt:`剩 ${d} 天`};
  }
  function renderTaskDetail(t){
    if(!t) return '<div class="drawer-b">未找到任务</div>';
    const custom=window.PM?.project?.kind==='custom';
    drawerTaskId=t.id;
    let logs=[];
    try{ logs=window.Store&&window.Store.taskLogs?window.Store.taskLogs(t.id):[]; }catch(e){ logs=[]; }
    const last=logs[0];
    const points=(t.focus||[]).length+(t.checklist||[]).length+(t.redlines||[]).length+(t.cases||[]).length;
    const files=(t.templates||[]).length+(t.attachments||[]).length;
    let wItems=[];
    try{ wItems=window.Store.workItems?window.Store.workItems(t.id):[]; }catch(e){ wItems=[]; }
    const openCount=wItems.filter(w=>w.status!=='closed').length;
    const tabs=[
      ['matters','推进事项',openCount||''],
      ['logs','工作记录',logs.length||''],
      ['overview','任务概况',''],
      ['points','管理要点',points||''],
      ['files','模板附件',files||'']
    ].map(([k,n,c])=>`<button class="drawer-tab ${drawerTab===k?'on':''}" onclick="PMU.setDrawerTab('${k}')">${n}${c?`<span class="n">${c}</span>`:''}</button>`).join('');
    let body='';
    if(drawerTab==='logs') body=renderLogsPane(t,logs);
    else if(drawerTab==='overview') body=renderOverviewPane(t);
    else if(drawerTab==='points') body=renderPointsPane(t);
    else if(drawerTab==='files') body=renderFilesPane(t);
    else body=renderMattersPane(t);
    const isCardPage=!!document.getElementById('card');
    const dm=taskDue(t);
    const dueTxt=(t.actual||t.status==='done')?'已完成':dm.txt;
    const propBits=custom?'':[levelBadge(t),assessBadge(t),roleBadge(t),optBadge(t)].filter(Boolean).join('<span class="meta-sep">·</span>');
    const metaLine=custom
      ? `${statusBadge(t)}<span class="meta-sep">·</span>非项目工作<span class="meta-sep">·</span>${esc(t.workCategory||'其他')}${t.owner?`<span class="meta-sep">·</span>${esc(t.owner)}`:''}${t.end?`<span class="meta-sep">·</span>截止 ${esc(t.end)}`:''}`
      : `${statusBadge(t)}<span class="meta-sep">·</span>${esc(t.stageName)}<span class="meta-sep">·</span>${esc((t.disciplines||[]).join('、')||t.track||'—')}<span class="meta-sep">·</span>${esc(t.typeName)}${propBits?`<span class="meta-sep">·</span>${propBits}`:''}`;
    return `<div class="drawer-h">
      <div><h3>${t.seq?esc(t.seq)+' · ':''}${esc(t.name)}</h3>
      <div class="sub task-meta-line">${metaLine}</div></div>
      <div class="drawer-h-actions">
        ${custom?'':`<button class="icon-btn" title="编辑任务（时间、责任人、实际完成、关注点等）" aria-label="编辑任务" onclick="PMU.openTaskForm('${t.id}')">${ICON_EDIT}</button>`}
        ${(!custom&&!isCardPage)?`<a class="icon-btn" href="task.html?id=${t.id}" title="打开独立任务卡" aria-label="独立任务卡">${ICON_OPEN}</a>`:''}
        <button class="x" onclick="PMU.closeDrawer()">×</button>
      </div>
    </div>
    <div class="drawer-b">
      <div class="task-summary">
        <div><span>计划开始 → 完成</span><b title="${fmt(t.start)} → ${fmt(t.end)}">${shortDate(t.start)} → ${shortDate(t.end)}</b><em class="due-chip ${dm.cls}">${esc(dueTxt)}</em></div>
        <div><span>实际完成</span><b title="${fmt(t.actual)}">${shortDate(t.actual)}</b></div>
        <div><span>推进事项 · 工作记录</span><b>${openCount} 项 · ${logs.length} 条${last?' · '+shortDate(last.date):''}</b></div>
        <div><span>责任人</span><b>${esc(t.owner||'—')}</b></div>
      </div>
      ${last?`<div class="task-latest"><b>最近记录</b><a onclick="PMU.setDrawerTab('logs')">${fmt(last.date)} ${esc(last.title)}</a></div>`:''}
      <div class="drawer-tabs">${tabs}</div>
      <div>${body}</div>
    </div>`;
  }

  function saveTaskLog(taskId){
    const t=taskById(taskId); if(!t) return;
    const text=(document.getElementById('log-text')?.value||'').trim();
    if(!text){ alert('请填写推进内容，例如“完成总图意见回复，待规划局确认”。'); document.getElementById('log-text')?.focus(); return; }
    const statusVal=document.getElementById('log-status')?.value||'doing';
    const status=statusVal==='done'?'done':'doing';
    const blocked=statusVal==='blocked';
    const waiting=statusVal==='waiting';
    const dateEl=document.getElementById('log-date');
    const date=dateEl&&dateEl.value?dateEl.value:logToday();
    const payload={date,title:text,status,blocked,waiting,time:document.getElementById('log-time')?.value||'',
      result:(document.getElementById('log-result')?.value||'').trim(),
      blocker:(document.getElementById('log-blocker')?.value||'').trim(),
      category:logCategory(t),party:logParty(t),discipline:(t.disciplines||[])[0]||'',priority:'normal'};
    const editing=!!logEdit;
    try{
      if(logEdit) window.Store.updateTaskLog(taskId,logEdit.date,logEdit.id,payload);
      else window.Store.addTaskLog(taskId,payload);
      logEdit=null;
      refreshTaskDetail(taskId);
      toast(editing?'推进记录已更新':'已保存，并同步到 '+date+' 每日管理');
    }catch(e){ alert('保存失败：'+e.message); }
  }
  function editTaskLog(taskId,date,id){
    const rec=(window.Store.taskLogs(taskId)||[]).find(x=>x.date===date&&x.id===id);
    if(!rec) return;
    logEdit={date,id}; drawerTab='logs'; refreshTaskDetail(taskId);
    setTimeout(()=>{const el=document.getElementById('log-text'); if(el){el.focus(); el.scrollIntoView({block:'center',behavior:'smooth'});}},60);
  }
  function cancelTaskLogEdit(taskId){ logEdit=null; refreshTaskDetail(taskId); }
  function deleteTaskLog(taskId,date,id){
    if(!confirm('删除这条推进记录？当天“每日管理”里的同一条也会删除。')) return;
    if(window.Store.deleteTaskLog(taskId,date,id)){ refreshTaskDetail(taskId); toast('已删除推进记录'); }
  }
  function mattersView(view){ setDrawerTab(view==='timeline'?'logs':'matters'); }
  function mattersMore(){
    mattersShowAll=true;
    if(drawerTaskId) refreshTaskDetail(drawerTaskId);
  }
  function setDrawerTab(tab){
    drawerTab=tab;
    if(!drawerTaskId) return;
    const t=taskById(drawerTaskId); if(!t) return;
    const card=document.getElementById('card');
    if(card){ card.innerHTML=renderTaskDetail(t); }
    else if(drawer){ drawer.innerHTML=renderTaskDetail(t); drawer.scrollTop=0; }
  }
  function focusTaskLog(id){
    const card=document.getElementById('card');
    if(card){
      drawerTaskId=id; drawerTab='logs';
      const t=taskById(id); if(t) card.innerHTML=renderTaskDetail(t);
    }else if(!drawer||!drawer.classList.contains('open')||drawerTaskId!==id){
      openTask(id,'logs');
    }else{
      drawerTaskId=id; drawerTab='logs';
      const t=taskById(id);
      if(t){ drawer.innerHTML=renderTaskDetail(t); drawer.scrollTop=0; }
    }
    setTimeout(()=>{const el=document.getElementById('log-text'); if(el){el.focus(); el.scrollIntoView({block:'center',behavior:'smooth'});}},60);
  }
  function toggleWorkItemRecords(id){
    const el=document.getElementById(id); if(el) el.hidden=!el.hidden;
  }
  function closeWorkItem(taskId,id){
    if(!confirm('确认这件事项已闭环？只关闭该事项，不会自动完成阶段节点。')) return;
    window.Store.closeWorkItem(id); refreshTaskDetail(taskId); toast('事项已闭环');
  }
  function reopenWorkItem(taskId,id){
    window.Store.reopenWorkItem(id); refreshTaskDetail(taskId); toast('事项已重开');
  }
  function editWorkItem(taskId,id){
    const w=(window.Store.workItems(taskId)||[]).find(x=>x.id===id);
    if(!w) return;
    closeWorkItemEditor();
    const root=document.createElement('div');
    root.id='pm-work-editor'; root.className='modal-overlay open';
    const statusOpts=[['open','推进中'],['waiting','等反馈'],['blocked','受阻/需决策'],['closed','已闭环']]
      .map(([v,n])=>`<option value="${v}" ${w.status===v?'selected':''}>${n}</option>`).join('');
    const priOpts=[['high','高'],['normal','中'],['low','低']]
      .map(([v,n])=>`<option value="${v}" ${(w.priority||'normal')===v?'selected':''}>${n}</option>`).join('');
    root.innerHTML=`<div class="modal-card" style="max-width:600px">
      <div class="modal-h"><h3>编辑事项</h3><button class="x" data-close>×</button></div>
      <div class="modal-b">
        <div class="form-grid">
          <div class="field span4"><label>事项名称 *</label><input id="we-title" value="${esc(w.title)}" placeholder="例：会所净高交圈 / 地库接口复核"></div>
          <div class="field"><label>状态</label><select id="we-status">${statusOpts}</select></div>
          <div class="field"><label>优先级</label><select id="we-priority">${priOpts}</select></div>
          <div class="field"><label>协同方</label><select id="we-party">${wiPartyOptions(w.party)}</select></div>
          <div class="field"><label>范围（楼栋/区域）</label><input id="we-scope" value="${esc(w.scope||'')}" placeholder="例：首开区 3# 楼"></div>
          <div class="field"><label>下次跟进</label><input id="we-next" type="date" value="${esc(w.nextFollowUp||'')}"></div>
          <div class="field"><label>对方承诺</label><input id="we-promise" type="date" value="${esc(w.promiseDate||'')}"></div>
          <div class="field"><label>目标日期</label><input id="we-target" type="date" value="${esc(w.targetDate||'')}"></div>
        </div>
        <div class="small muted" style="margin-top:9px">改名只改事项名称；已经记录的进展按事项 ID 关联，不会丢失。</div>
      </div>
      <div class="modal-f"><span style="flex:1"></span><button class="btn" data-close>取消</button><button class="btn primary" id="we-save">保存事项</button></div>
    </div>`;
    document.body.appendChild(root);
    root.querySelectorAll('[data-close]').forEach(b=>b.onclick=closeWorkItemEditor);
    root.addEventListener('click',e=>{ if(e.target===root) closeWorkItemEditor(); });
    root.querySelector('#we-title').focus();
    root.querySelector('#we-title').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); saveWorkItemEdit(taskId,id); } });
    root.querySelector('#we-save').onclick=()=>saveWorkItemEdit(taskId,id);
  }
  function closeWorkItemEditor(){
    const root=document.getElementById('pm-work-editor'); if(root) root.remove();
  }
  function saveWorkItemEdit(taskId,id){
    const root=document.getElementById('pm-work-editor'); if(!root) return;
    const title=(root.querySelector('#we-title').value||'').trim();
    if(!title){ toast('事项名称不能为空'); root.querySelector('#we-title').focus(); return; }
    window.Store.updateWorkItem(id,{
      title,
      status:root.querySelector('#we-status').value,
      priority:root.querySelector('#we-priority').value,
      party:root.querySelector('#we-party').value,
      scope:(root.querySelector('#we-scope').value||'').trim(),
      nextFollowUp:root.querySelector('#we-next').value||null,
      promiseDate:root.querySelector('#we-promise').value||null,
      targetDate:root.querySelector('#we-target').value||null
    });
    closeWorkItemEditor();
    if(document.getElementById('card') || (drawer && drawerTaskId===taskId)) refreshTaskDetail(taskId);
    document.dispatchEvent(new CustomEvent('pm:task-updated',{detail:{id:taskId}}));
    toast('事项已更新');
  }
  /* ---------- 统一添加文件：一个入口，粘贴文件/文件夹路径，或选择本机文件 ---------- */
  function plainPath(p){ return String(p||'').trim().replace(/^["']+|["']+$/g,'').trim(); }
  function guessFolderPath(p){
    const s=plainPath(p);
    if(/[\\/]$/.test(s)) return true;
    const base=s.split(/[\\/]/).pop()||'';
    return base!==''&&!/\.[A-Za-z0-9]{1,10}$/.test(base);
  }
  async function inspectPath(p){
    const path=plainPath(p);
    if(location.protocol!=='file:'){
      try{
        const r=await fetch('/api/path-info?path='+encodeURIComponent(path),{cache:'no-store',headers:{'X-PM-Open':'1'}});
        const j=await r.json().catch(()=>null);
        if(r.ok&&j&&j.ok) return {checked:true,exists:!!j.exists,isFolder:!!j.isDir,path};
      }catch(e){}
    }
    return {checked:false,exists:false,isFolder:guessFolderPath(path),path};
  }
  function pathDisplayName(p){ return baseName(p)||'文件'; }
  function fileAddFields(cfg){
    return `<div class="form-grid">
      <div class="field span4"><label>${cfg.multiple?'文件或文件夹路径（一行一个）':'文件或文件夹路径（本机或共享盘）'}</label>
        ${cfg.multiple
          ?`<textarea id="fd-paths" rows="3" placeholder="例：D:\\项目\\图纸\\总图V2.pdf，或 \\\\server\\share\\项目\\成果（文件夹）"></textarea>`
          :`<input id="fd-paths" placeholder="例：D:\\项目\\图纸\\总图V2.pdf，或 \\\\server\\share\\项目\\成果（文件夹）">`}
        <div class="small muted" style="margin-top:3px">直接粘贴路径即可；文件夹会自动识别，只记录地址、不复制内容。</div>
      </div>
      <div class="wf-or span4">或者从本机上传文件</div>
      <div class="span4 wf-pick-row">
        <button type="button" class="btn sm" id="fd-pick">＋ 选择本机文件</button>
        <span class="small muted" id="fd-picked">未选择文件</span>
      </div>
      <input type="file" id="fd-file" ${cfg.multiple?'multiple':''} hidden>
      ${cfg.meta?`
      <div class="field span2"><label>成果名称</label><input id="fd-name" value="${esc(cfg.name||'')}" placeholder="留空则用文件名/文件夹名"></div>
      <div class="field"><label>版本</label><input id="fd-version" value="${esc(cfg.version||'V1')}"></div>
      <div class="field"><label>状态</label><select id="fd-status">${FILE_STATES.filter(s=>s!=='作废').map(s=>`<option ${s===(cfg.status||'送审')?'selected':''}>${s}</option>`).join('')}</select></div>
      <div class="field span4"><label>说明（可选）</label><input id="fd-note" value="${esc(cfg.note||'')}" placeholder="例：建筑院回复总图，待规划局确认"></div>`:''}
    </div>`;
  }
  function wireFileAdd(root,cfg){
    const pathEl=root.querySelector('#fd-paths'), fileEl=root.querySelector('#fd-file');
    const pickBtn=root.querySelector('#fd-pick'), pickedEl=root.querySelector('#fd-picked');
    const nameEl=root.querySelector('#fd-name'), verEl=root.querySelector('#fd-version');
    let files=[];
    const paths=()=>{
      const raw=(pathEl&&pathEl.value)||'';
      const arr=cfg.multiple?raw.split(/\r?\n/):[raw];
      const out=[];
      arr.forEach(x=>{ const p=plainPath(x); if(p&&!out.includes(p)) out.push(p); });
      return out;
    };
    const refresh=()=>{
      if(pickedEl) pickedEl.textContent=files.length?`已选 ${files.length} 个：${files.map(f=>f.name).join('、')}`:'未选择文件';
      if(pickBtn) pickBtn.textContent=files.length?'重新选择文件':'＋ 选择本机文件';
      const names=[...files.map(f=>f.name),...paths().map(pathDisplayName)];
      if(nameEl&&!nameEl.value.trim()&&names.length) nameEl.value=names[0];
      if(verEl&&cfg.nextVersion) verEl.value=cfg.nextVersion((nameEl&&nameEl.value||'').trim());
    };
    if(pickBtn) pickBtn.onclick=()=>fileEl.click();
    fileEl.onchange=()=>{ files=[...fileEl.files]; if(files.length&&pathEl) pathEl.value=''; refresh(); };
    if(pathEl) pathEl.addEventListener('input',()=>{ if(files.length){ files=[]; fileEl.value=''; } refresh(); });
    if(nameEl) nameEl.addEventListener('input',()=>{ if(verEl&&cfg.nextVersion) verEl.value=cfg.nextVersion(nameEl.value.trim()); });
    refresh();
    return {
      collect(){
        const st=root.querySelector('#fd-status'), noteEl=root.querySelector('#fd-note');
        return {files,paths:paths(),name:(nameEl&&nameEl.value||'').trim(),version:(verEl&&verEl.value||'').trim()||'V1',status:st?st.value:'',note:noteEl?(noteEl.value||'').trim():''};
      },
      clear(){
        files=[]; fileEl.value='';
        if(pathEl) pathEl.value='';
        if(nameEl) nameEl.value='';
        if(verEl) verEl.value='V1';
        const noteEl=root.querySelector('#fd-note'); if(noteEl) noteEl.value='';
        refresh();
      }
    };
  }
  function closeFileDialog(){ const el=document.getElementById('pm-file-dialog'); if(el) el.remove(); }
  function fileDialog(cfg){
    closeFileDialog();
    const root=document.createElement('div');
    root.id='pm-file-dialog'; root.className='modal-overlay open';
    root.innerHTML=`<div class="modal-card" style="max-width:${cfg.width||'720px'}">
      <div class="modal-h"><div><h3>${esc(cfg.title||'添加文件')}</h3>${cfg.sub?`<div class="wf-sub">${esc(cfg.sub)}</div>`:''}</div><button class="x" data-close>×</button></div>
      <div class="modal-b">${cfg.before||''}${fileAddFields(cfg)}<div id="fd-error" class="small" style="color:#B4424E;margin-top:6px"></div></div>
      <div class="modal-f"><span class="small muted">${esc(cfg.footNote||'路径只记录地址，不复制内容；换电脑后路径需仍可访问')}</span><span style="flex:1"></span><button class="btn" data-close>取消</button><button class="btn primary" id="fd-save">${esc(cfg.saveText||'保存')}</button></div>
    </div>`;
    document.body.appendChild(root);
    const add=wireFileAdd(root,cfg);
    const close=()=>root.remove();
    root.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);
    root.addEventListener('click',e=>{ if(e.target===root) close(); });
    root.querySelector('#fd-save').onclick=async()=>{
      const err=root.querySelector('#fd-error'); if(err) err.textContent='';
      const val=add.collect();
      if(!val.files.length&&!val.paths.length){
        if(err) err.textContent='请输入文件/文件夹路径，或选择本机文件';
        const el=root.querySelector('#fd-paths'); if(el) el.focus();
        return;
      }
      const btn=root.querySelector('#fd-save'), old=btn.textContent;
      btn.disabled=true; btn.textContent='保存中…';
      try{ await cfg.onSave(val,add); }
      catch(e){ if(err) err.textContent='保存失败：'+(e&&e.message?e.message:e); }
      finally{ btn.disabled=false; btn.textContent=old; }
    };
    setTimeout(()=>{ const el=root.querySelector('#fd-paths'); if(el) el.focus(); },30);
  }
  async function addTaskFiles(taskId,collection,onDone){
    const t=taskById(taskId); if(!t) return;
    const isResult=collection==='resultFiles';
    fileDialog({
      title:isResult?'添加成果物':'添加参考附件',
      sub:isResult?'节点的图纸、批复、文本等；单个文件或整个文件夹都可以引用':'制度、模板、参考资料；单个文件或整个文件夹都可以引用',
      multiple:true,
      saveText:isResult?'保存成果':'保存附件',
      onSave: async val=>{
        const p=window.Store.current();
        const arr=((taskById(taskId)||{})[collection]||[]).slice();
        let n=0,miss=0;
        for(const f of val.files){
          if(f.size>50*1024*1024 && !confirm(`“${f.name}”超过 50MB，可能影响保存/导出。继续上传？`)) continue;
          const meta=await window.Attachments.add(f,taskId,p.id); arr.push(meta); n++;
        }
        const infos=await Promise.all(val.paths.map(inspectPath));
        infos.forEach((info,i)=>{
          const path=val.paths[i];
          if(info.checked&&!info.exists) miss++;
          arr.push({id:fileUid(),kind:'path',isFolder:!!info.isFolder,name:pathDisplayName(path),path,createdAt:new Date().toISOString()});
          n++;
        });
        if(!n){ toast('没有可保存的文件'); return; }
        window.Store.updateTask(taskId,{[collection]:arr});
        refreshAfterFile(taskId);
        if(onDone) onDone(arr);
        toast(miss?`已添加 ${n} 条；有 ${miss} 条路径当前访问不到，已按路径记录`:(isResult?`已添加 ${n} 条成果物`:`已添加 ${n} 条参考附件`));
        closeFileDialog();
      }
    });
  }
  function addAttachments(taskId,onDone){ return addTaskFiles(taskId,'attachments',onDone); }
  function openTaskFile(taskId,collection,fileId){
    const t=taskById(taskId); if(!t) return;
    const arr=(collection==='resultFiles'?t.resultFiles:t.attachments)||[];
    const f=arr.find(x=>x.id===fileId); if(!f) return;
    if(f.kind==='path'){ openLocalFile(f.path,!!f.isFolder); return; }
    if(window.PMU&&PMU.openAttachment) PMU.openAttachment(f.id);
    else toast('附件模块未加载');
  }
  async function checkPaths(btn){
    const scope=(btn&&btn.closest('.modal-card'))||(btn&&btn.closest('.sec'))||document;
    const els=[...scope.querySelectorAll('[data-path-check]')];
    if(!els.length){ toast('当前列表没有路径引用'); return; }
    let ok=0, bad=0, unknown=0;
    await Promise.all(els.map(async el=>{
      const p=el.getAttribute('data-path-check')||'';
      el.className='path-check checking'; el.textContent='检查中…';
      const info=await inspectPath(p);
      if(!info.checked){ unknown++; el.className='path-check muted'; el.textContent='无法检查'; el.title='需要本地服务器才能检查路径'; return; }
      if(!info.exists){ bad++; el.className='path-check bad'; el.textContent='路径失效'; el.title=p; return; }
      ok++; el.className='path-check ok'; el.textContent=info.isFolder?'文件夹 · 可访问':'文件 · 可访问'; el.title=info.path||p;
    }));
    toast(unknown?`已检查完成：${ok} 条可访问、${bad} 条失效、${unknown} 条无法检查`:(bad?`路径检查：${ok} 条可访问，${bad} 条失效`:`路径检查：${ok} 条可访问`));
  }
  function editPathDialog(opts){
    const old=document.getElementById('pm-path-editor'); if(old) old.remove();
    const root=document.createElement('div');
    root.id='pm-path-editor'; root.className='modal-overlay open';
    root.innerHTML=`<div class="modal-card" style="max-width:620px">
      <div class="modal-h"><div><h3>修改路径</h3>${opts.sub?`<div class="wf-sub">${esc(opts.sub)}</div>`:''}</div><button class="x" data-close>×</button></div>
      <div class="modal-b">
        <div class="form-grid"><div class="field span4"><label>文件或文件夹路径（本机或共享盘）</label><input id="pe-path" value="${esc(opts.path||'')}"></div></div>
        <div class="small muted" style="margin-top:6px">保存时自动识别是文件还是文件夹；保存后可在列表里点“检查路径”确认是否可访问。</div>
        <div id="pe-error" class="small" style="color:#B4424E;margin-top:6px"></div>
      </div>
      <div class="modal-f"><span style="flex:1"></span><button class="btn" data-close>取消</button><button class="btn primary" id="pe-save">保存路径</button></div>
    </div>`;
    document.body.appendChild(root);
    const close=()=>root.remove();
    root.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);
    root.addEventListener('click',e=>{ if(e.target===root) close(); });
    const input=root.querySelector('#pe-path');
    const save=async()=>{
      const p=plainPath(input.value);
      if(!p){ root.querySelector('#pe-error').textContent='请填写路径'; input.focus(); return; }
      const btn=root.querySelector('#pe-save'); btn.disabled=true; btn.textContent='保存中…';
      try{
        const info=await inspectPath(p);
        opts.onSave(p,info);
        close();
      }catch(e){
        root.querySelector('#pe-error').textContent='保存失败：'+(e&&e.message?e.message:e);
        btn.disabled=false; btn.textContent='保存路径';
      }
    };
    root.querySelector('#pe-save').onclick=save;
    input.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); save(); } });
    setTimeout(()=>{ input.focus(); input.select(); },30);
  }
  function editTaskPath(taskId,collection,fileId){
    const t=taskById(taskId); if(!t) return;
    const arr=(collection==='resultFiles'?t.resultFiles:t.attachments)||[];
    const f=arr.find(x=>x.id===fileId); if(!f||f.kind!=='path') return;
    editPathDialog({
      sub:f.name, path:f.path,
      onSave:(newPath,info)=>{
        const oldBase=pathDisplayName(f.path);
        const next=arr.map(x=>{
          if(x.id!==fileId) return x;
          const up={...x,path:newPath,isFolder:!!info.isFolder};
          if(x.name===oldBase) up.name=pathDisplayName(newPath);
          return up;
        });
        window.Store.updateTask(taskId,{[collection]:next});
        refreshAfterFile(taskId);
        toast(info.checked&&!info.exists?'路径已更新（当前访问不到）':'路径已更新');
      }
    });
  }
  function editWorkFilePath(taskId,workId,fileId){
    const f=workFilesOf(taskId,workId).find(x=>x.id===fileId); if(!f||f.kind!=='path') return;
    editPathDialog({
      sub:f.name, path:f.path,
      onSave:(newPath,info)=>{
        const w=workItemById(taskId,workId); if(!w) return;
        const oldBase=pathDisplayName(f.path);
        const files=(w.files||[]).map(x=>{
          if(x.id!==fileId) return x;
          const up={...x,path:newPath,isFolder:!!info.isFolder};
          if(x.name===oldBase) up.name=pathDisplayName(newPath);
          return up;
        });
        window.Store.updateWorkItem(workId,{files});
        renderWorkFileList(); refreshAfterFile(taskId);
        toast(info.checked&&!info.exists?'路径已更新（当前访问不到）':'路径已更新');
      }
    });
  }

  /* ---------- 事项成果文件：上传或引用路径，带版本/状态/作废 ---------- */
  const FILE_STATES=['草稿','送审','确认','作废'];
  function fileUid(){ return 'WF'+Math.random().toString(36).slice(2,8)+Date.now().toString(36).slice(-4); }
  function fileStateClass(s){ return s==='作废'?'void':s==='确认'?'ok':s==='送审'?'review':'draft'; }
  function workItemById(taskId,id){ return (window.Store.workItems(taskId)||[]).find(x=>x.id===id)||null; }
  function workFilesOf(taskId,id){ const w=workItemById(taskId,id); return (w&&Array.isArray(w.files))?w.files:[]; }
  function nextFileVersion(files,name){
    const arr=(files||[]).filter(f=>!name||f.name===name);
    let max=0;
    arr.forEach(f=>{const m=/^V(\d+)$/i.exec(String(f.version||'')); if(m) max=Math.max(max,Number(m[1]));});
    return 'V'+(max+1);
  }
  function baseName(path){ return String(path||'').replace(/[\\/]+$/,'').split(/[\\/]/).pop()||'成果'; }
  function refreshAfterFile(taskId){
    if(document.getElementById('card') || (drawer && drawerTaskId===taskId)) refreshTaskDetail(taskId);
    document.dispatchEvent(new CustomEvent('pm:task-updated',{detail:{id:taskId}}));
  }
  let workFilesCtx=null;
  function workFiles(taskId,itemId,opts){
    const w=workItemById(taskId,itemId); if(!w) return;
    closeWorkFiles();
    workFilesCtx={taskId,itemId};
    const root=document.createElement('div');
    root.id='pm-work-files'; root.className='modal-overlay open';
    root.innerHTML=`<div class="modal-card" style="max-width:760px">
      <div class="modal-h"><div><h3>成果文件</h3><div class="wf-sub">${esc(w.title)} · 成果挂在事项上，更新版本后旧版可作废保留</div></div><button class="x" data-close>×</button></div>
      <div class="modal-b">
        <div class="wf-head"><span>现有成果 <b id="wf-count">0</b></span><span style="display:flex;align-items:center;gap:8px"><span class="small muted">打开、改状态、更新版本都在这里</span><button class="btn sm" title="检查路径当前是否可访问" onclick="PMU.checkPaths(this)">检查路径</button></span></div>
        <div id="wf-list"></div>
        <div class="wf-add">
          ${fileAddFields({multiple:false,meta:true,version:'V1',status:'送审'})}
          <div class="wf-add-actions"><span class="small muted" id="wf-hint">直接粘贴文件或文件夹路径；也可从本机上传小文件，随“保存”导出，自动备份不含附件</span><button class="btn primary" id="wf-save">保存成果</button></div>
        </div>
      </div>
      <div class="modal-f"><span class="small muted">文件/文件夹引用只记录地址，不复制内容；换电脑后路径需仍可访问</span><span style="flex:1"></span><button class="btn" data-close>关闭</button></div>
    </div>`;
    document.body.appendChild(root);
    root.querySelectorAll('[data-close]').forEach(b=>b.onclick=closeWorkFiles);
    root.addEventListener('click',e=>{ if(e.target===root) closeWorkFiles(); });
    const add=wireFileAdd(root,{multiple:false,nextVersion:name=>nextFileVersion(workFilesOf(taskId,itemId),name)});
    root.querySelector('#wf-save').onclick=()=>saveWorkFile(add);
    renderWorkFileList();
    if(opts&&opts.fileId){
      const f=workFilesOf(taskId,itemId).find(x=>x.id===opts.fileId);
      if(f){
        root.querySelector('#fd-name').value=f.name;
        root.querySelector('#fd-version').value=nextFileVersion(workFilesOf(taskId,itemId),f.name);
        root.querySelector('#fd-status').value='送审';
        root.querySelector('#fd-note').value=f.note||'';
        root.querySelector('#wf-hint').textContent='已按同名成果预填下一版本；粘贴新路径或选择新文件后保存';
        setTimeout(()=>{ const el=root.querySelector('#fd-paths'); if(el) el.focus(); },60);
      }
    }
  }
  function closeWorkFiles(){
    const root=document.getElementById('pm-work-files'); if(root) root.remove();
    workFilesCtx=null;
  }
  function workFileRow(f){
    const ctx=workFilesCtx; if(!ctx) return '';
    const st=f.status||'草稿', cls=fileStateClass(st);
    return `<div class="wf-row ${cls}">
      <span class="wf-ver">${esc(f.version||'V1')}</span>
      <div class="wf-main"><div class="wf-name" title="${esc(f.kind==='path'?(f.path||f.name):f.name)}">${esc(f.name)}</div>
        <div class="wf-meta">${f.kind==='path'?`<span class="path-check" data-path-check="${esc(f.path||'')}">${f.isFolder?'文件夹':'路径'}</span> ${esc(f.path||'')}`:'已上传'}${f.at?' · '+esc(String(f.at).slice(0,10)):''}${f.note?' · '+esc(f.note):''}</div></div>
      <select class="wf-state ${cls}" onchange="PMU.setWorkFileStatus('${ctx.taskId}','${ctx.itemId}','${f.id}',this.value)">${FILE_STATES.map(s=>`<option ${s===st?'selected':''}>${s}</option>`).join('')}</select>
      <div class="wf-actions">
        <button class="btn sm" onclick="PMU.openWorkFile('${ctx.taskId}','${ctx.itemId}','${f.id}')">${f.isFolder?'打开文件夹':'打开'}</button>
        ${f.kind==='path'?`<button class="btn sm" title="修改这条成果的路径" onclick="PMU.editWorkFilePath('${ctx.taskId}','${ctx.itemId}','${f.id}')">改路径</button>`:''}
        <button class="btn sm" onclick="PMU.newWorkFileVersion('${ctx.taskId}','${ctx.itemId}','${f.id}')">新版本</button>
        <button class="wf-del" title="删除这条成果" onclick="PMU.deleteWorkFile('${ctx.taskId}','${ctx.itemId}','${f.id}')">×</button>
      </div>
    </div>`;
  }
  function renderWorkFileList(){
    const box=document.getElementById('wf-list'); if(!box||!workFilesCtx) return;
    const files=workFilesOf(workFilesCtx.taskId,workFilesCtx.itemId);
    const active=files.filter(f=>f.status!=='作废'), voided=files.filter(f=>f.status==='作废');
    const count=document.getElementById('wf-count'); if(count) count.textContent=active.length;
    box.innerHTML=(active.length?active.map(workFileRow).join(''):'<div class="wf-empty">还没有成果文件。收到图纸、意见、批复后，可在下面上传或填路径。</div>')
      +(voided.length?`<details class="wf-void"><summary>历史 / 已作废 ${voided.length}</summary>${voided.map(workFileRow).join('')}</details>`:'');
  }
  async function saveWorkFile(add){
    const ctx=workFilesCtx, root=document.getElementById('pm-work-files'); if(!ctx||!root) return;
    const val=add.collect();
    const file=val.files[0]||null;
    const path=val.paths[0]||'';
    if(!file&&!path){ toast('请输入文件/文件夹路径，或选择本机文件'); const el=root.querySelector('#fd-paths'); if(el) el.focus(); return; }
    if(file&&file.size>25*1024*1024 && !confirm(`“${file.name}”超过 25MB，可能影响保存/备份速度。\\n\\n确定继续上传？大文件更建议用“引用路径”。`)) return;
    const info=file?null:await inspectPath(path);
    const isFolder=!!(info&&info.isFolder);
    const name=val.name||(file?file.name:pathDisplayName(path))||'成果';
    let attId='';
    if(file){
      try{ const meta=await window.Attachments.add(file,ctx.taskId,window.Store.currentId()); attId=meta.id; }
      catch(e){ alert('文件保存失败：'+e.message); return; }
    }
    const w=workItemById(ctx.taskId,ctx.itemId); if(!w) return;
    const files=(w.files||[]).map(f=>({...f}));
    let voided=0;
    files.forEach(f=>{ if(f.name===name&&f.status!=='作废'){ f.status='作废'; voided++; } });
    files.push({id:fileUid(),name,kind:file?'upload':'path',isFolder,path:file?'':path,attId,version:val.version,status:val.status||'送审',note:val.note,at:new Date().toISOString(),who:''});
    window.Store.updateWorkItem(ctx.itemId,{files});
    renderWorkFileList();
    add.clear();
    root.querySelector('#fd-version').value='V1';
    const hint=root.querySelector('#wf-hint');
    if(hint) hint.textContent=(info&&info.checked&&!info.exists)?`路径当前访问不到，已按${isFolder?'文件夹':'文件'}记录；点“打开”时会再尝试`:'直接粘贴文件或文件夹路径；也可从本机上传小文件，随“保存”导出，自动备份不含附件';
    toast(voided?`已保存 ${val.version}，旧版本已标记作废`:`已保存成果 ${val.version}`);
    refreshAfterFile(ctx.taskId);
  }
  function openWorkFile(taskId,itemId,fileId){
    const f=workFilesOf(taskId,itemId).find(x=>x.id===fileId); if(!f) return;
    if(f.kind==='upload'&&f.attId){ if(window.PMU&&PMU.openAttachment) PMU.openAttachment(f.attId); else toast('附件模块未加载'); }
    else if(f.path){ openLocalFile(f.path, !!f.isFolder); }
  }
  function setWorkFileStatus(taskId,itemId,fileId,status){
    const w=workItemById(taskId,itemId); if(!w) return;
    const files=(w.files||[]).map(f=>({...f}));
    const f=files.find(x=>x.id===fileId); if(!f) return;
    f.status=status;
    window.Store.updateWorkItem(itemId,{files});
    renderWorkFileList(); refreshAfterFile(taskId);
    toast('成果状态：'+status);
  }
  async function deleteWorkFile(taskId,itemId,fileId){
    const w=workItemById(taskId,itemId); if(!w) return;
    const f=(w.files||[]).find(x=>x.id===fileId); if(!f) return;
    if(!confirm(`删除成果“${f.name} ${f.version||''}”？上传的文件会一并删除；路径引用只删记录。`)) return;
    if(f.kind==='upload'&&f.attId&&window.Attachments){ try{ await window.Attachments.del(f.attId); }catch(e){} }
    const files=(w.files||[]).filter(x=>x.id!==fileId);
    window.Store.updateWorkItem(itemId,{files});
    renderWorkFileList(); refreshAfterFile(taskId);
    toast('成果已删除');
  }
  function newWorkFileVersion(taskId,itemId,fileId){ workFiles(taskId,itemId,{fileId}); }

  function assignLog(taskId,date,logId){
    const rec=(window.Store.taskLogs(taskId)||[]).find(x=>x.date===date&&x.id===logId);
    if(!rec) return;
    closeAssignLog();
    const items=(window.Store.workItems(taskId)||[]);
    const open=items.filter(w=>w.status!=='closed'), closed=items.filter(w=>w.status==='closed');
    const opts=[
      ...open.map(w=>`<option value="${w.id}">${esc(w.title)} · ${wiLabel(w.status)}</option>`),
      ...(closed.length?[`<option disabled>── 已闭环 ──</option>`,...closed.map(w=>`<option value="${w.id}">${esc(w.title)} · 已闭环</option>`)]:[]),
      `<option value="__new">＋新建事项</option>`].join('');
    const root=document.createElement('div');
    root.id='pm-assign-log'; root.className='modal-overlay open';
    root.innerHTML=`<div class="modal-card" style="max-width:560px">
      <div class="modal-h"><h3>把这条记录归入事项</h3><button class="x" data-close>×</button></div>
      <div class="modal-b">
        <div class="assign-rec"><b>${esc(rec.title)}</b><span>${esc(rec.date)}${rec.result?' · '+esc(rec.result):''}</span></div>
        <div class="form-grid">
          <div class="field span4"><label>归入哪个事项</label><select id="al-work">${opts}</select></div>
          <div class="field span4" id="al-new" hidden><label>新事项名称</label><input id="al-title" value="${esc(rec.title)}"></div>
        </div>
        <div class="small muted" style="margin-top:8px">归入后，这条记录会出现在该事项的推进记录里；事项的最新进展也会随之更新。</div>
      </div>
      <div class="modal-f"><span style="flex:1"></span><button class="btn" data-close>取消</button><button class="btn primary" id="al-save">保存归入</button></div>
    </div>`;
    document.body.appendChild(root);
    root.querySelectorAll('[data-close]').forEach(b=>b.onclick=closeAssignLog);
    root.addEventListener('click',e=>{ if(e.target===root) closeAssignLog(); });
    const sel=root.querySelector('#al-work');
    sel.value=open.length?open[0].id:'__new';
    const toggle=()=>{ root.querySelector('#al-new').hidden=sel.value!=='__new'; };
    sel.onchange=toggle; toggle();
    root.querySelector('#al-save').onclick=()=>{
      let workId=sel.value;
      if(workId==='__new'){
        const title=(root.querySelector('#al-title').value||'').trim()||rec.title;
        const w=window.Store.addWorkItem(taskId,{title,party:rec.party,discipline:rec.discipline,status:'open',source:'assign-log'});
        workId=w.id;
      }
      window.Store.updateTaskLog(taskId,date,logId,{workId:workId||''});
      if(workId) window.Store.updateWorkItem(workId,{});
      closeAssignLog();
      refreshTaskDetail(taskId);
      document.dispatchEvent(new CustomEvent('pm:task-updated',{detail:{id:taskId}}));
      toast(workId?'已归入事项':'已取消归入');
    };
  }
  function closeAssignLog(){
    const root=document.getElementById('pm-assign-log'); if(root) root.remove();
  }
  let quickLogTaskId=null, quickLogEl=null;
  function nowTime(){const d=new Date(),p=n=>String(n).padStart(2,'0');return `${p(d.getHours())}:${p(d.getMinutes())}`;}
  function ensureQuickLog(){
    if(quickLogEl) return quickLogEl;
    quickLogEl=document.createElement('div');
    quickLogEl.className='modal-overlay';
    quickLogEl.id='pm-quick-log';
    quickLogEl.innerHTML=`<div class="modal-card ql-card">
      <div class="modal-h"><div><h3 id="ql-title">新建记录</h3><div class="ql-task" id="ql-task"></div><div class="ql-meta" id="ql-meta"></div><div class="ql-mode-hint" id="ql-mode-hint"></div></div><button class="x" onclick="PMU.closeQuickLog()">×</button></div>
      <div class="modal-b">
        <div class="ql-grid">
          <label>日期<input id="ql-date" type="date"></label>
          <label>本次推进<select id="ql-status"><option value="doing">正常推进</option><option value="waiting">等对方反馈</option><option value="blocked">受阻/需决策</option><option value="done">本步已处理</option></select></label>
          <label>时间<input id="ql-time" type="time"></label>
        </div>
        <div class="ql-grid ql-grid-work">
          <label class="ql-span2">归属事项<span class="ql-work-wrap"><select id="ql-work"></select><button type="button" class="btn sm" id="ql-rename" hidden>改名</button></span></label>
          <label>协同方<select id="ql-party"></select></label>
        </div>
        <div class="ql-rename-row" id="ql-rename-row" hidden>
          <input id="ql-work-newname" placeholder="输入事项新名称">
          <button type="button" class="btn sm primary" id="ql-rename-save">保存名称</button>
          <button type="button" class="btn sm" id="ql-rename-cancel">取消</button>
        </div>
        <div class="ql-new-row" id="ql-new-row" hidden><div class="ql-new-grid"><label>事项名称（可选，默认取推进内容）<input id="ql-work-title" placeholder="例：会所净高交圈 / 地库接口复核"></label><label>范围（楼栋/区域/批次，可选）<input id="ql-scope" placeholder="例：首开区 3# 楼 / 全期"></label></div></div>
        <label class="ql-label"><span id="ql-text-label">今天做了什么 *</span><textarea id="ql-text" rows="4" placeholder="例：完成总图意见回复，规划局确认间距；下一步补人防叠图。"></textarea></label>
        <div class="ql-grid2">
          <label>结果 / 输出<input id="ql-result" placeholder="例：规划局口头确认，待正式回复"></label>
          <label>卡点 / 需协调<input id="ql-blocker" placeholder="例：人防院图纸未到，需开发协调"></label>
        </div>
        <div class="ql-section">跟进安排（可选）</div>
        <div class="ql-grid2">
          <label>下次跟进（我何时再介入）<input id="ql-next" type="date"></label>
          <label>对方承诺（对方何时交付）<input id="ql-promise" type="date"></label>
        </div>
        <div class="ql-hint">保存后会同步到当天“每日管理”；如归入事项，也会更新事项进展。“本步已处理”只结束本条记录，不会自动把任务标记为已完成；需要时点右上角铅笔图标编辑实际完成。</div>
      </div>
      <div class="modal-f"><button class="btn" id="ql-view">查看工作记录</button><button class="btn" id="ql-files">成果文件</button><span style="flex:1"></span><button class="btn" onclick="PMU.closeQuickLog()">取消</button><button class="btn primary" id="ql-save">保存记录</button></div>
    </div>`;
    document.body.appendChild(quickLogEl);
    quickLogEl.addEventListener('click',e=>{ if(e.target===quickLogEl) closeQuickLog(); });
    quickLogEl.querySelector('#ql-view').onclick=()=>{ const id=quickLogTaskId; closeQuickLog(); if(id) focusTaskLog(id); };
    quickLogEl.querySelector('#ql-files').onclick=()=>{
      const w=selectedQuickWork();
      if(!w){ toast('请先选择已有事项；新建事项保存进展后再添加成果'); return; }
      workFiles(quickLogTaskId,w.id);
    };
    quickLogEl.querySelector('#ql-save').onclick=saveQuickLog;
    quickLogEl.querySelector('#ql-work').onchange=onQuickWorkChange;
    quickLogEl.querySelector('#ql-rename').onclick=startQuickRename;
    quickLogEl.querySelector('#ql-rename-save').onclick=saveQuickRename;
    quickLogEl.querySelector('#ql-rename-cancel').onclick=cancelQuickRename;
    quickLogEl.querySelector('#ql-work-newname').addEventListener('keydown',e=>{
      if(e.key==='Enter'){ e.preventDefault(); saveQuickRename(); }
      else if(e.key==='Escape'){ cancelQuickRename(); }
    });
    return quickLogEl;
  }
  function selectedQuickWork(){
    const el=quickLogEl; if(!el) return null;
    const id=el.querySelector('#ql-work').value;
    if(!id||id==='__new') return null;
    return (window.Store.workItems(quickLogTaskId)||[]).find(x=>x.id===id)||null;
  }
  function startQuickRename(){
    const el=quickLogEl, w=selectedQuickWork(); if(!el||!w) return;
    el.querySelector('#ql-rename').hidden=true;
    const row=el.querySelector('#ql-rename-row');
    row.hidden=false;
    el.querySelector('#ql-work-newname').value=w.title;
    setTimeout(()=>{const inp=el.querySelector('#ql-work-newname'); inp.focus(); inp.select();},20);
  }
  function cancelQuickRename(){
    const el=quickLogEl; if(!el) return;
    el.querySelector('#ql-rename-row').hidden=true;
    el.querySelector('#ql-rename').hidden=!selectedQuickWork();
  }
  function saveQuickRename(){
    const el=quickLogEl, w=selectedQuickWork(); if(!el||!w) return;
    const name=(el.querySelector('#ql-work-newname').value||'').trim();
    if(!name){ toast('事项名称不能为空'); return; }
    if(name!==w.title){
      window.Store.updateWorkItem(w.id,{title:name});
      const opt=el.querySelector('#ql-work').selectedOptions[0];
      if(opt) opt.textContent=name+' · '+wiLabel(w.status);
    }
    el.querySelector('#ql-rename-row').hidden=true;
    el.querySelector('#ql-rename').hidden=false;
    document.dispatchEvent(new CustomEvent('pm:task-updated',{detail:{id:quickLogTaskId}}));
    toast('事项名称已更新');
  }
  function quickWorkOptions(taskId,selected){
    const items=(window.Store.workItems?window.Store.workItems(taskId):[]).filter(w=>w.status!=='closed');
    return `<option value="">不归入事项</option>`+items.map(w=>`<option value="${w.id}" ${w.id===selected?'selected':''}>${esc(w.title)} · ${wiLabel(w.status)}</option>`).join('')+`<option value="__new" ${selected==='__new'?'selected':''}>＋新建事项</option>`;
  }
  function onQuickWorkChange(){
    const el=quickLogEl; if(!el) return;
    const sel=el.querySelector('#ql-work').value;
    el.querySelector('#ql-new-row').hidden=sel!=='__new';
    el.querySelector('#ql-rename-row').hidden=true;
    el.querySelector('#ql-rename').hidden=!(sel&&sel!=='__new');
    if(sel&&sel!=='__new'){
      const w=(window.Store.workItems(quickLogTaskId)||[]).find(x=>x.id===sel);
      if(w){
        if(w.party) el.querySelector('#ql-party').value=w.party;
        if(w.scope) el.querySelector('#ql-scope').value=w.scope;
        if(w.nextFollowUp) el.querySelector('#ql-next').value=w.nextFollowUp;
        if(w.promiseDate) el.querySelector('#ql-promise').value=w.promiseDate;
        el.querySelector('#ql-status').value=w.status==='waiting'?'waiting':w.status==='blocked'?'blocked':'doing';
      }
    }
  }
  function openQuickLog(taskId,opts){
    const t=taskById(taskId); if(!t) return;
    opts=opts||{};
    const el=ensureQuickLog();
    quickLogTaskId=taskId;
    el.querySelector('#ql-task').textContent=`${t.seq?t.seq+' · ':''}${t.name}`;
    el.querySelector('#ql-meta').textContent=`${t.stageName||''}${t.end?' · 计划完成 '+fmt(t.end):''}${t.owner?' · '+t.owner:''}`;
    const openWorks=(window.Store.workItems?window.Store.workItems(taskId):[]).filter(w=>w.status!=='closed');
    const mode=(opts.mode==='matter'||opts.newWork)?'matter':(opts.workId?'work':'record');
    const selected=mode==='matter'?'__new':(opts.workId||(openWorks.length?'':'__new'));
    const titleEl=el.querySelector('#ql-title'), modeHint=el.querySelector('#ql-mode-hint'), saveBtn=el.querySelector('#ql-save'), textLabel=el.querySelector('#ql-text-label');
    if(mode==='matter'){
      titleEl.textContent='新建事项'; saveBtn.textContent='保存事项'; textLabel.textContent='这件事的进展 *';
      modeHint.textContent='先记下这件事的进展；保存后会同时出现在“推进事项”和“工作记录”。';
    }else if(mode==='work'){
      titleEl.textContent='记录事项进展'; saveBtn.textContent='保存进展'; textLabel.textContent='事项进展 *';
      modeHint.textContent='这条记录会归到所选事项，并同步到工作记录和每日管理。';
    }else{
      titleEl.textContent='新建记录'; saveBtn.textContent='保存记录'; textLabel.textContent='今天做了什么 *';
      modeHint.textContent='记下今天做了什么；可归入现有事项，也可在下拉里选“＋新建事项”。';
    }
    el.querySelector('#ql-work').innerHTML=quickWorkOptions(taskId,selected);
    el.querySelector('#ql-party').innerHTML=wiPartyOptions(logParty(t));
    el.querySelector('#ql-date').value=logToday();
    el.querySelector('#ql-time').value=nowTime();
    el.querySelector('#ql-status').value='doing';
    el.querySelector('#ql-text').value='';
    el.querySelector('#ql-result').value='';
    el.querySelector('#ql-blocker').value='';
    el.querySelector('#ql-work-title').value='';
    el.querySelector('#ql-scope').value='';
    el.querySelector('#ql-next').value='';
    el.querySelector('#ql-promise').value='';
    el.querySelector('#ql-work-newname').value='';
    el.querySelector('#ql-rename-row').hidden=true;
    onQuickWorkChange();
    el.classList.add('open');
    setTimeout(()=>el.querySelector('#ql-text').focus(),50);
  }
  function closeQuickLog(){ if(quickLogEl) quickLogEl.classList.remove('open'); }
  function saveQuickLog(){
    const id=quickLogTaskId, t=taskById(id); if(!t) return;
    const el=ensureQuickLog();
    const text=(el.querySelector('#ql-text').value||'').trim();
    const isNewRecord=el.querySelector('#ql-title').textContent==='新建记录';
    if(!text){ alert((isNewRecord?'请填写今天做了什么':'请填写这件事的进展')+'，例如“完成总图意见回复，待规划局确认”。'); el.querySelector('#ql-text').focus(); return; }
    const statusVal=el.querySelector('#ql-status').value;
    const workStatus=statusVal==='waiting'?'waiting':statusVal==='blocked'?'blocked':statusVal==='done'?null:'open';
    const party=el.querySelector('#ql-party').value||logParty(t);
    const next=el.querySelector('#ql-next').value||null;
    const promise=el.querySelector('#ql-promise').value||null;
    const date=el.querySelector('#ql-date').value||logToday();
    const sel=el.querySelector('#ql-work').value;
    let workId='';
    try{
      if(sel==='__new'){
        const title=(el.querySelector('#ql-work-title').value||'').trim()||text.split(/[。；;\n]/)[0].slice(0,40)||t.name;
        const w=window.Store.addWorkItem(id,{title,party,discipline:(t.disciplines||[])[0]||'',
          scope:(el.querySelector('#ql-scope').value||'').trim(),
          status:workStatus||'open',nextFollowUp:next,promiseDate:promise,targetDate:t.end,source:'quick-log'});
        workId=w.id;
      }else if(sel){
        const w=(window.Store.workItems(id)||[]).find(x=>x.id===sel);
        if(w){
          const patch={party,nextFollowUp:next,promiseDate:promise,scope:(el.querySelector('#ql-scope').value||'').trim()};
          if(workStatus) patch.status=workStatus;
          window.Store.updateWorkItem(sel,patch);
          workId=sel;
        }
      }
      const payload={date,title:text,status:statusVal==='done'?'done':'doing',blocked:statusVal==='blocked',
        waiting:statusVal==='waiting',workId,followUp:next||'',promiseDate:promise||'',
        time:el.querySelector('#ql-time').value||'',result:(el.querySelector('#ql-result').value||'').trim(),
        blocker:(el.querySelector('#ql-blocker').value||'').trim(),
        category:logCategory(t),party,discipline:(t.disciplines||[])[0]||'',priority:'normal'};
      window.Store.addTaskLog(id,payload);
      closeQuickLog();
      if(drawerTaskId===id && ((drawer&&drawer.classList.contains('open')) || document.getElementById('card'))) refreshTaskDetail(id);
      else document.dispatchEvent(new CustomEvent('pm:task-updated',{detail:{id}}));
      toast('已记录：'+date+'，并同步每日管理');
    }catch(e){ alert('保存失败：'+e.message); }
  }

  let overlay,drawer;
  function ensureDrawer(){
    if(drawer) return;
    overlay=document.createElement('div'); overlay.className='overlay'; overlay.onclick=closeDrawer; document.body.appendChild(overlay);
    drawer=document.createElement('div'); drawer.className='drawer'; document.body.appendChild(drawer);
  }
  function openTask(id,tab){
    const t=taskById(id); if(!t) return;
    const changed=drawerTaskId!==id;
    const closed=!drawer||!drawer.classList.contains('open');
    if(changed) logEdit=null;
    if(changed){ mattersShowAll=false; }
    if(changed||(closed&&!tab)){ drawerTab='matters'; }
    if(tab) drawerTab=tab;
    drawerTaskId=id;
    ensureDrawer(); drawer.innerHTML=renderTaskDetail(t); requestAnimationFrame(()=>{overlay.classList.add('open');drawer.classList.add('open');});
    if(changed||closed||tab) drawer.scrollTop=0;
  }
  function closeDrawer(){ if(overlay) overlay.classList.remove('open'); if(drawer) drawer.classList.remove('open'); logEdit=null; }
  function focusWorkItem(taskId,workId){
    const t=taskById(taskId); if(!t) return;
    drawerTab='matters';
    openTask(taskId,'matters');
    setTimeout(()=>{
      const id=String(workId||'').replace(/"/g,'');
      const el=document.querySelector('.wi-card[data-work-id="'+id+'"]');
      if(el){ el.scrollIntoView({block:'center',behavior:'smooth'}); el.classList.add('wi-focus'); setTimeout(()=>el.classList.remove('wi-focus'),2600); }
    },120);
  }

  function exportCSV(tasks,filename='进度计划.csv'){
    const head=['序号','任务','阶段','专业','责任人','类型','级别','公司考核','技术角色','计划开始','标准工期','计划完成','实际完成','实际完成说明','状态','备注','关注点','检查表','红线','历史案例','成果物','模板','风险'];
    const rows=tasks.map(t=>[
      t.seq,t.name,t.stageName,(t.disciplines||[]).join('、'),t.owner||'',t.typeName,t.level,t.assess,t.techRole,
      fmt(t.start),t.duration||'',fmt(t.end),t.actual?fmt(t.actual):'',t.actualText||'',t.statusLabel,t.remark||'',
      (t.focus||[]).join('；'),(t.checklist||[]).join('；'),(t.redlines||[]).join('；'),(t.cases||[]).join('；'),(t.outputs||[]).join('、'),
      (t.templates||[]).map(id=>curatedById(id)?.label||id).join('；'),t.risk
    ]);
    const csv=[head,...rows].map(r=>r.map(x=>`"${String(x??'').replace(/"/g,'""')}"`).join(',')).join('\r\n');
    const blob=new Blob(['﻿'+csv],{type:'text/csv;charset=utf-8'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename; a.click(); URL.revokeObjectURL(a.href);
  }

  function printPage(){ window.print(); }

  window.PMU={PM,TPL,$,$$,esc,fmt,fmtCN,daysBetween,today,STATUS,statusBadge,levelBadge,roleBadge,assessBadge,optBadge,renderHeader,fileHref,copyText,copyPath,openLocalFile,openLocalPath,toast,taskById,curatedById,stageOf,stageColor,actionDate,quickCalc,quickDiscChange,saveQuickEdit,refreshTaskDetail,setDrawerTab,mattersView,mattersMore,focusTaskLog,openQuickLog,closeQuickLog,saveQuickLog,toggleWorkItemRecords,closeWorkItem,reopenWorkItem,editWorkItem,closeWorkItemEditor,saveWorkItemEdit,uploadTaskResults,addAttachments,openTaskFile,fileDialog,closeFileDialog,inspectPath,checkPaths,editTaskPath,editWorkFilePath,deleteTaskResult,workFiles,closeWorkFiles,openWorkFile,setWorkFileStatus,deleteWorkFile,newWorkFileVersion,assignLog,closeAssignLog,saveTaskLog,editTaskLog,cancelTaskLogEdit,deleteTaskLog,removeTaskTemplate,replaceTemplateFile,openTplPicker,closeTplPicker,renderTaskDetail,openTask,focusWorkItem,closeDrawer,exportCSV,printPage,showSyncBanner};
})();
