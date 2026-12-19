'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book=require('../data/skill_book.json');
const SKILL='Meteor Sigil';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
const auditFactory=provider.legalSiblingAuditFactory;
assert.equal(typeof auditFactory,'function');
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,6);
assert.equal(book.skills[SKILL].mult,9);
assert.ok(book.kits['Grand Mage'].includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Arcane Charge']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,39);
assert.equal(R182.skills[SKILL].uniqueMatches,34);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});

const identity={scenarioId:'r535-meteor-sigil-r182-delayed-queue',initialStateCluster:'r535-arcane-charge-next-owner-start-and-full-meter-count'};
const rosterIds=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Arcane Charge',exact:true},
 {actorId:'enemy-2',resourceName:'Arcane Charge',exact:true},
 {actorId:'ally-4',resourceName:'Arcane Charge',exact:true},
 {actorId:'enemy-5',resourceName:'Focus',exact:false}
];
function makeRoster(c,v){return rosterIds.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?'Grand Mage':'Paladin',position:Number(id.slice(-1))+(v%2),
  alive:true,hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:0,
  tokens:100,tokensMax:100,advancedResourceName:actor?c.resourceName:'Oath',
  resource:actor?0:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R535 actor-bound inventory; source class/resource evidence is not an authenticated loadout'
}));}
const specs=configs.map((c,i)=>{const seed=53501+i,roster=makeRoster(c,i);return {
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
assert.equal(cluster.variationReport.advancedResources.varied,true);
let exactCandidates=0;
for(let i=0;i<cluster.roots.length;i++){
 const c=configs[i],spec=specs[i],receipt=cluster.roots[i].receipt;
 const actor=spec.roster.find(u=>u.id===c.actorId);
 const enemyIds=spec.roster.filter(u=>u.side!==actor.side&&u.alive===true&&u.hp>0).map(u=>String(u.id)).sort();
 const actions=receipt.legalActions.filter(a=>a.skill.name===SKILL);
 const disposition=receipt.skillDispositionReport.find(d=>d.skillName===SKILL);
 assert.ok(disposition);
 if(!c.exact){
  assert.equal(actions.length,0);
  assert.notEqual(disposition.status,'legal_candidates');
  continue;
 }
 assert.equal(disposition.status,'legal_candidates');
 assert.equal(actions.length,5);
 const audit=auditFactory({receipt,roster:spec.roster,mode:'5v5',offlineActorLoadoutManifests:spec.offlineActorLoadoutManifests});
 assert.equal(audit.schema,'veyra.r514.independent_legal_sibling_audit.v1');
 assert.equal(audit.evidenceTier,'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
 assert.equal(audit.summary.allLegalSiblingsProven,false);
 assert.deepEqual(audit.independentlyCompleteSkills,[SKILL]);
 const row=audit.perSkill.find(item=>item.skillName===SKILL);
 assert.ok(row);assert.equal(row.status,'exact');assert.equal(row.envelopeReevaluatedIndependently,true);
 assert.equal(row.expected.length,5);assert.equal(row.actual.length,5);
 assert.deepEqual(row.expected.map(item=>String(item.targetId)).sort(),enemyIds);
 assert.deepEqual(actions.map(a=>String(a.targetId)).sort(),enemyIds);
 for(const action of actions){
  assert.equal(action.actorId,c.actorId);
  assert.deepEqual(action.targetIds,[]);
  assert.equal(action.tokenTransition.cost,6);
  assert.equal(action.turnBonus,1);
  assert.deepEqual(action.resourceTransition,{gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true});
  assert.equal(action.procCatalogComplete,true);
  assert.deepEqual(action.procConfig,[]);
  assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(),enemyIds);
  assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length,10);
 }
 exactCandidates+=actions.length;
}
assert.equal(exactCandidates,15);

// The R182 readiness evidence is 5v5-only.
const soloRoster=[
 {id:'solo-mage',side:'ally',class:'Grand Mage',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Arcane Charge',resource:0,resourceMax:100,stunTurns:0},
 {id:'solo-target',side:'enemy',class:'Paladin',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Oath',resource:25,resourceMax:100,stunTurns:0}
];
const soloManifests=soloRoster.map(u=>manifestFactory({actorId:u.id,className:u.class,side:u.side,mode:'1v1',...identity,seed:53509,
 skillNames:u.id==='solo-mage'?[SKILL]:['Judgment Bash'],assumption:'Tier 1 synthetic R535 wrong-mode canary'}));
const solo=provider.decisionRootReceiptFactory({roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],actorId:'solo-mage',
 phase:'action_decision',...identity,seed:53509,offlineActorLoadoutManifests:soloManifests,
 initialCycleEligibleActorIds:soloRoster.map(u=>u.id)});
assert.equal(solo.legalActions.filter(a=>a.skill.name===SKILL).length,0);
assert.notEqual(solo.skillDispositionReport.find(d=>d.skillName===SKILL).status,'legal_candidates');

function fighter({id,side,className='Grand Mage',resource=0,attackCore=1000,attackEquipment=200,defenseCore=200,defenseEquipment=40,hp=100000000}){
 return api.effects.makeCombatant({id,side,maxHP:hp,hp,shield:0,resource,resourceMax:100,
  advancedResourceName:'Arcane Charge',class:className,attackCore,attackEquipment,defenseCore,defenseEquipment,
  critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance:0,
  petAttackContribution:0,petDefenseContribution:0,
  tokens:100,tokensMax:100,chaosMarks:0});
}
const transition={gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true};
function cast({seed,resource=0,attackAtCast=1000,attackAtResolve=attackAtCast}={}){
 const owner=fighter({id:'grand-mage',side:'ally',resource,attackCore:attackAtCast,attackEquipment:attackAtCast*.2,petAttackContribution:0});
 const target=fighter({id:'selected-target',side:'enemy',className:'Paladin',resource:25,attackCore:100,attackEquipment:20,defenseCore:150,defenseEquipment:30});
 const result=api.engine.resolveAttack({attacker:owner,defender:target,skill:{name:SKILL},eventKey:'r535-'+seed,
  rng:new api.triggers.RandomStream(seed),resourceTransition:transition,riderOutcomes:{},procConfig:[],
  combatants:[owner,target]});
 const queued=result.riderEvents.find(event=>event.effect==='meteor_sigil_queued');
 owner.attackCore=attackAtResolve;
 owner.attackEquipment=attackAtResolve*.2;
 return {owner,target,result,queued};
}

const zero=cast({seed:53520,resource:0});
assert.ok(zero.queued);
assert.equal(zero.queued.queued,1);
assert.equal(zero.queued.multiplier,3);
assert.equal(zero.queued.due,'next_owner_turn_start');
assert.equal(zero.queued.fullResourceAtActionStart,false);
assert.equal(zero.owner.resource,25);
assert.equal(zero.owner.meteorQueue.length,1);
assert.deepEqual(zero.owner.meteorQueue,[{targetId:'selected-target',multiplier:3,due:'next_owner_turn_start'}]);

const seventyFive=cast({seed:53521,resource:75});
assert.equal(seventyFive.queued.queued,1);
assert.equal(seventyFive.queued.fullResourceAtActionStart,false);
assert.equal(seventyFive.owner.resource,100); // +25 fills the bar after the decision snapshot
assert.equal(seventyFive.owner.meteorQueue.length,1);

const full=cast({seed:53522,resource:100,attackAtCast:400,attackAtResolve:2200});
assert.equal(full.queued.queued,2);
assert.equal(full.queued.multiplier,3);
assert.equal(full.queued.fullResourceAtActionStart,true);
assert.equal(full.owner.resource,100); // R182's common transition does not consume full Arcane Charge
assert.equal(full.owner.meteorQueue.length,2);
assert.ok(full.owner.meteorQueue.every(item=>item.targetId==='selected-target'&&item.multiplier===3&&item.due==='next_owner_turn_start'));

// Resolution uses the caster's current stats at next owner turn start, not a
// cast-time snapshot. Match a caster that had the same stats from cast time.
const currentStats=cast({seed:53523,resource:100,attackAtCast:2200,attackAtResolve:2200});
const fullUnits=[full.target,fighter({id:'untargeted-enemy',side:'enemy',className:'Paladin',attackCore:100,attackEquipment:20})];
const untouchedHp=fullUnits[1].hp;
const fullEvents=api.effects.resolveMeteorAtTurnStart(full.owner,fullUnits);
const currentEvents=api.effects.resolveMeteorAtTurnStart(currentStats.owner,[currentStats.target]);
assert.equal(fullEvents.length,2);
assert.equal(currentEvents.length,2);
assert.deepEqual(fullEvents.map(event=>event.input),currentEvents.map(event=>event.input));
assert.ok(fullEvents.every(event=>event.source==='Meteor Sigil'&&event.tag==='delayed_explosion'));
assert.ok(fullEvents.every(event=>event.actorId==='grand-mage'&&event.targetId==='selected-target'));
assert.equal(fullUnits[1].hp,untouchedHp); // selected-target only, not AoE
assert.ok(full.target.hp<100000000);
assert.equal(full.owner.meteorQueue.length,0);
assert.equal(currentStats.owner.meteorQueue.length,0);

// A dead or missing selected target is skipped and the queued item is drained.
const dead=cast({seed:53524,resource:0});
dead.target.hp=0;dead.target.alive=false;
assert.deepEqual(api.effects.resolveMeteorAtTurnStart(dead.owner,[dead.target]),[]);
assert.equal(dead.owner.meteorQueue.length,0);
const missing=cast({seed:53525,resource:0});
assert.deepEqual(api.effects.resolveMeteorAtTurnStart(missing.owner,[]),[]);
assert.equal(missing.owner.meteorQueue.length,0);

// Native Meteor preflight uses the same own-data shield boundary before
// reading the queued target's shield or Revive state.
function assertMeteorTargetShieldAccessor({ nested }) {
 const queued=cast({seed:nested?53527:53526,resource:0});
 const owner=queued.owner, target=queued.target;
 const originalHp=target.hp;
 const originalQueue=structuredClone(owner.meteorQueue);
 api.effects.applyRadiantGuardShield(target,{connectedHit:true});
 const layer=target.radiantGuardShieldLayer;
 let getterCalls=0;
 if(nested){
  const originalRemaining=layer.remaining;
  Object.defineProperty(layer,'remaining',{configurable:true,enumerable:true,get(){getterCalls+=1;return originalRemaining;}});
 }else{
  Object.defineProperty(target,'shield',{configurable:true,enumerable:true,get(){getterCalls+=1;throw new Error('Meteor target shield getter must not run');}});
 }
 const shieldDescriptor=Object.getOwnPropertyDescriptor(target,'shield');
 const remainingDescriptor=Object.getOwnPropertyDescriptor(layer,'remaining');
 assert.throws(()=>api.nativeTurnPreparation.createNativeTurnLifecycle()
  .prepareActorTurn([owner,target],owner.id),error=>{
   assert.equal(error.code,nested?'NATIVE_TURN_SHIELD_LAYER_UNRESOLVED':'NATIVE_TURN_METEOR_INPUT_INVALID');
   assert.equal(error.field,nested?'radiantGuardShieldLayer.remaining':'shield');
   return true;
  });
 assert.equal(getterCalls,0,'Meteor Sigil must reject target shield accessors before shield/Revive reads');
 assert.equal(target.hp,originalHp);
 assert.deepEqual(owner.meteorQueue,originalQueue);
 assert.deepEqual(Object.getOwnPropertyDescriptor(target,'shield'),shieldDescriptor);
 assert.deepEqual(Object.getOwnPropertyDescriptor(layer,'remaining'),remainingDescriptor);
}
assertMeteorTargetShieldAccessor({nested:false});
assertMeteorTargetShieldAccessor({nested:true});


/*
 * Delayed Meteor target liveness is part of a preflighted queue transaction.
 * A Proxy [[Get]] cannot hide a descriptor-confirmed live target, and unsafe
 * accessor/reflection cases fail before queue consumption or target damage.
 */
{
 const queued=cast({seed:53528,resource:0});
 const originalHp=queued.target.hp;
 let aliveGetCalls=0;
 const proxy=new Proxy(queued.target,{
  get(target,key,receiver){
   if(key==='alive'){aliveGetCalls+=1;return false;}
   return Reflect.get(target,key,receiver);
  }
 });
 const events=api.effects.resolveMeteorAtTurnStart(queued.owner,[proxy]);
 assert.equal(events.length,1,'a Proxy get trap cannot suppress a live delayed Meteor target');
 assert.equal(events[0].source,'Meteor Sigil');
 assert.equal(events[0].tag,'delayed_explosion');
 assert.ok(queued.target.hp<originalHp);
 assert.equal(aliveGetCalls,0,'Meteor resolution must never read alive through Proxy [[Get]]');
 assert.equal(queued.owner.meteorQueue.length,0);
}

{
 const queued=cast({seed:53529,resource:0});
 const originalHp=queued.target.hp;
 const originalQueue=structuredClone(queued.owner.meteorQueue);
 let getterCalls=0;
 Object.defineProperty(queued.target,'alive',{
  configurable:true,enumerable:true,
  get(){getterCalls+=1;return true;}
 });
 assert.throws(()=>api.effects.resolveMeteorAtTurnStart(queued.owner,[queued.target]),error=>
  error?.code==='STRATEGY_METEOR_TARGET_STATE_INVALID'
   && error.field==='alive' && error.reason==='accessor');
 assert.equal(getterCalls,0,'Meteor resolution must not invoke an own alive accessor');
 assert.equal(queued.target.hp,originalHp);
 assert.deepEqual(queued.owner.meteorQueue,originalQueue,
  'invalid liveness must fail before any queued Meteor is consumed');
}

{
 const queued=cast({seed:53530,resource:0});
 const originalHp=queued.target.hp;
 const originalQueue=structuredClone(queued.owner.meteorQueue);
 let aliveGetCalls=0;
 const proxy=new Proxy(queued.target,{
  getOwnPropertyDescriptor(target,key){
   if(key==='alive')throw new Error('Meteor alive descriptor unavailable');
   return Reflect.getOwnPropertyDescriptor(target,key);
  },
  get(target,key,receiver){
   if(key==='alive'){aliveGetCalls+=1;return false;}
   return Reflect.get(target,key,receiver);
  }
 });
 assert.throws(()=>api.effects.resolveMeteorAtTurnStart(queued.owner,[proxy]),error=>
  error?.code==='STRATEGY_METEOR_TARGET_STATE_INVALID'
   && error.field==='alive' && error.reason==='reflection_failure');
 assert.equal(aliveGetCalls,0);
 assert.equal(queued.target.hp,originalHp);
 assert.deepEqual(queued.owner.meteorQueue,originalQueue,
  'descriptor reflection failure must preserve the full pending queue');
}


/*
 * A later target's own-descriptor callback must not invalidate an earlier
 * target after the first preflight read. Queue two independent targets so the
 * second target changes the first target before the second-pass confirmation.
 */
{
 const owner=fighter({id:'meteor-two-target-owner',side:'ally',resource:100});
 const first=fighter({id:'meteor-two-target-first',side:'enemy'});
 const second=fighter({id:'meteor-two-target-second',side:'enemy'});
 api.effects.meteorCast(owner,first,false);
 api.effects.meteorCast(owner,second,false);
 const queueBefore=structuredClone(owner.meteorQueue);
 const firstHp=first.hp;
 const secondHp=second.hp;
 const firstAlive=Object.getOwnPropertyDescriptor(first,'alive');
 let secondAliveCallback=false;
 const secondProxy=new Proxy(second,{
  getOwnPropertyDescriptor(target,key){
   if(key==='alive'&&!secondAliveCallback){
    secondAliveCallback=true;
    Object.defineProperty(first,'alive',{...firstAlive,value:false});
   }
   return Reflect.getOwnPropertyDescriptor(target,key);
  }
 });
 let failure=null;
 try{
  api.effects.resolveMeteorAtTurnStart(owner,[first,secondProxy]);
 }catch(error){
  failure=error;
 }
 assert.equal(secondAliveCallback,true,
  'the second target callback must run after the first target liveness was captured');
 assert.ok(failure,'the second-pass confirmation must reject the earlier target drift');
 assert.equal(failure.code,'STRATEGY_METEOR_TARGET_STATE_INVALID');
 assert.equal(failure.field,'alive');
 assert.equal(failure.reason,'read_set_changed');
 assert.equal(failure.targetId,first.id);
 assert.equal(first.alive,false,'the caller-published liveness mutation is preserved');
 assert.equal(first.hp,firstHp,'the earlier target receives no delayed damage');
 assert.equal(second.hp,secondHp,'the later target receives no delayed damage');
 assert.deepEqual(owner.meteorQueue,queueBefore,
  'the complete multi-target queue remains available for retry after preflight rejection');
}

/*
 * Typed Meteor failures can occur after caller-owned descriptor callbacks.
 * An inherited TypeError setter must not intercept error metadata publication.
 */
{
 const queued=cast({seed:53532,resource:0});
 let setterCalls=0;
 let failure=null;
 const previous=Object.getOwnPropertyDescriptor(TypeError.prototype,'code');
 Object.defineProperty(TypeError.prototype,'code',{
  configurable:true,
  set(){setterCalls+=1;}
 });
 try{
  Object.defineProperty(queued.target,'alive',{
   configurable:true,enumerable:true,
   get(){throw new Error('Meteor must not invoke an alive getter');}
  });
  try{
   api.effects.resolveMeteorAtTurnStart(queued.owner,[queued.target]);
  }catch(error){
   failure=error;
  }
 }finally{
  if(previous) Object.defineProperty(TypeError.prototype,'code',previous);
  else delete TypeError.prototype.code;
 }
 assert.ok(failure,'an accessor-backed liveness value must fail with a typed error');
 assert.equal(setterCalls,0,
  'Meteor error construction must bypass inherited Error/TypeError setters');
 assert.equal(Object.getOwnPropertyDescriptor(failure,'code').value,
  'STRATEGY_METEOR_TARGET_STATE_INVALID');
 assert.equal(Object.getOwnPropertyDescriptor(failure,'field').value,'alive');
 assert.equal(Object.getOwnPropertyDescriptor(failure,'reason').value,'accessor');
 assert.equal(Object.getOwnPropertyDescriptor(failure,'targetId').value,queued.target.id);
 assert.equal(queued.owner.meteorQueue.length,1,
  'typed error publication does not consume the pending Meteor queue');
}

/*
 * The queue drain itself is a Proxy callback boundary. A queue set/delete trap
 * that marks the selected target dead must be observed before the delayed hit
 * is applied; the pre-drain liveness snapshot cannot authorize stale damage.
 */
{
 const queued=cast({seed:53531,resource:0});
 const originalHp=queued.target.hp;
 const originalAlive=Object.getOwnPropertyDescriptor(queued.target,'alive');
 let queueDrainCallback=false;
 const originalQueue=queued.owner.meteorQueue;
 const proxyQueue=new Proxy(originalQueue,{
  set(target,key,value,receiver){
   if(key==='length'&&value===0&&!queueDrainCallback){
    queueDrainCallback=true;
    Object.defineProperty(queued.target,'alive',{...originalAlive,value:false});
   }
   return Reflect.set(target,key,value,receiver);
  }
 });
 queued.owner.meteorQueue=proxyQueue;
 const events=api.effects.resolveMeteorAtTurnStart(queued.owner,[queued.target]);
 assert.equal(queueDrainCallback,true,'the callback must run during the captured splice queue drain');
 assert.deepEqual(events,[],'a target made dead by queue-drain reentry must not receive a delayed Meteor hit');
 assert.equal(queued.target.hp,originalHp,'the stale pre-drain liveness decision must not apply damage');
 assert.equal(queued.target.alive,false,'the caller-published death remains intact');
 assert.equal(proxyQueue.length,0,'the already-resolved queue is drained once');
}


/*
 * If target liveness becomes uninspectable only after the queue-drain callback,
 * the consumed row must be represented by an explicit unresolved result rather
 * than disappearing or applying damage from a stale pre-drain snapshot.
 */
{
 const queued=cast({seed:53534,resource:0});
 const originalHp=queued.target.hp;
 let queueDrainCallback=false, aliveGetCalls=0;
 const originalQueue=queued.owner.meteorQueue;
 queued.owner.meteorQueue=new Proxy(originalQueue,{
  set(target,key,value,receiver){
   if(key==='length'&&value===0) queueDrainCallback=true;
   return Reflect.set(target,key,value,receiver);
  }
 });
 const targetProxy=new Proxy(queued.target,{
  getOwnPropertyDescriptor(target,key){
   if(key==='alive'&&queueDrainCallback) throw new Error('post-drain target liveness unavailable');
   return Reflect.getOwnPropertyDescriptor(target,key);
  },
  get(target,key,receiver){
   if(key==='alive') aliveGetCalls+=1;
   return Reflect.get(target,key,receiver);
  }
 });
 const events=api.effects.resolveMeteorAtTurnStart(queued.owner,[targetProxy]);
 assert.equal(queueDrainCallback,true,'the post-drain inspection failure must occur after queue consumption');
 assert.equal(events.length,1,'the consumed queued row must have an explicit unresolved receipt');
 assert.equal(events[0].status,'unresolved_target_liveness');
 assert.equal(events[0].errorCode,'STRATEGY_METEOR_TARGET_STATE_INVALID');
 assert.equal(events[0].field,'alive');
 assert.equal(events[0].reason,'post_drain_liveness_unverified');
 assert.equal(events[0].actorId,queued.owner.id,
  'the unresolved receipt retains the owner identity required by Native turn preparation');
 assert.equal(events[0].targetId,queued.target.id);
 assert.equal(events[0].input,0);
 assert.equal(events[0].blocked,0);
 assert.equal(events[0].dealt,0);
 assert.equal(events[0].ignored,true);
 assert.equal(queued.target.hp,originalHp,'unverified liveness must not apply delayed damage');
 assert.equal(aliveGetCalls,0,'post-drain resolution never falls back to ordinary alive reads');
 assert.equal(queued.owner.meteorQueue.length,0,'the consumed queue is drained exactly once');
}

// A queued row's descriptor callback runs before targetId validation. Keep
// the non-empty check on the module-captured String#trim implementation.
{
 const queued=cast({seed:53536,resource:0});
 const originalQueue=queued.owner.meteorQueue;
 const originalTrim=Object.getOwnPropertyDescriptor(String.prototype,'trim');
 let poisonInstalled=false,poisonedTrimCalls=0,failure=null,events=null;
 const hostileRow=new Proxy(originalQueue[0],{
  getOwnPropertyDescriptor(target,key){
   if(key==='targetId'&&!poisonInstalled){
    poisonInstalled=true;
    Object.defineProperty(String.prototype,'trim',{
     ...originalTrim,
     value(){poisonedTrimCalls+=1;throw new Error('page-owned String#trim must not run after queue-row callbacks');}
    });
   }
   return Reflect.getOwnPropertyDescriptor(target,key);
  }
 });
 queued.owner.meteorQueue=[hostileRow];
 const originalHp=queued.target.hp;
 try{
  events=api.effects.resolveMeteorAtTurnStart(queued.owner,[queued.target]);
 }catch(error){
  failure=error;
 }finally{
  if(poisonInstalled)Object.defineProperty(String.prototype,'trim',originalTrim);
 }
 assert.equal(poisonInstalled,true,
  'the queued targetId own-descriptor callback must poison String#trim');
 assert.equal(failure,null,
  'Meteor row validation must continue through the captured trim implementation');
 assert.equal(poisonedTrimCalls,0,
  'Meteor queue targetId validation must not dispatch page-owned String#trim');
 assert.equal(events.length,1);
 assert.ok(queued.target.hp<originalHp,
  'the valid queued target still receives the ordinary delayed Meteor event');
 assert.equal(queued.owner.meteorQueue.length,0);
 assert.deepEqual(Object.getOwnPropertyDescriptor(String.prototype,'trim'),originalTrim);
}

// Direct Effects resolution must not coerce a caller-owned truthy string
// into a live target. Native preflight already requires Boolean liveness; the
// lower-level delayed queue boundary must enforce the same contract.
{
 const queued=cast({seed:53535,resource:0});
 const originalHp=queued.target.hp;
 const originalQueue=structuredClone(queued.owner.meteorQueue);
 const previous=Object.getOwnPropertyDescriptor(queued.target,'alive');
 Object.defineProperty(queued.target,'alive',{
  configurable:true,enumerable:true,writable:true,value:'false'
 });
 assert.throws(
  ()=>api.effects.resolveMeteorAtTurnStart(queued.owner,[queued.target]),
  error=>error?.code==='STRATEGY_METEOR_TARGET_STATE_INVALID'
    && error.field==='alive' && error.reason==='invalid_value',
  'a truthy non-Boolean own alive value must not be treated as a live Meteor target'
 );
 assert.equal(queued.target.hp,originalHp,
  'malformed own liveness must fail before delayed target damage');
 assert.deepEqual(queued.owner.meteorQueue,originalQueue,
  'malformed own liveness must preserve the full pending queue');
 Object.defineProperty(queued.target,'alive',previous);
}

console.log('R535 Meteor Sigil R182 audit passed: 15 exact Arcane Charge 5v5 target candidates; Focus and 1v1 quarantined; 0/75 resource queues one explosion while full-at-start 100 queues two despite the no-consume +25 transition; delayed target-only explosions resolve at next owner turn start from current caster stats, drain the queue, and skip dead/missing targets; Tier 1 only');
