'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book=require('../data/skill_book.json');
const SKILL='Mirror Aegis';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
const auditFactory=provider.legalSiblingAuditFactory;

assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,10);
assert.equal(book.skills[SKILL].mult,15);
assert.ok(book.kits['Magic Knight'].includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Runic Energy']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,38);
assert.equal(R182.skills[SKILL].uniqueMatches,37);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});

const identity={
 scenarioId:'r542-mirror-aegis-r182-runic-energy',
 initialStateCluster:'r542-mirror-aegis-candidate-and-explicit-counter-primitive'
};
const ids=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Runic Energy',resource:0,exact:true},
 {actorId:'enemy-1',resourceName:'Runic Energy',resource:0,exact:true},
 {actorId:'ally-2',resourceName:'Runic Energy',resource:0,exact:true},
 {actorId:'ally-1',resourceName:'Arcane Charge',resource:0,exact:false}
];
function rosterFor(c,v){return ids.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?'Magic Knight':'Paladin',position:Number(id.slice(-1))+(v%2),
  alive:true,hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:0,
  tokens:100,tokensMax:100,advancedResourceName:actor?c.resourceName:'Oath',
  resource:actor?c.resource:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(unit=>manifestFactory({
 actorId:unit.id,className:unit.class,side:unit.side,mode:'5v5',...identity,seed,
 skillNames:unit.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R542 actor-bound inventory; not an authenticated game loadout'
}));}
const specs=configs.map((c,i)=>{const roster=rosterFor(c,i),seed=54201+i;return {
 seed,actorId:c.actorId,phase:'action_decision',roster,
 sideOrder:i%2===0?['ally','enemy']:['enemy','ally'],
 initialCycleEligibleActorIds:roster.map(unit=>unit.id),
 offlineActorLoadoutManifests:manifests(roster,c,seed)
};});
const cluster=clusterFactory({
 scenarioId:identity.scenarioId,initialStateCluster:identity.initialStateCluster,mode:'5v5',rootSpecs:specs
});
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
for(let i=0;i<cluster.roots.length;i++){
 const c=configs[i],spec=specs[i],receipt=cluster.roots[i].receipt;
 const actor=spec.roster.find(unit=>unit.id===c.actorId);
 const enemyIds=spec.roster.filter(unit=>unit.side!==actor.side&&unit.slotVacant!==true
  &&unit.alive===true&&typeof unit.hp==='number'&&unit.hp>0).map(unit=>String(unit.id)).sort();
 const actions=receipt.legalActions.filter(action=>action.skill.name===SKILL);
 const disposition=receipt.skillDispositionReport.find(row=>row.skillName===SKILL);
 assert.ok(disposition);
 if(!c.exact){
  assert.equal(actions.length,0);
  assert.notEqual(disposition.status,'legal_candidates');
  assert.ok(['unknown_availability_gate','action_envelope_input_unknown'].includes(disposition.reasonCode));
  const audit=auditFactory({receipt,roster:spec.roster,mode:'5v5',offlineActorLoadoutManifests:spec.offlineActorLoadoutManifests});
  assert.deepEqual(audit.independentlyCompleteSkills,[]);
  const quarantined=audit.perSkill.find(row=>row.skillName===SKILL);
  assert.equal(quarantined.status,'quarantined');
  assert.equal(quarantined.reason,'exact_skill_resource_mode_pair_not_established');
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
 const row=audit.perSkill.find(item=>item.skillName===SKILL);
 assert.ok(row);assert.equal(row.status,'exact');assert.equal(row.envelopeReevaluatedIndependently,true);
 assert.equal(row.expected.length,5);assert.equal(row.actual.length,5);
 assert.deepEqual(row.expected.map(item=>String(item.targetId)).sort(),enemyIds);
 assert.deepEqual(actions.map(action=>String(action.targetId)).sort(),enemyIds);
 for(const action of actions){
  assert.equal(action.actorId,c.actorId);
  assert.deepEqual(action.targetIds,[]);
  assert.equal(action.tokenTransition.cost,10);
  assert.equal(action.turnBonus,1);
  assert.deepEqual(action.resourceTransition,{gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true});
  assert.equal(action.procCatalogComplete,true);
  assert.deepEqual(action.procConfig,[]);
  assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length,10);
  assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(),enemyIds);
 }
 exact+=actions.length;
}
assert.equal(exact,15);

