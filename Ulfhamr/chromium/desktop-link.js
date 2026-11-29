'use strict';
// A connection belongs to one tab and one document lifetime, even when focus changes.
let desktopLink=null;
let desktopFailure=null;
const linkPanels=new Map();
function linkState(tabId){
 return {here:desktopLink?.tabId===tabId,connected:!!desktopLink?.ready,other:!!desktopLink&&desktopLink.tabId!==tabId,error:desktopFailure?.tabId===tabId?desktopFailure.reason:''};
}
function announceLink(){
 for(const [port,id] of linkPanels){
  try{port.postMessage(linkState(id));}catch{linkPanels.delete(port);}
 }
}
browser.runtime.onConnect.addListener(port=>{
 const sender=port.sender;
 if(port.name!=='ulfhamr-desktop-status'||sender?.id!==browser.runtime.id||sender.url?.split(/[?#]/)[0]!==browser.runtime.getURL('index.html')||!Number.isInteger(sender.tab?.id))return;
 linkPanels.set(port,sender.tab.id);
 port.onDisconnect.addListener(()=>linkPanels.delete(port));
 port.postMessage(linkState(sender.tab.id));
});
function dropLink(link,reason){
 if(desktopLink!==link)return;
 desktopLink=null;
 if(!link.ready)desktopFailure={tabId:link.tabId,reason};
 clearTimeout(link.timer);
 link.reject(new Error(reason));
 link.port.disconnect();
 announceLink();
}
async function connectDesktop(tabId){
 const tab=await browser.tabs.get(tabId);
 const room=UlfRooms.fromUrl(tab.url);
 if(!room)throw Error('対応する卓で接続してください。');
 if(desktopLink){
  if(desktopLink.tabId===tabId)return desktopLink.opened;
  throw Error('別の卓と接続中です。Windows版で接続を切り替えてください。');
 }
 const port=browser.runtime.connectNative('jp.wolfuls.ulfhamr');
 desktopFailure=null;
 const link={port,tabId,session:crypto.randomUUID(),ready:false};
 link.opened=new Promise((resolve,reject)=>{link.resolve=resolve;link.reject=reject;});
 desktopLink=link;
 link.timer=setTimeout(()=>dropLink(link,'Windows版から応答がありません。アプリを起動して連携を有効にしてください。'),8000);
 port.onDisconnect.addListener(()=>{const error=port.error?.message||browser.runtime.lastError?.message;dropLink(link,error?'Windows版の「ブラウザ連携を有効にする」を確認してください。'+error:'Windows版との接続が終了しました。');});
 port.onMessage.addListener(async m=>{
  if(desktopLink!==link)return;
  if(m?.kind==='error'){dropLink(link,String(m.error));return;}
  if(m?.session!==link.session)return;
  if(m.kind==='detach'){dropLink(link,'Windows版で接続を終了しました。');return;}
  if(m.kind==='ready'){
   clearTimeout(link.timer);link.ready=true;link.resolve(linkState(tabId));announceLink();return;
  }
  if(!link.ready||m.kind!=='request'||typeof m.id!=='string')return;
  let reply;
  try{reply={result:await roomRequest(tabId,m.payload,()=>desktopLink===link)};}
  catch(e){reply={error:e.message||String(e)};}
  if(desktopLink===link)port.postMessage({kind:'reply',session:link.session,id:m.id,...reply});
 });
 port.postMessage({kind:'attach',session:link.session,room:room.id});
 return link.opened;
}
UlfExtension.onMessage((m,sender)=>{
 if(m?.channel!=='ulfhamr-desktop'||sender.id!==browser.runtime.id||sender.url?.split(/[?#]/)[0]!==browser.runtime.getURL('index.html'))return;
 const id=sender.tab?.id;
 if(!Number.isInteger(id))return Promise.reject(Error('卓内のウールヴハムから操作してください。'));
 if(m.type==='state')return Promise.resolve(linkState(id));
 if(m.type==='connect')return connectDesktop(id);
 if(m.type==='disconnect'&&desktopLink?.tabId===id)dropLink(desktopLink,'接続を終了しました。');
 return Promise.resolve(linkState(id));
});
browser.tabs.onRemoved.addListener(id=>{if(desktopLink?.tabId===id)dropLink(desktopLink,'接続先のタブを閉じました。');});
browser.tabs.onUpdated.addListener((id,change)=>{
 if(desktopLink?.tabId===id&&(change.status==='loading'||change.url))dropLink(desktopLink,'卓のページが変わりました。');
});
