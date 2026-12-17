
'use strict';

// Canonical projection over the engine's source-specific shield ledgers.
// This module deliberately does not choose an absorption order. A damage or
// strip transaction may proceed only when exactly one positive source can be
// identified (including the unclassified aggregate remainder).
const SHIELD_EPSILON = 1e-9;
// Shield inspection can run after caller-owned Proxy descriptor traps. Capture
// the intrinsic reducer before those traps so generic remainder projection
// does not resolve a replaced Math.max dynamically.
const SHIELD_MATH_MAX = Math.max;
const SHIELD_STRING = String;

function numericAmount(value, field, unitId) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    const error = new Error(`${unitId || 'unit'} shield field ${field} must be finite and nonnegative`);
    error.code = 'STRATEGY_SHIELD_LEDGER_STATE_INVALID';
    error.unitId = unitId == null ? null : SHIELD_STRING(unitId);
    error.field = field;
    error.value = value;
    throw error;
  }
  return value;
}

function inspectShieldLedger(unit) {
  if (!unit || typeof unit !== 'object') throw new TypeError('Shield ledger inspection requires a combatant');
  const aggregate = numericAmount(unit.shield == null ? 0 : unit.shield, 'shield', unit.id);
  const layers = [];
  const add = (key, remaining, metadata = {}) => {
    remaining = numericAmount(remaining, `${key}.remaining`, unit.id);
    layers.push({ key, remaining, active: remaining > SHIELD_EPSILON, ...metadata });
  };

  if (unit.oathShieldLayer != null) add('oathshield', unit.oathShieldLayer.remaining, {
    turnsRemaining: unit.oathShieldLayer.turnsRemaining,
    capacity: unit.oathShieldLayer.capacity
  });
  if (unit.manaShieldLayer != null) add('mana_shield', unit.manaShieldLayer.remaining, {
    turnsRemaining: unit.manaShieldLayer.turnsRemaining,
    grantedTotal: unit.manaShieldLayer.grantedTotal
  });
  if (unit.divineBarrierLayer != null) add('divine_barrier', unit.divineBarrierLayer.remaining, {
    recipientOwnerTurnsRemaining: unit.divineBarrierLayer.recipientOwnerTurnsRemaining,
    applierId: unit.divineBarrierLayer.applierId,
    expiryClock: unit.divineBarrierLayer.expiryClock
  });
  if (unit.runicMomentumLayer != null) add('runic_momentum', unit.runicMomentumLayer.remaining, {
    grantedTotal: unit.runicMomentumLayer.grantedTotal,
    applierId: unit.runicMomentumLayer.applierId,
    expiryClock: unit.runicMomentumLayer.expiryClock
  });
  if (unit.runeboundSlashLayer != null) add('runebound_slash', unit.runeboundSlashLayer.remaining, {
    grantedTotal: unit.runeboundSlashLayer.grantedTotal,
    applierId: unit.runeboundSlashLayer.applierId,
    expiryClock: unit.runeboundSlashLayer.expiryClock
  });
  if (unit.radiantGuardShieldLayer != null) add('radiant_guard', unit.radiantGuardShieldLayer.remaining, {
    grantedTotal: unit.radiantGuardShieldLayer.grantedTotal,
    rate: unit.radiantGuardShieldLayer.rate,
    applierId: unit.radiantGuardShieldLayer.applierId,
    expiryClock: unit.radiantGuardShieldLayer.expiryClock
  });
  if (unit.sacredOathShieldLayer != null) add('sacred_oath', unit.sacredOathShieldLayer.remaining, {
    grantedTotal: unit.sacredOathShieldLayer.grantedTotal,
    rate: unit.sacredOathShieldLayer.rate,
    applierId: unit.sacredOathShieldLayer.applierId,
    recipientOwnerTurnsRemaining: unit.sacredOathShieldLayer.recipientOwnerTurnsRemaining,
    expiryClock: unit.sacredOathShieldLayer.expiryClock
  });
  if (unit.radiantGuardSacredOathBundle != null) {
    const bundle = unit.radiantGuardSacredOathBundle;
    if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)
        || typeof bundle.remaining !== 'number' || !Number.isFinite(bundle.remaining) || bundle.remaining <= 0
        || typeof bundle.grantedTotal !== 'number' || !Number.isFinite(bundle.grantedTotal) || bundle.grantedTotal <= 0
        || bundle.remaining - bundle.grantedTotal > SHIELD_EPSILON
        || typeof bundle.applierId !== 'string' || SHIELD_STRING(bundle.applierId) !== SHIELD_STRING(unit.id)
        || !['unresolved_at_recipient_owner_turn_start', 'recipient_owner_turn_start'].includes(bundle.expiryClock)
        || bundle.componentAllocation !== 'unresolved'
        || !Array.isArray(bundle.components) || bundle.components.length !== 2) {
      const error = new Error(`${unit.id || 'unit'} radiantGuardSacredOathBundle is malformed`);
      error.code = 'STRATEGY_SUPPORT_SHIELD_COGRANT_BUNDLE_INVALID'; error.unitId = unit.id; error.field = 'radiantGuardSacredOathBundle';
      throw error;
    }
    const expected = [['radiant_guard', 0.12], ['sacred_oath', 0.18]];
    let componentTotal = 0;
    for (let index = 0; index < 2; index++) {
      const component = bundle.components[index];
      const [source, rate] = expected[index];
      if (!component || component.source !== source || component.rate !== rate
          || typeof component.granted !== 'number' || !Number.isFinite(component.granted) || component.granted <= 0) {
        const error = new Error(`${unit.id || 'unit'} radiantGuardSacredOathBundle component ${index} is invalid`);
        error.code = 'STRATEGY_SUPPORT_SHIELD_COGRANT_BUNDLE_INVALID'; error.unitId = unit.id;
        error.field = `radiantGuardSacredOathBundle.components[${index}]`; throw error;
      }
      componentTotal += component.granted;
    }
    if (Math.abs(componentTotal - bundle.grantedTotal) > SHIELD_EPSILON
        || typeof unit.shield !== 'number' || unit.shield + SHIELD_EPSILON < bundle.remaining) {
      const error = new Error(`${unit.id || 'unit'} support shield bundle does not reconcile to component grants/aggregate shield`);
      error.code = 'STRATEGY_SUPPORT_SHIELD_COGRANT_BUNDLE_INVALID'; error.unitId = unit.id; error.field = 'radiantGuardSacredOathBundle';
      error.aggregateShield = unit.shield; error.componentTotal = componentTotal; error.grantedTotal = bundle.grantedTotal;
      throw error;
    }
    add('radiant_guard_sacred_oath_bundle', bundle.remaining, {
      grantedTotal: bundle.grantedTotal, applierId: bundle.applierId,
      components: bundle.components.map(component => ({ ...component })),
      componentAllocation: bundle.componentAllocation, expiryClock: bundle.expiryClock
    });
  }

  if (unit.coGrantShieldBundle != null) {
    const bundle = unit.coGrantShieldBundle;
    if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)
        || typeof bundle.remaining !== 'number' || !Number.isFinite(bundle.remaining) || bundle.remaining <= 0
        || typeof bundle.grantedTotal !== 'number' || !Number.isFinite(bundle.grantedTotal) || bundle.grantedTotal <= 0
        || bundle.remaining - bundle.grantedTotal > SHIELD_EPSILON
        || typeof bundle.applierId !== 'string' || SHIELD_STRING(bundle.applierId) !== SHIELD_STRING(unit.id)
        || bundle.expiryClock !== 'unresolved_at_recipient_owner_turn_start'
        || bundle.componentAllocation !== 'unresolved'
        || !Array.isArray(bundle.components) || bundle.components.length !== 2) {
      const error = new Error(`${unit.id || 'unit'} coGrantShieldBundle is malformed`);
      error.code = 'STRATEGY_SHIELD_COGRANT_BUNDLE_INVALID'; error.unitId = unit.id; error.field = 'coGrantShieldBundle';
      throw error;
    }
    const allowed = {
      'runic_eclipse_sever': [['runic_momentum', 0.30], ['eclipse_sever', 0.30]],
      'runic_runebound_slash': [['runic_momentum', 0.30], ['runebound_slash', 0.25]]
    };
    const expected = allowed[bundle.kind];
    if (!expected) {
      const error = new Error(`${unit.id || 'unit'} coGrantShieldBundle has an unsupported kind`);
      error.code = 'STRATEGY_SHIELD_COGRANT_BUNDLE_INVALID'; error.unitId = unit.id; error.field = 'coGrantShieldBundle.kind';
      throw error;
    }
    let componentTotal = 0;
    for (let index = 0; index < 2; index++) {
      const component = bundle.components[index];
      const [source, rate] = expected[index];
      if (!component || component.source !== source || component.rate !== rate
          || typeof component.granted !== 'number' || !Number.isFinite(component.granted) || component.granted <= 0) {
        const error = new Error(`${unit.id || 'unit'} coGrantShieldBundle component ${index} is invalid`);
        error.code = 'STRATEGY_SHIELD_COGRANT_BUNDLE_INVALID'; error.unitId = unit.id; error.field = `coGrantShieldBundle.components[${index}]`;
        throw error;
      }
      componentTotal += component.granted;
    }
    if (Math.abs(componentTotal - bundle.grantedTotal) > SHIELD_EPSILON
        || typeof unit.shield !== 'number' || unit.shield + SHIELD_EPSILON < bundle.remaining) {
      const error = new Error(`${unit.id || 'unit'} coGrantShieldBundle does not reconcile to its component grants/aggregate shield`);
      error.code = 'STRATEGY_SHIELD_COGRANT_BUNDLE_INVALID'; error.unitId = unit.id; error.field = 'coGrantShieldBundle';
      error.aggregateShield = unit.shield; error.componentTotal = componentTotal; error.grantedTotal = bundle.grantedTotal;
      throw error;
    }
    add('runic_skill_cogrant_bundle', bundle.remaining, {
      grantedTotal: bundle.grantedTotal, applierId: bundle.applierId, kind: bundle.kind,
      components: bundle.components.map(component => ({ ...component })),
      componentAllocation: bundle.componentAllocation, expiryClock: bundle.expiryClock
    });
  }
  const reviveTurns = unit.reviveShieldTurns == null ? 0 : unit.reviveShieldTurns;
  const reviveAmount = unit.reviveShieldAmount == null ? 0 : unit.reviveShieldAmount;
  if (!Number.isInteger(reviveTurns) || reviveTurns < 0) {
    const error = new Error(`${unit.id || 'unit'} reviveShieldTurns must be a nonnegative integer`);
    error.code = 'STRATEGY_SHIELD_LEDGER_STATE_INVALID'; error.unitId = unit.id; error.field = 'reviveShieldTurns'; throw error;
  }
  numericAmount(reviveAmount, 'reviveShieldAmount', unit.id);
  if (reviveAmount > SHIELD_EPSILON && reviveTurns < 1) {
    const error = new Error(`${unit.id || 'unit'} has Revive shield remaining without an active duration clock`);
    error.code = 'STRATEGY_SHIELD_LEDGER_REVIVE_CLOCK_INVALID'; error.unitId = unit.id;
    error.reviveShieldAmount = reviveAmount; error.reviveShieldTurns = reviveTurns; throw error;
  }
  if (reviveTurns > 0 || reviveAmount > 0) add('revive', reviveAmount, { turnsRemaining: reviveTurns });

  const trackedTotal = layers.reduce((sum, layer) => sum + layer.remaining, 0);
  if (trackedTotal - aggregate > SHIELD_EPSILON) {
    const error = new Error(`${unit.id || 'unit'} tracked shield layers exceed the aggregate shield`);
    error.code = 'STRATEGY_SHIELD_LEDGER_AGGREGATE_MISMATCH';
    error.unitId = unit.id == null ? null : SHIELD_STRING(unit.id);
    error.aggregateShield = aggregate;
    error.trackedTotal = trackedTotal;
    error.layers = layers.map(({ key, remaining }) => ({ key, remaining }));
    throw error;
  }
  const genericRemaining = SHIELD_MATH_MAX(0, aggregate - trackedTotal);
  return {
    unitId: unit.id == null ? null : SHIELD_STRING(unit.id),
    aggregate,
    trackedTotal,
    genericRemaining,
    layers,
    activeLayers: layers.filter(layer => layer.active),
    reconciled: Math.abs(aggregate - trackedTotal - genericRemaining) <= SHIELD_EPSILON
  };
}

module.exports = { SHIELD_EPSILON, inspectShieldLedger };

