/* Post through the current table's synchronized chat, using its own notification route. */
'use strict';
(()=>{
 let modelsPromise;
 async function lycorisModels(){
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
 async function axeModels(){
  // These published modules are transitive dependencies, so they are not all modulepreload links.
  const urls=new Set([...document.querySelectorAll('link[rel~="modulepreload"][href]')].map(link=>link.href));
  for(const resource of performance.getEntriesByType('resource'))urls.add(resource.name);
  let store,cursor;
  for(const href of urls){
   const url=new URL(href);
   if(url.origin!==location.origin||!/(?:^|\/)chunk-[\w-]+\.js$/.test(url.pathname))continue;
   const models=Object.values(await import(url.href));
   store??=models.find(m=>typeof m?.prototype?.getObjects==='function'&&typeof m.prototype.get==='function');
   cursor??=models.find(m=>typeof m==='function'&&'myCursor' in m&&'myUserId' in m&&'isMyselfGuest' in m);
   if(store&&cursor)return {store,cursor};
  }
  throw Error('アックスのチャット連携を使用できません。卓の読み込み後に確認してください。');
 }
 function postAxe({store,cursor},text){
  if(!cursor.myCursor||!cursor.myUserId||cursor.isMyselfGuest)throw Error('卓に参加している席から通知してください。');
  // As for Axe's own turn advancement and rollback notices, the default is the leftmost tab.
  const list=store.instance.get('ChatTabList'),route=store.instance.get('Config')?.systemNotices?.round;
  if(route==='off')return null;
  const tab=list?.chatTabs.find(tab=>tab.identifier===route)||list?.chatTabs[0];
  if(!tab)throw Error('部屋のシステム通知の表示先を確認してください。');
  if(!cursor.isMyselfGameMaster&&!tab.isSystemTab&&(tab.plCanView===false||tab.plCanSpeak===false))throw Error('この席からは通知先のタブに発言できません。');
  const message=tab.addMessage({from:cursor.myUserId,name:'@i18n:common.chat.systemName:{}',imageIdentifier:'',
   timestamp:Math.max(Date.now(),(tab.latestTimeStamp||0)+1),tag:'system-message',text,imagePos:-1,messColor:'#006633'});
  if(!message)throw Error('システムメッセージの登録を確認できませんでした。');
  return tab.name;
 }
 function postLycoris({store,network},text){
  const tab=store.instance.get('ChatTabList')?.systemMessageTab,from=network.peerContext?.userId;
  if(!tab||typeof tab.addMessage!=='function')throw Error('部屋の「システム表示先」を確認してください。');
  if(!from)throw Error('リコリスの入室完了後に通知できます。');
  const message=tab.addMessage({from,to:null,name:'システムメッセージ',imageIdentifier:'',
   timestamp:Math.max(Date.now(),tab.latestTimeStamp+1),tag:'system',text,
   imagePos:-1,messColor:'#006633',sendFrom:null});
  if(!message)throw Error('システムメッセージの登録を確認できませんでした。');
  return tab.name;
 }
 document.addEventListener('ulfhamr-room-post',async event=>{
  const request=event.target;
  const text=request.dataset?.message;
  const room=request.dataset?.room;
  if(!request.matches?.('ulfhamr-room-post')||!['lycoris','axe'].includes(room)||!text?.startsWith('【ウールヴハム】')||text.length>12000)return;
  try{
   const axe=room==='axe';
   const models=await (modelsPromise??=(axe?axeModels():lycorisModels()).catch(error=>{modelsPromise=null;throw error;}));
   if(!request.isConnected)return;
   const name=axe?postAxe(models,text):postLycoris(models,text);
   request.dataset.sent=name===null?'off':'yes';
   if(name!==null)request.dataset.tabName=name;
  }catch(error){request.dataset.error=error.message||'システムメッセージを送れませんでした。';}
  if(request.isConnected)request.dispatchEvent(new Event('ulfhamr-room-result'));
 });
})();