// R182 explicitly limits the selected Runic Energy readiness pair to 5v5.
// A solo Magic Knight remains quarantined despite the same skill/resource names.
const soloRoster=[
 {id:'solo-mk',side:'ally',class:'Magic Knight',position:1,alive:true,hp:100,maxHP:100,shield:0,
  tokens:100,tokensMax:100,advancedResourceName:'Runic Energy',resource:0,resourceMax:100,stunTurns:0},
 {id:'solo-target',side:'enemy',class:'Paladin',position:1,alive:true,hp:100,maxHP:100,shield:0,
  tokens:100,tokensMax:100,advancedResourceName:'Oath',resource:25,resourceMax:100,stunTurns:0}
];
const soloManifests=soloRoster.map(unit=>manifestFactory({
 actorId:unit.id,className:unit.class,side:unit.side,mode:'1v1',
 scenarioId:'r542-mirror-aegis-solo-canary',initialStateCluster:'r542-mirror-aegis-solo-canary',seed:54210,
 skillNames:unit.id==='solo-mk'?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic unsupported-mode canary; not authenticated'
}));
const solo=provider.decisionRootReceiptFactory({
 roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],actorId:'solo-mk',
 phase:'action_decision',scenarioId:'r542-mirror-aegis-solo-canary',
 initialStateCluster:'r542-mirror-aegis-solo-canary',seed:54210,
 offlineActorLoadoutManifests:soloManifests,
 initialCycleEligibleActorIds:soloRoster.map(unit=>unit.id)
});
assert.equal(solo.legalActions.filter(action=>action.skill.name===SKILL).length,0);
assert.notEqual(solo.skillDispositionReport.find(row=>row.skillName===SKILL).status,'legal_candidates');

// This is only the explicit arithmetic helper. The current attack Engine does
// not call mirrorAegisCounter, so these probes do not prove skill activation,
// trigger probability, automatic target selection, or an integrated lifecycle.
function damageTarget({id='counter-target',hp=100000,maxHP=100000}={}){
 return api.effects.makeCombatant({
  id,side:'enemy',maxHP,hp,shield:0,resource:25,resourceMax:100,
  advancedResourceName:'Oath',class:'Paladin',
  attackCore:100,attackEquipment:20,defenseCore:100,defenseEquipment:20,
  critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance:0,
  tokens:100,tokensMax:100,chaosMarks:0
 });
}
const halfTarget=damageTarget({id:'half-up-target',hp:100,maxHP:100});
const halfUp=api.effects.mirrorAegisCounter({
 balancedDamageBase:1.1,counterMultiplier:10,outgoingMultiplier:1,
 targetDamageTakenMultiplier:1,globalDamageMultiplier:0.5,target:halfTarget
});
assert.equal(halfUp.source,'Mirror Aegis');
assert.equal(halfUp.tag,'counter');
assert.equal(halfUp.targetId,'half-up-target',
 'the standalone counter outcome identifies the exact preflighted recipient');
assert.equal(halfUp.input,6); // 5.5 rounds half-up to 6
assert.equal(halfUp.formula.damageInput,6);
assert.equal(halfUp.dealt,6);
assert.equal(halfTarget.hp,94);

const scaledTarget=damageTarget({id:'scaled-target',hp:5000,maxHP:5000});
const scaled=api.effects.mirrorAegisCounter({
 balancedDamageBase:200,counterMultiplier:10,outgoingMultiplier:1.2,
 targetDamageTakenMultiplier:1.1,globalDamageMultiplier:0.5,target:scaledTarget
});
assert.equal(scaled.input,1320);
assert.equal(scaled.targetId,'scaled-target');
assert.deepEqual(scaled.formula,{
 balancedDamageBase:200,counterMultiplier:10,outgoingMultiplier:1.2,
 targetDamageTakenMultiplier:1.1,globalDamageMultiplier:0.5,damageInput:1320
});
assert.equal(scaledTarget.hp,3680);

// The counter-specific multiplier is caller-supplied; only the separate
// outgoing/target/global interaction factors retain their declared defaults.
const defaultTarget = damageTarget({ id: 'default-factor-target', hp: 100, maxHP: 100 });
const defaultFactors = api.effects.mirrorAegisCounter({
 balancedDamageBase: 2,
 counterMultiplier: 10,
 target: defaultTarget
});
assert.equal(defaultFactors.input, 10);
assert.deepEqual(defaultFactors.formula, {
 balancedDamageBase: 2,
 counterMultiplier: 10,
 outgoingMultiplier: 1,
 targetDamageTakenMultiplier: 1,
 globalDamageMultiplier: 0.5,
 damageInput: 10
});
assert.equal(defaultTarget.hp, 90);

