/* 自动/手动备份到本地服务器 backups 目录；服务器不可用时回退为下载 JSON */
(function(){
  const API='/api';
  let available=null, timer=null, dirty=false;
  const store=()=>window.Store;
  const toast=msg=>{ try{ window.PMU&&window.PMU.toast(msg); }catch(e){} };
  const AUTO_MS=3*60*1000; // 内容变化后 3 分钟自动备份

  function enabled(){
    try{ return (window.PM_STORAGE?window.PM_STORAGE.getItem('pm_auto_backup'):'1')!=='0'; }catch(e){ return true; }
  }
  function setEnabled(v){
    try{ if(window.PM_STORAGE) window.PM_STORAGE.setItem('pm_auto_backup',v?'1':'0'); }catch(e){}
    if(v) schedule(); else { if(timer) clearTimeout(timer); }
  }
  async function ping(force){
    if(available!==null && !force) return available;
    try{
      const r=await fetch(API+'/ping',{cache:'no-store'});
      const j=await r.json(); available=!!j.ok;
    }catch(e){ available=false; }
    return available;
  }
  function payload(kind){
    const p=store().current();
    const data=store().exportProject(p.id); delete data.exportedAt;
    return {projectId:p.id,name:p.name,kind,savedAt:new Date().toISOString(),data};
  }
  function download(obj){
    const p=store().current();
    const blob=new Blob([JSON.stringify(obj,null,2)],{type:'application/json'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob);
    a.download=(p.name||'项目')+'_项目数据.json'; document.body.appendChild(a); a.click();
    setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1500);
  }
  async function manualSave(){
    if(!store()) return;
    if(!(await ping(true))){
      download(store().exportProject(store().currentId())); store().markBackup();
      toast('本地服务器未连接，已下载 JSON 备份'); return {downloaded:true};
    }
    try{
      const p=payload('manual');
      const r=await fetch(API+'/backup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)});
      const j=await r.json(); if(!j.ok) throw new Error(j.error||'保存失败');
      store().markBackup(); dirty=false;
      toast(j.skipped?'内容未变化，保留现有备份':'已保存到 '+j.path);
      return j;
    }catch(e){
      download(store().exportProject(store().currentId())); store().markBackup();
      toast('保存失败，已下载 JSON：'+e.message); return {downloaded:true,error:e.message};
    }
  }
  function schedule(){
    if(!enabled()) return;
    dirty=true;
    if(timer) clearTimeout(timer);
    timer=setTimeout(auto,AUTO_MS);
  }
  async function auto(){
    if(!dirty) return;
    if(!(await ping())) return;
    try{
      const p=payload('auto');
      const r=await fetch(API+'/backup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)});
      const j=await r.json();
      if(j.ok){ dirty=false; store().markBackup(); if(!j.skipped) console.log('[backup]',j.path); }
    }catch(e){/* 下次编辑再试 */}
  }
  async function status(){
    if(!(await ping())) return {available:false};
    try{
      const p=store().current();
      const r=await fetch(API+'/backups?project='+encodeURIComponent(p.id),{cache:'no-store'});
      const j=await r.json(); return Object.assign({available:true},j);
    }catch(e){ return {available:false}; }
  }
  async function openFolder(){
    if(!(await ping(true))) return false;
    try{ const r=await fetch(API+'/open-backups',{method:'POST'}); return r.ok; }catch(e){ return false; }
  }
  // 关闭/跳转页面前，把未自动保存的改动用 sendBeacon 发一次
  window.addEventListener('beforeunload',()=>{
    if(!dirty || !available) return;
    try{ navigator.sendBeacon(API+'/backup', new Blob([JSON.stringify(payload('auto'))],{type:'application/json'})); }catch(e){}
  });
  window.PMBackup={ping,manualSave,schedule,auto,status,openFolder,enabled,setEnabled};
})();
