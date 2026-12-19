'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const riders=require('../data/skill_riders.json');
const book=require('../data/skill_book.json');
const SKILL='Black Sky Volley';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
const auditFactory=provider.legalSiblingAuditFactory;
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,15);
assert.equal(book.skills[SKILL].mult,20);
assert.ok(book.kits.Archer.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Focus']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,88);
assert.equal(R182.skills[SKILL].uniqueMatches,79);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});
assert.deepEqual(riders.skills[SKILL],{rainRate:0.1,poisonedTargetRainMultiplier:1.5,rainOwnerTurns:2});

const identity={scenarioId:'r536-black-sky-volley-r182-focus-rain-queue',initialStateCluster:'r536-target-scoped-rain-cast-and-owner-start-ticks'};
const ids=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Focus',resource:0,exact:true},
 {actorId:'enemy-1',resourceName:'Focus',resource:0,exact:true},
 {actorId:'ally-2',resourceName:'Focus',resource:0,exact:true},
 {actorId:'ally-1',resourceName:'Oath',resource:0,exact:false}
];
function rosterFor(c,v){return ids.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?'Archer':'Paladin',position:Number(id.slice(-1))+(v%2),
  alive:true,hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:0,tokens:100,tokensMax:100,
  advancedResourceName:actor?c.resourceName:'Oath',resource:actor?c.resource:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R536 actor-bound inventory; reference class kit is not authenticated'
}));}
const specs=configs.map((c,i)=>{const roster=rosterFor(c,i),seed=53601+i;return {
 seed,actorId:c.actorId,phase:'action_decision',roster,
 sideOrder:i%2===0?['ally','enemy']:['enemy','ally'],
 initialCycleEligibleActorIds:roster.map(u=>u.id),
 offlineActorLoadoutManifests:manifests(roster,c,seed)
};});
const cluster=clusterFactory({scenarioId:identity.scenarioId,initialStateCluster:identity.initialStateCluster,mode:'5v5',rootSpecs:specs});
assert.equal(cluster.schema,'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.summary.rootCount,4);
assert.equal(cluster.summary.distinctSeedCount,4);
assert.equal(cluster.summary.distinctDecisionStateCount,4);
assert.equal(cluster.evidenceTier,'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible,false);
assert.equal(cluster.rootAdmissionEnabled,false);
assert.equal(cluster.tier0Eligible,false);
assert.equal(cluster.summary.allLegalSiblingsProven,false);
assert.equal(cluster.variationReport.actorIds.varied,true);
assert.equal(cluster.variationReport.actorSides.varied,true);
assert.equal(cluster.variationReport.skillInventories.varied,true);
assert.equal(cluster.variationReport.advancedResources.varied,true);
let exact=0;
let positiveEnvelope=null;
for(let i=0;i<cluster.roots.length;i++){
 const c=configs[i],spec=specs[i],receipt=cluster.roots[i].receipt;
 const actor=spec.roster.find(u=>u.id===c.actorId);
 const enemyIds=spec.roster.filter(u=>u.side!==actor.side&&u.alive&&u.hp>0).map(u=>String(u.id)).sort();
 const actions=receipt.legalActions.filter(a=>a.skill.name===SKILL);
 const disposition=receipt.skillDispositionReport.find(d=>d.skillName===SKILL);
 assert.ok(disposition);
 if(!c.exact){
  assert.equal(actions.length,0);
  assert.notEqual(disposition.status,'legal_candidates');
  assert.ok(['unknown_availability_gate','action_envelope_input_unknown'].includes(disposition.reasonCode));
  continue;
 }
 assert.equal(disposition.status,'legal_candidates');
 assert.equal(disposition.legalActionCount,5);
 assert.equal(disposition.targetCandidateCount,5);
 assert.equal(actions.length,5);
 const audit=auditFactory({receipt,roster:spec.roster,mode:'5v5',offlineActorLoadoutManifests:spec.offlineActorLoadoutManifests});
 assert.equal(audit.schema,'veyra.r514.independent_legal_sibling_audit.v1');
 assert.equal(audit.evidenceTier,'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
 assert.equal(audit.summary.allLegalSiblingsProven,false);
 assert.deepEqual(audit.independentlyCompleteSkills,[SKILL]);
 const row=audit.perSkill.find(x=>x.skillName===SKILL);
 assert.ok(row);assert.equal(row.status,'exact');assert.equal(row.envelopeReevaluatedIndependently,true);
 assert.equal(row.expected.length,5);assert.equal(row.actual.length,5);
 assert.deepEqual(row.expected.map(x=>String(x.targetId)).sort(),enemyIds);
 assert.deepEqual(actions.map(x=>String(x.targetId)).sort(),enemyIds);
 for(const action of actions){
  assert.equal(action.actorId,c.actorId);
  assert.deepEqual(action.targetIds,[]);
  assert.equal(action.tokenTransition.cost,15);
  assert.equal(action.turnBonus,1);
  assert.deepEqual(action.resourceTransition,{gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true});
  assert.equal(action.procCatalogComplete,true);
  assert.deepEqual(action.procConfig,[]);
  assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(),enemyIds);
  assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length,10);
  if(!positiveEnvelope)positiveEnvelope=action;
 }
 exact+=actions.length;
}
assert.equal(exact,15);
// R182 is a selected 5v5 action-pair source; solo mode must not manufacture it.
const soloRoster=[
 {id:'solo-archer',side:'ally',class:'Archer',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Focus',resource:0,resourceMax:100,stunTurns:0},
 {id:'solo-target',side:'enemy',class:'Paladin',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Oath',resource:25,resourceMax:100,stunTurns:0}
];
const soloManifests=soloRoster.map(u=>manifestFactory({actorId:u.id,className:u.class,side:u.side,mode:'1v1',...identity,seed:53609,
 skillNames:u.id==='solo-archer'?[SKILL]:['Judgment Bash'],assumption:'Tier 1 synthetic R536 wrong-mode canary'}));
const solo=provider.decisionRootReceiptFactory({roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],
 actorId:'solo-archer',phase:'action_decision',...identity,seed:53609,
 offlineActorLoadoutManifests:soloManifests,initialCycleEligibleActorIds:soloRoster.map(u=>u.id)});
assert.equal(solo.legalActions.filter(a=>a.skill.name===SKILL).length,0);
assert.notEqual(solo.skillDispositionReport.find(d=>d.skillName===SKILL).status,'legal_candidates');

// Independent engine test: immediate rain is 10% of the pre-crit target lane,
// while a poisoned target receives the 1.5 multiplier. The queued base amount
// remains unmultiplied and is re-evaluated against poison state at each tick.
function fighter({id,side,className,resource=0,attackCore=1800,attackEquipment=360,defenseCore=500,defenseEquipment=100,maxHP=100000000,hp=maxHP,poisonTurns=0}){
 return api.effects.makeCombatant({id,side,maxHP,hp,shield:0,resource,resourceMax:100,
  advancedResourceName:side==='ally'?'Focus':'Oath',class:className,
  attackCore,attackEquipment,defenseCore,defenseEquipment,
  critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance:0,
  poisonTurns,tokens:100,tokensMax:100,chaosMarks:0,
  dotOwnerStartTicksApplied:false,miracleThreadHealCut:0,oathShieldCooldown:0,manaShieldTurns:0,
  reviveShieldTurns:0,partyArmorPenTurns:0,partyArmorPenSkipNextOwnerEnd:false,
  partyArmorPenApplierId:null,armorPenBuff:0,partyArmorPenBuff:0});
}
function makeRosterWithOwner(){
 const owner=fighter({id:'archer-owner',side:'ally',className:'Archer',resource:0});
 const enemies=Array.from({length:5},(_,i)=>fighter({id:'enemy-'+(i+1),side:'enemy',className:'Paladin',resource:25,
  attackCore:200+i*10,defenseCore:450+i*10,poisonTurns:0}));
 return [owner,...enemies];
}
// An immediate target validation failure must not create or refresh a
// caster-owned Rain tick. Shield ledger inspection is deliberately descriptor
// based: the accessor is rejected without executing it, and the queue remains
// byte-for-byte equivalent for both new-entry and same-target refresh paths.
function assertRainQueueUnchangedOnRejectedImmediateDamage({ refresh }) {
 const owner=fighter({id:'black-sky-atomic-owner-'+(refresh?'refresh':'new'),side:'ally',className:'Archer',resource:0});
 const target=fighter({id:'black-sky-atomic-target-'+(refresh?'refresh':'new'),side:'enemy',className:'Paladin',resource:25});
 if(refresh) api.effects.addRain(owner,target,7,{turns:1,applyImmediately:false});
 const queueBefore=structuredClone(owner.blackSkyRainQueue);
 const priorRow=owner.blackSkyRainQueue[0] || null;
 const hpBefore=target.hp;
 let shieldGetterCalls=0;
 Object.defineProperty(target,'shield',{
  configurable:true,enumerable:true,
  get(){shieldGetterCalls+=1;throw new Error('Rain must not read an accessor-backed shield');}
 });
 const shieldDescriptor=Object.getOwnPropertyDescriptor(target,'shield');
 assert.throws(()=>api.effects.addRain(owner,target,25),error=>
  error?.code==='STRATEGY_SHIELD_LEDGER_INPUT_INVALID' && error.reason==='own_accessor');
 assert.equal(shieldGetterCalls,0,'immediate Rain damage must reject shield accessors without invoking them');
 assert.equal(target.hp,hpBefore,'rejected immediate Rain damage must not change target HP');
 assert.deepEqual(owner.blackSkyRainQueue,queueBefore,
  'rejected immediate Rain damage must not create or refresh a caster-owned Rain tick');
 if(priorRow) assert.strictEqual(owner.blackSkyRainQueue[0],priorRow,
  'a rejected refresh must preserve the original queue row identity');
 assert.deepEqual(Object.getOwnPropertyDescriptor(target,'shield'),shieldDescriptor);
}
assertRainQueueUnchangedOnRejectedImmediateDamage({refresh:false});
assertRainQueueUnchangedOnRejectedImmediateDamage({refresh:true});

// A successful refresh preserves identity for a row issued by this module.
// Restored/caller-provided rows are not mutated in place.
{
 const owner=fighter({id:'black-sky-refresh-identity-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-refresh-identity-target',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,target,7,{turns:1,applyImmediately:false});
 const priorRow=owner.blackSkyRainQueue[0];
 const oldQueue=owner.blackSkyRainQueue;
 const hpBefore=target.hp;
 const result=api.effects.addRain(owner,target,25,{turns:2});
 assert.equal(result.refreshed,true);
 assert.notStrictEqual(owner.blackSkyRainQueue,oldQueue,
  'queue publication uses a prepared array and cannot append into a hostile caller array');
 assert.strictEqual(owner.blackSkyRainQueue[0],priorRow,
  'a normal module-issued refresh preserves the existing row object identity');
 assert.deepEqual(priorRow,{
  targetId:target.id,damage:25,turnsRemaining:2,poisonedMultiplier:1.5
 });
 assert.equal(target.hp<hpBefore,true);
}

// A frozen matching row is rejected before immediate target damage. It is not
// replaced behind an existing consumer's back merely to make the refresh work.
{
 const owner=fighter({id:'black-sky-frozen-row-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-frozen-row-target',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,target,7,{turns:1,applyImmediately:false});
 const priorRow=Object.freeze(owner.blackSkyRainQueue[0]);
 const originalQueue=Object.freeze(owner.blackSkyRainQueue);
 owner.blackSkyRainQueue=originalQueue;
 const hpBefore=target.hp;
 assert.throws(()=>api.effects.addRain(owner,target,25,{turns:2}),error=>
  error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
    && error.reason==='queue_row_not_writable');
 assert.equal(target.hp,hpBefore,
  'a frozen matching row must be rejected before HP mutation');
 assert.strictEqual(owner.blackSkyRainQueue,originalQueue);
 assert.strictEqual(owner.blackSkyRainQueue[0],priorRow);
 assert.deepEqual(priorRow,{
  targetId:target.id,damage:7,turnsRemaining:1,poisonedMultiplier:1.5
 });
}

// Restored/caller-owned rows are detached during every queue publication.
// This unrelated Proxy row must not be retained for its later owner-start tick:
// get/set traps and external aliases cannot change the committed Engine row.
{
 const owner=fighter({id:'black-sky-copied-row-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-copied-row-new-target',side:'enemy',className:'Paladin'});
 const unrelatedTarget=fighter({id:'black-sky-copied-row-old-target',side:'enemy',className:'Paladin'});
 const backingRow={
  targetId:unrelatedTarget.id,damage:4,turnsRemaining:1,poisonedMultiplier:1.5
 };
 let getCalls=0;
 let setCalls=0;
 const proxyRow=new Proxy(backingRow,{
  get(inner,key,receiver){getCalls+=1;return Reflect.get(inner,key,receiver);},
  set(inner,key,value,receiver){setCalls+=1;return Reflect.set(inner,key,value,receiver);}
 });
 const originalQueue=Object.freeze([proxyRow]);
 owner.blackSkyRainQueue=originalQueue;
 const hpBefore=unrelatedTarget.hp;
 const newTargetHpBeforeTick=target.hp;
 const result=api.effects.addRain(owner,target,25,{applyImmediately:false});
 assert.equal(result.refreshed,false);
 assert.notStrictEqual(owner.blackSkyRainQueue,originalQueue,
  'caller-owned queue arrays are replaced by a prepared array');
 assert.notStrictEqual(owner.blackSkyRainQueue[0],proxyRow,
  'unrelated caller-owned rows are detached into new Engine-owned rows');
 assert.deepEqual(owner.blackSkyRainQueue[0],{
  targetId:unrelatedTarget.id,damage:4,turnsRemaining:1,poisonedMultiplier:1.5
 });
 assert.equal(owner.blackSkyRainQueue[1].targetId,target.id);
 assert.strictEqual(originalQueue[0],proxyRow,
  'the original queue and Proxy identity remain unchanged');
 // Mutate the Proxy target through its original reference after commit. The
 // Engine-owned copy must retain the pre-commit data snapshot.
 backingRow.targetId=target.id;
 backingRow.damage=999;
 backingRow.turnsRemaining=50;
 const tickEvents=api.effects.tickBlackSkyRainWhenDue(owner,[unrelatedTarget,target]);
 assert.equal(getCalls,0,'later ticks never execute caller Proxy get traps');
 assert.equal(setCalls,0,'later ticks never execute caller Proxy set traps');
 assert.equal(unrelatedTarget.hp,hpBefore-4,
  'the detached row ticks its captured target and damage, not its mutable caller alias');
 assert.equal(target.hp,newTargetHpBeforeTick-25,
  'only the newly queued 25-damage Rain entry may tick on this target');
 assert.deepEqual(tickEvents.map(event=>event.input),[4,25],
  'the detached unrelated row retains its original 4-damage target instead of following the mutated 999-damage alias');
}

// Black Sky's delayed owner-start tick is one transaction across every target
// and the caster queue. If a later target's shield source fails after publishing
// its attempted layer decrement, earlier target HP and every queue clock roll
// back to their exact pre-tick descriptors.
{
 const owner=fighter({id:'black-sky-tick-atomic-owner',side:'ally',className:'Archer'});
 const firstTarget=fighter({id:'black-sky-tick-atomic-first',side:'enemy',className:'Paladin'});
 const secondTarget=fighter({id:'black-sky-tick-atomic-second',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,firstTarget,20,{turns:2,applyImmediately:false});
 api.effects.addRain(owner,secondTarget,20,{turns:2,applyImmediately:false});
 api.effects.applyRadiantGuardShield(secondTarget,{connectedHit:true});
 const rawLayer=secondTarget.radiantGuardShieldLayer;
 const layerParent=Object.getOwnPropertyDescriptor(secondTarget,'radiantGuardShieldLayer');
 let injected=false;
 const proxyLayer=new Proxy(rawLayer,{
  defineProperty(inner,key,descriptor){
   if(key==='remaining'&&!injected){
    injected=true;
    // Apply the caller-visible backing mutation, then reject. The production
    // shield consumer stages and commits nested shield descriptors with
    // Object.defineProperty; exercise that exact write boundary so the
    // transaction must restore a genuinely partial commit.
    Reflect.defineProperty(inner,key,descriptor);
    throw new Error('injected Black Sky second-target shield write failure');
   }
   return Reflect.defineProperty(inner,key,descriptor);
  }
 });
 Object.defineProperty(secondTarget,'radiantGuardShieldLayer',{
  ...layerParent,value:proxyLayer
 });
 const queueBefore=owner.blackSkyRainQueue;
 const firstHp=Object.getOwnPropertyDescriptor(firstTarget,'hp');
 const firstAlive=Object.getOwnPropertyDescriptor(firstTarget,'alive');
 const secondHp=Object.getOwnPropertyDescriptor(secondTarget,'hp');
 const secondShield=Object.getOwnPropertyDescriptor(secondTarget,'shield');
 const secondLayerRemaining=Object.getOwnPropertyDescriptor(rawLayer,'remaining');
 const firstRow=queueBefore[0],secondRow=queueBefore[1];
 const beforeTurns=[
  Object.getOwnPropertyDescriptor(firstRow,'turnsRemaining'),
  Object.getOwnPropertyDescriptor(secondRow,'turnsRemaining')
 ];
 const tickCombatants=[owner,firstTarget,secondTarget];
 const prepared=api.effects.preflightBlackSkyRainTick(owner,tickCombatants);
 assert.ok(prepared,'the complete two-target damage plan must preflight before writes');
 let tickFailure=null;
 try {
  api.effects.tickBlackSkyRainWhenDue(owner,tickCombatants,prepared);
 } catch(error) {
  tickFailure=error;
 }
 assert.ok(tickFailure,'the later target shield Proxy must reject the tick');
 assert.equal(injected,true,
  'the later target must fail during its actual shield commit, not preflight; failure='
    + JSON.stringify({
      code:tickFailure.code||null,
      reason:tickFailure.reason||null,
      field:tickFailure.field||null,
      message:tickFailure.message||String(tickFailure)
    }));
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'hp'),firstHp,
  'the earlier target HP damage rolls back when the later target rejects');
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'alive'),firstAlive);
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'hp'),secondHp);
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'shield'),secondShield);
 assert.deepEqual(Object.getOwnPropertyDescriptor(rawLayer,'remaining'),secondLayerRemaining,
  'the later target shield layer returns to its exact pre-tick balance');
 assert.strictEqual(Object.getOwnPropertyDescriptor(secondTarget,'radiantGuardShieldLayer').value,proxyLayer);
 assert.strictEqual(owner.blackSkyRainQueue,queueBefore,
  'the queue parent is not replaced when any target tick fails');
 assert.strictEqual(owner.blackSkyRainQueue[0],firstRow);
 assert.strictEqual(owner.blackSkyRainQueue[1],secondRow);
 assert.deepEqual([
  Object.getOwnPropertyDescriptor(firstRow,'turnsRemaining'),
  Object.getOwnPropertyDescriptor(secondRow,'turnsRemaining')
 ],beforeTurns,'neither caster-owned clock decrements on a failed multi-target tick');
}

