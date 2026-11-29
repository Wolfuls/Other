(async()=>{'use strict';
 const host=payload=>UlfExtension.send({channel:'ulfhamr-host',...payload});
 try{
  const [loaded,context]=await Promise.all([host({type:'load'}),host({type:'context'})]);if(!loaded?.values)throw Error('保存データを読み込めませんでした。');
  const site=UlfRooms.fromUrl(context.url);
  document.addEventListener('pointerdown',()=>{if(window.parent!==window)window.parent.postMessage({channel:'ulfhamr-panel-focus'},site.url);},true);
  const values={...loaded.values};let queue=Promise.resolve(),failed='';
  window.UlfStorage={getItem:key=>values[key]??null,setItem(key,value){if(failed)throw Error(failed);value=String(value);const before=values[key]??null;values[key]=value;queue=queue.then(async()=>{if(failed)return;try{const r=await host({type:'write',key,value,before});if(!r?.ok)throw Error(r?.error||'保存できませんでした。');}catch(e){failed=e.message;window.dispatchEvent(new CustomEvent('ulfhamr-storage-error',{detail:failed}));}});}};
  window.UlfStorage.flush=()=>queue.then(()=>!failed);
  async function refreshSavedCharacter(){
   const key='ygg-round-v1',pending=queue;
   await pending;
   if(failed||pending!==queue)return;
   const latest=(await host({type:'load'})).values[key];
   if(pending!==queue||latest===values[key])return;
   values[key]=latest;
   window.dispatchEvent(new CustomEvent('ulfhamr-shared-data',{detail:{key,newValue:latest}}));
  }
  window.UlfHost={roomId:()=>site.id,chooseRoom:id=>host({type:'choose-room',room:id}),launcher:(operation,browserId)=>host({type:'launcher',operation,browserId}),currentTab:()=>host({type:'context'}),send:(tabId,payload)=>host({type:'lycoris',tabId,payload}),
   async readMapping(key){
    const entry='ulfhamr-mapping:'+key,stored=await browser.storage.local.get([entry,'lycorisMappings']);
    return stored[entry]??stored.lycorisMappings?.[key]??{};
   },
   writeMapping:(key,labels)=>browser.storage.local.set({['ulfhamr-mapping:'+key]:labels})};
  document.getElementById('app').inert=true;
  for(const file of ['app.js','lycoris-sidebar.js','lycoris-opponent.js','lycoris-create.js'])await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=browser.runtime.getURL(file);s.onload=resolve;s.onerror=()=>reject(Error(file+'を読み込めませんでした。'));document.head.append(s);});
  document.getElementById('app').inert=false;
  window.addEventListener('focus',refreshSavedCharacter);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSavedCharacter();});
  const section=document.createElement('div');section.className='lyc-desktop-pair';
  section.innerHTML='<button type="button" id="lyc-pair">この卓をWindows版に接続</button> <span role="status"></span>';
  document.querySelector('.lyc-body').prepend(section);
  const button=section.querySelector('button'),status=section.querySelector('span');
  const send=type=>UlfExtension.send({channel:'ulfhamr-desktop',type});
  let here=false,busy=false;
  function show(state){
   here=state.here&&state.connected;
   button.textContent=here?'Windows版との接続を切る':'この卓をWindows版に接続';
   status.textContent=here?'接続中':state.other?'別の卓と接続中':state.error||'';
  }
  let updates;
  function watch(){
   if(updates)return;
   updates=browser.runtime.connect({name:'ulfhamr-desktop-status'});
   updates.onMessage.addListener(state=>{if(!busy)show(state);});
   updates.onDisconnect.addListener(()=>{updates=null;here=false;button.textContent='この卓をWindows版に接続';});
  }
  watch();window.addEventListener('focus',watch);
  button.addEventListener('click',async()=>{
   if(busy)return;watch();busy=true;button.disabled=true;
   try {
    status.textContent='接続を確認中…';show(await send(here?'disconnect':'connect'));
   }catch(e){status.textContent=e.message||String(e);}
   finally{busy=false;button.disabled=false;}
  });
  show(await send('state'));
 }catch(e){const el=document.getElementById('app');el.inert=false;el.textContent='ウールヴハムを開けませんでした。'+e.message;el.style.padding='20px';}
})();