// The standard interaction modifiers keep their explicit helper defaults,
// while the unknown counter-specific multiplier is now mandatory.
const undefinedOptionalTarget = damageTarget({
 id: 'undefined-optional-factors-target', hp: 100, maxHP: 100
});
const undefinedOptionalFactors = api.effects.mirrorAegisCounter({
 balancedDamageBase: 2,
 counterMultiplier: 10,
 outgoingMultiplier: undefined,
 targetDamageTakenMultiplier: undefined,
 globalDamageMultiplier: undefined,
 target: undefinedOptionalTarget
});
assert.equal(undefinedOptionalFactors.input, 10);
assert.deepEqual(undefinedOptionalFactors.formula, defaultFactors.formula);
assert.equal(undefinedOptionalTarget.hp, 90);

// Missing, inherited, accessor-backed or undefined counterMultiplier is not
// interpreted as the old 10 default, and invalid contexts leave the recipient unchanged.
const missingCounterTarget = damageTarget({ id: 'missing-counter-target', hp: 100, maxHP: 100 });
const missingCounterBefore = structuredClone(missingCounterTarget);
assert.throws(
 () => api.effects.mirrorAegisCounter({ balancedDamageBase: 100, target: missingCounterTarget }),
 error => error.code === 'STRATEGY_MIRROR_AEGIS_COUNTER_MULTIPLIER_REQUIRED'
);
assert.deepEqual(missingCounterTarget, missingCounterBefore);

const undefinedCounterTarget = damageTarget({ id: 'undefined-counter-target', hp: 100, maxHP: 100 });
const undefinedCounterBefore = structuredClone(undefinedCounterTarget);
assert.throws(
 () => api.effects.mirrorAegisCounter({
  balancedDamageBase: 100, counterMultiplier: undefined, target: undefinedCounterTarget
 }),
 error => error.code === 'STRATEGY_MIRROR_AEGIS_COUNTER_MULTIPLIER_INVALID'
);
assert.deepEqual(undefinedCounterTarget, undefinedCounterBefore);

const inheritedCounterTarget = damageTarget({ id: 'inherited-counter-target', hp: 100, maxHP: 100 });
const inheritedCounterBefore = structuredClone(inheritedCounterTarget);
const inheritedCounterOptions = Object.assign(
 Object.create({ counterMultiplier: 10 }),
 { balancedDamageBase: 100, target: inheritedCounterTarget }
);
assert.throws(
 () => api.effects.mirrorAegisCounter(inheritedCounterOptions),
 error => error.code === 'STRATEGY_MIRROR_AEGIS_COUNTER_MULTIPLIER_REQUIRED'
);
assert.deepEqual(inheritedCounterTarget, inheritedCounterBefore);

const accessorCounterTarget = damageTarget({ id: 'accessor-counter-target', hp: 100, maxHP: 100 });
const accessorCounterBefore = structuredClone(accessorCounterTarget);
let counterGetterReads = 0;
const accessorCounterOptions = { balancedDamageBase: 100, target: accessorCounterTarget };
Object.defineProperty(accessorCounterOptions, 'counterMultiplier', {
 enumerable: true,
 get() {
  counterGetterReads += 1;
  return 10;
 }
});
assert.throws(
 () => api.effects.mirrorAegisCounter(accessorCounterOptions),
 error => error.code === 'STRATEGY_MIRROR_AEGIS_COUNTER_MULTIPLIER_INVALID'
);
assert.equal(counterGetterReads, 0, 'counter multiplier accessor must not execute during input validation');
assert.deepEqual(accessorCounterTarget, accessorCounterBefore);

// Every consumed helper option is snapshotted as an own data property.
// An accessor/inherited operand must not execute while the amount helper is
// preparing the counter transaction, and must not mutate its recipient.
for (const field of [
 'balancedDamageBase',
 'outgoingMultiplier',
 'targetDamageTakenMultiplier',
 'globalDamageMultiplier',
 'target'
]) {
 const target = damageTarget({ id: 'accessor-' + field + '-target', hp: 100, maxHP: 100 });
 const before = mirrorAegisHpShield(target);
 const options = {
  balancedDamageBase: 100,
  counterMultiplier: 10,
  outgoingMultiplier: 1,
  targetDamageTakenMultiplier: 1,
  globalDamageMultiplier: 0.5,
  target
 };
 delete options[field];
 let getterReads = 0;
 Object.defineProperty(options, field, {
  enumerable: true,
  get() {
   getterReads += 1;
   return field === 'target' ? target : 100;
  }
 });
 assert.throws(
  () => api.effects.mirrorAegisCounter(options),
  error => error.code === 'STRATEGY_MIRROR_AEGIS_INPUT_INVALID'
    && error.field === field
 );
 assert.equal(getterReads, 0, field + ' accessor must not execute during input snapshot');
 assert.deepEqual(mirrorAegisHpShield(target), before,
  field + ' accessor rejection must precede all recipient mutation');
}