// A first target's callback-capable Shield commit cannot publish drift
// into a later target's preflight state and then let that later target tick.
// Preserve the caller-published HP descriptor on the affected sibling while
// rolling back the first target's partial Shield/HP transaction and the queue.
{
 const owner=fighter({id:'black-sky-sibling-forward-owner',side:'ally',className:'Archer'});
 const firstTarget=fighter({id:'black-sky-sibling-forward-first',side:'enemy',className:'Paladin'});
 const secondTarget=fighter({id:'black-sky-sibling-forward-second',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,firstTarget,20,{turns:2,applyImmediately:false});
 api.effects.addRain(owner,secondTarget,20,{turns:2,applyImmediately:false});
 api.effects.applyRadiantGuardShield(firstTarget,{connectedHit:true});
 const rawLayer=firstTarget.radiantGuardShieldLayer;
 const layerParent=Object.getOwnPropertyDescriptor(firstTarget,'radiantGuardShieldLayer');
 const firstBefore={
  hp:Object.getOwnPropertyDescriptor(firstTarget,'hp'),
  alive:Object.getOwnPropertyDescriptor(firstTarget,'alive'),
  shield:Object.getOwnPropertyDescriptor(firstTarget,'shield'),
  remaining:Object.getOwnPropertyDescriptor(rawLayer,'remaining')
 };
 const secondBefore={
  hp:Object.getOwnPropertyDescriptor(secondTarget,'hp'),
  alive:Object.getOwnPropertyDescriptor(secondTarget,'alive'),
  shield:Object.getOwnPropertyDescriptor(secondTarget,'shield')
 };
 const queueBefore=owner.blackSkyRainQueue;
 const queueDescriptor=Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue');
 const firstRow=queueBefore[0],secondRow=queueBefore[1];
 const beforeTurns=[
  Object.getOwnPropertyDescriptor(firstRow,'turnsRemaining'),
  Object.getOwnPropertyDescriptor(secondRow,'turnsRemaining')
 ];
 let injected=false;
 let publishedHp=null;
 let publishedShield=null;
 const proxyLayer=new Proxy(rawLayer,{
  defineProperty(inner,key,descriptor){
   if(key==='remaining'&&!injected){
    injected=true;
    publishedHp={
     ...secondBefore.hp,
     value:secondBefore.hp.value-7
    };
    publishedShield={
     ...secondBefore.shield,
     value:secondBefore.shield.value+9
    };
    Reflect.defineProperty(secondTarget,'hp',publishedHp);
    Reflect.defineProperty(secondTarget,'shield',publishedShield);
   }
   return Reflect.defineProperty(inner,key,descriptor);
  }
 });
 Object.defineProperty(firstTarget,'radiantGuardShieldLayer',{...layerParent,value:proxyLayer});
 const combatants=[owner,firstTarget,secondTarget];
 const prepared=api.effects.preflightBlackSkyRainTick(owner,combatants);
 assert.ok(prepared,'the sibling target read-set is part of the complete Native preflight');
 let failure=null;
 try {
  api.effects.tickBlackSkyRainWhenDue(owner,combatants,prepared);
 } catch(error) {
  failure=error;
 }
 assert.ok(failure,'the first target Shield callback must reject sibling state drift');
 assert.equal(injected,true,'the callback must run inside the first target Shield commit');
 assert.equal(failure.code,'STRATEGY_DOT_OWNER_START_STATE_INVALID');
 assert.equal(failure.reason,'read_set_changed_after_preflight');
 assert.equal(failure.field,'hp');
 assert.deepEqual(
  failure.blackSkyRainTargetReadSetConflicts.map(conflict=>conflict.field),
  ['hp','shield'],
  'the abort receipt must capture every descriptor changed on the affected sibling'
 );
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'hp'),firstBefore.hp,
  'the first target HP write is rolled back after the sibling drift');
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'alive'),firstBefore.alive);
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'shield'),firstBefore.shield);
 assert.deepEqual(Object.getOwnPropertyDescriptor(rawLayer,'remaining'),firstBefore.remaining,
  'the first target Shield-layer decrement is rolled back');
 assert.strictEqual(Object.getOwnPropertyDescriptor(firstTarget,'radiantGuardShieldLayer').value,proxyLayer);
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'hp'),publishedHp,
  'the caller-published later-target HP descriptor is preserved exactly');
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'shield'),publishedShield,
  'a second caller-published descriptor on the same target is also preserved');
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'alive'),secondBefore.alive,
  'the later target receives no tick-generated life-state write after read-set drift');
 assert.strictEqual(owner.blackSkyRainQueue,queueBefore,
  'the owner queue is not published after sibling read-set drift');
 assert.deepEqual(Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue'),queueDescriptor);
 assert.strictEqual(owner.blackSkyRainQueue[0],firstRow);
 assert.strictEqual(owner.blackSkyRainQueue[1],secondRow);
 assert.deepEqual([
  Object.getOwnPropertyDescriptor(firstRow,'turnsRemaining'),
  Object.getOwnPropertyDescriptor(secondRow,'turnsRemaining')
 ],beforeTurns,'neither owner-start queue clock advances after the failed sibling transaction');
}

