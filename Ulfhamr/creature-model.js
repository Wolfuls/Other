(function(root) {
'use strict';
function install(Y) {
 const sheetNames=['クリーチャー','クリーチャー_2','クリーチャー_3'];
 const sharedKeys=['pp','ppMax','rage','factor','spent','round'];
 const unavailable=new Set(['melee','weapon','heavy','hold','squeeze','throw','overclock','cover','painful','scan','supply',
  'hpB','ppB','suppressB','rageB','awakeB','dyingB','deathB','activateB']);
 const activeCreatures=s=>(s.creatures||[]).filter(unit=>!unit.ended);
 const creaturePressure=s=>2*activeCreatures(s).length;
 const hasWork=s=>!!(s.pending?.length||[...(s.turns||[]),...(s.heldAA||[])].some(t=>t.rolls.length||Object.values(t.cost).some(Boolean)));
 const conversion=rows=>rows.some(row=>row.action.id==='convert');
 const cell=(sheet,key)=>typeof sheet[key]==='object'?sheet[key]?.v:sheet[key];
 const text=value=>{
  const s=String(value??'').normalize('NFKC').trim();
  return /^[-－―0]?$/.test(s)?'':s;
 };
 function cost(value,suffix) {
  const raw=String(value??'').normalize('NFKC').trim().replace(/[−–—]/g,'-').replace(new RegExp(suffix+'$','i'),'').trim();
  const number=Number(raw);
  return /^-?\d+$/.test(raw)&&Number.isSafeInteger(number)&&(suffix==='SP'||number>=0)?number:null;
 }

 function readCreatureSheets(sheets) {
  return sheetNames.flatMap((sheetName,index)=>{
   const sheet=sheets[sheetName];
   if(!sheet)return [];
   const name=text(cell(sheet,'D2'));
   if(!name)return [];
   const id='creature-'+(index+1);
   const skills=[...new Set([11,12,13,14,15].map(r=>text(cell(sheet,'F'+r))).filter(s=>Y.skillNames.includes(s)))];
   const actions=[];
   for(let i=0;i<5;i++){
    const r=9+11*i, name=text(cell(sheet,'P'+r));
    if(!name)continue;
    const effects=[];
    for(const col of ['P','Q','R','S','T','U','V','W','X']){
     const row=r+3;
     for(const position of col<'S'?[row]:[row,row+1]){
      const effect=text(cell(sheet,col+position));
      if(effect)effects.push(effect);
     }
    }
    const importMissing=[];
    function read(address,field,suffix){
     const raw=cell(sheet,address),value=cost(raw,suffix);
     if(value===null)importMissing.push({field,cell:sheetName+'!'+address,raw:raw??''});
     return value;
    }
    const pp=read('W'+r,'pp','PP'),spec=read('X'+r,'spec','SP');
    const note=String(cell(sheet,'P'+(r+6))??'').trim();
    actions.push({id:id+'-action-'+(i+1),name,pp,spec,hp:0,factor:0,rage:0,phases:['AC','RE'],group:'応用技',
     attack:effects.some(effect=>effect.includes('攻撃'))?'power':null,
     effects,note:[effects.join(' / '),note].filter(Boolean).join('：'),...(importMissing.length?{importMissing}:{})});
   }
   return [{id,name,type:text(cell(sheet,'K2'))||'－',ability:text(cell(sheet,'L5'))||text(cell(sheet,'M5'))||'－',skills,actions}];
  });
 }
 function creatureActor(master,id,shared=master.state) {
  const unit=shared.creatures?.find(unit=>unit.id===id);
  if(!unit)return null;
  const {template,creationPP,state:local}=unit;
  const precision=master.stats.precision,attackBonus=template.type==='攻撃型'?Math.floor(precision/3):0;
  const capacity=Y.effective(master,'spec',shared).fixed+creaturePressure(shared);
  const position=activeCreatures(shared).findIndex(active=>active.id===id);
  const blocked=unit.ended?'ended':2*(position+1)>capacity?'pressure':'';
  const actor={
   id,name:unit.name,activation:'－',source:master.source,
   creature:{creationPP,type:template.type,ability:template.ability,masterName:master.name,skills:template.skills},
   stats:{hpMax:local.hpMax,precision,spec:Math.max(0,master.stats.spec-Y.specPressure(master)),hit:creationPP,dodge:creationPP,ss:creationPP,
    hitDice:template.type==='速度型'?2:1,dodgeDice:template.type==='速度型'?2:1,ssDice:1,
    initiative:creationPP,defense:attackBonus,resist:attackBonus,power:(master.stats.power||0)+Y.bpBonuses(master,shared).powerDice,
    powerFlat:(master.stats.powerFlat||0)+attackBonus,params:Array(7).fill(precision),skills:Object.fromEntries(template.skills.map(skill=>[skill,precision]))},
   actions:template.actions,history:master.history,initial:master.initial,
   state:{...local,...Object.fromEntries(sharedKeys.map(key=>[key,shared[key]])),
    otherPP:Y.reserved(shared,'pp')-Y.reserved(local,'pp'),creatureBlocked:blocked}
  };
  Object.defineProperties(actor,{master:{value:master},parentState:{value:shared}});
  return actor;
 }
 function mergeCreatureState(actor,next) {
  const master=actor.master,s=Y.clone(master.state),unit=s.creatures.find(unit=>unit.id===actor.id);
  if(!unit||master.state!==actor.parentState)throw Error('操作対象の状態が変わりました。もう一度選んでください');
  const local={...next};
  for(const key of sharedKeys){s[key]=next[key];delete local[key];}
  delete local.otherPP;
  delete local.creatureBlocked;
  unit.state=local;
  if(s.rage!==master.state.rage)Y.appendRagePending(s,master.state.rage,master.activation);
  return s;
 }
 function stop(creature) {
  creature.ended=true;
  Y.parkAll(creature.state);
  if(creature.state.phase!=='EX')creature.state.phase='AA';
 }
 function normalizeCreatures(s) {
  if(!s.creatures)return;
  for(const unit of activeCreatures(s))if(s.hp<=0||unit.state.hp<=0)stop(unit);
  s.creatures=s.creatures.filter(unit=>!unit.ended||hasWork(unit.state));
 }
 function dismissCreature(master,id) {
  const s=Y.clone(master.state),unit=activeCreatures(s).find(unit=>unit.id===id);
  if(!unit)throw Error('展開中のクリーチャーを選び直してください');
  stop(unit);
  return Y.record(master,unit.name+'：創造を終了',s,{},'creature');
 }
 function creaturePhaseReason(c,phase) {
  const blocked=c.state.creatureBlocked;
  if(blocked==='ended'&&(phase!=='AA'||!Y.turn(c.state)))return '消滅した個体は保留中のAAを精算できます';
  if(blocked==='pressure'&&['IN','BA','AC'].includes(phase))return '圧迫スペックを確保するまで、この個体はIN・手番に参加できません';
  return '';
 }
 function actorAction(c,a) {
  if(!c.creature)return a.id!=='convert'&&a.id!=='guardCreature';
  if(unavailable.has(a.id)||a.replace!==undefined||a.ppMode==='creation'||['melee','weapon'].includes(a.attack)
    ||/性質|晩成/.test(Y.techniqueEffects(a)))return false;
  if(a.explorationSkill&&a.explorationSkill!=='能力精度'&&!c.creature.skills.includes(a.explorationSkill))return false;
  return true;
 }
 function creatureAction(c,a) {
  if(!c.creature)return a;
  if(a.explorationSkill)return {...a,pp:1,note:'クリーチャーによる探索判定。強要された判定のコスト免除は卓で処理。'};
  if(a.id==='skip')return {...a,recoverHP:0,recoverPP:0,note:'行動を放棄。次ラウンドの行動値+4。'};
  return a;
 }
 function creatureDeclarationReason(c,row,rows) {
  const id=row.action.id,s=c.state;
  if(id==='supply'&&row.creatureTargetId!=='cost-only'){
   const units=activeCreatures(s);
   if((units.length||row.creatureTargetId)&&!units.some(unit=>unit.id===row.creatureTargetId))return '供給するクリーチャーを選んでください';
  }
  if(row.action.ppMode!=='creation')return '';
  const templates=c.creatureTemplates||[];
  if(row.creatureTemplateId==='cost-only'||!templates.length&&!row.creatureTemplateId)return '';
  if(!templates.some(template=>template.id===row.creatureTemplateId))return '創造するクリーチャーを選んでください';
  if(s.hp<=0)return 'マスターが戦闘不能のため展開できません';
  if(activeCreatures(s).length>=3)return '同時に展開できるクリーチャーは3体までです';
  if(rows.filter(r=>r.action.ppMode==='creation').length>1)return '一度のアクションで創造できるクリーチャーは1体です';
  return '';
 }
 function applyCreatureDeclaration(c,rows,s) {
  for(const row of rows){
   if(row.action.id==='supply'){
    const unit=activeCreatures(s).find(u=>u.id===row.creatureTargetId);
    if(unit)unit.state.hp=Math.min(unit.state.hpMax,unit.state.hp+Number(row.level||1));
   }
   const template=c.creatureTemplates?.find(t=>t.id===row.creatureTemplateId);
   if(row.action.ppMode!=='creation'||!template)continue;
   const creationPP=row.creationPP,local=Y.emptyCharacter().state;
   for(const key of sharedKeys)delete local[key];
   local.hp=local.hpMax=creationPP;
   local.phase=Y.isBattle(s)?'IN':'EX';
   const existing=new Set((s.creatures||[]).map(u=>u.name));
   let name=template.name;
   for(let n=2;existing.has(name);n++)name=template.name+' #'+n;
   (s.creatures||=[]).push({id:Y.id(),name,template:Y.clone(template),creationPP,state:local});
  }
 }
 function validateCreatures(s,validateState,fail) {
  if(s.creatures===undefined)return;
  if(!Array.isArray(s.creatures)||s.creatures.some(unit=>!unit)||activeCreatures(s).length>3)return fail();
  const ids=new Set();
  for(const unit of s.creatures){
   if(!unit||typeof unit.id!=='string'||!/^[-a-z0-9]+$/i.test(unit.id)||ids.has(unit.id)||typeof unit.name!=='string'
     ||unit.ended!==undefined&&typeof unit.ended!=='boolean'||!Number.isInteger(unit.creationPP)||unit.creationPP<1||unit.creationPP>10
     ||!unit.state||typeof unit.state!=='object'||Object.hasOwn(unit.state,'creatures')||sharedKeys.some(key=>Object.hasOwn(unit.state,key))
     ||unit.state.hp<0||unit.state.hp>unit.creationPP||unit.state.hpMax!==unit.creationPP)return fail();
   validateCreatureTemplates([unit.template],fail);
   validateState({...unit.state,...Object.fromEntries(sharedKeys.map(key=>[key,s[key]]))});
   ids.add(unit.id);
  }
 }
 function validateCreatureTemplates(templates,fail) {
  if(templates===undefined)return;
  if(!Array.isArray(templates)||templates.length>3)return fail();
  const ids=new Set();
  for(const t of templates){
   if(!t||!/^creature-[1-3]$/.test(t.id)||ids.has(t.id)||!t.name||typeof t.name!=='string'||typeof t.type!=='string'||typeof t.ability!=='string'
     ||!Array.isArray(t.skills)||t.skills.some(skill=>!Y.skillNames.includes(skill))
     ||!Array.isArray(t.actions)||t.actions.length>5)return fail();
   for(const a of t.actions)if(!a||!/^creature-[1-3]-action-[1-5]$/.test(a.id)||typeof a.name!=='string'
     ||a.group!=='応用技'||!Number.isSafeInteger(a.pp)||a.pp<0||!Number.isSafeInteger(a.spec)
     ||!Array.isArray(a.phases)||a.phases.some(p=>!Object.hasOwn(Y.phases,p))||!Array.isArray(a.effects)||a.effects.some(x=>typeof x!=='string'))return fail();
   ids.add(t.id);
  }
 }
 return {creatureSheetNames:sheetNames,readCreatureSheets,activeCreatures,creaturePressure,creatureActor,mergeCreatureState,normalizeCreatures,
  dismissCreature,creaturePhaseReason,actorAction,creatureAction,creatureDeclarationReason,applyCreatureDeclaration,
  conversion,validateCreatures,validateCreatureTemplates};
}
if(typeof module!=='undefined')module.exports=install;
root.YggCreatureModel=install;
})(globalThis);
