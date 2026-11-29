'use strict';

const KEYS=['ygg-round-v1','ulfhamr-theme-v2','ulfhamr-theme-v1','ulfhamr-launch-browser'];
// Firefox keeps its existing extension-page store. Chromium workers have no DOM storage.
async function readSaved(keys){
 if(globalThis.localStorage)return Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)]));
 const values=await browser.storage.local.get(keys);
 return Object.fromEntries(keys.map(key=>[key,values[key]??null]));
}
async function writeSaved(key,value){
 if(globalThis.localStorage)localStorage.setItem(key,value);
 else await browser.storage.local.set({[key]:value});
}
const preferredRoom=async()=>UlfRooms.get((await readSaved([UlfRooms.key]))[UlfRooms.key]);
let writes=Promise.resolve();
function saveValue({key,value,before}){
 if(!KEYS.includes(key)||typeof value!=='string'||value.length>35*1024*1024)return Promise.resolve({error:'保存内容が不正です。'});
 const operation=writes.then(async()=>{
  if((await readSaved([key]))[key]!==before)return {error:'別のウールヴハム画面でデータが更新されました。この画面をバックアップしてから卓を再読み込みしてください。'};
  await writeSaved(key,value);return {ok:true};
 }).catch(e=>({error:'データを保存できませんでした：'+e.message}));
 writes=operation;return operation;
}
const allowed=url=>!!UlfRooms.fromUrl(url);
const openOnLoad=new Map();
const session=browser.storage?.session;
const panelKey=id=>'ulfhamr-open-tab-'+id;
async function rememberPanel(id,room){
 if(session)await session.set({[panelKey(id)]:room});else openOnLoad.set(id,room);
}
async function forgetPanel(id){
 if(session)await session.remove(panelKey(id));else openOnLoad.delete(id);
}
async function panelReady(id,site){
 const room=session?(await session.get(panelKey(id)))[panelKey(id)]:openOnLoad.get(id);
 if(!site||room!==site.id)return {open:false};
 await forgetPanel(id);return {open:true};
}
async function chooseRoom(id,senderTab){
 const site=UlfRooms.sites[id];
 if(!site||!Object.hasOwn(UlfRooms.sites,id))throw Error('連携先を選んでください。');
 const current=await browser.tabs.get(senderTab);
 if(!allowed(current.url))throw Error('卓を開いてから切り替えてください。');
 if(UlfRooms.fromUrl(current.url).id!==id){
  const tabs=await browser.tabs.query({url:site.url+'/*',windowId:current.windowId});
  // Multiple open rooms have distinct participants. Open the entry page instead of guessing.
  if(tabs.length===1){
   const target=await browser.tabs.update(tabs[0].id,{active:true});
   if(UlfRooms.fromUrl(target.url)?.id===id)await browser.tabs.sendMessage(target.id,{channel:'ulfhamr-panel',type:'open'},{frameId:0}).catch(()=>rememberPanel(target.id,id));
  }else{
   const target=await browser.tabs.create({url:site.url+'/',windowId:current.windowId});
   await rememberPanel(target.id,id);
  }
  if(desktopLink?.tabId===senderTab)dropLink(desktopLink,'連携する卓を切り替えました。');
 }
 await writeSaved(UlfRooms.key,id);
 return {id};
}
async function roomRequest(tabId,payload,stillConnected=()=>true) {
 const types=['scan','apply','list-sheets','read-opponent','create-token','history-notify'];
 if(!types.includes(payload?.type))throw Error('未対応の連携操作です。');
 if(payload.type==='history-notify'&&browser.runtime.getBrowserInfo&&parseInt((await browser.runtime.getBrowserInfo()).version,10)<128)throw Error('システムメッセージの通知には Firefox 128 以降が必要です。');
 const tab=await browser.tabs.get(tabId);
 if(!allowed(tab.url)||!stillConnected())throw Error('接続先の卓が変わりました。卓で接続し直してください。');
 return browser.tabs.sendMessage(tabId,{...payload,channel:'ulfhamr-lycoris-v1'},{frameId:0});
}
browser.action.onClicked.addListener(async tab=>{
 try{if(!allowed(tab.url)){await browser.tabs.create({url:(await preferredRoom()).url+'/'});return;}await browser.tabs.sendMessage(tab.id,{channel:'ulfhamr-panel',type:'toggle'},{frameId:0});}
 catch(e){console.error('ウールヴハム：卓を再読み込みしてください。',e);}
});
// Keep the original sidebar storage origin; iframe storage may be partitioned.
UlfExtension.onMessage((m,sender)=>{
 if(m?.channel==='ulfhamr-panel-ready'&&sender.id===browser.runtime.id&&sender.frameId===0&&sender.tab){
  return panelReady(sender.tab.id,UlfRooms.fromUrl(sender.url));
 }
 if(m?.channel!=='ulfhamr-host'||sender.id!==browser.runtime.id||sender.url?.split(/[?#]/)[0]!==browser.runtime.getURL('index.html'))return;
 if(m.type==='load')return readSaved(KEYS).then(values=>({values}));
 if(m.type==='write')return saveValue(m);
 if(m.type==='launcher'){
  if(!Number.isInteger(sender.tab?.id)||!['get','set'].includes(m.operation)||(m.operation==='set'&&!Object.hasOwn(UlfRooms.browsers,m.browserId)))return Promise.reject(Error('ブラウザを選んでください。'));
  return browser.runtime.sendNativeMessage('jp.wolfuls.ulfhamr.launcher',{operation:m.operation,browserId:m.browserId});
 }
 if(m.type==='context'||m.type==='choose-room'||m.type==='lycoris')return (async()=>{
  const id=sender.tab?.id;
  if(!Number.isInteger(id))throw Error('卓の画面内でウールヴハムを開いてください。');
  const tab=await browser.tabs.get(id);
  const site=UlfRooms.fromUrl(tab.url);
  if(!site)throw Error('対応する卓（リコリス・アックス）を開いてください。');
  if(m.type==='context')return {id,url:tab.url,room:site.id};
  if(m.type==='choose-room')return chooseRoom(m.room,id);
  if(m.tabId!==id)throw Error('対象タブが変わりました。コマを選び直してください。');
  return roomRequest(id,m.payload);
 })();
});

// Only the explicit launcher URL is navigated after this extension is ready.
const launcherUrl=UlfRooms.sites.lycoris.url+'/?ulfhamr-launch=1';
const finishLaunch=async tab=>{if(tab.url===launcherUrl){const site=await preferredRoom();const current=await browser.tabs.get(tab.id);if(current.url===launcherUrl)await browser.tabs.update(tab.id,{url:site.url+'/'});}};
browser.tabs.onUpdated.addListener((id,change,tab)=>{if(change.url===launcherUrl)finishLaunch(tab).catch(console.debug);});
browser.tabs.query({url:launcherUrl}).then(tabs=>Promise.all(tabs.map(finishLaunch))).catch(console.debug);
browser.tabs.onRemoved.addListener(id=>forgetPanel(id).catch(console.debug));
