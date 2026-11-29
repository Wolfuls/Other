'use strict';
(() => {
 const sheetIds=new WeakMap(), rowIds=new WeakMap();let seq=0;
 const idFor=(map,node)=>{if(!map.has(node))map.set(node,String(++seq));return map.get(node);};
 const visible=e=>e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const ownCells=row=>Array.from(row.children).filter(n=>n.matches('.table-cell,.elm-name-cell,.elm-value-cell'));
 const intValue=value=>/^-?\d+$/.test(String(value).trim())&&Number.isSafeInteger(Number(value))?Number(value):null;
 function readSheet(targetId){
  const sheets=Array.from(document.querySelectorAll('game-character-sheet')).filter(visible);
  if(!targetId&&sheets.length!==1)throw Error(sheets.length?'キャラクターシートを一つだけ開いてください。':'卓で対象コマのキャラクターシートを開いてください。');
  const sheet=targetId?sheets.find(s=>idFor(sheetIds,s)===targetId):sheets[0],rows=[],fields=[];
  if(!sheet)throw Error('対象コマのシートが閉じられました。もう一度選んでください。');
  for(const row of sheet.querySelectorAll('[game-data-element],game-data-element')){
   const cells=ownCells(row);if(cells.length<2)continue;
   const nameCell=cells[cells.length-2],valueCell=cells[cells.length-1];
   const labelInput=nameCell.querySelector('input:not([type=checkbox]):not([type=number]):not([type=range])');
   const label=(labelInput?.value??nameCell.querySelector(':scope > div')?.textContent??nameCell.textContent).trim();if(!label)continue;
   // Axe shows the resource maximum next to the current value. Only the latter is shared.
   const current=valueCell.querySelector('[name="data-current-value"]');
   const input=current||Array.from(valueCell.querySelectorAll('input[type=number],input:not([type]),input[type=text],textarea')).find(visible);
   const view=input&&visible(input)?input:valueCell.querySelector('[data-testid="long-text-read-only"],span.textarea-url');
   if(!view||!visible(view))continue;
   const raw=String(view.value??view.textContent),id=idFor(rowIds,row);
   fields.push({id,label,raw});
   const value=label==='情報'?raw:intValue(raw);if(value===null)continue;
   const writable=view===input&&!input.matches(':disabled')&&!input.readOnly&&!input.closest('[inert]');
   rows.push({id,label,value,input,row,writable});
  }
  const nameRow=fields.find(f=>/^(?:name|名前|名称)$/i.test(f.label))?.raw.trim()||sheet.querySelector('[data-testid="sheet-compact-header"] .font-bold.leading-tight')?.textContent.trim()||'';
  return {id:idFor(sheetIds,sheet),name:nameRow,rows,fields};
 }
 function publicView(s){return {id:s.id,name:s.name,rows:s.rows.map(({id,label,value,writable})=>({id,label,value,writable}))};}
 async function apply(msg){
  const s=readSheet();if(!s.name||s.name!==msg.sheetName||s.id!==msg.sheetId)throw Error('対象コマのシートが変わりました。もう一度読み込んでください。');
  if(!Array.isArray(msg.changes)||!msg.changes.length||msg.changes.length>6)throw Error('反映項目が不正です。');
  const used=new Set(),edits=[];
  for(const change of msg.changes){
   if(used.has(change.id))throw Error('同じ項目が複数選択されています。');used.add(change.id);
   const row=s.rows.find(r=>r.id===change.id);
   if(!row||row.label!==change.label||row.value!==change.before)throw Error('コマの値または項目が変更されました。再読込して確認してください。');
   if(row.label==='情報'?typeof change.after!=='string'||change.after.length>20000:!Number.isSafeInteger(change.after))throw Error('整数のみ反映できます。');
   if(row.value===change.after)continue;
   if(!row.writable)throw Error('「'+row.label+'」は卓で読み取り専用です。対応付けを確認してください。');
   edits.push({row,after:change.after});
  }
  for(const {row,after} of edits){
   const setter=Object.getOwnPropertyDescriptor(row.input.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set;setter.call(row.input,String(after));
   row.input.dispatchEvent(new Event('input',{bubbles:true}));row.input.dispatchEvent(new Event('change',{bubbles:true}));
   if(row.input.name==='data-current-value')row.input.dispatchEvent(new FocusEvent('blur'));
  }
  await new Promise(resolve=>setTimeout(resolve,250));
  const after=readSheet();if(after.id!==s.id)throw Error('書き込み途中に対象が変わりました。卓側の値を確認してください。');
  for(const e of edits){const row=after.rows.find(r=>r.id===idFor(rowIds,e.row.row));if(!row||row.value!==e.after)throw Error('一部の値を確認できません。卓側を確認してください。');}
  return publicView(after);
 }
 UlfExtension.onMessage(msg=>{
  if(!msg||msg.channel!=='ulfhamr-lycoris-v1')return;
  if(msg.type==='list-sheets'||msg.type==='read-opponent')return Promise.resolve().then(()=>{
   const ids=msg.type==='read-opponent'?[msg.sheetId]:Array.from(document.querySelectorAll('game-character-sheet')).filter(visible).map(s=>idFor(sheetIds,s));
   return ids.map(id=>{const s=readSheet(id);return {id:s.id,name:s.name,fields:s.fields};});
  }).then(data=>({ok:true,data}),error=>({ok:false,error:error.message}));
  if(msg.type==='scan')return Promise.resolve().then(()=>publicView(readSheet())).then(data=>({ok:true,data}),error=>({ok:false,error:error.message}));
  if(msg.type==='apply')return apply(msg).then(data=>({ok:true,data}),error=>({ok:false,error:error.message}));
 });
})();
