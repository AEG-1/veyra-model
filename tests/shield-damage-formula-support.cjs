'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R246 = require('../runtime/adapters/live_combat_stat_observation.js');

const HISTORICAL_SHIELD_DAMAGE_FIELDS = [
  'base_shield_rate',
  'oathshield_remaining',
  'shield_capacity',
  'shield_rate',
  'shield_value',
  'ignore_shield',
  'blocked',
  'damage_before_shield',
  'damage_dealt',
  'damage_input',
  'dealt'
];

function makePayload(formula, kind = 'attack') {
  return {
    ok: true,
    season_match: { id: 90210 },
    match: { turn_no: 17, ended: false },
    last_log_id: 1,
    new_logs: [{
      id: 1,
      datetime: 'synthetic-clock-unverified',
      details: {
        kind,
        formula,
        actor: { key: 'synthetic-actor', side: 'ally', name: 'actor' },
        target: { key: 'synthetic-target', side: 'enemy', name: 'target' },
        skill: { name: 'Synthetic shield probe' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

function makeCombatant(id, options = {}) {
  return api.effects.makeCombatant({
    id,
    side: options.side || 'ally',
    class: options.className || 'Warrior',
    hp: options.hp == null ? 100 : options.hp,
    maxHP: options.maxHP == null ? 100 : options.maxHP,
    shield: options.shield == null ? 0 : options.shield,
    oathShieldLayer: options.oathShieldLayer == null ? null : options.oathShieldLayer
  });
}

async function main() {
  // These historical candidates are raw observations, not a typed shield
  // layer registry. Keep numeric ignore_shield values numeric and preserve
  // explicit zero/null and absent states without inventing a source mapping.
  const formula = {
    base_shield_rate: 0.12,
    oathshield_remaining: 30,
    shield_capacity: 50,
    shield_rate: 0.18,
    shield_value: 40,
    ignore_shield: 1,
    blocked: 20,
    damage_before_shield: 75,
    damage_dealt: 55,
    damage_input: 80,
    dealt: 60
  };
  assert.deepEqual(Object.keys(formula), HISTORICAL_SHIELD_DAMAGE_FIELDS);
  const payload = makePayload(formula);
  const payloadBefore = structuredClone(payload);
  const batch = R246.extractLiveCombatStatObservationsResearch246(payload);
  assert.equal(batch.attackObservations.length, 1);
  const observation = batch.attackObservations[0];
  assert.deepEqual(observation.rawFormula, formula);
  assert.deepEqual(observation.formulaFieldsPresent, HISTORICAL_SHIELD_DAMAGE_FIELDS);
  assert.deepEqual(observation.actorCombatStats, { attack: {}, defense: {} });
  assert.deepEqual(observation.targetCombatStats, { attack: {}, defense: {} });
  assert.deepEqual(observation.exchange, {});
  assert.deepEqual(observation.resolution, {});
  assert.deepEqual(payload, payloadBefore, 'R246 raw shield observation must not mutate source data');
  assert.equal(typeof observation.rawFormula.ignore_shield, 'number',
    'a numeric historical path is not silently cast to the model boolean option');

  const partialFormula = {
    shield_value: 0,
    ignore_shield: 0,
    oathshield_remaining: null,
    blocked: 0
  };
  const partial = R246.extractLiveCombatStatObservationsResearch246(
    makePayload(partialFormula)
  ).attackObservations[0];
  assert.deepEqual(partial.rawFormula, partialFormula);
  assert.deepEqual(partial.formulaFieldsPresent, Object.keys(partialFormula));
  assert.equal(Object.prototype.hasOwnProperty.call(partial.rawFormula, 'shield_rate'), false);
  assert.equal(partial.rawFormula.shield_value, 0);
  assert.equal(partial.rawFormula.ignore_shield, 0);
  assert.equal(partial.rawFormula.oathshield_remaining, null);

  const nonAttack = R246.extractLiveCombatStatObservationsResearch246(
    makePayload(formula, 'status')
  );
  assert.equal(nonAttack.attackObservations.length, 0);
  assert.equal(nonAttack.logRows.length, 1);
  assert.equal(nonAttack.logRows[0].hasFormula, true);
  assert.deepEqual(nonAttack.logRows[0].rawDetailsSnapshot.formula, formula,
    'non-attack raw details are retained as a deeply detached immutable snapshot');
  assert.equal(Object.isFrozen(nonAttack.logRows[0].rawDetailsSnapshot), true);

  // A generic aggregate shield has no source-owned layer. The ledger reports
  // the residual as genericRemaining rather than claiming it is Oath/Mana/etc.
  const generic = makeCombatant('generic-shield', { hp: 100, maxHP: 100, shield: 60 });
  const genericBefore = api.shieldLedger.inspectShieldLedger(generic);
  assert.deepEqual({
    aggregate: genericBefore.aggregate,
    trackedTotal: genericBefore.trackedTotal,
    genericRemaining: genericBefore.genericRemaining,
    activeLayers: genericBefore.activeLayers
  }, {
    aggregate: 60,
    trackedTotal: 0,
    genericRemaining: 60,
    activeLayers: []
  });

  // Shield inspection is a read-only projection. It must consume own data
  // descriptors and reject accessor/inherited state without executing it.
  {
    const accessorUnit = makeCombatant('shield-ledger-top-level-accessor', {
      hp: 100, maxHP: 100, shield: 15
    });
    let getterCalls = 0;
    Object.defineProperty(accessorUnit, 'shield', {
      configurable: true,
      enumerable: true,
      get() { getterCalls += 1; return 15; }
    });
    const accessorDescriptor = Object.getOwnPropertyDescriptor(accessorUnit, 'shield');
    assert.throws(
      () => api.shieldLedger.inspectShieldLedger(accessorUnit),
      error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
        && error.field === 'shield'
        && error.reason === 'own_accessor'
    );
    assert.equal(getterCalls, 0, 'top-level shield accessors are never invoked during inspection');
    assert.deepEqual(Object.getOwnPropertyDescriptor(accessorUnit, 'shield'), accessorDescriptor,
      'rejected top-level accessors remain unchanged');
  }

  {
    const nestedAccessorUnit = makeCombatant('shield-ledger-nested-accessor', {
      hp: 100, maxHP: 100, shield: 20,
      oathShieldLayer: { remaining: 20, capacity: 20, turnsRemaining: 1 }
    });
    let getterCalls = 0;
    Object.defineProperty(nestedAccessorUnit.oathShieldLayer, 'remaining', {
      configurable: true,
      enumerable: true,
      get() { getterCalls += 1; return 20; }
    });
    assert.throws(
      () => api.shieldLedger.inspectShieldLedger(nestedAccessorUnit),
      error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
        && error.field === 'oathShieldLayer.remaining'
        && error.reason === 'own_accessor'
    );
    assert.equal(getterCalls, 0, 'nested shield accessors are never invoked during inspection');
  }

  {
    const inheritedUnit = makeCombatant('shield-ledger-inherited', {
      hp: 100, maxHP: 100, shield: 20
    });
    delete inheritedUnit.shield;
    const prototype = Object.create(Object.getPrototypeOf(inheritedUnit));
    Object.defineProperty(prototype, 'shield', {
      configurable: true,
      enumerable: true,
      value: 20,
      writable: true
    });
    Object.setPrototypeOf(inheritedUnit, prototype);
    assert.throws(
      () => api.shieldLedger.inspectShieldLedger(inheritedUnit),
      error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
        && error.field === 'shield'
        && error.reason === 'inherited_property'
    );
  }

  {
    const proxyTarget = makeCombatant('shield-ledger-reflection-failure', {
      hp: 100, maxHP: 100, shield: 20
    });
    const proxy = new Proxy(proxyTarget, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'shield') throw new Error('injected shield descriptor failure');
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    assert.throws(
      () => api.shieldLedger.inspectShieldLedger(proxy),
      error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
        && error.field === 'shield'
        && error.reason === 'reflection_failure'
        && error.cause instanceof Error
    );
  }

  {
    const bundleUnit = makeCombatant('shield-ledger-bundle-accessor', {
      hp: 100, maxHP: 100, shield: 30
    });
    bundleUnit.radiantGuardSacredOathBundle = {
      remaining: 30,
      grantedTotal: 30,
      applierId: bundleUnit.id,
      expiryClock: 'recipient_owner_turn_start',
      componentAllocation: 'unresolved',
      components: [
        { source: 'radiant_guard', rate: 0.12, granted: 12 },
        { source: 'sacred_oath', rate: 0.18, granted: 18 }
      ]
    };
    let getterCalls = 0;
    Object.defineProperty(bundleUnit.radiantGuardSacredOathBundle.components[0], 'granted', {
      configurable: true,
      enumerable: true,
      get() { getterCalls += 1; return 12; }
    });
    assert.throws(
      () => api.shieldLedger.inspectShieldLedger(bundleUnit),
      error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
        && error.field === 'radiantGuardSacredOathBundle.components[0].granted'
        && error.reason === 'own_accessor'
    );
    assert.equal(getterCalls, 0, 'component accessors are never invoked during bundle inspection');
  }

  {
    // Each source field is captured once; later reads cannot replace the
    // aggregate value used to reconcile a co-grant bundle.
    const backing = makeCombatant('shield-ledger-single-snapshot', {
      hp: 100, maxHP: 100, shield: 30
    });
    backing.radiantGuardSacredOathBundle = {
      remaining: 30,
      grantedTotal: 30,
      applierId: backing.id,
      expiryClock: 'recipient_owner_turn_start',
      componentAllocation: 'unresolved',
      components: [
        { source: 'radiant_guard', rate: 0.12, granted: 12 },
        { source: 'sacred_oath', rate: 0.18, granted: 18 }
      ]
    };
    let shieldDescriptorReads = 0;
    const proxy = new Proxy(backing, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'shield') {
          shieldDescriptorReads += 1;
          if (shieldDescriptorReads > 1) {
            throw new Error('shield descriptor was re-read');
          }
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    const ledger = api.shieldLedger.inspectShieldLedger(proxy);
    assert.equal(ledger.aggregate, 30);
    assert.equal(ledger.trackedTotal, 30);
    assert.equal(shieldDescriptorReads, 1,
      'bundle reconciliation reuses the original aggregate snapshot');
  }

  {
    const iteratorUnit = makeCombatant('shield-ledger-poisoned-array-iterator', {
      hp: 100, maxHP: 100, shield: 20
    });
    const originalIterator = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
    let iteratorCalls = 0;
    Object.defineProperty(Array.prototype, Symbol.iterator, {
      configurable: true,
      enumerable: originalIterator.enumerable,
      writable: true,
      value() {
        iteratorCalls += 1;
        throw new Error('poisoned page Array iterator');
      }
    });
    let iteratorLedger;
    try {
      iteratorLedger = api.shieldLedger.inspectShieldLedger(iteratorUnit);
    } finally {
      Object.defineProperty(Array.prototype, Symbol.iterator, originalIterator);
    }
    assert.equal(iteratorCalls, 0, 'shield inspection must not dispatch through the page Array iterator');
    assert.equal(iteratorLedger.aggregate, 20);
    assert.equal(iteratorLedger.genericRemaining, 20);
  }

  // The public Effects entry point must establish a descriptor-only
  // aggregate snapshot before any layer validator or shield absorption read.
  {
    const rootAccessor = makeCombatant('apply-damage-root-shield-accessor', {
      hp: 100, maxHP: 100, shield: 20
    });
    let getterCalls = 0;
    const originalDescriptor = Object.getOwnPropertyDescriptor(rootAccessor, 'shield');
    Object.defineProperty(rootAccessor, 'shield', {
      configurable: true,
      enumerable: true,
      get() { getterCalls += 1; return 20; }
    });
    const accessorDescriptor = Object.getOwnPropertyDescriptor(rootAccessor, 'shield');
    assert.throws(
      () => api.effects.applyDamage(rootAccessor, 10),
      error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
        && error.field === 'shield'
        && error.reason === 'own_accessor'
    );
    assert.equal(getterCalls, 0, 'direct applyDamage never invokes the aggregate shield accessor');
    assert.equal(rootAccessor.hp, 100, 'aggregate accessor rejection precedes HP mutation');
    assert.deepEqual(Object.getOwnPropertyDescriptor(rootAccessor, 'shield'), accessorDescriptor,
      'aggregate accessor rejection preserves the original accessor descriptor');
    assert.notDeepEqual(accessorDescriptor, originalDescriptor);
  }

  {
    const nestedAccessor = makeCombatant('apply-damage-nested-shield-accessor', {
      hp: 100,
      maxHP: 100,
      shield: 20,
      oathShieldLayer: { remaining: 20, capacity: 30, turnsRemaining: 1 }
    });
    let getterCalls = 0;
    const originalLayerDescriptor = Object.getOwnPropertyDescriptor(nestedAccessor.oathShieldLayer, 'remaining');
    Object.defineProperty(nestedAccessor.oathShieldLayer, 'remaining', {
      configurable: true,
      enumerable: true,
      get() { getterCalls += 1; return 20; }
    });
    const accessorDescriptor = Object.getOwnPropertyDescriptor(nestedAccessor.oathShieldLayer, 'remaining');
    assert.throws(
      () => api.effects.applyDamage(nestedAccessor, 10),
      error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
        && error.field === 'oathShieldLayer.remaining'
        && error.reason === 'own_accessor'
    );
    assert.equal(getterCalls, 0, 'direct applyDamage never invokes a nested shield-layer accessor');
    assert.equal(nestedAccessor.hp, 100, 'nested accessor rejection precedes HP mutation');
    assert.equal(nestedAccessor.shield, 20, 'nested accessor rejection preserves aggregate shield');
    assert.deepEqual(
      Object.getOwnPropertyDescriptor(nestedAccessor.oathShieldLayer, 'remaining'),
      accessorDescriptor,
      'nested accessor rejection preserves the original remaining descriptor'
    );
    assert.notDeepEqual(accessorDescriptor, originalLayerDescriptor);
  }

  // The generic public Effects target guard must not evaluate an own or
  // inherited slotVacant accessor before a damage operation. Data descriptors
  // remain compatible, including a false value inherited from a trusted base.
  for (const probe of [
    {
      label: 'own slotVacant accessor',
      expectedReason: 'own_accessor',
      install(target, getter) {
        Object.defineProperty(target, 'slotVacant', {
          configurable: true, enumerable: true, get: getter
        });
      }
    },
    {
      label: 'inherited slotVacant accessor',
      expectedReason: 'inherited_accessor',
      install(target, getter) {
        delete target.slotVacant;
        const prototype = Object.create(Object.getPrototypeOf(target));
        Object.defineProperty(prototype, 'slotVacant', {
          configurable: true, enumerable: true, get: getter
        });
        Object.setPrototypeOf(target, prototype);
      }
    }
  ]) {
    const target = makeCombatant('apply-damage-' + probe.label.replace(/ /g, '-'), {
      hp: 100, maxHP: 100, shield: 20
    });
    const beforeHP = target.hp;
    const beforeShield = target.shield;
    let getterCalls = 0;
    const getter = () => { getterCalls += 1; return false; };
    probe.install(target, getter);

    assert.throws(
      () => api.effects.applyDamage(target, 10),
      error => error.code === 'STRATEGY_VACANT_SLOT_STATE_INVALID'
        && error.field === 'slotVacant'
        && error.reason === probe.expectedReason,
      probe.label + ' must be rejected before target mutation'
    );
    assert.equal(getterCalls, 0, probe.label + ' must never be invoked');
    assert.equal(target.hp, beforeHP, probe.label + ' must not mutate HP');
    assert.equal(target.shield, beforeShield, probe.label + ' must not mutate aggregate shield');
  }

  {
    const prototype = { slotVacant: false };
    const target = makeCombatant('apply-damage-inherited-vacancy-data', {
      hp: 100, maxHP: 100, shield: 0
    });
    delete target.slotVacant;
    Object.setPrototypeOf(target, Object.assign(Object.create(Object.getPrototypeOf(target)), prototype));
    const result = api.effects.applyDamage(target, 10);
    assert.equal(result.dealt, 10,
      'a non-accessor inherited false vacancy flag remains compatible');
    assert.equal(target.hp, 90);
  }

  {
    const target = makeCombatant('apply-damage-inherited-vacant-data', {
      hp: 100, maxHP: 100, shield: 20
    });
    delete target.slotVacant;
    const prototype = Object.create(Object.getPrototypeOf(target));
    Object.defineProperty(prototype, 'slotVacant', {
      value: true, writable: true, configurable: true, enumerable: true
    });
    Object.setPrototypeOf(target, prototype);
    assert.throws(
      () => api.effects.applyDamage(target, 10),
      error => error.code === 'STRATEGY_VACANT_SLOT_NOT_COMBATANT'
        && error.unitId === target.id,
      'an inherited data-backed vacant-slot marker retains the established rejection'
    );
    assert.equal(target.hp, 100, 'inherited vacancy rejection must precede HP mutation');
    assert.equal(target.shield, 20, 'inherited vacancy rejection must preserve shield');
  }

  {
    const target = makeCombatant('apply-damage-slot-vacant-get-trap', {
      hp: 100, maxHP: 100, shield: 0
    });
    let slotVacantGetCalls = 0;
    const proxy = new Proxy(target, {
      get(record, key, receiver) {
        if (key === 'slotVacant') {
          slotVacantGetCalls += 1;
          return true;
        }
        return Reflect.get(record, key, receiver);
      }
    });
    const result = api.effects.applyDamage(proxy, 10);
    assert.equal(slotVacantGetCalls, 0,
      'the generic Effects target guard must not dispatch through Proxy [[Get]] for slotVacant');
    assert.equal(result.dealt, 10,
      'descriptor-backed slot vacancy remains authoritative when a Proxy get trap fabricates a value');
    assert.equal(target.hp, 90);
  }

  {
    const target = makeCombatant('apply-damage-slot-vacant-reflection-failure', {
      hp: 100, maxHP: 100, shield: 20
    });
    let slotVacantGetCalls = 0;
    const proxy = new Proxy(target, {
      getOwnPropertyDescriptor(record, key) {
        if (key === 'slotVacant') throw new Error('synthetic vacancy reflection failure');
        return Reflect.getOwnPropertyDescriptor(record, key);
      },
      get(record, key, receiver) {
        if (key === 'slotVacant') {
          slotVacantGetCalls += 1;
          return false;
        }
        return Reflect.get(record, key, receiver);
      }
    });
    assert.throws(
      () => api.effects.applyDamage(proxy, 10),
      error => error.code === 'STRATEGY_VACANT_SLOT_STATE_INVALID'
        && error.field === 'slotVacant'
        && error.reason === 'reflection_failure',
      'a failed vacancy descriptor read must fail closed before damage mutation'
    );
    assert.equal(slotVacantGetCalls, 0,
      'a failed vacancy descriptor read must not fall back to Proxy [[Get]]');
    assert.equal(target.hp, 100, 'vacancy reflection failure must not mutate HP');
    assert.equal(target.shield, 20, 'vacancy reflection failure must not mutate aggregate shield');
  }

  // A Proxy that acknowledges a shield-layer write without storing it
  // must fail the postcondition and leave both the layer and aggregate intact.
  {
    const layerTarget = { remaining: 20, capacity: 30, turnsRemaining: 1 };
    const originalLayerDescriptor = Object.getOwnPropertyDescriptor(layerTarget, 'remaining');
    let remainingWriteCalls = 0;
    const layer = new Proxy(layerTarget, {
      getOwnPropertyDescriptor(target, key) {
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
      defineProperty(target, key, descriptor) {
        if (key === 'remaining') {
          remainingWriteCalls += 1;
          return true; // Deliberately acknowledge without changing the target.
        }
        return Reflect.defineProperty(target, key, descriptor);
      }
    });
    const unit = makeCombatant('apply-damage-layer-write-discarded', {
      hp: 100, maxHP: 100, shield: 20
    });
    // makeCombatant intentionally detaches supplied ledgers; attach the Proxy
    // afterward so applyDamage observes the real hostile descriptor boundary.
    unit.oathShieldLayer = layer;
    const originalShieldDescriptor = Object.getOwnPropertyDescriptor(unit, 'shield');
    assert.throws(
      () => api.effects.applyDamage(unit, 10),
      error => error.code === 'STRATEGY_SHIELD_DAMAGE_COMMIT_FAILED'
        && error.reason === 'postcondition_mismatch'
        && error.rollbackVerified === true
    );
    assert.equal(remainingWriteCalls, 2,
      'the failed write and defensive restoration both pass through the layer Proxy');
    assert.equal(unit.hp, 100, 'a failed shield commit must not apply HP damage');
    assert.deepEqual(Object.getOwnPropertyDescriptor(unit, 'shield'), originalShieldDescriptor,
      'a failed layer postcondition preserves the aggregate descriptor and value');
    assert.deepEqual(Object.getOwnPropertyDescriptor(layer, 'remaining'), originalLayerDescriptor,
      'a discarded layer write leaves the captured layer descriptor unchanged');
  }

  // A nested Proxy trap can mutate a later aggregate destination before
  // its staged write has run. Rollback must restore the full captured write
  // set, including that not-yet-attempted root destination.
  {
    let unit = null;
    let aggregateSideEffect = false;
    const layerTarget = { remaining: 20, capacity: 30, turnsRemaining: 1 };
    const originalLayerDescriptor = Object.getOwnPropertyDescriptor(layerTarget, 'remaining');
    let remainingWriteCalls = 0;
    const layer = new Proxy(layerTarget, {
      getOwnPropertyDescriptor(target, key) {
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
      defineProperty(target, key, descriptor) {
        if (key === 'remaining' && descriptor.value === 10) {
          remainingWriteCalls += 1;
          const aggregate = Object.getOwnPropertyDescriptor(unit, 'shield');
          Object.defineProperty(unit, 'shield', { ...aggregate, value: 5 });
          aggregateSideEffect = true;
          return true; // Discard the layer write after corrupting the future root write.
        }
        return Reflect.defineProperty(target, key, descriptor);
      }
    });
    unit = makeCombatant('apply-damage-proxy-mutates-unattempted-aggregate', {
      hp: 100, maxHP: 100, shield: 20
    });
    unit.oathShieldLayer = layer;
    const originalShieldDescriptor = Object.getOwnPropertyDescriptor(unit, 'shield');
    assert.throws(
      () => api.effects.applyDamage(unit, 10),
      error => error.code === 'STRATEGY_SHIELD_DAMAGE_COMMIT_FAILED'
        && error.reason === 'postcondition_mismatch'
        && error.rollbackVerified === true,
      'the commit must roll back a later destination changed by an earlier Proxy side effect'
    );
    assert.equal(aggregateSideEffect, true);
    assert.equal(remainingWriteCalls, 1,
      'the forward layer write is intercepted; rollback restores the unchanged layer descriptor');
    assert.equal(unit.hp, 100);
    assert.deepEqual(Object.getOwnPropertyDescriptor(unit, 'shield'), originalShieldDescriptor,
      'rollback must restore the not-yet-attempted aggregate destination');
    assert.deepEqual(Object.getOwnPropertyDescriptor(layer, 'remaining'), originalLayerDescriptor,
      'rollback must restore the nested layer descriptor as well');
  }

  // If a later aggregate write throws after a layer has changed, rollback
  // restores the earlier layer before returning a typed failure. A rejected
  // no-op restore of the already-original aggregate is verified by descriptor.
  {
    const root = makeCombatant('apply-damage-late-aggregate-write-throws', {
      hp: 100, maxHP: 100, shield: 20,
      oathShieldLayer: { remaining: 20, capacity: 30, turnsRemaining: 1 }
    });
    const originalShieldDescriptor = Object.getOwnPropertyDescriptor(root, 'shield');
    const originalLayerDescriptor = Object.getOwnPropertyDescriptor(root.oathShieldLayer, 'remaining');
    let shieldWriteCalls = 0;
    const target = new Proxy(root, {
      getOwnPropertyDescriptor(inner, key) {
        return Reflect.getOwnPropertyDescriptor(inner, key);
      },
      defineProperty(inner, key, descriptor) {
        if (key === 'shield') {
          shieldWriteCalls += 1;
          throw new Error('injected aggregate shield commit failure');
        }
        return Reflect.defineProperty(inner, key, descriptor);
      }
    });
    assert.throws(
      () => api.effects.applyDamage(target, 10),
      error => error.code === 'STRATEGY_SHIELD_DAMAGE_COMMIT_FAILED'
        && error.reason === 'write_failed'
        && error.rollbackVerified === true
        && error.cause instanceof Error
    );
    assert.equal(shieldWriteCalls, 2,
      'the failing aggregate commit and its no-op restoration are both attempted');
    assert.equal(root.hp, 100, 'a later shield write failure must precede HP mutation');
    assert.deepEqual(Object.getOwnPropertyDescriptor(root, 'shield'), originalShieldDescriptor,
      'the aggregate remains exactly at its original descriptor and value');
    assert.deepEqual(Object.getOwnPropertyDescriptor(root.oathShieldLayer, 'remaining'), originalLayerDescriptor,
      'an earlier successful layer write is rolled back exactly');
  }

  // Proxy traps may throw any JavaScript value, not only Error objects.
  // Preserve falsy throws (including null) without reading them or confusing
  // their presence with an internally generated postcondition failure.
  {
    const thrownValues = [undefined, null, false, 0, ''];
    for (let index = 0; index < thrownValues.length; index += 1) {
      const thrownValue = thrownValues[index];
      const root = makeCombatant('apply-damage-falsy-proxy-throw-' + index, {
        hp: 100, maxHP: 100, shield: 20,
        oathShieldLayer: { remaining: 20, capacity: 30, turnsRemaining: 1 }
      });
      const originalShieldDescriptor = Object.getOwnPropertyDescriptor(root, 'shield');
      const originalLayerDescriptor = Object.getOwnPropertyDescriptor(root.oathShieldLayer, 'remaining');
      const target = new Proxy(root, {
        getOwnPropertyDescriptor(inner, key) {
          return Reflect.getOwnPropertyDescriptor(inner, key);
        },
        defineProperty(inner, key, descriptor) {
          if (key === 'shield' && descriptor.value === 10) throw thrownValue;
          return Reflect.defineProperty(inner, key, descriptor);
        }
      });
      let translatedFailure = null;
      try {
        api.effects.applyDamage(target, 10);
      } catch (error) {
        translatedFailure = error;
      }
      assert.ok(translatedFailure instanceof TypeError,
        'every falsy Proxy throw must be translated into a typed commit failure');
      assert.equal(translatedFailure.code, 'STRATEGY_SHIELD_DAMAGE_COMMIT_FAILED');
      assert.equal(translatedFailure.reason, 'write_failed');
      assert.equal(translatedFailure.rollbackVerified, true);
      assert.equal(Object.prototype.hasOwnProperty.call(translatedFailure, 'cause'), true,
        'the translated failure retains cause presence even when the thrown value is undefined');
      assert.equal(translatedFailure.cause, thrownValue,
        'the translated failure preserves the exact falsy thrown value');
      assert.equal(root.hp, 100, 'a falsy Proxy throw must not reach the HP mutation phase');
      assert.deepEqual(Object.getOwnPropertyDescriptor(root, 'shield'), originalShieldDescriptor);
      assert.deepEqual(
        Object.getOwnPropertyDescriptor(root.oathShieldLayer, 'remaining'),
        originalLayerDescriptor,
        'the earlier nested write is restored after the falsy root throw'
      );
    }
  }

  // A nested Proxy can throw an arbitrary object with accessor-backed
  // metadata. Error translation must preserve it as cause without reading it.
  {
    const root = makeCombatant('apply-damage-proxy-thrown-error-accessors', {
      hp: 100, maxHP: 100, shield: 20,
      oathShieldLayer: { remaining: 20, capacity: 30, turnsRemaining: 1 }
    });
    const originalShieldDescriptor = Object.getOwnPropertyDescriptor(root, 'shield');
    const originalLayerDescriptor = Object.getOwnPropertyDescriptor(root.oathShieldLayer, 'remaining');
    let thrownValueGetterCalls = 0;
    const thrownValue = new Proxy({}, {
      get(_target, key) {
        if (key === 'field' || key === 'reason' || key === 'code') {
          thrownValueGetterCalls += 1;
          throw new Error('shield commit inspected a caller-thrown value');
        }
        return undefined;
      }
    });
    const layerTarget = root.oathShieldLayer;
    const layer = new Proxy(layerTarget, {
      getOwnPropertyDescriptor(target, key) {
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
      defineProperty(target, key, descriptor) {
        if (key === 'remaining' && descriptor.value === 10) throw thrownValue;
        return Reflect.defineProperty(target, key, descriptor);
      }
    });
    root.oathShieldLayer = layer;
    assert.throws(
      () => api.effects.applyDamage(root, 10),
      error => error.code === 'STRATEGY_SHIELD_DAMAGE_COMMIT_FAILED'
        && error.reason === 'write_failed'
        && error.rollbackVerified === true
        && error.cause === thrownValue
    );
    assert.equal(thrownValueGetterCalls, 0,
      'failure translation does not read accessors on the thrown Proxy');
    assert.deepEqual(Object.getOwnPropertyDescriptor(root, 'shield'), originalShieldDescriptor);
    assert.deepEqual(Object.getOwnPropertyDescriptor(layer, 'remaining'), originalLayerDescriptor);
    assert.equal(root.hp, 100);
  }

  // The options descriptor trap runs before HP/death handling. A trusted
  // own ignoreShield:true option must not let that callback poison the later
  // Revive death-cleanup constructor, collection methods or math intrinsics.
  {
    const originals = {
      number: Object.getOwnPropertyDescriptor(globalThis, 'Number'),
      filter: Object.getOwnPropertyDescriptor(Array.prototype, 'filter'),
      find: Object.getOwnPropertyDescriptor(Array.prototype, 'find'),
      abs: Object.getOwnPropertyDescriptor(Math, 'abs')
    };
    let poisonInstalled = false;
    let poisonedIntrinsicCalls = 0;
    const poison = name => function poisonedDeathCleanupIntrinsic() {
      poisonedIntrinsicCalls += 1;
      throw new Error('ambient ' + name + ' must not run after the options descriptor trap');
    };
    const optionsTarget = { ignoreShield: true };
    const options = new Proxy(optionsTarget, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'ignoreShield' && !poisonInstalled) {
          poisonInstalled = true;
          Object.defineProperty(globalThis, 'Number', {
            ...originals.number, value: poison('Number')
          });
          Object.defineProperty(Array.prototype, 'filter', {
            ...originals.filter, value: poison('Array.prototype.filter')
          });
          Object.defineProperty(Array.prototype, 'find', {
            ...originals.find, value: poison('Array.prototype.find')
          });
          Object.defineProperty(Math, 'abs', {
            ...originals.abs, value: poison('Math.abs')
          });
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    const target = makeCombatant('apply-damage-poisoned-revive-death-cleanup', {
      hp: 5, maxHP: 100, shield: 10
    });
    target.reviveShieldAmount = 10;
    target.reviveShieldTurns = 1;
    let result = null;
    let failure = null;
    try {
      result = api.effects.applyDamage(target, 10, options);
    } catch (error) {
      failure = error;
    } finally {
      Object.defineProperty(globalThis, 'Number', originals.number);
      Object.defineProperty(Array.prototype, 'filter', originals.filter);
      Object.defineProperty(Array.prototype, 'find', originals.find);
      Object.defineProperty(Math, 'abs', originals.abs);
    }
    assert.equal(poisonInstalled, true,
      'the own ignoreShield descriptor trap runs before the death cleanup');
    assert.equal(poisonedIntrinsicCalls, 0,
      'Revive cleanup uses captured numeric/math intrinsics and indexed traversal');
    assert.equal(failure, null,
      'hostile post-descriptor intrinsic replacement does not interrupt death cleanup');
    assert.equal(result.dealt, 5);
    assert.equal(result.killed, true);
    assert.equal(result.reviveShieldClockClearedOnDeath, true);
    assert.equal(result.reviveShieldLayerClearedOnDeath, true);
    assert.equal(result.reviveShieldAmountClearedOnDeath, 10);
    assert.equal(result.reviveShieldDeathCleanupUnresolved, false);
    assert.equal(target.hp, 0);
    assert.equal(target.alive, false);
    assert.equal(target.shield, 0);
    assert.equal(target.reviveShieldAmount, 0);
    assert.equal(target.reviveShieldTurns, 0);
    for (const [key, descriptor] of Object.entries({
      number: originals.number,
      filter: originals.filter,
      find: originals.find,
      abs: originals.abs
    })) {
      const current = key === 'number'
        ? Object.getOwnPropertyDescriptor(globalThis, 'Number')
        : key === 'filter' || key === 'find'
          ? Object.getOwnPropertyDescriptor(Array.prototype, key)
          : Object.getOwnPropertyDescriptor(Math, 'abs');
      assert.deepEqual(current, descriptor, 'exact original ' + key + ' descriptor restored');
    }
  }

  // A descriptor trap can poison same-realm intrinsics after the live shield
  // ledger is inspected. The public damage path must use captured predicates
  // and indexed writes throughout validation and absorption.
  {
    let poisonInstalled = false;
    let poisonedIntrinsicCalls = 0;
    const intrinsicTargets = [
      [Array, 'isArray'],
      [Array.prototype, 'filter'],
      [Array.prototype, 'map'],
      [Array.prototype, 'push'],
      [Array.prototype, Symbol.iterator],
      [Object.prototype, 'hasOwnProperty'],
      [Number, 'isFinite'],
      [Number, 'isInteger'],
      [Math, 'max'],
      [Math, 'min']
    ];
    const originalDescriptors = [];
    for (let index = 0; index < intrinsicTargets.length; index += 1) {
      const owner = intrinsicTargets[index][0];
      const key = intrinsicTargets[index][1];
      originalDescriptors[index] = Object.getOwnPropertyDescriptor(owner, key);
    }
    const sourceLayer = new Proxy({ remaining: 20, capacity: 30, turnsRemaining: 1 }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'remaining' && !poisonInstalled) {
          poisonInstalled = true;
          for (let index = 0; index < intrinsicTargets.length; index += 1) {
            const owner = intrinsicTargets[index][0];
            const key = intrinsicTargets[index][1];
            const descriptor = originalDescriptors[index];
            Object.defineProperty(owner, key, {
              value() {
                poisonedIntrinsicCalls += 1;
                throw new Error('direct applyDamage invoked a poisoned same-realm intrinsic');
              },
              writable: descriptor.writable,
              enumerable: descriptor.enumerable,
              configurable: descriptor.configurable
            });
          }
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    const target = makeCombatant('apply-damage-poisoned-array-intrinsics', {
      hp: 100,
      maxHP: 100,
      shield: 20
    });
    // Preserve the Proxy itself; the constructor's normal detached ledger copy
    // would intentionally remove the caller-controlled descriptor trap.
    target.oathShieldLayer = sourceLayer;
    let result = null;
    let failure = null;
    try {
      result = api.effects.applyDamage(target, 10);
    } catch (error) {
      failure = error;
    } finally {
      for (let index = 0; index < intrinsicTargets.length; index += 1) {
        Object.defineProperty(intrinsicTargets[index][0], intrinsicTargets[index][1], originalDescriptors[index]);
      }
    }
    for (let index = 0; index < intrinsicTargets.length; index += 1) {
      assert.deepEqual(
        Object.getOwnPropertyDescriptor(intrinsicTargets[index][0], intrinsicTargets[index][1]),
        originalDescriptors[index],
        'direct applyDamage restores the exact original descriptor for poisoned intrinsic ' + index
      );
    }
    assert.equal(poisonInstalled, true,
      'the nested layer descriptor trap poisoned intrinsics after module initialization');
    assert.equal(poisonedIntrinsicCalls, 0,
      'direct applyDamage never dispatches through the poisoned Array/Object/Number/Math intrinsics');
    assert.equal(failure, null,
      'direct applyDamage completes after the nested descriptor trap poisons same-realm intrinsics');
    assert.equal(result.blocked, 10);
    assert.equal(result.dealt, 0);
    assert.equal(result.hpAfter, 100);
    assert.equal(target.shield, 10);
    assert.equal(target.oathShieldLayer.remaining, 10);
  }

  // The same post-snapshot boundary also protects Saint's Miracle Thread.
  // A shield-layer descriptor trap may replace ambient Math.round before the
  // lethal HP branch, but the captured Engine intrinsic must still complete the
  // full damage/revival result.
  {
    const originalRoundDescriptor = Object.getOwnPropertyDescriptor(Math, 'round');
    let poisonInstalled = false;
    let poisonedRoundCalls = 0;
    const sourceLayer = new Proxy({
      remaining: 20,
      capacity: 30,
      turnsRemaining: 1
    }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'remaining' && !poisonInstalled) {
          poisonInstalled = true;
          Object.defineProperty(Math, 'round', {
            value() {
              poisonedRoundCalls += 1;
              throw new Error('ambient Math.round must not run after shield snapshot callbacks');
            },
            writable: originalRoundDescriptor.writable,
            enumerable: originalRoundDescriptor.enumerable,
            configurable: originalRoundDescriptor.configurable
          });
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    const saint = makeCombatant('apply-damage-poisoned-round-miracle-thread', {
      className: 'Saint',
      hp: 5,
      maxHP: 100,
      shield: 20
    });
    // Retain the caller-owned Proxy; makeCombatant normally clones its ledgers.
    saint.oathShieldLayer = sourceLayer;
    let result = null;
    let failure = null;
    try {
      result = api.effects.applyDamage(saint, 30);
    } catch (error) {
      failure = error;
    } finally {
      Object.defineProperty(Math, 'round', originalRoundDescriptor);
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(Math, 'round'), originalRoundDescriptor,
      'the exact original Math.round descriptor is restored');
    assert.equal(poisonInstalled, true,
      'the shield snapshot invokes the hostile nested descriptor trap');
    assert.equal(poisonedRoundCalls, 0,
      'Miracle Thread uses the captured Math.round after shield inspection');
    assert.equal(failure, null,
      'a poisoned ambient rounding helper does not interrupt the completed damage transition');
    assert.equal(result.blocked, 20);
    assert.equal(result.dealt, 5);
    assert.equal(result.revived, true);
    assert.equal(result.revivedHP, 20);
    assert.equal(result.hpAfter, 20);
    assert.equal(saint.hp, 20);
    assert.equal(saint.alive, true);
    assert.equal(saint.shield, 0);
    assert.equal(saint.oathShieldLayer, null);
    assert.equal(saint.miracleThreadUsed, true);
  }

  // With exactly one active Oathshield source, a known damage transaction
  // consumes only that layer and reports shield-blocked vs HP-removed amounts.
  const oath = makeCombatant('oath-shield', {
    hp: 100,
    maxHP: 100,
    shield: 30,
    oathShieldLayer: { remaining: 30, capacity: 50, turnsRemaining: 1 }
  });
  const oathLedger = api.shieldLedger.inspectShieldLedger(oath);
  assert.equal(oathLedger.trackedTotal, 30);
  assert.equal(oathLedger.genericRemaining, 0);
  assert.deepEqual(oathLedger.activeLayers.map(layer => layer.key), ['oathshield']);
  const oathDamage = api.effects.applyDamage(oath, 40, { source: 'synthetic', tag: 'oath-absorption' });
  assert.equal(oathDamage.input, 40);
  assert.equal(oathDamage.blocked, 30);
  assert.equal(oathDamage.postShieldDamage, 10);
  assert.equal(oathDamage.dealt, 10);
  assert.equal(oathDamage.hpBefore, 100);
  assert.equal(oathDamage.hpAfter, 90);
  assert.equal(oathDamage.hpDelta, -10);
  assert.equal(oath.shield, 0);
  assert.equal(oath.oathShieldLayer.remaining, 0);
  assert.equal(oath.oathShieldLayer.turnsRemaining, 1);

  // Generic and source-owned positive shield sources cannot be combined when
  // no capture-backed absorption priority is available; no partial damage is
  // committed before the fail-closed ledger error.
  const mixed = makeCombatant('mixed-shield', {
    hp: 100,
    maxHP: 100,
    shield: 35,
    oathShieldLayer: { remaining: 20, capacity: 20, turnsRemaining: 1 }
  });
  const mixedBefore = structuredClone(mixed);
  assert.throws(
    () => api.effects.applyDamage(mixed, 10, { source: 'synthetic', tag: 'ambiguous' }),
    error => error.code === 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED'
      && error.layers.includes('oathshield')
      && error.layers.includes('generic')
  );
  assert.deepEqual(mixed, mixedBefore, 'ambiguous shield overlap must fail before mutation');

  // Shield bypass is an explicit boolean helper option. It leaves the shield
  // aggregate intact while applying the full amount to HP; it is not inferred
  // from a historical numeric ignore_shield field.
  const piercing = makeCombatant('piercing-damage', { hp: 100, maxHP: 100, shield: 20 });
  const bypass = api.effects.applyDamage(piercing, 30, {
    ignoreShield: true, source: 'synthetic', tag: 'explicit-bypass'
  });
  assert.equal(bypass.input, 30);
  assert.equal(bypass.blocked, 0);
  assert.equal(bypass.postShieldDamage, 30);
  assert.equal(bypass.dealt, 30);
  assert.equal(piercing.hp, 70);
  assert.equal(piercing.shield, 20);

  // Event-time logged shield outcomes are applied through a separate adapter.
  // Its blocked/dealt pair is combined as an amount and then reconciled with
  // the current model ledger; this does not establish historical path binding.
  const logged = makeCombatant('logged-shield', { hp: 100, maxHP: 100, shield: 10 });
  const loggedResult = api.effects.applyLoggedDamage(logged, {
    blocked: 10,
    dealt: 20,
    source: 'synthetic',
    tag: 'logged-amounts'
  });
  assert.equal(loggedResult.input, 30);
  assert.equal(loggedResult.blocked, 10);
  assert.equal(loggedResult.postShieldDamage, 20);
  assert.equal(loggedResult.dealt, 20);
  assert.equal(logged.hp, 80);
  assert.equal(logged.shield, 0);

  // The pair form is a complete observation: absence, null or undefined is
  // not evidence of zero blocked/dealt damage. Mixed representations are
  // ambiguous and must not silently prefer one value source.
  const invalidLoggedInputs = [
    { name: 'dealt-only', input: { dealt: 20 }, code: 'STRATEGY_LOGGED_DAMAGE_INPUT_INCOMPLETE' },
    { name: 'blocked-only', input: { blocked: 10 }, code: 'STRATEGY_LOGGED_DAMAGE_INPUT_INCOMPLETE' },
    { name: 'null-options', input: null, code: 'STRATEGY_LOGGED_DAMAGE_INPUT_INCOMPLETE' },
    { name: 'blocked-undefined', input: { blocked: undefined, dealt: 20 }, code: 'STRATEGY_LOGGED_DAMAGE_INPUT_INVALID' },
    { name: 'blocked-null', input: { blocked: null, dealt: 20 }, code: 'STRATEGY_LOGGED_DAMAGE_INPUT_INVALID' },
    { name: 'dealt-undefined', input: { blocked: 10, dealt: undefined }, code: 'STRATEGY_LOGGED_DAMAGE_INPUT_INVALID' },
    { name: 'dealt-null', input: { blocked: 10, dealt: null }, code: 'STRATEGY_LOGGED_DAMAGE_INPUT_INVALID' },
    { name: 'input-undefined', input: { damageInput: undefined }, code: 'STRATEGY_LOGGED_DAMAGE_INPUT_INVALID' },
    { name: 'input-null', input: { damageInput: null }, code: 'STRATEGY_LOGGED_DAMAGE_INPUT_INVALID' },
    { name: 'mixed-representation', input: { damageInput: 30, blocked: 10, dealt: 20 }, code: 'STRATEGY_LOGGED_DAMAGE_INPUT_AMBIGUOUS' },
    { name: 'null-input-mixed', input: { damageInput: null, blocked: 0, dealt: 20 }, code: 'STRATEGY_LOGGED_DAMAGE_INPUT_AMBIGUOUS' },
    { name: 'overflow-pair', input: { blocked: Number.MAX_VALUE, dealt: Number.MAX_VALUE }, code: 'STRATEGY_LOGGED_DAMAGE_INPUT_INVALID' }
  ];
  for (const field of ['damageInput', 'blocked', 'dealt']) {
    const invalidValues = [true, false, '0', '20', -1, NaN, Infinity, -Infinity];
    for (const [valueIndex, value] of invalidValues.entries()) {
      const input = field === 'damageInput'
        ? { damageInput: value }
        : field === 'blocked'
          ? { blocked: value, dealt: 1 }
          : { blocked: 1, dealt: value };
      invalidLoggedInputs.push({
        name: field + '-invalid-' + valueIndex,
        input,
        code: 'STRATEGY_LOGGED_DAMAGE_INPUT_INVALID'
      });
    }
  }
  for (const { name, input, code } of invalidLoggedInputs) {
    const target = makeCombatant('invalid-logged-' + name, {
      hp: 100,
      maxHP: 100,
      shield: 10,
      oathShieldLayer: { remaining: 10, capacity: 20, turnsRemaining: 1 }
    });
    const before = structuredClone(target);
    assert.throws(
      () => api.effects.applyLoggedDamage(target, input),
      error => error.code === code
    );
    assert.deepEqual(target, before, 'incomplete/ambiguous logged damage must fail before mutation');
  }

  // Explicit zero values remain valid for both complete input forms; zero is
  // not interchangeable with an omitted, null or undefined observation.
  const explicitZeroBlocked = makeCombatant('explicit-zero-blocked', {
    hp: 100, maxHP: 100, shield: 0
  });
  const explicitZeroResult = api.effects.applyLoggedDamage(explicitZeroBlocked, {
    blocked: 0,
    dealt: 20
  });
  assert.equal(explicitZeroResult.input, 20);
  assert.equal(explicitZeroResult.blocked, 0);
  assert.equal(explicitZeroResult.dealt, 20);
  assert.equal(explicitZeroBlocked.hp, 80);

  const explicitZeroPair = makeCombatant('explicit-zero-pair', {
    hp: 100, maxHP: 100, shield: 0
  });
  const explicitZeroPairResult = api.effects.applyLoggedDamage(explicitZeroPair, {
    blocked: 0,
    dealt: 0
  });
  assert.equal(explicitZeroPairResult.input, 0);
  assert.equal(explicitZeroPairResult.blocked, 0);
  assert.equal(explicitZeroPairResult.dealt, 0);
  assert.equal(explicitZeroPair.hp, 100);

  const explicitZeroInput = makeCombatant('explicit-zero-input', {
    hp: 100, maxHP: 100, shield: 0
  });
  const explicitZeroInputResult = api.effects.applyLoggedDamage(explicitZeroInput, {
    damageInput: 0
  });
  assert.equal(explicitZeroInputResult.input, 0);
  assert.equal(explicitZeroInputResult.blocked, 0);
  assert.equal(explicitZeroInputResult.dealt, 0);
  assert.equal(explicitZeroInput.hp, 100);

  const explicitInput = makeCombatant('explicit-damage-input', {
    hp: 100, maxHP: 100, shield: 10
  });
  const explicitInputResult = api.effects.applyLoggedDamage(explicitInput, {
    damageInput: 30
  });
  assert.equal(explicitInputResult.input, 30);
  assert.equal(explicitInputResult.blocked, 10);
  assert.equal(explicitInputResult.dealt, 20);
  assert.equal(explicitInput.hp, 80);

  // Shield bypass is a privileged boolean option, not a truthy/falsy
  // value. Invalid own values and inherited flags must fail before any HP,
  // aggregate shield or source-owned layer mutation.
  const invalidShieldBypassValues = [
    null, undefined, 'false', 'true', '', 0, 1, {}, [], NaN, Infinity, -Infinity
  ];
  for (const [index, value] of invalidShieldBypassValues.entries()) {
    const target = makeCombatant('invalid-shield-bypass-' + index, {
      hp: 100,
      maxHP: 100,
      shield: 10,
      oathShieldLayer: { remaining: 10, capacity: 20, turnsRemaining: 1 }
    });
    const before = structuredClone(target);
    assert.throws(
      () => api.effects.applyDamage(target, 10, { ignoreShield: value }),
      error => error.code === 'STRATEGY_DAMAGE_IGNORE_SHIELD_INVALID'
    );
    assert.deepEqual(target, before,
      'invalid shield-bypass options must fail before HP or shield mutation');
  }

  const inheritedBypassTarget = makeCombatant('inherited-shield-bypass', {
    hp: 100,
    maxHP: 100,
    shield: 10
  });
  const inheritedBypassBefore = structuredClone(inheritedBypassTarget);
  const inheritedBypassOptions = Object.create({ ignoreShield: true });
  assert.throws(
    () => api.effects.applyDamage(inheritedBypassTarget, 10, inheritedBypassOptions),
    error => error.code === 'STRATEGY_DAMAGE_IGNORE_SHIELD_INVALID'
  );
  assert.deepEqual(inheritedBypassTarget, inheritedBypassBefore,
    'inherited shield-bypass flags cannot bypass shield or mutate the target');

  const accessorBypassTarget = makeCombatant('accessor-shield-bypass', {
    hp: 100,
    maxHP: 100,
    shield: 10
  });
  const accessorBypassBefore = structuredClone(accessorBypassTarget);
  const accessorBypassOptions = {};
  Object.defineProperty(accessorBypassOptions, 'ignoreShield', { get: () => true });
  assert.throws(
    () => api.effects.applyDamage(accessorBypassTarget, 10, accessorBypassOptions),
    error => error.code === 'STRATEGY_DAMAGE_IGNORE_SHIELD_INVALID'
  );
  assert.deepEqual(accessorBypassTarget, accessorBypassBefore,
    'accessor shield-bypass flags cannot bypass shield or mutate the target');

  const explicitFalseBypass = makeCombatant('explicit-false-shield-bypass', {
    hp: 100,
    maxHP: 100,
    shield: 10,
    oathShieldLayer: { remaining: 10, capacity: 20, turnsRemaining: 1 }
  });
  const explicitFalseResult = api.effects.applyDamage(explicitFalseBypass, 10, { ignoreShield: false });
  assert.equal(explicitFalseResult.blocked, 10);
  assert.equal(explicitFalseResult.dealt, 0);
  assert.equal(explicitFalseBypass.hp, 100);
  assert.equal(explicitFalseBypass.shield, 0);

    // Options are caller-controlled too: a descriptor trap can poison a
  // global used by the lethal Revive cleanup after HP/alive have changed.
  // Captured numeric/math intrinsics must still finish the existing cleanup.
  {
    const target = makeCombatant('apply-damage-ignore-shield-revive-death-cleanup', {
      hp: 100, maxHP: 100, shield: 20
    });
    // makeCombatant only projects the aggregate and Oathshield fields. Attach
    // the isolated Revive clock explicitly so the death-cleanup path is real.
    target.reviveShieldAmount = 20;
    target.reviveShieldTurns = 1;
    const originalAbsDescriptor = Object.getOwnPropertyDescriptor(Math, 'abs');
    let descriptorTrapCalls = 0;
    let poisonedAbsCalls = 0;
    const optionTarget = { ignoreShield: true };
    const options = new Proxy(optionTarget, {
      getOwnPropertyDescriptor(inner, key) {
        if (key === 'ignoreShield') {
          descriptorTrapCalls += 1;
          Object.defineProperty(Math, 'abs', {
            value() {
              poisonedAbsCalls += 1;
              throw new Error('ambient Math.abs must not run during Revive death cleanup');
            },
            writable: originalAbsDescriptor.writable,
            enumerable: originalAbsDescriptor.enumerable,
            configurable: originalAbsDescriptor.configurable
          });
        }
        return Reflect.getOwnPropertyDescriptor(inner, key);
      }
    });
    let result = null;
    let failure = null;
    try {
      result = api.effects.applyDamage(target, 150, options);
    } catch (error) {
      failure = error;
    } finally {
      Object.defineProperty(Math, 'abs', originalAbsDescriptor);
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(Math, 'abs'), originalAbsDescriptor,
      'the exact original Math.abs descriptor is restored');
    assert.ok(descriptorTrapCalls > 0, 'the options own-descriptor trap was exercised');
    assert.equal(poisonedAbsCalls, 0,
      'Revive death cleanup uses the module-captured Math.abs after the options callback');
    assert.equal(failure, null,
      'a poisoned ambient Math.abs does not interrupt lethal shield-ignoring damage');
    assert.equal(result.blocked, 0);
    assert.equal(result.postShieldDamage, 150);
    assert.equal(result.dealt, 100);
    assert.equal(result.hpAfter, 0);
    assert.equal(result.killed, true);
    assert.equal(result.reviveShieldClockClearedOnDeath, true);
    assert.equal(result.reviveShieldLayerClearedOnDeath, true);
    assert.equal(result.reviveShieldAmountClearedOnDeath, 20);
    assert.equal(result.reviveShieldDeathCleanupUnresolved, false);
    assert.equal(target.hp, 0);
    assert.equal(target.alive, false);
    assert.equal(target.shield, 0);
    assert.equal(target.reviveShieldAmount, 0);
    assert.equal(target.reviveShieldTurns, 0);
  }

// The logged raw-input wrapper must not turn a malformed or inherited flag
  // into an own truthy value before reaching applyDamage().
  for (const options of [
    { damageInput: 10, ignoreShield: 'false' },
    Object.assign(Object.create({ ignoreShield: true }), { damageInput: 10 })
  ]) {
    const target = makeCombatant('invalid-logged-shield-bypass-' + (options.ignoreShield || 'inherited'), {
      hp: 100,
      maxHP: 100,
      shield: 10
    });
    const before = structuredClone(target);
    assert.throws(
      () => api.effects.applyLoggedDamage(target, options),
      error => error.code === 'STRATEGY_DAMAGE_IGNORE_SHIELD_INVALID'
    );
    assert.deepEqual(target, before,
      'logged damage cannot coerce or inherit shield-bypass options');
  }

  assert.throws(
    () => api.effects.applyLoggedDamage(makeCombatant('pair-shield-bypass'), {
      blocked: 0, dealt: 10, ignoreShield: true
    }),
    error => error.code === 'STRATEGY_LOGGED_DAMAGE_INPUT_AMBIGUOUS'
  );

  // Aegis's recipient-only shield bypass follows the same strict own-boolean
  // boundary. Invalid flags reject before either participant's state changes.
  const makeAegisPair = prefix => ({
    recipient: makeCombatant(prefix + '-recipient', { hp: 100, maxHP: 100, shield: 10 }),
    protector: makeCombatant(prefix + '-protector', { hp: 100, maxHP: 100, shield: 10 })
  });

  const aegisDefaultPair = makeAegisPair('aegis-default-bypass');
  const aegisDefaultResult = api.effects.applyAegisInterventionRedirect(
    aegisDefaultPair.recipient, aegisDefaultPair.protector, 10
  );
  assert.equal(aegisDefaultResult.recipientResult.blocked, 5);
  assert.equal(aegisDefaultResult.protectorResult.blocked, 5);
  assert.equal(aegisDefaultPair.recipient.shield, 5);
  assert.equal(aegisDefaultPair.protector.shield, 5);

  const aegisFalsePair = makeAegisPair('aegis-explicit-false-bypass');
  const aegisFalseResult = api.effects.applyAegisInterventionRedirect(
    aegisFalsePair.recipient, aegisFalsePair.protector, 10, { ignoreRecipientShield: false }
  );
  assert.equal(aegisFalseResult.recipientResult.blocked, 5);
  assert.equal(aegisFalseResult.protectorResult.blocked, 5);
  assert.equal(aegisFalsePair.recipient.shield, 5);
  assert.equal(aegisFalsePair.protector.shield, 5);

  const aegisTruePair = makeAegisPair('aegis-explicit-true-bypass');
  const aegisTrueResult = api.effects.applyAegisInterventionRedirect(
    aegisTruePair.recipient, aegisTruePair.protector, 10, { ignoreRecipientShield: true }
  );
  assert.equal(aegisTrueResult.recipientResult.blocked, 0);
  assert.equal(aegisTrueResult.recipientResult.dealt, 5);
  assert.equal(aegisTruePair.recipient.hp, 95);
  assert.equal(aegisTruePair.recipient.shield, 10,
    'Aegis recipient bypass must preserve the recipient shield');
  assert.equal(aegisTrueResult.protectorResult.blocked, 5);
  assert.equal(aegisTrueResult.protectorResult.dealt, 0);
  assert.equal(aegisTruePair.protector.hp, 100);
  assert.equal(aegisTruePair.protector.shield, 5,
    'Aegis recipient bypass must not bypass the protector shield');

  const aegisAccessorOptions = {};
  Object.defineProperty(aegisAccessorOptions, 'ignoreRecipientShield', { get: () => true });
  const invalidAegisBypassOptions = [
    ['own undefined', { ignoreRecipientShield: undefined }],
    ['own null', { ignoreRecipientShield: null }],
    ['wrong string type', { ignoreRecipientShield: 'true' }],
    ['wrong numeric type', { ignoreRecipientShield: 1 }],
    ['inherited flag', Object.create({ ignoreRecipientShield: true })],
    ['accessor flag', aegisAccessorOptions],
    ['null options object', null]
  ];
  for (const [label, options] of invalidAegisBypassOptions) {
    const pair = makeAegisPair('invalid-aegis-bypass-' + label.replace(/[^a-z0-9]+/gi, '-'));
    const recipientBefore = structuredClone(pair.recipient);
    const protectorBefore = structuredClone(pair.protector);
    assert.throws(
      () => api.effects.applyAegisInterventionRedirect(pair.recipient, pair.protector, 10, options),
      error => error.code === 'STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
      label + ' must reject with the typed Aegis bypass error'
    );
    assert.deepEqual(pair.recipient, recipientBefore,
      label + ' must leave the recipient byte-for-byte unchanged');
    assert.deepEqual(pair.protector, protectorBefore,
      label + ' must leave the protector byte-for-byte unchanged');
  }

  // Palladion is an exported current helper. Its reflected amount must
  // remain an explicit finite nonnegative number; booleans, strings and null
  // must not be multiplied into an unintended damage transaction.
  const palladionAttacker = makeCombatant('palladion-reflect-valid', {
    hp: 100, maxHP: 100, shield: 0
  });
  const palladionResult = api.effects.palladionReflect(20, palladionAttacker);
  assert.equal(palladionResult.input, 10);
  assert.equal(palladionResult.blocked, 0);
  assert.equal(palladionResult.dealt, 10);
  assert.equal(palladionAttacker.hp, 90);

  const palladionZeroAttacker = makeCombatant('palladion-reflect-zero', {
    hp: 100, maxHP: 100, shield: 0
  });
  const palladionZeroBefore = structuredClone(palladionZeroAttacker);
  const palladionZeroResult = api.effects.palladionReflect(0, palladionZeroAttacker);
  assert.equal(palladionZeroResult.input, 0);
  assert.equal(palladionZeroResult.dealt, 0);
  assert.deepEqual(palladionZeroAttacker, palladionZeroBefore,
    'an explicit zero absorbed amount remains a valid no-op');

  const invalidPalladionAmounts = [
    true, false, '20', '0', null, undefined, -1, NaN, Infinity, -Infinity
  ];
  for (const [index, absorbed] of invalidPalladionAmounts.entries()) {
    const attacker = makeCombatant('invalid-palladion-reflect-' + index, {
      hp: 100, maxHP: 100, shield: 10,
      oathShieldLayer: { remaining: 10, capacity: 20, turnsRemaining: 1 }
    });
    const before = structuredClone(attacker);
    assert.throws(
      () => api.effects.palladionReflect(absorbed, attacker),
      error => error.code === 'STRATEGY_PALLADION_REFLECT_INPUT_INVALID'
    );
    assert.deepEqual(attacker, before,
      'invalid Palladion reflect amounts must fail before attacker HP/shield/layer mutation');
  }

  assert.throws(
    () => api.effects.applyDamage(makeCombatant('bad-damage'), -1),
    /finite and non-negative/
  );

  // Oathshield's exported profile and max-level options control the actual
  // shield grant. They must be own data properties, not truthy/coercible or
  // inherited configuration.
  const makeOathshieldPair = prefix => ({
    owner: makeCombatant(prefix + '-owner', {
      hp: 100, maxHP: 100, shield: 0, class: 'Warrior'
    }),
    recipient: makeCombatant(prefix + '-recipient', {
      hp: 100, maxHP: 100, shield: 0, class: 'Warrior'
    })
  });

  const oathDefaultPair = makeOathshieldPair('oath-default-options');
  const oathDefault = api.effects.oathshieldOnStun(
    oathDefaultPair.owner, oathDefaultPair.recipient, 0.10
  );
  assert.equal(oathDefault.activated, true);
  assert.equal(oathDefault.balanceProfile, 'capture_era');
  assert.equal(oathDefault.effectiveRate, 0.10);
  assert.equal(oathDefault.duration, 2);
  assert.equal(oathDefaultPair.recipient.oathShieldLayer.capacity, 10);
  assert.equal(oathDefaultPair.owner.oathShieldCooldown, 3);

  const oathExplicitCapturePair = makeOathshieldPair('oath-explicit-capture-era');
  const oathExplicitCapture = api.effects.oathshieldOnStun(
    oathExplicitCapturePair.owner, oathExplicitCapturePair.recipient, 0.10, 3,
    { balanceProfile: 'capture_era', maxLevel: false }
  );
  assert.equal(oathExplicitCapture.activated, true);
  assert.equal(oathExplicitCapture.balanceProfile, 'capture_era');
  assert.equal(oathExplicitCapture.effectiveRate, 0.10);
  assert.equal(oathExplicitCapturePair.recipient.oathShieldLayer.capacity, 10);

  const oathExplicitCurrentFalsePair = makeOathshieldPair('oath-explicit-current-false');
  const oathExplicitCurrentFalse = api.effects.oathshieldOnStun(
    oathExplicitCurrentFalsePair.owner, oathExplicitCurrentFalsePair.recipient, 0.10, 4,
    { balanceProfile: 'current', maxLevel: false }
  );
  assert.equal(oathExplicitCurrentFalse.activated, true);
  assert.equal(oathExplicitCurrentFalse.balanceProfile, 'current');
  assert.equal(oathExplicitCurrentFalse.effectiveRate, 0.05);
  assert.equal(oathExplicitCurrentFalsePair.recipient.oathShieldLayer.capacity, 5);

  const oathCurrentDefaultPair = makeOathshieldPair('oath-current-default-max-level');
  const oathCurrentDefault = api.effects.oathshieldOnStun(
    oathCurrentDefaultPair.owner, oathCurrentDefaultPair.recipient, 0.10, 4,
    { balanceProfile: 'current' }
  );
  assert.equal(oathCurrentDefault.activated, true);
  assert.equal(oathCurrentDefault.effectiveRate, 0.05,
    'current profile without max-level retains its rate adjustment');
  assert.equal(oathCurrentDefault.duration, 1);
  assert.equal(oathCurrentDefaultPair.recipient.oathShieldLayer.capacity, 5);

  const oathCurrentMaxPair = makeOathshieldPair('oath-current-max-level');
  const oathCurrentMax = api.effects.oathshieldOnStun(
    oathCurrentMaxPair.owner, oathCurrentMaxPair.recipient, 0.10, 4,
    { balanceProfile: 'current', maxLevel: true }
  );
  assert.equal(oathCurrentMax.activated, true);
  assert.equal(oathCurrentMax.effectiveRate, 0.10);
  assert.equal(oathCurrentMaxPair.recipient.oathShieldLayer.capacity, 10);

  const invalidOathshieldOptions = [
    ['own undefined profile', { balanceProfile: undefined }],
    ['own null profile', { balanceProfile: null }],
    ['wrong profile type', { balanceProfile: false }],
    ['unknown profile', { balanceProfile: 'unknown' }],
    ['own undefined maxLevel', { maxLevel: undefined }],
    ['own null maxLevel', { maxLevel: null }],
    ['string false maxLevel', { balanceProfile: 'current', maxLevel: 'false' }],
    ['numeric maxLevel', { maxLevel: 1 }],
    ['object maxLevel', { maxLevel: { enabled: true } }],
    ['null options', null]
  ];
  for (const [label, options] of invalidOathshieldOptions) {
    const pair = makeOathshieldPair('invalid-oath-' + label.replace(/[^a-z0-9]+/gi, '-'));
    const ownerBefore = structuredClone(pair.owner);
    const recipientBefore = structuredClone(pair.recipient);
    assert.throws(
      () => api.effects.oathshieldOnStun(pair.owner, pair.recipient, 0.10, 3, options),
      error => error.code === 'STRATEGY_OATHSHIELD_OPTIONS_INVALID',
      label + ' must reject with the typed Oathshield options error'
    );
    assert.deepEqual(pair.owner, ownerBefore,
      label + ' must not change the owner cooldown or state');
    assert.deepEqual(pair.recipient, recipientBefore,
      label + ' must not change recipient shield or layer state');
  }

  const inheritedOathProfile = Object.assign(
    Object.create({ balanceProfile: 'current' }), { maxLevel: false }
  );
  const inheritedOathMaxLevel = Object.assign(
    Object.create({ maxLevel: true }), { balanceProfile: 'current' }
  );
  for (const [label, options] of [
    ['inherited profile', inheritedOathProfile],
    ['inherited maxLevel', inheritedOathMaxLevel]
  ]) {
    const pair = makeOathshieldPair('invalid-oath-' + label.replace(/[^a-z0-9]+/gi, '-'));
    const ownerBefore = structuredClone(pair.owner);
    const recipientBefore = structuredClone(pair.recipient);
    assert.throws(
      () => api.effects.oathshieldOnStun(pair.owner, pair.recipient, 0.10, 3, options),
      error => error.code === 'STRATEGY_OATHSHIELD_OPTIONS_INVALID'
    );
    assert.deepEqual(pair.owner, ownerBefore);
    assert.deepEqual(pair.recipient, recipientBefore);
  }

  for (const key of ['balanceProfile', 'maxLevel']) {
    let getterCalls = 0;
    const options = { balanceProfile: 'current', maxLevel: false };
    Object.defineProperty(options, key, {
      enumerable: true,
      configurable: true,
      get() { getterCalls += 1; return key === 'balanceProfile' ? 'current' : true; }
    });
    const pair = makeOathshieldPair('invalid-oath-accessor-' + key);
    const ownerBefore = structuredClone(pair.owner);
    const recipientBefore = structuredClone(pair.recipient);
    assert.throws(
      () => api.effects.oathshieldOnStun(pair.owner, pair.recipient, 0.10, 3, options),
      error => error.code === 'STRATEGY_OATHSHIELD_OPTIONS_INVALID'
    );
    assert.equal(getterCalls, 0, key + ' accessor must not execute');
    assert.deepEqual(pair.owner, ownerBefore);
    assert.deepEqual(pair.recipient, recipientBefore);
  }

  // Runic Momentum and Runebound Slash grant primitives must not interpret
  // a missing support/co-grant ledger as proof that the corresponding source
  // is absent. Both helpers validate the complete explicit shield state before
  // writing their aggregate or own source layer.
  {
    const cases = [
      {
        label: 'Runic Momentum / missing aggregate shield',
        field: 'shield',
        code: 'STRATEGY_RUNIC_MOMENTUM_SHIELD_OVERLAP_UNRESOLVED',
        grant(owner) {
          return api.effects.applyRunicMomentumShield(owner, 100, {
            applierId: owner.id, fullRunicEnergyConsumed: true, connectedHit: true
          });
        }
      },
      {
        label: 'Runic Momentum / missing Radiant Guard ledger',
        field: 'radiantGuardShieldLayer',
        code: 'STRATEGY_RADIANT_GUARD_SHIELD_LAYER_STATE_REQUIRED',
        grant(owner) {
          return api.effects.applyRunicMomentumShield(owner, 100, {
            applierId: owner.id, fullRunicEnergyConsumed: true, connectedHit: true
          });
        }
      },
      {
        label: 'Runic Momentum / missing Runic co-grant ledger',
        field: 'coGrantShieldBundle',
        code: 'STRATEGY_SHIELD_COGRANT_BUNDLE_STATE_REQUIRED',
        grant(owner) {
          return api.effects.applyRunicMomentumShield(owner, 100, {
            applierId: owner.id, fullRunicEnergyConsumed: true, connectedHit: true
          });
        }
      },
      {
        label: 'Runebound Slash / missing Sacred Oath ledger',
        field: 'sacredOathShieldLayer',
        code: 'STRATEGY_SACRED_OATH_SHIELD_LAYER_STATE_REQUIRED',
        grant(owner) {
          return api.effects.applyRuneboundSlashShield(owner, 100, {
            applierId: owner.id, connectedHit: true
          });
        }
      },
      {
        label: 'Runebound Slash / missing support composite ledger',
        field: 'radiantGuardSacredOathBundle',
        code: 'STRATEGY_SUPPORT_SHIELD_COGRANT_BUNDLE_STATE_REQUIRED',
        grant(owner) {
          return api.effects.applyRuneboundSlashShield(owner, 100, {
            applierId: owner.id, connectedHit: true
          });
        }
      }
    ];
    for (const row of cases) {
      const owner = makeCombatant('incomplete-shield-ledger-' + row.field, {
        className: 'Magic Knight', hp: 100, maxHP: 100, shield: 0
      });
      delete owner[row.field];
      const before = structuredClone(owner);
      assert.throws(row.grant.bind(null, owner), error => error.code === row.code,
        row.label + ' must reject unknown shield-source state');
      assert.deepEqual(owner, before,
        row.label + ' must not partially write aggregate shield or a source layer');
    }
  }

  // Direct grant helpers retain their explicit Revive-overlap dispositions.
  // The shared descriptor snapshot captures the amount and duration before the
  // grant helper rejects; neither the aggregate nor the source layer is written.
  {
    const cases = [
      {
        label: 'Runic Momentum / positive Revive overlap',
        code: 'STRATEGY_RUNIC_MOMENTUM_SHIELD_OVERLAP_UNRESOLVED',
        grant(owner) {
          return api.effects.applyRunicMomentumShield(owner, 100, {
            applierId: owner.id, fullRunicEnergyConsumed: true, connectedHit: true
          });
        }
      },
      {
        label: 'Runebound Slash / positive Revive overlap',
        code: 'STRATEGY_RUNEBOUND_SLASH_SHIELD_OVERLAP_UNRESOLVED',
        grant(owner) {
          return api.effects.applyRuneboundSlashShield(owner, 100, {
            applierId: owner.id, connectedHit: true
          });
        }
      }
    ];
    for (const row of cases) {
      const owner = makeCombatant('positive-revive-overlap-' + row.label, {
        className: 'Magic Knight', hp: 100, maxHP: 100, shield: 0
      });
      owner.reviveShieldAmount = 7;
      owner.reviveShieldTurns = 1;
      const before = structuredClone(owner);
      assert.throws(() => row.grant(owner), error =>
        error.code === row.code && error.unitId === owner.id,
        row.label + ' must reject the captured positive Revive amount');
      assert.deepEqual(owner, before,
        row.label + ' must not write aggregate shield or a source layer');
    }
  }

  // Complete, explicitly empty ledgers retain the existing supported grant
  // outcomes and formulas for both direct Engine primitives.
  {
    const runicOwner = makeCombatant('complete-runic-grant-ledger', {
      className: 'Magic Knight', hp: 100, maxHP: 100, shield: 0
    });
    const runic = api.effects.applyRunicMomentumShield(runicOwner, 100, {
      applierId: runicOwner.id, fullRunicEnergyConsumed: true, connectedHit: true
    });
    assert.equal(runic.status, 'granted');
    assert.equal(runic.shieldAdded, 30);
    assert.equal(runicOwner.shield, 30);
    assert.equal(runicOwner.runicMomentumLayer.remaining, 30);

    const runeboundOwner = makeCombatant('complete-runebound-grant-ledger', {
      className: 'Magic Knight', hp: 100, maxHP: 100, shield: 0
    });
    const runebound = api.effects.applyRuneboundSlashShield(runeboundOwner, 100, {
      applierId: runeboundOwner.id, connectedHit: true
    });
    assert.equal(runebound.status, 'granted');
    assert.equal(runebound.shieldAdded, 25);
    assert.equal(runeboundOwner.shield, 25);
    assert.equal(runeboundOwner.runeboundSlashLayer.remaining, 25);
  }


  // Both direct grant helpers must reject an own accessor through the same
  // descriptor-safe complete-ledger validator, without invoking it or writing.
  {
    const cases = [
      {
        label: 'Runic Momentum / accessor-backed shield ledger',
        field: 'radiantGuardShieldLayer',
        grant(owner) {
          return api.effects.applyRunicMomentumShield(owner, 100, {
            applierId: owner.id, fullRunicEnergyConsumed: true, connectedHit: true
          });
        }
      },
      {
        label: 'Runebound Slash / accessor-backed shield ledger',
        field: 'radiantGuardShieldLayer',
        grant(owner) {
          return api.effects.applyRuneboundSlashShield(owner, 100, {
            applierId: owner.id, connectedHit: true
          });
        }
      },
      {
        label: 'Runebound Slash / accessor-backed aggregate shield',
        field: 'shield',
        grant(owner) {
          return api.effects.applyRuneboundSlashShield(owner, 100, {
            applierId: owner.id, connectedHit: true
          });
        }
      }
    ];
    for (const row of cases) {
      const owner = makeCombatant('accessor-shield-ledger-' + row.label, {
        className: 'Magic Knight', hp: 100, maxHP: 100, shield: 0
      });
      let getterCalls = 0;
      const hostileGetter = function () {
        getterCalls += 1;
        owner.shield = 1000;
        return null;
      };
      Object.defineProperty(owner, row.field, {
        configurable: true,
        enumerable: true,
        get: hostileGetter
      });
      const before = Reflect.ownKeys(owner).map(key => {
        const descriptor = Object.getOwnPropertyDescriptor(owner, key);
        return Object.prototype.hasOwnProperty.call(descriptor, 'value')
          ? [key, 'data', descriptor.enumerable, descriptor.writable,
            descriptor.configurable, structuredClone(descriptor.value)]
          : [key, 'accessor', descriptor.enumerable, descriptor.configurable,
            descriptor.get, descriptor.set];
      });
      assert.throws(() => row.grant(owner), error =>
        error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
          && error.unitId === owner.id
          && error.field === row.field
          && error.reason === 'own_accessor',
        row.label + ' must reject the accessor before executing it');
      assert.equal(getterCalls, 0, row.label + ' must not execute page-controlled accessors');
      assert.deepEqual(Reflect.ownKeys(owner).map(key => {
        const descriptor = Object.getOwnPropertyDescriptor(owner, key);
        return Object.prototype.hasOwnProperty.call(descriptor, 'value')
          ? [key, 'data', descriptor.enumerable, descriptor.writable,
            descriptor.configurable, structuredClone(descriptor.value)]
          : [key, 'accessor', descriptor.enumerable, descriptor.configurable,
            descriptor.get, descriptor.set];
      }), before, row.label + ' must not partially mutate the owner or its descriptors');
    }
  }


  // The Eclipse Sever/Runebound skill co-grant is another direct grant entry
  // point. It must share the same descriptor-safe complete-ledger boundary.
  {
    const owner = makeCombatant('runic-cogrant-accessor-preflight', {
      className: 'Magic Knight', hp: 100, maxHP: 100, shield: 0
    });
    let getterCalls = 0;
    const hostileGetter = function () {
      getterCalls += 1;
      owner.shield = 1000;
      return null;
    };
    Object.defineProperty(owner, 'radiantGuardShieldLayer', {
      configurable: true,
      enumerable: true,
      get: hostileGetter
    });
    const before = Reflect.ownKeys(owner).map(key => {
      const descriptor = Object.getOwnPropertyDescriptor(owner, key);
      return Object.prototype.hasOwnProperty.call(descriptor, 'value')
        ? [key, 'data', descriptor.enumerable, descriptor.writable,
          descriptor.configurable, structuredClone(descriptor.value)]
        : [key, 'accessor', descriptor.enumerable, descriptor.configurable,
          descriptor.get, descriptor.set];
    });
    assert.throws(() => api.effects.applyRunicSkillShieldCoGrantBundle(owner, 100, {
      skillName: 'Eclipse Sever',
      applierId: owner.id,
      fullRunicEnergyConsumed: true,
      connectedHit: true
    }), error => error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
      && error.unitId === owner.id
      && error.field === 'radiantGuardShieldLayer'
      && error.reason === 'own_accessor');
    assert.equal(getterCalls, 0, 'Runic skill co-grant must not execute a source-ledger getter');
    assert.deepEqual(Reflect.ownKeys(owner).map(key => {
      const descriptor = Object.getOwnPropertyDescriptor(owner, key);
      return Object.prototype.hasOwnProperty.call(descriptor, 'value')
        ? [key, 'data', descriptor.enumerable, descriptor.writable,
          descriptor.configurable, structuredClone(descriptor.value)]
        : [key, 'accessor', descriptor.enumerable, descriptor.configurable,
          descriptor.get, descriptor.set];
    }), before, 'Runic skill co-grant must reject before any owner mutation');
  }


  // Own data descriptors are not enough if later decisions read the original
  // Proxy through its get trap. Every shared shield preflight/grant path must
  // decide from the detached snapshot and use the original only for writes.
  {
    const protectedReads = new Set([
      'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
      'runicMomentumLayer', 'runeboundSlashLayer', 'radiantGuardShieldLayer',
      'sacredOathShieldLayer', 'radiantGuardSacredOathBundle', 'coGrantShieldBundle',
      'shield', 'maxHP', 'manaShieldTurns', 'reviveShieldAmount', 'reviveShieldTurns'
    ]);
    const wrap = target => {
      let getTrapExecutions = 0;
      const proxy = new Proxy(target, {
        get(inner, property, receiver) {
          if (protectedReads.has(property)) {
            getTrapExecutions += 1;
            throw new Error('unexpected post-snapshot shield read: ' + String(property));
          }
          return Reflect.get(inner, property, receiver);
        },
        getOwnPropertyDescriptor(inner, property) {
          return Reflect.getOwnPropertyDescriptor(inner, property);
        },
        set(inner, property, value) {
          return Reflect.set(inner, property, value);
        }
      });
      return { proxy, getTrapExecutions: () => getTrapExecutions };
    };
    const cases = [
      {
        label: 'Divine Barrier direct grant',
        className: 'Saint',
        grant(proxy, id) {
          return api.effects.applyDivineBarrierShield(proxy, 100, { applierId: id });
        },
        expectedAmount: 20,
        layerKey: 'divineBarrierLayer'
      },
      {
        label: 'Runic Momentum direct grant',
        className: 'Magic Knight',
        grant(proxy, id) {
          return api.effects.applyRunicMomentumShield(proxy, 100, {
            applierId: id, fullRunicEnergyConsumed: true, connectedHit: true
          });
        },
        expectedAmount: 30,
        layerKey: 'runicMomentumLayer'
      },
      {
        label: 'Runebound Slash direct grant',
        className: 'Magic Knight',
        grant(proxy, id) {
          return api.effects.applyRuneboundSlashShield(proxy, 100, {
            applierId: id, connectedHit: true
          });
        },
        expectedAmount: 25,
        layerKey: 'runeboundSlashLayer'
      },
      {
        label: 'Runic skill co-grant direct grant',
        className: 'Magic Knight',
        grant(proxy, id) {
          return api.effects.applyRunicSkillShieldCoGrantBundle(proxy, 100, {
            skillName: 'Eclipse Sever', applierId: id,
            fullRunicEnergyConsumed: true, connectedHit: true
          });
        },
        expectedAmount: 60,
        layerKey: 'coGrantShieldBundle'
      }
    ];
    for (const row of cases) {
      const owner = makeCombatant('proxy-snapshot-' + row.label, {
        className: row.className, hp: 100, maxHP: 100, shield: 0
      });
      const ownerId = owner.id;
      const wrapped = wrap(owner);
      const result = row.grant(wrapped.proxy, ownerId);
      assert.equal(wrapped.getTrapExecutions(), 0,
        row.label + ' must not re-read source ledgers/aggregate through the original Proxy after descriptor capture');
      assert.equal(owner.shield, row.expectedAmount,
        row.label + ' must commit only the expected aggregate shield amount');
      assert.ok(owner[row.layerKey], row.label + ' must commit its own source layer');
      assert.equal(result.shieldAdded, row.expectedAmount);
    }
  }

  // Divine Barrier readiness is also a read-only snapshot consumer.
  {
    const owner = makeCombatant('proxy-divine-readiness', {
      className: 'Saint', hp: 100, maxHP: 100, shield: 0
    });
    const protectedReads = new Set([
      'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
      'runicMomentumLayer', 'runeboundSlashLayer', 'radiantGuardShieldLayer',
      'sacredOathShieldLayer', 'radiantGuardSacredOathBundle', 'coGrantShieldBundle',
      'shield', 'maxHP', 'manaShieldTurns', 'reviveShieldAmount', 'reviveShieldTurns'
    ]);
    let getTrapExecutions = 0;
    const proxy = new Proxy(owner, {
      get(target, property, receiver) {
        if (protectedReads.has(property)) {
          getTrapExecutions += 1;
          throw new Error('unexpected readiness get trap: ' + String(property));
        }
        return Reflect.get(target, property, receiver);
      },
      getOwnPropertyDescriptor(target, property) {
        return Reflect.getOwnPropertyDescriptor(target, property);
      }
    });
    assert.equal(api.effects.assertDivineBarrierGrantReady(proxy), true);
    assert.equal(getTrapExecutions, 0,
      'Divine Barrier direct readiness must use its descriptor snapshot without Proxy get reads');
    assert.equal(owner.shield, 0);
  }

  // The team batch API preflights a Proxy recipient and commits only after every
  // recipient has been validated against its own detached source snapshot.
  {
    const owner = makeCombatant('proxy-batch-actor', {
      className: 'Saint', side: 'ally', hp: 100, maxHP: 100, shield: 0
    });
    const recipients = [owner];
    for (let index = 1; index < 5; index += 1) {
      recipients.push(makeCombatant('proxy-batch-ally-' + index, {
        className: 'Paladin', side: 'ally', hp: 100, maxHP: 100, shield: 0
      }));
    }
    const target = recipients[1];
    let getTrapExecutions = 0;
    const protectedReads = new Set([
      'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
      'runicMomentumLayer', 'runeboundSlashLayer', 'radiantGuardShieldLayer',
      'sacredOathShieldLayer', 'radiantGuardSacredOathBundle', 'coGrantShieldBundle',
      'shield', 'maxHP', 'manaShieldTurns', 'reviveShieldAmount', 'reviveShieldTurns'
    ]);
    const proxy = new Proxy(target, {
      get(inner, property, receiver) {
        if (protectedReads.has(property)) {
          getTrapExecutions += 1;
          throw new Error('unexpected batch preflight get trap: ' + String(property));
        }
        return Reflect.get(inner, property, receiver);
      },
      getOwnPropertyDescriptor(inner, property) {
        return Reflect.getOwnPropertyDescriptor(inner, property);
      },
      set(inner, property, value) {
        return Reflect.set(inner, property, value);
      }
    });
    recipients[1] = proxy;
    const result = api.effects.applyDivineBarrierShieldToRecipients(recipients, 100, {
      applier: owner, minimumOne: false, zeroDamageBlocked: false
    });
    assert.equal(getTrapExecutions, 0,
      'batch readiness must not read the Proxy recipient after its descriptor snapshot');
    assert.equal(owner.shield, 20);
    assert.equal(target.shield, 20);
    assert.equal(target.divineBarrierLayer.remaining, 20);
    assert.equal(result.recipients[1].recipientId, 'proxy-batch-ally-1');
  }


  // Direct Runic Momentum, Runebound Slash and the Eclipse Sever co-grant
  // must consume only the descriptor snapshot after capture. A Proxy whose
  // descriptor trap returns normal data descriptors must not reach its [[Get]]
  // trap for combat identity, aggregate shield or any typed source ledger.
  {
    const protectedReads = new Set([
      'id', 'side', 'alive', 'hp', 'maxHP', 'class', 'advancedClassName',
      'advanced_class_name', 'role', 'shield', 'manaShieldTurns',
      'reviveShieldAmount', 'reviveShieldTurns',
      'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
      'runicMomentumLayer', 'runeboundSlashLayer', 'radiantGuardShieldLayer',
      'sacredOathShieldLayer', 'radiantGuardSacredOathBundle', 'coGrantShieldBundle'
    ]);
    const cases = [
      {
        label: 'Runic Momentum',
        run(proxy, id) {
          return api.effects.applyRunicMomentumShield(proxy, 100, {
            applierId: id, fullRunicEnergyConsumed: true, connectedHit: true
          });
        },
        expected: 30,
        check(owner) {
          assert.equal(owner.runicMomentumLayer.remaining, 30);
        }
      },
      {
        label: 'Runebound Slash',
        run(proxy, id) {
          return api.effects.applyRuneboundSlashShield(proxy, 100, {
            applierId: id, connectedHit: true
          });
        },
        expected: 25,
        check(owner) {
          assert.equal(owner.runeboundSlashLayer.remaining, 25);
        }
      },
      {
        label: 'Eclipse Sever co-grant',
        run(proxy, id) {
          return api.effects.applyRunicSkillShieldCoGrantBundle(proxy, 100, {
            skillName: 'Eclipse Sever',
            applierId: id,
            fullRunicEnergyConsumed: true,
            connectedHit: true
          });
        },
        expected: 60,
        check(owner) {
          assert.equal(owner.coGrantShieldBundle.remaining, 60);
          assert.equal(owner.coGrantShieldBundle.componentAllocation, 'unresolved');
        }
      }
    ];
    for (const row of cases) {
      const owner = makeCombatant('shield-proxy-' + row.label, {
        className: 'Magic Knight', hp: 100, maxHP: 100, shield: 0
      });
      let getTrapExecutions = 0;
      const proxy = new Proxy(owner, {
        get(target, property, receiver) {
          if (protectedReads.has(property)) {
            getTrapExecutions += 1;
            throw new Error('unexpected direct shield grant Proxy get trap: ' + String(property));
          }
          return Reflect.get(target, property, receiver);
        },
        getOwnPropertyDescriptor(target, property) {
          return Reflect.getOwnPropertyDescriptor(target, property);
        },
        set(target, property, value) {
          return Reflect.set(target, property, value);
        }
      });
      const result = row.run(proxy, owner.id);
      assert.equal(result.shieldAdded, row.expected, row.label + ' must retain its positive shield formula');
      assert.equal(owner.shield, row.expected, row.label + ' must write only after the descriptor snapshot passes');
      row.check(owner);
      assert.equal(getTrapExecutions, 0,
        row.label + ' must not execute an ordinary Proxy [[Get]] for snapshot-backed fields');
    }
  }

  // Direct grant helpers must preflight both own writable destinations.
  // A read-only second destination cannot be discovered after the aggregate
  // shield has already been committed.
  for (const row of [
    {
      label: 'Divine Barrier',
      className: 'Saint',
      layerField: 'divineBarrierLayer',
      grant(owner) {
        return api.effects.applyDivineBarrierShield(owner, 100, { applierId: owner.id });
      }
    },
    {
      label: 'Runic Momentum',
      className: 'Magic Knight',
      layerField: 'runicMomentumLayer',
      grant(owner) {
        return api.effects.applyRunicMomentumShield(owner, 100, {
          applierId: owner.id, fullRunicEnergyConsumed: true, connectedHit: true
        });
      }
    },
    {
      label: 'Runebound Slash',
      className: 'Magic Knight',
      layerField: 'runeboundSlashLayer',
      grant(owner) {
        return api.effects.applyRuneboundSlashShield(owner, 100, {
          applierId: owner.id, connectedHit: true
        });
      }
    }
    ,
    {
      label: 'Runic skill co-grant',
      className: 'Magic Knight',
      layerField: 'coGrantShieldBundle',
      grant(owner) {
        return api.effects.applyRunicSkillShieldCoGrantBundle(owner, 100, {
          skillName: 'Eclipse Sever',
          applierId: owner.id,
          fullRunicEnergyConsumed: true,
          connectedHit: true
        });
      }
    }
  ]) {
    for (const blockedField of ['shield', row.layerField]) {
      const owner = makeCombatant('read-only-grant-' + row.label + '-' + blockedField, {
        className: row.className, hp: 100, maxHP: 100, shield: 0
      });
      const descriptor = Object.getOwnPropertyDescriptor(owner, blockedField);
      assert.ok(descriptor, row.label + ' fixture must own ' + blockedField);
      Object.defineProperty(owner, blockedField, {
        value: descriptor.value,
        enumerable: descriptor.enumerable,
        configurable: true,
        writable: false
      });
      const before = Reflect.ownKeys(owner).map(key => {
        const current = Object.getOwnPropertyDescriptor(owner, key);
        return Object.prototype.hasOwnProperty.call(current, 'value')
          ? [key, 'data', current.enumerable, current.writable,
            current.configurable, structuredClone(current.value)]
          : [key, 'accessor', current.enumerable, current.configurable,
            current.get, current.set];
      });
      assert.throws(() => row.grant(owner), error =>
        error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
          && error.unitId === owner.id
          && error.field === blockedField
          && error.reason === 'write_target_not_writable',
        row.label + ' must reject read-only ' + blockedField + ' before any grant write');
      assert.deepEqual(Reflect.ownKeys(owner).map(key => {
        const current = Object.getOwnPropertyDescriptor(owner, key);
        return Object.prototype.hasOwnProperty.call(current, 'value')
          ? [key, 'data', current.enumerable, current.writable,
            current.configurable, structuredClone(current.value)]
          : [key, 'accessor', current.enumerable, current.configurable,
            current.get, current.set];
      }), before, row.label + ' must leave all owner descriptors and values unchanged');
    }
  }

  // Direct Engine attacks used to spread/read the defender before the later
  // applyDamage shield resolver ran. Reject caller-owned shield accessors at
  // the first event-time projection, before either combatant is mutated.
  function makeEngineAttackCombatant(id, side, { shield = 0, oathShieldLayer = null } = {}) {
    return api.effects.makeCombatant({
      id, side, class: 'Warrior',
      hp: 100, maxHP: 100, shield, oathShieldLayer,
      tokens: 40, tokensMax: 40,
      resource: 0, resourceMax: 100, advancedResourceName: 'Rage',
      attackCore: 1000, attackEquipment: 200, petAttackContribution: 0,
      defenseCore: 500, defenseEquipment: 100, petDefenseContribution: 0,
      petDefenseRaw: 0,
      critChance: 0, critMultiplier: 1,
      retaliationCritChance: 0, retaliationCritMultiplier: 1,
      evadeChance: 0, stunTurns: 0, chaosMarks: 0
    });
  }
  function resolveEngineShieldAccessorProbe(attacker, defender) {
    return api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      rng: new api.triggers.RandomStream(140901),
      eventKey: 'shield-ledger-own-data-engine-consumer',
      combatants: [attacker, defender]
    });
  }

  // Exercise the same deterministic arithmetic guard through the maintained
  // Engine consumer. A malformed actor damage channel must be rejected before
  // either combatant is changed, not merely when the helper is called directly.
  {
    const attacker = makeEngineAttackCombatant(
      'engine-non-finite-damage-attacker', 'ally'
    );
    const defender = makeEngineAttackCombatant(
      'engine-non-finite-damage-defender', 'enemy'
    );
    // Both source channels are finite, but clash/exchange addition overflows
    // before deterministicDamage receives targetBase.
    attacker.attackCore = Number.MAX_VALUE;
    attacker.attackEquipment = Number.MAX_VALUE;
    const before = structuredClone([attacker, defender]);
    assert.throws(
      () => resolveEngineShieldAccessorProbe(attacker, defender),
      error => error instanceof TypeError
        && error.message === 'targetBase must be a finite number',
      'resolveAttack must reject finite raw stats whose derived damage base overflows before participant mutation'
    );
    assert.deepEqual(
      [attacker, defender],
      before,
      'the Engine arithmetic rejection must precede every participant mutation'
    );
  }

  // Validate raw Engine stat channels before clash scoring and multiplier
  // derivation. A downstream finite-damage guard is too late for strings or
  // objects that JavaScript could coerce during the earlier formulas.
  for (const scenario of [
    {
      role: 'attacker',
      field: 'attackCore',
      value: '100',
      reason: 'invalid_type'
    },
    {
      role: 'defender',
      field: 'defenseCore',
      value: null,
      reason: null,
      makeValue() {
        return {
          valueOf() {
            this.calls = (this.calls || 0) + 1;
            return 500;
          }
        };
      }
    },
    {
      role: 'defender',
      field: 'petDefenseRaw',
      value: Number.POSITIVE_INFINITY,
      reason: 'non_finite'
    }
  ]) {
    const attacker = makeEngineAttackCombatant(
      'engine-raw-stat-attacker-' + scenario.field, 'ally'
    );
    const defender = makeEngineAttackCombatant(
      'engine-raw-stat-defender-' + scenario.field, 'enemy'
    );
    const malformed = scenario.makeValue ? scenario.makeValue() : scenario.value;
    if (scenario.role === 'attacker') attacker[scenario.field] = malformed;
    else defender[scenario.field] = malformed;
    const beforeAttacker = Object.getOwnPropertyDescriptors(attacker);
    const beforeDefender = Object.getOwnPropertyDescriptors(defender);
    assert.throws(
      () => resolveEngineShieldAccessorProbe(attacker, defender),
      error => error.code === 'STRATEGY_COMBAT_STAT_INPUT_INVALID'
        && error.unitRole === scenario.role
        && error.field === scenario.field
        && error.reason === (scenario.reason || 'invalid_type'),
      scenario.role + '.' + scenario.field + ' must reject malformed raw stats before formula arithmetic'
    );
    assert.deepEqual(Object.getOwnPropertyDescriptors(attacker), beforeAttacker,
      'raw attacker stat rejection must not mutate the attacker');
    assert.deepEqual(Object.getOwnPropertyDescriptors(defender), beforeDefender,
      'raw defender stat rejection must not mutate the defender');
    if (malformed && typeof malformed === 'object' && typeof malformed.valueOf === 'function') {
      assert.equal(malformed.calls || 0, 0,
        'object stat rejection must not invoke valueOf coercion');
    }
  }

  // Missing and null legacy stat channels keep their existing zero-default
  // behavior; this guard is about malformed present values, not new required
  // stat coverage for direct offline Engine callers.
  {
    const attacker = makeEngineAttackCombatant('engine-raw-stat-default-attacker', 'ally');
    const defender = makeEngineAttackCombatant('engine-raw-stat-default-defender', 'enemy');
    delete attacker.attackCore;
    defender.defenseCore = null;
    assert.doesNotThrow(
      () => resolveEngineShieldAccessorProbe(attacker, defender),
      'absent/null legacy channels must retain their existing zero-default formula behavior'
    );
  }

  for (const scenario of [
    {
      field: 'shield',
      nested: false,
      makeDefender() {
        const target = makeEngineAttackCombatant('engine-shield-root-accessor-target', 'enemy', { shield: 20 });
        let getterCalls = 0;
        Object.defineProperty(target, 'shield', {
          configurable: true, enumerable: true,
          get() { getterCalls += 1; throw new Error('aggregate shield getter must not run'); }
        });
        return { target, getterCalls: () => getterCalls, expectedField: 'shield' };
      }
    },
    {
      field: 'oathShieldLayer.remaining',
      nested: true,
      makeDefender() {
        const target = makeEngineAttackCombatant('engine-shield-nested-accessor-target', 'enemy', {
          shield: 20,
          oathShieldLayer: { remaining: 20, capacity: 20, turnsRemaining: 1 }
        });
        const layer = target.oathShieldLayer;
        let getterCalls = 0;
        Object.defineProperty(layer, 'remaining', {
          configurable: true, enumerable: true,
          get() { getterCalls += 1; throw new Error('nested shield getter must not run'); }
        });
        return {
          target, layer, getterCalls: () => getterCalls,
          expectedField: 'oathShieldLayer.remaining'
        };
      }
    }
  ]) {
    const attacker = makeEngineAttackCombatant('engine-shield-accessor-attacker', 'ally');
    const { target, layer, getterCalls, expectedField } = scenario.makeDefender();
    const attackerHpBefore = attacker.hp;
    const targetHpBefore = target.hp;
    const shieldDescriptor = Object.getOwnPropertyDescriptor(target, 'shield');
    const nestedDescriptor = layer
      ? Object.getOwnPropertyDescriptor(layer, 'remaining') : null;
    assert.throws(() => resolveEngineShieldAccessorProbe(attacker, target), error =>
      error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
        && error.field === expectedField
        && error.reason === 'own_accessor',
      'direct Engine attack must reject ' + scenario.field + ' before projection'
    );
    assert.equal(getterCalls(), 0, scenario.field + ' getter must not execute');
    assert.equal(attacker.hp, attackerHpBefore, 'attacker must remain unchanged on shield preflight failure');
    assert.equal(target.hp, targetHpBefore, 'target must remain unchanged on shield preflight failure');
    assert.deepEqual(Object.getOwnPropertyDescriptor(target, 'shield'), shieldDescriptor,
      'aggregate accessor descriptor remains unchanged');
    if (layer) {
      assert.deepEqual(Object.getOwnPropertyDescriptor(layer, 'remaining'), nestedDescriptor,
        'nested accessor descriptor remains unchanged');
    }
  }

  // The acting combatant uses the same descriptor-only boundary as the
  // defender before the exchange's first shield-sensitive projection.
  for (const scenario of [
    {
      field: 'shield',
      makeAttacker() {
        const actor = makeEngineAttackCombatant('engine-shield-root-accessor-attacker', 'ally', { shield: 20 });
        let getterCalls = 0;
        Object.defineProperty(actor, 'shield', {
          configurable: true, enumerable: true,
          get() { getterCalls += 1; throw new Error('attacker aggregate shield getter must not run'); }
        });
        return { actor, getterCalls: () => getterCalls, expectedField: 'shield' };
      }
    },
    {
      field: 'oathShieldLayer.remaining',
      makeAttacker() {
        const actor = makeEngineAttackCombatant('engine-shield-nested-accessor-attacker', 'ally', {
          shield: 20,
          oathShieldLayer: { remaining: 20, capacity: 20, turnsRemaining: 1 }
        });
        const layer = actor.oathShieldLayer;
        let getterCalls = 0;
        Object.defineProperty(layer, 'remaining', {
          configurable: true, enumerable: true,
          get() { getterCalls += 1; throw new Error('attacker nested shield getter must not run'); }
        });
        return {
          actor, layer, getterCalls: () => getterCalls,
          expectedField: 'oathShieldLayer.remaining'
        };
      }
    }
  ]) {
    const { actor, layer, getterCalls, expectedField } = scenario.makeAttacker();
    const defender = makeEngineAttackCombatant('engine-shield-accessor-attacker-target', 'enemy');
    const actorHpBefore = actor.hp;
    const defenderHpBefore = defender.hp;
    const shieldDescriptor = Object.getOwnPropertyDescriptor(actor, 'shield');
    const nestedDescriptor = layer
      ? Object.getOwnPropertyDescriptor(layer, 'remaining') : null;
    assert.throws(() => resolveEngineShieldAccessorProbe(actor, defender), error =>
      error.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
        && error.field === expectedField
        && error.reason === 'own_accessor',
      'direct Engine attack must reject acting-combatant ' + scenario.field + ' before projection'
    );
    assert.equal(getterCalls(), 0, scenario.field + ' attacker getter must not execute');
    assert.equal(actor.hp, actorHpBefore, 'acting combatant must remain unchanged on shield preflight failure');
    assert.equal(defender.hp, defenderHpBefore, 'defender must remain unchanged on attacker shield preflight failure');
    assert.deepEqual(Object.getOwnPropertyDescriptor(actor, 'shield'), shieldDescriptor,
      'attacker aggregate accessor descriptor remains unchanged');
    if (layer) {
      assert.deepEqual(Object.getOwnPropertyDescriptor(layer, 'remaining'), nestedDescriptor,
        'attacker nested accessor descriptor remains unchanged');
    }
  }

  console.log('Shield and damage formula support contract passed: 11 raw-only paths, generic/source-owned ledger, deterministic absorption, overlap fail-closed, and strict damage/Aegis shield-bypass flags verified');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