// The reverse direction is equally unsafe: after target 1 commits its tick,
// target 2's Shield callback must not overwrite the already committed target
// state. Roll back target 1's Veyra tick, but preserve the caller's independent
// HP publication; target 2 and both queue rows remain at their pre-tick state.
{
 const owner=fighter({id:'black-sky-sibling-reverse-owner',side:'ally',className:'Archer'});
 const firstTarget=fighter({id:'black-sky-sibling-reverse-first',side:'enemy',className:'Paladin'});
 const secondTarget=fighter({id:'black-sky-sibling-reverse-second',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,firstTarget,20,{turns:2,applyImmediately:false});
 api.effects.addRain(owner,secondTarget,20,{turns:2,applyImmediately:false});
 api.effects.applyRadiantGuardShield(secondTarget,{connectedHit:true});
 const rawLayer=secondTarget.radiantGuardShieldLayer;
 const layerParent=Object.getOwnPropertyDescriptor(secondTarget,'radiantGuardShieldLayer');
 const firstBefore={
  hp:Object.getOwnPropertyDescriptor(firstTarget,'hp'),
  alive:Object.getOwnPropertyDescriptor(firstTarget,'alive'),
  shield:Object.getOwnPropertyDescriptor(firstTarget,'shield')
 };
 const secondBefore={
  hp:Object.getOwnPropertyDescriptor(secondTarget,'hp'),
  alive:Object.getOwnPropertyDescriptor(secondTarget,'alive'),
  shield:Object.getOwnPropertyDescriptor(secondTarget,'shield'),
  remaining:Object.getOwnPropertyDescriptor(rawLayer,'remaining')
 };
 const queueBefore=owner.blackSkyRainQueue;
 const queueDescriptor=Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue');
 const firstRow=queueBefore[0],secondRow=queueBefore[1];
 const beforeTurns=[
  Object.getOwnPropertyDescriptor(firstRow,'turnsRemaining'),
  Object.getOwnPropertyDescriptor(secondRow,'turnsRemaining')
 ];
 let injected=false;
 let publishedHp=null;
 const proxyLayer=new Proxy(rawLayer,{
  defineProperty(inner,key,descriptor){
   if(key==='remaining'&&!injected){
    injected=true;
    publishedHp={
     ...firstBefore.hp,
     value:firstBefore.hp.value-7
    };
    Reflect.defineProperty(firstTarget,'hp',publishedHp);
   }
   return Reflect.defineProperty(inner,key,descriptor);
  }
 });
 Object.defineProperty(secondTarget,'radiantGuardShieldLayer',{...layerParent,value:proxyLayer});
 const combatants=[owner,firstTarget,secondTarget];
 const prepared=api.effects.preflightBlackSkyRainTick(owner,combatants);
 assert.ok(prepared,'both target snapshots must be bound before the first tick');
 let failure=null;
 try {
  api.effects.tickBlackSkyRainWhenDue(owner,combatants,prepared);
 } catch(error) {
  failure=error;
 }
 assert.ok(failure,'the second target Shield callback must reject a prior-target mutation');
 assert.equal(injected,true,'the callback must run during the second target Shield commit');
 assert.equal(failure.code,'STRATEGY_DOT_OWNER_START_STATE_INVALID');
 assert.equal(failure.reason,'read_set_changed_after_preflight');
 assert.equal(failure.field,'hp');
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'hp'),publishedHp,
  'the first target rollback preserves the exact caller-published HP descriptor');
 assert.notEqual(publishedHp.value,firstBefore.hp.value-20,
  'the preserved caller value is independent of the first target tick damage');
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'alive'),firstBefore.alive);
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'shield'),firstBefore.shield,
  'the first target Shield/HP transaction is rolled back except for the caller-owned HP publication');
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'hp'),secondBefore.hp,
  'the later target HP is unchanged because its own damage did not commit');
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'alive'),secondBefore.alive);
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'shield'),secondBefore.shield);
 assert.deepEqual(Object.getOwnPropertyDescriptor(rawLayer,'remaining'),secondBefore.remaining,
  'the second target Shield-layer decrement is rolled back');
 assert.strictEqual(Object.getOwnPropertyDescriptor(secondTarget,'radiantGuardShieldLayer').value,proxyLayer);
 assert.strictEqual(owner.blackSkyRainQueue,queueBefore);
 assert.deepEqual(Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue'),queueDescriptor);
 assert.strictEqual(owner.blackSkyRainQueue[0],firstRow);
 assert.strictEqual(owner.blackSkyRainQueue[1],secondRow);
 assert.deepEqual([
  Object.getOwnPropertyDescriptor(firstRow,'turnsRemaining'),
  Object.getOwnPropertyDescriptor(secondRow,'turnsRemaining')
 ],beforeTurns,'the queue rows and both clocks remain unchanged on reverse sibling drift');
}

