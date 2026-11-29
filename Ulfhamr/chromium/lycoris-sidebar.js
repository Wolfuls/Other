'use strict';
(() => {
 const root=document.getElementById('lycoris-integration')||document.getElementById('desktop-lycoris'),keys=[['hp','HP',['hp']],['pp','PP',['pp']],['rage','暴走率',['暴走率','暴走']],['factor','因子D',['因子d','因子','因子ダイス','因子rd']],['initiative','行動値',['行動値']],['info','情報',['情報']]];
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const norm=s=>String(s??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
 let tabId=null,sheet=null,char=null,mapping={},busy=false;
 root.innerHTML=`<details class="lyc-panel"><summary><span data-table-name>卓</span>と連携 <span id="lyc-status">コマ未選択</span></summary>
  <div class="lyc-body"><p>卓で対象コマのキャラクターシートを一つだけ開いてください。</p>
   <button id="lyc-scan" type="button">開いているコマを確認</button>
   <div id="lyc-details" hidden>
    <div class="lyc-target"><b>ウールヴハム：</b><span id="lyc-char-name"></span><br><b>卓：</b><span id="lyc-sheet-name"></span></div>
    <details class="lyc-mapping"><summary>項目の対応付け・反映方向</summary>
     <div class="lyc-map"></div>
     <div class="lyc-actions"><button id="lyc-import" type="button">コマ → ウールヴハム</button><button id="lyc-export" type="button">ウールヴハム → コマ</button></div>
     <p class="lyc-help">行動値は補正込みの計算値をコマへ反映する項目です（コマからの取込対象外）。反映はボタンを押した時に行います。コマの値が確認後に変わった場合は中止します。</p>
    </details>
   </div>
   <label><input id="lyc-notify" type="checkbox" checked>チャットにシステム通知を送る</label>
   <p class="lyc-help">宣言登録・被ダメージ・AA精算・巻き戻しを卓で指定した通知先に送ります。</p><p id="lyc-message" role="status"></p>
  </div></details>`;
 const message=(text,error=false)=>{const el=root.querySelector('#lyc-message');el.textContent=text;el.className=error?'lyc-error':'';};
 const mapKey=()=>char&&sheet?.name?(window.UlfHost.roomId?.()==='axe'?'axe|':'')+char.id+'|'+sheet.name:'';
 const availableKeys=()=>keys.filter(([key])=>Object.hasOwn(char?.values||{},key));
 function draw(){
  root.querySelector('[data-table-name]').textContent=UlfRooms.get(window.UlfHost.roomId?.()).name;const out=root.querySelector('#lyc-details');
  out.hidden=!sheet||!char;
  root.querySelector('#lyc-status').textContent=out.hidden?'コマ未選択':'コマ確認済み';
  if(out.hidden)return;
  out.querySelector('#lyc-char-name').textContent=char.name;
  out.querySelector('#lyc-sheet-name').textContent=sheet.name;
  out.querySelector('.lyc-map').innerHTML=availableKeys().map(([key,label])=>`<label>${label}<select data-map="${key}"><option value="">反映しない</option>${sheet.rows.map(row=>`<option value="${esc(row.id)}" ${mapping[key]===row.id?'selected':''}>${esc(row.label)}（${esc(row.value)}）${row.writable===false?'・読取のみ':''}</option>`).join('')}</select><small>こちら：${esc(char.values[key])}</small></label>`).join('');
 }
 function choices(){const result=[];const used=new Set();for(const [key] of availableKeys()){const id=mapping[key];if(!id)continue;if(used.has(id))throw Error('同じコマの項目を複数選択しています。');used.add(id);const row=sheet.rows.find(r=>r.id===id);if(!row)throw Error('項目が変わりました。再確認してください。');result.push({key,row});}if(!result.length)throw Error('反映する項目を一つ以上選んでください。');return result;}
 async function currentTab(){const tab=await window.UlfHost.currentTab();if(!UlfRooms.fromUrl(tab?.url))throw Error('卓のタブを開いた状態で操作してください。');return tab;}
 async function send(id,payload){try{const result=await window.UlfHost.send(id,payload);if(!result?.ok)throw Error(result?.error||'接続できませんでした。');return result.data;}catch(e){if(/receiving end|Could not establish|Receiving end/i.test(e.message))throw Error('卓のページを再読み込みしてから、もう一度お試しください。');throw e;}}
 async function scan(){
  const current=window.UlfhamrLycoris.snapshot();if(!current)throw Error('先にウールヴハムでキャラクターを選択してください。');
  const tab=await currentTab(),fresh=await send(tab.id,{type:'scan'});if(!fresh.name)throw Error('対象コマの名前を確認できません。キャラクターシートの基本情報を確認してください。');if(!fresh.rows.length)throw Error('読み取れる項目が見つかりません。コマのシートでリソース欄を開いてください。');
  if(current.id!==char?.id||tab.id!==tabId||fresh.id!==sheet?.id||fresh.name!==sheet?.name)root.querySelector('.lyc-mapping').open=false;
  char=current;tabId=tab.id;sheet=fresh;mapping={};const saved=await window.UlfHost.readMapping(mapKey());
  for(const [key,,aliases] of availableKeys()){const wanted=saved[key]?[norm(saved[key])]:aliases;let matches=fresh.rows.filter(r=>wanted.includes(norm(r.label)));if(!matches.length)matches=fresh.rows.filter(r=>aliases.includes(norm(r.label)));if(matches.length===1)mapping[key]=matches[0].id;}
  draw();message('コマを確認しました。');
 }
 async function storeMapping(){const key=mapKey();if(!key)return;const labels={};for(const [field,id] of Object.entries(mapping)){const row=sheet.rows.find(r=>r.id===id);if(row&&sheet.rows.filter(r=>r.label===row.label).length===1)labels[field]=row.label;}await window.UlfHost.writeMapping(key,labels);}
 async function run(type){
  if(!sheet||!char)throw Error('先に開いているコマを確認してください。');const tab=await currentTab();if(tab.id!==tabId)throw Error('対象のタブが変わりました。コマをもう一度確認してください。');
  const selected=choices(),current=window.UlfhamrLycoris.snapshot();if(!current||current.id!==char.id)throw Error('ウールヴハムのキャラクターが変わりました。コマをもう一度確認してください。');
  if(type==='export'){
   const changes=selected.map(({key,row})=>({id:row.id,label:row.label,before:row.value,after:current.values[key]}));
   const refreshed=await send(tabId,{type:'apply',sheetId:sheet.id,sheetName:sheet.name,changes});sheet=refreshed;char=window.UlfhamrLycoris.snapshot();draw();message('卓側の入力欄に反映しました。コマの表示を確認してください。');
  }else{
   const live=await send(tabId,{type:'scan'});if(live.id!==sheet.id||live.name!==sheet.name)throw Error('対象コマが変わりました。もう一度確認してください。');
   const values={},expected={};for(const {key,row} of selected){if(key==='initiative')continue;const now=live.rows.find(x=>x.id===row.id&&x.label===row.label);if(!now||now.value!==row.value)throw Error('コマの値または項目が変わりました。再確認してください。');values[key]=now.value;expected[key]=char.values[key];}
   window.UlfhamrLycoris.importValues(char.id,expected,values);char=window.UlfhamrLycoris.snapshot();sheet=live;draw();message('コマの値をウールヴハムに取り込み、履歴に記録しました。');
  }
 }
 root.addEventListener('change',e=>{const key=e.target.dataset.map;if(!key)return;mapping[key]=e.target.value;storeMapping().catch(()=>message('項目の対応付けを保存できませんでした。',true));});
 root.addEventListener('click',async e=>{const id=e.target.id;if(!['lyc-scan','lyc-import','lyc-export'].includes(id)||busy)return;busy=true;try{message('確認中…');if(id==='lyc-scan')await scan();else await run(id==='lyc-import'?'import':'export');}catch(error){message(error.message||String(error),true);}finally{busy=false;}});
 let notificationQueue=Promise.resolve();
 function resetSheet(){tabId=null;sheet=null;char=null;mapping={};draw();message('');}
 window.addEventListener('ulfhamr-room-changed',resetSheet);
 window.addEventListener('ulfhamr-actor-changed',resetSheet);
 window.addEventListener('ulfhamr-history-notify',e=>{const event=e.detail;if(!root.querySelector('#lyc-notify').checked)return;const capture=currentTab().then(tab=>({tab}),error=>({error}));notificationQueue=notificationQueue.then(async()=>{
  try{const target=await capture;if(target.error)throw target.error;const result=await send(target.tab.id,{type:'history-notify',requestId:event.id,text:event.text});message(result.sent===false?'卓の設定で「ラウンド・手番の進行」は「送らない」になっています。':'「'+result.tabName+'」へ通知しました。');}
  catch(error){message('チャット通知：'+error.message+' ウールヴハムには保存済みです。',true);root.querySelector('details').open=true;}
 });});
 draw();
})();
