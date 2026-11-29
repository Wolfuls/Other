// Keep unanswered messages available to the other listeners in the same frame.
(() => {
 'use strict';
 const api=globalThis.browser||globalThis.chrome;
 if(!globalThis.browser)globalThis.browser=api;
 const firefox=typeof api.runtime.getBrowserInfo==='function';
 globalThis.UlfExtension={
  onMessage(listener){
   if(firefox){api.runtime.onMessage.addListener(listener);return;}
   api.runtime.onMessage.addListener((message,sender,reply)=>{
    let result;
    try{result=listener(message,sender);}catch(error){reply({ulfError:error.message});return false;}
    if(result===undefined)return false;
    Promise.resolve(result).then(reply,error=>reply({ulfError:error.message||String(error)}));
    return true;
   });
  },
  async send(message){
   const reply=await api.runtime.sendMessage(message);
   if(reply?.ulfError)throw Error(reply.ulfError);
   return reply;
  }
 };
})();