// The current target is not exempt from the callback read-set. A Shield
// layer Proxy can publish an unrelated owner-start root field on that same
// target after the shield write. Only the exact staged Shield descriptors are
// allowed to differ before HP/alive commit; the unrelated publication aborts.
{
 const owner=fighter({id:'black-sky-same-target-drift-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-same-target-drift-target',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,target,20,{turns:2,applyImmediately:false});
 api.effects.applyRadiantGuardShield(target,{connectedHit:true});
 Object.defineProperty(target,'burnActionPending',{
  value:false,writable:true,enumerable:true,configurable:true
 });
 const burnBefore=Object.getOwnPropertyDescriptor(target,'burnActionPending');
 const hpBefore=Object.getOwnPropertyDescriptor(target,'hp');
 const aliveBefore=Object.getOwnPropertyDescriptor(target,'alive');
 const shieldBefore=Object.getOwnPropertyDescriptor(target,'shield');
 const rawLayer=target.radiantGuardShieldLayer;
 const layerParent=Object.getOwnPropertyDescriptor(target,'radiantGuardShieldLayer');
 const remainingBefore=Object.getOwnPropertyDescriptor(rawLayer,'remaining');
 const queueBefore=owner.blackSkyRainQueue;
 const queueDescriptor=Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue');
 const row=queueBefore[0];
 const turnsBefore=Object.getOwnPropertyDescriptor(row,'turnsRemaining');
 let injected=false;
 let publishedBurn=null;
 const proxyLayer=new Proxy(rawLayer,{
  defineProperty(inner,key,descriptor){
   if(key==='remaining'&&!injected){
    injected=true;
    publishedBurn={...burnBefore,value:true};
    Reflect.defineProperty(target,'burnActionPending',publishedBurn);
   }
   return Reflect.defineProperty(inner,key,descriptor);
  }
 });
 Object.defineProperty(target,'radiantGuardShieldLayer',{...layerParent,value:proxyLayer});
 const combatants=[owner,target];
 const prepared=api.effects.preflightBlackSkyRainTick(owner,combatants);
 assert.ok(prepared);
 let failure=null;
 try {
  api.effects.tickBlackSkyRainWhenDue(owner,combatants,prepared);
 } catch(error) {
  failure=error;
 }
 assert.ok(failure,'same-target non-Shield read-set drift must reject the tick');
 assert.equal(injected,true,'the unrelated field is published from the current target Shield callback');
 assert.equal(failure.code,'STRATEGY_DOT_OWNER_START_STATE_INVALID');
 assert.equal(failure.reason,'read_set_changed_after_preflight');
 assert.equal(failure.field,'burnActionPending');
 assert.deepEqual(Object.getOwnPropertyDescriptor(target,'burnActionPending'),publishedBurn,
  'the caller-published burn latch remains visible after rollback');
 assert.deepEqual(Object.getOwnPropertyDescriptor(target,'hp'),hpBefore,
  'the owner-start HP mutation does not begin after unrelated same-target drift');
 assert.deepEqual(Object.getOwnPropertyDescriptor(target,'alive'),aliveBefore);
 assert.deepEqual(Object.getOwnPropertyDescriptor(target,'shield'),shieldBefore,
  'the committed Shield aggregate is rolled back');
 assert.deepEqual(Object.getOwnPropertyDescriptor(rawLayer,'remaining'),remainingBefore,
  'the Shield-layer decrement is rolled back');
 assert.strictEqual(Object.getOwnPropertyDescriptor(target,'radiantGuardShieldLayer').value,proxyLayer);
 assert.strictEqual(owner.blackSkyRainQueue,queueBefore);
 assert.deepEqual(Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue'),queueDescriptor);
 assert.strictEqual(owner.blackSkyRainQueue[0],row);
 assert.deepEqual(Object.getOwnPropertyDescriptor(row,'turnsRemaining'),turnsBefore);
}

// A nested Shield-layer descriptor is also a caller-owned conflict.
// The rollback path must restore VEYRA's earlier shield aggregate write while
// retaining the exact nested layer descriptor published by the later callback.
{
 const owner=fighter({id:'black-sky-sibling-layer-owner',side:'ally',className:'Archer'});
 const firstTarget=fighter({id:'black-sky-sibling-layer-first',side:'enemy',className:'Paladin'});
 const secondTarget=fighter({id:'black-sky-sibling-layer-second',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,firstTarget,20,{turns:2,applyImmediately:false});
 api.effects.addRain(owner,secondTarget,20,{turns:2,applyImmediately:false});
 api.effects.applyRadiantGuardShield(firstTarget,{connectedHit:true});
 api.effects.applyRadiantGuardShield(secondTarget,{connectedHit:true});
 const firstLayer=firstTarget.radiantGuardShieldLayer;
 const secondRawLayer=secondTarget.radiantGuardShieldLayer;
 const firstParent=Object.getOwnPropertyDescriptor(firstTarget,'radiantGuardShieldLayer');
 const secondParent=Object.getOwnPropertyDescriptor(secondTarget,'radiantGuardShieldLayer');
 const firstBefore={
  hp:Object.getOwnPropertyDescriptor(firstTarget,'hp'),
  alive:Object.getOwnPropertyDescriptor(firstTarget,'alive'),
  shield:Object.getOwnPropertyDescriptor(firstTarget,'shield'),
  remaining:Object.getOwnPropertyDescriptor(firstLayer,'remaining')
 };
 const secondBefore={
  hp:Object.getOwnPropertyDescriptor(secondTarget,'hp'),
  alive:Object.getOwnPropertyDescriptor(secondTarget,'alive'),
  shield:Object.getOwnPropertyDescriptor(secondTarget,'shield'),
  remaining:Object.getOwnPropertyDescriptor(secondRawLayer,'remaining')
 };
 const queueBefore=owner.blackSkyRainQueue;
 const firstRow=queueBefore[0],secondRow=queueBefore[1];
 const beforeTurns=[
  Object.getOwnPropertyDescriptor(firstRow,'turnsRemaining'),
  Object.getOwnPropertyDescriptor(secondRow,'turnsRemaining')
 ];
 let injected=false;
 let publishedRemaining=null;
 const proxyLayer=new Proxy(secondRawLayer,{
  defineProperty(inner,key,descriptor){
   if(key==='remaining'&&!injected){
    injected=true;
    publishedRemaining={
     ...firstBefore.remaining,
     value:firstBefore.remaining.value-7
    };
    Reflect.defineProperty(firstLayer,'remaining',publishedRemaining);
   }
   return Reflect.defineProperty(inner,key,descriptor);
  }
 });
 Object.defineProperty(secondTarget,'radiantGuardShieldLayer',{...secondParent,value:proxyLayer});
 assert.strictEqual(Object.getOwnPropertyDescriptor(firstTarget,'radiantGuardShieldLayer').value,firstParent.value);
 const combatants=[owner,firstTarget,secondTarget];
 const prepared=api.effects.preflightBlackSkyRainTick(owner,combatants);
 assert.ok(prepared);
 let failure=null;
 try {
  api.effects.tickBlackSkyRainWhenDue(owner,combatants,prepared);
 } catch(error) {
  failure=error;
 }
 assert.ok(failure,'a nested sibling Shield-layer write must abort the full tick');
 assert.equal(injected,true);
 assert.equal(failure.code,'STRATEGY_DOT_OWNER_START_STATE_INVALID');
 assert.equal(failure.reason,'read_set_changed_after_preflight');
 assert.equal(failure.field,'radiantGuardShieldLayer.remaining');
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'hp'),firstBefore.hp);
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'alive'),firstBefore.alive);
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'shield'),firstBefore.shield,
  'the earlier target shield aggregate returns to its pre-tick value');
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstLayer,'remaining'),publishedRemaining,
  'the caller-published nested descriptor survives exact rollback verification');
 assert.strictEqual(Object.getOwnPropertyDescriptor(firstTarget,'radiantGuardShieldLayer').value,firstParent.value);
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'hp'),secondBefore.hp);
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'alive'),secondBefore.alive);
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'shield'),secondBefore.shield);
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondRawLayer,'remaining'),secondBefore.remaining);
 assert.strictEqual(Object.getOwnPropertyDescriptor(secondTarget,'radiantGuardShieldLayer').value,proxyLayer);
 assert.strictEqual(owner.blackSkyRainQueue,queueBefore);
 assert.strictEqual(owner.blackSkyRainQueue[0],firstRow);
 assert.strictEqual(owner.blackSkyRainQueue[1],secondRow);
 assert.deepEqual([
  Object.getOwnPropertyDescriptor(firstRow,'turnsRemaining'),
  Object.getOwnPropertyDescriptor(secondRow,'turnsRemaining')
 ],beforeTurns);
}

// A single Shield callback may publish several caller-owned descriptors
// on an already-committed sibling. Rollback must preserve the entire conflict
// set, not just whichever descriptor is reported first.
{
 const owner=fighter({id:'black-sky-multi-conflict-owner',side:'ally',className:'Archer'});
 const firstTarget=fighter({id:'black-sky-multi-conflict-first',side:'enemy',className:'Paladin'});
 const secondTarget=fighter({id:'black-sky-multi-conflict-second',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,firstTarget,20,{turns:2,applyImmediately:false});
 api.effects.addRain(owner,secondTarget,20,{turns:2,applyImmediately:false});
 api.effects.applyRadiantGuardShield(firstTarget,{connectedHit:true});
 api.effects.applyRadiantGuardShield(secondTarget,{connectedHit:true});
 const firstLayer=firstTarget.radiantGuardShieldLayer;
 const secondRawLayer=secondTarget.radiantGuardShieldLayer;
 const firstParent=Object.getOwnPropertyDescriptor(firstTarget,'radiantGuardShieldLayer');
 const secondParent=Object.getOwnPropertyDescriptor(secondTarget,'radiantGuardShieldLayer');
 const firstBefore={
  alive:Object.getOwnPropertyDescriptor(firstTarget,'alive'),
  remaining:Object.getOwnPropertyDescriptor(firstLayer,'remaining')
 };
 const secondBefore={
  hp:Object.getOwnPropertyDescriptor(secondTarget,'hp'),
  alive:Object.getOwnPropertyDescriptor(secondTarget,'alive'),
  shield:Object.getOwnPropertyDescriptor(secondTarget,'shield'),
  remaining:Object.getOwnPropertyDescriptor(secondRawLayer,'remaining')
 };
 const queueBefore=owner.blackSkyRainQueue;
 const rows=[queueBefore[0],queueBefore[1]];
 const turnsBefore=rows.map(row=>Object.getOwnPropertyDescriptor(row,'turnsRemaining'));
 let injected=false;
 let publishedHp=null;
 let publishedShield=null;
 const proxyLayer=new Proxy(secondRawLayer,{
  defineProperty(inner,key,descriptor){
   if(key==='remaining'&&!injected){
    injected=true;
    const currentHp=Reflect.getOwnPropertyDescriptor(firstTarget,'hp');
    const currentShield=Reflect.getOwnPropertyDescriptor(firstTarget,'shield');
    publishedHp={...currentHp,value:currentHp.value+7};
    publishedShield={...currentShield,value:currentShield.value+11};
    Reflect.defineProperty(firstTarget,'hp',publishedHp);
    Reflect.defineProperty(firstTarget,'shield',publishedShield);
   }
   return Reflect.defineProperty(inner,key,descriptor);
  }
 });
 Object.defineProperty(secondTarget,'radiantGuardShieldLayer',{...secondParent,value:proxyLayer});
 const combatants=[owner,firstTarget,secondTarget];
 const prepared=api.effects.preflightBlackSkyRainTick(owner,combatants);
 assert.ok(prepared);
 let failure=null;
 try {
  api.effects.tickBlackSkyRainWhenDue(owner,combatants,prepared);
 } catch(error) {
  failure=error;
 }
 assert.ok(failure,'a two-field sibling publication must abort the full Rain transaction');
 assert.equal(injected,true);
 assert.equal(failure.code,'STRATEGY_DOT_OWNER_START_STATE_INVALID');
 assert.equal(failure.reason,'read_set_changed_after_preflight');
 const conflictFields=(failure.blackSkyRainTargetReadSetConflicts||[])
  .filter(row=>row.targetPlanIndex===0)
  .map(row=>row.field).sort();
 assert.deepEqual(conflictFields,['hp','shield'],
  'the failure receipt retains every caller-published descriptor on the affected sibling');
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'hp'),publishedHp,
  'rollback preserves the caller-published HP descriptor');
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'shield'),publishedShield,
  'rollback also preserves the caller-published Shield descriptor');
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstTarget,'alive'),firstBefore.alive,
  'the unrelated Veyra-owned life-state remains at its pre-tick value');
 assert.deepEqual(Object.getOwnPropertyDescriptor(firstLayer,'remaining'),firstBefore.remaining,
  'the earlier Veyra-owned nested Shield decrement is rolled back');
 assert.strictEqual(Object.getOwnPropertyDescriptor(firstTarget,'radiantGuardShieldLayer').value,firstParent.value);
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'hp'),secondBefore.hp);
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'alive'),secondBefore.alive);
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondTarget,'shield'),secondBefore.shield);
 assert.deepEqual(Object.getOwnPropertyDescriptor(secondRawLayer,'remaining'),secondBefore.remaining);
 assert.strictEqual(Object.getOwnPropertyDescriptor(secondTarget,'radiantGuardShieldLayer').value,proxyLayer);
 assert.strictEqual(owner.blackSkyRainQueue,queueBefore);
 assert.strictEqual(owner.blackSkyRainQueue[0],rows[0]);
 assert.strictEqual(owner.blackSkyRainQueue[1],rows[1]);
 assert.deepEqual(rows.map(row=>Object.getOwnPropertyDescriptor(row,'turnsRemaining')),turnsBefore);
}

