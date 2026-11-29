/* The same two table selections are used by the app, the extension and the native relay. */
(() => {
 'use strict';
 const sites={
  lycoris:{id:'lycoris',name:'リコリス',url:'https://udonarium-lycoris.ddns.net'},
  axe:{id:'axe',name:'アックス',url:'https://axe.xelltis.com'}
 };
 function fromUrl(url){
  try{const origin=new URL(url).origin;return Object.values(sites).find(site=>site.url===origin);}
  catch{return undefined;}
 }
 const browsers={firefox:'Firefox',edge:'Edge',chrome:'Chrome',opera:'Opera',brave:'Brave'};
 globalThis.UlfRooms={sites,browsers,fromUrl,key:'ulfhamr-table-site',get:id=>Object.hasOwn(sites,id)?sites[id]:sites.lycoris};
})();
