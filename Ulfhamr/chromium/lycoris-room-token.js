// Build the drop in the page itself so Firefox exposes the file to Lycoris.
(() => {
 'use strict';
 document.addEventListener('ulfhamr-token-drop',event=>{
  const encoded=event.detail;
  if(event.target!==document||typeof encoded!=='string'||encoded.length>2000000||!encoded.startsWith('UEsDB'))return;
  const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  if(bytes[0]!==80||bytes[1]!==75||bytes[2]!==3||bytes[3]!==4)return;
  const transfer=new DataTransfer();
  transfer.items.add(new File([bytes],'Ulfhamr-Token.zip',{type:'application/zip'}));
  document.body.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
  event.preventDefault();
 });
})();
