(function(root){
'use strict';
const normalize=s=>String(s??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase().replace(/[−–—]/g,'-');
function parse(raw,key){
 const s=normalize(raw).replace(/%$/,'');
 if(/^-?\d+$/.test(s))return Number.isSafeInteger(Number(s))?Number(s):null;
 const front=s.match(/^(\d+)d6?([+-]\d+)?$/),back=s.match(/^(-?\d+)\+(\d+)d6?$/);
 if(!['fixed','dice'].includes(key)||!front&&!back)return null;
 return front?(key==='dice'?Number(front[1]):Number(front[2]||0)):(key==='dice'?Number(back[2]):Number(back[1]));
}
function checkAliases(key){const label=({hit:'命中',dodge:'回避',ss:'ss'})[key];return {fixed:[label,label+'力',label+'固定値'],dice:[label+'ダイス',label+'判定ダイス']};}
function discoverChecks(fields){
 const checks={};
 for(const key of ['hit','dodge','ss']){
  const aliases=checkAliases(key),fixed=fields.filter(f=>aliases.fixed.includes(normalize(f.label))&&parse(f.raw,'fixed')!==null),dice=fields.filter(f=>aliases.dice.includes(normalize(f.label))&&parse(f.raw,'dice')!==null);
  if(fixed.length!==1)continue;
  const count=dice.length===1?parse(dice[0].raw,'dice'):dice.length===0&&/d/i.test(normalize(fixed[0].raw))?parse(fixed[0].raw,'dice'):null;
  checks[key]={fixed:parse(fixed[0].raw,'fixed'),dice:count};
 }
 return checks;
}
const precisionLabels=['能力精度','精度','能力精度固定値','精度固定値','能力精度(固定値)','精度(固定値)'];
const precisionDiceLabels=['能力精度ダイス','精度ダイス','能力精度判定ダイス','精度判定ダイス','能力精度ダイス数','精度ダイス数','能力精度d6','精度d6'];
function precisionNumber(raw,key,min,max){
 const number=parse(raw,key);
 return Number.isSafeInteger(number)&&number>=min&&number<=max?number:null;
}
function precisionFields(fields){
 const choices=fields.filter(f=>!precisionDiceLabels.includes(normalize(f.label))&&precisionNumber(f.raw,'fixed',-10000,10000)!==null);
 const matches=choices.filter(f=>precisionLabels.includes(normalize(f.label)));
 return {choices,suggested:matches.length===1?matches[0].id:''};
}
function readPrecision(fields,id){
 const field=fields.find(f=>f.id===id);
 const fixed=precisionNumber(field?.raw,'fixed',-10000,10000);
 if(fixed===null)throw Error('この項目から能力精度を読み取れませんでした。');
 const combined=/d/i.test(normalize(field.raw))?precisionNumber(field.raw,'dice',0,20):null;
 const separate=fields.filter(f=>precisionDiceLabels.includes(normalize(f.label)))
  .map(f=>precisionNumber(f.raw,'dice',0,20)).filter(value=>value!==null);
 return {fixed,dice:combined??(separate.length===1?separate[0]:null)};
}
if(typeof module!=='undefined')module.exports={parse,normalize,discoverChecks,precisionFields,readPrecision};
if(typeof document==='undefined')return;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={hp:'相手HP',fixed:'判定の固定値',dice:'判定ダイス数',defense:'防御力',resist:'抵抗力',rage:'暴走率'};
async function activeTab(){
 const tab=await root.UlfHost.currentTab();
 if(!tab?.url?.startsWith('https://udonarium-lycoris.ddns.net/'))throw Error('リコリスのタブを選択してください。');
 return tab;
}
async function send(tabId,payload){
 const result=await root.UlfHost.send(tabId,payload);
 if(!result?.ok)throw Error(result?.error||'コマを読み込めませんでした。');
 return result.data;
}
function readError(error){
 const message=error?.message||'コマを読み込めませんでした。';
 return /receiving end|Could not establish/i.test(message)?'リコリスを再読み込みしてから、一覧を更新してください。':message;
}
function bindPicker(doc){
let candidates=[],selected=null,context=null,tabId=null,busy=false;
const panel=()=>doc.getElementById('lyc-opponent-picker');
function aliases(key){const checks=checkAliases(context.compareEnemyKey||(context.compareMental?'ss':'dodge'));return ({hp:['hp','体力'],...checks,defense:['防御','防御力'],resist:['抵抗','抵抗力'],rage:['暴走率','暴走']})[key];}
function automatic(key){const hits=selected.fields.filter(f=>aliases(key).includes(normalize(f.label))&&parse(f.raw,key)!==null);if(hits.length===1)return hits[0];
 if(key==='dice'){const combined=selected.fields.filter(f=>aliases('fixed').includes(normalize(f.label))&&/d/i.test(f.raw)&&parse(f.raw,'dice')!==null);if(combined.length===1)return combined[0];}return null;}
function draw(){
 const p=panel();if(!p)return;
 p.innerHTML='<div class="row wrap"><label>開いている相手コマ<select id="lyc-opponent-select">'+candidates.map(s=>'<option value="'+esc(s.id)+'" '+(selected?.id===s.id?'selected':'')+'>'+esc(s.name||'名称なし')+'</option>').join('')+'</select></label><button type="button" data-lyc-opponent="scan">一覧を更新</button></div>';
 if(!selected)return;
 const activation=selected.fields.find(f=>['活性','活性タイプ'].includes(normalize(f.label)))?.raw||'－';
 p.innerHTML+='<p class="usage-note">'+('自分の'+({hit:'命中',dodge:'回避',ss:'SS'})[context.compareOwnKey||(context.compareMental?'ss':'hit')]+' 対 相手の'+({hit:'命中',dodge:'回避',ss:'SS'})[context.compareEnemyKey||(context.compareMental?'ss':'dodge')])+'。コマの値を読み込みました。未取得の項目は入力してください。判定値はBP・活性込みの値を指定します。相手コマ自体は変更しません。</p><div class="lyc-opponent-fields">'+Object.entries(labels).map(([key,label])=>{
  const found=automatic(key);return '<label>'+label+'<select data-lyc-source="'+key+'"><option value="">手入力</option>'+selected.fields.filter(f=>parse(f.raw,key)!==null).map(f=>'<option value="'+esc(f.id)+'" '+(f.id===found?.id?'selected':'')+'>'+esc(f.label)+'：'+esc(f.raw)+'</option>').join('')+'</select><input type="number" step="1" data-lyc-value="'+key+'" aria-label="読込後の'+label+'" value="'+(found?parse(found.raw,key):'')+'" placeholder="未取得・手入力"></label>';
 }).join('')+'<label>活性タイプ<select id="lyc-opponent-activation">'+['－','覚醒型','増強型','反応型','感覚型','回復型'].map(v=>'<option '+(v===activation?'selected':'')+'>'+v+'</option>').join('')+'</select></label></div><button type="button" data-lyc-opponent="apply">この相手を期待値計算に反映</button><p role="status" id="lyc-opponent-message"></p>';
}
async function scan(){
 context=root.UlfhamrLycoris.snapshot();if(!context)throw Error('先にキャラクターを選択してください。');tabId=(await activeTab()).id;
 candidates=await send(tabId,{type:'list-sheets'});if(!candidates.length)throw Error('リコリスで比較したいコマのキャラクターシートを開いてください。');
 selected=candidates.find(s=>s.name!==context.name)||candidates[0];draw();
}
async function apply(){
 if(!selected)throw Error('相手コマを選んでください。');if((await activeTab()).id!==tabId)throw Error('対象タブが変わりました。一覧を更新してください。');
 const [fresh]=await send(tabId,{type:'read-opponent',sheetId:selected.id});if(!fresh||fresh.name!==selected.name||JSON.stringify(fresh.fields)!==JSON.stringify(selected.fields))throw Error('相手コマの値が変わりました。一覧を更新してください。');
 const values={name:selected.name,activation:panel().querySelector('#lyc-opponent-activation').value,checkKey:context.compareEnemyKey||(context.compareMental?'ss':'dodge'),checks:discoverChecks(selected.fields)};
 for(const key of Object.keys(labels)){const raw=panel().querySelector('[data-lyc-value="'+key+'"]').value;if(!raw.trim())throw Error(labels[key]+'を入力してください。');values[key]=Number(raw);}
 root.UlfhamrLycoris.importOpponent(context.id,context.compareMental,values);
}
doc.addEventListener('change',e=>{
 if(e.target.id==='lyc-opponent-select'){selected=candidates.find(s=>s.id===e.target.value);draw();}
 const key=e.target.dataset.lycSource;if(key){const f=selected?.fields.find(f=>f.id===e.target.value);if(f)panel().querySelector('[data-lyc-value="'+key+'"]').value=parse(f.raw,key);}
});
doc.addEventListener('click',async e=>{
 const operation=e.target.dataset.lycOpponent;if(!operation||busy)return;busy=true;
 try{if(operation==='scan')await scan();else if(operation==='apply')await apply();}
 catch(error){const p=panel();if(p){let el=p.querySelector('#lyc-opponent-message');if(!el){el=doc.createElement('p');el.id='lyc-opponent-message';el.setAttribute('role','status');p.append(el);}el.className='lyc-error';el.textContent=readError(error);}}
 finally{busy=false;}
});
}
function bindReleasePicker(doc){
 const sessions=new WeakMap();
 const pending=new WeakSet();
 const sheetControl='[data-lyc-release-sheet]',fieldControl='[data-lyc-release-field]';
 const applyButton='[data-lyc-release="apply"]';
 const option=(id,label,selected)=>'<option value="'+esc(id)+'" '+(id===selected?'selected':'')+'>'+esc(label)+'</option>';
 function setStatus(p,text,error=false){
  const status=p.querySelector('[data-lyc-release-status]');
  status.textContent=text;status.classList.toggle('lyc-error',error);status.hidden=!text;
 }
 function checkForm(p,actorId){
  if(!p.isConnected||!p.closest('dialog')?.open||root.UlfhamrLycoris.snapshot()?.id!==actorId)throw Error('操作する画面が変わりました。対象を選び直してください。');
 }
 function drawFields(p){
  const selected=sessions.get(p).sheets.find(sheet=>sheet.id===p.querySelector(sheetControl).value);
  const {choices,suggested}=selected?precisionFields(selected.fields):{choices:[],suggested:''};
  const select=p.querySelector(fieldControl);
  select.innerHTML=option('',selected?'項目を選んでください':'先にコマを選んでください')+choices.map(f=>option(f.id,f.label+'：'+f.raw,suggested)).join('');
  select.disabled=!choices.length;
  p.querySelector(applyButton).disabled=!select.value;
  setStatus(p,!selected||suggested?'':choices.length?'能力精度に当たる項目を選んでください。':'能力精度を読める項目がありません。コマを確認してください。');
 }
 async function scan(p){
  const actorId=root.UlfhamrLycoris.snapshot()?.id;
  const tab=await activeTab();
  const sheets=await send(tab.id,{type:'list-sheets'});
  checkForm(p,actorId);
  if((await activeTab()).id!==tab.id)throw Error('対象タブが変わりました。一覧を更新してください。');
  checkForm(p,actorId);
  if(!sheets.length)throw Error('リコリスで付与側のコマの「詳細を表示」を開いてください。');
  sessions.set(p,{sheets,tabId:tab.id,actorId});
  const choices=p.querySelector('[data-lyc-release-choices]');
  choices.innerHTML='<div class="form-grid two"><label>付与側のコマ<select data-lyc-release-sheet>'+
   option('','コマを選んでください')+sheets.map(s=>option(s.id,s.name||'名称なし',sheets.length===1?s.id:'')).join('')+
   '</select></label><label>能力精度の項目<select data-lyc-release-field></select></label></div>'+
   '<button type="button" class="small" data-lyc-release="apply">能力精度を反映</button>';
  choices.hidden=false;
  drawFields(p);
  const button=p.querySelector('[data-lyc-release="scan"]');
  button.textContent='付与側コマの一覧を更新';
  p.querySelector(sheets.length===1&&p.querySelector(fieldControl).value?applyButton:sheetControl).focus();
 }
 async function apply(p){
  const {sheets,tabId,actorId}=sessions.get(p);
  const sheetId=p.querySelector(sheetControl).value,fieldId=p.querySelector(fieldControl).value;
  const sheet=sheets.find(s=>s.id===sheetId),field=sheet?.fields.find(f=>f.id===fieldId);
  if(!field)throw Error('付与側のコマと能力精度の項目を選んでください。');
  const form=p.closest('form'),fixed=form.elements[p.dataset.fixed],dice=form.elements[p.dataset.dice];
  const beforeFixed=fixed.value,beforeDice=dice.value;
  checkForm(p,actorId);
  if((await activeTab()).id!==tabId)throw Error('対象タブが変わりました。一覧を更新してください。');
  const [fresh]=await send(tabId,{type:'read-opponent',sheetId});
  if((await activeTab()).id!==tabId)throw Error('対象タブが変わりました。一覧を更新してください。');
  checkForm(p,actorId);
  if(p.querySelector(sheetControl).value!==sheetId||p.querySelector(fieldControl).value!==fieldId)throw Error('選択が変わりました。選んだ項目を反映してください。');
  if(fixed.value!==beforeFixed||dice.value!==beforeDice)throw Error('判定値の入力が変わりました。反映する場合はもう一度押してください。');
  if(!fresh||fresh.name!==sheet.name||!fresh.fields.some(f=>f.id===fieldId&&f.label===field.label))throw Error('コマの項目が変わりました。一覧を更新してください。');
  const values=readPrecision(fresh.fields,fieldId);
  fixed.value=values.fixed;
  if(values.dice!==null)dice.value=values.dice;
  fixed.dispatchEvent(new doc.defaultView.Event('change',{bubbles:true}));
  setStatus(p,'「'+fresh.name+'」の能力精度 '+values.fixed+(values.dice===null?'':' + '+values.dice+'D6')+'を反映しました。');
 }
 doc.addEventListener('change',e=>{
  const p=e.target.closest('[data-lyc-release-picker]');
  if(!p||!sessions.has(p))return;
  if(e.target.matches(sheetControl))drawFields(p);
  if(e.target.matches(fieldControl))p.querySelector(applyButton).disabled=!e.target.value;
 });
 doc.addEventListener('click',async e=>{
  const button=e.target.closest('[data-lyc-release]'),p=button?.closest('[data-lyc-release-picker]');
  if(!p||pending.has(p))return;
  pending.add(p);
  button.disabled=true;
  setStatus(p,'コマを確認中…');
  try{
   if(button.dataset.lycRelease==='scan')await scan(p);
   else await apply(p);
  }catch(error){
   if(p.isConnected)setStatus(p,readError(error),true);
  }finally{
   pending.delete(p);
   button.disabled=button.dataset.lycRelease==='apply'&&!p.querySelector(fieldControl)?.value;
  }
 });
}
function bind(doc){bindPicker(doc);bindReleasePicker(doc);}
for(const doc of root.UlfhamrLycoris?.documents?.()||[document])bind(doc);
root.addEventListener('ulfhamr-surface-ready',e=>bind(e.detail));
})(globalThis);
