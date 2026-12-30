/* 界面缩放与首屏背景：必须在 <head> 中、样式表之前加载，避免页面先小后大/白闪。
   设置页“显示比例”写 localStorage.pm_ui_scale_v1：auto / 1 / 1.1 / 1.2 / 1.3 / 1.5 */
(function(){
  var KEY='pm_ui_scale_v1';
  function stored(){ try{ return localStorage.getItem(KEY)||'auto'; }catch(e){ return 'auto'; } }
  function pageFade(){ try{ return (localStorage.getItem('pm_page_fade_v1')||'fade')!=='none'; }catch(e){ return true; } }
  function autoZ(){
    var w=window.innerWidth||window.screen&&window.screen.width||1280;
    return w>=3000?1.3:w>=2200?1.15:w>=1800?1.05:1;
  }
  function zFor(v){ v=v||stored(); if(v==='auto') return autoZ(); var n=parseFloat(v); return n>0?n:1; }
  function apply(){
    var z=zFor();
    if(Math.abs(z-1)<0.001) document.documentElement.style.removeProperty('zoom');
    else document.documentElement.style.zoom=String(z);
    window.__PM_UI_ZOOM=z;
    try{ window.dispatchEvent(new CustomEvent('pm:ui-scale',{detail:{zoom:z}})); }catch(e){}
  }
  document.documentElement.style.background='#F4F4F0';
  if(pageFade()) document.documentElement.classList.add('pm-page-enter');
  if(window.innerWidth) apply();
  else document.addEventListener('DOMContentLoaded',apply,{once:true});
  var timer=null;
  window.addEventListener('resize',function(){
    if(stored()!=='auto') return;
    clearTimeout(timer);
    timer=setTimeout(apply,180);
  });
  function pageIn(){
    requestAnimationFrame(function(){ requestAnimationFrame(function(){ document.documentElement.classList.remove('pm-page-enter'); }); });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',pageIn,{once:true});
  else pageIn();
  window.addEventListener('pageshow',function(){ document.documentElement.classList.remove('pm-page-leave'); });
  window.PM_UI_SCALE={get:stored,autoZ:autoZ,apply:apply,current:zFor,pageFade:pageFade};
})();
