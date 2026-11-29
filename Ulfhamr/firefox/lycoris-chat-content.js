'use strict';
(()=>{
 const requests=new Map();
 function postToRoom(text){
  const room=UlfRooms.fromUrl(location.href);
  if(!room)return Promise.resolve({ok:false,error:'対応する卓を開いてください。'});
  return new Promise(resolve=>{
   const request=document.createElement('ulfhamr-room-post');
   function finish(result){clearTimeout(timeout);request.remove();resolve(result);}
   const timeout=setTimeout(()=>finish({ok:false,error:'チャットへの送信結果を確認できませんでした。'}),8000);
   request.addEventListener('ulfhamr-room-result',()=>{
    if(request.dataset.sent==='off')finish({ok:true,data:{sent:false}});
    else finish(request.dataset.sent==='yes'?{ok:true,data:{sent:true,tabName:request.dataset.tabName}}:{ok:false,error:request.dataset.error||'システムメッセージを送れませんでした。'});
   },{once:true});
   request.dataset.message=text;
   request.dataset.room=room.id;
   request.hidden=true;
   document.body.appendChild(request);
   request.dispatchEvent(new Event('ulfhamr-room-post',{bubbles:true}));
  });
 }
 UlfExtension.onMessage((msg,sender)=>{
  if(sender.id!==browser.runtime.id||msg?.channel!=='ulfhamr-lycoris-v1'||msg.type!=='history-notify')return;
  if(typeof msg.requestId!=='string'||!msg.requestId||typeof msg.text!=='string'||msg.text.length>12000||!msg.text.startsWith('【ウールヴハム】'))return Promise.resolve({ok:false,error:'通知内容が不正です。'});
  if(!requests.has(msg.requestId)){
   requests.set(msg.requestId,postToRoom(msg.text));
   if(requests.size>200)requests.delete(requests.keys().next().value);
  }
  return requests.get(msg.requestId);
 });
})();
