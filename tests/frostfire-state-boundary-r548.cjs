'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const skillRiders = require('../data/skill_riders.json');

const { makeCombatant, addFrostfire, tickFrostfireWhenDue } = api.effects;

function makeStatusProcExchange() {
  const attacker=makeCombatant({
    id:'frostfire-proc-attacker',side:'ally',maxHP:10000000,hp:10000000,shield:0,
    class:'Archer',attackCore:1600,attackEquipment:320,defenseCore:500,defenseEquipment:100,
    critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,
    evadeChance:0,chaosMarks:0,resource:0,resourceMax:100,
    advancedResourceName:'Focus'
  });
  const defender=makeCombatant({
    id:'frostfire-proc-defender',side:'enemy',maxHP:10000000,hp:10000000,shield:0,
    class:'Paladin',attackCore:800,attackEquipment:100,defenseCore:500,defenseEquipment:100,
    critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,
    evadeChance:0,chaosMarks:0,resource:25,resourceMax:100,
    advancedResourceName:'Oath'
  });
  const before=JSON.stringify({attacker,defender});
  return {
    attacker,defender,before,
    run(procConfig) {
      return api.engine.resolveAttack({
        attacker,defender,skill:{name:'__frostfire_proc_contract__'},
        eventKey:'frostfire-proc-preflight',rng:new api.triggers.RandomStream(54802),procConfig
      });
    },
    assertUnchanged() {
      assert.equal(JSON.stringify({attacker,defender}),before,
        'invalid Frostfire/proc inputs must reject before exchange state mutates');
    }
  };
}