const inheritedFactorTarget = damageTarget({ id: 'inherited-factor-target', hp: 100, maxHP: 100 });
const inheritedFactorBefore = mirrorAegisHpShield(inheritedFactorTarget);
const inheritedFactorOptions = Object.assign(
 Object.create({ outgoingMultiplier: 1.25 }),
 {
  balancedDamageBase: 100,
  counterMultiplier: 10,
  targetDamageTakenMultiplier: 1,
  globalDamageMultiplier: 0.5,
  target: inheritedFactorTarget
 }
);
assert.throws(
 () => api.effects.mirrorAegisCounter(inheritedFactorOptions),
 error => error.code === 'STRATEGY_MIRROR_AEGIS_INPUT_INVALID'
  && error.field === 'outgoingMultiplier'
);
assert.deepEqual(mirrorAegisHpShield(inheritedFactorTarget), inheritedFactorBefore,
 'an inherited formula operand must not be consumed or mutate the target');

// Inherited accessors are detected by descriptor without invoking the getter.
{
 let inheritedGetterCalls = 0;
 const prototype = {};
 Object.defineProperty(prototype, 'outgoingMultiplier', {
  configurable: true,
  get() {
   inheritedGetterCalls += 1;
   return 1.25;
  }
 });
 const target = damageTarget({ id: 'inherited-accessor-target', hp: 100, maxHP: 100 });
 const before = mirrorAegisHpShield(target);
 const options = Object.assign(Object.create(prototype), {
  balancedDamageBase: 100,
  counterMultiplier: 10,
  targetDamageTakenMultiplier: 1,
  globalDamageMultiplier: 0.5,
  target
 });
 assert.throws(
  () => api.effects.mirrorAegisCounter(options),
  error => error.code === 'STRATEGY_MIRROR_AEGIS_INPUT_INVALID'
   && error.field === 'outgoingMultiplier'
 );
 assert.equal(inheritedGetterCalls, 0, 'inherited formula accessor must not execute');
 assert.deepEqual(mirrorAegisHpShield(target), before,
  'inherited accessor rejection must precede all target mutation');
}

const inheritedTarget = damageTarget({ id: 'inherited-target-field', hp: 100, maxHP: 100 });
const inheritedTargetBefore = mirrorAegisHpShield(inheritedTarget);
const inheritedTargetOptions = Object.assign(
 Object.create({ target: inheritedTarget }),
 { balancedDamageBase: 100, counterMultiplier: 10 }
);
assert.throws(
 () => api.effects.mirrorAegisCounter(inheritedTargetOptions),
 error => error.code === 'STRATEGY_MIRROR_AEGIS_INPUT_INVALID'
  && error.field === 'target'
);
assert.deepEqual(mirrorAegisHpShield(inheritedTarget), inheritedTargetBefore,
 'an inherited target must not be consumed or mutated');

// Missing/inherited detection must not invoke caller Proxy [[HasProperty]]
// or read option values through Proxy [[Get]]. The missing outgoingMultiplier
// forces the helper to inspect the prototype while preserving its default.
{
 const target = damageTarget({ id: 'proxy-has-trap-zero-target', hp: 100, maxHP: 100 });
 let hasTrapCalls = 0;
 let getTrapCalls = 0;
 const options = new Proxy({
  balancedDamageBase: 2,
  counterMultiplier: 10,
  targetDamageTakenMultiplier: 1,
  globalDamageMultiplier: 0.5,
  target
 }, {
  has(_inner, key) {
   hasTrapCalls += 1;
   throw new Error('Mirror Aegis option validation must not invoke Proxy has');
  },
  get(_inner, key) {
   getTrapCalls += 1;
   throw new Error('Mirror Aegis option validation must not read Proxy values');
  }
 });
 const result = api.effects.mirrorAegisCounter(options);
 assert.equal(result.input, 10);
 assert.equal(target.hp, 90);
 assert.equal(hasTrapCalls, 0,
  'Mirror Aegis inherited-field detection must not invoke Proxy has');
 assert.equal(getTrapCalls, 0,
  'Mirror Aegis option validation must not read Proxy properties');
}

