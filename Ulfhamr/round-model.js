(function (root) {
'use strict';
function install(Y) {
 const actionPhases = ['BA','AC','RE','VS','RS','AA'];
 const baSteps = ['entry','symptoms','release','trap'];
 const costKeys = ['hp','pp','spent','rage'];
 const zeroCost = () => ({hp:0, pp:0, spent:0, rage:0});
 const turn = s => s.turns?.at(-1);
 const isActionPhase = phase => actionPhases.includes(phase);
 const turnLabel = t => 'R'+t.round+' '+({main:'メイン手番',sub:'サブアクション',response:'他者の手番への対応'})[t.kind];
 function newTurn(s,kind,phase) {
  const t = {id:Y.id(), kind, round:s.round, phase, returnPhase:s.phase, baStep:'entry', cost:zeroCost(), rolls:[], stage:'action'};
  (s.turns ||= []).push(t);
  return t;
 }
 function reserved(s,key) {
  const own=[...(s.turns||[]),...(s.heldAA||[])].reduce((n,t)=>n+t.cost[key],0);
  return key==='pp'?own+(s.otherPP??(s.creatures||[]).reduce((n,unit)=>n+reserved(unit.state,'pp'),0)):own;
 }
 function activeRolls(s) { return s.phase==='AA' ? turn(s)?.rolls : undefined; }
 function readyRolls(s) { return turn(s)?.stage==='rolls' ? activeRolls(s)||[] : []; }
 function pendingTasks(s) { return [...readyRolls(s), ...(s.pending||[])]; }
 function completePending(s,index,expected) {
  const local = readyRolls(s), tasks = index<local.length ? local : s.pending||[];
  const offset = index<local.length ? index : index-local.length;
  if(!Number.isInteger(offset)||offset<0||offset>=tasks.length||tasks[offset]!==expected)throw Error('保留中の処理が更新されました。一覧から選び直してください');
  if(index>0 && index<local.length)throw Error('このAAは暴走率の低い処理から順に登録してください');
  tasks.splice(offset,1);
 }
 function queueThresholds(s,tasks) {
  const local = activeRolls(s);
  if(local) {
   local.push(...tasks);
   local.sort((a,b)=>parseInt(a)-parseInt(b));
  } else (s.pending ||= []).push(...tasks);
 }
 function park(s,t) {
  t.phase='AA';
  t.activation=false;
  if(t.stage==='action')t.stage='cost';
  (s.heldAA ||= []).push(t);
 }
 function parkAll(s,all=false) {
  while(turn(s)) {
   const t=s.turns.pop();
   if(t.stage==='rolls'&&!t.rolls.length)continue;
   if(all||t.declared||t.rolls.length||costKeys.some(k=>t.cost[k]))park(s,t);
  }
 }
 function enterPhase(s,phase) {
  let t=turn(s);
  if(!isActionPhase(phase)) {
   parkAll(s);
  } else {
   if(phase==='BA' && t && t.phase!=='BA') {
    if(t.kind==='sub')throw Error('サブアクションにはBAがありません。AAを終了して元の手番に戻ってください');
    parkAll(s);
    t=null;
   }
   if(!t)t=newTurn(s,['RE','VS','RS'].includes(phase)?'response':'main',phase);
   if(t.stage!=='action' && phase!=='AA')throw Error('このAAを終了するか保留してください');
   if(t.forgotten && phase!=='AA')throw Error('忘我により通常行動を中止しました。AAを処理してください');
   if(phase==='AA'){
    t.activation=false;
    Y.markReleaseStep(s,'AA');
   }
   t.phase=phase;
   if(phase==='AC' && t.kind==='main')s.mainUsed=true;
  }
  s.phase=phase;
 }
 function changePhase(c,phase) {
  if(!Object.hasOwn(Y.phases,phase)||phase==='EX'||c.state.phase==='EX')throw Error('バトル中のフェイズを指定してください');
  const reason=Y.creaturePhaseReason(c,phase);
  if(reason)throw Error(reason);
  const s=Y.clone(c.state);
  enterPhase(s,phase);
  return Y.record(c,'フェイズ変更：'+Y.phases[phase],s,{},'phase');
 }
 function setBAStep(c,step) {
  const s=Y.clone(c.state), t=turn(s);
  if(s.phase!=='BA'||!t||baSteps.indexOf(step)!==baSteps.indexOf(t.baStep)+1)throw Error('現在のBAの手順を確認してください');
  t.baStep=step;
  if(step==='release')Y.markReleaseStep(s,'BA');
  return Y.record(c,'BA：'+({symptoms:'暴走症状の判定',release:'解除判定',trap:'トラップ解放'})[step],s,{},'phase');
 }
 function baFailure(c,symptom) {
  const s=Y.clone(c.state), t=turn(s);
  if(s.phase!=='BA'||t?.baStep!=='symptoms'||!['忘我','制御異常'].includes(symptom))throw Error('BAの症状判定で選択してください');
  t.declared=true;
  if(symptom==='忘我'){t.forgotten=true;t.activation=false;s.mainUsed=true;enterPhase(s,'AA');}
  else {t.misfire=true;t.baStep='release';Y.markReleaseStep(s,'BA');}
  return Y.record(c,'BA：'+symptom+'の判定に失敗',s,{},'phase');
 }
 function startSub(c) {
  const s=Y.clone(c.state);
  if(!Y.isBattle(s))throw Error('サブアクションはバトル中に開始します');
  const reason=Y.creaturePhaseReason(c,'AC');
  if(reason)throw Error(reason);
  if(!turn(s) && ['BA','AC','RE','VS','RS'].includes(s.phase))enterPhase(s,s.phase);
  newTurn(s,'sub','AC');
  s.phase='AC';
  return Y.record(c,'サブアクション開始',s,{},'phase');
 }
 function back(s,t) {
  s.turns.pop();
  s.phase=turn(s)?.phase||t.resumePhase||(t.kind==='sub'?t.returnPhase:'AA');
 }
 function holdAA(c) {
  const s=Y.clone(c.state), t=turn(s);
  if(!t)throw Error('保留する手番がありません');
  const first=s.turns[0];
  s.phase=first.resumePhase||(['IN','EN'].includes(first.returnPhase)&&first.kind==='sub'?first.returnPhase:'AA');
  parkAll(s,true);
  return Y.record(c,'戦闘不能・AAを保留：'+turnLabel(t),s,{},'phase');
 }
 function resumeAA(c,id) {
  const s=Y.clone(c.state), i=s.heldAA?.findIndex(t=>t.id===id)??-1;
  if(i<0)throw Error('このAAはすでに再開または終了しています');
  const [t]=s.heldAA.splice(i,1);
  t.resumePhase=s.phase;
  (s.turns ||= []).push(t);
  s.phase='AA';
  Y.markReleaseStep(s,'AA');
  return Y.record(c,'AAを再開：'+turnLabel(t),s,{},'phase');
 }
 function declare(c,s,rows,p,desperate) {
  if(rows.some(r=>r.action.id==='releaseB') && Y.isBattle(s))s.usage['releaseB@'+s.round]=true;
  if(!isActionPhase(s.phase))return null;
  let t=turn(s)||newTurn(s,['RE','VS','RS'].includes(s.phase)?'response':'main',s.phase);
  const from=s.phase;
  const independent=rows.some(r=>['counter','painful','linkB'].includes(r.action.id)||['spe-53','spe-561'].includes(r.action.catalogKey)||r.action.trapStage==='release'&&from==='BA');
  if(independent) {
   const phase=rows.some(r=>r.action.attack)?'RE':'AC';
   t=newTurn(s,'sub',phase);
   s.phase=phase;
  }
  t.declared=true;
  const ids=rows.map(r=>r.action.id);
  if(ids.includes('activateB')){t.activation=true;s.usage['activateB@'+s.round]=true;t.baStep='symptoms';}
  if(ids.includes('release-check')){
   s.usage['release-check@'+s.round]=true;
   if(from==='BA')t.releaseInBA=true;
  }
  if(ids.includes('wait') && s.phase==='BA'){s.turns.pop();s.phase='IN';return null;}
  s.mainUsed=!!c.state.mainUsed || (s.phase==='AC' && t.kind==='main') || rows.some(r=>r.action.catalogKey==='spe-562');
  if(['AC','RE','VS'].includes(from)||independent) {
   const checks=rows.filter(r=>r.action.attack||r.action.targets||r.action.replace!==undefined||['dodge','sense','hold','head','mercy','squeeze','focus','scan','abandonDodge'].includes(r.action.id));
   if(checks.length)(t.checks ||= []).push(...Y.clone(checks).map(r=>({...r,registeredCheck:true})));
  }
  const cost={hp:p.hp,pp:p.pp,spent:p.spent,rage:rows.reduce((sum,r)=>sum+(r.action.noRagePP||p.converted?0:Y.declaredPP(r,c.state))+(r.action.rage||0)*(r.level||1),desperate)};
  if(t.stage==='rolls' && costKeys.some(k=>cost[k]))t.stage='cost';
  for(const key of costKeys)t.cost[key]+=cost[key];
  // Item uses, rolled recovery and burst dice take effect when declared.
  // The payment and the dice earned from cumulative PP belong to this AA.
  s.hp=Math.min(s.hpMax,c.state.hp+p.rhp);
  s.pp=Math.min(s.ppMax,c.state.pp+p.rpp);
  s.spent=c.state.spent;
  s.factor=c.state.factor-p.factor;
  s.rage=Math.max(0,c.state.rage+p.rage-cost.rage);
  return cost;
 }
 function settleAA(c) {
  const s=Y.clone(c.state), t=turn(s);
  if(s.phase!=='AA'||!t||t.stage==='rolls')throw Error('精算できるAAがありません');
  const cost={...t.cost};
  if(cost.pp>s.pp)throw Error('AAの支払いに必要なPPが'+(cost.pp-s.pp)+'不足しています。状態を確認してください');
  if(c.creature&&s.hp<cost.hp&&c.state.creatureBlocked!=='ended')throw Error('AAの支払いに必要なHPが不足しています');
  const gained=Math.floor((s.spent+cost.spent)/5)-Math.floor(s.spent/5);
  s.hp-=cost.hp;s.pp-=cost.pp;s.spent+=cost.spent;s.rage+=cost.rage;s.factor+=gained;
  if(c.creature)s.hp=Math.max(0,s.hp);
  t.cost=zeroCost();t.stage='rolls';t.continued=true;t.activation=false;
  if(!c.creature)Y.appendRagePending(s,c.state.rage,c.activation);
  return Y.record(c,'AAコスト処理：'+turnLabel(t),s,{...cost,gained},'aa-cost');
 }
 function finishAA(c) {
  const s=Y.clone(c.state),t=turn(s);
  if(s.phase!=='AA'||t?.stage!=='rolls'||t.rolls.length)throw Error('先にAAのコストと残っているロールを処理してください');
  back(s,t);
  return Y.record(c,'AA終了：'+turnLabel(t),s,{},'phase');
 }
 function timingReason(a,s) {
  const t=turn(s),phase=s.phase;
  if(a.id==='release-check')return Y.releaseTimingReason(s);
  if(a.id==='releaseB' && Y.isBattle(s) && s.usage['activateB@'+s.round])return '発動バーストを使用したラウンドは解除バーストを使用できません';
  if(phase==='AA' && !t)return 'この手番のAAは終了しました';
  if(a.catalogKey==='spe-562' && s.mainUsed)return '共鳴②はこのラウンドの未使用のメイン手番が必要です';
  if((s.turns||[]).some(f=>f.activation) && a.group==='AE')return '発動バーストの適用中はAEを使用できません';
  if(phase==='AC'&&t?.misfire && (a.group==='基本行動'||a.main||a.group==='応用技') && a.id!=='misfire')return '制御異常のため通常行動は暴発攻撃に置き換わります';
  if(a.id==='misfire' && !t?.misfire)return '制御異常の判定失敗時のみ';
  if(phase==='BA') {
   const step=t?.baStep||'entry';
   if(a.id==='activateB' && s.pp<=0)return '疲労状態のため発動バーストを使用できません';
   if(a.id==='activateB' && (s.usage['release-check@'+s.round]||s.usage['releaseB@'+s.round]))return 'このラウンドは自己解除または解除バーストを使用しています';
   if(a.id==='wait'||a.id==='activateB')return step==='entry'?'':'BA開始時のみ';
   if(a.trapStage==='release')return step==='trap'?'':'解除判定後のトラップ解放で選べます';
   if(step!=='release')return 'BAの解除判定で選べます';
  }
  return '';
 }
 function checkRows(s,rows) {
  return ['VS','RS'].includes(s.phase)?[...(turn(s)?.checks||[]),...rows]:rows;
 }
 function contestError(s,rows) {
  if(s.phase!=='VS')return '';
  const cons=checkRows(s,rows).filter(r=>r.action.id==='con');
  const sum=rs=>rs.reduce((v,r)=>v+(r.level||1),0);
  if(sum(cons)>10)return 'この判定のコンセは、登録済みの分と合計してLv10までです';
  if(['defense','resist'].some(k=>sum(cons.filter(r=>r.target===k))>5))return 'この判定の同じ装甲へのコンセは合計Lv5までです';
  return '';
 }
 function projectedState(s,p) {
  if(!isActionPhase(s.phase))return p.after;
  const cost=turn(s)?.cost||zeroCost(),spent=s.spent+cost.spent+p.spent;
  return {...p.after,hp:Math.min(s.hpMax,s.hp+p.rhp)-cost.hp-p.hp,pp:Math.min(s.ppMax,s.pp+p.rpp)-cost.pp-p.pp,
   spent,rage:Math.max(0,p.after.rage+cost.rage),factor:s.factor-p.factor+Math.floor(spent/5)-Math.floor(s.spent/5)};
 }
 function validateTurns(s,fail) {
  const ids=new Set();
  for(const list of [s.turns,s.heldAA]){
   if(list===undefined)continue;
   if(!Array.isArray(list))return fail();
   for(const t of list) {
    if(!t||typeof t.id!=='string'||ids.has(t.id)||!['main','sub','response'].includes(t.kind)||!isActionPhase(t.phase)||!Number.isInteger(t.round)||t.round<1||!baSteps.includes(t.baStep)||!['action','cost','rolls'].includes(t.stage)||!Array.isArray(t.rolls)||t.rolls.some(r=>typeof r!=='string')||!t.cost||costKeys.some(k=>!Number.isFinite(t.cost[k])||t.cost[k]<0)||!Number.isSafeInteger(t.cost.pp)||!Number.isSafeInteger(t.cost.spent))return fail();
    if((t.resumePhase!==undefined&&!Object.hasOwn(Y.phases,t.resumePhase))||!Object.hasOwn(Y.phases,t.returnPhase)||list===s.heldAA&&t.phase!=='AA')return fail();
    if(t.checks!==undefined&&(!Array.isArray(t.checks)||t.checks.some(r=>!r?.action||typeof r.action.id!=='string'||typeof r.action.name!=='string')))return fail();
    for(const k of ['releaseAtBA','releaseAtAA','releaseDamage','releaseAttempts']){
     if(t[k]!==undefined&&(!Array.isArray(t[k])||t[k].some(id=>typeof id!=='string')))return fail();
    }
    if(t.releaseInBA!==undefined&&typeof t.releaseInBA!=='boolean')return fail();
    if(t.recordedContinuation!==undefined&&typeof t.recordedContinuation!=='boolean')return fail();
    ids.add(t.id);
   }
  }
  if(turn(s)&&turn(s).phase!==s.phase)fail();
 }
 return {turn,turnLabel,reserved,pendingTasks,completePending,queueThresholds,parkAll,changePhase,setBAStep,baFailure,startSub,holdAA,resumeAA,declare,settleAA,finishAA,timingReason,checkRows,contestError,projectedState,isActionPhase,validateTurns};
}
if(typeof module!=='undefined')module.exports=install;
root.YggRoundModel=install;
})(globalThis);
