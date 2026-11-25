'use strict';

const LY='https://udonarium-lycoris.ddns.net',KEYS=['ygg-round-v1','ulfhamr-theme-v2','ulfhamr-theme-v1'];
const allowed=url=>{try{return new URL(url).origin===LY;}catch{return false;}};
async function roomRequest(tabId,payload,stillConnected=()=>true) {
 const types=['scan','apply','list-sheets','read-opponent','create-token','history-notify'];
 if(!types.includes(payload?.type))throw Error('未対応の連携操作です。');
 if(payload.type==='history-notify'&&parseInt((await browser.runtime.getBrowserInfo()).version,10)<128)throw Error('システムメッセージの通知には Firefox 128 以降が必要です。');
 const tab=await browser.tabs.get(tabId);
 if(!allowed(tab.url)||!stillConnected())throw Error('接続先の卓が変わりました。リコリスで接続し直してください。');
 return browser.tabs.sendMessage(tabId,{...payload,channel:'ulfhamr-lycoris-v1'},{frameId:0});
}
browser.action.onClicked.addListener(async tab=>{
 try{if(!allowed(tab.url)){await browser.tabs.create({url:LY+'/'});return;}await browser.tabs.sendMessage(tab.id,{channel:'ulfhamr-panel',type:'toggle'},{frameId:0});}
 catch(e){console.error('ウールヴハム：リコリスを再読み込みしてください。',e);}
});
// Keep the original sidebar storage origin; iframe storage may be partitioned.
browser.runtime.onMessage.addListener((m,sender)=>{
 if(m?.channel!=='ulfhamr-host'||sender.id!==browser.runtime.id||!sender.url?.startsWith(browser.runtime.getURL('index.html')))return;
 if(m.type==='load')return Promise.resolve({values:Object.fromEntries(KEYS.map(k=>[k,localStorage.getItem(k)]))});
 if(m.type==='write'){
  if(!KEYS.includes(m.key)||typeof m.value!=='string'||m.value.length>35*1024*1024)return Promise.resolve({error:'保存内容が不正です。'});
  if(localStorage.getItem(m.key)!==m.before)return Promise.resolve({error:'別のウールヴハム画面でデータが更新されました。この画面をバックアップしてからリコリスを再読み込みしてください。'});
  try{localStorage.setItem(m.key,m.value);return Promise.resolve({ok:true});}catch(e){return Promise.resolve({error:'データを保存できませんでした：'+e.message});}
 }
 if(m.type==='context'||m.type==='lycoris')return (async()=>{
  const id=sender.tab?.id;
  if(!Number.isInteger(id))throw Error('リコリスの画面内でウールヴハムを開いてください。');
  const tab=await browser.tabs.get(id);
  if(!allowed(tab.url))throw Error('リコリスのタブではありません。');
  if(m.type==='context')return {id,url:tab.url};
  if(m.tabId!==id)throw Error('対象タブが変わりました。コマを選び直してください。');
  return roomRequest(id,m.payload);
 })();
});

// Only the explicit launcher URL is navigated after this extension is ready.
const launcherUrl=LY+'/?ulfhamr-launch=1';
const finishLaunch=tab=>{if(tab.url===launcherUrl)browser.tabs.update(tab.id,{url:LY+'/'}).catch(console.error);};
browser.tabs.onUpdated.addListener((id,change,tab)=>{if(change.url===launcherUrl)finishLaunch(tab);});
browser.tabs.query({url:LY+'/*'}).then(tabs=>tabs.forEach(finishLaunch)).catch(console.error);