// Prototype reflection errors must reject before any counter mutation and
// without consulting the caller Proxy has/get traps.
{
 const target = damageTarget({ id: 'proxy-prototype-trap-target', hp: 100, maxHP: 100 });
 const before = mirrorAegisHpShield(target);
 let hasTrapCalls = 0;
 let getTrapCalls = 0;
 const options = new Proxy({
  balancedDamageBase: 2,
  counterMultiplier: 10,
  target
 }, {
  has() {
   hasTrapCalls += 1;
   throw new Error('Proxy has trap must not run');
  },
  get() {
   getTrapCalls += 1;
   throw new Error('Proxy get trap must not run');
  },
  getPrototypeOf() {
   throw new Error('uninspectable Mirror Aegis option prototype');
  }
 });
 assert.throws(
  () => api.effects.mirrorAegisCounter(options),
  error => error.code === 'STRATEGY_MIRROR_AEGIS_INPUT_INVALID'
   && error.field === 'outgoingMultiplier'
 );
 assert.equal(hasTrapCalls, 0);
 assert.equal(getTrapCalls, 0);
 assert.deepEqual(mirrorAegisHpShield(target), before,
  'prototype reflection failure must reject before HP/shield mutation');
}

// A Proxy nested one level into the prototype chain can fail descriptor
// inspection too; normalize that error before touching the recipient.
{
 const target = damageTarget({ id: 'proxy-prototype-descriptor-trap-target', hp: 100, maxHP: 100 });
 const before = mirrorAegisHpShield(target);
 let hasTrapCalls = 0;
 let getTrapCalls = 0;
 const prototype = new Proxy({}, {
  getOwnPropertyDescriptor() {
   throw new Error('prototype descriptor reflection unavailable');
  }
 });
 const options = new Proxy({
  balancedDamageBase: 2,
  counterMultiplier: 10,
  target
 }, {
  has() {
   hasTrapCalls += 1;
   throw new Error('Proxy has trap must not run');
  },
  get() {
   getTrapCalls += 1;
   throw new Error('Proxy get trap must not run');
  },
  getPrototypeOf() {
   return prototype;
  }
 });
 assert.throws(
  () => api.effects.mirrorAegisCounter(options),
  error => error.code === 'STRATEGY_MIRROR_AEGIS_INPUT_INVALID'
   && error.field === 'outgoingMultiplier'
 );
 assert.equal(hasTrapCalls, 0);
 assert.equal(getTrapCalls, 0);
 assert.deepEqual(mirrorAegisHpShield(target), before,
  'prototype descriptor trap failure must precede all target mutation');
}

// A hostile Proxy can report itself as its own prototype while its target
// remains extensible. The visited-set guard must reject this cycle promptly,
// without using [[HasProperty]] or touching the target.
{
 const target = damageTarget({ id: 'proxy-prototype-cycle-target', hp: 100, maxHP: 100 });
 const before = mirrorAegisHpShield(target);
 let proxyOptions;
 let prototypeReads = 0;
 let hasTrapCalls = 0;
 proxyOptions = new Proxy({
  balancedDamageBase: 2,
  counterMultiplier: 10,
  target
 }, {
  has() {
   hasTrapCalls += 1;
   throw new Error('has trap must not run');
  },
  getPrototypeOf() {
   prototypeReads += 1;
   return proxyOptions;
  }
 });
 assert.throws(
  () => api.effects.mirrorAegisCounter(proxyOptions),
  error => error.code === 'STRATEGY_MIRROR_AEGIS_INPUT_INVALID'
   && error.field === 'outgoingMultiplier'
 );
 assert.equal(prototypeReads, 2,
  'the repeated prototype must be detected on the first cycle');
 assert.equal(hasTrapCalls, 0,
  'cycle rejection must not invoke the Proxy has trap');
 assert.deepEqual(mirrorAegisHpShield(target), before,
  'cyclic prototype rejection must precede all target mutation');
}

