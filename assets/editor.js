/* 任务/项目编辑、附件上传 */
(function(){
  const $=(s,r=document)=>r.querySelector(s);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const PM=()=>window.PMU.PM;
  const Store=()=>window.Store;
  const human=n=>window.Attachments.humanSize(n);
  const attRow=(taskId,a)=>{
    const isPath=a.kind==='path';
    return `<div class="att-row"><span class="att-name" title="${esc(isPath?(a.path||a.name):a.name)}">${esc(a.name)}</span><span class="att-size">${isPath?(a.isFolder?'文件夹':'路径'):human(a.size)}</span><button type="button" class="btn sm" onclick="PMU.openTaskFile('${taskId}','attachments','${a.id}')">${a.isFolder?'打开文件夹':'打开'}</button><button type="button" class="btn sm danger" onclick="PMU.deleteAttachment('${taskId}','${a.id}')">删除</button></div>`;
  };
  function renderAttList(taskId){
    const box=document.getElementById('f-att-list'); if(!box) return;
    const task=Store().current().tasks.find(x=>x.id===taskId);
    const arr=(task&&task.attachments)||[];
    box.innerHTML=arr.length?arr.map(a=>attRow(taskId,a)).join(''):'<div class="muted small" style="margin-bottom:6px">暂无附件</div>';
  }

  function ensure(){
    let root=$('#pm-modal');
    if(root) return root;
    root=document.createElement('div'); root.id='pm-modal'; root.className='modal-overlay';
    root.innerHTML=`<div class="modal-card"><div class="modal-h"><h3></h3><button class="x" onclick="PMU.closeModal()">×</button></div><div class="modal-b"></div><div class="modal-f"></div></div>`;
    root.addEventListener('click',e=>{if(e.target===root) closeModal();});
    document.body.appendChild(root);
    return root;
  }
  function openModal(title,body,footer,width){
    const root=ensure();
    root.querySelector('.modal-h h3').textContent=title;
    root.querySelector('.modal-b').innerHTML=body;
    root.querySelector('.modal-f').innerHTML=footer;
    root.querySelector('.modal-card').style.maxWidth=width||'920px';
    root.classList.add('open'); document.body.style.overflow='hidden';
    return root;
  }
  function closeModal(){
    const root=$('#pm-modal'); if(root) root.classList.remove('open');
    document.body.style.overflow='';
  }

  function opts(arr,val){
    return arr.map(x=>`<option value="${esc(x.id||x)}" ${String(x.id||x)===String(val)?'selected':''}>${esc(x.name||x)}</option>`).join('');
  }
  function msGroup(name,options,selected){
    return `<div class="ms-grid">${(options||[]).map(x=>`<label class="chk"><input type="checkbox" name="${name}" value="${esc(x)}" ${(selected||[]).includes(x)?'checked':''}> ${esc(x)}</label>`).join('')}</div>`;
  }
  function field(label,html,cls){
    return `<div class="field ${cls||''}"><label>${esc(label)}</label>${html}</div>`;
  }

  function openTaskForm(id,defaults){
    const P=PM(), t=id?P.tasks.find(x=>x.id===id):null;
    const afterId=(defaults&&defaults.afterId)||null;
    const presetChapter=(defaults&&defaults.chapter)||null;
    const presetChapterName=(defaults&&defaults.chapterName)||null;
    const d=t||Object.assign({level:'二级',opLevel:'三级',assess:'否',techRole:'core',track:'综合',type:'T6',stage:'S1',status:'auto',optional:false},defaults||{});
    const selDisc=Array.isArray(d.disciplines)?d.disciplines:[];
    const statusOpts=[{id:'auto',name:'自动（按日期/实际完成）'},{id:'done',name:'已完成'},{id:'ongoing',name:'进行中'},{id:'notstarted',name:'未开始'},{id:'overdue',name:'已到期未报'},{id:'delayed',name:'延期完成'},{id:'na',name:'不适用'},{id:'unscheduled',name:'待排期'}];
    const tplChecks=(window.TPL.curated||[]).map(c=>`<label class="chk"><input type="checkbox" value="${esc(c.id)}" ${(d.templates||[]).includes(c.id)?'checked':''}> ${esc(c.label)}</label>`).join('');
    const atts=(t&&t.attachments)||[];
    const body=`
      <div class="form-grid">
        ${field('序号（位置）',`<input id="f-seq" type="number" min="1" value="${t?esc(d.seq||''):''}" placeholder="留空=插到所选位置后"><div class="muted" style="font-size:10px;margin-top:2px">序号=列表位置，改后自动移动；原序号 ${esc(t?(t.legacySeq||'—'):'新任务')}</div>`)}
        ${field('任务名称 *',`<input id="f-name" value="${esc(d.name||'')}" placeholder="填写任务名称">`,'span2')}
        ${field('阶段',`<select id="f-stage">${opts(P.stages,d.stage)}</select>`)}
        ${field('类型',`<select id="f-type">${opts(P.types,d.type)}</select>`)}
        ${field('级别',`<select id="f-level"><option value="">—</option>${opts(['里程碑','一级','二级'],d.level)}</select>`)}
        ${field('运营级别',`<select id="f-oplevel"><option value="">—</option>${opts(['一级','二级','三级'],d.opLevel)}</select>`)}
        ${field('公司考核',`<select id="f-assess"><option value="" ${d.assess!=='是'&&d.assess!=='否'?'selected':''}>—</option><option value="是" ${d.assess==='是'?'selected':''}>是</option><option value="否" ${d.assess==='否'?'selected':''}>否</option></select>`)}
        ${field('技术角色',`<select id="f-role"><option value="core" ${d.techRole==='core'?'selected':''}>技术主责</option><option value="support" ${d.techRole==='support'?'selected':''}>技术配合</option><option value="external" ${d.techRole==='external'?'selected':''}>外部前置</option></select>`)}
        ${field('责任人',`<input id="f-owner" value="${esc(d.owner||'')}" placeholder="暂时可留空，后续直接填责任人姓名">`,'span2')}
        ${field('原表专业（参考）',`<input value="${esc(d.discipline||'')}" disabled>`)}
        ${field('专业（可多选）',`${msGroup('f-disciplines',P.disciplines,selDisc)}<div class="muted small" style="margin-top:3px">全专业=全部设计专业；勾选“全专业”会清空其他专业选项</div>`,'span4')}
        ${field('标准工期（天）',`<input id="f-dur" type="number" min="0" value="${d.duration||''}">`)}
        ${field('计划开始',`<input id="f-start" type="date" value="${d.start||''}">`)}
        ${field('计划完成',`<input id="f-end" type="date" value="${d.end||''}">`)}
        ${field('实际完成',`<input id="f-actual" type="date" value="${d.actual||''}">`)}
        ${field('完成情况',`<select id="f-status">${opts(statusOpts,d.statusManual?d.status:'auto')}</select>`)}
        ${field('实际完成说明',`<input id="f-actual-text" value="${esc(d.actualText||'')}" placeholder="如 已完成/不涉及">`)}
        <div class="field span4" style="min-height:0"><div id="date-warn-inline" class="small" style="color:#B4424E"></div></div>
        ${field('按项目选用（如适用）',`<label class="chk" title="只有本项目实际发生才需要做，例如公寓调整、实体样板间、可选专项"><input id="f-opt" type="checkbox" ${d.optional?'checked':''}> 如适用</label>`)}
        ${field('前置条件',`<textarea id="f-pre" rows="2">${esc(d.pre||'')}</textarea>`,'span4')}
        ${field('关注点（一行一条）',`<textarea id="f-focus" rows="7" placeholder="每行一条关注点">${esc((d.focus||[]).join('\n'))}</textarea>`,'span4')}
        ${field('检查表（一行一条）',`<textarea id="f-checklist" rows="5" placeholder="每行一条检查项">${esc((d.checklist||[]).join('\n'))}</textarea>`,'span4')}
        ${field('红线（一行一条）',`<textarea id="f-redlines" rows="4" placeholder="每行一条红线">${esc((d.redlines||[]).join('\n'))}</textarea>`,'span4')}
        ${field('历史案例（一行一条，示意可替换）',`<textarea id="f-cases" rows="4" placeholder="每行一个案例">${esc((d.cases||[]).join('\n'))}</textarea>`,'span4')}
        ${field('成果物（用、分隔）',`<input id="f-deliv" value="${esc((d.outputs||[]).join('、'))}">`,'span4')}
        ${field('风险/红线',`<input id="f-risk" value="${esc(d.risk||'')}">`,'span4')}
        ${field('备注',`<input id="f-remark" value="${esc(d.remark||'')}">`,'span4')}
        <div class="field span4"><label style="display:flex;justify-content:space-between;align-items:center">关联制度/模板（勾选）<a href="templates.html#manage" target="_blank" style="font-size:11px;color:#8C1D2F;font-weight:400">管理/更新模板库</a></label><div class="tpl-checks">${tplChecks||'<span class="muted small">模板库未加载</span>'}</div></div>
        <div class="field span4"><label>参考附件（可直接引用共享盘文件/文件夹）</label>
          <div class="att-list" id="f-att-list">${atts.length?atts.map(a=>attRow(t.id,a)).join(''):'<div class="muted small" style="margin-bottom:6px">暂无附件</div>'}</div>
          ${t?'<button type="button" class="btn sm" id="f-att-add">＋ 添加附件</button>':'<div class="muted small">新建任务保存后，可在“模板附件 → 参考附件”里添加。</div>'}
        </div>
      </div>
      <div class="muted small" style="margin-top:6px">相对拿地：<span id="rel-hint">—</span> · 项目拿地日：${esc(P.project.landDate)} <span id="date-warn" style="color:#B4424E;margin-left:10px"></span></div>`;
    const footer=`${t?'<button class="btn danger" id="btn-del">删除任务</button>':''}<span style="flex:1"></span><button class="btn" onclick="PMU.closeModal()">取消</button><button class="btn primary" id="btn-save">保存</button>`;
    openModal(t?'编辑任务':'新增任务',body,footer,'980px');
    if(t){
      const addBtn=document.getElementById('f-att-add');
      if(addBtn) addBtn.onclick=()=>window.PMU.addAttachments(t.id,()=>renderAttList(t.id));
    }
    const allDisc=document.querySelector('input[name="f-disciplines"][value="全专业"]');
    document.querySelectorAll('input[name="f-disciplines"]').forEach(cb=>cb.addEventListener('change',()=>{
      if(!allDisc) return;
      if(cb.value==='全专业'&&cb.checked){ document.querySelectorAll('input[name="f-disciplines"]').forEach(x=>{ if(x!==cb) x.checked=false; }); }
      else if(cb.value!=='全专业'&&cb.checked){ allDisc.checked=false; }
    }));

    const updateRel=()=>{
      const s=$('#f-start').value,e=$('#f-end').value,land=P.project.landDate;
      const off=v=>v?Math.round((new Date(v+'T00:00:00')-new Date(land+'T00:00:00'))/86400000):null;
      $('#rel-hint').textContent=`D+${off(s)??'—'} → D+${off(e)??'—'}`;
      const a=$('#f-actual').value, w1=$('#date-warn'), w2=$('#date-warn-inline');
      let msg='';
      if(s&&e&&s>e) msg='计划开始晚于计划完成，请检查';
      else if(a&&s&&a<s) msg='实际完成早于计划开始，请核实';
      if(w1) w1.textContent=msg; if(w2) w2.textContent=msg;
    };
    ['f-start','f-end','f-actual'].forEach(x=>$('#'+x).addEventListener('change',updateRel)); updateRel();
    const autoEnd=()=>{
      const s=$('#f-start').value, raw=$('#f-dur').value;
      if(!s||raw==='') return;
      const n=Number(raw);
      if(!Number.isFinite(n)||n<0) return;
      const end=window.Store.calcEnd(s,n);
      if(end){ $('#f-end').value=end; updateRel(); }
    };
    $('#f-start').addEventListener('change',autoEnd);
    $('#f-dur').addEventListener('input',autoEnd);

    $('#btn-save').onclick=async()=>{
      const v=x=>($('#'+x).value||'').trim();
      if(!v('f-name')){alert('请填写任务名称');return;}
      if(v('f-start')&&v('f-end')&&v('f-start')>v('f-end')){alert('计划开始不能晚于计划完成');return;}
      const seqRaw=v('f-seq');
      let pos=null;
      if(seqRaw){
        pos=Number(seqRaw);
        if(!Number.isInteger(pos)||pos<1){ alert('序号需为正整数（如 12），不是章节号。'); return; }
      }
      let discs=[...document.querySelectorAll('input[name="f-disciplines"]:checked')].map(x=>x.value);
      if(discs.includes('全专业')) discs=['全专业'];
      const startVal=v('f-start'), durRaw=v('f-dur');
      let endVal=v('f-end');
      if(!endVal&&startVal&&durRaw!=='') endVal=window.Store.calcEnd(startVal,Number(durRaw))||'';
      const patch={name:v('f-name'),stage:v('f-stage'),disciplines:discs,
        type:v('f-type'),level:v('f-level'),
        opLevel:v('f-oplevel'),assess:v('f-assess'),techRole:v('f-role'),owner:v('f-owner'),
        duration:durRaw===''?null:Number(durRaw),start:startVal||null,end:endVal||null,actual:v('f-actual')||null,
        actualText:v('f-actual-text'),status:v('f-status'),pre:v('f-pre'),deliverableRaw:v('f-deliv'),
        outputs:v('f-deliv').split(/[、,，]/).map(x=>x.trim()).filter(Boolean),
        focus:v('f-focus').split('\n').map(x=>x.trim()).filter(Boolean),
        checklist:v('f-checklist').split('\n').map(x=>x.trim()).filter(Boolean),
        redlines:v('f-redlines').split('\n').map(x=>x.trim()).filter(Boolean),
        cases:v('f-cases').split('\n').map(x=>x.trim()).filter(Boolean),
        templates:[...document.querySelectorAll('.tpl-checks input:checked')].map(x=>x.value),
        risk:v('f-risk'),remark:v('f-remark'),optional:$('#f-opt').checked};
      if(patch.status==='auto'){ delete patch.status; patch.statusManual=false; }
      if(!t){ patch.chapter=presetChapter; patch.chapterName=presetChapterName; }
      let task = t ? Store().updateTask(t.id,patch) : Store().addTask(patch,afterId);
      if(pos!==null){
        if(pos!==task.order){
          const occ=Store().taskAt(pos,task.id);
          let doMove=true, replace=false;
          if(occ){
            if(confirm(`序号 ${pos} 已被“${occ.name}”占用。\n\n确定：原任务及后续自动顺延\n取消：进入“删除/替换”选择`)){
              doMove=true;
            }else if(confirm(`是否删除原任务“${occ.name}”并占用序号 ${pos}？\n\n确定=删除原任务；取消=保留原任务、不移动`)){
              doMove=true; replace=true;
            }else{
              doMove=false;
            }
          }
          if(doMove) Store().moveToPosition(task.id,pos,replace);
        }
      }
      location.reload();
    };
    if(t) $('#btn-del').onclick=async()=>{
      if(!confirm(`确认删除任务“${t.name}”？附件一并删除。`)) return;
      try{ await window.Attachments.deleteByTask(t.id); }catch(e){}
      Store().deleteTask(t.id); location.reload();
    };
  }

  async function uploadFiles(taskId,files){
    const p=Store().current(), t=p.tasks.find(x=>x.id===taskId); if(!t) return;
    const arr=[...(t.attachments||[])];
    try{
      for(const f of files){
        if(f.size>50*1024*1024 && !confirm(`“${f.name}”超过 50MB，可能影响导出/备份。继续上传？`)) continue;
        const meta=await window.Attachments.add(f,taskId,p.id); arr.push(meta);
      }
      Store().updateTask(taskId,{attachments:arr});
    }catch(e){ alert('附件上传失败：'+e.message); }
  }

  async function openAttachment(id){
    const rec=await window.Attachments.get(id);
    if(!rec){alert('附件不存在或已被删除');return;}
    // 本地服务器模式：交给系统默认程序直接打开（Word/Excel/PDF 等）
    if(location.protocol!=='file:'){
      try{
        const r=await fetch('/api/open-attachment?name='+encodeURIComponent(rec.name),{method:'POST',body:rec.blob});
        const j=await r.json().catch(()=>null);
        if(r.ok&&j&&j.ok){ if(window.PMU&&PMU.toast) PMU.toast('已用本机默认程序打开'); return; }
      }catch(e){}
    }
    // 回退：浏览器下载/打开
    const url=URL.createObjectURL(rec.blob);
    const a=document.createElement('a'); a.href=url; a.download=rec.name; document.body.appendChild(a); a.click();
    setTimeout(()=>{URL.revokeObjectURL(url);a.remove();},15000);
  }
  async function deleteAttachment(taskId,attId){
    const t=Store().current().tasks.find(x=>x.id===taskId);
    const f=(t?.attachments||[]).find(x=>x.id===attId);
    if(!confirm(`确认删除附件“${f?f.name:''}”？${f&&f.kind==='path'?'只删记录，不会删除共享盘上的文件。':''}`)) return;
    if(f&&f.kind!=='path'&&window.Attachments) await window.Attachments.del(attId);
    const arr=(t?.attachments||[]).filter(x=>x.id!==attId);
    Store().updateTask(taskId,{attachments:arr});
    if(document.getElementById('f-att-list')) renderAttList(taskId);
    if(window.PMU&&PMU.refreshTaskDetail) PMU.refreshTaskDetail(taskId);
    document.dispatchEvent(new CustomEvent('pm:task-updated',{detail:{id:taskId}}));
    if(window.PMU&&PMU.toast) PMU.toast('附件已删除');
  }

  // 任务清单：勾选=保留。新建标准项目时用来选任务；计划表里用来批量删除/改名。
  function openTaskPicker({tasks,mode='create',title,confirmLabel,onConfirm,onBack}){
    const list=(tasks||[]).map((t,i)=>({...t,key:t.key!==undefined?t.key:i,checked:true,origName:t.name||'',name:t.name||''}));
    if(!list.length&&mode==='edit'){
      openModal(title||'任务清单',`<div class="tp-empty" style="padding:42px 20px">当前项目还没有任务。</div>`,`<span style="flex:1"></span><button class="btn" onclick="PMU.closeModal()">关闭</button>`,'640px');
      return;
    }
    const groups=[]; const gmap=new Map();
    list.forEach(t=>{
      const gk=String(t.chapter||t.stage||'')+'|'+String(t.chapterName||t.stageName||'未分组');
      let g=gmap.get(gk);
      if(!g){ g={id:'g'+groups.length,name:t.chapterName||t.stageName||'未分组',items:[]}; gmap.set(gk,g); groups.push(g); }
      g.items.push(t);
    });
    const body=`<div class="tp-wrap">
      <div class="tp-toolbar">
        <input id="tp-q" class="input" placeholder="搜索任务名 / 序号 / 阶段">
        <button type="button" class="btn sm" data-tp-act="all">全选</button>
        <button type="button" class="btn sm" data-tp-act="none">全不选</button>
        <button type="button" class="btn sm" data-tp-act="required">只选必做</button>
        <label class="chk"><input id="tp-only" type="checkbox"> 仅看已选</label>
      </div>
      <div class="tp-summary"><b id="tp-count"></b><span id="tp-note"></span></div>
      <div class="tp-list" id="tp-list">
        ${groups.map(g=>`<div class="tp-group" data-group="${g.id}">
          <div class="tp-group-h"><label class="chk"><input type="checkbox" data-group-check="${g.id}"> <span>${esc(g.name)}</span></label><span class="tp-gcount" data-group-count="${g.id}"></span></div>
          ${g.items.map(t=>`<div class="tp-row" data-key="${esc(t.key)}" data-search="${esc([t.seq,t.name,t.chapterName,t.stageName,t.optional?'如适用':''].join(' ').toLowerCase())}">
            <input type="checkbox" data-check="${esc(t.key)}" checked aria-label="保留 ${esc(t.name)}">
            <span class="tp-seq">${esc(t.seq||'—')}</span>
            <input class="tp-name" data-name="${esc(t.key)}" value="${esc(t.name)}" spellcheck="false" aria-label="任务名称">
            <span class="tp-badges">${t.optional?'<span class="tp-badge">如适用</span>':''}${t.level?`<span class="tp-badge level">${esc(t.level)}</span>`:''}</span>
          </div>`).join('')}
        </div>`).join('')}
        <div class="tp-empty" id="tp-empty" hidden>没有符合条件的任务</div>
      </div>
    </div>`;
    const footer=`<span class="small muted" id="tp-foot">${mode==='edit'?'删除可用 Ctrl+Z 撤销（任务附件不恢复）':'创建后仍可在计划表批量调整'}</span><span style="flex:1"></span>${onBack?'<button class="btn" id="tp-back">上一步</button>':''}<button class="btn" onclick="PMU.closeModal()">取消</button><button class="btn primary" id="tp-confirm">${esc(confirmLabel||(mode==='edit'?'保存调整':'创建项目'))}</button>`;
    openModal(title||(mode==='edit'?'任务清单':'选择要保留的任务'),body,footer,'900px');
    const byKey=new Map(list.map(t=>[String(t.key),t]));
    const rows=new Map(); const groupEls=new Map();
    document.querySelectorAll('#tp-list .tp-row').forEach(el=>rows.set(el.dataset.key,el));
    document.querySelectorAll('#tp-list .tp-group').forEach(el=>groupEls.set(el.dataset.group,el));
    const checkEl=key=>document.querySelector(`[data-check="${String(key).replace(/"/g,'\\"')}"]`);
    function updateCounts(){
      const selected=list.filter(t=>t.checked).length;
      const total=list.length;
      const c=document.getElementById('tp-count'); if(c) c.textContent=`已选 ${selected} / ${total} 条`;
      const note=document.getElementById('tp-note');
      if(note){
        if(mode==='edit') note.innerHTML=selected<total?`<span class="del">未勾选的 ${total-selected} 条保存后删除</span> · 推进事项/工作记录保留，仅解除任务关联`:'全部保留 · 取消勾选即删除';
        else note.textContent='只创建勾选的任务；任务名可直接修改';
      }
      groups.forEach(g=>{
        const sel=g.items.filter(t=>t.checked).length;
        const cb=document.querySelector(`[data-group-check="${g.id}"]`);
        if(cb){ cb.checked=sel===g.items.length; cb.indeterminate=sel>0&&sel<g.items.length; }
        const gc=document.querySelector(`[data-group-count="${g.id}"]`);
        if(gc) gc.textContent=`${g.items.length} 条 · 已选 ${sel}`;
      });
    }
    function applyVisibility(resetScroll){
      const needle=(document.getElementById('tp-q')?.value||'').trim().toLowerCase();
      const only=!!document.getElementById('tp-only')?.checked;
      let any=false;
      groups.forEach(g=>{
        let vis=0;
        g.items.forEach(t=>{
          const row=rows.get(String(t.key)); if(!row) return;
          const hit=(!needle||(row.dataset.search||'').includes(needle))&&(!only||t.checked);
          row.hidden=!hit; if(hit) vis++;
        });
        const ge=groupEls.get(g.id); if(ge) ge.hidden=vis===0;
        if(vis) any=true;
      });
      const em=document.getElementById('tp-empty'); if(em) em.hidden=any;
      if(resetScroll){ const list=document.getElementById('tp-list'); if(list) list.scrollTop=0; }
    }
    function syncChecks(){
      list.forEach(t=>{
        const cb=checkEl(t.key); if(cb) cb.checked=t.checked;
        const row=rows.get(String(t.key)); if(row) row.classList.toggle('off',!t.checked);
      });
      updateCounts(); applyVisibility();
    }
    document.getElementById('tp-list').addEventListener('change',e=>{
      const cb=e.target.closest('[data-check]');
      if(cb){ const t=byKey.get(cb.dataset.check); if(t){ t.checked=cb.checked; const row=rows.get(cb.dataset.check); if(row) row.classList.toggle('off',!t.checked); updateCounts(); applyVisibility(); } return; }
      const gcb=e.target.closest('[data-group-check]');
      if(gcb){ const g=groups.find(x=>x.id===gcb.dataset.groupCheck); if(g){ g.items.forEach(t=>{ t.checked=gcb.checked; const c=checkEl(t.key); if(c) c.checked=gcb.checked; const row=rows.get(String(t.key)); if(row) row.classList.toggle('off',!gcb.checked); }); updateCounts(); applyVisibility(); } }
    });
    document.getElementById('tp-list').addEventListener('input',e=>{
      const inp=e.target.closest('[data-name]'); if(!inp) return;
      const t=byKey.get(inp.dataset.name); if(!t) return;
      t.name=inp.value;
      const row=rows.get(String(t.key));
      if(row) row.dataset.search=[t.seq,t.name,t.chapterName,t.stageName,t.optional?'如适用':''].join(' ').toLowerCase();
    });
    document.querySelectorAll('[data-tp-act]').forEach(btn=>btn.addEventListener('click',()=>{
      const act=btn.dataset.tpAct;
      list.forEach(t=>{ t.checked=act==='all'?true:act==='none'?false:!t.optional; });
      syncChecks();
    }));
    document.getElementById('tp-q').addEventListener('input',()=>applyVisibility(true));
    document.getElementById('tp-only').addEventListener('change',()=>applyVisibility(true));
    const back=document.getElementById('tp-back'); if(back) back.onclick=()=>{ if(onBack) onBack(); };
    document.getElementById('tp-confirm').onclick=()=>{
      const selected=list.filter(t=>t.checked);
      const empty=selected.find(t=>!String(t.name||'').trim());
      if(empty){ alert(`任务名不能为空：${empty.origName||''}`); const el=document.querySelector(`[data-name="${String(empty.key).replace(/"/g,'\\"')}"]`); if(el){ el.focus(); el.select(); } return; }
      if(mode==='create'&&!selected.length){ if(!confirm('没有勾选任务，将创建一个空白项目。继续？')) return; }
      if(mode==='edit'&&!selected.length){ if(!confirm(`将删除全部 ${list.length} 条任务，项目会变成空白；任务附件会一并删除。确定保存？`)) return; }
      else if(mode==='edit'&&selected.length<list.length){ if(!confirm(`将删除未勾选的 ${list.length-selected.length} 条任务。\n推进事项和工作记录会保留，只解除与任务的关联；任务附件会一并删除。\n\n确定保存？`)) return; }
      onConfirm({selected:selected.map(t=>({key:t.key,name:String(t.name).trim()})),total:list.length});
    };
    updateCounts(); applyVisibility();
  }

  function openProjectForm(mode,id,draft){
    const S=Store(), P=PM();
    const isNew=mode==='new'||mode==='new-blank'||mode==='new-custom';
    const startType=(draft&&draft.type)||(mode==='new-blank'?'blank':mode==='new-custom'?'custom':'standard');
    const p=mode==='edit'?S.current():(draft?{name:draft.name||'',version:draft.version||'2026版',landDate:draft.landDate||P.project.today,openDate:draft.openDate||'',preSaleDate:draft.preSaleDate||''}:{name:'',version:'2026版',landDate:P.project.today,openDate:'',preSaleDate:''});
    const body=`<div class="form-grid">
      ${field('名称 *',`<input id="p-name" value="${esc(p.name||'')}" placeholder="${isNew?'如 示例项目 / 部门年度工作':'如 XX项目'}">`,'span2')}
      ${field('版本',`<input id="p-version" value="${esc(p.version||'2026版')}">`)}
      ${isNew?`<div class="field span4"><label>创建方式</label>
        <div class="p-template-grid">
          <label class="p-choice"><input type="radio" name="p-template" value="standard" ${startType==='standard'?'checked':''}>
            <div><b>标准项目</b><span>从标准模板选择要保留的任务，按拿地日期自动排期</span></div></label>
          <label class="p-choice"><input type="radio" name="p-template" value="blank" ${startType==='blank'?'checked':''}>
            <div><b>空白项目</b><span>0 条任务，正常项目计划表；项目负责人自己新增任务</span></div></label>
          <label class="p-choice wide"><input type="radio" name="p-template" value="custom" ${startType==='custom'?'checked':''}>
            <div><b>自定义工作台</b><span>0 条任务，非项目工作卡片清单；适合制度建设、研究、供方、临时交办等</span></div></label>
        </div>
        <div class="small muted" id="p-tpl-hint" style="margin-top:6px"></div>
      </div>`:''}
      <div class="field" id="p-land-wrap"><label id="p-land-label">拿地日期 *</label><input id="p-land" type="date" value="${esc(p.landDate||'')}"></div>
      <div class="field" id="p-open-wrap"><label>展示区开放</label><input id="p-open" type="date" value="${esc(p.openDate||'')}"></div>
      <div class="field" id="p-sale-wrap"><label>预售证</label><input id="p-sale" type="date" value="${esc(p.preSaleDate||'')}"></div>
      ${mode==='edit'?field('备注',`<textarea id="p-note" rows="3">${esc(p.note||'')}</textarea>`,'span4'):''}
      ${mode==='edit'?field('日期重算',`<label class="chk"><input id="p-recalc" type="checkbox"> 按“相对拿地天数”重算所有任务日期（实际完成保留）</label>`,'span4'):''}
    </div>`;
    const footer=`<span style="flex:1"></span><button class="btn" onclick="PMU.closeModal()">取消</button><button class="btn primary" id="btn-psave">${isNew?'创建':'保存设置'}</button>`;
    openModal(isNew?'新建项目 / 工作台':'项目设置',body,footer,'720px');
    const tplValue=()=>document.querySelector('input[name="p-template"]:checked')?.value||'standard';
    const syncTemplate=()=>{
      if(!isNew) return;
      const v=tplValue(), custom=v==='custom';
      ['p-land-wrap','p-open-wrap','p-sale-wrap'].forEach(id=>{const el=$('#'+id); if(el) el.style.display=custom?'none':'';});
      const lbl=$('#p-land-label'); if(lbl) lbl.textContent=custom?'起始日期':'拿地日期 *';
      const hint=$('#p-tpl-hint');
      if(hint) hint.textContent=v==='standard'?'下一步选择要保留的任务：默认全选 202 条，可按章节勾选、搜索、直接改任务名。':v==='blank'?'将创建一个空白项目：标准阶段、0 条任务，进入计划表后自己新增任务。':'将创建一个空白工作台：0 条任务，可从“计划表 → ＋新增任务”自行添加，任务默认放在“非项目工作”阶段。';
      const save=$('#btn-psave'); if(save) save.textContent=v==='standard'?'下一步：选择任务':'创建';
    };
    document.querySelectorAll('input[name="p-template"]').forEach(x=>x.onchange=syncTemplate);
    syncTemplate();
    $('#btn-psave').onclick=()=>{
      const v=x=>($('#'+x)?.value||'').trim();
      const tpl=isNew?tplValue():'standard';
      if(!v('p-name')){alert('请填写名称');return;}
      if(tpl!=='custom'&&!v('p-land')){alert('请填写拿地日期');return;}
      if(!isNew){
        S.updateProject(S.currentId(),{name:v('p-name'),version:v('p-version'),landDate:v('p-land'),openDate:v('p-open'),preSaleDate:v('p-sale'),note:v('p-note')},$('#p-recalc')?.checked);
        location.href='index.html'; return;
      }
      const form={name:v('p-name'),version:v('p-version'),landDate:v('p-land')||P.project.today,openDate:v('p-open'),preSaleDate:v('p-sale')};
      if(tpl==='standard'){
        openTaskPicker({
          mode:'create',tasks:S.standardTaskOptions(),title:'新建标准项目 · 选择要保留的任务',confirmLabel:'创建项目',
          onBack:()=>openProjectForm('new',null,{...form,type:'standard'}),
          onConfirm:({selected})=>{
            const keys=selected.map(x=>x.key);
            const renames={}; selected.forEach(x=>{ renames[x.key]=x.name; });
            if(keys.length) S.createProject({...form,template:'standard',keepKeys:keys,renames});
            else S.createProject({...form,template:'blank'});
            closeModal(); location.href='index.html';
          }
        });
        return;
      }
      S.createProject({...form,template:tpl});
      closeModal(); location.href='index.html';
    };
  }

  function openFiles(taskId){ return window.PMU.addAttachments(taskId); }

  window.PMU=window.PMU||{};
  Object.assign(window.PMU,{openTaskForm,openProjectForm,openTaskPicker,openAttachment,deleteAttachment,openFiles,closeModal,uploadFiles,openModal});
})();
