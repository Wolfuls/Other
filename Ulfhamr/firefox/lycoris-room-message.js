/* Runs in the Lycoris page and uses the current room's synchronized models. */
'use strict';
(()=>{
 let modelsPromise;
 async function roomModels(){
  // Lycoris publishes its room store and network as exports of the same preloaded core module.
  // Match the model APIs because its module filename and export names change between builds.
  for(const link of document.querySelectorAll('link[rel~="modulepreload"][href]')){
   const url=new URL(link.href);
   if(url.origin!==location.origin||!/(?:^|\/)chunk-[\w-]+\.js$/.test(url.pathname))continue;
   let models;
   try{models=Object.values(await import(url.href));}catch{continue;}
   const store=models.find(m=>typeof m?.prototype?.getObjects==='function'&&typeof m.prototype.get==='function');
   const network=models.find(m=>m&&typeof m==='object'&&'peerContext' in m&&typeof m.send==='function');
   if(store&&network)return {store,network};
  }
  throw Error('リコリスのチャット連携を使用できません。');
 }
 document.addEventListener('ulfhamr-room-post',async event=>{
  const request=event.target;
  const text=request.dataset?.message;
  if(!request.matches?.('ulfhamr-room-post')||!text?.startsWith('【ウールヴハム】')||text.length>12000)return;
  try{
   const {store,network}=await (modelsPromise??=roomModels().catch(error=>{modelsPromise=null;throw error;}));
   if(!request.isConnected)return;
   const tab=store.instance.get('ChatTabList')?.systemMessageTab,from=network.peerContext?.userId;
   if(!tab||typeof tab.addMessage!=='function')throw Error('部屋の「システム表示先」を確認してください。');
   if(!from)throw Error('リコリスの入室完了後に通知できます。');
   // Match the room entry that ChatMessageService.sendSystemMessage passes to ChatTab.addMessage.
   const message=tab.addMessage({from,to:null,name:'システムメッセージ',imageIdentifier:'',
    timestamp:Math.max(Date.now(),tab.latestTimeStamp+1),tag:'system',text,
    imagePos:-1,messColor:'#006633',sendFrom:null});
   if(!message)throw Error('システムメッセージの登録を確認できませんでした。');
   request.dataset.tabName=tab.name;
   request.dataset.sent='yes';
  }catch(error){request.dataset.error=error.message||'システムメッセージを送れませんでした。';}
  if(request.isConnected)request.dispatchEvent(new Event('ulfhamr-room-result'));
 });
})();