// A hostile Proxy can synthesize a fresh prototype at every step, so
// cycle detection alone is insufficient. The 64-level bound must stop the
// walk with a typed rejection and leave the recipient unchanged.
{
 const target = damageTarget({ id: 'proxy-prototype-depth-target', hp: 100, maxHP: 100 });
 const before = mirrorAegisHpShield(target);
 let prototypeReads = 0;
 let hasTrapCalls = 0;
 let getTrapCalls = 0;
 function freshPrototype() {
  return new Proxy({}, {
   getPrototypeOf() {
    prototypeReads += 1;
    return freshPrototype();
   }
  });
 }
 const options = new Proxy({
  balancedDamageBase: 2,
  counterMultiplier: 10,
  target
 }, {
  has() {
   hasTrapCalls += 1;
   throw new Error('has trap must not run');
  },
  get() {
   getTrapCalls += 1;
   throw new Error('get trap must not run');
  },
  getPrototypeOf() {
   prototypeReads += 1;
   return freshPrototype();
  }
 });
 assert.throws(
  () => api.effects.mirrorAegisCounter(options),
  error => error.code === 'STRATEGY_MIRROR_AEGIS_INPUT_INVALID'
   && error.field === 'outgoingMultiplier'
 );
 assert.ok(prototypeReads > 1 && prototypeReads <= 65,
  'fresh prototype synthesis must be stopped by the 64-level ceiling with a finite trap count');
 assert.equal(hasTrapCalls, 0,
  'fresh prototype rejection must not invoke Proxy has');
 assert.equal(getTrapCalls, 0,
  'fresh prototype rejection must not read Proxy values');
 assert.deepEqual(mirrorAegisHpShield(target), before,
  'fresh prototype rejection must precede all HP/shield mutation');
}

const zeroTarget = damageTarget({ id: 'explicit-zero-target', hp: 100, maxHP: 100 });
const zeroBefore = structuredClone(zeroTarget);
const zeroFactor = api.effects.mirrorAegisCounter({
 balancedDamageBase: 100,
 counterMultiplier: 0,
 target: zeroTarget
});
assert.equal(zeroFactor.input, 0);
assert.equal(zeroFactor.targetId,'explicit-zero-target',
 'an explicit zero no-op still returns the target identity');
assert.equal(zeroFactor.formula.counterMultiplier, 0);
assert.deepEqual(zeroTarget, zeroBefore,
 'an explicit zero counter factor is a valid no-op, not a missing/default factor');

const missingBaseTarget = damageTarget({ id: 'missing-base-target', hp: 100, maxHP: 100 });
const missingBaseBefore = structuredClone(missingBaseTarget);
assert.throws(
 () => api.effects.mirrorAegisCounter({ counterMultiplier: 10, target: missingBaseTarget }),
 TypeError,
 'an absent balanced base must not be silently treated as zero'
);
assert.deepEqual(missingBaseTarget, missingBaseBefore);

const belowHalfTarget = damageTarget({ id: 'below-half-target', hp: 100, maxHP: 100 });
const belowHalf = api.effects.mirrorAegisCounter({
 balancedDamageBase: 2.98,
 counterMultiplier: 1,
 target: belowHalfTarget
});
assert.equal(belowHalf.input, 1,
 'an exact decimal product of 1.49 rounds down, unlike the 1.5 half-up case above');
assert.equal(belowHalfTarget.hp, 99);

// Damage input is a formula value before the target's independent shield
// absorption. This checks the helper result rather than treating HP loss as
// identical to the computed counter input.
const shieldTarget = api.effects.makeCombatant({
 id: 'counter-shield-target', side: 'enemy', maxHP: 100, hp: 100, shield: 3,
 resource: 25, resourceMax: 100, advancedResourceName: 'Oath', class: 'Paladin',
 attackCore: 100, attackEquipment: 20, defenseCore: 100, defenseEquipment: 20,
 critChance: 0, critMultiplier: 1, retaliationCritChance: 0, retaliationCritMultiplier: 1,
 evadeChance: 0, tokens: 100, tokensMax: 100, chaosMarks: 0
});
const shieldedCounter = api.effects.mirrorAegisCounter({
 balancedDamageBase: 2,
 counterMultiplier: 10,
 target: shieldTarget
});
assert.equal(shieldedCounter.input, 10);
assert.equal(shieldedCounter.blocked, 3);
assert.equal(shieldedCounter.dealt, 7);
assert.equal(shieldTarget.shield, 0);
assert.equal(shieldTarget.hp, 93);

