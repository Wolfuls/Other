(function(root) {
'use strict';
function install(Y) {
 const parameters=['筋力','耐久','知力','精神','器用','敏捷','運'];
 const groupOf=b=>b.release?.group||b.id;
 const ownBuffs=s=>s.buffs.filter(b=>b.active!==false&&b.target!=='enemy');
 const groupIds=(s,damage=false,excluded='')=>[...new Set(ownBuffs(s)
  .filter(b=>b.release?.kind!=='none'&&(!damage||b.release?.kind!=='periodic')&&groupOf(b)!==excluded)
  .map(groupOf))];

 function releaseTimingReason(s) {
  const t=Y.turn(s);
  if(!t||!['BA','AA'].includes(s.phase))return 'BAまたはAAの解除判定で行います';
  if(s.creatureBlocked==='ended')return 'このクリーチャーは消滅しました';
  if(s.usage['activateB@'+s.round])return '発動バーストを使用したラウンドは自力で解除判定できません';
  if(s.phase==='BA')return t.baStep==='release'?'':'BAの解除判定で行います';
  if(t.stage==='rolls'||t.continued||t.recordedContinuation)return 'AAで継続効果やコストを処理する前に行います';
  if(t.releaseInBA)return 'この手番のBAで解除を試みています';
  if((t.kind!=='main'||t.forgotten)&&!t.releaseDamage?.length)return '他者の手番・サブアクションでは、被ダメージによる解除を処理できます';
  return '';
 }
 function markReleaseStep(s,step) {
  const t=Y.turn(s);
  const field=step==='BA'?'releaseAtBA':'releaseAtAA';
  t[field] ??= groupIds(s);
 }
 function markReleaseDamage(s,excluded) {
  const t=Y.turn(s);
  if(!t||t.stage==='rolls'||t.continued)return;
  t.releaseDamage=[...new Set([...(t.releaseDamage||[]),...groupIds(s,true,excluded)])];
 }
 function releaseCandidates(s) {
  if(releaseTimingReason(s))return [];
  const t=Y.turn(s), ba=s.phase==='BA';
  const regular=ba?t.releaseAtBA??groupIds(s):t.kind==='main'&&!t.forgotten?t.releaseAtAA??groupIds(s):[];
  const allowed=new Set([...regular,...(!ba?t.releaseDamage||[]:[])]);
  const attempted=new Set(t.releaseAttempts||[]);
  const candidates=new Map(),buffs=ownBuffs(s);
  for(const b of buffs) {
   const id=groupOf(b);
   if(!allowed.has(id)||attempted.has(id)||b.release?.kind==='none'||candidates.has(id)&&b.id!==id)continue;
   candidates.set(id,{id,name:b.release?.name||b.name,key:b.release?.key||'param:0',
    fixed:b.release?.fixed??null,dice:b.release?.dice??1,affected:buffs.filter(effect=>groupOf(effect)===id).map(effect=>effect.name)});
  }
  return [...candidates.values()];
 }
 function checkRelease(c,group,options={}) {
  const s=c.state, reason=releaseTimingReason(s);
  if(reason)throw Error(reason);
  const target=releaseCandidates(s).find(candidate=>candidate.id===group);
  if(!target)throw Error('対象の応用技を一覧から選び直してください');
  const key=options.key||target.key;
  if(!/^param:[0-6]$/.test(key)&&key!=='precision')throw Error('GMが指定した解除側のパラメータを選んでください');
  const fixed=Object.hasOwn(options,'fixed')?options.fixed:target.fixed;
  const dice=options.dice??target.dice;
  const extraFixed=options.extraFixed??0, extraDice=options.extraDice??0;
  if(fixed!==null&&(!Number.isInteger(fixed)||Math.abs(fixed)>10000)||!Number.isInteger(dice)||dice<0||dice>20
    ||![extraFixed,extraDice].every(Number.isSafeInteger))throw Error('判定値を入力範囲内の整数で指定してください');
  const generic=Y.modifiers(c,'skill'), specific=Y.modifiers(c,'release'), activation=Y.activation(c);
  const base=key==='precision'?Y.effective(c,'precision').fixed:c.stats.params[Number(key.slice(6))];
  const label=key==='precision'?'能力精度':parameters[Number(key.slice(6))];
  const ownFixed=Math.floor((base+(c.activation==='感覚型'?activation.lv:0)+generic.flat+specific.flat)*generic.mult*specific.mult)+extraFixed;
  const ownDice=Math.max(0,1+activation.dice+generic.dice+specific.dice+extraDice);
  return {target,key,label,ownFixed,ownDice,fixed,dice,extraFixed,extraDice};
 }
 function releaseProbability(values,mode='cf') {
  if(values.fixed==null)return null;
  return Y.compare({ownFixed:values.ownFixed,ownDice:values.ownDice,enemyFixed:values.fixed,
   enemyDice:values.dice,mode,tie:'reroll'}).win;
 }
 function resolveRelease(c,turnId,group,options,outcome,mode='cf') {
  if(Y.turn(c.state)?.id!==turnId||!['success','failure'].includes(outcome))throw Error('現在の解除判定を選び直してください');
  const values=checkRelease(c,group,options);
  const probability=releaseProbability(values,mode);
  const s=Y.clone(c.state),t=Y.turn(s);
  (t.releaseAttempts||=[]).push(group);
  if(s.phase==='BA')t.releaseInBA=true;
  t.declared=true;
  s.usage['release-check@'+s.round]=true;
  if(outcome==='success')s.buffs=s.buffs.flatMap(b=>{
   if(b.target==='enemy'||groupOf(b)!==group)return [b];
   return b.target==='both'?[{...b,target:'enemy'}]:[];
  });
  else for(const b of ownBuffs(s))if(groupOf(b)===group)
   b.release={...b.release,kind:b.release?.kind||'normal',group,key:values.key,fixed:values.fixed,dice:values.dice};
  const note=values.label+' '+values.ownFixed+' + '+values.ownDice+'D6 ／ 付与側 '+(values.fixed??'未入力')+' + '+values.dice+'D6';
  return Y.record(c,'解除判定：'+values.target.name+'（'+(outcome==='success'?'成功':'失敗')+'）',s,
   {release:{group,outcome,...values,probability},note},'release');
 }
 function validateReleaseBuff(b,fail) {
  const x=b.release;
  if(x===undefined)return;
  if(!x||!['none','normal','periodic'].includes(x.kind)||x.group!==undefined&&(typeof x.group!=='string'||!/^[-a-z0-9]+$/i.test(x.group))
    ||x.name!==undefined&&typeof x.name!=='string'||x.key!==undefined&&(typeof x.key!=='string'||!/^param:[0-6]$|^precision$/.test(x.key))
    ||x.fixed!=null&&(!Number.isInteger(x.fixed)||Math.abs(x.fixed)>10000)
    ||x.dice!==undefined&&(!Number.isInteger(x.dice)||x.dice<0||x.dice>20))fail();
 }
 return {releaseParameters:parameters,releaseGroup:groupOf,releaseGroups:groupIds,releaseTimingReason,markReleaseStep,
  markReleaseDamage,releaseCandidates,checkRelease,releaseProbability,resolveRelease,validateReleaseBuff};
}
if(typeof module!=='undefined')module.exports=install;
root.YggReleaseModel=install;
})(globalThis);
