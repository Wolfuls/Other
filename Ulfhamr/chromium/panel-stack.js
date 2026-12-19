/* Open panels share the table's window order. A folded Axe bookmark is a separate control. */
(()=>{'use strict';
 function axeFront(host,stacks){
  let top=0;
  for(const el of stacks){
   if(el===host||el.hasAttribute('data-z-layer'))continue;
   top=Math.max(top,Number(el.style.zIndex)||0);
  }
  return top;
 }
 function raise(host,stacks,axe=false){
  if(axe){
   host.style.zIndex=String(axeFront(host,stacks)+1);
   return;
  }
  const windows=Array.from(stacks),z=el=>Number.parseInt(el.style.zIndex,10)||9000;
  const bottom=windows.length?Math.min(...windows.map(z)):9000,top=Math.max(9000,...windows.map(z));
  for(const el of windows)el.style.zIndex=String(Math.max(9000,z(el)-bottom+9000));
  host.style.zIndex=String(top-bottom+9001);
 }
 const api={raise,axeFront};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.UlfPanelStack=api;
})();