// Every supplied factor must be a finite nonnegative number. Rejections happen
// during formula preflight and must not partially apply damage to the target.
const invalidFactorCases = [
 ['balancedDamageBase', true],
 ['balancedDamageBase', false],
 ['balancedDamageBase', '100'],
 ['balancedDamageBase', null],
 ['balancedDamageBase', undefined],
 ['balancedDamageBase', -1],
 ['balancedDamageBase', NaN],
 ['balancedDamageBase', Infinity],
 ['balancedDamageBase', -Infinity],
 ['balancedDamageBase', {}],
 ['counterMultiplier', undefined],
 ['counterMultiplier', true],
 ['counterMultiplier', '10'],
 ['counterMultiplier', null],
 ['counterMultiplier', -1],
 ['counterMultiplier', NaN],
 ['counterMultiplier', Infinity],
 ['outgoingMultiplier', false],
 ['outgoingMultiplier', '1'],
 ['outgoingMultiplier', null],
 ['outgoingMultiplier', -1],
 ['outgoingMultiplier', NaN],
 ['targetDamageTakenMultiplier', true],
 ['targetDamageTakenMultiplier', '1'],
 ['targetDamageTakenMultiplier', null],
 ['targetDamageTakenMultiplier', -1],
 ['targetDamageTakenMultiplier', Infinity],
 ['globalDamageMultiplier', false],
 ['globalDamageMultiplier', '0.5'],
 ['globalDamageMultiplier', null],
 ['globalDamageMultiplier', -1],
 ['globalDamageMultiplier', NaN]
];
for (const [index, [factor, value]] of invalidFactorCases.entries()) {
 const target = damageTarget({ id: 'invalid-factor-target-' + index, hp: 100, maxHP: 100 });
 const before = mirrorAegisHpShield(target);
 assert.throws(
  () => api.effects.mirrorAegisCounter({
   balancedDamageBase: 100,
   counterMultiplier: 10,
   target,
   [factor]: value
  }),
  TypeError,
  factor + ' must reject malformed factor value ' + String(value)
 );
 assert.deepEqual(mirrorAegisHpShield(target), before,
  factor + ' rejection must occur before target damage or shield mutation');
}

const overflowTarget = damageTarget({ id: 'overflow-factor-target', hp: 100, maxHP: 100 });
const overflowBefore = structuredClone(overflowTarget);
assert.throws(
 () => api.effects.mirrorAegisCounter({
  balancedDamageBase: Number.MAX_SAFE_INTEGER,
  counterMultiplier: 10,
  target: overflowTarget
 }),
 RangeError,
 'a rounded counter input beyond the safe integer range must be rejected'
);
assert.deepEqual(overflowTarget, overflowBefore,
 'overflow rejection must leave the target unchanged');

assert.throws(()=>api.effects.mirrorAegisCounter({
 balancedDamageBase: 100, counterMultiplier: 10, target: null
}),TypeError);


function mirrorAegisHpShield(target) {
 return { hp: target.hp, shield: target.shield };
}
function assertInvalidMirrorAegisTargetId(target, label) {
 const before = mirrorAegisHpShield(target);
 assert.throws(
  () => api.effects.mirrorAegisCounter({
   balancedDamageBase: 100, counterMultiplier: 10, target
  }),
  error => error?.code === 'STRATEGY_MIRROR_AEGIS_TARGET_ID_INVALID'
    && error.field === 'target.id',
  label + ' must reject an unaddressable target before damage'
 );
 assert.deepEqual(mirrorAegisHpShield(target), before,
  label + ' must reject before HP/shield mutation');
}

