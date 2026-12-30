/* 任务附件：优先 IndexedDB；若浏览器/本地文件环境不可用，自动回退 localStorage（base64） */
(function(){
  const DB_NAME='pm_files', STORE='files', LS_PREFIX='pm_att_';
  let dbp=null, idbBroken=(typeof indexedDB==='undefined')||location.protocol==='file:';
  const LS=()=>window.PM_STORAGE||null;
  const MEM_ATT=Object.create(null);

  function open(){
    if(idbBroken) return Promise.reject(new Error('IndexedDB unavailable'));
    if(dbp) return dbp;
    dbp=new Promise((resolve,reject)=>{
      let done=false;
      const timer=setTimeout(()=>{if(!done){done=true;idbBroken=true;reject(new Error('IndexedDB timeout'));}},1500);
      let req;
      try{req=indexedDB.open(DB_NAME,1);}catch(e){clearTimeout(timer);idbBroken=true;reject(e);return;}
      req.onupgradeneeded=()=>{
        const db=req.result;
        if(!db.objectStoreNames.contains(STORE)){
          const s=db.createObjectStore(STORE,{keyPath:'id'});
          s.createIndex('taskId','taskId',{unique:false});
          s.createIndex('projectId','projectId',{unique:false});
        }
      };
      req.onsuccess=()=>{if(done)return;done=true;clearTimeout(timer);resolve(req.result);};
      req.onerror=()=>{if(done)return;done=true;clearTimeout(timer);idbBroken=true;reject(req.error);};
    });
    return dbp;
  }
  async function tryDb(){ try{ return await open(); }catch(e){ return null; } }
  const uid=()=> 'att_'+Math.random().toString(36).slice(2,9)+Date.now().toString(36).slice(-4);
  function lsAll(){
    const store=LS();
    if(!store) return Object.values(MEM_ATT);
    const out=[];
    for(let i=0;i<store.length;i++){
      const k=store.key(i);
      if(!k||!k.startsWith(LS_PREFIX)) continue;
      try{out.push(JSON.parse(store.getItem(k)));}catch(e){}
    }
    return out;
  }
  const lsGet=id=>{const store=LS(); if(!store) return MEM_ATT[id]||null; const s=store.getItem(LS_PREFIX+id);return s?JSON.parse(s):null;};
  const lsDel=id=>{const store=LS(); if(store) store.removeItem(LS_PREFIX+id); else delete MEM_ATT[id];};
  function lsPut(rec){
    const store=LS();
    if(!store){ MEM_ATT[rec.id]=rec; return; }
    try{store.setItem(LS_PREFIX+rec.id,JSON.stringify(rec));}
    catch(e){throw new Error('浏览器本地存储空间不足，请删除部分附件，或改用“复制路径”方式关联大文件。');}
  }
  function blobToBase64(blob){
    return new Promise((resolve,reject)=>{
      const fr=new FileReader();
      fr.onload=()=>resolve(String(fr.result).split(',')[1]||'');
      fr.onerror=()=>reject(fr.error);
      fr.readAsDataURL(blob);
    });
  }
  function base64ToBlob(b64,type){
    const bin=atob(b64), arr=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
    return new Blob([arr],{type:type||'application/octet-stream'});
  }

  async function add(file,taskId,projectId){
    const id=uid();
    const meta={id,taskId,projectId,name:file.name,type:file.type||'',size:file.size,createdAt:new Date().toISOString()};
    const db=await tryDb();
    if(db){
      try{
        await new Promise((resolve,reject)=>{
          const t=db.transaction(STORE,'readwrite'); t.objectStore(STORE).put({...meta,blob:file});
          t.oncomplete=resolve; t.onerror=()=>reject(t.error);
        });
        return meta;
      }catch(e){/* fallback */}
    }
    const data=await blobToBase64(file);
    lsPut({...meta,data});
    return meta;
  }
  async function get(id){
    const db=await tryDb();
    if(db){
      try{
        const rec=await new Promise((resolve,reject)=>{
          const r=db.transaction(STORE,'readonly').objectStore(STORE).get(id);
          r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error);
        });
        if(rec) return rec;
      }catch(e){}
    }
    const rec=lsGet(id);
    if(!rec) return null;
    return {...rec,blob:base64ToBlob(rec.data,rec.type)};
  }
  async function del(id){
    lsDel(id);
    const db=await tryDb(); if(!db) return;
    try{await new Promise((resolve,reject)=>{const t=db.transaction(STORE,'readwrite');t.objectStore(STORE).delete(id);t.oncomplete=resolve;t.onerror=()=>reject(t.error);});}catch(e){}
  }
  async function listByTask(taskId){
    const map=new Map();
    const db=await tryDb();
    if(db){
      try{
        const arr=await new Promise((resolve,reject)=>{
          const r=db.transaction(STORE,'readonly').objectStore(STORE).index('taskId').getAll(taskId);
          r.onsuccess=()=>resolve(r.result||[]); r.onerror=()=>reject(r.error);
        });
        arr.forEach(x=>map.set(x.id,x));
      }catch(e){}
    }
    lsAll().filter(x=>x.taskId===taskId).forEach(x=>{if(!map.has(x.id))map.set(x.id,x);});
    return [...map.values()];
  }
  async function listByProject(projectId){
    const map=new Map();
    const db=await tryDb();
    if(db){
      try{
        const arr=await new Promise((resolve,reject)=>{
          const r=db.transaction(STORE,'readonly').objectStore(STORE).index('projectId').getAll(projectId);
          r.onsuccess=()=>resolve(r.result||[]); r.onerror=()=>reject(r.error);
        });
        arr.forEach(x=>map.set(x.id,x));
      }catch(e){}
    }
    lsAll().filter(x=>x.projectId===projectId).forEach(x=>{if(!map.has(x.id))map.set(x.id,x);});
    return [...map.values()];
  }
  async function deleteByTask(taskId){
    const arr=await listByTask(taskId);
    for(const x of arr) await del(x.id);
    return arr.length;
  }
  async function deleteByProject(projectId){
    const arr=await listByProject(projectId);
    for(const x of arr) await del(x.id);
    return arr.length;
  }
  async function totalSize(projectId){
    const arr=await listByProject(projectId);
    return arr.reduce((a,x)=>a+(x.size||0),0);
  }
  async function exportAll(projectId){
    const arr=await listByProject(projectId), out=[];
    for(const x of arr){
      const data=x.data||(x.blob?await blobToBase64(x.blob):'');
      out.push({id:x.id,taskId:x.taskId,name:x.name,type:x.type,size:x.size,createdAt:x.createdAt,data});
    }
    return out;
  }
  async function importAll(projectId,items){
    const metas=[];
    for(const x of items||[]){
      const meta={id:x.id||uid(),taskId:x.taskId,projectId,name:x.name,type:x.type,size:x.size,createdAt:x.createdAt||new Date().toISOString()};
      const db=await tryDb();
      if(db && x.data){
        try{
          const blob=base64ToBlob(x.data,x.type);
          await new Promise((resolve,reject)=>{const t=db.transaction(STORE,'readwrite');t.objectStore(STORE).put({...meta,blob});t.oncomplete=resolve;t.onerror=()=>reject(t.error);});
          metas.push(meta); continue;
        }catch(e){}
      }
      if(x.data) lsPut({...meta,data:x.data});
      metas.push(meta);
    }
    return metas;
  }
  function humanSize(n){
    if(n==null) return '';
    if(n<1024) return n+' B';
    if(n<1024*1024) return (n/1024).toFixed(1)+' KB';
    if(n<1024*1024*1024) return (n/1024/1024).toFixed(1)+' MB';
    return (n/1024/1024/1024).toFixed(2)+' GB';
  }
  function mode(){ const m=window.Store?window.Store.storageMode():'memory'; return m==='local'?'浏览器本地存储':m==='session'?'浏览器临时会话存储':'内存（本页有效）'; }
  window.Attachments={add,get,del,listByTask,deleteByTask,listByProject,deleteByProject,exportAll,importAll,totalSize,humanSize,mode};
})();