for(const proc of [
  {effect:'frostfire',name:'bad-total-fraction',chance:1,recipient:'defender',totalDamage:1.5},
  {effect:'frostfire',name:'bad-total-negative',chance:1,recipient:'defender',totalDamage:-1},
  {effect:'frostfire',name:'bad-duration-zero',chance:1,recipient:'defender',totalDamage:100,duration:0},
  {effect:'frostfire',name:'bad-rate-type',chance:1,recipient:'defender',rate:'0.1'}
]) {
  const exchange=makeStatusProcExchange();
  assert.throws(()=>exchange.run([proc]),
    error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID');
  exchange.assertUnchanged();
}

{
  const exchange=makeStatusProcExchange();
  assert.throws(()=>exchange.run([{
    effect:'frostfire',name:'unsafe-total-damage',chance:1,recipient:'defender',
    totalDamage:Number.MAX_SAFE_INTEGER+1
  }]),error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID' && error.field==='totalDamage');
  exchange.assertUnchanged();
}

// An explicit total wins over rate calculation, but rate is still surfaced in
// the result metadata. An object-valued rate must not escape that result.
let explicitTotalRateGetterCalls=0;
let explicitTotalRateCoercions=0;
const hostileExplicitTotalRate={};
Object.defineProperty(hostileExplicitTotalRate,'nested',{
  enumerable:true,get(){explicitTotalRateGetterCalls+=1;return 'not-read';}
});
Object.defineProperty(hostileExplicitTotalRate,Symbol.toPrimitive,{
  get(){
    explicitTotalRateGetterCalls+=1;
    return ()=>{explicitTotalRateCoercions+=1;throw new Error('explicit-total rate coercion must not execute');};
  }
});
const explicitTotalRateExchange=makeStatusProcExchange();
assert.throws(()=>explicitTotalRateExchange.run([{
  effect:'frostfire',name:'explicit-total-hostile-rate',chance:1,recipient:'defender',
  totalDamage:100,rate:hostileExplicitTotalRate
}]),error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID' && error.field==='rate');
assert.equal(explicitTotalRateGetterCalls,0,'explicit-total rate objects must not be inspected');
assert.equal(explicitTotalRateCoercions,0,'explicit-total rate objects must not be coerced');
explicitTotalRateExchange.assertUnchanged();

// A finite nonnegative rate remains valid alongside an authoritative explicit
// total; explicit-total precedence and numeric metadata remain unchanged.
const explicitTotalNumericRateExchange=makeStatusProcExchange();
const explicitTotalNumericRateResult=explicitTotalNumericRateExchange.run([{
  effect:'frostfire',name:'explicit-total-with-numeric-rate',chance:1,recipient:'defender',
  totalDamage:100,rate:0.1
}]);
assert.equal(explicitTotalNumericRateResult.procs[0].applied.rate,0.1);
assert.equal(explicitTotalNumericRateResult.procs[0].applied.rateSource,'explicit_total');
assert.equal(explicitTotalNumericRateExchange.defender.frostfireEffects[0].remainingDamage,100);

let rateGetterCalls=0;
const accessorRate={effect:'frostfire',name:'accessor-rate',chance:1,recipient:'defender',duration:2};
Object.defineProperty(accessorRate,'rate',{enumerable:true,get(){rateGetterCalls+=1;return 0.1;}});
const accessorRateExchange=makeStatusProcExchange();
assert.throws(()=>accessorRateExchange.run([accessorRate]),
  error=>error.code==='STRATEGY_PROC_CONFIG_INVALID' && error.field==='rate');
assert.equal(rateGetterCalls,0,'Frostfire proc accessors must never execute');
accessorRateExchange.assertUnchanged();

const inheritedDuration=Object.create({duration:2});
Object.assign(inheritedDuration,{effect:'frostfire',name:'inherited-duration',chance:1,recipient:'defender',totalDamage:100});
const inheritedDurationExchange=makeStatusProcExchange();
assert.throws(()=>inheritedDurationExchange.run([inheritedDuration]),
  error=>error.code==='STRATEGY_PROC_CONFIG_INVALID');
inheritedDurationExchange.assertUnchanged();

let unitIdCoercions=0;
const hostileUnitId={
  [Symbol.toPrimitive]() { unitIdCoercions+=1; throw new Error('unitId coercion must not execute'); }
};
const hostileUnitIdExchange=makeStatusProcExchange();
assert.throws(()=>hostileUnitIdExchange.run([{
  effect:'frostfire',name:'hostile-unit-id',chance:1,recipient:'defender',
  duration:2,useObservedProfile:true,unitId:hostileUnitId
}]),error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID' && error.field==='unitId');
assert.equal(unitIdCoercions,0,'Frostfire unitId coercion hooks must never execute');
hostileUnitIdExchange.assertUnchanged();

const invalidProfileFlagExchange=makeStatusProcExchange();
assert.throws(()=>invalidProfileFlagExchange.run([{
  effect:'frostfire',name:'invalid-profile-flag',chance:1,recipient:'defender',
  duration:2,useObservedProfile:'true'
}]),error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID' && error.field==='useObservedProfile');
invalidProfileFlagExchange.assertUnchanged();

const nullProfileFlagExchange=makeStatusProcExchange();
assert.throws(()=>nullProfileFlagExchange.run([{
  effect:'frostfire',name:'null-profile-flag',chance:1,recipient:'defender',
  duration:2,useObservedProfile:null
}]),error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID' && error.field==='useObservedProfile');
nullProfileFlagExchange.assertUnchanged();

// Primitive identifiers retain the strict historical/current-loadout gate.
// The historical profile exists, but without current confirmation its rate
// remains unavailable to Engine damage application.
const historicalProfileExchange=makeStatusProcExchange();
const historicalProfileResult=historicalProfileExchange.run([{
  effect:'frostfire',name:'historical-profile-remains-unresolved',chance:1,
  recipient:'defender',useObservedProfile:true,unitId:'12484'
}]);
assert.equal(historicalProfileResult.procs[0].applied.status,'historical_profile_not_currently_confirmed');
assert.equal(historicalProfileResult.procs[0].applied.profile.unitId,'12484');
assert.equal(Object.hasOwn(historicalProfileResult.procs[0].applied.profile,'rate'),false);
assert.deepEqual(historicalProfileExchange.defender.frostfireEffects,[]);

// A finite numeric unit identity is also accepted. Explicit null keeps the
// existing nullish fallback to the attacking unit identity.
const numericUnitIdExchange=makeStatusProcExchange();
const numericUnitIdResult=numericUnitIdExchange.run([{
  effect:'frostfire',name:'numeric-unit-id',chance:1,recipient:'defender',
  useObservedProfile:true,unitId:12484
}]);
assert.equal(numericUnitIdResult.procs[0].applied.status,'historical_profile_not_currently_confirmed');
assert.equal(numericUnitIdResult.procs[0].applied.profile.unitId,'12484');

const nullUnitIdExchange=makeStatusProcExchange();
const nullUnitIdResult=nullUnitIdExchange.run([{
  effect:'frostfire',name:'null-unit-id-falls-back-to-attacker',chance:1,
  recipient:'defender',useObservedProfile:true,unitId:null
}]);
assert.equal(nullUnitIdResult.procs[0].applied.status,'not_observed');
assert.equal(nullUnitIdResult.procs[0].applied.profile.unitId,nullUnitIdExchange.attacker.id);

let criticalSourceCoercions=0;
const hostileCriticalSource={
  [Symbol.toPrimitive]() { criticalSourceCoercions+=1; throw new Error('critical source coercion must not execute'); }
};
const criticalSourceExchange=makeStatusProcExchange();
assert.throws(()=>criticalSourceExchange.run([{
  effect:'crit_curse',name:'hostile-critical-source',chance:1,recipient:'defender',
  source:hostileCriticalSource
}]),error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID' && error.field==='source');
assert.equal(criticalSourceCoercions,0,'critical curse source must be a primitive label before mutation');
criticalSourceExchange.assertUnchanged();

let varkhorynSourceCoercions=0;
const hostileVarkhorynSource={
  [Symbol.toPrimitive]() { varkhorynSourceCoercions+=1; throw new Error('Varkhoryn source coercion must not execute'); }
};
const varkhorynSourceExchange=makeStatusProcExchange();
assert.throws(()=>varkhorynSourceExchange.run([{
  effect:'varkhoryn_curse',name:'hostile-varkhoryn-source',chance:1,recipient:'defender',
  curse:'attack_down',source:hostileVarkhorynSource
}]),error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID' && error.field==='source');
assert.equal(varkhorynSourceCoercions,0,'Varkhoryn source must be a primitive label before mutation');
varkhorynSourceExchange.assertUnchanged();

let varkhorynCurseCoercions=0;
const hostileCurse={
  [Symbol.toPrimitive]() { varkhorynCurseCoercions+=1; throw new Error('Varkhoryn curse coercion must not execute'); }
};
const varkhorynCurseExchange=makeStatusProcExchange();
assert.throws(()=>varkhorynCurseExchange.run([{
  effect:'varkhoryn_curse',name:'hostile-varkhoryn-curse',chance:1,recipient:'defender',
  curse:hostileCurse
}]),error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID' && error.field==='curse');
assert.equal(varkhorynCurseCoercions,0,'Varkhoryn curse labels must be primitive strings before mutation');
varkhorynCurseExchange.assertUnchanged();

// Unknown primitive curse labels retain the existing explicit unknown-outcome
// disposition and never synthesize a curse application.
const unknownCurseExchange=makeStatusProcExchange();
const unknownCurseResult=unknownCurseExchange.run([{
  effect:'varkhoryn_curse',name:'unknown-primitive-curse',chance:1,recipient:'defender',
  curse:'not_in_the_captured_outcome_set'
}]);
assert.equal(unknownCurseResult.procs[0].applied.status,'unknown_curse_outcome');
assert.equal(unknownCurseResult.procs[0].applied.applied,false);
assert.equal(unknownCurseExchange.defender.effects.some(x=>x.key==='attack_core'),false);

let manaGetterCalls=0;
const accessorManaShield={effect:'mana_shield',name:'accessor-mana-shield',chance:1,recipient:'defender',
  rate:0.1,coreAttackUsed:100};
Object.defineProperty(accessorManaShield,'flatBonus',{enumerable:true,get(){manaGetterCalls+=1;return 1;}});
const accessorManaExchange=makeStatusProcExchange();
const accessorManaResult=accessorManaExchange.run([accessorManaShield]);
assert.equal(manaGetterCalls,0,'Mana Shield helper inputs must be snapshotted without getter execution');
assert.equal(accessorManaResult.procs[0].status,'unknown_probability');
assert.equal(accessorManaResult.procs[0].triggered,null);
assert.equal(accessorManaResult.procs[0].reason,'actor_trigger_profile_required_no_sample');
assert.equal(accessorManaResult.procs[0].recipientId,null);
assert.equal(Object.hasOwn(accessorManaResult.procs[0],'probability'),false);
assert.deepEqual(accessorManaResult.procs[0].applied,{
  status:'trigger_eligibility_unknown_no_sample',
  reason:'actor_trigger_profile_required_no_sample',
  sampled:false
},'Mana Shield trigger uncertainty takes precedence over validating its amount payload');
assert.equal(accessorManaExchange.defender.shield,0);

const elementAccessorExchange=makeStatusProcExchange();
let elementGetterCalls=0;
const elementArray=[];
Object.defineProperty(elementArray,'0',{enumerable:true,configurable:true,get(){elementGetterCalls+=1;return {effect:'frostfire'};}});
elementArray.length=1;
assert.throws(()=>elementAccessorExchange.run(elementArray),
  error=>error.code==='STRATEGY_PROC_CONFIG_INVALID');
assert.equal(elementGetterCalls,0,'proc array accessors must never execute');
elementAccessorExchange.assertUnchanged();

// Explicit aggregate damage remains the only admitted Frostfire application
// input here; absent duration still uses the existing nullish default of two.
const validExchange=makeStatusProcExchange();
const validResult=validExchange.run([{
  effect:'frostfire',name:'explicit-total-default-duration',chance:1,
  recipient:'defender',totalDamage:100
}]);
assert.equal(validResult.procs[0].applied.applied,true);
assert.equal(validExchange.defender.frostfireEffects.length,1);
assert.equal(validExchange.defender.frostfireEffects[0].remainingDamage,100);
assert.equal(validExchange.defender.frostfireEffects[0].turnsRemaining,2);

// Frostfire is one recipient-owned active status, not one status per applier.
// A later application from a different actor replaces the same active row.
{
  const exchange = makeStatusProcExchange();
  const first = exchange.run([{
    effect: 'frostfire', name: 'first-applier', chance: 1,
    recipient: 'defender', totalDamage: 80, duration: 2
  }]);
  assert.equal(first.procs[0].applied.applied, true);
  assert.equal(first.procs[0].applied.refreshed, false);
  assert.equal(first.procs[0].applied.replacedActiveCount, 0);
  assert.equal(exchange.defender.frostfireEffects.length, 1);
  assert.equal(exchange.defender.frostfireEffects[0].remainingDamage, 80);

  const secondAttacker = makeCombatant({
    id: 'frostfire-proc-second-applier', side: 'ally',
    maxHP: 10000000, hp: 10000000, shield: 0,
    class: 'Archer', attackCore: 1600, attackEquipment: 320,
    defenseCore: 500, defenseEquipment: 100,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, chaosMarks: 0, resource: 0, resourceMax: 100,
    advancedResourceName: 'Focus'
  });
  assert.notEqual(secondAttacker.id, exchange.attacker.id,
    'the refresh must be issued by a distinct source actor');
  const second = api.engine.resolveAttack({
    attacker: secondAttacker,
    defender: exchange.defender,
    skill: { name: '__frostfire_proc_contract__' },
    eventKey: 'frostfire-proc-preflight-second-applier',
    rng: new api.triggers.RandomStream(54803),
    procConfig: [{
      effect: 'frostfire', name: 'second-applier-refresh', chance: 1,
      recipient: 'defender', totalDamage: 120, duration: 3
    }]
  });
  assert.equal(second.procs[0].applied.applied, true);
  assert.equal(second.procs[0].applied.refreshed, true);
  assert.equal(second.procs[0].applied.replacedActiveCount, 1);
  assert.equal(second.procs[0].applied.activeEffects, 1);
  assert.equal(exchange.defender.frostfireEffects.length, 1,
    'cross-applier refresh must not create a second active recipient status');
  assert.deepEqual(exchange.defender.frostfireEffects[0], {
    remainingDamage: 120, turnsRemaining: 3, totalDamage: 120, turns: 3
  }, 'the later applier refresh replaces the prior active damage/clock tuple');
}

// An explicit zero total remains a no-op rather than an invalid helper call.
const zeroTotalExchange=makeStatusProcExchange();
const zeroTotalResult=zeroTotalExchange.run([{
  effect:'frostfire',name:'explicit-zero-total',chance:1,recipient:'defender',totalDamage:0
}]);
assert.equal(zeroTotalResult.procs[0].applied.status,'no_frostfire_damage');
assert.deepEqual(zeroTotalExchange.defender.frostfireEffects,[]);


//
// Public Frostfire refresh/tick calls run after caller-owned Proxy callbacks.
// A callback can replace the ambient reflection API; subsequent snapshots and
// parent commits must keep using the helpers captured when effects.js loaded.
//
{
  const unit = makeCombatant({
    id: 'frostfire-refresh-after-proxy-poisons-reflection',
    side: 'enemy', maxHP: 1000, hp: 1000
  });
  addFrostfire(unit, 80, 2);
  const before = unit.frostfireEffects;
  const originalDescriptorMethod = Object.getOwnPropertyDescriptor;
  const originalMethodDescriptor = originalDescriptorMethod(Object, 'getOwnPropertyDescriptor');
  let poisonInstalled = false;
  let poisonedCalls = 0;
  const poisonReflection = () => {
    if (poisonInstalled) return;
    poisonInstalled = true;
    Object.defineProperty(Object, 'getOwnPropertyDescriptor', {
      value() {
        poisonedCalls += 1;
        throw new Error('ambient descriptor lookup must not run after Frostfire target preflight');
      },
      writable: originalMethodDescriptor.writable,
      enumerable: originalMethodDescriptor.enumerable,
      configurable: originalMethodDescriptor.configurable
    });
  };
  const proxy = new Proxy(unit, {
    get(target, key, receiver) {
      if (key === 'slotVacant') poisonReflection();
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'slotVacant') poisonReflection();
      return originalDescriptorMethod(target, key);
    }
  });
  let result;
  try {
    result = addFrostfire(proxy, 120, 3);
  } finally {
    Object.defineProperty(Object, 'getOwnPropertyDescriptor', originalMethodDescriptor);
  }
  assert.equal(poisonInstalled, true, 'Frostfire refresh reaches the caller-owned target callback');
  assert.equal(poisonedCalls, 0, 'Frostfire refresh uses captured reflection after target callbacks');
  assert.equal(result.refreshed, true);
  assert.equal(result.replacedActiveCount, 1);
  assert.notStrictEqual(unit.frostfireEffects, before, 'refresh replaces the target-scoped status container');
  assert.equal(unit.frostfireEffects.length, 1);
  assert.equal(unit.frostfireEffects[0].remainingDamage, 120);
  assert.equal(unit.frostfireEffects[0].turnsRemaining, 3);
}

{
  const unit = makeCombatant({
    id: 'frostfire-tick-after-proxy-poisons-reflection',
    side: 'enemy', maxHP: 1000, hp: 1000
  });
  addFrostfire(unit, 100, 2);
  const originalDescriptorMethod = Object.getOwnPropertyDescriptor;
  const originalMethodDescriptor = originalDescriptorMethod(Object, 'getOwnPropertyDescriptor');
  let poisonInstalled = false;
  let poisonedCalls = 0;
  const proxy = new Proxy(unit, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'frostfireEffects' && !poisonInstalled) {
        poisonInstalled = true;
        Object.defineProperty(Object, 'getOwnPropertyDescriptor', {
          value() {
            poisonedCalls += 1;
            throw new Error('ambient descriptor lookup must not run after Frostfire snapshot begins');
          },
          writable: originalMethodDescriptor.writable,
          enumerable: originalMethodDescriptor.enumerable,
          configurable: originalMethodDescriptor.configurable
        });
      }
      return originalDescriptorMethod(target, key);
    }
  });
  let events;
  try {
    events = tickFrostfireWhenDue(proxy);
  } finally {
    Object.defineProperty(Object, 'getOwnPropertyDescriptor', originalMethodDescriptor);
  }
  assert.equal(poisonInstalled, true, 'Frostfire tick reaches the caller-owned parent descriptor trap');
  assert.equal(poisonedCalls, 0, 'Frostfire tick uses captured reflection for all later snapshots');
  assert.equal(events.length, 1);
  assert.equal(events[0].dealt, 50);
  assert.equal(unit.hp, 950);
  assert.equal(unit.frostfireEffects.length, 1);
  assert.equal(unit.frostfireEffects[0].remainingDamage, 50);
  assert.equal(unit.frostfireEffects[0].turnsRemaining, 1);
}


//
// A first application to an empty target-owned array preserves the original
// Array#push mutation semantics, but uses the captured native function even
// if a caller-owned target callback poisons the page's Array.prototype.push.
//
{
  const unit = makeCombatant({
    id: 'frostfire-fresh-application-after-proxy-poisons-push',
    side: 'enemy', maxHP: 1000, hp: 1000
  });
  const existingEffects = unit.frostfireEffects;
  assert.equal(Array.isArray(existingEffects), true);
  assert.equal(existingEffects.length, 0);
  const originalPushDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'push');
  let poisonInstalled = false;
  let poisonedCalls = 0;
  const poisonPush = () => {
    if (poisonInstalled) return;
    poisonInstalled = true;
    Object.defineProperty(Array.prototype, 'push', {
      value() {
        poisonedCalls += 1;
        throw new Error('Frostfire must not dispatch through poisoned Array.prototype.push');
      },
      writable: originalPushDescriptor.writable,
      enumerable: originalPushDescriptor.enumerable,
      configurable: originalPushDescriptor.configurable
    });
  };
  const proxy = new Proxy(unit, {
    get(target, key, receiver) {
      if (key === 'slotVacant') poisonPush();
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'slotVacant') poisonPush();
      return Object.getOwnPropertyDescriptor(target, key);
    }
  });
  let result;
  try {
    result = addFrostfire(proxy, 40, 2);
  } finally {
    Object.defineProperty(Array.prototype, 'push', originalPushDescriptor);
  }
  assert.equal(poisonInstalled, true, 'fresh Frostfire application reaches the caller-owned target callback');
  assert.equal(poisonedCalls, 0, 'fresh Frostfire application uses captured Array#push after callback');
  assert.equal(result.applied, true);
  assert.equal(result.refreshed, false);
  assert.equal(result.replacedActiveCount, 0);
  assert.strictEqual(unit.frostfireEffects, existingEffects,
    'fresh application retains the existing target-owned effects array');
  assert.equal(existingEffects.length, 1);
  assert.equal(existingEffects[0].remainingDamage, 40);
  assert.equal(existingEffects[0].turnsRemaining, 2);
}


//
// In-place first application must reject a parent replaced by a retained-row
// descriptor callback instead of appending into the now-detached old array.
//
{
  const unit = makeCombatant({
    id: 'frostfire-append-stale-parent-after-row-callback',
    side: 'enemy', maxHP: 1000, hp: 1000
  });
  const originalRow = { remainingDamage: 0, turnsRemaining: 0, totalDamage: 0, turns: 0 };
  const originalEffects = [originalRow];
  const replacementEffects = [
    { remainingDamage: 20, turnsRemaining: 1, totalDamage: 20, turns: 1 }
  ];
  let reentered = false;
  const proxiedEffects = new Proxy(originalEffects, {
    getOwnPropertyDescriptor(target, key) {
      if (key === '0' && !reentered) {
        reentered = true;
        unit.frostfireEffects = replacementEffects;
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  unit.frostfireEffects = proxiedEffects;
  assert.throws(() => addFrostfire(unit, 40, 2), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects'
      && error.reason === 'destination_changed_after_preflight');
  assert.equal(reentered, true,
    'the retained row callback must run during first-application snapshotting');
  assert.strictEqual(unit.frostfireEffects, replacementEffects,
    'fresh application must preserve a newer parent installed during snapshotting');
  assert.strictEqual(proxiedEffects.length, 1,
    'fresh application must not append to the detached pre-callback array');
  assert.deepEqual(originalRow, {
    remainingDamage: 0, turnsRemaining: 0, totalDamage: 0, turns: 0
  });
}


console.log('R548 real resolveAttack Frostfire proc boundary passed: own-data/accessor/inherited/element validation precedes all mutation; explicit totals and nullish two-turn default remain intact without source-formula inference');
const lifecycle = api.nativeTurnPreparation.createNativeTurnLifecycle();

assert.equal(typeof makeCombatant, 'function');
assert.equal(typeof addFrostfire, 'function');
assert.equal(typeof tickFrostfireWhenDue, 'function');
assert.equal(typeof lifecycle.prepareActorTurn, 'function');

// The application helper reads the parent status field only through its own
// data descriptor. An own accessor is rejected without executing its getter.
{
  const unit = makeCombatant({
    id: 'frostfire-application-parent-accessor',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  let getterCalls = 0;
  Object.defineProperty(unit, 'frostfireEffects', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return []; }
  });
  assert.throws(() => addFrostfire(unit, 100, 2), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
}

// An inherited parent array is not accepted or mutated, and an inherited
// getter is not invoked as a fallback for the missing own field.
{
  const inheritedArray = [];
  const unit = makeCombatant({
    id: 'frostfire-application-parent-inherited',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  delete unit.frostfireEffects;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(unit));
  Object.defineProperty(prototype, 'frostfireEffects', {
    configurable: true,
    get() { getterCalls += 1; return inheritedArray; }
  });
  Object.setPrototypeOf(unit, prototype);
  assert.throws(() => addFrostfire(unit, 100, 2), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects' && error.reason === 'missing_own_data');
  assert.equal(getterCalls, 0);
  assert.deepEqual(inheritedArray, [], 'inherited Frostfire state must never be mutated');
}

// A Proxy [[Get]] cannot substitute a different parent array after its own
// descriptor has supplied the array that application will actually update.
{
  const unit = makeCombatant({
    id: 'frostfire-application-parent-proxy-get',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const descriptorArray = unit.frostfireEffects;
  const conflictingArray = [];
  let getCalls = 0;
  const proxy = new Proxy(unit, {
    get(target, property, receiver) {
      if (property === 'frostfireEffects') {
        getCalls += 1;
        return conflictingArray;
      }
      return Reflect.get(target, property, receiver);
    }
  });
  const result = addFrostfire(proxy, 100, 2);
  assert.equal(result.applied, true);
  assert.equal(getCalls, 0);
  assert.equal(descriptorArray.length, 1);
  assert.equal(descriptorArray[0].remainingDamage, 100);
  assert.deepEqual(conflictingArray, []);
}

// Refresh replaces the parent array, so a non-writable parent destination is
// rejected before the old active row or parent identity changes.
{
  const unit = makeCombatant({
    id: 'frostfire-application-parent-readonly-refresh',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const activeRow = { remainingDamage: 80, turnsRemaining: 2, totalDamage: 80, turns: 2 };
  const effectsArray = [activeRow];
  Object.defineProperty(unit, 'frostfireEffects', {
    configurable: true, enumerable: true, writable: false, value: effectsArray
  });
  assert.throws(() => addFrostfire(unit, 200, 2), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects' && error.reason === 'not_writable');
  assert.strictEqual(unit.frostfireEffects, effectsArray);
  assert.deepEqual(effectsArray, [activeRow]);
  assert.equal(activeRow.remainingDamage, 80);
  assert.equal(activeRow.turnsRemaining, 2);
}

// The captured damage split is tested only for an explicit aggregate total.
// The source catalogue still does not contain the inputs needed to construct
// a Frostfire application total, so this test must not imply formula support.
assert.equal(
  skillRiders.nonSkillEffects.Frostfire.tickFormulaStatus,
  'missing_required_input_fields'
);

const target = makeCombatant({
  id: 'frostfire-target',
  side: 'enemy',
  maxHP: 100000,
  hp: 100000
});

// Incomplete or out-of-domain explicit application values fail closed.
for (const [totalDamage, turns] of [
  [0, 2],
  [-1, 2],
  [1.5, 2],
  [100, 0],
  [100, -1],
  [100, 1.5],
  [Number.MAX_SAFE_INTEGER + 1, 2],
  [100, Number.MAX_SAFE_INTEGER + 1]
]) {
  assert.throws(() => addFrostfire(target, totalDamage, turns), TypeError);
}
assert.deepEqual(target.frostfireEffects, [],
  'unsafe incoming Frostfire totals and durations must not create a status');

// The maximum safe integer remains in-domain, while an existing unsafe active
// pair cannot be silently treated as expired and stacked beneath a new cast.
{
  const maximumSafeTarget = makeCombatant({
    id: 'frostfire-maximum-safe-counter-target',
    side: 'enemy',
    maxHP: 100000,
    hp: 100000
  });
  const accepted = addFrostfire(maximumSafeTarget, Number.MAX_SAFE_INTEGER, 1);
  assert.equal(accepted.applied, true);
  assert.equal(maximumSafeTarget.frostfireEffects[0].remainingDamage, Number.MAX_SAFE_INTEGER);
}
for (const [field, value] of [
  ['remainingDamage', Number.MAX_SAFE_INTEGER + 1],
  ['turnsRemaining', Number.MAX_SAFE_INTEGER + 1]
]) {
  const unsafeExisting = makeCombatant({
    id: 'frostfire-unsafe-existing-' + field,
    side: 'enemy',
    maxHP: 100000,
    hp: 100000
  });
  unsafeExisting.frostfireEffects = [{
    remainingDamage: 100,
    turnsRemaining: 2,
    totalDamage: 100,
    turns: 2
  }];
  unsafeExisting.frostfireEffects[0][field] = value;
  const before = JSON.stringify(unsafeExisting.frostfireEffects);
  assert.throws(() => addFrostfire(unsafeExisting, 200, 2), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID' && error.field === field);
  assert.equal(JSON.stringify(unsafeExisting.frostfireEffects), before,
    'an unsafe existing counter must fail before replacing or appending a Frostfire status');
}

// Captured target-scoped behavior: reapplication refreshes the one active
// effect rather than stacking an independent second Frostfire clock.
const firstApplication = addFrostfire(target, 800, 2);
assert.equal(firstApplication.applied, true);
assert.equal(firstApplication.refreshed, false);
const refresh = addFrostfire(target, 22375, 2);
assert.equal(refresh.applied, true);
assert.equal(refresh.refreshed, true);
assert.equal(refresh.replacedActiveCount, 1);
assert.equal(refresh.activeEffects, 1);
assert.equal(target.frostfireEffects.length, 1);
assert.equal(target.frostfireEffects[0].remainingDamage, 22375);
assert.equal(target.frostfireEffects[0].turnsRemaining, 2);

// Owner-start tick rounding carries the remainder forward. The two ticks
// conserve exactly the supplied total and do not infer the source formula.
const firstTick = tickFrostfireWhenDue(target);
assert.equal(firstTick.length, 1);
assert.equal(firstTick[0].tag, 'frostfire_tick');
assert.equal(firstTick[0].dealt, 11188);
assert.equal(firstTick[0].tickTurnsRemaining, 1);
assert.equal(target.frostfireEffects.length, 1);
assert.equal(target.frostfireEffects[0].remainingDamage, 11187);
assert.equal(target.frostfireEffects[0].turnsRemaining, 1);

const secondTick = tickFrostfireWhenDue(target);
assert.equal(secondTick.length, 1);
assert.equal(secondTick[0].dealt, 11187);
assert.equal(secondTick[0].tickTurnsRemaining, 0);
assert.equal(firstTick[0].dealt + secondTick[0].dealt, 22375);
assert.deepEqual(target.frostfireEffects, []);

// Reapplication after an expired row leaves historical bookkeeping in front of
// the new active target-scoped status. That inactive prefix must not suppress
// the single active Frostfire tick (nor change its conserved split).
{
  const unit = makeCombatant({
    id: 'frostfire-inactive-prefix-refresh',
    side: 'enemy',
    maxHP: 100000,
    hp: 100000
  });
  unit.frostfireEffects.push({
    remainingDamage: 0, turnsRemaining: 0, totalDamage: 100, turns: 2
  });
  addFrostfire(unit, 22375, 2);
  assert.equal(unit.frostfireEffects.length, 2,
    'application retains inactive historical bookkeeping before the new active row');

  const first = tickFrostfireWhenDue(unit);
  assert.equal(first.length, 1);
  assert.equal(first[0].dealt, 11188);
  assert.equal(first[0].tickTurnsRemaining, 1);
  assert.equal(unit.hp, 100000 - 11188);
  assert.equal(unit.frostfireEffects.length, 1,
    'the inactive prefix is retired when the active row is committed');
  assert.equal(unit.frostfireEffects[0].remainingDamage, 11187);
  assert.equal(unit.frostfireEffects[0].turnsRemaining, 1);

  const second = tickFrostfireWhenDue(unit);
  assert.equal(second.length, 1);
  assert.equal(second[0].dealt, 11187);
  assert.equal(second[0].tickTurnsRemaining, 0);
  assert.equal(first[0].dealt + second[0].dealt, 22375);
  assert.deepEqual(unit.frostfireEffects, []);
}

// The same inactive-prefix case must resolve through the maintained native
// owner-start consumer for both ticks, across two finalized owner turns.
{
  const unit = makeCombatant({
    id: 'frostfire-inactive-prefix-native-start',
    side: 'enemy',
    maxHP: 100000,
    hp: 100000
  });
  const inactiveHistory = {
    remainingDamage: 0, turnsRemaining: 0, totalDamage: 100, turns: 2
  };
  unit.frostfireEffects.push(inactiveHistory);
  addFrostfire(unit, 22375, 2);
  assert.equal(unit.frostfireEffects.length, 2,
    'the expired historical row remains before the refreshed active Frostfire row until owner-start');

  const firstOwnerStart = lifecycle.prepareActorTurn([unit], unit.id);
  assert.equal(firstOwnerStart.skip, false);
  const firstTicks = firstOwnerStart.events.filter(event => event.source === 'Frostfire Bite');
  assert.equal(firstTicks.length, 1);
  assert.equal(firstTicks[0].dealt, 11188);
  assert.equal(unit.hp, 100000 - 11188);
  assert.equal(unit.frostfireEffects.length, 1,
    'the first Native owner-start retires the inactive prefix and commits the active remainder');
  assert.notStrictEqual(unit.frostfireEffects[0], inactiveHistory);
  assert.equal(unit.frostfireEffects[0].remainingDamage, 11187);
  assert.equal(unit.frostfireEffects[0].turnsRemaining, 1);

  const firstOwnerEnd = lifecycle.finalizeActorTurn([unit], unit.id);
  assert.equal(firstOwnerEnd.finalized, true);
  assert.equal(unit.dotOwnerStartTicksApplied, false,
    'owner-end finalization reopens the next owner-start status phase');

  const secondOwnerStart = lifecycle.prepareActorTurn([unit], unit.id);
  assert.equal(secondOwnerStart.skip, false);
  const secondTicks = secondOwnerStart.events.filter(event => event.source === 'Frostfire Bite');
  assert.equal(secondTicks.length, 1);
  assert.equal(secondTicks[0].dealt, 11187);
  assert.equal(unit.hp, 100000 - 22375);
  assert.deepEqual(unit.frostfireEffects, [],
    'the second Native owner-start consumes the final remainder and removes the exhausted row');
  assert.equal(firstTicks[0].dealt + secondTicks[0].dealt, 22375,
    'the two Native owner-start transactions must conserve the refreshed total exactly');
}

// Shield-source ambiguity must be preflighted before the Frostfire parent
// replacement. Oathshield and generic aggregate shield are each valid on their
// own, but their positive overlap has no captured absorption priority.
{
  const unit = makeCombatant({
    id: 'frostfire-direct-ambiguous-shield-atomicity',
    side: 'enemy', maxHP: 100000, hp: 100000, shield: 150
  });
  unit.oathShieldLayer = { remaining: 50, capacity: 50, turnsRemaining: 1 };
  const inactiveHistory = {
    remainingDamage: 0, turnsRemaining: 0, totalDamage: 100, turns: 2
  };
  const activeRow = {
    remainingDamage: 22375, turnsRemaining: 2, totalDamage: 22375, turns: 2
  };
  const originalParent = [inactiveHistory, activeRow];
  unit.frostfireEffects = originalParent;
  const hpBefore = unit.hp;
  const shieldBefore = unit.shield;
  assert.throws(() => tickFrostfireWhenDue(unit), error =>
    error?.code === 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED');
  assert.equal(unit.hp, hpBefore);
  assert.equal(unit.shield, shieldBefore);
  assert.equal(unit.oathShieldLayer.remaining, 50);
  assert.strictEqual(unit.frostfireEffects, originalParent);
  assert.strictEqual(unit.frostfireEffects[0], inactiveHistory);
  assert.strictEqual(unit.frostfireEffects[1], activeRow);
  assert.equal(activeRow.remainingDamage, 22375);
  assert.equal(activeRow.turnsRemaining, 2);
  assert.equal(unit.dotOwnerStartTicksApplied, false);
}

{
  const unit = makeCombatant({
    id: 'frostfire-native-ambiguous-shield-atomicity',
    side: 'enemy', maxHP: 100000, hp: 100000, shield: 150
  });
  unit.oathShieldLayer = { remaining: 50, capacity: 50, turnsRemaining: 1 };
  const inactiveHistory = {
    remainingDamage: 0, turnsRemaining: 0, totalDamage: 100, turns: 2
  };
  const activeRow = {
    remainingDamage: 22375, turnsRemaining: 2, totalDamage: 22375, turns: 2
  };
  const originalParent = [inactiveHistory, activeRow];
  unit.frostfireEffects = originalParent;
  const hpBefore = unit.hp;
  const shieldBefore = unit.shield;
  assert.throws(() => lifecycle.prepareActorTurn([unit], unit.id), error =>
    error?.code === 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED');
  assert.equal(unit.hp, hpBefore);
  assert.equal(unit.shield, shieldBefore);
  assert.equal(unit.oathShieldLayer.remaining, 50);
  assert.strictEqual(unit.frostfireEffects, originalParent);
  assert.strictEqual(unit.frostfireEffects[0], inactiveHistory);
  assert.strictEqual(unit.frostfireEffects[1], activeRow);
  assert.equal(activeRow.remainingDamage, 22375);
  assert.equal(activeRow.turnsRemaining, 2);
  assert.equal(unit.dotOwnerStartTicksApplied, false,
    'Native preflight failure must not consume the owner-start marker');
}

// Both the direct tick helper and native owner-turn entry reject unsafe
// imported counters before damage, clocks, or the owner-start marker change.
for (const [field, value] of [
  ['remainingDamage', Number.MAX_SAFE_INTEGER + 1],
  ['turnsRemaining', Number.MAX_SAFE_INTEGER + 1]
]) {
  const invalidTick = makeCombatant({
    id: 'frostfire-invalid-tick-' + field,
    side: 'enemy',
    maxHP: 100000,
    hp: 100000
  });
  invalidTick.frostfireEffects = [{
    remainingDamage: 100,
    turnsRemaining: 2,
    totalDamage: 100,
    turns: 2
  }];
  invalidTick.frostfireEffects[0][field] = value;
  const hpBefore = invalidTick.hp;
  const effectsBefore = JSON.stringify(invalidTick.frostfireEffects);
  assert.throws(() => tickFrostfireWhenDue(invalidTick), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID' && error.field === field);
  assert.equal(invalidTick.hp, hpBefore);
  assert.equal(JSON.stringify(invalidTick.frostfireEffects), effectsBefore,
    'unsafe Frostfire tick counters must fail before any partial damage or decrement');
  assert.throws(() => lifecycle.prepareActorTurn([invalidTick], invalidTick.id), error =>
    error?.code === 'NATIVE_TURN_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects[0]');
  assert.equal(invalidTick.hp, hpBefore);
  assert.equal(JSON.stringify(invalidTick.frostfireEffects), effectsBefore);
  assert.equal(invalidTick.dotOwnerStartTicksApplied, false,
    'native owner-turn validation rejects unsafe Frostfire state before consuming the owner-start marker');
}

// Application, direct tick and native preflight use the same own-data snapshot.
// Own/inherited accessors and descriptor failures are rejected without invoking getters.
for (const field of ['remainingDamage', 'turnsRemaining']) {
  const accessorUnit = makeCombatant({
    id: 'frostfire-application-accessor-' + field,
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const accessorRow = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  let getterCalls = 0;
  Object.defineProperty(accessorRow, field, {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return field === 'remainingDamage' ? 100 : 2; }
  });
  accessorUnit.frostfireEffects = [accessorRow];
  const originalArray = accessorUnit.frostfireEffects;
  assert.throws(() => addFrostfire(accessorUnit, 200, 2), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID' && error.field === field);
  assert.equal(getterCalls, 0);
  assert.strictEqual(accessorUnit.frostfireEffects, originalArray);
}

{
  const inheritedUnit = makeCombatant({
    id: 'frostfire-application-inherited-counter',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = { remainingDamage: 100, totalDamage: 100, turns: 2 };
  delete row.turnsRemaining;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(row));
  Object.defineProperty(prototype, 'turnsRemaining', {
    configurable: true, get() { getterCalls += 1; return 2; }
  });
  Object.setPrototypeOf(row, prototype);
  inheritedUnit.frostfireEffects = [row];
  assert.throws(() => addFrostfire(inheritedUnit, 200, 2), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'turnsRemaining' && error.reason === 'missing_own_data');
  assert.equal(getterCalls, 0);
}

{
  const reflectionUnit = makeCombatant({
    id: 'frostfire-application-proxy-counter',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = new Proxy(
    { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 },
    { getOwnPropertyDescriptor(target, key) {
      if (key === 'turnsRemaining') throw new Error('private Frostfire descriptor detail');
      return Reflect.getOwnPropertyDescriptor(target, key);
    } }
  );
  reflectionUnit.frostfireEffects = [row];
  assert.throws(() => addFrostfire(reflectionUnit, 200, 2), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'turnsRemaining' && error.reason === 'reflection_failure');
  assert.equal(reflectionUnit.frostfireEffects[0].remainingDamage, 100);
}

{
  const rowA = { remainingDamage: 0, turnsRemaining: 0, totalDamage: 1, turns: 1 };
  const rowB = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  let indexedGetCalls = 0;
  const proxiedRows = new Proxy([rowA, rowB], {
    get(target, key, receiver) {
      if (key === '0' || key === '1') {
        indexedGetCalls += 1;
        return { remainingDamage: 999, turnsRemaining: 99, totalDamage: 999 };
      }
      return Reflect.get(target, key, receiver);
    }
  });
  const targetWithProxyRows = makeCombatant({
    id: 'frostfire-application-proxy-array',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  targetWithProxyRows.frostfireEffects = proxiedRows;
  addFrostfire(targetWithProxyRows, 300, 2);
  assert.equal(indexedGetCalls, 0, 'application refresh must use the captured own slot values');
  assert.equal(targetWithProxyRows.frostfireEffects.length, 2);
  assert.equal(targetWithProxyRows.frostfireEffects[0], rowA);
  assert.equal(targetWithProxyRows.frostfireEffects[1].remainingDamage, 300);
}

// The application entry snapshots the parent array through an own descriptor.
// Own/inherited accessors and descriptor failures must not execute getters.
{
  const unit = makeCombatant({
    id: 'frostfire-application-parent-own-accessor',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  let getterCalls = 0;
  Object.defineProperty(unit, 'frostfireEffects', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return []; }
  });
  assert.throws(() => addFrostfire(unit, 200, 2), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
}

{
  const unit = makeCombatant({
    id: 'frostfire-application-parent-inherited-accessor',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  delete unit.frostfireEffects;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(unit));
  Object.defineProperty(prototype, 'frostfireEffects', {
    configurable: true,
    get() { getterCalls += 1; return []; }
  });
  Object.setPrototypeOf(unit, prototype);
  assert.throws(() => addFrostfire(unit, 200, 2), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects' && error.reason === 'missing_own_data');
  assert.equal(getterCalls, 0);
}

{
  const unit = makeCombatant({
    id: 'frostfire-application-parent-proxy-get',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  addFrostfire(unit, 100, 2);
  let getCalls = 0;
  const proxy = new Proxy(unit, {
    get(target, key, receiver) {
      if (key === 'frostfireEffects') {
        getCalls += 1;
        return [];
      }
      return Reflect.get(target, key, receiver);
    }
  });
  addFrostfire(proxy, 300, 2);
  assert.equal(getCalls, 0, 'application must not reread frostfireEffects through Proxy [[Get]]');
  assert.equal(unit.frostfireEffects.length, 1);
  assert.equal(unit.frostfireEffects[0].remainingDamage, 300,
    'application refresh must use the descriptor-validated parent array');
}

{
  const unit = makeCombatant({
    id: 'frostfire-application-parent-proxy-descriptor',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  let descriptorCalls = 0;
  let getCalls = 0;
  const proxy = new Proxy(unit, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'frostfireEffects') {
        descriptorCalls += 1;
        throw new Error('private Frostfire parent descriptor detail');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (key === 'frostfireEffects') getCalls += 1;
      return Reflect.get(target, key, receiver);
    }
  });
  assert.throws(() => addFrostfire(proxy, 200, 2), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects' && error.reason === 'reflection_failure');
  assert.equal(descriptorCalls, 1);
  assert.equal(getCalls, 0, 'a descriptor failure must not fall back to ordinary parent-field access');
}

{
  const unit = makeCombatant({
    id: 'frostfire-application-parent-non-writable-refresh',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  addFrostfire(unit, 100, 2);
  const effectsArray = Object.getOwnPropertyDescriptor(unit, 'frostfireEffects').value;
  const before = structuredClone(effectsArray);
  Object.defineProperty(unit, 'frostfireEffects', {
    configurable: true, enumerable: true, writable: false, value: effectsArray
  });
  assert.throws(() => addFrostfire(unit, 300, 2), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects' && error.reason === 'not_writable');
  assert.strictEqual(unit.frostfireEffects, effectsArray);
  assert.deepEqual(effectsArray, before,
    'refresh destination must be preflighted before parent-array replacement');
}

{
  const unit = makeCombatant({
    id: 'frostfire-tick-proxy-array',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  let indexedGetCalls = 0;
  unit.frostfireEffects = new Proxy([row], {
    get(target, key, receiver) {
      if (key === '0') {
        indexedGetCalls += 1;
        return { remainingDamage: 900, turnsRemaining: 90, totalDamage: 900 };
      }
      return Reflect.get(target, key, receiver);
    }
  });
  const hpBefore = unit.hp;
  const events = tickFrostfireWhenDue(unit);
  assert.equal(indexedGetCalls, 0, 'tick must use descriptor-captured rows, not a later indexed [[Get]]');
  assert.equal(events[0].dealt, 50);
  assert.equal(unit.hp, hpBefore - 50);
  assert.strictEqual(unit.frostfireEffects.length, 1);
  assert.notStrictEqual(unit.frostfireEffects[0], row,
    'an active row is replaced with a detached data snapshot rather than mutated through its [[Set]] boundary');
  assert.equal(row.remainingDamage, 100);
  assert.equal(row.turnsRemaining, 2);
  assert.equal(unit.frostfireEffects[0].remainingDamage, 50);
  assert.equal(unit.frostfireEffects[0].turnsRemaining, 1);
}

// Active row Proxy [[Set]] traps are never used to consume the counter pair.
// A rejecting trap and a true-but-noncommitting trap both result in one complete
// tick on a detached replacement row, with no partial HP/clock/marker update.
for (const setMode of ['reject', 'swallow']) {
  const unit = makeCombatant({
    id: 'frostfire-tick-proxy-set-' + setMode,
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const rawRow = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  let setCalls = 0;
  const row = new Proxy(rawRow, {
    set(target, key, value, receiver) {
      if (key === 'remainingDamage' || key === 'turnsRemaining') {
        setCalls += 1;
        if (setMode === 'reject') return false;
        return true;
      }
      return Reflect.set(target, key, value, receiver);
    }
  });
  const originalEffects = [row];
  unit.frostfireEffects = originalEffects;
  const hpBefore = unit.hp;
  const events = api.effects.tickStartOfOwnerTurn(unit);
  assert.equal(setCalls, 0, setMode + ' row [[Set]] traps must not be invoked');
  assert.equal(events[0].dealt, 50);
  assert.equal(unit.hp, hpBefore - 50);
  assert.strictEqual(unit.dotOwnerStartTicksApplied, true);
  assert.notStrictEqual(unit.frostfireEffects, originalEffects,
    'owner-start commits one complete replacement parent array');
  assert.equal(originalEffects.length, 1);
  assert.strictEqual(originalEffects[0], row);
  assert.equal(rawRow.remainingDamage, 100);
  assert.equal(rawRow.turnsRemaining, 2);
  assert.equal(unit.frostfireEffects.length, 1);
  assert.notStrictEqual(unit.frostfireEffects[0], row);
  assert.equal(unit.frostfireEffects[0].remainingDamage, 50);
  assert.equal(unit.frostfireEffects[0].turnsRemaining, 1);

  // Simulate the next owner-start boundary: the remaining half must be
  // consumed once, with no second write through the original row Proxy.
  unit.dotOwnerStartTicksApplied = false;
  const nextEvents = api.effects.tickStartOfOwnerTurn(unit);
  assert.equal(nextEvents.length, 1);
  assert.equal(nextEvents[0].dealt, 50);
  assert.equal(unit.hp, hpBefore - 100);
  assert.equal(unit.frostfireEffects.length, 0,
    'the exhausted detached row is removed after its final tick');
  assert.strictEqual(unit.dotOwnerStartTicksApplied, true);
  assert.equal(setCalls, 0, 'no owner-start tick may write through the original row Proxy');
  assert.equal(rawRow.remainingDamage, 100);
  assert.equal(rawRow.turnsRemaining, 2);
}

// A hostile parent-field Set trap is bypassed by the verified own-data
// replacement. Both false and true-without-storing traps must remain unused,
// and the remaining tick must be committed exactly once.
for (const setMode of ['reject', 'swallow']) {
  const unit = makeCombatant({
    id: 'frostfire-tick-parent-set-' + setMode,
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  const originalEffects = [row];
  unit.frostfireEffects = originalEffects;
  let setCalls = 0;
  let hpWriteCalls = 0;
  let parentCommittedBeforeHpWrite = false;
  const proxy = new Proxy(unit, {
    set(target, key, value, receiver) {
      if (key === 'frostfireEffects') {
        setCalls += 1;
        if (setMode === 'reject') return false;
        return true;
      }
      if (key === 'hp') {
        hpWriteCalls += 1;
        const parentDescriptor = Reflect.getOwnPropertyDescriptor(target, 'frostfireEffects');
        parentCommittedBeforeHpWrite = Boolean(parentDescriptor
          && parentDescriptor.value !== originalEffects
          && Array.isArray(parentDescriptor.value)
          && parentDescriptor.value[0] !== row);
      }
      return Reflect.set(target, key, value, receiver);
    }
  });
  const hpBefore = unit.hp;
  const events = tickFrostfireWhenDue(proxy);
  assert.equal(setCalls, 0, setMode + ' parent Set trap must not be invoked');
  assert.ok(hpWriteCalls > 0, 'the Frostfire damage must reach the backing unit HP');
  assert.equal(parentCommittedBeforeHpWrite, true,
    'the backing parent array must be replaced before the first HP write');
  assert.equal(events.length, 1);
  assert.equal(events[0].dealt, 50);
  assert.equal(events[0].tickTurnsRemaining, 1);
  assert.equal(unit.hp, hpBefore - 50);
  const committedEffects = Object.getOwnPropertyDescriptor(unit, 'frostfireEffects').value;
  assert.notStrictEqual(committedEffects, originalEffects);
  assert.notStrictEqual(committedEffects[0], row);
  assert.strictEqual(originalEffects[0], row);
  assert.equal(row.remainingDamage, 100);
  assert.equal(row.turnsRemaining, 2);
  assert.equal(committedEffects[0].remainingDamage, 50);
  assert.equal(committedEffects[0].turnsRemaining, 1);

  const nextEvents = tickFrostfireWhenDue(proxy);
  assert.equal(nextEvents.length, 1);
  assert.equal(nextEvents[0].dealt, 50);
  assert.equal(unit.hp, hpBefore - 100);
  assert.equal(Object.getOwnPropertyDescriptor(unit, 'frostfireEffects').value.length, 0);
  assert.equal(setCalls, 0);
}

// A rejecting or non-committing parent define-property trap is detected
// before the first HP write and before the owner-start marker is consumed.
for (const defineMode of ['reject', 'swallow']) {
  const unit = makeCombatant({
    id: 'frostfire-tick-parent-define-' + defineMode,
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  const originalEffects = [row];
  unit.frostfireEffects = originalEffects;
  let defineCalls = 0;
  const proxy = new Proxy(unit, {
    defineProperty(target, key, descriptor) {
      if (key === 'frostfireEffects') {
        defineCalls += 1;
        if (defineMode === 'reject') return false;
        return true;
      }
      return Reflect.defineProperty(target, key, descriptor);
    }
  });
  const hpBefore = unit.hp;
  assert.throws(() => api.effects.tickStartOfOwnerTurn(proxy), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects'
      && ['write_failure', 'not_committed'].includes(error.reason));
  assert.equal(defineCalls, 1);
  assert.equal(unit.hp, hpBefore, 'parent replacement failure must precede Frostfire damage');
  assert.strictEqual(Object.getOwnPropertyDescriptor(unit, 'frostfireEffects').value, originalEffects);
  assert.equal(originalEffects.length, 1);
  assert.strictEqual(originalEffects[0], row);
  assert.equal(row.remainingDamage, 100);
  assert.equal(row.turnsRemaining, 2);
  assert.strictEqual(unit.dotOwnerStartTicksApplied, false,
    'failed parent replacement must not consume the owner-start marker');
}

// Parent defineProperty traps that reject or claim success without storing
// must be detected before damage, row replacement or owner-phase consumption.
for (const defineMode of ['reject', 'swallow']) {
  const unit = makeCombatant({
    id: 'frostfire-tick-parent-define-trap-' + defineMode,
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  const originalEffects = [row];
  unit.frostfireEffects = originalEffects;
  let defineCalls = 0;
  const proxy = new Proxy(unit, {
    defineProperty(target, key, descriptor) {
      if (key === 'frostfireEffects') {
        defineCalls += 1;
        return defineMode === 'reject' ? false : true;
      }
      return Reflect.defineProperty(target, key, descriptor);
    }
  });
  const hpBefore = unit.hp;
  assert.throws(() => api.effects.tickStartOfOwnerTurn(proxy), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects'
      && (defineMode === 'reject'
        ? error.reason === 'write_failure'
        : error.reason === 'not_committed'));
  assert.equal(defineCalls, 1);
  assert.equal(unit.hp, hpBefore,
    defineMode + ' parent defineProperty must fail before any Frostfire HP write');
  assert.strictEqual(Object.getOwnPropertyDescriptor(unit, 'frostfireEffects').value, originalEffects,
    defineMode + ' parent defineProperty must leave the backing array unchanged');
  assert.equal(originalEffects.length, 1);
  assert.strictEqual(originalEffects[0], row);
  assert.equal(row.remainingDamage, 100);
  assert.equal(row.turnsRemaining, 2);
  assert.strictEqual(unit.dotOwnerStartTicksApplied, false,
    defineMode + ' parent defineProperty must not consume the owner-start marker');
}

// Inherited parent detection uses bounded prototype descriptors, not the
// membership operator. A false-negative Proxy has trap cannot hide inherited
// data or an accessor, and inherited getters remain uninvoked.
for (const inheritedKind of ['data', 'accessor']) {
  const unit = makeCombatant({
    id: 'frostfire-tick-inherited-parent-' + inheritedKind,
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  delete unit.frostfireEffects;
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(unit));
  Object.defineProperty(prototype, 'frostfireEffects', inheritedKind === 'data'
    ? { configurable: true, value: [], writable: true }
    : {
      configurable: true,
      get() { getterCalls += 1; return []; }
    });
  const inheritedDescriptor = Object.getOwnPropertyDescriptor(prototype, 'frostfireEffects');
  Object.setPrototypeOf(unit, prototype);
  let hasCalls = 0;
  const proxy = new Proxy(unit, {
    has(target, key) {
      if (key === 'frostfireEffects') {
        hasCalls += 1;
        return false;
      }
      return Reflect.has(target, key);
    }
  });
  const hpBefore = unit.hp;
  assert.throws(() => api.effects.tickStartOfOwnerTurn(proxy), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects'
      && error.reason === 'missing_own_data');
  assert.equal(hasCalls, 0, 'inherited detection must not invoke Proxy has');
  assert.equal(getterCalls, 0, 'inherited accessor must not execute');
  assert.equal(unit.hp, hpBefore);
  assert.strictEqual(unit.dotOwnerStartTicksApplied, false);
  const afterDescriptor = Object.getOwnPropertyDescriptor(prototype, 'frostfireEffects');
  if (inheritedKind === 'data') assert.strictEqual(afterDescriptor.value, inheritedDescriptor.value);
  else assert.strictEqual(afterDescriptor.get, inheritedDescriptor.get);
  assert.equal(getterCalls, 0, 'checking inherited state must not execute its getter');
}

// Any row accessor is rejected while building the detached data snapshot;
// neither damage nor the owner-start marker is consumed.
{
  const unit = makeCombatant({
    id: 'frostfire-tick-extra-row-accessor',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  let getterCalls = 0;
  Object.defineProperty(row, 'extra', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 'unsafe'; }
  });
  const originalEffects = [row];
  unit.frostfireEffects = originalEffects;
  const hpBefore = unit.hp;
  assert.throws(() => api.effects.tickStartOfOwnerTurn(unit), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.index === 0 && error.field === 'extra' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(unit.hp, hpBefore);
  assert.strictEqual(unit.frostfireEffects, originalEffects);
  assert.strictEqual(unit.frostfireEffects[0], row);
  assert.equal(row.remainingDamage, 100);
  assert.equal(row.turnsRemaining, 2);
  assert.equal(unit.dotOwnerStartTicksApplied, false);
}

{
  const unit = makeCombatant({
    id: 'frostfire-tick-total-damage-accessor',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, turns: 2 };
  let getterCalls = 0;
  Object.defineProperty(row, 'totalDamage', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 100; }
  });
  unit.frostfireEffects = [row];
  const hpBefore = unit.hp;
  assert.throws(() => tickFrostfireWhenDue(unit), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'totalDamage' && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(unit.hp, hpBefore);
  assert.equal(row.remainingDamage, 100);
  assert.equal(row.turnsRemaining, 2);
}

for (const field of ['remainingDamage', 'turnsRemaining']) {
  const unit = makeCombatant({
    id: 'frostfire-tick-accessor-' + field,
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  let getterCalls = 0;
  Object.defineProperty(row, field, {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return field === 'remainingDamage' ? 100 : 2; }
  });
  unit.frostfireEffects = [row];
  const hpBefore = unit.hp;
  assert.throws(() => tickFrostfireWhenDue(unit), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === field && error.reason === 'accessor');
  assert.equal(getterCalls, 0);
  assert.equal(unit.hp, hpBefore);
  assert.equal(unit.dotOwnerStartTicksApplied, false);
}

{
  const unit = makeCombatant({
    id: 'frostfire-tick-proxy-reflection',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = new Proxy(
    { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100 },
    { getOwnPropertyDescriptor(target, key) {
      if (key === 'remainingDamage') throw new Error('private Frostfire descriptor failure');
      return Reflect.getOwnPropertyDescriptor(target, key);
    } }
  );
  unit.frostfireEffects = [row];
  const hpBefore = unit.hp;
  assert.throws(() => tickFrostfireWhenDue(unit), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'remainingDamage' && error.reason === 'reflection_failure');
  assert.equal(unit.hp, hpBefore);
  assert.equal(unit.dotOwnerStartTicksApplied, false);
}

{
  const unit = makeCombatant({
    id: 'frostfire-tick-non-writable-counter',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100 };
  Object.defineProperty(row, 'turnsRemaining', {
    configurable: true, enumerable: true, writable: false, value: 2
  });
  unit.frostfireEffects = [row];
  const hpBefore = unit.hp;
  assert.throws(() => tickFrostfireWhenDue(unit), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'turnsRemaining' && error.reason === 'not_writable');
  assert.equal(unit.hp, hpBefore);
  assert.equal(row.remainingDamage, 100);
  assert.equal(row.turnsRemaining, 2);
}

for (const field of ['remainingDamage', 'turnsRemaining']) {
  const unit = makeCombatant({
    id: 'frostfire-native-preflight-accessor-' + field,
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100 };
  let getterCalls = 0;
  Object.defineProperty(row, field, {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return field === 'remainingDamage' ? 100 : 2; }
  });
  unit.frostfireEffects = [row];
  const hpBefore = unit.hp;
  assert.throws(() => lifecycle.prepareActorTurn([unit], unit.id), error =>
    error?.code === 'NATIVE_TURN_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects[0]');
  assert.equal(getterCalls, 0);
  assert.equal(unit.hp, hpBefore);
  assert.equal(unit.dotOwnerStartTicksApplied, false);
}

{
  const unit = makeCombatant({
    id: 'frostfire-direct-start-marker-preflight',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100 };
  let getterCalls = 0;
  Object.defineProperty(row, 'remainingDamage', {
    configurable: true, enumerable: true,
    get() { getterCalls += 1; return 100; }
  });
  unit.frostfireEffects = [row];
  const hpBefore = unit.hp;
  assert.throws(() => api.effects.tickStartOfOwnerTurn(unit), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID');
  assert.equal(getterCalls, 0);
  assert.equal(unit.hp, hpBefore);
  assert.equal(unit.dotOwnerStartTicksApplied, false,
    'direct owner-start rejection must not consume the owner-start marker');
}

// The owner-level effects array is replaced after ticking. A read-only
// destination must fail before any target HP or row counter mutation.
{
  const unit = makeCombatant({
    id: 'frostfire-tick-readonly-effects-array',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  const effectsArray = [row];
  Object.defineProperty(unit, 'frostfireEffects', {
    configurable: true, enumerable: true, writable: false, value: effectsArray
  });
  const hpBefore = unit.hp;
  assert.throws(() => tickFrostfireWhenDue(unit), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects' && error.reason === 'not_writable');
  assert.equal(unit.hp, hpBefore, 'read-only parent array destination rejects before Frostfire damage');
  assert.equal(row.remainingDamage, 100);
  assert.equal(row.turnsRemaining, 2);
  assert.strictEqual(unit.frostfireEffects, effectsArray);
  assert.equal(unit.dotOwnerStartTicksApplied, false);
}

// A retained-row descriptor callback can re-enter and replace the
// target-scoped parent after the initial Frostfire snapshot. Refresh must not
// overwrite that newer parent with a projection built from stale rows.
{
  const unit = makeCombatant({
    id: 'frostfire-refresh-stale-parent-after-row-callback',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const originalRow = { remainingDamage: 80, turnsRemaining: 2, totalDamage: 80, turns: 2 };
  const replacementEffects = [
    { remainingDamage: 25, turnsRemaining: 1, totalDamage: 25, turns: 1 }
  ];
  let reentered = false;
  const row = new Proxy(originalRow, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'remainingDamage' && !reentered) {
        reentered = true;
        unit.frostfireEffects = replacementEffects;
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  unit.frostfireEffects = [row];
  assert.throws(() => addFrostfire(unit, 120, 3), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects'
      && error.reason === 'destination_changed_after_preflight');
  assert.equal(reentered, true,
    'the retained Frostfire row callback must run during refresh preflight');
  assert.strictEqual(unit.frostfireEffects, replacementEffects,
    'refresh must not overwrite a parent replacement made by a row descriptor callback');
  assert.deepEqual(originalRow, {
    remainingDamage: 80, turnsRemaining: 2, totalDamage: 80, turns: 2
  }, 'a rejected stale refresh preserves the original row counters');
}

// The same re-entrant parent check protects owner-start: no Frostfire clock
// or HP damage is consumed when a row descriptor callback replaces the
// target-owned parent after the initial snapshot.
{
  const unit = makeCombatant({
    id: 'frostfire-tick-stale-parent-after-row-callback',
    side: 'enemy', maxHP: 100000, hp: 100000
  });
  const originalRow = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  const replacementEffects = [
    { remainingDamage: 30, turnsRemaining: 1, totalDamage: 30, turns: 1 }
  ];
  let reentered = false;
  const row = new Proxy(originalRow, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'remainingDamage' && !reentered) {
        reentered = true;
        unit.frostfireEffects = replacementEffects;
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  unit.frostfireEffects = [row];
  const hpBefore = unit.hp;
  assert.throws(() => tickFrostfireWhenDue(unit), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'frostfireEffects'
      && error.reason === 'destination_changed_after_preflight');
  assert.equal(reentered, true,
    'the retained Frostfire row callback must run during owner-start snapshotting');
  assert.strictEqual(unit.frostfireEffects, replacementEffects,
    'owner-start must preserve the newer parent installed by the row descriptor callback');
  assert.equal(unit.hp, hpBefore, 'a rejected stale tick must not damage HP');
  assert.deepEqual(originalRow, {
    remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2
  }, 'a rejected stale tick must not consume the original counters');
}

// Damage destination validation is part of the Frostfire owner-start
// transaction. A readonly HP slot must reject before the parent ledger is
// replaced, even though the Frostfire rows themselves are valid and writable.
{
  const unit = makeCombatant({
    id: 'frostfire-owner-start-readonly-hp-preflight',
    side: 'enemy', maxHP: 1000, hp: 1000
  });
  addFrostfire(unit, 100, 2);
  const originalParent = unit.frostfireEffects;
  const originalRow = originalParent[0];
  Object.defineProperty(unit, 'hp', {
    value: 1000, enumerable: true, configurable: true, writable: false
  });

  assert.throws(() => tickFrostfireWhenDue(unit), error =>
    error?.code === 'STRATEGY_DAMAGE_COMMIT_STATE_INVALID'
      && error.field === 'hp' && error.reason === 'not_writable');
  assert.equal(unit.hp, 1000);
  assert.strictEqual(unit.frostfireEffects, originalParent,
    'invalid HP destination must not consume or replace the Frostfire parent');
  assert.strictEqual(unit.frostfireEffects[0], originalRow);
  assert.equal(originalRow.remainingDamage, 100);
  assert.equal(originalRow.turnsRemaining, 2);
  assert.equal(unit.dotOwnerStartTicksApplied, false);
}

// A direct Frostfire HP setter can mutate the backing combatant and still
// throw. The standalone public tick must roll back both the HP write and the
// already-published Frostfire parent/counters.
{
  const unit = makeCombatant({
    id: 'frostfire-standalone-mutating-hp-setter-rollback',
    side: 'enemy',
    maxHP: 1000,
    hp: 1000
  });
  addFrostfire(unit, 100, 2);
  const originalEffects = unit.frostfireEffects;
  const originalRow = originalEffects[0];
  let injected = false;
  const proxy = new Proxy(unit, {
    set(target, key, value) {
      if (key === 'hp' && !injected) {
        injected = true;
        Reflect.set(target, key, value, target);
        throw new Error('HP setter mutated backing state before rejecting Frostfire damage');
      }
      return Reflect.set(target, key, value, target);
    }
  });

  assert.throws(() => tickFrostfireWhenDue(proxy),
    /HP setter mutated backing state before rejecting Frostfire damage/);
  assert.equal(injected, true,
    'the hostile HP setter must run after Frostfire has published its consumed parent');
  assert.equal(unit.hp, 1000,
    'standalone Frostfire rollback restores HP even after a setter mutates then throws');
  assert.strictEqual(unit.frostfireEffects, originalEffects,
    'standalone Frostfire rollback restores the original parent identity');
  assert.strictEqual(unit.frostfireEffects[0], originalRow);
  assert.deepEqual(originalRow, {
    remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2
  });
  assert.equal(unit.dotOwnerStartTicksApplied, false);
}

// The full ordered owner-start sequence preflights its later DoT damage before
// the earlier Frostfire tick can publish a replacement parent or marker.
{
  const unit = makeCombatant({
    id: 'frostfire-poison-owner-start-readonly-hp-preflight',
    side: 'enemy', maxHP: 1000, hp: 1000
  });
  addFrostfire(unit, 100, 2);
  api.effects.addPoison(unit, 2);
  const originalParent = unit.frostfireEffects;
  const originalRow = originalParent[0];
  Object.defineProperty(unit, 'hp', {
    value: 1000, enumerable: true, configurable: true, writable: false
  });

  assert.throws(() => api.effects.tickStartOfOwnerTurn(unit), error =>
    error?.code === 'STRATEGY_DAMAGE_COMMIT_STATE_INVALID'
      && error.field === 'hp' && error.reason === 'not_writable');
  assert.equal(unit.hp, 1000);
  assert.strictEqual(unit.frostfireEffects, originalParent);
  assert.strictEqual(unit.frostfireEffects[0], originalRow);
  assert.equal(originalRow.remainingDamage, 100);
  assert.equal(originalRow.turnsRemaining, 2);
  assert.equal(unit.poisonTurns, 2,
    'the later Poison state remains unchanged when the shared owner-start preflight fails');
  assert.equal(unit.poisoned, true);
  assert.equal(unit.dotOwnerStartTicksApplied, false);
}

// A parent defineProperty trap may re-enter and invalidate HP after the initial
// read-side check. The post-publication preflight must restore the old parent
// before reporting the new destination failure.
{
  const backing = makeCombatant({
    id: 'frostfire-owner-start-parent-reentry-hp-preflight',
    side: 'enemy', maxHP: 1000, hp: 1000
  });
  addFrostfire(backing, 100, 2);
  const originalParent = backing.frostfireEffects;
  const originalRow = originalParent[0];
  let hpRewritten = false;
  const proxy = new Proxy(backing, {
    defineProperty(target, key, descriptor) {
      if (key === 'frostfireEffects' && !hpRewritten) {
        hpRewritten = true;
        const hpDescriptor = Object.getOwnPropertyDescriptor(target, 'hp');
        Object.defineProperty(target, 'hp', {
          ...hpDescriptor,
          writable: false
        });
      }
      return Reflect.defineProperty(target, key, descriptor);
    }
  });

  assert.throws(() => tickFrostfireWhenDue(proxy), error =>
    error?.code === 'STRATEGY_DAMAGE_COMMIT_STATE_INVALID'
      && error.field === 'hp' && error.reason === 'not_writable');
  assert.equal(hpRewritten, true);
  assert.equal(backing.hp, 1000);
  assert.strictEqual(backing.frostfireEffects, originalParent,
    'a re-entrant invalidation must roll the just-published Frostfire parent back');
  assert.strictEqual(backing.frostfireEffects[0], originalRow);
  assert.equal(originalRow.remainingDamage, 100);
  assert.equal(originalRow.turnsRemaining, 2);
  assert.equal(backing.dotOwnerStartTicksApplied, false);
}

// Imported duplicate active records are not guessed/combined by the runtime.
const duplicate = makeCombatant({
  id: 'frostfire-duplicate-target',
  side: 'enemy',
  maxHP: 100000,
  hp: 100000
});
duplicate.frostfireEffects = [
  { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 },
  { remainingDamage: 200, turnsRemaining: 1, totalDamage: 200, turns: 1 }
];
assert.throws(
  () => lifecycle.prepareActorTurn([duplicate], duplicate.id),
  error => error.code === 'NATIVE_TURN_FROSTFIRE_STACK_STATE_UNSUPPORTED'
);
assert.throws(
  () => tickFrostfireWhenDue(duplicate),
  error => error.code === 'FROSTFIRE_ACTIVE_STACK_STATE_UNSUPPORTED'
);


// A later Bleed failure occurs after Burn has successfully set its one-action
// latch. The outer owner-start rollback must restore that action-facing state.
{
  const unit = makeCombatant({
    id: 'owner-start-burn-latch-cross-tick-rollback',
    side: 'enemy',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 1,
    poisoned: true,
    burnTurns: 1,
    burnDamagePenaltyActive: true,
    burnActionPending: false,
    bleedStacks: 1,
    bleedTurns: 1
  });
  addFrostfire(unit, 100, 2);
  const originalEffects = unit.frostfireEffects;
  const originalRow = originalEffects[0];
  let injected = false;
  const proxy = new Proxy(unit, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'hp' && inner.hp === 930 && inner.burnActionPending === true && !injected) {
        injected = true;
        throw new Error('opaque later Bleed HP descriptor failure after Burn latch');
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });

  assert.throws(() => api.effects.tickStartOfOwnerTurn(proxy, {
    burnOutgoingPenaltyForAction: true
  }), error => error?.code === 'STRATEGY_DAMAGE_COMMIT_STATE_INVALID'
    && error.field === 'hp' && error.reason === 'reflection_failure');
  assert.equal(injected, true,
    'the later failure must occur after Frostfire, Poison, Burn and the Burn action latch');
  assert.equal(unit.hp, 1000);
  assert.strictEqual(unit.frostfireEffects, originalEffects);
  assert.strictEqual(unit.frostfireEffects[0], originalRow);
  assert.deepEqual(originalRow, {
    remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2
  });
  assert.equal(unit.dotOwnerStartTicksApplied, false);
  assert.equal(unit.poisonTurns, 1);
  assert.equal(unit.burnTurns, 1);
  assert.equal(unit.burnActionPending, false,
    'the Burn one-action latch must roll back when a later owner-start tick fails');
  assert.equal(unit.bleedTurns, 1);
  assert.equal(unit.bleedStacks, 1);
}

// Owner-start spans several individually transactional damage calls. If a
// later Poison/Burn/Bleed destination fails after an earlier Frostfire tick
// and Poison tick have committed, the complete owner-start write set rolls back.
{
  const unit = makeCombatant({
    id: 'frostfire-owner-start-cross-tick-rollback',
    side: 'enemy',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 2,
    poisoned: true,
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  addFrostfire(unit, 100, 2);
  const originalEffects = unit.frostfireEffects;
  const originalRow = originalEffects[0];
  let injected = false;
  const proxy = new Proxy(unit, {
    getOwnPropertyDescriptor(inner, key) {
      // Frostfire (50) and Poison (10) have already committed when HP reaches
      // 940. Fail the subsequent Burn HP preflight exactly once.
      if (key === 'hp' && inner.hp === 940 && !injected) {
        injected = true;
        throw new Error('opaque later Burn HP descriptor failure');
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });

  assert.throws(() => api.effects.tickStartOfOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_DAMAGE_COMMIT_STATE_INVALID'
      && error.field === 'hp' && error.reason === 'reflection_failure');
  assert.equal(injected, true,
    'the injected later-tick failure must occur after Frostfire and Poison damage');
  assert.equal(unit.hp, 1000,
    'the prior Frostfire and Poison HP commits must be rolled back');
  assert.strictEqual(unit.frostfireEffects, originalEffects,
    'the original target-scoped Frostfire parent must be restored');
  assert.strictEqual(unit.frostfireEffects[0], originalRow,
    'the original Frostfire row identity must be restored');
  assert.deepEqual(originalRow, {
    remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2
  }, 'the earlier Frostfire tick must not consume its row');
  assert.equal(unit.dotOwnerStartTicksApplied, false,
    'the failed owner-start phase must remain retryable');
  assert.equal(unit.poisonTurns, 2);
  assert.equal(unit.poisoned, true);
  assert.equal(unit.burnTurns, 2);
  assert.equal(unit.burnDamagePenaltyActive, true);
  assert.equal(unit.burnActionPending, false);
}

// A read-set input may also be a transaction destination. If a re-entrant
// callback publishes a new Burn action latch after Frostfire and Poison have
// committed, rollback must restore those earlier writes without erasing the
// exact new latch descriptor.
{
  const unit = makeCombatant({
    id: 'frostfire-owner-start-preserved-burn-latch-after-commit',
    side: 'enemy',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 2,
    poisoned: true,
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  addFrostfire(unit, 100, 2);
  const originalEffects = unit.frostfireEffects;
  const originalRow = originalEffects[0];
  let injected = false;
  const proxy = new Proxy(unit, {
    getOwnPropertyDescriptor(inner, key) {
      // The post-Poison read-set pass visits burnTurns before burnActionPending.
      // At HP=940 the Frostfire and Poison writes have committed; publish a new
      // latch there so the later read in this same pass detects the change.
      if (key === 'burnTurns' && inner.hp === 940 && !injected) {
        injected = true;
        inner.burnActionPending = true;
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });

  assert.throws(() => api.effects.tickStartOfOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_DOT_OWNER_START_STATE_INVALID'
      && error.field === 'burnActionPending'
      && error.reason === 'read_set_changed_after_preflight');
  assert.equal(injected, true,
    'the callback must publish a new Burn latch after earlier DoT commits');
  assert.equal(unit.hp, 1000,
    'rollback must undo the committed Frostfire and Poison damage');
  assert.strictEqual(unit.frostfireEffects, originalEffects,
    'rollback must restore the original Frostfire parent');
  assert.strictEqual(unit.frostfireEffects[0], originalRow);
  assert.deepEqual(originalRow, {
    remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2
  });
  assert.equal(unit.dotOwnerStartTicksApplied, false);
  assert.equal(unit.poisonTurns, 2);
  assert.equal(unit.burnTurns, 2);
  assert.equal(unit.burnDamagePenaltyActive, true);
  assert.equal(unit.burnActionPending, true,
    'rollback must preserve the caller-published read-set descriptor for the Burn latch');
}



// The same cross-tick rollback includes nested source-owned shield balances.
// Frostfire and Poison consume the Oath layer to 40 before the Burn HP
// descriptor fails; both the aggregate shield and original layer object must
// return to their exact pre-owner-start values.
{
  const unit = makeCombatant({
    id: 'frostfire-owner-start-nested-shield-rollback',
    side: 'enemy',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 2,
    poisoned: true,
    burnTurns: 2,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  unit.shield = 100;
  unit.oathShieldLayer = {
    remaining: 100,
    capacity: 100,
    turnsRemaining: 2
  };
  addFrostfire(unit, 100, 2);
  const originalEffects = unit.frostfireEffects;
  const originalRow = originalEffects[0];
  const originalLayer = unit.oathShieldLayer;
  let injected = false;
  const proxy = new Proxy(unit, {
    getOwnPropertyDescriptor(inner, key) {
      // The first two ordered ticks have consumed 60 shield in total; fail the
      // later Burn HP preflight once the nested Oath balance reaches 40.
      if (key === 'hp' && inner.shield === 40 && !injected) {
        injected = true;
        throw new Error('opaque later Burn HP descriptor failure with active shield');
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });

  assert.throws(() => api.effects.tickStartOfOwnerTurn(proxy), error =>
    error?.message === 'opaque later Burn HP descriptor failure with active shield');
  assert.equal(injected, true,
    'the injected failure must occur after Frostfire and Poison consumed the Oath layer');
  assert.equal(unit.hp, 1000);
  assert.equal(unit.shield, 100,
    'the aggregate shield must be restored after earlier tick consumption');
  assert.strictEqual(unit.oathShieldLayer, originalLayer,
    'the original Oath layer object must remain linked after rollback');
  assert.equal(originalLayer.remaining, 100,
    'the nested source-owned remaining balance must be restored');
  assert.equal(originalLayer.turnsRemaining, 2);
  assert.strictEqual(unit.frostfireEffects, originalEffects);
  assert.strictEqual(unit.frostfireEffects[0], originalRow);
  assert.deepEqual(originalRow, {
    remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2
  });
  assert.equal(unit.dotOwnerStartTicksApplied, false);
  assert.equal(unit.poisonTurns, 2);
  assert.equal(unit.poisoned, true);
  assert.equal(unit.burnTurns, 2);
  assert.equal(unit.burnDamagePenaltyActive, true);
  assert.equal(unit.burnActionPending, false);
}

// Owner-start also protects the DoT inputs, not only the HP/shield write set.
// A callback during destination preflight that changes a captured source clock
// or maxHP must abort before any stale tick commits, while preserving the
// caller's newly published input value.
for (const mutation of [
  { field: 'bleedStacks', nextValue: 2, initialValue: 1000 },
  { field: 'maxHP', nextValue: 2000, initialValue: 1000 },
  { field: 'burnActionPending', nextValue: true, initialValue: 1000 }
]) {
  const unit = makeCombatant({
    id: 'frostfire-owner-start-read-set-' + mutation.field,
    side: 'enemy',
    maxHP: mutation.initialValue,
    hp: 1000,
    poisonTurns: 0,
    poisoned: false,
    burnTurns: mutation.field === 'burnActionPending' ? 1 : 0,
    burnDamagePenaltyActive: mutation.field === 'burnActionPending',
    burnActionPending: false
  });
  unit.bleedStacks = 1;
  unit.bleedTurns = 2;
  let maxHPDescriptorReads = 0;
  let bleedTurnsDescriptorReads = 0;
  let injected = false;
  const proxy = new Proxy(unit, {
    getOwnPropertyDescriptor(inner, key) {
      // For the Bleed-stack case, maxHP is first captured into the read set,
      // then read again at the end of validation pass 1. Mutating bleedStacks
      // at that boundary means pass 2 detects it after pass 1 already checked
      // the original Bleed descriptor.
      if (key === 'maxHP'
          && (mutation.field === 'bleedStacks' || mutation.field === 'burnActionPending')) {
        maxHPDescriptorReads += 1;
        const triggerRead = mutation.field === 'bleedStacks' ? 2 : 4;
        if (maxHPDescriptorReads === triggerRead && !injected) {
          injected = true;
          inner[mutation.field] = mutation.nextValue;
        }
      }
      // For the maxHP case, Bleed is inspected before the read-set is checked.
      // Its second descriptor read is the pass-1 read-set validation, before
      // the captured maxHP descriptor is checked later in that same pass.
      if (mutation.field === 'maxHP' && key === 'bleedTurns') {
        bleedTurnsDescriptorReads += 1;
        if (bleedTurnsDescriptorReads === 2 && !injected) {
          injected = true;
          inner.maxHP = mutation.nextValue;
        }
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  assert.throws(() => api.effects.tickStartOfOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_DOT_OWNER_START_STATE_INVALID'
      && error.field === mutation.field
      && error.reason === 'read_set_changed_after_preflight');
  assert.equal(injected, true,
    mutation.field + ' must change during the callback-capable damage preflight');
  const triggerReached = mutation.field === 'maxHP'
    ? bleedTurnsDescriptorReads >= 2
    : mutation.field === 'bleedStacks' ? maxHPDescriptorReads >= 2
      : maxHPDescriptorReads >= 4;
  assert.equal(triggerReached, true,
    mutation.field + ' mutation must occur at the intended read-set validation boundary');
  assert.equal(unit.hp, 1000,
    'no Frostfire, Poison, Burn or Bleed damage may commit from stale input');
  assert.equal(unit.bleedStacks, mutation.field === 'bleedStacks' ? 2 : 1,
    'the caller-published Bleed source input is preserved');
  assert.equal(unit.maxHP, mutation.field === 'maxHP' ? 2000 : 1000,
    'the caller-published maxHP source input is preserved');
  assert.equal(unit.bleedTurns, 2);
  assert.equal(unit.burnActionPending, mutation.field === 'burnActionPending',
    'a re-entrant Burn action-latch input is preserved even though it is also a transaction destination');
  assert.equal(unit.burnTurns, mutation.field === 'burnActionPending' ? 1 : 0);
  assert.equal(unit.dotOwnerStartTicksApplied, false,
    'an owner-start with a changed read set remains retryable');
}

// Bleed is the final owner-start tick. Mutate its captured source from
// the final damage destination descriptor callback, after Frostfire has
// committed. The terminal read-set check must roll back all earlier and final
// damage while preserving the caller-published source value.
{
  const unit = makeCombatant({
    id: 'frostfire-owner-start-final-bleed-read-set',
    side: 'enemy',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 0,
    poisoned: false,
    burnTurns: 0,
    burnDamagePenaltyActive: false,
    burnActionPending: false
  });
  unit.bleedStacks = 1;
  unit.bleedTurns = 2;
  unit.shield = 20;
  addFrostfire(unit, 100, 2);
  const originalParent = unit.frostfireEffects;
  const originalRow = originalParent[0];
  let injected = false;
  const proxy = new Proxy(unit, {
    getOwnPropertyDescriptor(inner, key) {
      if (key === 'hp' && inner.dotOwnerStartTicksApplied === true
          && inner.hp === 970 && !injected) {
        injected = true;
        inner.bleedStacks = 2;
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  assert.throws(() => api.effects.tickStartOfOwnerTurn(proxy), error =>
    error?.code === 'STRATEGY_DOT_OWNER_START_STATE_INVALID'
      && error.field === 'bleedStacks'
      && error.reason === 'read_set_changed_after_preflight');
  assert.equal(injected, true,
    'the Bleed source must change inside the final damage HP descriptor preflight');
  assert.equal(unit.bleedStacks, 2,
    'the caller-published final-tick source mutation is preserved');
  assert.equal(unit.hp, 1000,
    'terminal validation rolls back committed Frostfire and final Bleed HP damage');
  assert.equal(unit.shield, 20,
    'terminal validation restores aggregate shield consumed by both ticks');
  assert.strictEqual(unit.frostfireEffects, originalParent,
    'terminal validation restores the original Frostfire parent');
  assert.strictEqual(unit.frostfireEffects[0], originalRow);
  assert.deepEqual(originalRow, {
    remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2
  });
  assert.equal(unit.dotOwnerStartTicksApplied, false,
    'a final-tick read-set change leaves owner-start retryable');
  assert.equal(unit.bleedTurns, 2);
}

// Burn's expected one-action latch may change during the same owner-start.
// The final Bleed guard must validate all other source clocks without
// mistaking this expected Burn write for a stale read-set mutation.
{
  const unit = makeCombatant({
    id: 'owner-start-burn-latch-and-final-bleed',
    side: 'enemy',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 0,
    poisoned: false,
    burnTurns: 1,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  unit.bleedStacks = 1;
  unit.bleedTurns = 2;
  const events = api.effects.tickStartOfOwnerTurn(unit, {
    burnOutgoingPenaltyForAction: true
  });
  assert.equal(events.find(event => event.source === 'burn' && event.tag === 'burn_tick')?.dealt, 10);
  assert.equal(events.find(event => event.source === 'bleed' && event.tag === 'bleed_tick')?.dealt, 10);
  assert.equal(unit.hp, 980);
  assert.equal(unit.burnActionPending, true,
    'the expected Burn latch write remains valid through final Bleed validation');
}

// A callback during the final Bleed gate must not rebind the Burn action
// latch after its expected Engine write was validated. The caller's late latch
// value is preserved while earlier Burn damage and the phase marker roll back.
{
  const unit = makeCombatant({
    id: 'frostfire-owner-start-final-burn-latch-reentry',
    side: 'enemy',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 0,
    poisoned: false,
    burnTurns: 1,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  unit.bleedStacks = 1;
  unit.bleedTurns = 2;
  let injected = false;
  const proxy = new Proxy(unit, {
    getOwnPropertyDescriptor(inner, key) {
      // Burn's validated latch write and damage commit are complete when the
      // post-Burn read-set sweep reaches bleedTurns. Mutate the already-read
      // latch there; the second sweep must detect it before Bleed can execute.
      if (key === 'bleedTurns' && inner.dotOwnerStartTicksApplied === true
          && inner.hp === 990 && inner.burnActionPending === true && !injected) {
        injected = true;
        inner.burnActionPending = false;
      }
      return Reflect.getOwnPropertyDescriptor(inner, key);
    }
  });
  assert.throws(() => api.effects.tickStartOfOwnerTurn(proxy, {
    burnOutgoingPenaltyForAction: true
  }), error =>
    error?.code === 'STRATEGY_DOT_OWNER_START_STATE_INVALID'
      && error.field === 'burnActionPending'
      && error.reason === 'read_set_changed_after_preflight');
  assert.equal(injected, true);
  assert.equal(unit.burnActionPending, false,
    'the caller-published latch mutation survives transaction rollback');
  assert.equal(unit.burnTurns, 1);
  assert.equal(unit.burnDamagePenaltyActive, true);
  assert.equal(unit.hp, 1000,
    'the earlier Burn tick rolls back when the final read set is changed');
  assert.equal(unit.bleedStacks, 1);
  assert.equal(unit.bleedTurns, 2);
  assert.equal(unit.dotOwnerStartTicksApplied, false,
    'a final-step Burn latch conflict leaves owner-start retryable');
}

// A Proxy may lie about maxHP through ordinary property reads while the
// own-data descriptor remains unchanged. Burn must use the exact maxHP scalar
// already included in the cumulative damage preflight, never a fresh [[Get]].
{
  const unit = makeCombatant({
    id: 'frostfire-owner-start-burn-captured-maxhp',
    side: 'enemy',
    maxHP: 1000,
    hp: 1000,
    poisonTurns: 0,
    poisoned: false,
    burnTurns: 1,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  });
  unit.bleedStacks = 0;
  unit.bleedTurns = 0;
  let maxHPGetCalls = 0;
  const proxy = new Proxy(unit, {
    get(inner, key, receiver) {
      if (key === 'maxHP') {
        maxHPGetCalls += 1;
        return 2000;
      }
      return Reflect.get(inner, key, receiver);
    }
  });
  const events = api.effects.tickStartOfOwnerTurn(proxy);
  const burnEvent = events.find(event => event.source === 'burn' && event.tag === 'burn_tick');
  assert.ok(burnEvent);
  assert.equal(burnEvent.dealt, 10,
    'Burn uses the captured 1% of descriptor maxHP (1000), not the Proxy get value (2000)');
  assert.equal(unit.hp, 990);
  assert.equal(maxHPGetCalls, 0,
    'the owner-start Burn resolver must not reread maxHP after preflight');
}


/*
 * Alive is part of the owner-start decision snapshot. Accessors and inherited
 * values must not be invoked, and a Proxy [[Get]] cannot hide a live target.
 */
{
  const unit = makeCombatant({
    id: 'frostfire-alive-own-accessor',
    side: 'enemy', maxHP: 1000, hp: 1000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  unit.frostfireEffects = [row];
  let aliveGetterCalls = 0;
  Object.defineProperty(unit, 'alive', {
    configurable: true,
    enumerable: true,
    get() { aliveGetterCalls += 1; return true; }
  });
  const hpBefore = unit.hp;
  assert.throws(() => tickFrostfireWhenDue(unit), error =>
    error?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && error.field === 'alive' && error.reason === 'accessor');
  assert.equal(aliveGetterCalls, 0, 'Frostfire must not invoke an own alive accessor');
  assert.equal(unit.hp, hpBefore, 'unsafe liveness must reject before the Frostfire tick');
  assert.strictEqual(unit.frostfireEffects[0], row);
  assert.equal(row.remainingDamage, 100);
  assert.equal(row.turnsRemaining, 2);
}

{
  const unit = makeCombatant({
    id: 'dot-owner-start-alive-inherited-accessor',
    side: 'enemy', maxHP: 1000, hp: 1000
  });
  delete unit.alive;
  let aliveGetterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(unit));
  Object.defineProperty(prototype, 'alive', {
    configurable: true,
    get() { aliveGetterCalls += 1; return true; }
  });
  Object.setPrototypeOf(unit, prototype);
  const hpBefore = unit.hp;
  assert.throws(() => api.effects.tickStartOfOwnerTurn(unit), error =>
    error?.code === 'STRATEGY_DOT_OWNER_START_STATE_INVALID'
      && error.field === 'alive' && error.reason === 'inherited_value');
  assert.equal(aliveGetterCalls, 0, 'inherited liveness accessors must never execute');
  assert.equal(unit.hp, hpBefore);
  assert.equal(unit.dotOwnerStartTicksApplied, false);
}

{
  const unit = makeCombatant({
    id: 'dot-owner-start-alive-proxy-get',
    side: 'enemy', maxHP: 1000, hp: 1000,
    poisonTurns: 1, poisoned: true,
    burnTurns: 1, burnDamagePenaltyActive: true, burnActionPending: false
  });
  unit.bleedStacks = 0;
  unit.bleedTurns = 0;
  let aliveGetCalls = 0;
  const proxy = new Proxy(unit, {
    get(target, key, receiver) {
      if (key === 'alive') {
        aliveGetCalls += 1;
        return false;
      }
      return Reflect.get(target, key, receiver);
    }
  });
  const events = api.effects.tickStartOfOwnerTurn(proxy);
  const poisonTick = events.find(event => event && event.tag === 'poison_tick');
  const burnTick = events.find(event => event && event.tag === 'burn_tick');
  assert.ok(poisonTick, 'a Proxy [[Get]] cannot suppress a descriptor-confirmed Poison tick');
  assert.ok(burnTick, 'the Burn death gate must use descriptor-backed liveness');
  assert.equal(poisonTick.dealt, 10);
  assert.equal(burnTick.dealt, 10);
  assert.equal(unit.hp, 980);
  assert.equal(aliveGetCalls, 0, 'owner-start liveness must never use the Proxy [[Get]] trap');
  assert.equal(unit.dotOwnerStartTicksApplied, true);
}


/*
 * Liveness can change during a caller-controlled status descriptor callback
 * after the public owner-start entry check. Preserve the fresh pre-Frostfire
 * decision without dispatching through the Proxy [[Get]] trap.
 */
{
  const unit = makeCombatant({
    id: 'frostfire-alive-changed-during-poison-snapshot',
    side: 'enemy', maxHP: 1000, hp: 1000,
    poisonTurns: 0, poisoned: false
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  unit.frostfireEffects = [row];
  const aliveDescriptor = Object.getOwnPropertyDescriptor(unit, 'alive');
  let poisonDescriptorCalls = 0;
  let aliveGetCalls = 0;
  const proxy = new Proxy(unit, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'poisonTurns' && poisonDescriptorCalls++ === 0) {
        Object.defineProperty(target, 'alive', { ...aliveDescriptor, value: false });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (key === 'alive') {
        aliveGetCalls += 1;
        throw new Error('owner-start must not read alive through Proxy [[Get]]');
      }
      return Reflect.get(target, key, receiver);
    }
  });
  const hpBefore = unit.hp;
  const events = api.effects.tickStartOfOwnerTurn(proxy);
  assert.equal(events.some(event => event && event.tag === 'frostfire_tick'), false,
    'a target made dead during status snapshot must not receive the later Frostfire tick');
  assert.equal(unit.hp, hpBefore);
  assert.equal(row.remainingDamage, 100);
  assert.equal(row.turnsRemaining, 2);
  assert.equal(aliveGetCalls, 0,
    'the fresh pre-Frostfire liveness decision must use own descriptors, not Proxy [[Get]]');
}

// Standalone Frostfire must bind its tick/no-tick decision to the
// transaction snapshot, not carry the pre-snapshot alive Boolean across a
// caller-controlled descriptor callback on an earlier root field.
{
  const unit = makeCombatant({
    id: 'frostfire-standalone-snapshot-alive',
    side: 'enemy', maxHP: 1000, hp: 1000
  });
  const row = { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 };
  unit.frostfireEffects = [row];
  let hpDescriptorCalls = 0;
  const proxy = new Proxy(unit, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'hp' && hpDescriptorCalls++ === 0) {
        const alive = Reflect.getOwnPropertyDescriptor(target, 'alive');
        Object.defineProperty(target, 'alive', { ...alive, value: false });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(target, key, receiver) {
      if (key === 'alive') throw new Error('standalone Frostfire must not use Proxy [[Get]] for liveness');
      return Reflect.get(target, key, receiver);
    }
  });
  const hpBefore = unit.hp;
  const events = tickFrostfireWhenDue(proxy);
  assert.deepEqual(events, [],
    'a target made dead during transaction snapshot must not receive a standalone Frostfire tick');
  assert.equal(unit.alive, false, 'the caller-published liveness change is preserved');
  assert.equal(unit.hp, hpBefore);
  assert.strictEqual(unit.frostfireEffects[0], row);
  assert.equal(row.remainingDamage, 100);
  assert.equal(row.turnsRemaining, 2);
}

console.log('Frostfire state boundary passed: explicit aggregate only, one refreshed target status, conserved split ticks, duplicate-state fail-closed; source formula remains unresolved');