{
 const missingIdTarget = damageTarget({id:'remove-this-id',hp:100,maxHP:100});
 delete missingIdTarget.id;
 assertInvalidMirrorAegisTargetId(missingIdTarget,'missing own target id');
}
{
 const inheritedIdTarget = damageTarget({id:'remove-this-id',hp:100,maxHP:100});
 delete inheritedIdTarget.id;
 Object.setPrototypeOf(inheritedIdTarget,{id:'inherited-counter-target'});
 assertInvalidMirrorAegisTargetId(inheritedIdTarget,'inherited target id');
}
{
 const accessorIdTarget = damageTarget({id:'replace-this-id',hp:100,maxHP:100});
 delete accessorIdTarget.id;
 let getterCalls = 0;
 Object.defineProperty(accessorIdTarget,'id',{
  enumerable:true, configurable:true,
  get(){ getterCalls += 1; return 'accessor-counter-target'; }
 });
 const before = mirrorAegisHpShield(accessorIdTarget);
 assert.throws(
  () => api.effects.mirrorAegisCounter({
   balancedDamageBase:100,counterMultiplier:10,target:accessorIdTarget
  }),
  error => error?.code === 'STRATEGY_MIRROR_AEGIS_TARGET_ID_INVALID'
    && error.field === 'target.id'
 );
 assert.equal(getterCalls,0,'target identity accessor must not execute');
 assert.deepEqual(mirrorAegisHpShield(accessorIdTarget),before,
  'accessor-backed target identity rejects before HP/shield mutation');
}
{
 const objectIdTarget = damageTarget({id:'replace-this-id',hp:100,maxHP:100});
 let coercionCalls = 0;
 objectIdTarget.id = new Proxy({},{
  get(_target,key) {
   if(key === Symbol.toPrimitive || key === 'toString' || key === 'valueOf') {
    coercionCalls += 1;
    return ()=>'object-counter-target';
   }
   return undefined;
  }
 });
 const before = mirrorAegisHpShield(objectIdTarget);
 assert.throws(
  () => api.effects.mirrorAegisCounter({
   balancedDamageBase:100,counterMultiplier:10,target:objectIdTarget
  }),
  error => error?.code === 'STRATEGY_MIRROR_AEGIS_TARGET_ID_INVALID'
    && error.field === 'target.id'
 );
 assert.equal(coercionCalls,0,'object-valued target id must not be coerced');
 assert.deepEqual(mirrorAegisHpShield(objectIdTarget),before,
  'object-valued target identity rejects before HP/shield mutation');
}
{
 const target = damageTarget({id:'proxy-counter-target',hp:100,maxHP:100});
 const before = mirrorAegisHpShield(target);
 const nestedThrown = {};
 let nestedCodeGetterCalls = 0;
 Object.defineProperty(nestedThrown,'code',{
  get(){ nestedCodeGetterCalls += 1; return 'unexpected'; }
 });
 let descriptorTrapCalls = 0;
 const targetProxy = new Proxy(target,{
  getOwnPropertyDescriptor(inner,key) {
   if(key === 'id') {
    descriptorTrapCalls += 1;
    throw nestedThrown;
   }
   return Reflect.getOwnPropertyDescriptor(inner,key);
  }
 });
 assert.throws(
  () => api.effects.mirrorAegisCounter({
   balancedDamageBase:100,counterMultiplier:10,target:targetProxy
  }),
  error => error?.code === 'STRATEGY_MIRROR_AEGIS_TARGET_ID_INVALID'
    && error.field === 'target.id'
 );
 assert.equal(descriptorTrapCalls,1,
  'the target ID descriptor is inspected before damage');
 assert.equal(nestedCodeGetterCalls,0,
  'reflection-thrown values are not inspected during error normalization');
 assert.deepEqual(mirrorAegisHpShield(target),before,
  'a target ID reflection failure rejects before HP/shield mutation');
}
{
 const target = damageTarget({id:'descriptor-only-proxy-target',hp:100,maxHP:100});
 const before = mirrorAegisHpShield(target);
 let idGetCalls = 0;
 const targetProxy = new Proxy(target,{
  get(inner,key,receiver) {
   if(key === 'id') {
    idGetCalls += 1;
    throw new Error('captured recipient ID must not be read through Proxy get');
   }
   return Reflect.get(inner,key,receiver);
  }
 });
 const result = api.effects.mirrorAegisCounter({
  balancedDamageBase:2,counterMultiplier:0,target:targetProxy
 });
 assert.equal(result.targetId,'descriptor-only-proxy-target',
  'the no-op outcome uses the ID captured through its own data descriptor');
 assert.equal(idGetCalls,0,
  'the helper constructs the outcome identity without an ordinary target.id read');
 assert.deepEqual(mirrorAegisHpShield(target),before,
  'the explicit zero counter remains a no-mutation control');
}

{
 const numericIdTarget = damageTarget({id:'replace-with-number',hp:100,maxHP:100});
 numericIdTarget.id = 542001;
 const result = api.effects.mirrorAegisCounter({
  balancedDamageBase:2,counterMultiplier:10,target:numericIdTarget
 });
 assert.equal(result.targetId,'542001',
  'a safe-integer primitive target ID is normalized to the string event identity');
 assert.equal(numericIdTarget.hp,90);
}

console.log('R542 Mirror Aegis R182 audit passed: 15 exact Runic Energy 5v5 target siblings; Arcane Charge and 1v1 quarantined; standalone helper explicit counter-factor/zero/half-up/shield and malformed-factor/overflow boundaries pass; no attack Engine integration or historical source-field mapping, trigger, activation or target-selection claim; Tier 1 only');