// Queue-row accessors are rejected from own descriptors before any target
// damage. Neither direct helper callers nor Native owner-start preflight may
// invoke a caller-controlled damage/turn getter.
{
 const owner=fighter({id:'black-sky-accessor-queue-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-accessor-queue-target',side:'enemy',className:'Paladin'});
 let getterCalls=0;
 // Start with an Engine-branded owner, queue and row. Then corrupt only one
 // own-data field so inspection reaches the accessor check instead of the
 // earlier untrusted-queue capability boundary.
 api.effects.addRain(owner,target,10,{turns:2,applyImmediately:false});
 const row=owner.blackSkyRainQueue[0];
 Object.defineProperty(row,'damage',{
  enumerable:true,configurable:true,
  get(){getterCalls+=1;return 10;}
 });
 const queue=owner.blackSkyRainQueue;
 const queueDescriptor=Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue');
 const targetHp=Object.getOwnPropertyDescriptor(target,'hp');
 assert.throws(()=>api.effects.tickBlackSkyRainWhenDue(owner,[target]),error=>
  error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
    && error.field==='blackSkyRainQueue[0].damage');
 assert.equal(getterCalls,0,'direct tick validation must not invoke queue-row accessors');
 assert.deepEqual(Object.getOwnPropertyDescriptor(target,'hp'),targetHp);
 assert.strictEqual(owner.blackSkyRainQueue,queue);
 assert.deepEqual(Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue'),queueDescriptor);
 assert.throws(()=>api.nativeTurnPreparation.createNativeTurnLifecycle()
  .prepareActorTurn([owner,target],owner.id),error=>
   error?.code==='NATIVE_TURN_BLACK_SKY_INPUT_INVALID'
    && error.field==='blackSkyRainQueue[0].damage');
 assert.equal(getterCalls,0,'Native owner-start queue snapshot must not invoke queue-row accessors');
 assert.deepEqual(Object.getOwnPropertyDescriptor(target,'hp'),targetHp);
 assert.strictEqual(owner.blackSkyRainQueue,queue);
}

// Engine preview cloning must carry the exact existing owner/queue/row
// capabilities forward. It must not drop a valid delayed-rain transaction or
// manufacture ownership for a caller-replaced queue.
{
 const owner=fighter({id:'black-sky-cloned-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-cloned-target',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,target,8,{turns:2,applyImmediately:false});
 const cloned=api.effects.cloneCombatantsPreservingExistingOwnership([owner,target]);
 assert.ok(Array.isArray(cloned));
 const snapshot=api.effects.inspectBlackSkyRainQueue(cloned[0]);
 assert.equal(snapshot.rows.length,1);
 const plan=api.effects.preflightBlackSkyRainTick(cloned[0],cloned);
 const events=api.effects.tickBlackSkyRainWhenDue(cloned[0],cloned,plan);
 assert.equal(events.length,1);
 assert.equal(events[0].input,8);
 assert.equal(cloned[0].blackSkyRainQueue[0].turnsRemaining,1);
}

// The exported queue inspector is a capability snapshot. Freeze nested
// descriptor objects as well as its outer records so a caller cannot rewrite
// the expected read-set and then present the weakened snapshot to preflight.
{
 const owner=fighter({id:'black-sky-frozen-snapshot-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-frozen-snapshot-target',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,target,8,{turns:2,applyImmediately:false});
 const snapshot=api.effects.inspectBlackSkyRainQueue(owner);
 const row=snapshot.rows[0];
 assert.throws(()=>{snapshot.ownerDescriptor.value=[];},TypeError);
 assert.throws(()=>{snapshot.lengthDescriptor.value=0;},TypeError);
 assert.throws(()=>{row.slotDescriptor.value={};},TypeError);
 assert.throws(()=>{row.descriptors.damage.value=999;},TypeError);
 assert.throws(()=>{row.values.damage=999;},TypeError);
 const combatants=[owner,target];
 const prepared=api.effects.preflightBlackSkyRainTick(owner,combatants,snapshot);
 const events=api.effects.tickBlackSkyRainWhenDue(owner,combatants,prepared);
 assert.equal(events.length,1);
 assert.equal(events[0].input,8,
  'the one-use plan must retain the original immutable row snapshot value');
 assert.equal(owner.blackSkyRainQueue[0].turnsRemaining,1);
}

// A queue destination that cannot be committed is rejected before damage.
{
 const owner=fighter({id:'black-sky-nonwritable-queue-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-nonwritable-queue-target',side:'enemy',className:'Paladin'});
 Object.defineProperty(owner,'blackSkyRainQueue',{
  value:undefined,writable:false,enumerable:true,configurable:false
 });
 const hpBefore=target.hp;
 assert.throws(()=>api.effects.addRain(owner,target,25),error=>
  error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
    && error.reason==='owner_not_writable');
 assert.equal(target.hp,hpBefore,
  'a non-writable queue destination must be rejected before target HP mutation');
 assert.equal(owner.blackSkyRainQueue,undefined);
}

// A present own queue slot must contain an array. Do not silently replace a
// corrupt scalar/object queue after immediate damage; retain both the invalid
// source value and target state when the transaction is rejected.
{
 const owner=fighter({id:'black-sky-malformed-queue-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-malformed-queue-target',side:'enemy',className:'Paladin'});
 const malformedQueue={unexpected:'restored-corrupt-state'};
 Object.defineProperty(owner,'blackSkyRainQueue',{
  value:malformedQueue,writable:true,enumerable:true,configurable:true
 });
 const hpBefore=target.hp;
 const queueDescriptor=Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue');
 assert.throws(()=>api.effects.addRain(owner,target,25),error=>
  error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
    && error.reason==='queue_shape_invalid');
 assert.equal(target.hp,hpBefore,
  'a present non-array Rain queue must be rejected before target HP mutation');
 assert.deepEqual(Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue'),queueDescriptor,
  'a malformed own queue destination must remain unchanged after rejection');
 assert.strictEqual(owner.blackSkyRainQueue,malformedQueue);
}

// An inherited queue destination is rejected before the getter can run.
{
 const owner=fighter({id:'black-sky-inherited-queue-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-inherited-queue-target',side:'enemy',className:'Paladin'});
 delete owner.blackSkyRainQueue;
 let inheritedGetterCalls=0;
 const originalDescriptor=Object.getOwnPropertyDescriptor(Object.prototype,'blackSkyRainQueue');
 Object.defineProperty(Object.prototype,'blackSkyRainQueue',{
  configurable:true,
  get(){inheritedGetterCalls+=1;return [];}
 });
 try {
  const hpBefore=target.hp;
  assert.throws(()=>api.effects.addRain(owner,target,25),error=>
   error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
     && error.reason==='owner_inherited_or_uninspectable');
  assert.equal(inheritedGetterCalls,0);
  assert.equal(target.hp,hpBefore,
   'an inherited queue destination must be rejected before target HP mutation');
 } finally {
  if(originalDescriptor)Object.defineProperty(Object.prototype,'blackSkyRainQueue',originalDescriptor);
  else delete Object.prototype.blackSkyRainQueue;
 }
}

// A Proxy wrapper around a genuine Engine-issued row is not itself
// Engine-owned. Its mutate-then-throw defineProperty trap must never run.
{
 const owner=fighter({id:'black-sky-proxy-row-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-proxy-row-target',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,target,7,{turns:1,applyImmediately:false});
 const originalQueue=owner.blackSkyRainQueue;
 const originalRow=originalQueue[0];
 const beforeRowDescriptors=Object.getOwnPropertyDescriptors(originalRow);
 let definePropertyCalls=0;
 const proxyRow=new Proxy(originalRow,{
  defineProperty(inner,key,descriptor){
   definePropertyCalls+=1;
   Reflect.defineProperty(inner,key,descriptor);
   throw new Error('caller Proxy mutate-then-throw trap must not execute');
  }
 });
 originalQueue[0]=proxyRow;
 const beforeProxyTargetDescriptors=Object.getOwnPropertyDescriptors(originalRow);
 const hpBefore=target.hp;
 const shieldBefore=target.shield;
 const result=api.effects.addRain(owner,target,25);
 assert.equal(result.refreshed,true,
  'a caller-owned Proxy row is refreshed through a staged replacement');
 assert.equal(definePropertyCalls,0,
  'an untrusted Proxy row is never passed to defineProperty');
 assert.notStrictEqual(owner.blackSkyRainQueue,originalQueue,
  'a caller-owned Proxy row is replaced only in the staged queue');
 assert.strictEqual(originalQueue[0],proxyRow,
  'the prior queue array and Proxy row remain unchanged');
 assert.notStrictEqual(owner.blackSkyRainQueue[0],proxyRow,
  'the committed queue contains a fresh module-issued row');
 assert.deepEqual(Object.getOwnPropertyDescriptors(originalRow),beforeProxyTargetDescriptors,
  'the Proxy backing row descriptor graph remains unchanged');
 assert.deepEqual(beforeRowDescriptors,beforeProxyTargetDescriptors);
 assert.equal(target.hp<hpBefore,true,
  'the successful staged refresh applies the immediate damage');
 assert.equal(target.shield,shieldBefore,
  'the refresh does not change shield state when no shield is present');
}

// The shared applyDamage own-data preflight must block the callback that
// could invalidate a previously captured Rain queue destination. This goes
// through addRain() itself: a hostile HP accessor would make the owner queue
// permanently non-writable after queue preflight, while allowing HP writes.
// The integrated Engine guard must reject the descriptor before that getter
// can run, and a failed refresh must restore the exact pre-existing row.
{
 const owner=fighter({id:'black-sky-hp-accessor-queue-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-hp-accessor-queue-target',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,target,7,{turns:1,applyImmediately:false});
 const queue=owner.blackSkyRainQueue;
 const queueDescriptor=Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue');
 const priorRow=queue[0];
 const priorRowDescriptors=Object.getOwnPropertyDescriptors(priorRow);
 let hpStore=Object.getOwnPropertyDescriptor(target,'hp').value;
 const beforeState={hp:hpStore,alive:target.alive,shield:target.shield};
 let hpGetterCalls=0;
 Object.defineProperty(target,'hp',{
  configurable:true,enumerable:true,
  get(){
   hpGetterCalls+=1;
   Object.defineProperty(owner,'blackSkyRainQueue',{
    ...queueDescriptor,writable:false,configurable:false
   });
   return hpStore;
  },
  set(value){hpStore=value;}
 });
 const hpAccessorDescriptor=Object.getOwnPropertyDescriptor(target,'hp');
 assert.throws(()=>api.effects.addRain(owner,target,25,{turns:2}),error=>
  error?.code==='STRATEGY_DAMAGE_COMMIT_STATE_INVALID'
    && error.field==='hp' && error.reason==='accessor',
 'the shared damage preflight must reject the HP accessor before it can invalidate the Rain queue');
 assert.equal(hpGetterCalls,0,
  'addRain must not invoke a target HP getter after capturing its owner queue destination');
 assert.equal(hpStore,beforeState.hp,
  'rejected Rain refresh must not write target HP');
 assert.equal(target.alive,beforeState.alive);
 assert.equal(target.shield,beforeState.shield);
 assert.strictEqual(owner.blackSkyRainQueue,queue,
  'rejected Rain refresh must retain the original queue object');
 assert.deepEqual(Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue'),queueDescriptor,
  'rejected Rain refresh must preserve the exact writable owner destination');
 assert.strictEqual(owner.blackSkyRainQueue[0],priorRow,
  'rejected Rain refresh must retain the original Engine-issued row identity');
 assert.deepEqual(Object.getOwnPropertyDescriptors(priorRow),priorRowDescriptors,
  'rejected Rain refresh must restore every row descriptor before returning');
 assert.deepEqual(Object.getOwnPropertyDescriptor(target,'hp'),hpAccessorDescriptor,
  'rejected Rain refresh must preserve the callback-bearing HP accessor descriptor');
}

// A restored queue-row Proxy can mutate the owner's queue descriptor from
// getPrototypeOf. Revalidate after all row reflection, before staged refresh
// or any target damage.
{
 const owner=fighter({id:'black-sky-row-reflection-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-row-reflection-target',side:'enemy',className:'Paladin'});
 const queue=owner.blackSkyRainQueue;
 const queueDescriptor=Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue');
 const rowTarget={targetId:'unrelated-existing-target',damage:7,turnsRemaining:1,poisonedMultiplier:1.5};
 let prototypeCalls=0;
 const proxyRow=new Proxy(rowTarget,{
  getPrototypeOf(inner){
   prototypeCalls+=1;
   Object.defineProperty(owner,'blackSkyRainQueue',{
    ...queueDescriptor,writable:false,configurable:false
   });
   return Object.prototype;
  }
 });
 queue[0]=proxyRow;
 const hpBefore=target.hp;
 const shieldBefore=target.shield;
 assert.throws(()=>api.effects.addRain(owner,target,25),error=>
  error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
    && error.reason==='owner_destination_changed',
  'a queue-row getPrototypeOf trap must be detected before target damage');
 assert.equal(prototypeCalls,1);
 assert.equal(target.hp,hpBefore);
 assert.equal(target.shield,shieldBefore);
 assert.strictEqual(owner.blackSkyRainQueue,queue);
 assert.strictEqual(queue[0],proxyRow);
 assert.equal(Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue').writable,false);
}

// A nested shield-layer descriptor trap runs inside inspectShieldLedger after
// queue preparation. The final pre-mutation guard must detect it before the
// shield allocation or HP transaction can commit.
{
 const owner=fighter({id:'black-sky-ledger-reflection-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-ledger-reflection-target',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,target,7,{turns:1,applyImmediately:false});
 const queue=owner.blackSkyRainQueue;
 const queueDescriptor=Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue');
 const priorRow=queue[0];
 const priorRowDescriptors=Object.getOwnPropertyDescriptors(priorRow);
 const layer={remaining:10,capacity:10,turnsRemaining:2};
 let remainingDescriptorCalls=0;
 const proxyLayer=new Proxy(layer,{
  getOwnPropertyDescriptor(inner,key){
   if(key==='remaining'){
    remainingDescriptorCalls+=1;
    Object.defineProperty(owner,'blackSkyRainQueue',{
     ...queueDescriptor,writable:false,configurable:false
    });
   }
   return Reflect.getOwnPropertyDescriptor(inner,key);
  }
 });
 target.shield=10;
 target.oathShieldLayer=proxyLayer;
 const hpBefore=target.hp;
 const shieldBefore=target.shield;
 assert.throws(()=>api.effects.addRain(owner,target,25,{turns:2}),error=>
  error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
    && error.reason==='owner_destination_changed',
  'a nested shield-layer descriptor trap must invalidate the queue transaction before damage');
 assert.equal(remainingDescriptorCalls>=1,true);
 assert.equal(target.hp,hpBefore);
 assert.equal(target.shield,shieldBefore);
 assert.strictEqual(owner.blackSkyRainQueue,queue);
 assert.strictEqual(owner.blackSkyRainQueue[0],priorRow);
 assert.deepEqual(Object.getOwnPropertyDescriptors(priorRow),priorRowDescriptors,
  'a failed nested-ledger preflight restores the staged prior-row refresh');
}

// A nested layer Proxy can also change the queue during its descriptor commit,
// after the pre-mutation guard. The shield writer must invoke the guard after
// its own verified write phase and roll back the full shield write set.
{
 const owner=fighter({id:'black-sky-ledger-write-owner',side:'ally',className:'Archer'});
 const target=fighter({id:'black-sky-ledger-write-target',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,target,7,{turns:1,applyImmediately:false});
 const queue=owner.blackSkyRainQueue;
 const queueDescriptor=Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue');
 const priorRow=queue[0];
 const priorRowDescriptors=Object.getOwnPropertyDescriptors(priorRow);
 const layer={remaining:10,capacity:10,turnsRemaining:2};
 let sealed=false;
 const proxyLayer=new Proxy(layer,{
  defineProperty(inner,key,descriptor){
   if(key==='remaining'&&!sealed){
    sealed=true;
    Object.defineProperty(owner,'blackSkyRainQueue',{
     ...queueDescriptor,writable:false,configurable:false
    });
   }
   return Reflect.defineProperty(inner,key,descriptor);
  }
 });
 target.shield=10;
 target.oathShieldLayer=proxyLayer;
 const hpBefore=target.hp;
 const shieldBefore=target.shield;
 const layerRemainingBefore=layer.remaining;
 assert.throws(()=>api.effects.addRain(owner,target,25,{turns:2}),error=>
  error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
    && error.reason==='owner_destination_changed',
  'a layer write trap must be caught by the post-shield transaction guard');
 assert.equal(sealed,true);
 assert.equal(target.hp,hpBefore);
 assert.equal(target.shield,shieldBefore,
  'a failed post-shield guard rolls back aggregate shield consumption');
 assert.equal(layer.remaining,layerRemainingBefore,
  'a failed post-shield guard rolls back the nested source write');
 assert.strictEqual(owner.blackSkyRainQueue,queue);
 assert.strictEqual(owner.blackSkyRainQueue[0],priorRow);
 assert.deepEqual(Object.getOwnPropertyDescriptors(priorRow),priorRowDescriptors,
  'a failed post-shield guard restores the staged prior-row refresh');
}

function cast(rig,seed){
 const [owner,...enemies]=rig;
 const result=api.engine.resolveAttack({attacker:owner,defender:enemies[0],skill:{name:SKILL},
  eventKey:'r536-black-sky-'+seed,rng:new api.triggers.RandomStream(seed),
  resourceTransition:positiveEnvelope.resourceTransition,riderOutcomes:{},
  procConfig:positiveEnvelope.procConfig,combatants:rig});
 return {owner,enemies,result,rainEvents:result.riderEvents.filter(e=>e.effect==='black_sky_rain')};
}
const rig=makeRosterWithOwner();
rig[1].poisoned=true;
delete rig[1].poisonTurns; // legacy boolean-only status is explicit, but has no DOT clock
const firstCast=cast(rig,53620);
assert.equal(firstCast.result.damage.evasion.triggered,false);
assert.ok(firstCast.result.damage.target.dealt>0);
assert.equal(firstCast.owner.resource,25);
assert.equal(firstCast.rainEvents.length,5);
const baseRain=firstCast.result.damage.stages.preCritTarget*0.10;
assert.ok(baseRain>0);
assert.equal(firstCast.owner.blackSkyRainQueue.length,5);
assert.deepEqual(firstCast.owner.blackSkyRainQueue.map(x=>x.targetId).sort(),firstCast.enemies.map(x=>x.id).sort());
for(const enemy of firstCast.enemies){
 const event=firstCast.rainEvents.find(x=>String(x.targetId)===String(enemy.id));
 const queue=firstCast.owner.blackSkyRainQueue.find(x=>x.targetId===enemy.id);
 assert.ok(event);assert.ok(queue);
 assert.equal(event.rainDamage,baseRain);
 assert.equal(event.turns,2);
 assert.equal(event.queued,true);
 assert.equal(queue.damage,baseRain);
 assert.equal(queue.turnsRemaining,2);
 assert.equal(queue.poisonedMultiplier,1.5);
 assert.equal(event.immediate.input,baseRain*(enemy.id==='enemy-1'?1.5:1));
}

// Recasting on the same five targets refreshes one queued entry per target
// instead of duplicating the caster's target queue.
const secondCast=cast(rig,53621);
assert.equal(secondCast.owner.blackSkyRainQueue.length,5);
assert.ok(secondCast.rainEvents.every(x=>x.refreshed===true));
assert.ok(secondCast.owner.blackSkyRainQueue.every(x=>x.turnsRemaining===2));

// Poison is read at tick time, not frozen into the stored base damage:
// enemy-1 is cleansed after cast; enemy-2 becomes poisoned after cast.
rig[1].poisoned=false;
rig[2].poisonTurns=3;
rig[2].poisoned=true;
const lifecycle=api.nativeTurnPreparation.createNativeTurnLifecycle();
const firstStart=lifecycle.prepareActorTurn(rig,firstCast.owner.id);
assert.ok(firstStart.statusPhaseOrder.includes('black_sky_rain_tick'));
const firstTicks=firstStart.events.filter(x=>x.phase==='black_sky_rain_tick');
assert.equal(firstTicks.length,5);
for(const event of firstTicks){
 const queue=firstCast.owner.blackSkyRainQueue.find(x=>x.targetId===event.targetId);
 assert.ok(queue);
 assert.equal(event.input,queue.damage*(event.targetId==='enemy-2'?1.5:1));
 assert.equal(event.turnsRemaining,1);
 assert.equal(queue.turnsRemaining,1);
}
firstCast.owner.dotOwnerStartTicksApplied=true;
lifecycle.finalizeActorTurn(rig,firstCast.owner.id);
firstCast.owner.dotOwnerStartTicksApplied=false;
// Reverse the poison condition before the second owner-start tick.
rig[1].poisonTurns=2;
rig[1].poisoned=true;
rig[2].poisonTurns=0;
rig[2].poisoned=false;
const secondStart=lifecycle.prepareActorTurn(rig,firstCast.owner.id);
assert.ok(secondStart.statusPhaseOrder.includes('black_sky_rain_tick'));
const secondTicks=secondStart.events.filter(x=>x.phase==='black_sky_rain_tick');
assert.equal(secondTicks.length,5);
for(const event of secondTicks){
 const expected=event.targetId==='enemy-1'?1.5:1;
 assert.equal(event.input,baseRain*expected);
}
assert.equal(firstCast.owner.blackSkyRainQueue.length,0);
firstCast.owner.dotOwnerStartTicksApplied=true;
lifecycle.finalizeActorTurn(rig,firstCast.owner.id);

// Native owner-start preflight rejects queue/DOT overlaps and does not silently
// expire rain for defeated or missing target identities.
function makeQueuedOwner(target){
 const owner=fighter({id:'queued-owner',side:'ally',className:'Archer'});
 api.effects.addRain(owner,target,10,{turns:2,applyImmediately:false});
 return owner;
}
const overlapTarget=fighter({id:'live-enemy',side:'enemy',className:'Paladin'});
const overlapOwner=makeQueuedOwner(overlapTarget);
overlapOwner.poisonTurns=1;
assert.throws(()=>api.nativeTurnPreparation.createNativeTurnLifecycle().prepareActorTurn([overlapOwner,overlapTarget],overlapOwner.id),
 error=>error.code==='NATIVE_TURN_OWNER_PHASE_ORDER_UNRESOLVED');
const deadTarget=fighter({id:'dead-enemy',side:'enemy',className:'Paladin',hp:0});
deadTarget.alive=false;
const deadOwner=makeQueuedOwner(deadTarget);
assert.throws(()=>api.nativeTurnPreparation.createNativeTurnLifecycle().prepareActorTurn([deadOwner,deadTarget],deadOwner.id),
 error=>error.code==='NATIVE_TURN_BLACK_SKY_TARGET_UNRESOLVED');
const missingTarget=fighter({id:'missing-enemy',side:'enemy',className:'Paladin'});
const missingOwner=makeQueuedOwner(missingTarget);
assert.throws(()=>api.nativeTurnPreparation.createNativeTurnLifecycle().prepareActorTurn([missingOwner],missingOwner.id),
 error=>error.code==='NATIVE_TURN_BLACK_SKY_TARGET_INVALID');
const initialConflictingTarget=fighter({id:'conflicting-enemy',side:'enemy',className:'Paladin'});
const conflictingOwner=makeQueuedOwner(initialConflictingTarget);
// Reuse the queue's target ID with a different roster object carrying a
// contradictory Poison alias; the Native preflight must reject that conflict.
const conflictingTarget=fighter({id:'conflicting-enemy',side:'enemy',className:'Paladin'});
conflictingTarget.poisonTurns=1;
conflictingTarget.poisoned=false;
assert.throws(()=>api.nativeTurnPreparation.createNativeTurnLifecycle().prepareActorTurn(
 [conflictingOwner,conflictingTarget],conflictingOwner.id),
 error=>error.code==='NATIVE_TURN_BLACK_SKY_INPUT_INVALID'
 && error.causeCode==='STRATEGY_POISON_STATUS_STATE_CONFLICT');

// Native Black Sky target shield/Revive inspection rejects untrusted data
// before a target accessor can run or owner-start damage/queue state can mutate.
function assertBlackSkyTargetShieldAccessor({ nested }) {
 const owner=fighter({id:'black-sky-accessor-owner',side:'ally',className:'Archer',resource:0});
 const target=fighter({id:'black-sky-accessor-target',side:'enemy',className:'Paladin',resource:25});
 api.effects.addRain(owner,target,10,{turns:2,applyImmediately:false});
 api.effects.applyRadiantGuardShield(target,{connectedHit:true});
 const originalHp=target.hp, originalQueue=structuredClone(owner.blackSkyRainQueue);
 const layer=target.radiantGuardShieldLayer;
 let getterCalls=0;
 if(nested){
  const originalRemaining=layer.remaining;
  Object.defineProperty(layer,'remaining',{configurable:true,enumerable:true,get(){getterCalls+=1;return originalRemaining;}});
 }else{
  Object.defineProperty(target,'shield',{configurable:true,enumerable:true,get(){getterCalls+=1;throw new Error('Black Sky target shield getter must not run');}});
 }
 const shieldDescriptor=Object.getOwnPropertyDescriptor(target,'shield');
 const remainingDescriptor=Object.getOwnPropertyDescriptor(layer,'remaining');
 assert.throws(()=>api.nativeTurnPreparation.createNativeTurnLifecycle()
  .prepareActorTurn([owner,target],owner.id),error=>{
   assert.equal(error.code,nested?'NATIVE_TURN_SHIELD_LAYER_UNRESOLVED':'NATIVE_TURN_BLACK_SKY_INPUT_INVALID');
   assert.equal(error.field,nested?'radiantGuardShieldLayer.remaining':'shield/reviveShield');
   return true;
  });
 assert.equal(getterCalls,0,'Black Sky must reject top-level and nested shield accessors without invoking them');
 assert.equal(target.hp,originalHp);
 assert.deepEqual(owner.blackSkyRainQueue,originalQueue);
 assert.deepEqual(Object.getOwnPropertyDescriptor(target,'shield'),shieldDescriptor);
 assert.deepEqual(Object.getOwnPropertyDescriptor(layer,'remaining'),remainingDescriptor);
}
assertBlackSkyTargetShieldAccessor({nested:false});
assertBlackSkyTargetShieldAccessor({nested:true});

// A target shield Proxy can republish owner identity after the complete
// rain/target preflight. The shared tick guard must detect that exact owner
// descriptor drift before damage or queue advancement, then roll back the
// shield transaction while preserving the callback's caller-owned identity.
{
 const owner=fighter({id:'black-sky-identity-owner',side:'ally',className:'Archer'});
 const first=fighter({id:'black-sky-identity-first',side:'enemy',className:'Paladin'});
 const second=fighter({id:'black-sky-identity-second',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,first,20,{turns:2,applyImmediately:false});
 api.effects.addRain(owner,second,20,{turns:2,applyImmediately:false});
 api.effects.applyRadiantGuardShield(first,{connectedHit:true});
 const rawLayer=first.radiantGuardShieldLayer;
 const layerParent=Object.getOwnPropertyDescriptor(first,'radiantGuardShieldLayer');
 const ownerIdBefore=Object.getOwnPropertyDescriptor(owner,'id');
 const queue=owner.blackSkyRainQueue;
 const queueDescriptor=Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue');
 const firstBefore={
  hp:Object.getOwnPropertyDescriptor(first,'hp'),
  alive:Object.getOwnPropertyDescriptor(first,'alive'),
  shield:Object.getOwnPropertyDescriptor(first,'shield'),
  remaining:Object.getOwnPropertyDescriptor(rawLayer,'remaining')
 };
 const secondHp=Object.getOwnPropertyDescriptor(second,'hp');
 let changed=false;
 const proxyLayer=new Proxy(rawLayer,{
  defineProperty(inner,key,descriptor){
   if(key==='remaining'&&!changed){
    changed=true;
    Reflect.defineProperty(owner,'id',{
     ...ownerIdBefore,value:'black-sky-identity-owner-republished'
    });
   }
   return Reflect.defineProperty(inner,key,descriptor);
  }
 });
 Object.defineProperty(first,'radiantGuardShieldLayer',{...layerParent,value:proxyLayer});
 const combatants=[owner,first,second];
 const prepared=api.effects.preflightBlackSkyRainTick(owner,combatants);
 assert.ok(prepared);
 assert.throws(()=>api.effects.tickBlackSkyRainWhenDue(owner,combatants,prepared),error=>
  error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
    && error.reason==='owner_identity_changed'
    && error.field==='id');
 assert.equal(changed,true,'the owner-ID mutation must run from a real shield-layer commit callback');
 assert.equal(owner.id,'black-sky-identity-owner-republished',
  'the tick rollback preserves the caller-published owner identity');
 assert.deepEqual(Object.getOwnPropertyDescriptor(first,'hp'),firstBefore.hp);
 assert.deepEqual(Object.getOwnPropertyDescriptor(first,'alive'),firstBefore.alive);
 assert.deepEqual(Object.getOwnPropertyDescriptor(first,'shield'),firstBefore.shield);
 assert.deepEqual(Object.getOwnPropertyDescriptor(rawLayer,'remaining'),firstBefore.remaining);
 assert.deepEqual(Object.getOwnPropertyDescriptor(second,'hp'),secondHp,
  'later roster targets are not damaged after owner identity drift');
 assert.strictEqual(owner.blackSkyRainQueue,queue);
 assert.deepEqual(Object.getOwnPropertyDescriptor(owner,'blackSkyRainQueue'),queueDescriptor);
 assert.deepEqual(owner.blackSkyRainQueue.map(row=>row.turnsRemaining),[2,2],
  'the owner queue clocks do not advance after the identity conflict');
}

// Same-ID replacement is still a roster membership change. A callback during
// the first target's shield transaction must not let the tick damage the old
// captured object after the live roster slot points at a replacement.
{
 const owner=fighter({id:'black-sky-roster-slot-owner',side:'ally',className:'Archer'});
 const first=fighter({id:'black-sky-roster-slot-first',side:'enemy',className:'Paladin'});
 const second=fighter({id:'black-sky-roster-slot-second',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,first,20,{turns:2,applyImmediately:false});
 api.effects.addRain(owner,second,20,{turns:2,applyImmediately:false});
 api.effects.applyRadiantGuardShield(first,{connectedHit:true});
 const rawLayer=first.radiantGuardShieldLayer;
 const layerParent=Object.getOwnPropertyDescriptor(first,'radiantGuardShieldLayer');
 const combatants=[owner,first,second];
 const replacement=fighter({id:second.id,side:'enemy',className:'Paladin'});
 const slotDescriptor=Object.getOwnPropertyDescriptor(combatants,'2');
 const queue=owner.blackSkyRainQueue;
 const firstHp=Object.getOwnPropertyDescriptor(first,'hp');
 const firstShield=Object.getOwnPropertyDescriptor(first,'shield');
 const firstRemaining=Object.getOwnPropertyDescriptor(rawLayer,'remaining');
 const secondHp=Object.getOwnPropertyDescriptor(second,'hp');
 let changed=false;
 const proxyLayer=new Proxy(rawLayer,{
  defineProperty(inner,key,descriptor){
   if(key==='remaining'&&!changed){
    changed=true;
    Reflect.defineProperty(combatants,'2',{...slotDescriptor,value:replacement});
   }
   return Reflect.defineProperty(inner,key,descriptor);
  }
 });
 Object.defineProperty(first,'radiantGuardShieldLayer',{...layerParent,value:proxyLayer});
 const prepared=api.effects.preflightBlackSkyRainTick(owner,combatants);
 assert.ok(prepared);
 assert.throws(()=>api.effects.tickBlackSkyRainWhenDue(owner,combatants,prepared),error=>
  error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
    && error.reason==='combatants_changed'
    && error.field==='combatants[2]');
 assert.equal(changed,true,'the roster slot replacement must occur inside shield commit');
 assert.strictEqual(combatants[2],replacement);
 assert.equal(combatants[2].id,second.id,
  'the hostile replacement deliberately reuses the original participant ID');
 assert.deepEqual(Object.getOwnPropertyDescriptor(first,'hp'),firstHp);
 assert.deepEqual(Object.getOwnPropertyDescriptor(first,'shield'),firstShield);
 assert.deepEqual(Object.getOwnPropertyDescriptor(rawLayer,'remaining'),firstRemaining);
 assert.deepEqual(Object.getOwnPropertyDescriptor(second,'hp'),secondHp,
  'the detached old participant is never damaged after it leaves the roster');
 assert.strictEqual(owner.blackSkyRainQueue,queue);
 assert.deepEqual(owner.blackSkyRainQueue.map(row=>row.turnsRemaining),[2,2]);
}

// A slot can be removed without changing the array length. The read-set
// therefore validates every own slot descriptor, not only the roster length
// and the identities of objects that were originally found there.
{
 const owner=fighter({id:'black-sky-roster-hole-owner',side:'ally',className:'Archer'});
 const first=fighter({id:'black-sky-roster-hole-first',side:'enemy',className:'Paladin'});
 const second=fighter({id:'black-sky-roster-hole-second',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,first,20,{turns:2,applyImmediately:false});
 api.effects.addRain(owner,second,20,{turns:2,applyImmediately:false});
 api.effects.applyRadiantGuardShield(first,{connectedHit:true});
 const rawLayer=first.radiantGuardShieldLayer;
 const layerParent=Object.getOwnPropertyDescriptor(first,'radiantGuardShieldLayer');
 const combatants=[owner,first,second];
 const originalLength=Object.getOwnPropertyDescriptor(combatants,'length');
 const secondSlot=Object.getOwnPropertyDescriptor(combatants,'2');
 const queue=owner.blackSkyRainQueue;
 const firstHp=Object.getOwnPropertyDescriptor(first,'hp');
 const firstShield=Object.getOwnPropertyDescriptor(first,'shield');
 const firstRemaining=Object.getOwnPropertyDescriptor(rawLayer,'remaining');
 const secondHp=Object.getOwnPropertyDescriptor(second,'hp');
 let removed=false;
 const proxyLayer=new Proxy(rawLayer,{
  defineProperty(inner,key,descriptor){
   if(key==='remaining'&&!removed){
    removed=true;
    Reflect.deleteProperty(combatants,'2');
   }
   return Reflect.defineProperty(inner,key,descriptor);
  }
 });
 Object.defineProperty(first,'radiantGuardShieldLayer',{...layerParent,value:proxyLayer});
 const prepared=api.effects.preflightBlackSkyRainTick(owner,combatants);
 assert.ok(prepared);
 assert.throws(()=>api.effects.tickBlackSkyRainWhenDue(owner,combatants,prepared),error=>
  error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
    && error.reason==='combatants_changed'
    && error.field==='combatants[2]');
 assert.equal(removed,true,'slot removal must occur from the first target shield commit callback');
 assert.equal(combatants.length,originalLength.value,
  'the adversarial mutation deliberately preserves the array length');
 assert.equal(Object.getOwnPropertyDescriptor(combatants,'2'),undefined,
  'the sparse slot remains caller-published after the failed transaction');
 assert.strictEqual(secondSlot.value,second);
 assert.deepEqual(Object.getOwnPropertyDescriptor(first,'hp'),firstHp);
 assert.deepEqual(Object.getOwnPropertyDescriptor(first,'shield'),firstShield);
 assert.deepEqual(Object.getOwnPropertyDescriptor(rawLayer,'remaining'),firstRemaining);
 assert.deepEqual(Object.getOwnPropertyDescriptor(second,'hp'),secondHp,
  'the detached participant is not damaged after its roster slot is removed');
 assert.strictEqual(owner.blackSkyRainQueue,queue);
 assert.deepEqual(owner.blackSkyRainQueue.map(row=>row.turnsRemaining),[2,2],
  'queue clocks do not advance after slot removal');
}

// The array's length descriptor is an independent part of the roster
// read-set. Truncating the roster from a target shield callback must reject
// before a later detached target can be damaged or the queue can advance.
{
 const owner=fighter({id:'black-sky-roster-length-owner',side:'ally',className:'Archer'});
 const first=fighter({id:'black-sky-roster-length-first',side:'enemy',className:'Paladin'});
 const second=fighter({id:'black-sky-roster-length-second',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,first,20,{turns:2,applyImmediately:false});
 api.effects.addRain(owner,second,20,{turns:2,applyImmediately:false});
 api.effects.applyRadiantGuardShield(first,{connectedHit:true});
 const rawLayer=first.radiantGuardShieldLayer;
 const layerParent=Object.getOwnPropertyDescriptor(first,'radiantGuardShieldLayer');
 const combatants=[owner,first,second];
 const lengthBefore=Object.getOwnPropertyDescriptor(combatants,'length');
 const queue=owner.blackSkyRainQueue;
 const firstHp=Object.getOwnPropertyDescriptor(first,'hp');
 const firstShield=Object.getOwnPropertyDescriptor(first,'shield');
 const firstRemaining=Object.getOwnPropertyDescriptor(rawLayer,'remaining');
 const secondHp=Object.getOwnPropertyDescriptor(second,'hp');
 let truncated=false;
 const proxyLayer=new Proxy(rawLayer,{
  defineProperty(inner,key,descriptor){
   if(key==='remaining'&&!truncated){
    truncated=true;
    combatants.length=2;
   }
   return Reflect.defineProperty(inner,key,descriptor);
  }
 });
 Object.defineProperty(first,'radiantGuardShieldLayer',{...layerParent,value:proxyLayer});
 const prepared=api.effects.preflightBlackSkyRainTick(owner,combatants);
 assert.ok(prepared);
 assert.throws(()=>api.effects.tickBlackSkyRainWhenDue(owner,combatants,prepared),error=>
  error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
    && error.reason==='combatants_changed'
    && error.field==='combatants.length');
 assert.equal(truncated,true,'roster truncation must occur from the first target shield commit callback');
 assert.equal(combatants.length,2,
  'the caller-published roster length remains visible after the rejected transaction');
 assert.deepEqual(Object.getOwnPropertyDescriptor(combatants,'length'),{
  ...lengthBefore,value:2
 });
 assert.deepEqual(Object.getOwnPropertyDescriptor(first,'hp'),firstHp);
 assert.deepEqual(Object.getOwnPropertyDescriptor(first,'shield'),firstShield);
 assert.deepEqual(Object.getOwnPropertyDescriptor(rawLayer,'remaining'),firstRemaining);
 assert.deepEqual(Object.getOwnPropertyDescriptor(second,'hp'),secondHp,
  'a later target is not damaged after the roster length changes');
 assert.strictEqual(owner.blackSkyRainQueue,queue);
 assert.deepEqual(owner.blackSkyRainQueue.map(row=>row.turnsRemaining),[2,2],
  'queue clocks do not advance after roster truncation');
}

// Participant IDs are part of the roster read-set independently of slot
// identity. A same-object ID rewrite from the shield callback must reject
// before HP or the Rain queue can commit.
{
 const owner=fighter({id:'black-sky-roster-id-owner',side:'ally',className:'Archer'});
 const first=fighter({id:'black-sky-roster-id-first',side:'enemy',className:'Paladin'});
 const second=fighter({id:'black-sky-roster-id-second',side:'enemy',className:'Paladin'});
 api.effects.addRain(owner,first,20,{turns:2,applyImmediately:false});
 api.effects.addRain(owner,second,20,{turns:2,applyImmediately:false});
 api.effects.applyRadiantGuardShield(first,{connectedHit:true});
 const rawLayer=first.radiantGuardShieldLayer;
 const layerParent=Object.getOwnPropertyDescriptor(first,'radiantGuardShieldLayer');
 const secondIdBefore=Object.getOwnPropertyDescriptor(second,'id');
 const queue=owner.blackSkyRainQueue;
 const firstHp=Object.getOwnPropertyDescriptor(first,'hp');
 const firstShield=Object.getOwnPropertyDescriptor(first,'shield');
 const firstRemaining=Object.getOwnPropertyDescriptor(rawLayer,'remaining');
 const secondHp=Object.getOwnPropertyDescriptor(second,'hp');
 let changed=false;
 const proxyLayer=new Proxy(rawLayer,{
  defineProperty(inner,key,descriptor){
   if(key==='remaining'&&!changed){
    changed=true;
    Reflect.defineProperty(second,'id',{
     ...secondIdBefore,value:'black-sky-roster-id-republished'
    });
   }
   return Reflect.defineProperty(inner,key,descriptor);
  }
 });
 Object.defineProperty(first,'radiantGuardShieldLayer',{...layerParent,value:proxyLayer});
 const combatants=[owner,first,second];
 const prepared=api.effects.preflightBlackSkyRainTick(owner,combatants);
 assert.ok(prepared);
 assert.throws(()=>api.effects.tickBlackSkyRainWhenDue(owner,combatants,prepared),error=>
  error?.code==='STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID'
    && error.reason==='participant_identity_changed'
    && error.field==='combatants[2].id');
 assert.equal(changed,true);
 assert.equal(second.id,'black-sky-roster-id-republished',
  'the caller-published participant identity remains visible after rejection');
 assert.deepEqual(Object.getOwnPropertyDescriptor(first,'hp'),firstHp);
 assert.deepEqual(Object.getOwnPropertyDescriptor(first,'shield'),firstShield);
 assert.deepEqual(Object.getOwnPropertyDescriptor(rawLayer,'remaining'),firstRemaining);
 assert.deepEqual(Object.getOwnPropertyDescriptor(second,'hp'),secondHp);
 assert.strictEqual(owner.blackSkyRainQueue,queue);
 assert.deepEqual(owner.blackSkyRainQueue.map(row=>row.turnsRemaining),[2,2]);
}

console.log('R536 Black Sky Volley R182 audit passed: 15 exact Focus 5v5 action candidates; wrong Oath and 1v1 quarantined; 10% immediate target rain and two caster-owner-start ticks; poison ×1.5 is evaluated at cast/tick time; recast refreshes target entries; native lifecycle rejects DOT overlap and dead/missing target queue expiry; Tier 1 only');
