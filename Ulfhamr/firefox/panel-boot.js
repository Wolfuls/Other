(async()=>{'use strict';
 document.addEventListener('pointerdown',()=>{if(window.parent!==window)window.parent.postMessage({channel:'ulfhamr-panel-focus'},'https://udonarium-lycoris.ddns.net');},true);
 const host=payload=>browser.runtime.sendMessage({channel:'ulfhamr-host',...payload});
 try{
  const loaded=await host({type:'load'});if(!loaded?.values)throw Error('保存データを読み込めませんでした。');
  const values={...loaded.values};let queue=Promise.resolve(),failed='';
  window.UlfStorage={getItem:key=>values[key]??null,setItem(key,value){if(failed)throw Error(failed);value=String(value);const before=values[key]??null;values[key]=value;queue=queue.then(async()=>{if(failed)return;try{const r=await host({type:'write',key,value,before});if(!r?.ok)throw Error(r?.error||'保存できませんでした。');}catch(e){failed=e.message;window.dispatchEvent(new CustomEvent('ulfhamr-storage-error',{detail:failed}));}});}};
  window.UlfStorage.flush=()=>queue.then(()=>!failed);
  window.UlfHost={currentTab:()=>host({type:'context'}),send:(tabId,payload)=>host({type:'lycoris',tabId,payload}),
   readMappings:async()=>(await browser.storage.local.get('lycorisMappings')).lycorisMappings||{},
   writeMappings:maps=>browser.storage.local.set({lycorisMappings:maps})};
  for(const file of ['app.js','lycoris-sidebar.js','lycoris-opponent.js','lycoris-create.js'])await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=browser.runtime.getURL(file);s.onload=resolve;s.onerror=()=>reject(Error(file+'を読み込めませんでした。'));document.head.append(s);});
  const section=document.createElement('div');section.className='lyc-desktop-pair';
  section.innerHTML='<button type="button" id="lyc-pair">この卓をWindows版に接続</button> <span role="status"></span>';
  document.querySelector('.lyc-body').prepend(section);
  const button=section.querySelector('button'),status=section.querySelector('span');
  const send=type=>browser.runtime.sendMessage({channel:'ulfhamr-desktop',type});
  let here=false,busy=false;
  function show(state){
   here=state.here&&state.connected;
   button.textContent=here?'Windows版との接続を切る':'この卓をWindows版に接続';
   status.textContent=here?'接続中':state.other?'別の卓と接続中':state.error||'';
  }
  const updates=browser.runtime.connect({name:'ulfhamr-desktop-status'});
  updates.onMessage.addListener(state=>{if(!busy)show(state);});
  updates.onDisconnect.addListener(()=>{here=false;button.textContent='この卓をWindows版に接続';});
  button.addEventListener('click',async()=>{
   if(busy)return;busy=true;button.disabled=true;
   try {
    status.textContent='接続を確認中…';show(await send(here?'disconnect':'connect'));
   }catch(e){status.textContent=e.message||String(e);}
   finally{busy=false;button.disabled=false;}
  });
  show(await send('state'));
 }catch(e){const el=document.getElementById('app');el.textContent='ウールヴハムを開けませんでした。'+e.message;el.style.padding='20px';}
})();
