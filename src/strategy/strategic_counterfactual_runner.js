
'use strict';

/**
 * Paired, complete-branch runner for a deliberately narrow deterministic scope.
 *
 * Scope: caller-certified catalog attack action sets including seven explicitly
 * bounded full-meter ultimates, plus native Revive and Sanctified Breach actions;
 * explicit initiative order, the validated native owner-turn status lifecycle,
 * source-owned marks, supported timed modifiers, canonical shield-ledger sources,
 * existing Aegis transactions, and R160 Meteor/Black Sky queues, plus attack-driven Chaos mark advancement and explicit-input Chaos Eruption/Recovery owner-start resolution. Native action
 * resolvers remain authoritative for support state transitions. Overlapping shield
 * sources, unresolved layer clocks, partial resource states and unsupported actions
 * remain fail-closed. Positive skill costs use explicit caller-supplied token ledgers
 * cross-checked against the captured cost reference; token gains are never inferred.
 * This is not a universal scheduler, resource simulator, or authoritative legality
 * provider.
 */
const crypto = __nativeRequire("crypto");
const R824_GLOBAL_THIS = globalThis;
const R824_OBJECT_CONSTRUCTOR = Object;
const R824_ARRAY_CONSTRUCTOR = Array;
const R824_NUMBER_CONSTRUCTOR = Number;
const R824_REFLECT_CONSTRUCTOR = Reflect;
const R824_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const R824_OBJECT_PROTOTYPE = Object.prototype;
const R824_OBJECT_PROTOTYPE_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const R824_OBJECT_KEYS = Object.keys;
const R824_OBJECT_ENTRIES = Object.entries;
const R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const R824_OBJECT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const R824_OBJECT_HAS_OWN = Object.hasOwn;
const R824_ARRAY_IS_ARRAY = Array.isArray;
const R824_ARRAY_SORT = Array.prototype.sort;
const R824_SET_CONSTRUCTOR = Set;
const R824_SET_HAS = Set.prototype.has;
const R824_SET_ADD = Set.prototype.add;
const R824_REFLECT_APPLY = Reflect.apply;
const R824_REFLECT_OWN_KEYS = Reflect.ownKeys;
const R824_ARRAY_PROTOTYPE = Array.prototype;
const R824_TYPE_ERROR = TypeError;
const R824_NUMBER_IS_FINITE = Number.isFinite;
const R824_NUMBER_IS_INTEGER = Number.isInteger;
const R824_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const R824_MAP_CONSTRUCTOR = Map;
const R824_MAP_PROTOTYPE = Map.prototype;

function r824IsCanonicalArrayIndexKey(key) {
  if (typeof key !== 'string' || key.length === 0) return false;
  if (key === '0') return true;
  if (key.length > 10 || key[0] < '1' || key[0] > '9') return false;
  for (let index = 1; index < key.length; index += 1) {
    if (key[index] < '0' || key[index] > '9') return false;
  }
  // Array index properties end at 2^32 - 2; 2^32 - 1 is not an array index.
  return key.length < 10 || key <= '4294967294';
}

function r824IsSafeArrayIndexSetter(target, key) {
  const descriptor = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, key);
  // A setter-only inherited numeric slot cannot forge a read value. The
  // publication path uses captured defineProperty, so this setter cannot
  // intercept the validated array writes either.
  return Boolean(descriptor
    && !R824_OBJECT_HAS_OWN(descriptor, 'value')
    && descriptor.get === undefined
    && typeof descriptor.set === 'function');
}

function captureR824IntrinsicSurface(target, ignoreArrayIndexProperties = false) {
  const observedKeys = R824_REFLECT_OWN_KEYS(target);
  let keyCount = 0;
  let ignoredIndexCount = 0;
  for (let index = 0; index < observedKeys.length; index += 1) {
    const key = observedKeys[index];
    if (ignoreArrayIndexProperties && r824IsCanonicalArrayIndexKey(key)
        && r824IsSafeArrayIndexSetter(target, key)) {
      ignoredIndexCount += 1;
    } else {
      keyCount += 1;
    }
  }
  const keys = new R824_ARRAY_CONSTRUCTOR(keyCount);
  const descriptors = new R824_ARRAY_CONSTRUCTOR(keyCount);
  // Setter-only numeric properties already present at module load are safe
  // for slot publication, but they remain part of the captured baseline:
  // removing/replacing one later is still an intrinsic mutation.
  const ignoredIndexKeys = new R824_ARRAY_CONSTRUCTOR(ignoredIndexCount);
  const ignoredIndexDescriptors = new R824_ARRAY_CONSTRUCTOR(ignoredIndexCount);
  let snapshotIndex = 0;
  let ignoredIndexSnapshotIndex = 0;
  for (let index = 0; index < observedKeys.length; index += 1) {
    const key = observedKeys[index];
    if (ignoreArrayIndexProperties && r824IsCanonicalArrayIndexKey(key)
        && r824IsSafeArrayIndexSetter(target, key)) {
      R824_OBJECT_DEFINE_PROPERTY(ignoredIndexKeys, ignoredIndexSnapshotIndex, {
        value: key, enumerable: true, configurable: true, writable: true
      });
      R824_OBJECT_DEFINE_PROPERTY(ignoredIndexDescriptors, ignoredIndexSnapshotIndex, {
        value: R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, key),
        enumerable: true, configurable: true, writable: true
      });
      ignoredIndexSnapshotIndex += 1;
      continue;
    }
    R824_OBJECT_DEFINE_PROPERTY(keys, snapshotIndex, {
      value: key, enumerable: true, configurable: true, writable: true
    });
    R824_OBJECT_DEFINE_PROPERTY(descriptors, snapshotIndex, {
      value: R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, key),
      enumerable: true, configurable: true, writable: true
    });
    snapshotIndex += 1;
  }
  return {
    target, keys, descriptors, ignoreArrayIndexProperties,
    ignoredIndexKeys, ignoredIndexDescriptors
  };
}

// Array/Map prototype methods are used after caller-owned target-mark Proxy
// callbacks during roster ownership validation. Snapshot their callable and
// iterator descriptor surfaces before input is inspected. The only permitted
// Array.prototype numeric exception is a setter-only accessor: it cannot forge
// a read value, and captured defineProperty prevents it intercepting writes.
const R824_ARRAY_PROTOTYPE_SURFACE = captureR824IntrinsicSurface(R824_ARRAY_PROTOTYPE, true);
const R824_MAP_PROTOTYPE_SURFACE = captureR824IntrinsicSurface(R824_MAP_PROTOTYPE);
const R824_MAP_GLOBAL_DESCRIPTOR =
  R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(R824_GLOBAL_THIS, 'Map');
const { chooseStrategicMove } = __require("src/strategy/strategic_policy.js");
const { projectVeyraDecisionObservation, buildActorObservableSelectorInput: buildSafeActorObservableSelectorInput } = __require("src/strategy/strategic_observation.js");
const { buildPublicStateValueObservation } = __require("src/strategy/strategic_value_observation.js");
const { resolveDeterministicAttackPreview, REQUIRED_UNIT_FIELDS } = __require("src/strategy/deterministic_forecast.js");
const TerminalState = __require("src/core/terminal_state.js");
const { evaluateTerminalState } = TerminalState;
const { getSkill, classesForSkill, skillBook, skillCostEvidence } = __require("src/core/skill_rules.js");
const { createNativeTurnLifecycle } = __require("src/core/native_turn_preparation.js");
const { inspectShieldLedger, assertShieldDamageResolvable, validateAegisProtectionState,
  validateTauntState, cloneCombatantsPreservingExistingOwnership } = __require("src/core/effects.js");
const { readAdvancedResource, applyResourceTransition } = __require("src/core/advanced_resource.js");
const { createNativeActionTransition, createCaptureBackedActionResolvers,
  projectNativeTokenSettlementDecisionSourceBinding } = __require("src/core/native_transition.js");
const NATIVE_TOKEN_SETTLEMENT_EVENT_SCHEMA = 'veyra.native_token_settlement.v2';
const { RandomStream } = __require("src/core/random_triggers.js");
const { vacantSlotId } = __require("src/core/roster_slots.js");

const SIMULATION_VERSION = 'r421_rampage_howl_captured_modifier_variants_v1';
const R267_SCENARIO_ENGINE_TRANSITION_SCHEMA = 'veyra.r267.scenario_engine_transition.v1';
const R267_PRESERVED_JUDGMENT_SEAL_OWNERS_BY_ROSTER = new WeakMap();
const ACTION_COMPARISON_TERMINAL_RECEIPT_VERSION = 'r273_action_terminal_receipt_v2';
const SIDES = new Set(['ally', 'enemy']);
const STATUS_COUNTER_FIELDS = ['poisonTurns', 'bleedStacks', 'bleedTurns', 'burnTurns', 'stunTurns'];
const SHIELD_LAYER_FIELDS = ['oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer', 'runicMomentumLayer',
  'runeboundSlashLayer', 'coGrantShieldBundle', 'radiantGuardShieldLayer', 'sacredOathShieldLayer',
  'radiantGuardSacredOathBundle'];
const EMPTY_OWNER_QUEUES = [];
const EMPTY_COLLECTION_FIELDS = [];
const NON_KERNEL_ACTION_SKILLS = new Set([]);
const TIMED_EFFECT_SPECS_BY_SOURCE = Object.freeze({
  'Arcane Sacrifice': Object.freeze({
    outgoing_damage: Object.freeze({ multiplier: 1.16, turns: 1, recipient: 'self' }),
    defense_core: Object.freeze({ multiplier: 0.5, turns: 1, recipient: 'self' })
  }),
  'Blood Pact': Object.freeze({
    exchange_damage: Object.freeze({ multiplier: 1.10, turns: 2, recipient: 'self' })
  }),
  'Elemental Dominion': Object.freeze({
    outgoing_damage: Object.freeze({ multiplier: 0.85, turns: 2, recipient: 'target' }),
    source_damage_taken: Object.freeze({ multiplier: 1.20, turns: 2, recipient: 'target' })
  }),
  'Ironclad Strike': Object.freeze({
    defense_core: Object.freeze({ multiplier: 1.41, turns: 2, recipient: 'self' })
  }),
  'Judgment Seal': Object.freeze({
    damage_taken: Object.freeze({ multiplier: 1.32, turns: 1, recipient: 'target' })
  }),
  'Rampage Howl': Object.freeze({
    damage_taken: Object.freeze({ variants: Object.freeze([
      Object.freeze({ multiplier: 0.8, turns: 1 }),
      Object.freeze({ multiplier: 0.6, turns: 2 })
    ]), recipient: 'self' })
  }),
  'Radiant Guard': Object.freeze({
    damage_taken: Object.freeze({ multiplier: 0.70, turns: 1, recipient: 'self' })
  }),
  'Warrior Aura': Object.freeze({
    armor_penetration: Object.freeze({ multiplier: null, turns: 2, recipient: 'self' })
  })
});
const SUPPORTED_NATIVE_SUPPORT_ACTIONS = new Set(['Heal', 'Revive', 'Sanctified Breach']);
const SUPPORTED_RESOURCE_ULTIMATES = new Set([
  'Astral Cataclysm', 'Eclipse Sever', 'Final Sentence', 'Final Wish',
  'Piercing Starshot', 'Ragnarok Cleave', 'Sanctified Verdict', 'Heaven Mercy'
]);
const RESOURCE_ACTION_GAIN = Object.freeze({ gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true });
const ALLOWED_UNIT_FIELDS = new Set([
  ...REQUIRED_UNIT_FIELDS, 'alive', 'position', 'slotVacant',
  'critChance', 'critMultiplier', 'retaliationCritChance', 'retaliationCritMultiplier', 'evadeChance',
  'damageTakenMultiplier',
  'poisonTurns', 'poisoned', 'bleedStacks', 'bleedTurns', 'burnTurns', 'stunTurns',
  'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource',
  'dotOwnerStartTicksApplied', 'burnDamagePenaltyActive', 'burnActionPending', 'effects', 'frostfireEffects', 'targetMarks', 'tokens', 'tokensMax',
  'meteorQueue', 'chaosMarks', 'chaosRecoveryTurns', 'chaosRecoveryChains', 'chaosRecoveryRate', 'witchHuntEnabled', 'witchMarks',
  'blackSkyRainQueue', 'miracleThreadHealCut', 'oathShieldCooldown', 'manaShieldTurns', 'reviveShieldAmount',
  'reviveShieldTurns', ...SHIELD_LAYER_FIELDS, 'partyArmorPenTurns', 'partyArmorPenBuff', 'armorPenBuff',
  'partyArmorPenSkipNextOwnerEnd', 'partyArmorPenApplierId', 'aegisProtections', 'miracleThreadUsed',
  'resourceMax', 'resource_max', 'advancedResource', 'advanced_resource', 'advancedResourceMax',
  'advanced_resource_max', 'advancedResourceName', 'advanced_resource_name',
  'exploitTrait', 'debuffCount', 'petDefenseRaw', 'frostfireEffectsFieldState'
]);

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableValue(value[key])]));
  }
  return value;
}

function stableJson(value) { return JSON.stringify(stableValue(value)); }
function hashJson(value) { return crypto.createHash('sha256').update(stableJson(value)).digest('hex'); }

// Shared terminal utility semantics for R824 policy evaluation. The source
// identity below also binds the terminal predicate and strict outcome resolver.
const TERMINAL_UTILITY_SCALE = Object.freeze({
  loss: 0,
  confirmedDraw: 0.5,
  win: 1
});
function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${label} must be a nonempty string`);
  return value.trim();
}
function requireInteger(value, label, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum) throw new TypeError(`${label} must be a safe integer >= ${minimum}`);
  return value;
}
function findUnit(roster, id) {
  const unit = roster.find(row => String(row.id) === String(id));
  if (!unit) throw new RangeError(`unknown combatant ${id}`);
  return unit;
}
function clone(value) {
  // Engine-owned combatants carry module-private identity used by status
  // transitions (including the Revive shield death preflight). Preserve that
  // identity only through the Effects module's descriptor-validated snapshot
  // routine; ordinary records, untrusted objects and all non-roster values
  // retain the existing structuredClone boundary.
  const ownedSnapshot = cloneCombatantsPreservingExistingOwnership(value);
  return ownedSnapshot === null ? structuredClone(value) : ownedSnapshot;
}

function shieldLedgerSnapshot(unit) {
  const allocation = assertShieldDamageResolvable(unit);
  const ledger = inspectShieldLedger(unit);
  return {
    unitId: String(unit.id),
    aggregate: ledger.aggregate,
    trackedTotal: ledger.trackedTotal,
    genericRemaining: ledger.genericRemaining,
    activeSource: allocation.activeSource,
    layers: ledger.layers.map(layer => ({ key: layer.key, remaining: layer.remaining, active: layer.active }))
  };
}

function shieldRosterSnapshot(roster) {
  return roster.map(shieldLedgerSnapshot);
}

function aegisRosterSnapshot(roster) {
  return roster.map(unit => ({
    unitId: String(unit.id),
    links: clone(validateAegisProtectionState(unit)).map(link => ({ ...link }))
  }));
}

function validateRosterAegisProtectionOwnership(roster) {
  const byId = new Map(roster.map(unit => [String(unit.id), unit]));
  for (const recipient of roster) {
    const links = validateAegisProtectionState(recipient);
    const active = links.filter(link => link.actionsRemaining > 0);
    if (active.length > 1) {
      const error = new Error(`recipient ${recipient.id} has multiple active Aegis protectors`);
      error.code = 'STRATEGY_AEGIS_MULTIPLE_PROTECTORS_UNRESOLVED';
      error.recipientId = String(recipient.id);
      error.protectorIds = active.map(link => String(link.protectorId));
      throw error;
    }
    for (const [index, link] of links.entries()) {
      const label = `${recipient.id}.aegisProtections[${index}]`;
      const keys = Object.keys(link).sort().join('|');
      if (keys !== 'actionsRemaining|protectorId|sacredOathExtended|source') {
        throw new TypeError(`${label} must contain exactly protectorId, actionsRemaining, sacredOathExtended and source`);
      }
      if (link.source !== 'Aegis Intervention') {
        throw new TypeError(`${label}.source must be Aegis Intervention`);
      }
      if (link.actionsRemaining < 1) {
        throw new TypeError(`${label} must not retain an expired protector-action link`);
      }
      const protectorId = String(link.protectorId);
      const protector = byId.get(protectorId);
      if (!protector) {
        const error = new Error(`${label} references missing protector ${protectorId}`);
        error.code = 'STRATEGY_AEGIS_PROTECTOR_MISSING';
        error.recipientId = String(recipient.id);
        error.protectorId = protectorId;
        throw error;
      }
      if (protector.id === recipient.id || String(protector.id) === String(recipient.id)
          || protector.side !== recipient.side) {
        const error = new Error(`${label} must reference a distinct protector on the recipient's side`);
        error.code = 'STRATEGY_AEGIS_PROTECTION_PAIR_INVALID';
        error.recipientId = String(recipient.id);
        error.protectorId = protectorId;
        throw error;
      }
      if (recipient.slotVacant === true || protector.slotVacant === true) {
        const error = new Error(`${label} cannot attach Aegis protection to or from a vacant initiative slot`);
        error.code = 'STRATEGY_AEGIS_VACANT_SLOT_INVALID';
        error.recipientId = String(recipient.id);
        error.protectorId = protectorId;
        throw error;
      }
      if (protector.class !== 'Paladin') {
        throw new TypeError(`${label} protector ${protectorId} must be a Paladin`);
      }
      if (typeof protector.hp !== 'number' || !Number.isFinite(protector.hp) || protector.hp < 0
          || typeof protector.alive !== 'boolean' || protector.alive !== (protector.hp > 0)) {
        const error = new Error(`${label} protector ${protectorId} has inconsistent alive/HP state`);
        error.code = 'STRATEGY_AEGIS_PROTECTOR_STATE_INVALID';
        error.recipientId = String(recipient.id);
        error.protectorId = protectorId;
        throw error;
      }
      // A dead Paladin may remain as the source of a dormant, unexpired link.
      // Only the attack resolver decides that it cannot intercept while dead.

    }
  }
}

const { aegisRecipientSetKey, listAegisRecipientSets } = __require('src/actions/aegis_recipient_sets_shared.js');

function listCatalogAttackSkills(className) {
  const book = skillBook();
  const kit = book.kits?.[className];
  if (!Array.isArray(kit)) throw new TypeError(`class ${className} has no catalog skill kit`);
  return [...new Set(kit.filter(name => book.skills?.[name]?.kind === 'atk'))].sort();
}

function validateTimedModifierEffects(unit, index, rosterIds) {
  if (!Array.isArray(unit.effects)) {
    throw new TypeError(`combatants[${index}].effects must be an explicit array`);
  }
  for (let effectIndex = 0; effectIndex < unit.effects.length; effectIndex += 1) {
    const effect = unit.effects[effectIndex];
    const label = `combatants[${index}].effects[${effectIndex}]`;
    if (!effect || typeof effect !== 'object' || Array.isArray(effect)) {
      throw new TypeError(`${label} must be an object`);
    }
    const keys = Object.keys(effect).sort();
    const expected = ['applierId', 'key', 'multiplier', 'source', 'turns'];
    if (keys.join('|') !== expected.join('|')) {
      throw new TypeError(`${label} must contain exactly ${expected.join(', ')}`);
    }
    const spec = TIMED_EFFECT_SPECS_BY_SOURCE[effect.source]?.[effect.key];
    if (!spec) {
      throw new TypeError(`${label} uses an unsupported timed-effect family ${effect.source}:${effect.key}`);
    }
    if (typeof effect.multiplier !== 'number' || !Number.isFinite(effect.multiplier) || effect.multiplier <= 0) {
      throw new TypeError(`${label}.multiplier must be finite and positive`);
    }
    const matchesDeterministicVariant = Array.isArray(spec.variants)
      ? spec.variants.some(variant => effect.multiplier === variant.multiplier && effect.turns === variant.turns)
      : Number.isSafeInteger(effect.turns) && effect.turns >= 1 && effect.turns <= spec.turns
        && (spec.multiplier == null || effect.multiplier === spec.multiplier);
    if (!matchesDeterministicVariant) {
      throw new TypeError(`${label} does not match a deterministic ${effect.source}:${effect.key} value/duration variant`);
    }
    const applierId = String(effect.applierId ?? '');
    if (!applierId || !rosterIds.has(applierId)) {
      throw new TypeError(`${label}.applierId must identify a combatant in the roster`);
    }
  }
}

function validateRosterEffectOwnership(roster) {
  const byId = new Map(roster.map(unit => [String(unit.id), unit]));
  for (const unit of roster) {
    for (const effect of unit.effects) {
      const applier = byId.get(String(effect.applierId));
      if (!applier) throw new TypeError(`timed effect ${effect.source} references missing applier ${effect.applierId}`);
      if (!applier.alive && String(unit.id) !== String(applier.id)) {
        const retainedByExplicitScenario = effect.source === 'Judgment Seal'
          && effect.key === 'damage_taken'
          && R267_PRESERVED_JUDGMENT_SEAL_OWNERS_BY_ROSTER.get(roster)?.has(String(applier.id));
        if (!retainedByExplicitScenario) {
          throw new TypeError(`timed effect ${effect.source} remains on another unit after its applier is defeated; owner-expiry is unresolved`);
        }
      }
      if (!classesForSkill(effect.source).includes(applier.class)) {
        throw new TypeError(`timed effect ${effect.source} is not catalogued for applier class ${applier.class}`);
      }
    }
  }
}

function validateSkillCostEvidence(skillName, skill) {
  const canonicalCost = skillBook().skills?.[skillName]?.cost;
  if (!Number.isSafeInteger(canonicalCost) || canonicalCost < 0 || skill.cost !== canonicalCost) {
    throw new TypeError(`${skillName} lacks a matching fixed token cost in data/skill_book.json`);
  }
  return Object.freeze({ source: 'data/skill_book.json', baseCost: canonicalCost,
    effectiveCost: canonicalCost, costMultiplier: 1, scaledCost: canonicalCost });
}

function validateResourceTransition(actor, action, skill, label = action.actionId || skill.name) {
  const transitionPresent = Object.hasOwn(action, 'resourceTransition');
  if (skill.ultimate && !SUPPORTED_RESOURCE_ULTIMATES.has(skill.name)) {
    const error = new Error(`${skill.name} ultimate effect is outside the bounded deterministic ultimate set`);
    error.code = 'COUNTERFACTUAL_ULTIMATE_OUTCOME_UNRESOLVED';
    throw error;
  }
  if (SUPPORTED_RESOURCE_ULTIMATES.has(skill.name)) {
    if (!transitionPresent || !action.resourceTransition || typeof action.resourceTransition !== 'object'
        || Array.isArray(action.resourceTransition)) {
      throw new TypeError(`${label} ultimate requires an explicit action-level advanced-resource transition`);
    }
    const keys = Object.keys(action.resourceTransition).sort().join('|');
    if (keys !== 'consumeAtMax|gain|gainOnlyIfAlive|max'
        || action.resourceTransition.gain !== RESOURCE_ACTION_GAIN.gain
        || action.resourceTransition.max !== RESOURCE_ACTION_GAIN.max
        || action.resourceTransition.consumeAtMax !== true
        || action.resourceTransition.gainOnlyIfAlive !== true) {
      throw new TypeError(`${label} ultimate requires the captured full-meter consume-before-+25 transition`);
    }
    requireText(action.resourceTransitionEvidence, `${label}.resourceTransitionEvidence`);
    const hasExplicitResourceMax = ['resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max']
      .some(key => Object.hasOwn(actor, key) && actor[key] != null);
    if (!hasExplicitResourceMax) {
      const error = new Error(`${skill.name} requires an explicit advanced-resource maximum of 100`);
      error.code = 'COUNTERFACTUAL_ULTIMATE_RESOURCE_MAX_UNDECLARED';
      throw error;
    }
    const state = readAdvancedResource(actor);
    if (state.max !== 100 || state.value !== state.max) {
      const error = new Error(`${skill.name} requires an explicit full 100/100 advanced-resource meter at action start`);
      error.code = 'COUNTERFACTUAL_ULTIMATE_RESOURCE_NOT_READY';
      error.actorId = String(actor.id);
      error.resource = state.value;
      error.max = state.max;
      throw error;
    }
    const preview = structuredClone(actor);
    const result = applyResourceTransition(preview, action.resourceTransition);
    if (result.consumedBeforeGain !== true || result.beforeAction !== 100 || result.after !== 25) {
      throw new Error(`${skill.name} resource transition did not reconcile full-meter consumption and +25 gain`);
    }
    return result;
  }
  if (transitionPresent && action.resourceTransition != null) {
    if (!action.resourceTransition || typeof action.resourceTransition !== 'object'
        || Array.isArray(action.resourceTransition)) {
      throw new TypeError(`${label}.resourceTransition must be null or a captured action-gain object`);
    }
    const keys = Object.keys(action.resourceTransition).sort().join('|');
    if (keys !== 'consumeAtMax|gain|gainOnlyIfAlive|max') {
      throw new TypeError(`${label}.resourceTransition must use the exact advanced-resource action-gain schema`);
    }
    if (skill.name === 'Rampage Howl' && action.resourceTransition.consumeAtMax !== true) {
      throw new TypeError('Rampage Howl requires the captured consume-before-gain rule at full Rage');
    }
    requireText(action.resourceTransitionEvidence, `${label}.resourceTransitionEvidence`);
    const preview = structuredClone(actor);
    return applyResourceTransition(preview, action.resourceTransition);
  }
  if (transitionPresent && action.resourceTransition !== null) {
    throw new TypeError(`${label}.resourceTransition must be null or an explicit action-gain object`);
  }
  return null;
}

function listCatalogNativeActionSkills(className) {
  const catalog = skillBook();
  const kit = catalog.kits?.[className];
  if (!Array.isArray(kit)) throw new TypeError(`class ${className} has no canonical skill kit`);
  return kit.filter(name => catalog.skills?.[name]?.kind !== 'atk').slice().sort();
}

function validateNativeSupportAction(roster, action, actor, skill, label) {
  if (!SUPPORTED_NATIVE_SUPPORT_ACTIONS.has(skill.name)) {
    throw new TypeError(`${skill.name} is not in the bounded native support-action adapter`);
  }
  if (!classesForSkill(skill.name).includes(actor.class)) {
    throw new TypeError(`${skill.name} is not listed in ${actor.class}'s canonical class kit`);
  }
  if (skill.name === 'Sanctified Breach') {
    const transition = action.resourceTransition;
    const keys = transition && typeof transition === 'object' && !Array.isArray(transition)
      ? Object.keys(transition).sort().join('|') : '';
    if (keys !== 'consumeAtMax|gain|gainOnlyIfAlive|max'
        || transition.gain !== 25 || transition.max !== 100
        || transition.consumeAtMax !== false || transition.gainOnlyIfAlive !== true) {
      throw new TypeError('Sanctified Breach requires the exact R187 post-action +25 resource transition');
    }
    const resource = readAdvancedResource(actor);
    if (resource.value !== 0 || resource.max !== 100
        || !['Grace', 'Zeal'].includes(actor.advancedResourceName)) {
      throw new TypeError('Sanctified Breach resource grant is limited to the captured 5v5 Grace/Zeal 0/100 state');
    }
    requireText(action.resourceTransitionEvidence, `${label}.resourceTransitionEvidence`);
  } else if (action.resourceTransition !== null) {
    throw new TypeError(`${skill.name} requires an explicit null advanced-resource transition`);
  }
  if (!Array.isArray(action.targetIds) || action.targetIds.length !== 0) {
    throw new TypeError(`${skill.name} requires an explicit empty targetIds array`);
  }
  if (action.turnBonus !== 1) throw new TypeError(`${skill.name} requires an explicit turnBonus=1 boundary`);
  validateSkillTokenTransition(actor, action, skill);
  requireText(action.tokenTransitionEvidence, `${label}.tokenTransitionEvidence`);
  if (skill.name === 'Heal') {
    if (actor.slotVacant === true) throw new TypeError('a vacant initiative slot cannot cast Heal');
    if (action.targetId == null || (action.targetCount != null && action.targetCount !== 1)) {
      throw new TypeError('Heal requires exactly one targetId and targetCount=1 when declared');
    }
    const target = findUnit(roster, action.targetId);
    if (target.slotVacant === true || target.alive !== true || !(Number(target.hp) > 0)
        || String(target.side) !== String(actor.side)) {
      throw new TypeError('Heal target must be a living same-side combatant');
    }
    if (!(Number(target.maxHP) > 0) || !Number.isFinite(target.maxHP)
        || !Number.isFinite(target.hp) || target.hp < 0 || target.hp > target.maxHP) {
      throw new TypeError('Heal target requires a valid explicit HP/maxHP state');
    }
    if ((!Object.hasOwn(target, 'poisonTurns') && !Object.hasOwn(target, 'poisoned'))
        || (Object.hasOwn(target, 'poisonTurns') && (!Number.isInteger(target.poisonTurns) || target.poisonTurns < 0))
        || (Object.hasOwn(target, 'poisoned') && typeof target.poisoned !== 'boolean')
        || !Object.hasOwn(target, 'miracleThreadHealCut')
        || !Number.isInteger(target.miracleThreadHealCut) || target.miracleThreadHealCut < 0) {
      const error = new TypeError('Heal target requires explicit valid Poison and Miracle Thread reduction state');
      error.code = 'STRATEGY_HEAL_STATUS_STATE_INCOMPLETE';
      throw error;
    }
    if (typeof action.healMultiplier !== 'number' || !Number.isFinite(action.healMultiplier)
        || action.healMultiplier <= 0 || action.healMultiplierComplete !== true
        || action.healMultiplierStage !== 'pre_poison') {
      const error = new TypeError('Heal requires a complete positive state-derived pre_poison multiplier');
      error.code = 'STRATEGY_HEAL_MULTIPLIER_INCOMPLETE';
      throw error;
    }
  } else if (skill.name === 'Revive') {
    if (actor.slotVacant === true) throw new TypeError('a vacant initiative slot cannot cast Revive');
    if (action.expiryClock !== 'recipient_owner_turn') {
      throw new TypeError('Revive requires recipient_owner_turn shield expiry');
    }
    if (action.targetId == null || action.targetIds != null && action.targetIds.length) {
      throw new TypeError('Revive requires exactly one targetId and no targetIds');
    }
    const target = findUnit(roster, action.targetId);
    if (target.slotVacant === true || String(target.id) === String(actor.id) || String(target.side) !== String(actor.side)
        || target.alive !== false || target.hp !== 0) {
      throw new TypeError('Revive target must be a different defeated same-side unit');
    }
    const targetShieldLedger = inspectShieldLedger(target);
    if (targetShieldLedger.aggregate > 1e-9 || targetShieldLedger.activeLayers.length > 0
        || target.reviveShieldAmount > 0 || target.reviveShieldTurns > 0) {
      const error = new Error('Revive target has shield state whose replacement/overlap remains unresolved');
      error.code = 'COUNTERFACTUAL_REVIVE_TARGET_SHIELD_UNRESOLVED';
      throw error;
    }
    if (action.hpRate !== 0.10) throw new TypeError('Revive hpRate must explicitly equal captured 0.10');
    if (action.shieldRate !== 0.10) throw new TypeError('Revive shieldRate must explicitly equal captured 0.10');
    if (action.durationFullTurns !== 1) throw new TypeError('Revive durationFullTurns must explicitly equal one');
  } else if (skill.name === 'Sanctified Breach') {
    if (action.expiryClock !== 'recipient_owner_turn') throw new TypeError('Sanctified Breach requires recipient_owner_turn expiry');
    if (action.targetId != null) throw new TypeError('Sanctified Breach has a party-recipient target set, not a single targetId');
    if (action.buffRate !== 0.10) throw new TypeError('Sanctified Breach buffRate must explicitly equal captured 0.10');
    if (action.durationFullTurns !== 1) throw new TypeError('Sanctified Breach durationFullTurns must explicitly equal one');
    const recipients = roster.filter(unit => String(unit.side) === String(actor.side) && unit.alive && unit.hp > 0);
    if (!recipients.some(unit => String(unit.id) === String(actor.id)) || recipients.length < 1 || recipients.length > 5) {
      throw new TypeError('Sanctified Breach requires 1–5 living same-side recipients including its caster');
    }
    if (action.targetCount !== recipients.length) throw new TypeError('Sanctified Breach targetCount must equal the complete living same-side recipient count');
    if (recipients.some(unit => Number(unit.partyArmorPenTurns) > 0 || Number(unit.partyArmorPenBuff) > 0
        || unit.partyArmorPenSkipNextOwnerEnd === true || unit.partyArmorPenApplierId != null)) {
      const error = new Error('Sanctified Breach stacking/refresh remains unresolved for an active recipient');
      error.code = 'COUNTERFACTUAL_SANCTIFIED_BREACH_REFRESH_UNRESOLVED';
      throw error;
    }
  }
  return true;
}

function validateSkillTokenTransition(actor, action, skill) {
  const reference = validateSkillCostEvidence(skill.name, skill);
  if (skill.cost === 0) {
    if (action.tokenTransition != null || action.tokenTransitionEvidence != null) {
      throw new TypeError(`${skill.name} is a zero-cost action and cannot carry a token ledger`);
    }
    return null;
  }
  if (!Object.hasOwn(actor, 'tokens') || !Object.hasOwn(actor, 'tokensMax')) {
    throw new TypeError(`${skill.name} actor ${actor.id} requires explicit tokens and tokensMax`);
  }
  const ledger = action.tokenTransition;
  if (!ledger || typeof ledger !== 'object' || Array.isArray(ledger)) {
    throw new TypeError(`${skill.name} action ${action.actionId} requires an explicit tokenTransition ledger`);
  }
  const required = ['cost', 'gain', 'max', 'costPhase', 'gainPhase', 'gainOnlyIfActorAlive'];
  const missing = required.filter(key => !Object.hasOwn(ledger, key));
  if (missing.length) throw new TypeError(`${skill.name} tokenTransition missing ${missing.join(', ')}`);
  for (const key of ['cost', 'gain', 'max']) {
    if (!Number.isSafeInteger(ledger[key]) || ledger[key] < 0) {
      throw new TypeError(`${skill.name} tokenTransition.${key} must be a nonnegative safe integer`);
    }
  }
  if (ledger.cost !== reference.effectiveCost) {
    throw new TypeError(`${skill.name} effective token cost must equal its captured reference cost ${reference.effectiveCost}`);
  }
  if (ledger.max <= 0 || ledger.max !== actor.tokensMax) {
    throw new TypeError(`${skill.name} tokenTransition.max must equal actor ${actor.id}.tokensMax`);
  }
  if (!['before_action', 'after_action'].includes(ledger.costPhase)) {
    throw new TypeError(`${skill.name} tokenTransition.costPhase must be before_action or after_action`);
  }
  if (ledger.gainPhase !== 'after_action' || typeof ledger.gainOnlyIfActorAlive !== 'boolean') {
    throw new TypeError(`${skill.name} tokenTransition requires gainPhase=after_action and explicit gainOnlyIfActorAlive`);
  }
  if (actor.tokens < ledger.cost) {
    const error = new Error(`${skill.name} is unaffordable for actor ${actor.id}`);
    error.code = 'COUNTERFACTUAL_SKILL_UNAFFORDABLE';
    throw error;
  }
  requireText(action.tokenTransitionEvidence, `actions.${action.actionId}.tokenTransitionEvidence`);
  return ledger;
}

function validateProcConfig(action) {
  const procs = action.procConfig == null ? [] : action.procConfig;
  if (!Array.isArray(procs)) throw new TypeError(`action ${action.actionId} procConfig must be an array`);
  const seen = new Set();
  for (const [index, proc] of procs.entries()) {
    const label = `action ${action.actionId}.procConfig[${index}]`;
    if (!proc || typeof proc !== 'object' || Array.isArray(proc)) throw new TypeError(`${label} must be an object`);
    const effect = proc.effect;
    const baseKeys = {
      poison: ['chance', 'duration', 'effect', 'evidence', 'name', 'recipient'],
      bleed: ['chance', 'duration', 'effect', 'evidence', 'name', 'recipient', 'stacks'],
      stun: ['chance', 'duration', 'effect', 'evidence', 'name', 'recipient'],
      frostfire: ['chance', 'duration', 'effect', 'evidence', 'name', 'recipient']
    }[effect];
    if (!baseKeys) throw new TypeError(`${label}.effect ${String(effect)} is outside the deterministic status-proc scope`);
    const optionalFrostfireKeys = effect === 'frostfire'
      ? ['totalDamage', 'rate', 'useObservedProfile', 'unitId'] : [];
    const actualKeys = Object.keys(proc).sort();
    const missingBase = baseKeys.filter(key => !Object.hasOwn(proc, key));
    const unexpected = actualKeys.filter(key => !baseKeys.includes(key) && !optionalFrostfireKeys.includes(key));
    if (missingBase.length || unexpected.length) {
      throw new TypeError(`${label} is missing required fields [${missingBase.join(', ')}] or has unsupported fields [${unexpected.join(', ')}]`);
    }
    if (effect !== 'frostfire' && actualKeys.length !== baseKeys.length) {
      throw new TypeError(`${label} must contain exactly ${baseKeys.join(', ')}`);
    }
    const name = requireText(proc.name, `${label}.name`);
    if (seen.has(name)) throw new TypeError(`${label}.name must be unique within an action`);
    seen.add(name);
    if (!['attacker', 'defender'].includes(proc.recipient)) throw new TypeError(`${label}.recipient must be attacker or defender`);
    if (proc.chance !== 0 && proc.chance !== 1) throw new TypeError(`${label}.chance must be exactly 0 or 1; probabilistic procs are not simulated`);
    requireInteger(proc.duration, `${label}.duration`, 1);
    if (proc.duration > 20) throw new TypeError(`${label}.duration exceeds the bounded status clock (20)`);
    requireText(proc.evidence, `${label}.evidence`);
    if (effect === 'bleed') {
      requireInteger(proc.stacks, `${label}.stacks`, 1);
      if (proc.stacks > 3) throw new TypeError(`${label}.stacks must be in [1,3]`);
    }
    if (effect === 'frostfire') {
      const modes = ['totalDamage', 'rate', 'useObservedProfile'].filter(key => Object.hasOwn(proc, key));
      if (modes.length !== 1) {
        throw new TypeError(`${label} frostfire must declare exactly one damage mode: totalDamage, rate, or useObservedProfile=true`);
      }
      if (Object.hasOwn(proc, 'totalDamage')) requireInteger(proc.totalDamage, `${label}.totalDamage`, 1);
      if (Object.hasOwn(proc, 'rate') && (!(typeof proc.rate === 'number') || !Number.isFinite(proc.rate)
          || proc.rate <= 0 || proc.rate > 1)) {
        throw new TypeError(`${label}.rate must be a finite number in (0,1]`);
      }
      if (Object.hasOwn(proc, 'useObservedProfile') && proc.useObservedProfile !== true) {
        throw new TypeError(`${label}.useObservedProfile must be true when supplied`);
      }
      if (Object.hasOwn(proc, 'unitId')) {
        if (!Object.hasOwn(proc, 'useObservedProfile')) throw new TypeError(`${label}.unitId is only valid with useObservedProfile=true`);
        requireText(String(proc.unitId), `${label}.unitId`);
      }
    }
  }
  return clone(procs);
}

function validateOwnerQueueState(unit, index) {
  const label = `combatants[${index}]`;
  if (!Array.isArray(unit.meteorQueue)) throw new TypeError(`${label}.meteorQueue must be an explicit array`);
  for (const [queueIndex, entry] of unit.meteorQueue.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)
        || Object.keys(entry).sort().join('|') !== 'due|multiplier|targetId'
        || typeof entry.targetId !== 'string' || !entry.targetId.trim()
        || entry.due !== 'next_owner_turn_start'
        || typeof entry.multiplier !== 'number' || !Number.isFinite(entry.multiplier) || entry.multiplier !== 3) {
      throw new TypeError(`${label}.meteorQueue[${queueIndex}] must match the captured Meteor Sigil queue contract`);
    }
  }
  if (!Array.isArray(unit.blackSkyRainQueue)) throw new TypeError(`${label}.blackSkyRainQueue must be an explicit array`);
  const seenRainTargets = new Set();
  for (const [queueIndex, entry] of unit.blackSkyRainQueue.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)
        || Object.keys(entry).sort().join('|') !== 'damage|poisonedMultiplier|targetId|turnsRemaining'
        || typeof entry.targetId !== 'string' || !entry.targetId.trim()
        || typeof entry.damage !== 'number' || !Number.isFinite(entry.damage) || entry.damage <= 0
        || typeof entry.poisonedMultiplier !== 'number' || !Number.isFinite(entry.poisonedMultiplier) || entry.poisonedMultiplier <= 0
        || !Number.isSafeInteger(entry.turnsRemaining) || entry.turnsRemaining < 0 || entry.turnsRemaining > 2) {
      throw new TypeError(`${label}.blackSkyRainQueue[${queueIndex}] must match the captured Black Sky rain queue contract`);
    }
    if (entry.turnsRemaining > 0) {
      if (seenRainTargets.has(entry.targetId)) throw new TypeError(`${label}.blackSkyRainQueue cannot contain duplicate pending target IDs`);
      seenRainTargets.add(entry.targetId);
    }
  }
}

function validateRosterOwnerQueueOwnership(roster) {
  const byId = new Map(roster.map(unit => [String(unit.id), unit]));
  for (const owner of roster) {
    for (const [queueName, queue] of [['meteorQueue', owner.meteorQueue], ['blackSkyRainQueue', owner.blackSkyRainQueue]]) {
      for (const [index, entry] of queue.entries()) {
        const target = byId.get(String(entry.targetId));
        if (!target || target === owner || target.side === owner.side || owner.slotVacant === true || target.slotVacant === true) {
          const error = new TypeError(`${owner.id}.${queueName}[${index}] must target one existing opponent combatant`);
          error.code = 'STRATEGY_OWNER_QUEUE_TARGET_INVALID';
          error.ownerId = String(owner.id); error.targetId = String(entry.targetId); error.queue = queueName;
          throw error;
        }
      }
    }
  }
}

function ownerQueueRosterSnapshot(roster) {
  return roster.map(unit => ({
    unitId: String(unit.id),
    meteorQueue: clone(unit.meteorQueue || []),
    blackSkyRainQueue: clone(unit.blackSkyRainQueue || []),
    chaosMarks: unit.chaosMarks ?? 0,
    chaosRecoveryTurns: unit.chaosRecoveryTurns ?? 0,
    chaosRecoveryChains: clone(unit.chaosRecoveryChains || []),
    chaosRecoveryRate: unit.chaosRecoveryRate ?? null
  }));
}

function ownerTurnResolutionSnapshot(roster) {
  const fields = ['side', 'alive', 'hp', 'maxHP', 'attackCore', 'attackEquipment',
    'petAttackContribution', 'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'armorPenBuff',
    'partyArmorPenBuff', 'partyArmorPenTurns', 'poisonTurns',
    'chaosMarks', 'chaosRecoveryTurns', 'chaosRecoveryRate'];
  return roster.map(unit => {
    const row = { unitId: String(unit.id) };
    for (const field of fields) row[field] = unit[field] ?? 0;
    row.partyArmorPenApplierId = unit.partyArmorPenApplierId ?? null;
    row.partyArmorPenSkipNextOwnerEnd = unit.partyArmorPenSkipNextOwnerEnd === true;
    row.chaosRecoveryChains = clone(unit.chaosRecoveryChains || []);
    return row;
  });
}

function validateLifecycleSupportState(unit, index) {
  const label = `combatants[${index}]`;
  validateTauntState(unit, label);
  for (const field of ['burnDamagePenaltyActive', 'burnActionPending', 'witchHuntEnabled', 'partyArmorPenSkipNextOwnerEnd']) {
    if (typeof unit[field] !== 'boolean') throw new TypeError(`${label}.${field} must be an explicit boolean`);
  }
  const numeric = ['chaosMarks', 'chaosRecoveryTurns', 'witchMarks', 'miracleThreadHealCut', 'oathShieldCooldown',
    'manaShieldTurns', 'reviveShieldAmount', 'reviveShieldTurns', 'partyArmorPenTurns', 'partyArmorPenBuff', 'armorPenBuff'];
  for (const field of numeric) {
    const value = unit[field];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0
        || (field !== 'reviveShieldAmount' && field !== 'partyArmorPenBuff' && field !== 'armorPenBuff' && !Number.isInteger(value))) {
      throw new TypeError(`${label}.${field} must be an explicit nonnegative ${field === 'reviveShieldAmount' || field === 'partyArmorPenBuff' || field === 'armorPenBuff' ? 'number' : 'integer'}`);
    }
  }
  validateOwnerQueueState(unit, index);
  for (const field of EMPTY_OWNER_QUEUES) {
    if (!Array.isArray(unit[field]) || unit[field].length !== 0) throw new TypeError(`${label}.${field} must be explicitly empty; delayed/native queue transitions are outside this scope`);
  }
  if (!Array.isArray(unit.chaosRecoveryChains)) {
    throw new TypeError(`${label}.chaosRecoveryChains must be an explicit array`);
  }
  let maximumActiveChaosRecoveryTurns = 0;
  for (const [chainIndex, chain] of unit.chaosRecoveryChains.entries()) {
    if (!chain || typeof chain !== 'object' || Array.isArray(chain)
        || Object.keys(chain).sort().join('|') !== 'rate|turns'
        || !Number.isSafeInteger(chain.turns) || chain.turns < 0 || chain.turns > 10
        || (chain.turns > 0 && (typeof chain.rate !== 'number' || !Number.isFinite(chain.rate) || chain.rate <= 0))
        || (chain.turns === 0 && chain.rate != null && (typeof chain.rate !== 'number' || !Number.isFinite(chain.rate) || chain.rate < 0))) {
      throw new TypeError(`${label}.chaosRecoveryChains[${chainIndex}] must contain only a bounded turns clock and its explicit positive active rate`);
    }
    if (chain.turns > 0) maximumActiveChaosRecoveryTurns = Math.max(maximumActiveChaosRecoveryTurns, chain.turns);
  }
  if (unit.chaosRecoveryTurns !== maximumActiveChaosRecoveryTurns) {
    throw new TypeError(`${label}.chaosRecoveryTurns must equal the maximum active Chaos Recovery chain duration (${maximumActiveChaosRecoveryTurns})`);
  }
  // Partial 1–8 marks are valid carry-in; native resolveAttack advances them.
  if (unit.chaosMarks >= 9) {
    if (typeof unit.chaosRecoveryRate !== 'number' || !Number.isFinite(unit.chaosRecoveryRate) || unit.chaosRecoveryRate <= 0) {
      throw new TypeError(`${label}.chaosRecoveryRate must be explicit, finite and positive when Chaos Eruption is pending`);
    }
  }
  if (unit.witchHuntEnabled || unit.witchMarks !== 0) {
    const error = new Error(`${label} contains Witch Hunt state outside the capture-certified 1v1 single-target adapter scope`);
    error.code = 'STRATEGY_WITCH_HUNT_SCOPE_UNSUPPORTED';
    throw error;
  }
  if (unit.partyArmorPenTurns > 0) {
    if (!(unit.partyArmorPenBuff > 0) || unit.armorPenBuff < unit.partyArmorPenBuff
        || unit.partyArmorPenApplierId == null
        || (unit.partyArmorPenSkipNextOwnerEnd && String(unit.partyArmorPenApplierId) !== String(unit.id))) {
      throw new TypeError(`${label} has an incomplete or inconsistent active party armor-penetration source ledger`);
    }
  } else if (unit.partyArmorPenBuff !== 0 || unit.partyArmorPenApplierId != null || unit.partyArmorPenSkipNextOwnerEnd) {
    throw new TypeError(`${label} has stale party armor-penetration source state without an active owner-turn clock`);
  }
  for (const field of SHIELD_LAYER_FIELDS) {
    if (!Object.hasOwn(unit, field)) throw new TypeError(`${label}.${field} must be explicit in the canonical shield ledger`);
  }
  if (unit.shield < 0) throw new TypeError(`${label}.shield must be nonnegative`);
  // The canonical ledger and native damage resolver are the source of truth
  // for recognized shield source fields. Do not maintain a second simulator
  // allowlist here: assertShieldDamageResolvable validates the individual
  // layer contracts and rejects any unresolved positive-source overlap.
  assertShieldDamageResolvable(unit);
  if (!Array.isArray(unit.aegisProtections)) {
    throw new TypeError(`${label}.aegisProtections must be an explicit array`);
  }
  validateAegisProtectionState(unit);
}

const BLESSED_RECOVERY_CLEANSE_EFFECTS = new Set(['Poison', 'Frostfire', 'Elemental Dominion', 'Death Mark']);

function validateBlessedRecoveryCleanseOutcome(action, roster, label = action.actionId || action.skill) {
  const outcomes = action?.riderOutcomes;
  if (outcomes == null || (!Object.prototype.hasOwnProperty.call(outcomes, 'blessedRecoveryCleanse')
      && !Object.prototype.hasOwnProperty.call(outcomes, 'blessedRecovery'))) return false;
  if (Object.prototype.hasOwnProperty.call(outcomes, 'blessedRecovery')) {
    const outcome = outcomes.blessedRecovery;
    const keys = outcome && typeof outcome === 'object' && !Array.isArray(outcome) ? Object.keys(outcome).sort() : [];
    const actor = findUnit(roster, action.actorId);
    const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
    const sideCounts = new Map();
    for (const unit of roster) sideCounts.set(String(unit.side), (sideCounts.get(String(unit.side)) || 0) + 1);
    const rosterShapeValid = (roster.length === 2 && sideCounts.size === 2
      && [...sideCounts.values()].every(count => count === 1))
      || (roster.length === 10 && sideCounts.size === 2
        && [...sideCounts.values()].every(count => count === 5));
    const cleanse = outcome?.cleanse;
    let cleanseValid = cleanse === null;
    if (cleanse !== null && cleanse !== undefined) {
      const cleanseKeys = cleanse && typeof cleanse === 'object' && !Array.isArray(cleanse)
        ? Object.keys(cleanse).sort() : [];
      const recipient = typeof cleanse?.recipientId === 'string'
        ? roster.find(unit => String(unit.id) === cleanse.recipientId) : null;
      cleanseValid = cleanseKeys.join('|') === 'effectName|recipientId'
        && typeof cleanse.recipientId === 'string' && !!cleanse.recipientId.trim()
        && BLESSED_RECOVERY_CLEANSE_EFFECTS.has(cleanse.effectName)
        && roster.length === 10 && !!recipient && recipient !== actor
        && String(recipient.side) === String(actor.side) && recipient.alive === true
        && Number(recipient.hp) > 0 && recipient.slotVacant !== true;
    }
    const rows = Array.isArray(outcome?.recipientHeals) ? outcome.recipientHeals : null;
    const ids = rows ? rows.map(row => String(row?.recipientId ?? '')) : [];
    const healRowsValid = !!rows && rows.length <= 5 && new Set(ids).size === ids.length
      && rows.every(row => row && typeof row === 'object' && !Array.isArray(row)
        && Object.keys(row).sort().join('|') === 'appliedAmount|recipientId'
        && typeof row.recipientId === 'string' && !!row.recipientId.trim()
        && Number.isFinite(row.appliedAmount) && row.appliedAmount > 0
        && roster.some(unit => String(unit.id) === row.recipientId
          && String(unit.side) === String(actor.side) && unit.alive === true && Number(unit.hp) > 0));
    const soloHealValid = roster.length !== 2 || (rows && rows.length <= 1
      && (rows.length === 0 || ids[0] === String(actor.id)));
    if (skillName !== 'Blessed Recovery' || actor.class !== 'Saint'
        || Object.keys(outcomes).sort().join('|') !== 'blessedRecovery'
        || keys.join('|') !== 'cleanse|evidence|recipientHeals'
        || typeof outcome.evidence !== 'string' || !outcome.evidence.trim()
        || !rosterShapeValid || !cleanseValid || !healRowsValid || !soloHealValid) {
      const error = new TypeError(`action ${label} R453 Blessed Recovery requires a Saint, complete 1v1/5v5 roster, explicit event-time cleanse and applied-heal outcomes, and evidence`);
      error.code = 'STRATEGY_BLESSED_RECOVERY_OUTCOME_INVALID';
      throw error;
    }
    return true;
  }
  const outcome = outcomes.blessedRecoveryCleanse;
  const keys = outcome && typeof outcome === 'object' && !Array.isArray(outcome)
    ? Object.keys(outcome).sort() : [];
  const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
  const actor = findUnit(roster, action.actorId);
  const rosterIds = roster.map(unit => String(unit.id));
  const sides = new Map();
  for (const unit of roster) sides.set(String(unit.side), (sides.get(String(unit.side)) || 0) + 1);
  const fullFiveRoster = roster.length === 10 && new Set(rosterIds).size === 10
    && sides.size === 2 && [...sides.values()].every(count => count === 5);
  const recipientId = outcome?.recipientId;
  const recipients = typeof recipientId === 'string'
    ? roster.filter(unit => String(unit.id) === recipientId) : [];
  const recipient = recipients.length === 1 ? recipients[0] : null;
  if (skillName !== 'Blessed Recovery' || actor.class !== 'Saint'
      || !outcomes || typeof outcomes !== 'object' || Array.isArray(outcomes)
      || Object.keys(outcomes).sort().join('|') !== 'blessedRecoveryCleanse'
      || keys.join('|') !== 'effectName|recipientId'
      || typeof recipientId !== 'string' || !recipientId.trim()
      || !BLESSED_RECOVERY_CLEANSE_EFFECTS.has(outcome.effectName)
      || !fullFiveRoster || !recipient || recipient === actor
      || String(recipient.side) !== String(actor.side) || recipient.alive !== true || !(Number(recipient.hp) > 0)
      || recipient.slotVacant === true) {
    const error = new TypeError(`action ${label} Blessed Recovery cleanse requires a Saint, complete 5v5 roster, and one explicit living same-side non-actor recipient with a supported named status`);
    error.code = 'STRATEGY_BLESSED_RECOVERY_CLEANSE_OUTCOME_INVALID';
    throw error;
  }
  return true;
}

function validateSpellbreakerCutOutcome(action, label = action.actionId || action.skill) {
  const skillName = typeof action?.skill === 'string' ? action.skill : action?.skill?.name;
  const outcomes = action?.riderOutcomes;
  const hasOutcome = outcomes != null && Object.prototype.hasOwnProperty.call(outcomes, 'spellbreakerCut');
  if (!hasOutcome && skillName !== 'Spellbreaker Cut') return false;
  const actor = { class: action?.actorClass || action?.class };
  const outcome = hasOutcome ? outcomes.spellbreakerCut : null;
  const keys = outcome && typeof outcome === 'object' && !Array.isArray(outcome)
    ? Object.keys(outcome).sort() : [];
  if (skillName !== 'Spellbreaker Cut'
      || (actor.class != null && actor.class !== 'Magic Knight')
      || !outcomes || typeof outcomes !== 'object' || Array.isArray(outcomes)
      || Object.keys(outcomes).sort().join('|') !== 'spellbreakerCut'
      || keys.join('|') !== 'bonusApplied|evidence'
      || typeof outcome.bonusApplied !== 'boolean'
      || typeof outcome.evidence !== 'string' || !outcome.evidence.trim()) {
    const error = new TypeError(`action ${label} Spellbreaker Cut requires one explicit event-time bonusApplied boolean and evidence`);
    error.code = 'STRATEGY_SPELLBREAKER_CUT_OUTCOME_INVALID';
    throw error;
  }
  return true;
}

function validateBloodFrenzyRetaliationOutcome(action, label = action.actionId || action.skill) {
  const outcomes = action?.riderOutcomes;
  if (outcomes == null || !Object.prototype.hasOwnProperty.call(outcomes, 'bloodFrenzyRetaliation')) return false;
  const outcome = outcomes.bloodFrenzyRetaliation;
  const keys = outcome && typeof outcome === 'object' && !Array.isArray(outcome)
    ? Object.keys(outcome).sort() : [];
  if (!outcomes || typeof outcomes !== 'object' || Array.isArray(outcomes)
      || Object.keys(outcomes).sort().join('|') !== 'bloodFrenzyRetaliation'
      || keys.join('|') !== 'rate' || typeof outcome.rate !== 'number'
      || !Number.isFinite(outcome.rate) || outcome.rate <= 0 || outcome.rate > 1) {
    const error = new TypeError(`action ${label} Blood Frenzy retaliation requires one explicit resolved rate in (0, 1] and no other rider outcomes`);
    error.code = 'STRATEGY_BLOOD_FRENZY_RETALIATION_OUTCOME_INVALID';
    throw error;
  }
  return true;
}

function attachRiderOutcomeFailureContext(error, roster, action, actor, target, phase) {
  if (!error || error.code !== 'STRATEGY_RIDER_OUTCOMES_INVALID') return;
  let actorIndex = -1;
  let targetIndex = -1;
  for (let index = 0; index < roster.length; index += 1) {
    if (roster[index] === actor) actorIndex = index;
    if (roster[index] === target) targetIndex = index;
  }
  const fields = [
    ['actionPhase', phase],
    ['actionSkill', typeof action.skill === 'string' ? action.skill : action.skill?.name],
    ['actorIndex', actorIndex],
    ['actorSide', actor.side],
    ['actorClass', actor.class],
    ['targetIndex', targetIndex]
  ];
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    if (field[1] === undefined || field[1] === null) continue;
    try {
      R824_OBJECT_DEFINE_PROPERTY(error, field[0], {
        value: field[1],
        enumerable: true,
        configurable: true,
        writable: true
      });
    } catch (_diagnosticFailure) {
      // Preserve the original typed Engine error if diagnostics cannot attach.
    }
  }
}

function validateActionPreview(roster, action, label = action.actionId || action.skill,
  { afterActionScenarioTransition = null } = {}) {
  if (afterActionScenarioTransition != null
      && typeof afterActionScenarioTransition !== 'function') {
    throw new TypeError('afterActionScenarioTransition must be a function or null');
  }
  const actor = findUnit(roster, action.actorId);
  const target = findUnit(roster, action.targetId);
  if (actor.slotVacant === true || target.slotVacant === true) {
    const error = new Error(`action ${label} cannot use a vacant initiative slot as actor or target`);
    error.code = 'STRATEGY_VACANT_SLOT_NOT_COMBATANT';
    throw error;
  }
  const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
  const hasBloodFrenzyRetaliation = validateBloodFrenzyRetaliationOutcome(action, label);
  const hasBlessedRecoveryCleanse = validateBlessedRecoveryCleanseOutcome(action, roster, label);
  const hasSpellbreakerCut = validateSpellbreakerCutOutcome({ ...action, actorClass: actor.class }, label);
  const skill = getSkill(skillName);
  if (skill.kind !== 'atk') throw new TypeError(`${skillName} is not an attack skill`);
  if (NON_KERNEL_ACTION_SKILLS.has(skillName)) {
    throw new TypeError(`${skillName} requires a separate native outcome/layer resolver`);
  }
  if (!classesForSkill(skillName).includes(actor.class)) {
    throw new TypeError(`${skillName} is not listed in ${actor.class}'s catalog skill kit`);
  }
  if (action.turnBonus != null && action.turnBonus !== 1) {
    throw new TypeError(`action ${label} turnBonus must be 1`);
  }
  const procConfig = validateProcConfig(action);
  const resourceTransition = validateResourceTransition(actor, action, skill, label);
  if (skillName === 'Aegis Intervention') {
    const outcomes = action.riderOutcomes;
    const aegis = outcomes && typeof outcomes === 'object' && !Array.isArray(outcomes) ? outcomes.aegisProtection : null;
    const recipientIds = aegis && Array.isArray(aegis.recipientIds) ? aegis.recipientIds.map(String) : [];
    if (actor.class !== 'Paladin' || !outcomes || typeof outcomes !== 'object' || Array.isArray(outcomes)
        || Object.keys(outcomes).some(key => !['aegisProtection', 'sacredOathShield'].includes(key))
        || !aegis || typeof aegis !== 'object' || Array.isArray(aegis)
        || Object.keys(aegis).sort().join('|') !== 'recipientIds'
        || recipientIds.length < 1 || recipientIds.length > 2
        || new Set(recipientIds).size !== recipientIds.length
        || !listAegisRecipientSets(roster, actor).some(ids => aegisRecipientSetKey(ids) === aegisRecipientSetKey(recipientIds))) {
      const error = new Error('Aegis Intervention requires a Paladin and one or two complete currently eligible recipient IDs');
      error.code = 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID';
      throw error;
    }
    if (outcomes.sacredOathShield != null) {
      const oath = outcomes.sacredOathShield;
      if (!oath || typeof oath !== 'object' || Array.isArray(oath)
          || Object.keys(oath).sort().join('|') !== 'recipientId'
          || String(oath.recipientId) !== String(actor.id)) {
        throw new TypeError('Aegis Sacred Oath co-grant must identify the Paladin actor exactly');
      }
    }
  } else if (skillName === 'Divine Barrier') {
    const outcomes = action.riderOutcomes;
    const barrier = outcomes && typeof outcomes === 'object' && !Array.isArray(outcomes) ? outcomes.divineBarrierShield : null;
    const keys = barrier && typeof barrier === 'object' && !Array.isArray(barrier) ? Object.keys(barrier).sort() : [];
    if (actor.class !== 'Saint' || !outcomes || typeof outcomes !== 'object' || Array.isArray(outcomes)
        || Object.keys(outcomes).length !== 1 || !Object.hasOwn(outcomes, 'divineBarrierShield')) {
      const error = new Error('Divine Barrier requires one explicit, caller-supplied recipient outcome for a Saint caster');
      error.code = 'STRATEGY_DIVINE_BARRIER_OUTCOME_UNRESOLVED';
      throw error;
    }
    if (roster.length === 2) {
      if (keys.join('|') !== 'recipientId' || String(barrier.recipientId) !== String(actor.id)) {
        throw new TypeError('1v1 Divine Barrier must explicitly name its Saint caster as recipient');
      }
    } else if (roster.length === 10) {
      const sideCounts = new Map();
      for (const unit of roster) sideCounts.set(String(unit.side), (sideCounts.get(String(unit.side)) || 0) + 1);
      const recipientIds = Array.isArray(barrier.recipientIds) ? barrier.recipientIds.map(String) : [];
      if (sideCounts.size !== 2 || [...sideCounts.values()].some(count => count !== 5)
          || keys.join('|') !== 'recipientIds' || recipientIds.length < 1 || recipientIds.length > 5
          || new Set(recipientIds).size !== recipientIds.length
          || recipientIds.some(id => !roster.some(unit => String(unit.id) === id
            && String(unit.side) === String(actor.side) && unit.alive === true && unit.hp > 0))) {
        throw new TypeError('5v5 Divine Barrier requires 1–5 unique, explicit living same-side recipient IDs in a complete 5v5 roster');
      }
    } else {
      throw new TypeError('Divine Barrier is bounded to complete 1v1 or 5v5 rosters');
    }
  } else if (skillName === 'Heaven Mercy') {
    const outcomes = action.riderOutcomes;
    const hm = outcomes && typeof outcomes === 'object' && !Array.isArray(outcomes) ? outcomes.heavenMercy : null;
    const sideCounts = new Map();
    for (const unit of roster) sideCounts.set(String(unit.side), (sideCounts.get(String(unit.side)) || 0) + 1);
    const rosterShapeValid = (roster.length === 2 && sideCounts.size === 2
      && [...sideCounts.values()].every(count => count === 1))
      || (roster.length === 10 && sideCounts.size === 2
        && [...sideCounts.values()].every(count => count === 5));
    const recipientRows = hm && Array.isArray(hm.recipientHeals) ? hm.recipientHeals : [];
    const recipientIds = recipientRows.map(row => String(row?.recipientId ?? ''));
    const recipientsValid = recipientRows.length <= 5
      && new Set(recipientIds).size === recipientIds.length
      && recipientRows.every(row => row && typeof row === 'object' && !Array.isArray(row)
        && Object.keys(row).sort().join('|') === 'appliedAmount|recipientId'
        && typeof row.recipientId === 'string' && row.recipientId.trim().length > 0
        && Number.isFinite(row.appliedAmount) && row.appliedAmount > 0
        && roster.some(unit => String(unit.id) === row.recipientId
          && String(unit.side) === String(actor.side) && unit.alive === true && unit.hp > 0));
    const soloRecipientValid = roster.length !== 2
      || (recipientRows.length === 1 && recipientIds[0] === String(actor.id));
    if (actor.class !== 'Saint' || !rosterShapeValid
        || !outcomes || typeof outcomes !== 'object' || Array.isArray(outcomes)
        || Object.keys(outcomes).sort().join('|') !== 'heavenMercy'
        || !hm || typeof hm !== 'object' || Array.isArray(hm)
        || Object.keys(hm).sort().join('|') !== 'casterHealApplied|recipientHeals'
        || !Number.isFinite(hm.casterHealApplied) || hm.casterHealApplied <= 0
        || !Array.isArray(hm.recipientHeals) || !recipientsValid || !soloRecipientValid) {
      const error = new Error('Heaven Mercy requires a Saint on a complete 1v1 or 5v5 roster and explicit applied heal outcomes for its caster and zero to five unique living same-side recipients');
      error.code = 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED';
      throw error;
    }
  } else if (skillName === 'Radiant Guard') {
    const outcomes = action.riderOutcomes;
    const reduction = outcomes && typeof outcomes === 'object' && !Array.isArray(outcomes) ? outcomes.radiantGuardReduction : null;
    const allowed = new Set(['radiantGuardReduction', 'radiantGuardShield', 'sacredOathShield']);
    if (actor.class !== 'Paladin' || !outcomes || typeof outcomes !== 'object' || Array.isArray(outcomes)
        || Object.keys(outcomes).some(key => !allowed.has(key)) || !reduction || typeof reduction !== 'object'
        || Array.isArray(reduction) || Object.keys(reduction).sort().join('|') !== 'recipientId|reductionPct'
        || String(reduction.recipientId) !== String(actor.id) || reduction.reductionPct !== 30) {
      const error = new Error('Radiant Guard requires a Paladin and an explicit self-recipient 30% reduction outcome');
      error.code = 'STRATEGY_RADIANT_GUARD_REDUCTION_OUTCOME_UNRESOLVED';
      throw error;
    }
    for (const key of ['radiantGuardShield', 'sacredOathShield']) {
      if (outcomes[key] != null) {
        const row = outcomes[key];
        if (!row || typeof row !== 'object' || Array.isArray(row)
            || Object.keys(row).sort().join('|') !== 'recipientId' || String(row.recipientId) !== String(actor.id)) {
          throw new TypeError(`${key} must explicitly identify the acting Paladin as its sole recipient`);
        }
      }
    }
  } else if (action.riderOutcomes != null && Object.keys(action.riderOutcomes).length
      && !hasBloodFrenzyRetaliation && !hasBlessedRecoveryCleanse && !hasSpellbreakerCut) {
    throw new TypeError(`action ${label} cannot include conditional riderOutcomes in this scope`);
  }
  if (action.modifiers != null && Object.keys(action.modifiers).length) {
    throw new TypeError(`action ${label} cannot include modifiers in this scope`);
  }
  const tokenTransition = validateSkillTokenTransition(actor, action, skill);
  let preview;
  try {
    preview = resolveDeterministicAttackPreview({
      attacker: actor,
      defender: target,
      skill: { name: skillName },
      turnBonus: 1,
      combatants: roster,
      procConfig,
      modifiers: {},
      resourceTransition: action.resourceTransition ?? null,
      riderOutcomes: action.riderOutcomes ?? {},
      eventKey: `preflight:${label}`
    });
  } catch (error) {
    attachRiderOutcomeFailureContext(error, roster, action, actor, target, 'candidate_preflight');
    throw error;
  }
  if (preview.result?.uncertainty?.length) {
    throw new Error(`${skillName} has unresolved deterministic uncertainty: ${preview.result.uncertainty.join(', ')}`);
  }
  if (afterActionScenarioTransition) {
    const transitionEvents = afterActionScenarioTransition(
      roster,
      preview.afterState.combatants,
      `preflight:${label}`
    );
    if (!Array.isArray(transitionEvents)) {
      throw new TypeError('afterActionScenarioTransition must return an event array');
    }
  }
  validateInitialRoster(preview.afterState.combatants);
  return { preview, tokenTransition };
}

const TARGET_MARK_RULES = Object.freeze({
  'Brand of Guilt': Object.freeze({ multiplier: 1.25, turns: 1, className: 'Inquisitor' }),
  'Death Mark': Object.freeze({ multiplier: 1.25, turns: 1, className: 'Assassin' }),
  Condemn: Object.freeze({ multiplier: 1.15, turns: 1, className: 'Inquisitor' })
});

function validateTargetMarks(unit, index) {
  const label = `combatants[${index}].targetMarks`;
  let targetMarksDescriptor;
  try {
    targetMarksDescriptor = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'targetMarks');
  } catch (_reflectionError) {
    throw new R824_TYPE_ERROR(`${label} descriptor could not be inspected`);
  }
  assertR824ValidationIntrinsicsIntact(index, 'targetMarks');
  if (!targetMarksDescriptor || !R824_OBJECT_HAS_OWN(targetMarksDescriptor, 'value')
      || targetMarksDescriptor.enumerable !== true) {
    throw new R824_TYPE_ERROR(`${label} must be an own enumerable data-property array`);
  }
  const targetMarks = targetMarksDescriptor.value;
  if (!R824_ARRAY_IS_ARRAY(targetMarks)) {
    throw new R824_TYPE_ERROR(`${label} must be an explicit array`);
  }
  let arrayPrototype;
  let lengthDescriptor;
  try {
    arrayPrototype = R824_OBJECT_GET_PROTOTYPE_OF(targetMarks);
    lengthDescriptor = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(targetMarks, 'length');
  } catch (_arrayReflectionError) {
    throw new R824_TYPE_ERROR(`${label} array descriptors could not be inspected`);
  }
  assertR824ValidationIntrinsicsIntact(index, 'targetMarks');
  if (arrayPrototype !== R824_ARRAY_PROTOTYPE
      || !lengthDescriptor || !R824_OBJECT_HAS_OWN(lengthDescriptor, 'value')
      || !R824_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 0 || lengthDescriptor.value > 128) {
    throw new R824_TYPE_ERROR(`${label} must be a bounded ordinary array`);
  }
  const length = lengthDescriptor.value;
  let arrayKeys;
  try {
    arrayKeys = R824_REFLECT_OWN_KEYS(targetMarks);
  } catch (_arrayKeysError) {
    throw new R824_TYPE_ERROR(`${label} keys could not be inspected`);
  }
  assertR824ValidationIntrinsicsIntact(index, 'targetMarks');
  if (arrayKeys.length !== length + 1) {
    throw new R824_TYPE_ERROR(`${label} must be dense with no extra own keys`);
  }
  for (let keyIndex = 0; keyIndex < arrayKeys.length; keyIndex += 1) {
    const key = arrayKeys[keyIndex];
    if (key === 'length') continue;
    let expectedIndex = false;
    if (typeof key === 'string') {
      for (let markIndex = 0; markIndex < length; markIndex += 1) {
        if (key === `${markIndex}`) expectedIndex = true;
      }
    }
    if (!expectedIndex) {
      throw new R824_TYPE_ERROR(`${label} must contain only dense numeric own keys`);
    }
  }

  const expectedKeys = ['applierId', 'multiplier', 'source', 'turns'];
  const validatedMarks = new R824_ARRAY_CONSTRUCTOR(length);
  for (let markIndex = 0; markIndex < length; markIndex += 1) {
    const markLabel = `${label}[${markIndex}]`;
    let markDescriptor;
    try {
      markDescriptor = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(targetMarks, markIndex);
    } catch (_markRowError) {
      throw new R824_TYPE_ERROR(`${markLabel} descriptor could not be inspected`);
    }
    assertR824ValidationIntrinsicsIntact(index, `targetMarks[${markIndex}]`);
    if (!markDescriptor || !R824_OBJECT_HAS_OWN(markDescriptor, 'value')
        || markDescriptor.enumerable !== true) {
      throw new R824_TYPE_ERROR(`${markLabel} must be an own enumerable data element`);
    }
    const mark = markDescriptor.value;
    if (!mark || typeof mark !== 'object' || R824_ARRAY_IS_ARRAY(mark)) {
      throw new R824_TYPE_ERROR(`${markLabel} must be an object`);
    }
    let markPrototype;
    let markKeys;
    try {
      markPrototype = R824_OBJECT_GET_PROTOTYPE_OF(mark);
      markKeys = R824_REFLECT_OWN_KEYS(mark);
    } catch (_markReflectionError) {
      throw new R824_TYPE_ERROR(`${markLabel} descriptors could not be inspected`);
    }
    assertR824ValidationIntrinsicsIntact(index, `targetMarks[${markIndex}]`);
    if ((markPrototype !== R824_OBJECT_PROTOTYPE && markPrototype !== null)
        || markKeys.length !== expectedKeys.length) {
      throw new R824_TYPE_ERROR(`${markLabel} must contain exactly applierId, multiplier, source, turns`);
    }
    for (let keyIndex = 0; keyIndex < markKeys.length; keyIndex += 1) {
      let recognized = false;
      for (let expectedIndex = 0; expectedIndex < expectedKeys.length; expectedIndex += 1) {
        if (typeof markKeys[keyIndex] === 'string'
            && markKeys[keyIndex] === expectedKeys[expectedIndex]) recognized = true;
      }
      if (!recognized) {
        throw new R824_TYPE_ERROR(`${markLabel} must contain exactly applierId, multiplier, source, turns`);
      }
    }

    const values = {};
    for (let fieldIndex = 0; fieldIndex < expectedKeys.length; fieldIndex += 1) {
      const field = expectedKeys[fieldIndex];
      let fieldDescriptor;
      try {
        fieldDescriptor = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(mark, field);
      } catch (_markFieldError) {
        throw new R824_TYPE_ERROR(`${markLabel}.${field} descriptor could not be inspected`);
      }
      assertR824ValidationIntrinsicsIntact(index, `targetMarks[${markIndex}].${field}`);
      if (!fieldDescriptor || !R824_OBJECT_HAS_OWN(fieldDescriptor, 'value')
          || fieldDescriptor.enumerable !== true) {
        throw new R824_TYPE_ERROR(`${markLabel}.${field} must be an own enumerable data property`);
      }
      values[field] = fieldDescriptor.value;
    }

    const source = values.source;
    if (typeof source !== 'string' || !R824_OBJECT_HAS_OWN(TARGET_MARK_RULES, source)) {
      throw new R824_TYPE_ERROR(`${markLabel}.source is outside the supported source-owned mark lifecycle`);
    }
    const rule = TARGET_MARK_RULES[source];
    const applierId = values.applierId;
    if (typeof applierId !== 'string' || applierId.length === 0) {
      throw new R824_TYPE_ERROR(`${markLabel}.applierId must be a nonempty string`);
    }
    if (values.multiplier !== rule.multiplier) {
      throw new R824_TYPE_ERROR(`${markLabel}.multiplier must equal the native ${source} value ${rule.multiplier}`);
    }
    if (values.turns !== rule.turns) {
      throw new R824_TYPE_ERROR(`${markLabel}.turns must equal the native next-applier-action lifetime ${rule.turns}`);
    }
    R824_OBJECT_DEFINE_PROPERTY(validatedMarks, markIndex, {
      value: { applierId, multiplier: values.multiplier, source, turns: values.turns },
      enumerable: true, configurable: true, writable: true
    });
  }
  return validatedMarks;
}

function validateRosterTargetMarkOwnership(roster, validatedTargetMarksByIndex = null) {
  const byId = new Map(roster.map(unit => [String(unit.id), unit]));
  for (let unitIndex = 0; unitIndex < roster.length; unitIndex += 1) {
    const marks = validatedTargetMarksByIndex
      ? validatedTargetMarksByIndex[unitIndex] : validateTargetMarks(roster[unitIndex], unitIndex);
    for (const mark of marks) {
      const applier = byId.get(String(mark.applierId));
      if (!applier) throw new R824_TYPE_ERROR(`target mark ${mark.source} references missing applier ${mark.applierId}`);
      const expected = TARGET_MARK_RULES[mark.source];
      if (applier.class !== expected.className) {
        throw new R824_TYPE_ERROR(`target mark ${mark.source} requires a ${expected.className} applier, got ${applier.class}`);
      }
      if (mark.source !== 'Condemn' && !classesForSkill(mark.source).includes(applier.class)) {
        throw new R824_TYPE_ERROR(`target mark ${mark.source} is not catalogued for applier class ${applier.class}`);
      }
    }
  }
}

function targetMarksByApplier(roster, applierId) {
  const marks = [];
  for (let unitIndex = 0; unitIndex < roster.length; unitIndex += 1) {
    const unit = roster[unitIndex];
    const targetMarks = validateTargetMarks(unit, unitIndex);
    for (const mark of targetMarks) {
      if (mark.applierId === String(applierId)) {
        R824_OBJECT_DEFINE_PROPERTY(marks, '' + marks.length, {
          value: { targetId: String(unit.id), mark: clone(mark) },
          enumerable: true,
          configurable: true,
          writable: true
        });
      }
    }
  }
  return marks;
}

function buildTargetMarkTransitions(beforeRoster, afterRoster, applierId) {
  // The native resolver consumes every mark owned by this actor after its
  // action, then installs any mark produced by that same action. Keep both
  // sides explicit even when the same mark is refreshed on the same target.
  return {
    applierId: String(applierId),
    consumed: targetMarksByApplier(beforeRoster, applierId),
    applied: targetMarksByApplier(afterRoster, applierId)
  };
}

const FROSTFIRE_SOURCE_FIELD_STATES = new Set([
  'absent', 'empty_array', 'nonempty_array', 'inherited', 'accessor',
  'undefined', 'null', 'empty_string', 'nonempty_string',
  'non_finite_number', 'number_zero', 'number_positive', 'number_negative',
  'boolean_true', 'boolean_false', 'empty_object', 'nonempty_object', 'malformed_type',
  'uninspectable'
]);

function validateFrostfireSourceFieldState(unit, index) {
  const field = 'frostfireEffectsFieldState';
  let descriptor;
  try {
    descriptor = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
  } catch (_reflectionError) {
    throw new R824_TYPE_ERROR(`combatants[${index}].${field} could not be inspected`);
  }
  if (!descriptor) {
    let prototype;
    try {
      prototype = R824_OBJECT_GET_PROTOTYPE_OF(unit);
    } catch (_prototypeError) {
      throw new R824_TYPE_ERROR(`combatants[${index}].${field} prototype could not be inspected`);
    }
    const seen = new R824_SET_CONSTRUCTOR();
    R824_REFLECT_APPLY(R824_SET_ADD, seen, [unit]);
    let depth = 0;
    while (prototype !== null) {
      if (R824_REFLECT_APPLY(R824_SET_HAS, seen, [prototype]) || depth >= 128) {
        throw new R824_TYPE_ERROR(`combatants[${index}].${field} prototype chain is not inspectable`);
      }
      R824_REFLECT_APPLY(R824_SET_ADD, seen, [prototype]);
      depth += 1;
      let inherited;
      try {
        inherited = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, field);
      } catch (_inheritedError) {
        throw new R824_TYPE_ERROR(`combatants[${index}].${field} inherited descriptor could not be inspected`);
      }
      if (inherited) {
        throw new R824_TYPE_ERROR(`combatants[${index}].${field} must be an own enumerable data property`);
      }
      try {
        prototype = R824_OBJECT_GET_PROTOTYPE_OF(prototype);
      } catch (_nextPrototypeError) {
        throw new R824_TYPE_ERROR(`combatants[${index}].${field} prototype chain is not inspectable`);
      }
    }
    assertR824ValidationIntrinsicsIntact(index, field);
    return null;
  }
  if (!R824_OBJECT_HAS_OWN(descriptor, 'value') || descriptor.enumerable !== true) {
    throw new R824_TYPE_ERROR(`combatants[${index}].${field} must be an own enumerable data property`);
  }
  if (typeof descriptor.value !== 'string'
      || !R824_REFLECT_APPLY(R824_SET_HAS, FROSTFIRE_SOURCE_FIELD_STATES, [descriptor.value])) {
    throw new R824_TYPE_ERROR(`combatants[${index}].${field} is not a recognized R244 source state`);
  }
  assertR824ValidationIntrinsicsIntact(index, field);
  return descriptor.value;
}

function r824SameOwnPropertyDescriptor(current, expected) {
  if (!current || !expected
      || current.enumerable !== expected.enumerable
      || current.configurable !== expected.configurable) return false;
  const currentIsData = R824_OBJECT_HAS_OWN(current, 'value');
  const expectedIsData = R824_OBJECT_HAS_OWN(expected, 'value');
  if (currentIsData !== expectedIsData) return false;
  if (currentIsData) {
    return current.value === expected.value && current.writable === expected.writable;
  }
  return current.get === expected.get && current.set === expected.set;
}

function r824IntrinsicSurfaceIntact(snapshot) {
  const observedKeys = R824_REFLECT_OWN_KEYS(snapshot.target);
  if (snapshot.ignoreArrayIndexProperties) {
    // Baseline setter-only slots are allowed only while their exact own
    // descriptors remain intact; the later-added setter exception must not
    // also become a way to remove or replace a pre-existing intrinsic slot.
    for (let index = 0; index < snapshot.ignoredIndexKeys.length; index += 1) {
      const key = snapshot.ignoredIndexKeys[index];
      let descriptor;
      try {
        descriptor = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(snapshot.target, key);
      } catch (_descriptorError) {
        return false;
      }
      if (!r824SameOwnPropertyDescriptor(descriptor, snapshot.ignoredIndexDescriptors[index])) {
        return false;
      }
    }
  }
  let expectedArrayLength = null;
  if (snapshot.ignoreArrayIndexProperties) {
    // Array.prototype is itself an Array exotic object. Installing a
    // permitted setter-only numeric property necessarily raises its own
    // length to index + 1. Allow only that mechanically implied length change;
    // direct/unrelated length mutation remains an integrity failure.
    for (let index = 0; index < snapshot.keys.length; index += 1) {
      if (snapshot.keys[index] !== 'length') continue;
      const lengthDescriptor = snapshot.descriptors[index];
      if (!lengthDescriptor
          || !R824_OBJECT_HAS_OWN(lengthDescriptor, 'value')
          || !R824_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
          || lengthDescriptor.value < 0) return false;
      expectedArrayLength = lengthDescriptor.value;
      break;
    }
    if (expectedArrayLength === null) return false;
    for (let index = 0; index < observedKeys.length; index += 1) {
      const key = observedKeys[index];
      if (!r824IsCanonicalArrayIndexKey(key)
          || !r824IsSafeArrayIndexSetter(snapshot.target, key)) continue;
      const impliedLength = R824_NUMBER_CONSTRUCTOR(key) + 1;
      if (impliedLength > expectedArrayLength) expectedArrayLength = impliedLength;
    }
  }

  let snapshotIndex = 0;
  for (let index = 0; index < observedKeys.length; index += 1) {
    const key = observedKeys[index];
    if (snapshot.ignoreArrayIndexProperties && r824IsCanonicalArrayIndexKey(key)
        && r824IsSafeArrayIndexSetter(snapshot.target, key)) continue;
    if (snapshotIndex >= snapshot.keys.length || key !== snapshot.keys[snapshotIndex]) return false;
    const descriptor = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(snapshot.target, key);
    const expectedDescriptor = snapshot.descriptors[snapshotIndex];
    if (snapshot.ignoreArrayIndexProperties && key === 'length') {
      if (!descriptor || !R824_OBJECT_HAS_OWN(descriptor, 'value')
          || descriptor.value !== expectedArrayLength
          || descriptor.enumerable !== expectedDescriptor.enumerable
          || descriptor.configurable !== expectedDescriptor.configurable
          || descriptor.writable !== expectedDescriptor.writable) return false;
    } else if (!r824SameOwnPropertyDescriptor(descriptor, expectedDescriptor)) {
      return false;
    }
    snapshotIndex += 1;
  }
  return snapshotIndex === snapshot.keys.length;
}

function r824ValidationIntrinsicsIntact() {
  return R824_GLOBAL_THIS.Object === R824_OBJECT_CONSTRUCTOR
    && R824_GLOBAL_THIS.Array === R824_ARRAY_CONSTRUCTOR
    && R824_GLOBAL_THIS.Number === R824_NUMBER_CONSTRUCTOR
    && R824_GLOBAL_THIS.Reflect === R824_REFLECT_CONSTRUCTOR
    && R824_GLOBAL_THIS.Set === R824_SET_CONSTRUCTOR
    && R824_GLOBAL_THIS.Map === R824_MAP_CONSTRUCTOR
    && R824_GLOBAL_THIS.TypeError === R824_TYPE_ERROR
    && R824_OBJECT_CONSTRUCTOR.defineProperty === R824_OBJECT_DEFINE_PROPERTY
    && R824_OBJECT_CONSTRUCTOR.prototype === R824_OBJECT_PROTOTYPE
    && R824_OBJECT_PROTOTYPE.hasOwnProperty === R824_OBJECT_PROTOTYPE_HAS_OWN_PROPERTY
    && R824_OBJECT_CONSTRUCTOR.keys === R824_OBJECT_KEYS
    && R824_OBJECT_CONSTRUCTOR.entries === R824_OBJECT_ENTRIES
    && R824_OBJECT_CONSTRUCTOR.getOwnPropertyDescriptor === R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR
    && R824_OBJECT_CONSTRUCTOR.getPrototypeOf === R824_OBJECT_GET_PROTOTYPE_OF
    && R824_OBJECT_CONSTRUCTOR.hasOwn === R824_OBJECT_HAS_OWN
    && R824_ARRAY_CONSTRUCTOR.isArray === R824_ARRAY_IS_ARRAY
    && R824_ARRAY_CONSTRUCTOR.prototype.sort === R824_ARRAY_SORT
    && R824_SET_CONSTRUCTOR.prototype.has === R824_SET_HAS
    && R824_SET_CONSTRUCTOR.prototype.add === R824_SET_ADD
    && R824_REFLECT_CONSTRUCTOR.apply === R824_REFLECT_APPLY
    && R824_REFLECT_CONSTRUCTOR.ownKeys === R824_REFLECT_OWN_KEYS
    && R824_ARRAY_CONSTRUCTOR.prototype === R824_ARRAY_PROTOTYPE
    && R824_MAP_CONSTRUCTOR.prototype === R824_MAP_PROTOTYPE
    && r824SameOwnPropertyDescriptor(
      R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(R824_GLOBAL_THIS, 'Map'),
      R824_MAP_GLOBAL_DESCRIPTOR
    )
    && r824IntrinsicSurfaceIntact(R824_ARRAY_PROTOTYPE_SURFACE)
    && r824IntrinsicSurfaceIntact(R824_MAP_PROTOTYPE_SURFACE)
    && R824_NUMBER_CONSTRUCTOR.isFinite === R824_NUMBER_IS_FINITE
    && R824_NUMBER_CONSTRUCTOR.isInteger === R824_NUMBER_IS_INTEGER
    && R824_NUMBER_CONSTRUCTOR.isSafeInteger === R824_NUMBER_IS_SAFE_INTEGER;
}

function assertR824ValidationIntrinsicsIntact(index, field) {
  if (!r824ValidationIntrinsicsIntact()) {
    throw new R824_TYPE_ERROR(`combatants[${index}].${field} changed validation intrinsics`);
  }
}

function validateOptionalOwnBooleanField(unit, index, field) {
  let descriptor;
  try {
    descriptor = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
  } catch (_reflectionError) {
    throw new R824_TYPE_ERROR(`combatants[${index}].${field} could not be inspected`);
  }
  if (!descriptor) {
    let prototype;
    try {
      prototype = R824_OBJECT_GET_PROTOTYPE_OF(unit);
    } catch (_prototypeError) {
      throw new R824_TYPE_ERROR(`combatants[${index}].${field} prototype could not be inspected`);
    }
    const seen = new R824_SET_CONSTRUCTOR();
    R824_REFLECT_APPLY(R824_SET_ADD, seen, [unit]);
    let depth = 0;
    while (prototype !== null) {
      if (R824_REFLECT_APPLY(R824_SET_HAS, seen, [prototype]) || depth >= 128) {
        throw new R824_TYPE_ERROR(`combatants[${index}].${field} prototype chain is not inspectable`);
      }
      R824_REFLECT_APPLY(R824_SET_ADD, seen, [prototype]);
      depth += 1;
      let inherited;
      try {
        inherited = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, field);
      } catch (_inheritedError) {
        throw new R824_TYPE_ERROR(`combatants[${index}].${field} inherited descriptor could not be inspected`);
      }
      if (inherited) {
        throw new R824_TYPE_ERROR(`combatants[${index}].${field} must not be inherited`);
      }
      try {
        prototype = R824_OBJECT_GET_PROTOTYPE_OF(prototype);
      } catch (_nextPrototypeError) {
        throw new R824_TYPE_ERROR(`combatants[${index}].${field} prototype chain is not inspectable`);
      }
    }
    assertR824ValidationIntrinsicsIntact(index, field);
    return;
  }
  if (!R824_OBJECT_HAS_OWN(descriptor, 'value')
      || descriptor.enumerable !== true || typeof descriptor.value !== 'boolean') {
    throw new R824_TYPE_ERROR(`combatants[${index}].${field} must be an own enumerable boolean data property`);
  }
  assertR824ValidationIntrinsicsIntact(index, field);
}

function r824HasOwnUnitField(unit, index, field) {
  const present = R824_OBJECT_HAS_OWN(unit, field);
  assertR824ValidationIntrinsicsIntact(index, field);
  return present;
}

function validateOptionalOwnNonNegativeSafeIntegerField(unit, index, field) {
  let descriptor;
  try {
    descriptor = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
  } catch (_reflectionError) {
    throw new R824_TYPE_ERROR('combatants[' + index + '].' + field + ' could not be inspected');
  }
  if (!descriptor) {
    let prototype;
    try {
      prototype = R824_OBJECT_GET_PROTOTYPE_OF(unit);
    } catch (_prototypeError) {
      throw new R824_TYPE_ERROR('combatants[' + index + '].' + field + ' prototype could not be inspected');
    }
    const seen = new R824_SET_CONSTRUCTOR();
    R824_REFLECT_APPLY(R824_SET_ADD, seen, [unit]);
    let depth = 0;
    while (prototype !== null) {
      if (R824_REFLECT_APPLY(R824_SET_HAS, seen, [prototype]) || depth >= 128) {
        throw new R824_TYPE_ERROR('combatants[' + index + '].' + field + ' prototype chain is not inspectable');
      }
      R824_REFLECT_APPLY(R824_SET_ADD, seen, [prototype]);
      depth += 1;
      let inherited;
      try {
        inherited = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, field);
      } catch (_inheritedError) {
        throw new R824_TYPE_ERROR('combatants[' + index + '].' + field + ' inherited descriptor could not be inspected');
      }
      if (inherited) {
        throw new R824_TYPE_ERROR('combatants[' + index + '].' + field + ' must not be inherited');
      }
      try {
        prototype = R824_OBJECT_GET_PROTOTYPE_OF(prototype);
      } catch (_nextPrototypeError) {
        throw new R824_TYPE_ERROR('combatants[' + index + '].' + field + ' prototype chain is not inspectable');
      }
    }
    assertR824ValidationIntrinsicsIntact(index, field);
    return;
  }
  if (!R824_OBJECT_HAS_OWN(descriptor, 'value')
      || descriptor.enumerable !== true
      || !R824_NUMBER_IS_SAFE_INTEGER(descriptor.value)
      || descriptor.value < 0) {
    throw new R824_TYPE_ERROR(
      'combatants[' + index + '].' + field + ' must be an own enumerable nonnegative safe-integer data property'
    );
  }
  assertR824ValidationIntrinsicsIntact(index, field);
}

function validateOptionalOwnNonNegativeFiniteNumberField(unit, index, field) {
  let descriptor;
  try {
    descriptor = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
  } catch (_reflectionError) {
    throw new R824_TYPE_ERROR('combatants[' + index + '].' + field + ' could not be inspected');
  }
  if (!descriptor) {
    let prototype;
    try {
      prototype = R824_OBJECT_GET_PROTOTYPE_OF(unit);
    } catch (_prototypeError) {
      throw new R824_TYPE_ERROR('combatants[' + index + '].' + field + ' prototype could not be inspected');
    }
    const seen = new R824_SET_CONSTRUCTOR();
    R824_REFLECT_APPLY(R824_SET_ADD, seen, [unit]);
    let depth = 0;
    while (prototype !== null) {
      if (R824_REFLECT_APPLY(R824_SET_HAS, seen, [prototype]) || depth >= 128) {
        throw new R824_TYPE_ERROR('combatants[' + index + '].' + field + ' prototype chain is not inspectable');
      }
      R824_REFLECT_APPLY(R824_SET_ADD, seen, [prototype]);
      depth += 1;
      let inherited;
      try {
        inherited = R824_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, field);
      } catch (_inheritedError) {
        throw new R824_TYPE_ERROR('combatants[' + index + '].' + field + ' inherited descriptor could not be inspected');
      }
      if (inherited) {
        throw new R824_TYPE_ERROR('combatants[' + index + '].' + field + ' must not be inherited');
      }
      try {
        prototype = R824_OBJECT_GET_PROTOTYPE_OF(prototype);
      } catch (_nextPrototypeError) {
        throw new R824_TYPE_ERROR('combatants[' + index + '].' + field + ' prototype chain is not inspectable');
      }
    }
    assertR824ValidationIntrinsicsIntact(index, field);
    return;
  }
  if (!R824_OBJECT_HAS_OWN(descriptor, 'value')
      || descriptor.enumerable !== true
      || !R824_NUMBER_IS_FINITE(descriptor.value)
      || descriptor.value < 0) {
    throw new R824_TYPE_ERROR(
      'combatants[' + index + '].' + field + ' must be an own enumerable nonnegative finite-number data property'
    );
  }
  assertR824ValidationIntrinsicsIntact(index, field);
}

function validateCombatant(unit, index) {
  if (!unit || typeof unit !== 'object' || R824_ARRAY_IS_ARRAY(unit)) {
    throw new R824_TYPE_ERROR(`combatants[${index}] must be an object`);
  }
  // Inspect optional fields before enumerating caller-owned keys. Proxy
  // descriptor traps may mutate same-realm intrinsics; this path uses the
  // module-captured reflection, collection and error constructors above.
  validateOptionalOwnBooleanField(unit, index, 'exploitTrait');
  validateOptionalOwnNonNegativeSafeIntegerField(unit, index, 'debuffCount');
  validateOptionalOwnNonNegativeFiniteNumberField(unit, index, 'petDefenseRaw');
  const ownKeys = R824_OBJECT_KEYS(unit);
  assertR824ValidationIntrinsicsIntact(index, 'exploitTrait');
  const unknownFields = [];
  for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
    if (!R824_REFLECT_APPLY(R824_SET_HAS, ALLOWED_UNIT_FIELDS, [ownKeys[keyIndex]])) {
      unknownFields.push(ownKeys[keyIndex]);
    }
  }
  if (unknownFields.length) {
    R824_REFLECT_APPLY(R824_ARRAY_SORT, unknownFields, []);
    throw new R824_TYPE_ERROR(`combatants[${index}] contains unsupported state fields: ${unknownFields.join(', ')}`);
  }
  const missing = [];
  for (let fieldIndex = 0; fieldIndex < REQUIRED_UNIT_FIELDS.length; fieldIndex += 1) {
    if (!r824HasOwnUnitField(unit, index, REQUIRED_UNIT_FIELDS[fieldIndex])) missing.push(REQUIRED_UNIT_FIELDS[fieldIndex]);
  }
  if (missing.length) throw new R824_TYPE_ERROR(`combatants[${index}] missing deterministic fields: ${missing.join(', ')}`);
  for (const field of REQUIRED_UNIT_FIELDS) {
    if (field === 'id' || field === 'side' || field === 'class') {
      requireText(String(unit[field] ?? ''), `combatants[${index}].${field}`);
    } else if (typeof unit[field] !== 'number' || !R824_NUMBER_IS_FINITE(unit[field])) {
      throw new R824_TYPE_ERROR(`combatants[${index}].${field} must be finite`);
    }
  }
  if (!R824_REFLECT_APPLY(R824_SET_HAS, SIDES, [unit.side])) throw new R824_TYPE_ERROR(`combatants[${index}].side must be ally or enemy`);
  if (r824HasOwnUnitField(unit, index, 'position') && (!R824_NUMBER_IS_INTEGER(unit.position) || unit.position < 1 || unit.position > 5)) {
    throw new R824_TYPE_ERROR(`combatants[${index}].position must be an integer from 1 through 5`);
  }
  if (r824HasOwnUnitField(unit, index, 'slotVacant') && typeof unit.slotVacant !== 'boolean') {
    throw new R824_TYPE_ERROR(`combatants[${index}].slotVacant must be an explicit boolean when supplied`);
  }
  if (unit.class === 'Saint' && typeof unit.miracleThreadUsed !== 'boolean') {
    throw new R824_TYPE_ERROR(`combatants[${index}].miracleThreadUsed must be explicit for Saint state`);
  }
  if (typeof unit.alive !== 'boolean' || unit.alive !== (unit.hp > 0)) {
    throw new R824_TYPE_ERROR(`combatants[${index}] has inconsistent alive/HP state`);
  }
  if (unit.maxHP <= 0 || unit.hp < 0 || unit.hp > unit.maxHP || unit.shield < 0) {
    throw new R824_TYPE_ERROR(`combatants[${index}] has invalid HP or shield state`);
  }
  if (r824HasOwnUnitField(unit, index, 'damageTakenMultiplier')
      && (typeof unit.damageTakenMultiplier !== 'number' || !R824_NUMBER_IS_FINITE(unit.damageTakenMultiplier)
        || unit.damageTakenMultiplier <= 0)) {
    throw new R824_TYPE_ERROR(`combatants[${index}].damageTakenMultiplier must be finite and positive when supplied`);
  }
  for (const field of STATUS_COUNTER_FIELDS) {
    requireInteger(unit[field], `combatants[${index}].${field}`);
    if (unit[field] > 20) throw new R824_TYPE_ERROR(`combatants[${index}].${field} exceeds the bounded status clock (20)`);
  }
  if (r824HasOwnUnitField(unit, index, 'poisoned')) {
    if (typeof unit.poisoned !== 'boolean') {
      throw new R824_TYPE_ERROR(`combatants[${index}].poisoned must be an own boolean projection`);
    }
    if ((unit.poisonTurns > 0) !== unit.poisoned) {
      throw new R824_TYPE_ERROR(`combatants[${index}] has inconsistent poisonTurns/poisoned state`);
    }
  }
  for (const field of EMPTY_COLLECTION_FIELDS) {
    if (!R824_ARRAY_IS_ARRAY(unit[field]) || unit[field].length !== 0) {
      throw new R824_TYPE_ERROR(`combatants[${index}].${field} must be an explicit empty array in the bounded lifecycle scope`);
    }
  }
  const validatedTargetMarks = validateTargetMarks(unit, index);
  if (!R824_ARRAY_IS_ARRAY(unit.frostfireEffects) || unit.frostfireEffects.length > 1) {
    throw new R824_TYPE_ERROR(`combatants[${index}].frostfireEffects must be an explicit array with at most one target-scoped effect`);
  }
  // This is provenance about the observed R244 input, not the simulator's
  // current Frostfire ledger. A mechanics hypothesis may add, remove or vary
  // the simulated ledger while retaining the original source-knownness label.
  // Validate the sidecar's own-data shape and enum, but never gate simulated
  // effect state or candidate legality on the captured source label.
  validateFrostfireSourceFieldState(unit, index);
  for (const [effectIndex, effect] of unit.frostfireEffects.entries()) {
    if (!effect || typeof effect !== 'object' || R824_ARRAY_IS_ARRAY(effect)
        || !R824_NUMBER_IS_SAFE_INTEGER(effect.remainingDamage) || effect.remainingDamage < 0
        || !R824_NUMBER_IS_SAFE_INTEGER(effect.turnsRemaining) || effect.turnsRemaining < 0
        || !R824_NUMBER_IS_SAFE_INTEGER(effect.totalDamage) || effect.totalDamage < effect.remainingDamage
        || !R824_NUMBER_IS_SAFE_INTEGER(effect.turns) || effect.turns < 1 || effect.turns > 20
        || effect.turnsRemaining > effect.turns) {
      throw new R824_TYPE_ERROR(`combatants[${index}].frostfireEffects[${effectIndex}] is not a complete deterministic status ledger`);
    }
  }
  if (unit.burnTurns > 0 && unit.burnDamagePenaltyActive !== true) {
    throw new R824_TYPE_ERROR(`combatants[${index}] active Burn must carry its explicit outgoing penalty flag`);
  }
  if (unit.burnTurns === 0 && unit.burnActionPending === true && unit.burnDamagePenaltyActive !== true) {
    throw new R824_TYPE_ERROR(`combatants[${index}] pending final-Burn action penalty lacks its active penalty flag`);
  }
  validateLifecycleSupportState(unit, index);
  validateTauntState(unit, `combatants[${index}]`);
  for (const field of ['critChance', 'retaliationCritChance', 'evadeChance']) {
    if (typeof unit[field] !== 'number' || !R824_NUMBER_IS_FINITE(unit[field]) || unit[field] < 0 || unit[field] > 1) {
      throw new R824_TYPE_ERROR(`combatants[${index}].${field} must be an explicit probability in [0,1]`);
    }
  }
  for (const field of ['critMultiplier', 'retaliationCritMultiplier']) {
    if (typeof unit[field] !== 'number' || !R824_NUMBER_IS_FINITE(unit[field]) || unit[field] < 1) {
      throw new R824_TYPE_ERROR(`combatants[${index}].${field} must be an explicit multiplier >= 1`);
    }
  }
  const resourceState = readAdvancedResource(unit);
  if (!R824_NUMBER_IS_FINITE(resourceState.value) || resourceState.value < 0 || resourceState.value > resourceState.max) {
    throw new R824_TYPE_ERROR(`combatants[${index}] has invalid advanced-resource state`);
  }
  if ((unit.advancedResourceName != null || unit.advanced_resource_name != null)
      && String(unit.advancedResourceName ?? unit.advanced_resource_name).trim() === '') {
    throw new R824_TYPE_ERROR(`combatants[${index}] advanced-resource name cannot be blank`);
  }
  const hasTokens = r824HasOwnUnitField(unit, index, 'tokens');
  const hasTokensMax = r824HasOwnUnitField(unit, index, 'tokensMax');
  if (hasTokens !== hasTokensMax) throw new R824_TYPE_ERROR(`combatants[${index}] must provide tokens and tokensMax together`);
  if (hasTokens && (!R824_NUMBER_IS_SAFE_INTEGER(unit.tokens) || !R824_NUMBER_IS_SAFE_INTEGER(unit.tokensMax)
      || unit.tokensMax <= 0 || unit.tokens < 0 || unit.tokens > unit.tokensMax)) {
    throw new R824_TYPE_ERROR(`combatants[${index}] has invalid token state`);
  }
  if (unit.slotVacant === true) {
    const exact = {
      id: vacantSlotId(unit.side, unit.position), class: 'Warrior', maxHP: 1, hp: 0, alive: false,
      shield: 0, resource: 0, resourceMax: 100, attackCore: 0, attackEquipment: 0,
      petAttackContribution: 0, defenseCore: 0, defenseEquipment: 0, petDefenseContribution: 0,
      petDefenseRaw: 0, critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
      retaliationCritMultiplier: 1, evadeChance: 0, poisonTurns: 0, bleedStacks: 0, bleedTurns: 0,
      burnTurns: 0, stunTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false,
      tokens: 0, tokensMax: 1, chaosMarks: 0, chaosRecoveryTurns: 0, chaosRecoveryRate: 0,
      witchHuntEnabled: false, witchMarks: 0, miracleThreadHealCut: 0, oathShieldCooldown: 0,
      manaShieldTurns: 0, reviveShieldAmount: 0, reviveShieldTurns: 0, partyArmorPenTurns: 0,
      partyArmorPenBuff: 0, armorPenBuff: 0, partyArmorPenSkipNextOwnerEnd: false,
      partyArmorPenApplierId: null, miracleThreadUsed: false,
      tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null
    };
    const exactFields = R824_OBJECT_KEYS(exact);
    for (let exactIndex = 0; exactIndex < exactFields.length; exactIndex += 1) {
      const field = exactFields[exactIndex];
      const expected = exact[field];
      if (unit[field] !== expected) {
        throw new R824_TYPE_ERROR(`vacant slot ${unit.id}.${field} must equal canonical inert value ${String(expected)}`);
      }
    }
    if (validatedTargetMarks.length !== 0) {
      throw new R824_TYPE_ERROR(`vacant slot ${unit.id}.targetMarks must be an empty array`);
    }
    for (const field of ['effects', 'frostfireEffects', 'meteorQueue', 'chaosRecoveryChains',
      'blackSkyRainQueue', 'aegisProtections']) {
      if (!R824_ARRAY_IS_ARRAY(unit[field]) || unit[field].length !== 0) {
        throw new R824_TYPE_ERROR(`vacant slot ${unit.id}.${field} must be an empty array`);
      }
    }
    for (const field of SHIELD_LAYER_FIELDS) {
      if (unit[field] !== null) throw new R824_TYPE_ERROR(`vacant slot ${unit.id}.${field} must be null`);
    }
    if (r824HasOwnUnitField(unit, index, 'position') === false || unit.id !== vacantSlotId(unit.side, unit.position)) {
      throw new R824_TYPE_ERROR(`vacant slot ${unit.id} must use its reserved side/position identity`);
    }
    const alternateResourceFields = [
      'advancedResource', 'advanced_resource', 'advancedResourceMax',
      'advanced_resource_max', 'advancedResourceName', 'advanced_resource_name', 'resource_max'
    ];
    const vacancyOwnKeys = R824_OBJECT_KEYS(unit);
    assertR824ValidationIntrinsicsIntact(index, 'slotVacant');
    let hasAlternateResourceField = false;
    for (let keyIndex = 0; keyIndex < vacancyOwnKeys.length && !hasAlternateResourceField; keyIndex += 1) {
      for (let fieldIndex = 0; fieldIndex < alternateResourceFields.length; fieldIndex += 1) {
        if (vacancyOwnKeys[keyIndex] === alternateResourceFields[fieldIndex]) {
          hasAlternateResourceField = true;
          break;
        }
      }
    }
    if (hasAlternateResourceField) {
      throw new R824_TYPE_ERROR(`vacant slot ${unit.id} cannot carry alternate advanced-resource fields`);
    }
  } else if (String(unit.id).startsWith('__veyra_vacant_slot__:')) {
    throw new R824_TYPE_ERROR(`reserved vacant-slot ID ${unit.id} requires slotVacant=true`);
  }
  return validatedTargetMarks;
}

function validateRosterPartyArmorPenOwnership(roster) {
  const byId = new Map(roster.map(unit => [String(unit.id), unit]));
  for (const unit of roster) {
    const applierId = unit.partyArmorPenApplierId == null ? null : String(unit.partyArmorPenApplierId);
    if (Number(unit.partyArmorPenTurns) > 0) {
      if (!applierId) {
        throw new R824_TYPE_ERROR(`combatant ${unit.id} active party armor penetration requires an explicit source applierId`);
      }
      const applier = byId.get(applierId);
      if (!applier || String(applier.side) !== String(unit.side)) {
        throw new R824_TYPE_ERROR(`combatant ${unit.id} party armor penetration applier must exist on the same side`);
      }
      if (unit.partyArmorPenSkipNextOwnerEnd === true && applierId !== String(unit.id)) {
        throw new R824_TYPE_ERROR(`combatant ${unit.id} may skip its application owner-end only when it is the applier`);
      }
    } else if (applierId != null) {
      throw new R824_TYPE_ERROR(`combatant ${unit.id} has stale partyArmorPenApplierId without an active partyArmorPenTurns clock`);
    }
  }
}

function validateInitialRoster(roster) {
  if (!Array.isArray(roster) || roster.length < 2) throw new TypeError('initialState must contain at least two combatants');
  const ids = new Set();
  const sides = new Set();
  const validatedTargetMarksByIndex = new R824_ARRAY_CONSTRUCTOR(roster.length);
  roster.forEach((unit, index) => {
    const validatedTargetMarks = validateCombatant(unit, index);
    R824_OBJECT_DEFINE_PROPERTY(validatedTargetMarksByIndex, index, {
      value: validatedTargetMarks, enumerable: true, configurable: true, writable: true
    });
    const id = String(unit.id);
    if (ids.has(id)) throw new TypeError(`duplicate combatant ID ${id}`);
    ids.add(id);
    sides.add(unit.side);
  });
  if (sides.size !== 2 || !sides.has('ally') || !sides.has('enemy')) {
    throw new TypeError('initialState must contain both ally and enemy sides');
  }
  const vacancies = roster.filter(unit => unit.slotVacant === true);
  if (vacancies.length) {
    if (roster.length !== 10) throw new TypeError('a vacancy-normalized battle must contain exactly ten initiative positions');
    for (const side of ['ally', 'enemy']) {
      const sideRows = roster.filter(unit => unit.side === side);
      if (sideRows.length !== 5) throw new TypeError(`vacancy-normalized ${side} roster must contain five positions`);
      const positions = sideRows.map(unit => unit.position).sort((a, b) => a - b);
      if (positions.join('|') !== '1|2|3|4|5') throw new TypeError(`vacancy-normalized ${side} roster must occupy positions 1 through 5 exactly once`);
    }
    if (roster.some(unit => !Number.isInteger(unit.position) || unit.position < 1 || unit.position > 5)) {
      throw new TypeError('every combatant in a vacancy-normalized battle requires a position from 1 through 5');
    }
  }
  roster.forEach((unit, index) => validateTimedModifierEffects(unit, index, ids));
  validateRosterEffectOwnership(roster);
  validateRosterPartyArmorPenOwnership(roster);
  validateRosterTargetMarkOwnership(roster, validatedTargetMarksByIndex);
  validateRosterAegisProtectionOwnership(roster);
  validateRosterOwnerQueueOwnership(roster);
  return roster;
}

function readR267OwnData(value, field, label, optional = false) {
  const arrayIndexOrLength = Array.isArray(value)
    && (field === 'length' || /^(0|[1-9][0-9]*)$/.test(field));
  if (!value || typeof value !== 'object'
      || (Array.isArray(value) && !arrayIndexOrLength)) {
    throw new TypeError(`${label} must be an object or a descriptor-addressable array index`);
  }
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(value, field);
  } catch (_) {
    throw new TypeError(`${label}.${field} descriptor is unreadable`);
  }
  if (!descriptor) {
    if (optional) return undefined;
    throw new TypeError(`${label}.${field} must be an own data property`);
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    throw new TypeError(`${label}.${field} must not be accessor-backed`);
  }
  return descriptor.value;
}

function readR267ArrayOwnData(value, field, label) {
  let isArray = false;
  try {
    isArray = Array.isArray(value);
  } catch (_) {
    throw new TypeError(`${label} must be a safely inspectable array`);
  }
  if (!isArray) throw new TypeError(`${label} must be an array`);
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(value, String(field));
  } catch (_) {
    throw new TypeError(`${label}[${field}] descriptor is unreadable`);
  }
  if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
      || (String(field) !== 'length' && descriptor.enumerable !== true)) {
    throw new TypeError(`${label}[${field}] must be an own enumerable data element`);
  }
  return descriptor.value;
}

function validateR267ScenarioEngineTransitions(scenario, scenarioIndex) {
  const transitions = readR267OwnData(scenario, 'engineTransitions',
    `scenarios[${scenarioIndex}]`, true);
  if (transitions == null) return [];
  if (!Array.isArray(transitions)) {
    throw new TypeError(`scenarios[${scenarioIndex}].engineTransitions must be an array`);
  }
  if (transitions.length && scenario.hypothesisOnly !== true) {
    throw new TypeError(`scenarios[${scenarioIndex}] Engine transitions require a hypothesis-only scenario`);
  }
  const traceRows = Array.isArray(scenario.hypothesisTrace) ? scenario.hypothesisTrace : [];
  const seen = new Set();
  for (const [transitionIndex, row] of transitions.entries()) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new TypeError(`scenarios[${scenarioIndex}].engineTransitions[${transitionIndex}] must be an object`);
    }
    let descriptors;
    try {
      descriptors = Object.getOwnPropertyDescriptors(row);
    } catch (_) {
      throw new TypeError(`scenarios[${scenarioIndex}] Engine transition descriptors are unreadable`);
    }
    const expectedKeys = [
      'applierIds', 'assumption', 'evidenceClass', 'evidenceRefs', 'hypothesisGroupId',
      'hypothesisOptionId', 'mechanic', 'schema', 'transition'
    ];
    const keys = Reflect.ownKeys(descriptors);
    if (keys.length !== expectedKeys.length || keys.some(key => typeof key !== 'string')
        || expectedKeys.some(key => !Object.prototype.hasOwnProperty.call(descriptors, key)
          || !Object.prototype.hasOwnProperty.call(descriptors[key], 'value'))) {
      throw new TypeError(`scenarios[${scenarioIndex}] Engine transition requires the exact own-data contract`);
    }
    const values = Object.fromEntries(expectedKeys.map(key => [key, descriptors[key].value]));
    if (values.schema !== R267_SCENARIO_ENGINE_TRANSITION_SCHEMA
        || values.mechanic !== 'Judgment Seal'
        || !['preserve_applier_action_clock_after_death', 'expire_on_applier_death'].includes(values.transition)
        || !Array.isArray(values.applierIds) || values.applierIds.length === 0
        || values.applierIds.some(id => typeof id !== 'string' || !id.trim())
        || new Set(values.applierIds).size !== values.applierIds.length
        || values.evidenceClass !== 'simulator_assumption'
        || typeof values.assumption !== 'string' || !values.assumption.trim()
        || typeof values.hypothesisGroupId !== 'string' || !values.hypothesisGroupId.trim()
        || typeof values.hypothesisOptionId !== 'string' || !values.hypothesisOptionId.trim()
        || !Array.isArray(values.evidenceRefs) || values.evidenceRefs.length === 0
        || values.evidenceRefs.some(ref => typeof ref !== 'string' || !ref.trim())
        || new Set(values.evidenceRefs).size !== values.evidenceRefs.length) {
      throw new TypeError(`scenarios[${scenarioIndex}] contains an unsupported or malformed Engine transition`);
    }
    const key = `${values.mechanic}:${values.transition}:${values.hypothesisGroupId}:${values.hypothesisOptionId}`;
    if (seen.has(key)) throw new TypeError(`scenarios[${scenarioIndex}] duplicates Engine transition ${key}`);
    seen.add(key);
    const trace = traceRows.find(item => item
      && item.groupId === values.hypothesisGroupId
      && item.optionId === values.hypothesisOptionId);
    if (!trace || trace.assumption !== values.assumption
        || trace.evidenceClass !== values.evidenceClass
        || JSON.stringify(trace.evidenceRefs) !== JSON.stringify(values.evidenceRefs)
        || !Array.isArray(trace.engineTransitions)
        || !trace.engineTransitions.some(item => item
          && item.schema === values.schema
          && item.mechanic === values.mechanic
          && item.transition === values.transition)) {
      throw new TypeError(`scenarios[${scenarioIndex}] Engine transition is not bound to its hypothesis trace`);
    }

    const observedApplierIds = new Set();
    for (const [unitIndex, unit] of scenario.initialState.entries()) {
      const effects = readR267OwnData(unit, 'effects',
        `scenarios[${scenarioIndex}].initialState[${unitIndex}]`, true);
      if (effects == null) continue;
      if (!Array.isArray(effects)) {
        throw new TypeError(`scenarios[${scenarioIndex}] initial effects must be an array`);
      }
      const length = readR267OwnData(effects, 'length', 'scenario effects');
      if (!Number.isSafeInteger(length) || length < 0) {
        throw new TypeError(`scenarios[${scenarioIndex}] effects length is malformed`);
      }
      for (let effectIndex = 0; effectIndex < length; effectIndex += 1) {
        const effect = readR267OwnData(effects, String(effectIndex), 'scenario effects');
        const source = readR267OwnData(effect, 'source', 'scenario effect', true);
        if (source !== 'Judgment Seal') continue;
        const keyName = readR267OwnData(effect, 'key', 'Judgment Seal effect', true);
        const applierId = readR267OwnData(effect, 'applierId', 'Judgment Seal effect', true);
        const turns = readR267OwnData(effect, 'turns', 'Judgment Seal effect', true);
        if (keyName !== 'damage_taken' || applierId == null) continue;
        if (!Number.isSafeInteger(turns) || turns < 1) {
          throw new TypeError(`scenarios[${scenarioIndex}] Judgment Seal expiry rule requires a positive safe-integer effect clock`);
        }
        const applier = scenario.initialState.find(candidate =>
          String(readR267OwnData(candidate, 'id', 'scenario roster unit')) === String(applierId));
        if (applier && readR267OwnData(applier, 'alive', 'Judgment Seal applier') === true
            && Number.isFinite(readR267OwnData(applier, 'hp', 'Judgment Seal applier'))
            && readR267OwnData(applier, 'hp', 'Judgment Seal applier') > 0) {
          observedApplierIds.add(String(applierId));
        }
      }
    }
    const expectedApplierIds = [...observedApplierIds].sort();
    if (!expectedApplierIds.length
        || values.applierIds.slice().sort().join('|') !== expectedApplierIds.join('|')) {
      throw new TypeError(`scenarios[${scenarioIndex}] Judgment Seal transition applier IDs must match the common starting-state effects`);
    }
  }
  return transitions;
}

function validateScenario(scenario, index) {
  if (!scenario || typeof scenario !== 'object' || Array.isArray(scenario)) throw new TypeError(`scenarios[${index}] must be an object`);
  requireText(scenario.scenarioId, `scenarios[${index}].scenarioId`);
  requireText(scenario.sourceMatchId, `scenarios[${index}].sourceMatchId`);
  requireInteger(scenario.sourceMatchStartedAtMs, `scenarios[${index}].sourceMatchStartedAtMs`);
  requireInteger(scenario.sourceMatchFinalAtMs, `scenarios[${index}].sourceMatchFinalAtMs`);
  requireInteger(scenario.scenarioStartedAtMs, `scenarios[${index}].scenarioStartedAtMs`);
  requireInteger(scenario.randomSeed, `scenarios[${index}].randomSeed`);
  if (scenario.sourceMatchFinalAtMs < scenario.sourceMatchStartedAtMs
      || scenario.scenarioStartedAtMs < scenario.sourceMatchStartedAtMs
      || scenario.scenarioStartedAtMs > scenario.sourceMatchFinalAtMs) {
    throw new RangeError(`scenarios[${index}] timestamps are inconsistent`);
  }
  if (typeof scenario.syntheticOnly !== 'boolean') throw new TypeError(`scenarios[${index}].syntheticOnly must be explicit boolean`);
  const manaShieldResidualExpiryPolicy = scenario.manaShieldResidualExpiryPolicy ?? null;
  if (manaShieldResidualExpiryPolicy !== null
      && manaShieldResidualExpiryPolicy !== 'discard_residual'
      && manaShieldResidualExpiryPolicy !== 'retain_as_generic_shield') {
    throw new TypeError(
      `scenarios[${index}].manaShieldResidualExpiryPolicy must be discard_residual, retain_as_generic_shield, or null`
    );
  }
  if (manaShieldResidualExpiryPolicy !== null && scenario.syntheticOnly !== true) {
    throw new TypeError(
      `scenarios[${index}].manaShieldResidualExpiryPolicy hypotheses are allowed only for syntheticOnly scenarios`
    );
  }
  if (scenario.syntheticOnly === false) {
    requireText(scenario.sourceEvidenceRef, `scenarios[${index}].sourceEvidenceRef`);
    requireText(scenario.initialStateEvidenceRef, `scenarios[${index}].initialStateEvidenceRef`);
    if (typeof scenario.sourceEvidenceSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(scenario.sourceEvidenceSha256)) {
      throw new TypeError(`scenarios[${index}].sourceEvidenceSha256 must be a 64-character SHA-256 digest for non-synthetic input`);
    }
  }
  validateInitialRoster(scenario.initialState);
  const ids = new Set(scenario.initialState.map(unit => String(unit.id)));
  if (!Array.isArray(scenario.initiativeOrder) || scenario.initiativeOrder.length !== ids.size
      || new Set(scenario.initiativeOrder.map(String)).size !== ids.size
      || scenario.initiativeOrder.some(id => !ids.has(String(id)))) {
    throw new TypeError(`scenarios[${index}].initiativeOrder must contain every combatant exactly once`);
  }
  if (!ids.has(String(scenario.initialActorId))) throw new TypeError(`scenarios[${index}].initialActorId is not in the roster`);
  validateR267ScenarioEngineTransitions(scenario, index);
  return scenario;
}

function nextLivingActor(roster, initiativeOrder, lastActorId, initialActorId) {
  let startIndex;
  if (lastActorId == null) startIndex = initiativeOrder.indexOf(String(initialActorId)) - 1;
  else startIndex = initiativeOrder.indexOf(String(lastActorId));
  if (startIndex < -1) throw new RangeError(`actor ${lastActorId ?? initialActorId} is not in initiativeOrder`);
  for (let offset = 1; offset <= initiativeOrder.length; offset += 1) {
    const id = String(initiativeOrder[(startIndex + offset) % initiativeOrder.length]);
    const unit = findUnit(roster, id);
    if (unit.alive && unit.hp > 0) return id;
  }
  return null;
}

function settleActionTokenTransition(afterState, beforeRoster, action) {
  const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
  const skill = getSkill(skillName);
  if (skill.cost === 0) return null;
  const beforeActor = findUnit(beforeRoster, action.actorId);
  const afterActor = findUnit(afterState, action.actorId);
  const ledger = validateSkillTokenTransition(beforeActor, action, skill);
  const beforeTokens = beforeActor.tokens;
  const afterCost = beforeTokens - ledger.cost;
  const expectedAtSettlement = ledger.costPhase === 'before_action' ? afterCost : beforeTokens;
  if (afterActor.tokens !== expectedAtSettlement) {
    throw new Error(`${skillName} attack resolver token balance does not match ${ledger.costPhase}: expected ${expectedAtSettlement}, got ${afterActor.tokens}`);
  }
  // before_action was debited on the isolated execution roster before the
  // attack resolver. after_action is debited only after the resolver returns.
  if (ledger.costPhase === 'after_action') afterActor.tokens -= ledger.cost;
  const balanceBeforeGain = afterActor.tokens;
  const gainAllowed = !ledger.gainOnlyIfActorAlive || afterActor.alive === true;
  const requestedGain = gainAllowed ? ledger.gain : 0;
  const unclamped = balanceBeforeGain + requestedGain;
  const finalTokens = Math.min(ledger.max, unclamped);
  afterActor.tokens = finalTokens;
  if (afterActor.tokensMax !== ledger.max) throw new Error(`${skillName} token maximum changed for ${afterActor.id}`);
  return {
    before: beforeTokens,
    cost: ledger.cost,
    costPhase: ledger.costPhase,
    gainPhase: ledger.gainPhase,
    afterCost,
    requestedGain: ledger.gain,
    gainAllowed,
    gainOnlyIfActorAlive: ledger.gainOnlyIfActorAlive,
    appliedGain: finalTokens - afterCost,
    overflow: Math.max(0, unclamped - ledger.max),
    after: finalTokens,
    max: ledger.max,
    costEvidence: getSkill(skillName).costEvidence,
    transitionEvidence: action.tokenTransitionEvidence
  };
}

function validateActionSet(roster, actorId, provided, {
  afterActionScenarioTransition = null,
  allowExplicitNativeEmptySet = false
} = {}) {
  if (typeof allowExplicitNativeEmptySet !== 'boolean') {
    throw new TypeError('allowExplicitNativeEmptySet must be Boolean');
  }
  // This opt-in is supplied only by the R824 consumer after the Native
  // provider result has crossed its detached own-data snapshot boundary.
  // The only accepted proof is the hidden NativeActionCatalog sidecar carried
  // by that exact issued candidate array; caller-supplied coverage metadata
  // cannot authorize an empty root.
  let nativeEmptyMetadata = null;
  if (allowExplicitNativeEmptySet === true
      && provided && typeof provided === 'object' && !Array.isArray(provided)) {
    const coverageDescriptor = Object.getOwnPropertyDescriptor(provided, 'coverage');
    if (coverageDescriptor
        && Object.prototype.hasOwnProperty.call(coverageDescriptor, 'value')
        && coverageDescriptor.value && typeof coverageDescriptor.value === 'object'
        && !Array.isArray(coverageDescriptor.value)) {
      const nativeMetadataDescriptor = Object.getOwnPropertyDescriptor(
        coverageDescriptor.value, 'nativeDecisionMetadata'
      );
      if (nativeMetadataDescriptor
          && Object.prototype.hasOwnProperty.call(nativeMetadataDescriptor, 'value')) {
        nativeEmptyMetadata = nativeMetadataDescriptor.value;
      }
    }
  }
  const nativeEmptyMetadataShapeValid = allowExplicitNativeEmptySet === true
    && nativeEmptyMetadata != null
    && typeof nativeEmptyMetadata === 'object'
    && !Array.isArray(nativeEmptyMetadata)
    && nativeEmptyMetadata.actorId === actorId
    && nativeEmptyMetadata.providerCallbackBindingEchoRequired === true
    && typeof nativeEmptyMetadata.decisionKey === 'string'
    && nativeEmptyMetadata.decisionKey.length > 0
    && nativeEmptyMetadata.decisionBinding?.decisionKey === nativeEmptyMetadata.decisionKey
    && nativeEmptyMetadata.runtimeInventory?.mode === 'decision_bound_runtime_inventory'
    && nativeEmptyMetadata.runtimeInventory?.evidence?.complete === true
    && nativeEmptyMetadata.runtimeInventory?.evidence?.actorId === actorId
    && nativeEmptyMetadata.runtimeInventory?.evidence?.decisionKey === nativeEmptyMetadata.decisionKey
    && Array.isArray(nativeEmptyMetadata.runtimeInventory?.skillNames)
    && nativeEmptyMetadata.runtimeInventory.skillNames.length > 0
    && Array.isArray(nativeEmptyMetadata.skillDispositionReport)
    && nativeEmptyMetadata.skillDispositionReport.length > 0;
  const explicitNativeEmptySet = nativeEmptyMetadataShapeValid
    && Array.isArray(provided?.actions) && provided.actions.length === 0;
  if (afterActionScenarioTransition != null
      && typeof afterActionScenarioTransition !== 'function') {
    throw new TypeError('afterActionScenarioTransition must be a function or null');
  }
  if (!provided || typeof provided !== 'object' || Array.isArray(provided)
      || provided.complete !== true || typeof provided.evidence !== 'string' || !provided.evidence.trim()
      || !Array.isArray(provided.actions)
      || (provided.actions.length === 0 && !explicitNativeEmptySet)
      || !provided.coverage || typeof provided.coverage !== 'object') {
    const error = new TypeError(`legalActionsProvider must return { complete:true, evidence, coverage, actions } for ${actorId}`);
    error.code = 'COUNTERFACTUAL_LEGAL_ACTION_SET_INCOMPLETE';
    throw error;
  }
  const actor = findUnit(roster, actorId);
  if (actor.slotVacant === true) {
    const error = new Error(`vacant initiative slot ${actorId} cannot become a scheduled actor`);
    error.code = 'STRATEGY_VACANT_SLOT_NOT_COMBATANT';
    throw error;
  }
  const rosterIds = roster.map(row => String(row.id)).sort();
  const evaluated = Array.isArray(provided.coverage.evaluatedUnitIds)
    ? provided.coverage.evaluatedUnitIds.map(String).sort() : [];
  if (evaluated.length !== rosterIds.length || evaluated.some((id, i) => id !== rosterIds[i])) {
    throw new TypeError(`legal action coverage for ${actorId} must evaluate every roster member exactly once`);
  }
  const eligible = Array.isArray(provided.coverage.eligibleTargetIds)
    ? provided.coverage.eligibleTargetIds.map(String) : [];
  if (new Set(eligible).size !== eligible.length) throw new TypeError(`eligibleTargetIds for ${actorId} contains duplicates`);
  for (const id of eligible) {
    const target = findUnit(roster, id);
    if (!target.alive || target.hp <= 0 || target.side === actor.side) {
      throw new TypeError(`eligibleTargetIds for ${actorId} must contain only living opposing units`);
    }
  }
  const excluded = Array.isArray(provided.coverage.excludedUnits) ? provided.coverage.excludedUnits : [];
  const excludedIds = excluded.map(row => String(row?.unitId ?? ''));
  if (new Set(excludedIds).size !== excludedIds.length) throw new TypeError(`excludedUnits for ${actorId} contains duplicates`);
  const partition = [...eligible, ...excludedIds].sort();
  if (partition.length !== rosterIds.length || partition.some((id, i) => id !== rosterIds[i])) {
    throw new TypeError(`target coverage for ${actorId} must partition the roster into eligible and excluded units`);
  }
  for (const row of excluded) {
    if (!row || typeof row.reason !== 'string' || !row.reason.trim()
        || typeof row.evidence !== 'string' || !row.evidence.trim()) {
      throw new TypeError(`every excluded unit for ${actorId} requires reason and evidence`);
    }
    const excludedUnit = findUnit(roster, row.unitId);
    if (excludedUnit.slotVacant === true && row.reason !== 'vacant_slot') {
      throw new TypeError(`vacant initiative slot ${row.unitId} must be excluded with reason=vacant_slot`);
    }
    if (excludedUnit.slotVacant !== true && row.reason === 'vacant_slot') {
      throw new TypeError(`real combatant ${row.unitId} cannot be excluded as a vacant slot`);
    }
  }
  const declaredSkillNames = provided.coverage.declaredSkillNames;
  const skillNames = provided.coverage.skillNames;
  const excludedSkills = provided.coverage.excludedSkills;
  const expectedCatalogSkills = listCatalogAttackSkills(actor.class);
  if (!Array.isArray(declaredSkillNames) || declaredSkillNames.length === 0
      || declaredSkillNames.some(name => typeof name !== 'string')
      || new Set(declaredSkillNames).size !== declaredSkillNames.length
      || declaredSkillNames.slice().sort().join('|') !== expectedCatalogSkills.join('|')) {
    throw new TypeError(`coverage.declaredSkillNames for ${actorId} must equal the full catalog attack-skill set for ${actor.class}`);
  }
  if (!Array.isArray(skillNames)
      || skillNames.some(name => typeof name !== 'string' || !declaredSkillNames.includes(name))
      || new Set(skillNames).size !== skillNames.length || !Array.isArray(excludedSkills)) {
    throw new TypeError(`coverage.skillNames/excludedSkills for ${actorId} must partition the declared catalog skills`);
  }
  const excludedSkillNames = excludedSkills.map(row => String(row?.skillName ?? ''));
  if (new Set(excludedSkillNames).size !== excludedSkillNames.length
      || [...skillNames, ...excludedSkillNames].sort().join('|') !== declaredSkillNames.slice().sort().join('|')) {
    throw new TypeError(`coverage skill partition for ${actorId} must account for every catalog skill exactly once`);
  }
  for (const row of excludedSkills) {
    if (!row || typeof row.reason !== 'string' || !row.reason.trim()
        || typeof row.evidence !== 'string' || !row.evidence.trim()) {
      throw new TypeError(`every excluded skill for ${actorId} requires reason and evidence`);
    }
  }
  const unresolvedSkills = provided.coverage.unresolvedSkills ?? [];
  const unresolvedNativeActions = provided.coverage.unresolvedNativeActions ?? [];
  if (!Array.isArray(unresolvedSkills)) {
    throw new TypeError(`coverage.unresolvedSkills for ${actorId} must be an array when supplied`);
  }
  if (!Array.isArray(unresolvedNativeActions)) {
    throw new TypeError(`coverage.unresolvedNativeActions for ${actorId} must be an array when supplied`);
  }
  const unresolvedNames = unresolvedSkills.map(row => String(row?.skillName ?? ''));
  if (new Set(unresolvedNames).size !== unresolvedNames.length) {
    throw new TypeError(`coverage.unresolvedSkills for ${actorId} contains duplicate skill names`);
  }
  for (const row of unresolvedSkills) {
    if (!row || row.status !== 'unresolved' || !declaredSkillNames.includes(row.skillName)
        || !excludedSkillNames.includes(row.skillName)
        || typeof row.reason !== 'string' || !row.reason.trim()
        || typeof row.evidence !== 'string' || !row.evidence.trim()) {
      throw new TypeError(`coverage.unresolvedSkills for ${actorId} contains an invalid or unaccounted skill disposition`);
    }
    const excludedRow = excludedSkills.find(item => String(item.skillName) === String(row.skillName));
    if (row.reasonCode === 'unknown_availability_gate') {
      if (!Array.isArray(row.unresolvedGates) || row.unresolvedGates.length === 0
          || new Set(row.unresolvedGates).size !== row.unresolvedGates.length
          || row.unresolvedGates.some(name => !['cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
            'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'].includes(name))
          || excludedRow?.status !== 'unresolved' || excludedRow?.reasonCode !== row.reasonCode
          || JSON.stringify(excludedRow.unresolvedGates) !== JSON.stringify(row.unresolvedGates)) {
        throw new TypeError(`unresolved skill ${row.skillName} does not match its unknown-availability exclusion`);
      }
    } else if (row.reasonCode === 'target_set_input_unknown') {
      if (row.kind !== 'atk' || row.targetSetProbe !== true || row.targetCandidateCount !== 0
          || row.targetCandidateCountKnown !== false
          || !Array.isArray(row.unresolvedInputs) || row.unresolvedInputs.length === 0
          || new Set(row.unresolvedInputs).size !== row.unresolvedInputs.length
          || row.unresolvedInputs.some(value => typeof value !== 'string' || !value.trim())
          || excludedRow?.status !== 'unresolved' || excludedRow?.reasonCode !== row.reasonCode
          || excludedRow?.kind !== row.kind || excludedRow?.targetSetProbe !== true
          || excludedRow?.targetCandidateCountKnown !== false
          || JSON.stringify(excludedRow.unresolvedInputs) !== JSON.stringify(row.unresolvedInputs)) {
        throw new TypeError(`unresolved target enumeration for attack skill ${row.skillName} is malformed or unaccounted`);
      }
    } else if (row.reasonCode === 'action_envelope_input_unknown') {
      const canonicalKind = (() => { try { return getSkill(row.skillName).kind; } catch (_) { return null; } })();
      const coverage = row.targetCoverage;
      const envelopeRows = row.envelopeRejections;
      const rosterIds = roster.map(unit => String(unit.id)).sort();
      const evaluatedIds = Array.isArray(coverage?.evaluatedUnitIds) ? coverage.evaluatedUnitIds.map(String).sort() : [];
      const eligibleIds = Array.isArray(coverage?.eligibleUnitIds) ? coverage.eligibleUnitIds.map(String) : [];
      const excludedIds = Array.isArray(coverage?.excludedUnits) ? coverage.excludedUnits.map(item => String(item?.unitId ?? '')).sort() : [];
      const inputUnion = new Set();
      let rejectionRowsValid = Array.isArray(envelopeRows) && envelopeRows.length > 0;
      for (const item of (Array.isArray(envelopeRows) ? envelopeRows : [])) {
        if (!item || item.reasonCode !== 'action_envelope_input_unknown'
            || !Array.isArray(item.unresolvedInputs) || item.unresolvedInputs.length === 0
            || new Set(item.unresolvedInputs).size !== item.unresolvedInputs.length
            || item.unresolvedInputs.some(value => typeof value !== 'string' || !value.trim())
            || typeof item.evidence !== 'string' || !item.evidence.trim()) {
          rejectionRowsValid = false; break;
        }
        if (item.targetId != null && !eligibleIds.includes(String(item.targetId))) { rejectionRowsValid = false; break; }
        if (Array.isArray(item.targetIds) && item.targetIds.some(id => !eligibleIds.includes(String(id)))) { rejectionRowsValid = false; break; }
        for (const value of item.unresolvedInputs) inputUnion.add(value);
      }
      const allowedHealInputs = new Set(['eventTimeHealMultiplier', 'healMultiplierCompleteness',
        'healMultiplierStagePrePoison', 'healMultiplierSourceEvidence', 'healMultiplier',
        'healMultiplierComplete', 'healMultiplierStage']);
      const healInputsValid = row.skillName !== 'Heal' || row.unresolvedInputs.every(value => allowedHealInputs.has(value));
      if (!['atk', 'heal', 'revive', 'support'].includes(row.kind) || canonicalKind !== row.kind
          || !Array.isArray(row.unresolvedInputs) || row.unresolvedInputs.length === 0
          || new Set(row.unresolvedInputs).size !== row.unresolvedInputs.length
          || row.unresolvedInputs.some(value => typeof value !== 'string' || !value.trim())
          || !Number.isSafeInteger(row.targetCandidateCount) || row.targetCandidateCount < 1
          || !coverage || evaluatedIds.join('|') !== rosterIds.join('|')
          || new Set(eligibleIds).size !== eligibleIds.length
          || [...eligibleIds, ...excludedIds].sort().join('|') !== rosterIds.join('|')
          || (Array.isArray(coverage.excludedUnits) && coverage.excludedUnits.some(item =>
            !item || typeof item.reason !== 'string' || !item.reason.trim()
            || typeof item.evidence !== 'string' || !item.evidence.trim()))
          || !rejectionRowsValid || [...inputUnion].sort().join('|') !== row.unresolvedInputs.slice().sort().join('|')
          || !healInputsValid
          || (row.kind === 'atk' && row.targetCandidateCount !== eligibleIds.length)
          || (row.skillName === 'Heal' && row.targetCandidateCount !== eligibleIds.length)
          || excludedRow?.status !== 'unresolved' || excludedRow?.reasonCode !== row.reasonCode
          || excludedRow?.kind !== row.kind || excludedRow?.targetCandidateCount !== row.targetCandidateCount
          || JSON.stringify(excludedRow.unresolvedInputs) !== JSON.stringify(row.unresolvedInputs)
          || JSON.stringify(excludedRow.envelopeRejections) !== JSON.stringify(row.envelopeRejections)) {
        throw new TypeError(`unresolved action envelope for ${row.skillName} is malformed or unaccounted`);
      }
    } else {
      throw new TypeError(`coverage.unresolvedSkills for ${actorId} has unsupported reasonCode ${row.reasonCode}`);
    }
  }
  const unresolvedSet = new Set(unresolvedNames);
  for (const row of excludedSkills) {
    if (row?.status === 'unresolved' && !unresolvedSet.has(String(row.skillName))) {
      throw new TypeError(`excluded skill ${row.skillName} is unresolved but absent from coverage.unresolvedSkills`);
    }
  }
  const hasUnresolvedSkills = unresolvedSkills.length > 0;
  const hasUnresolvedNativeActions = unresolvedNativeActions.length > 0;
  const expectedPartialCompleteness = hasUnresolvedSkills && hasUnresolvedNativeActions
    ? 'known_candidates_with_unresolved_skill_and_native_action_exclusions'
    : hasUnresolvedSkills ? 'known_candidates_with_unresolved_skill_exclusions'
      : hasUnresolvedNativeActions ? 'known_candidates_with_unresolved_native_action_exclusions' : 'complete';
  if ((hasUnresolvedSkills || hasUnresolvedNativeActions)
      && (provided.coverage.trainingEligible === true || provided.coverage.winProbabilityEligible === true
        || provided.coverage.actionSetCompleteness !== expectedPartialCompleteness)) {
    throw new TypeError(`partial unknown-availability action set for ${actorId} cannot be training/WPR eligible or labeled complete`);
  }
  if (!hasUnresolvedSkills && !hasUnresolvedNativeActions && provided.coverage.actionSetCompleteness != null
      && provided.coverage.actionSetCompleteness !== 'complete') {
    throw new TypeError(`actionSetCompleteness for ${actorId} must be complete when no unresolved skills or native actions remain`);
  }
  if (!skillNames.length && !(provided.coverage.nativeActionNames || []).length
      && !explicitNativeEmptySet) {
    throw new TypeError(`coverage.skillNames/nativeActionNames for ${actorId} has no currently available supported action`);
  }

  const nativeActionNames = provided.coverage.nativeActionNames || [];
  const excludedNativeActions = provided.coverage.excludedNativeActions || [];
  if (!Array.isArray(nativeActionNames) || !Array.isArray(excludedNativeActions)) {
    throw new TypeError(`coverage.nativeActionNames/excludedNativeActions for ${actorId} must be arrays`);
  }
  const declaredNativeActionNames = provided.coverage.declaredNativeActionNames || listCatalogNativeActionSkills(actor.class);
  const expectedNativeActionNames = listCatalogNativeActionSkills(actor.class);
  if (!Array.isArray(declaredNativeActionNames)
      || declaredNativeActionNames.slice().sort().join('|') !== expectedNativeActionNames.join('|')) {
    throw new TypeError(`coverage.declaredNativeActionNames for ${actorId} must equal the complete canonical non-attack skill kit`);
  }
  const excludedNativeNames = excludedNativeActions.map(row => String(row?.skillName ?? ''));
  const unresolvedNativeNames = unresolvedNativeActions.map(row => String(row?.skillName ?? ''));
  if (new Set(unresolvedNativeNames).size !== unresolvedNativeNames.length) {
    throw new TypeError(`coverage.unresolvedNativeActions for ${actorId} contains duplicate skill names`);
  }
  for (const row of unresolvedNativeActions) {
    if (!row || row.status !== 'unresolved' || !declaredNativeActionNames.includes(row.skillName)
        || !excludedNativeNames.includes(row.skillName)
        || typeof row.reason !== 'string' || !row.reason.trim()
        || typeof row.evidence !== 'string' || !row.evidence.trim()) {
      throw new TypeError(`coverage.unresolvedNativeActions for ${actorId} contains an invalid or unaccounted native-action disposition`);
    }
    const excludedRow = excludedNativeActions.find(item => String(item.skillName) === String(row.skillName));
    if (row.reasonCode === 'unknown_availability_gate') {
      if (!Array.isArray(row.unresolvedGates) || row.unresolvedGates.length === 0
          || new Set(row.unresolvedGates).size !== row.unresolvedGates.length
          || row.unresolvedGates.some(name => !['cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
            'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'].includes(name))
          || excludedRow?.status !== 'unresolved' || excludedRow?.reasonCode !== row.reasonCode
          || JSON.stringify(excludedRow.unresolvedGates) !== JSON.stringify(row.unresolvedGates)) {
        throw new TypeError(`unresolved native action ${row.skillName} does not match its unknown-availability exclusion`);
      }
    } else if (row.reasonCode === 'action_envelope_input_unknown') {
      const healInputs = ['eventTimeHealMultiplier', 'healMultiplierCompleteness',
        'healMultiplierStagePrePoison', 'healMultiplierSourceEvidence',
        'healMultiplier', 'healMultiplierComplete', 'healMultiplierStage'];
      const coverage = row.targetCoverage;
      const rejections = row.envelopeRejections;
      const unresolvedRows = Array.isArray(rejections) ? rejections.filter(item =>
        item?.reasonCode === 'action_envelope_input_unknown' || item?.reasonCode === 'heal_multiplier_incomplete') : [];
      if (typeof row.skillName !== 'string' || !row.skillName.trim()
          || !Array.isArray(row.unresolvedInputs) || row.unresolvedInputs.length === 0
          || new Set(row.unresolvedInputs).size !== row.unresolvedInputs.length
          || row.unresolvedInputs.some(name => typeof name !== 'string' || !name.trim())
          || (row.skillName === 'Heal' && row.unresolvedInputs.some(name => !healInputs.includes(name)))
          || !Number.isSafeInteger(row.targetCandidateCount) || row.targetCandidateCount < 1
          || !Array.isArray(rejections) || !coverage || !Array.isArray(coverage.evaluatedUnitIds)
          || !Array.isArray(coverage.eligibleUnitIds) || !Array.isArray(coverage.excludedUnits)
          || !unresolvedRows.length) {
        throw new TypeError(`unresolved action-envelope disposition for ${actorId}:${row.skillName} is malformed`);
      }
      const rosterIds = roster.map(unit => String(unit.id)).sort();
      const evaluated = coverage.evaluatedUnitIds.map(String).sort();
      const eligible = coverage.eligibleUnitIds.map(String);
      const excludedIds = coverage.excludedUnits.map(item => String(item?.unitId ?? '')).sort();
      const uniqueEligible = new Set(eligible);
      const uniqueExcluded = new Set(excludedIds);
      const expectedHealEligible = roster.filter(unit => unit.slotVacant !== true
        && String(unit.side) === String(actor.side) && unit.alive === true && Number(unit.hp) > 0)
        .map(unit => String(unit.id)).sort();
      if (evaluated.join('|') !== rosterIds.join('|')
          || [...eligible, ...excludedIds].sort().join('|') !== rosterIds.join('|')
          || uniqueEligible.size !== eligible.length || uniqueExcluded.size !== excludedIds.length
          || coverage.excludedUnits.some(item => !item || !String(item.reason || '').trim() || !String(item.evidence || '').trim())
          || (row.skillName === 'Heal' && (eligible.slice().sort().join('|') !== expectedHealEligible.join('|')
            || row.targetCandidateCount !== eligible.length))) {
        throw new TypeError(`unresolved action-envelope target coverage for ${actorId}:${row.skillName} is not a complete roster partition`);
      }
      const inputUnion = new Set();
      for (const item of rejections) {
        if (item?.reasonCode === 'action_envelope_unaffordable') continue;
        if (!['action_envelope_input_unknown', 'heal_multiplier_incomplete'].includes(item?.reasonCode)
            || !Array.isArray(item.unresolvedInputs) || item.unresolvedInputs.length === 0
            || new Set(item.unresolvedInputs).size !== item.unresolvedInputs.length
            || item.unresolvedInputs.some(name => typeof name !== 'string' || !name.trim())
            || (item.reasonCode === 'heal_multiplier_incomplete'
              && (row.skillName !== 'Heal' || item.unresolvedInputs.some(name => !healInputs.includes(name))))
            || (item.targetId != null && !uniqueEligible.has(String(item.targetId)))
            || (Array.isArray(item.targetIds) && item.targetIds.some(id => !uniqueEligible.has(String(id))))
            || typeof item.evidence !== 'string' || !item.evidence.trim()) {
          throw new TypeError(`unresolved action-envelope rejection for ${actorId}:${row.skillName} is malformed`);
        }
        for (const name of item.unresolvedInputs) inputUnion.add(name);
      }
      if ([...inputUnion].sort().join('|') !== row.unresolvedInputs.slice().sort().join('|')
          || rejections.some(item => !['action_envelope_input_unknown', 'heal_multiplier_incomplete', 'action_envelope_unaffordable'].includes(item?.reasonCode))
          || excludedRow?.status !== 'unresolved' || excludedRow?.reasonCode !== row.reasonCode
          || JSON.stringify(excludedRow.unresolvedInputs) !== JSON.stringify(row.unresolvedInputs)
          || JSON.stringify(excludedRow.envelopeRejections) !== JSON.stringify(row.envelopeRejections)) {
        throw new TypeError(`unresolved action ${row.skillName} does not match its isolated action-envelope exclusion`);
      }
    } else if (row.reasonCode === 'revive_target_shield_state_unknown' && row.skillName === 'Revive') {
      const coverage = row.targetCoverage;
      const shieldRejections = row.shieldRejections;
      if (!Array.isArray(row.unresolvedTargetIds) || row.unresolvedTargetIds.length === 0
          || new Set(row.unresolvedTargetIds).size !== row.unresolvedTargetIds.length
          || !Number.isSafeInteger(row.targetCandidateCount) || row.targetCandidateCount < 1
          || !coverage || !Array.isArray(coverage.evaluatedUnitIds)
          || !Array.isArray(coverage.eligibleUnitIds) || !Array.isArray(coverage.excludedUnits)
          || !Array.isArray(shieldRejections) || !shieldRejections.length) {
        throw new TypeError(`unresolved Revive shield disposition for ${actorId} is malformed`);
      }
      const rosterIds = roster.map(unit => String(unit.id)).sort();
      const evaluated = coverage.evaluatedUnitIds.map(String).sort();
      const eligible = coverage.eligibleUnitIds.map(String).sort();
      const excludedIds = coverage.excludedUnits.map(item => String(item?.unitId ?? '')).sort();
      if (evaluated.join('|') !== rosterIds.join('|')
          || [...eligible, ...excludedIds].sort().join('|') !== rosterIds.join('|')
          || new Set(eligible).size !== eligible.length || new Set(excludedIds).size !== excludedIds.length
          || row.targetCandidateCount !== eligible.length
          || coverage.excludedUnits.some(item => !item || !String(item.reason || '').trim() || !String(item.evidence || '').trim())) {
        throw new TypeError(`unresolved Revive target coverage for ${actorId} is not a complete roster partition`);
      }
      const eligibleRows = eligible.map(id => roster.find(unit => String(unit.id) === id));
      if (eligibleRows.some(unit => !unit || unit.slotVacant === true
          || String(unit.side) !== String(actor.side) || unit.alive !== false || Number(unit.hp) !== 0)) {
        throw new TypeError(`unresolved Revive targets for ${actorId} must be defeated same-side occupied units`);
      }
      const expectedUnresolved = eligibleRows.filter(unit => Number(unit.shield) > 0 || Number(unit.reviveShieldAmount) > 0)
        .map(unit => String(unit.id)).sort();
      if (!expectedUnresolved.length
          || expectedUnresolved.join('|') !== row.unresolvedTargetIds.map(String).sort().join('|')) {
        throw new TypeError(`unresolved Revive target IDs for ${actorId} do not match existing shield state`);
      }
      const rejectionMap = new Map();
      for (const item of shieldRejections) {
        if (!item || item.targetId == null || rejectionMap.has(String(item.targetId))
            || item.reasonCode !== 'revive_target_existing_shield_unresolved'
            || typeof item.evidence !== 'string' || !item.evidence.trim()) {
          throw new TypeError(`unresolved Revive shield rejection for ${actorId} is malformed`);
        }
        const targetId = String(item.targetId);
        const target = eligibleRows.find(unit => String(unit.id) === targetId);
        if (!target || item.shield !== Number(target.shield)
            || item.reviveShieldAmount !== Number(target.reviveShieldAmount || 0)
            || !(Number(item.shield) > 0 || Number(item.reviveShieldAmount) > 0)) {
          throw new TypeError(`unresolved Revive shield rejection for ${actorId} conflicts with roster state`);
        }
        rejectionMap.set(targetId, item);
      }
      if ([...rejectionMap.keys()].sort().join('|') !== expectedUnresolved.join('|')
          || excludedRow?.status !== 'unresolved' || excludedRow?.reasonCode !== row.reasonCode
          || JSON.stringify(excludedRow.unresolvedTargetIds) !== JSON.stringify(row.unresolvedTargetIds)
          || JSON.stringify(excludedRow.shieldRejections) !== JSON.stringify(row.shieldRejections)) {
        throw new TypeError(`unresolved Revive action ${row.skillName} does not match its isolated shield-state exclusion`);
      }
    } else if (row.reasonCode === 'target_set_input_unknown') {
      let canonicalKind = null;
      try { canonicalKind = getSkill(row.skillName).kind; } catch (_) { canonicalKind = null; }
      if (!['heal', 'revive', 'support'].includes(row.kind) || canonicalKind !== row.kind
          || row.targetSetProbe !== true || row.targetCandidateCount !== 0 || row.targetCandidateCountKnown !== false
          || !Array.isArray(row.unresolvedInputs) || row.unresolvedInputs.length === 0
          || new Set(row.unresolvedInputs).size !== row.unresolvedInputs.length
          || row.unresolvedInputs.some(value => typeof value !== 'string' || !value.trim())
          || excludedRow?.status !== 'unresolved' || excludedRow?.reasonCode !== row.reasonCode
          || excludedRow?.kind !== row.kind || excludedRow?.targetSetProbe !== true
          || excludedRow?.targetCandidateCountKnown !== false
          || JSON.stringify(excludedRow.unresolvedInputs) !== JSON.stringify(row.unresolvedInputs)) {
        throw new TypeError(`unresolved target enumeration for native action ${row.skillName} is malformed or unaccounted`);
      }
    } else {
      throw new TypeError(`coverage.unresolvedNativeActions for ${actorId} has unsupported reasonCode ${row.reasonCode}`);
    }
  }
  const unresolvedNativeSet = new Set(unresolvedNativeNames);
  for (const row of excludedNativeActions) {
    if (row?.status === 'unresolved' && !unresolvedNativeSet.has(String(row.skillName))) {
      throw new TypeError(`excluded native action ${row.skillName} is unresolved but absent from coverage.unresolvedNativeActions`);
    }
  }
  if (new Set(nativeActionNames).size !== nativeActionNames.length
      || new Set(excludedNativeNames).size !== excludedNativeNames.length
      || [...nativeActionNames, ...excludedNativeNames].sort().join('|') !== expectedNativeActionNames.join('|')) {
    throw new TypeError(`coverage native-action partition for ${actorId} must account for every catalog non-attack skill exactly once`);
  }
  for (const name of nativeActionNames) {
    if (!SUPPORTED_NATIVE_SUPPORT_ACTIONS.has(name) || !expectedNativeActionNames.includes(name)) {
      throw new TypeError(`${name} is not a supported native-action adapter for ${actor.class}`);
    }
  }
  const nativeActionTargetCoverage = provided.coverage.nativeActionTargetCoverage || [];
  if (!Array.isArray(nativeActionTargetCoverage)) {
    throw new TypeError(`coverage.nativeActionTargetCoverage for ${actorId} must be an array`);
  }
  // Heal is single-target but requires exhaustive same-side target enumeration.
  // Sanctified Breach is count-only at the action boundary, but its party
  // recipient set must be equally complete before R173 can admit the action.
  const expectedTargetCoverageSkills = ['Heal', 'Sanctified Breach']
    .filter(skillName => nativeActionNames.includes(skillName));
  const targetCoverageBySkill = new Map();
  for (const row of nativeActionTargetCoverage) {
    const skillName = typeof row?.skillName === 'string' ? row.skillName : '';
    if (!expectedTargetCoverageSkills.includes(skillName) || targetCoverageBySkill.has(skillName)) {
      throw new TypeError(
        `coverage.nativeActionTargetCoverage for ${actorId} must contain one complete row for each active Heal/Sanctified Breach action and no unsupported or duplicate rows`
      );
    }
    targetCoverageBySkill.set(skillName, row);
  }
  if (targetCoverageBySkill.size !== expectedTargetCoverageSkills.length) {
    throw new TypeError(
      `coverage.nativeActionTargetCoverage for ${actorId} must contain one complete row for each active Heal/Sanctified Breach action`
    );
  }
  const sortedRosterIds = roster.map(unit => String(unit.id)).sort();
  const expectedSameSideRecipientIds = roster.filter(unit => unit.slotVacant !== true
    && String(unit.side) === String(actor.side) && unit.alive === true && Number(unit.hp) > 0)
    .map(unit => String(unit.id)).sort();
  let expectedHealTargetIds = null;
  for (const skillName of expectedTargetCoverageSkills) {
    const row = targetCoverageBySkill.get(skillName);
    const label = skillName + ' target coverage';
    if (!Array.isArray(row.evaluatedUnitIds) || !Array.isArray(row.eligibleUnitIds)
        || !Array.isArray(row.excludedUnits)) {
      throw new TypeError(`${label} for ${actorId} must partition the roster`);
    }
    const evaluatedIds = row.evaluatedUnitIds.map(String).sort();
    const eligibleIds = row.eligibleUnitIds.map(String).sort();
    const excludedIds = row.excludedUnits.map(item => String(item?.unitId ?? '')).sort();
    if (evaluatedIds.join('|') !== sortedRosterIds.join('|')
        || [...eligibleIds, ...excludedIds].sort().join('|') !== sortedRosterIds.join('|')
        || new Set(eligibleIds).size !== eligibleIds.length
        || new Set(excludedIds).size !== excludedIds.length) {
      throw new TypeError(`${label} for ${actorId} is not a complete, duplicate-free roster partition`);
    }
    if (eligibleIds.join('|') !== expectedSameSideRecipientIds.join('|')) {
      throw new TypeError(
        `${label} for ${actorId} must include exactly every living same-side combatant`
      );
    }
    if (skillName === 'Sanctified Breach'
        && (expectedSameSideRecipientIds.length < 1 || expectedSameSideRecipientIds.length > 5
          || !expectedSameSideRecipientIds.includes(String(actor.id)))) {
      throw new TypeError(
        `Sanctified Breach target coverage for ${actorId} requires 1–5 living same-side recipients including its caster`
      );
    }
    for (const item of row.excludedUnits) {
      if (!item || !String(item.reason || '').trim() || !String(item.evidence || '').trim()) {
        throw new TypeError(`${label} excluded rows for ${actorId} require reason and evidence`);
      }
    }
    if (skillName === 'Heal') expectedHealTargetIds = expectedSameSideRecipientIds;
  }
  for (const row of excludedNativeActions) {
    if (!row || typeof row.reason !== 'string' || !row.reason.trim()
        || typeof row.evidence !== 'string' || !row.evidence.trim()) {
      throw new TypeError(`every excluded native action for ${actorId} requires reason and evidence`);
    }
  }

  const ids = new Set();
  const actionPairs = new Set();
  const nativeActionPairs = new Set();
  const normalizedActions = [];
  for (let i = 0; i < provided.actions.length; i += 1) {
    const action = provided.actions[i];
    if (!action || typeof action !== 'object' || Array.isArray(action)) throw new TypeError(`action ${i} must be an object`);
    const actionId = requireText(action.actionId, `actions[${i}].actionId`);
    if (ids.has(actionId)) throw new TypeError(`duplicate actionId ${actionId}`);
    ids.add(actionId);
    if (String(action.actorId) !== String(actorId)) throw new TypeError(`action ${actionId} actorId mismatch`);
    const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
    const hasBloodFrenzyRetaliation = validateBloodFrenzyRetaliationOutcome(action, actionId);
    const hasBlessedRecoveryCleanse = validateBlessedRecoveryCleanseOutcome(action, roster, actionId);
    const hasSpellbreakerCut = validateSpellbreakerCutOutcome({ ...action, actorClass: actor.class }, actionId);
    const skill = getSkill(skillName);
    if (!classesForSkill(skillName).includes(actor.class)) {
      throw new TypeError(`${skillName} is not listed in ${actor.class}'s catalog skill kit`);
    }
    if (skill.kind === 'atk') {
      if (!skillNames.includes(skillName)) {
        throw new TypeError(`unsupported or undeclared catalog attack skill ${skillName}`);
      }
      if (NON_KERNEL_ACTION_SKILLS.has(skillName)) throw new TypeError(`${skillName} requires a separate native outcome/layer resolver`);
      validateSkillTokenTransition(actor, action, skill);
      if (action.targetId == null) throw new TypeError(`action ${actionId} requires targetId`);
      const targetId = String(action.targetId);
      if (!eligible.includes(targetId)) throw new TypeError(`action ${actionId} targets a unit not declared eligible`);
      let pairKey = `${skillName}\u0000${targetId}`;
      if (skillName === 'Aegis Intervention') {
        const aegis = action.riderOutcomes?.aegisProtection;
        const recipientIds = aegis && Array.isArray(aegis.recipientIds) ? aegis.recipientIds.map(String).sort() : [];
        pairKey = `${skillName}\u0000${targetId}\u0000${recipientIds.join('|')}`;
        const outcomes = action.riderOutcomes;
        if (!outcomes || typeof outcomes !== 'object' || Array.isArray(outcomes)
            || Object.keys(outcomes).some(key => !['aegisProtection', 'sacredOathShield'].includes(key))
            || !aegis || typeof aegis !== 'object' || Array.isArray(aegis)
            || Object.keys(aegis).sort().join('|') !== 'recipientIds'
            || recipientIds.length < 1 || recipientIds.length > 2
            || new Set(recipientIds).size !== recipientIds.length) {
          throw new TypeError(`action ${actionId} requires one or two explicit Aegis recipient IDs and no unsupported rider outcomes`);
        }
        const expectedRecipientSets = listAegisRecipientSets(roster, actor);
        if (!expectedRecipientSets.some(ids => aegisRecipientSetKey(ids) === aegisRecipientSetKey(recipientIds))) {
          throw new TypeError(`action ${actionId} Aegis recipients are not currently eligible for this protector`);
        }
        if (outcomes.sacredOathShield != null) {
          const oath = outcomes.sacredOathShield;
          if (!oath || typeof oath !== 'object' || Array.isArray(oath)
              || Object.keys(oath).sort().join('|') !== 'recipientId'
              || String(oath.recipientId) !== String(actor.id)) {
            throw new TypeError(`action ${actionId} Sacred Oath co-grant must explicitly identify the Paladin actor`);
          }
        }
      } else if (action.riderOutcomes != null && Object.keys(action.riderOutcomes).length
          && !['Divine Barrier', 'Radiant Guard', 'Heaven Mercy'].includes(skillName)
          && !hasBloodFrenzyRetaliation && !hasBlessedRecoveryCleanse && !hasSpellbreakerCut) {
        throw new TypeError(`action ${actionId} cannot include conditional riderOutcomes in this scope`);
      }
      if (actionPairs.has(pairKey)) throw new TypeError(`duplicate legal action pair ${skillName}:${targetId}`);
      actionPairs.add(pairKey);
      if (action.turnBonus != null && action.turnBonus !== 1) throw new TypeError(`action ${actionId} turnBonus must be 1`);
      validateProcConfig(action);
      if (action.modifiers != null && Object.keys(action.modifiers).length) throw new TypeError(`action ${actionId} cannot include modifiers in this scope`);
      const normalized = { ...clone(action), skill: skillName };
      validateActionPreview(roster, normalized, actionId, { afterActionScenarioTransition });
      normalizedActions.push(normalized);
    } else {
      if (!nativeActionNames.includes(skillName)) {
        throw new TypeError(`unsupported or undeclared native action ${skillName}`);
      }
      validateNativeSupportAction(roster, action, actor, skill, actionId);
      if (skillName === 'Heal') {
        const pair = `${skillName}\u0000${String(action.targetId)}`;
        if (nativeActionPairs.has(pair)) throw new TypeError(`duplicate native action target ${skillName}:${action.targetId}`);
        nativeActionPairs.add(pair);
      }
      const normalized = { ...clone(action), skill: skillName };
      normalizedActions.push(normalized);
    }
  }
  const aegisRecipientSets = skillNames.includes('Aegis Intervention')
    ? listAegisRecipientSets(roster, actor) : [];
  const expectedPairs = skillNames.reduce((count, skillName) => count
    + eligible.length * (skillName === 'Aegis Intervention' ? aegisRecipientSets.length : 1), 0);
  const attackActionCount = normalizedActions.filter(action => getSkill(action.skill).kind === 'atk').length;
  if (actionPairs.size !== expectedPairs || attackActionCount !== expectedPairs) {
    throw new TypeError(`legal action set for ${actorId} must contain exactly one action for every declared attack-skill/eligible-target pair, including all Aegis recipient alternatives`);
  }
  if (expectedHealTargetIds) {
    const emittedHealTargetIds = normalizedActions.filter(action => action.skill === 'Heal')
      .map(action => String(action.targetId)).sort();
    if (emittedHealTargetIds.join('|') !== expectedHealTargetIds.join('|')) {
      throw new TypeError(`legal action set for ${actorId} must contain exactly one Heal action for every eligible living same-side target`);
    }
  }
  for (const skillName of skillNames) for (const targetId of eligible) {
    if (skillName === 'Aegis Intervention') {
      for (const recipientIds of aegisRecipientSets) {
        const key = `${skillName}\u0000${targetId}\u0000${aegisRecipientSetKey(recipientIds)}`;
        if (!actionPairs.has(key)) {
          throw new TypeError(`legal action set for ${actorId} is missing ${skillName} target ${targetId} recipient set ${recipientIds.join(',')}`);
        }
      }
    } else if (!actionPairs.has(`${skillName}\u0000${targetId}`)) {
      throw new TypeError(`legal action set for ${actorId} is missing ${skillName} target ${targetId}`);
    }
  }
  const expectedReviveTargets = roster.filter(unit => {
    if (unit.slotVacant === true || String(unit.side) !== String(actor.side) || unit.alive !== false || unit.hp !== 0) return false;
    const ledger = inspectShieldLedger(unit);
    return ledger.aggregate <= 1e-9 && ledger.activeLayers.length === 0
      && Number(unit.reviveShieldAmount) === 0 && Number(unit.reviveShieldTurns) === 0;
  }).map(unit => String(unit.id)).sort();
  const reviveActions = normalizedActions.filter(action => action.skill === 'Revive').map(action => String(action.targetId)).sort();
  if (nativeActionNames.includes('Revive') && reviveActions.join('|') !== expectedReviveTargets.join('|')) {
    throw new TypeError(`legal action set for ${actorId} must cover every shield-resolvable defeated ally exactly once with Revive`);
  }
  if (!nativeActionNames.includes('Revive') && reviveActions.length) throw new TypeError('Revive action was supplied without nativeActionNames declaration');
  const breachActions = normalizedActions.filter(action => action.skill === 'Sanctified Breach');
  if (nativeActionNames.includes('Sanctified Breach')) {
    const recipients = roster.filter(unit => String(unit.side) === String(actor.side) && unit.alive && unit.hp > 0);
    const expectedAvailable = recipients.length >= 1 && recipients.length <= 5
      && recipients.every(unit => Number(unit.partyArmorPenTurns) === 0 && Number(unit.partyArmorPenBuff) === 0
        && unit.partyArmorPenSkipNextOwnerEnd !== true && unit.partyArmorPenApplierId == null);
    if (expectedAvailable !== (breachActions.length === 1)) {
      throw new TypeError(`Sanctified Breach availability must match its bounded no-refresh party recipient state for ${actorId}`);
    }
  } else if (breachActions.length) throw new TypeError('Sanctified Breach action was supplied without nativeActionNames declaration');
  return normalizedActions;
}

function defaultOpponentAction(actions) {
  return actions.slice().sort((a, b) => String(a.actionId).localeCompare(String(b.actionId)))[0];
}

function pickOpponentAction(actions, context, selector, actorContext = null) {
  let safeContext = context;
  if (actorContext) {
    const actorObservableInput = buildActorObservableSelectorInput({
      roster: actorContext.roster,
      actorId: actorContext.actorId,
      legalActions: actions,
      perspectiveSide: actorContext.perspectiveSide,
      ply: context?.ply
    });
    safeContext = { ...context, actorObservableInput };
  }
  const selected = selector ? selector(clone(actions), clone(safeContext)) : defaultOpponentAction(actions);
  if (!selected || typeof selected !== 'object') throw new TypeError('opponentPolicy must return one supplied legal action');
  const match = actions.find(action => String(action.actionId) === String(selected.actionId));
  if (!match) throw new TypeError('opponentPolicy returned an action outside the certified legal set');
  return match;
}

function snapshotStatefulSelector(selector, label) {
  if (selector == null) return null;
  const hasSnapshot = typeof selector.snapshotState === 'function';
  const hasRestore = typeof selector.restoreState === 'function';
  if (hasSnapshot !== hasRestore) throw new TypeError(`${label} must provide both snapshotState and restoreState, or neither`);
  return {
    selector,
    label,
    stateful: hasSnapshot,
    state: hasSnapshot ? clone(selector.snapshotState()) : null
  };
}

function restoreStatefulSelector(snapshot) {
  if (snapshot?.stateful) snapshot.selector.restoreState(clone(snapshot.state));
}

function restoreStatefulSelectors(snapshots) {
  for (const snapshot of snapshots || []) restoreStatefulSelector(snapshot);
}

// Action IDs are intentionally decision-bound by the native adapter, so a
// fresh enumeration of the same state can receive a different ID. Counterfactual
// branches therefore bind the forced root choice to its execution payload,
// excluding only the ID and provenance-only fields. Gameplay inputs such as
// target, token/resource ledgers, proc configuration and rider outcomes remain
// part of the fingerprint.
function counterfactualActionExecutionKey(action) {
  if (!action || typeof action !== 'object' || Array.isArray(action)) {
    throw new TypeError('counterfactual action key requires an action object');
  }
  const material = clone(action);
  delete material.actionId;
  delete material.legalityEvidence;
  delete material.tokenTransitionEvidence;
  const skillName = typeof material.skill === 'string' ? material.skill : material.skill?.name;
  if (typeof skillName !== 'string' || !skillName.trim()) {
    throw new TypeError('counterfactual action key requires a skill name');
  }
  material.skill = skillName;
  return hashJson(material);
}

function summarizeCounterfactualAction(action, actionKey) {
  const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
  return {
    actionKey,
    actionId: String(action.actionId),
    actorId: String(action.actorId),
    skill: skillName,
    targetId: action.targetId == null ? null : String(action.targetId),
    targetIds: Array.isArray(action.targetIds) ? action.targetIds.map(String) : [],
    targetCount: action.targetCount ?? null,
    mode: action.mode ?? null,
    variant: action.variant ?? null
  };
}

const nativeSupportTransition = createNativeActionTransition({
  actionResolvers: createCaptureBackedActionResolvers()
});
const strategicSelectionResolvers = createCaptureBackedActionResolvers();

function resolveAction(roster, action, eventId, traceEvents,
  {
    attackPreviewResolver = resolveDeterministicAttackPreview,
    afterActionScenarioTransition = null
  } = {}) {
  if (typeof attackPreviewResolver !== 'function') throw new TypeError('attackPreviewResolver must be a function');
  if (afterActionScenarioTransition != null
      && typeof afterActionScenarioTransition !== 'function') {
    throw new TypeError('afterActionScenarioTransition must be a function or null');
  }
  const actor = findUnit(roster, action.actorId);
  const skill = getSkill(action.skill);
  if (actor.slotVacant === true) {
    const error = new Error(`vacant initiative slot ${actor.id} cannot act`);
    error.code = 'STRATEGY_VACANT_SLOT_NOT_COMBATANT';
    throw error;
  }
  if (action.targetId != null && findUnit(roster, action.targetId).slotVacant === true) {
    const error = new Error(`action ${action.actionId || skill.name} cannot target a vacant initiative slot`);
    error.code = 'STRATEGY_VACANT_SLOT_NOT_COMBATANT';
    throw error;
  }
  if (skill.kind !== 'atk') {
    const beforeHash = hashJson(roster);
    const before = clone(roster);
    const output = nativeSupportTransition(roster, {
      ...clone(action),
      skill: clone(skill),
      turnBonus: 1,
      turnBonusDeclared: true,
      resourceTransition: action.resourceTransition ?? null,
      resourceTransitionDeclared: true,
      targetIds: (action.targetIds || []).map(String)
    }, {
      rng: new RandomStream(Number.parseInt(hashJson({ eventId }).slice(0, 8), 16) >>> 0),
      eventKey: eventId,
      scenarioIndex: 0,
      ply: traceEvents.length
    });
    if (output.uncertainty?.length) {
      throw new Error(`native action ${eventId} has unresolved uncertainty: ${output.uncertainty.join(', ')}`);
    }
    const afterState = output.afterState;
    const actorBefore = findUnit(before, action.actorId);
    const actorAfter = findUnit(afterState, action.actorId);
    const tokenLedger = action.tokenTransition;
    const afterCost = actorBefore.tokens - tokenLedger.cost;
    const gainAllowed = !tokenLedger.gainOnlyIfActorAlive || actorAfter.alive === true;
    const requestedGain = gainAllowed ? tokenLedger.gain : 0;
    const expectedTokensAfter = Math.min(tokenLedger.max, afterCost + requestedGain);
    if (actorAfter.tokens !== expectedTokensAfter) {
      throw new Error(`native action ${skill.name} token ledger does not reconcile: expected ${expectedTokensAfter}, got ${actorAfter.tokens}`);
    }

    // Native owns the canonical settlement record. Reconcile that record
    // against the resulting actor state and candidate ledger before projecting
    // it into the counterfactual trace; do not independently rebuild a second
    // token-transition record with different gain semantics.
    const nativeEvents = clone(output.events || []);
    const settlementEvents = nativeEvents.filter(item =>
      item?.tokenSettlement?.schema === NATIVE_TOKEN_SETTLEMENT_EVENT_SCHEMA);
    if (settlementEvents.length !== 1) {
      throw new Error(`native action ${skill.name} must emit exactly one versioned token settlement event`);
    }
    const tokenSettlement = settlementEvents[0].tokenSettlement;
    const expectedDecisionSourceBinding =
      projectNativeTokenSettlementDecisionSourceBinding(action.legalityEvidence);
    if (stableJson(tokenSettlement.provenance?.decisionSourceBinding)
        !== stableJson(expectedDecisionSourceBinding)) {
      throw new Error(`native action ${skill.name} token settlement decision source binding does not match the candidate evidence`);
    }
    const expectedSettlement = {
      before: actorBefore.tokens,
      cost: tokenLedger.cost,
      costPhase: tokenLedger.costPhase,
      afterCost,
      gainPhase: tokenLedger.gainPhase,
      declaredGain: tokenLedger.gain,
      requestedGain,
      gainOnlyIfActorAlive: tokenLedger.gainOnlyIfActorAlive,
      gainAllowed,
      appliedGain: actorAfter.tokens - afterCost,
      overflow: Math.max(0, afterCost + requestedGain - tokenLedger.max),
      after: actorAfter.tokens,
      max: tokenLedger.max
    };
    for (const [field, expected] of Object.entries(expectedSettlement)) {
      if (tokenSettlement[field] !== expected) {
        throw new Error(`native action ${skill.name} token settlement ${field} does not reconcile with the Engine state`);
      }
    }

    const tokenTransition = {
      before: tokenSettlement.before,
      cost: tokenSettlement.cost,
      costPhase: tokenSettlement.costPhase,
      gainPhase: tokenSettlement.gainPhase,
      afterCost: tokenSettlement.afterCost,
      // Keep the legacy requestedGain alias as the declared gain. eligibleGain
      // explicitly records the request after the Native survival gate.
      requestedGain: tokenSettlement.declaredGain,
      declaredGain: tokenSettlement.declaredGain,
      eligibleGain: tokenSettlement.requestedGain,
      gainAllowed: tokenSettlement.gainAllowed,
      gainOnlyIfActorAlive: tokenSettlement.gainOnlyIfActorAlive,
      appliedGain: tokenSettlement.appliedGain,
      overflow: tokenSettlement.overflow,
      after: tokenSettlement.after,
      max: tokenSettlement.max,
      transitionEvidence: typeof tokenSettlement.provenance?.transitionEvidence === 'string'
        ? tokenSettlement.provenance.transitionEvidence : action.tokenTransitionEvidence,
      settlementSchema: tokenSettlement.schema,
      provenance: clone(tokenSettlement.provenance)
    };
    const targetBefore = action.targetId == null ? null : clone(findUnit(before, action.targetId));
    const targetAfter = action.targetId == null ? null : clone(findUnit(afterState, action.targetId));
    const supportRecipientsBefore = skill.name === 'Sanctified Breach'
      ? before.filter(unit => String(unit.side) === String(actor.side) && unit.alive && unit.hp > 0).map(unit => ({
          unitId: String(unit.id), armorPenBuff: unit.armorPenBuff,
          partyArmorPenTurns: unit.partyArmorPenTurns, partyArmorPenBuff: unit.partyArmorPenBuff,
          partyArmorPenApplierId: unit.partyArmorPenApplierId ?? null,
          partyArmorPenSkipNextOwnerEnd: unit.partyArmorPenSkipNextOwnerEnd
        })) : [];
    const supportRecipientsAfter = skill.name === 'Sanctified Breach'
      ? afterState.filter(unit => String(unit.side) === String(actor.side) && unit.alive && unit.hp > 0).map(unit => ({
          unitId: String(unit.id), armorPenBuff: unit.armorPenBuff,
          partyArmorPenTurns: unit.partyArmorPenTurns, partyArmorPenBuff: unit.partyArmorPenBuff,
          partyArmorPenApplierId: unit.partyArmorPenApplierId ?? null,
          partyArmorPenSkipNextOwnerEnd: unit.partyArmorPenSkipNextOwnerEnd
        })) : [];
    const event = {
      eventId, type: 'native_action', actorId: String(action.actorId),
      targetId: action.targetId == null ? null : String(action.targetId),
      targetIds: (action.targetIds || []).map(String), actionId: String(action.actionId), skill: skill.name,
      beforeStateHash: beforeHash, afterStateHash: hashJson(afterState),
      stateBeforeSnapshot: before, stateAfterSnapshot: clone(afterState),
      nativeEvents,
      tokenSettlement: clone(tokenSettlement),
      supportEffect: nativeEvents.find(item => item?.supportEffect)?.supportEffect ?? null,
      resourceTransition: nativeEvents.find(item => item?.resourceTransition)?.resourceTransition ?? null,
      lifecycleUncertainty: nativeEvents.flatMap(item => Array.isArray(item?.lifecycleUncertainty) ? item.lifecycleUncertainty : []),
      shieldLedgersBefore: shieldRosterSnapshot(before), shieldLedgersAfter: shieldRosterSnapshot(afterState),
      aegisProtectionsBefore: aegisRosterSnapshot(before), aegisProtectionsAfter: aegisRosterSnapshot(afterState),
      ownerQueuesBefore: ownerQueueRosterSnapshot(before), ownerQueuesAfter: ownerQueueRosterSnapshot(afterState),
      tokenTransition,
      targetStateBefore: targetBefore,
      targetStateAfter: targetAfter,
      reviveTransition: skill.name === 'Revive' ? {
        targetId: String(targetAfter.id), hpBefore: targetBefore.hp, hpAfter: targetAfter.hp,
        maxHP: targetAfter.maxHP, shieldBefore: targetBefore.shield, shieldAfter: targetAfter.shield,
        reviveShieldAmount: targetAfter.reviveShieldAmount, reviveShieldTurns: targetAfter.reviveShieldTurns,
        expiryClock: 'recipient_owner_turn'
      } : null,
      supportRecipientsBefore, supportRecipientsAfter
    };
    const scenarioTransitionEvents = afterActionScenarioTransition
      ? afterActionScenarioTransition(before, afterState, eventId) : [];
    if (!Array.isArray(scenarioTransitionEvents)) {
      throw new TypeError('afterActionScenarioTransition must return an event array');
    }
    validateInitialRoster(afterState);
    traceEvents.push(event, ...scenarioTransitionEvents);
    return { afterState, event, preview: null };
  }
  const target = findUnit(roster, action.targetId);
  const beforeHash = hashJson(roster);
  const stateBeforeSnapshot = clone(roster);
  const shieldLedgersBefore = shieldRosterSnapshot(roster);
  const aegisProtectionsBefore = aegisRosterSnapshot(roster);
  const ownerQueuesBefore = ownerQueueRosterSnapshot(roster);
  let targetIndex = -1;
  for (let rosterIndex = 0; rosterIndex < roster.length; rosterIndex += 1) {
    if (roster[rosterIndex] === target) {
      targetIndex = rosterIndex;
      break;
    }
  }
  if (targetIndex < 0) {
    throw new R824_TYPE_ERROR('target mark recipient is not present in the current roster');
  }
  const targetMarkMultiplier = validateTargetMarks(target, targetIndex)
    .filter(mark => String(mark.applierId) === String(actor.id) && mark.turns > 0)
    .reduce((multiplier, mark) => multiplier * mark.multiplier, 1);

  // Keep the recorded pre-action roster immutable. before_action token costs
  // must be visible inside the actual attack resolver, not merely subtracted
  // after its effects have already been calculated.
  const executionRoster = clone(roster);
  const executionActor = findUnit(executionRoster, action.actorId);
  const executionTarget = findUnit(executionRoster, action.targetId);
  const tokenLedger = skill.cost > 0
    ? validateSkillTokenTransition(actor, action, skill)
    : null;
  if (tokenLedger?.costPhase === 'before_action') executionActor.tokens -= tokenLedger.cost;

  let preview;
  try {
    preview = attackPreviewResolver({
      attacker: executionActor,
      defender: executionTarget,
      skill: { name: action.skill },
      turnBonus: 1,
      combatants: executionRoster,
      procConfig: validateProcConfig(action),
      modifiers: {},
      resourceTransition: action.resourceTransition ?? null,
      riderOutcomes: action.riderOutcomes ?? {},
      eventKey: eventId
    });
  } catch (error) {
    attachRiderOutcomeFailureContext(
      error, executionRoster, action, executionActor, executionTarget, 'selected_action_execution'
    );
    throw error;
  }
  if (preview.result?.uncertainty?.length) {
    throw new Error(`deterministic action ${eventId} produced unresolved uncertainty: ${preview.result.uncertainty.join(', ')}`);
  }
  const afterState = preview.afterState.combatants;
  const shieldLedgersAfter = shieldRosterSnapshot(afterState);
  const aegisProtectionsAfter = aegisRosterSnapshot(afterState);
  const ownerQueuesAfter = ownerQueueRosterSnapshot(afterState);
  const tokenTransition = settleActionTokenTransition(afterState, roster, action);
  const actionAfterStateHash = hashJson(afterState);
  const actionAfterStateSnapshot = clone(afterState);
  const event = {
    eventId,
    type: 'attack_action',
    actorId: String(action.actorId),
    targetId: String(action.targetId),
    actionId: String(action.actionId),
    skill: action.skill,
    beforeStateHash: beforeHash,
    afterStateHash: actionAfterStateHash,
    stateBeforeSnapshot, stateAfterSnapshot: actionAfterStateSnapshot,
    targetDamage: preview.result.damage.target.dealt,
    lifecycleUncertainty: clone(preview.result.lifecycleUncertainty || []),
    damageStages: clone(preview.result.damage.stages),
    // Preserve the Engine's resolved skill-rider boundary in the R824 trace.
    // Consumers can then audit conditional target multipliers from the exact
    // continuation event rather than infer them from selected target identity.
    skillRiders: clone(preview.result.skillRiders || null),
    targetDamageTransaction: clone(preview.result.damage.target),
    targetMarkMultiplier,
    retaliationDamage: preview.result.damage.retaliation.dealt,
    retaliationDamageTransaction: clone(preview.result.damage.retaliation),
    ancillaryEvents: clone(preview.result.riderEvents || []),
    shieldStripEvents: clone((preview.result.riderEvents || []).filter(item => item?.effect === 'shield_strip')),
    shieldLedgersBefore, shieldLedgersAfter,
    aegisProtectionsBefore, aegisProtectionsAfter,
    ownerQueuesBefore, ownerQueuesAfter,
    targetMarkTransitions: buildTargetMarkTransitions(roster, afterState, action.actorId),
    appliedProcs: clone(preview.result.procs || []),
    resourceTransition: clone(preview.result.resourceEvent || null),
    chaosMarkTransition: clone(preview.result.chaosMarkTransition || null),
    resourceBefore: readAdvancedResource(actor),
    resourceAfter: readAdvancedResource(findUnit(afterState, action.actorId)),
    expiredSourceEffects: clone(preview.result.expiredSourceEffects || []),
    targetHpAfter: findUnit(afterState, action.targetId).hp,
    actorHpAfter: findUnit(afterState, action.actorId).hp,
    tokenTransition
  };
  const scenarioTransitionEvents = afterActionScenarioTransition
    ? afterActionScenarioTransition(stateBeforeSnapshot, afterState, eventId) : [];
  if (!Array.isArray(scenarioTransitionEvents)) {
    throw new TypeError('afterActionScenarioTransition must return an event array');
  }
  validateInitialRoster(afterState);
  traceEvents.push(event, ...scenarioTransitionEvents);
  return { afterState, event, preview };
}

function prepareNextScheduledActor(roster, order, lastActorId, initialActorId, lifecycle, traceEvents = null, eventPrefix = 'turn') {
  const baseIndex = lastActorId == null
    ? order.indexOf(String(initialActorId)) - 1
    : order.indexOf(String(lastActorId));
  if (baseIndex < -1) throw new RangeError(`actor ${lastActorId ?? initialActorId} is not in initiativeOrder`);
  const maxVisits = order.length * 24;
  for (let visit = 0; visit < maxVisits; visit += 1) {
    const id = String(order[(baseIndex + visit + 1) % order.length]);
    const actor = findUnit(roster, id);
    if (!actor.alive || actor.hp <= 0) continue;
    const beforeHash = hashJson(roster);
    const stateBeforeSnapshot = clone(roster);
    const shieldLedgersBefore = shieldRosterSnapshot(roster);
    const aegisProtectionsBefore = aegisRosterSnapshot(roster);
    const ownerQueuesBefore = ownerQueueRosterSnapshot(roster);
    const ownerTurnStateBefore = ownerTurnResolutionSnapshot(roster);
    const prepared = lifecycle.prepareActorTurn(roster, id, { eventPrefix, visit });
    const shieldLedgersAfter = shieldRosterSnapshot(roster);
    const aegisProtectionsAfter = aegisRosterSnapshot(roster);
    const ownerQueuesAfter = ownerQueueRosterSnapshot(roster);
    const afterHash = hashJson(roster);
    if ((prepared.events?.length || beforeHash !== afterHash) && traceEvents) {
      traceEvents.push({
        eventId: `${eventPrefix}:owner-start:${id}:${traceEvents.length}`,
        type: 'owner_turn_start', actorId: id,
        beforeStateHash: beforeHash, afterStateHash: afterHash,
        stateBeforeSnapshot, stateAfterSnapshot: clone(roster),
        statusEvents: clone(prepared.events || []), skip: prepared.skip === true,
        skipReason: prepared.skipReason || null,
        ownerTurnFinalized: prepared.ownerTurnFinalized === true,
        ...(prepared.ownerTurnEnd ? { ownerTurnEnd: clone(prepared.ownerTurnEnd) } : {}),
        statusPhaseOrder: clone(prepared.statusPhaseOrder || []),
        shieldLedgersBefore, shieldLedgersAfter,
        aegisProtectionsBefore, aegisProtectionsAfter,
        ownerQueuesBefore, ownerQueuesAfter,
        ownerTurnStateBefore, ownerTurnStateAfter: ownerTurnResolutionSnapshot(roster)
      });
    }
    validateInitialRoster(roster);
    if (prepared.skip) continue;
    return { actorId: id, prepared, preparedStateSha256: afterHash };
  }
  return null;
}

function finalizeScheduledActorTurn(roster, actorId, lifecycle, traceEvents = null, eventPrefix = 'turn') {
  const beforeHash = hashJson(roster);
  const stateBeforeSnapshot = clone(roster);
  const shieldLedgersBefore = shieldRosterSnapshot(roster);
  const aegisProtectionsBefore = aegisRosterSnapshot(roster);
  const ownerQueuesBefore = ownerQueueRosterSnapshot(roster);
  const finalized = lifecycle.finalizeActorTurn(roster, actorId);
  const shieldLedgersAfter = shieldRosterSnapshot(roster);
  const aegisProtectionsAfter = aegisRosterSnapshot(roster);
  const ownerQueuesAfter = ownerQueueRosterSnapshot(roster);
  const afterHash = hashJson(roster);
  validateInitialRoster(roster);
  if (traceEvents && (beforeHash !== afterHash || Object.keys(finalized.ownerTurnEnd || {}).length > 0)) {
    traceEvents.push({
      eventId: `${eventPrefix}:owner-end:${actorId}:${traceEvents.length}`,
      type: 'owner_turn_end', actorId: String(actorId),
      beforeStateHash: beforeHash, afterStateHash: afterHash,
      stateBeforeSnapshot, stateAfterSnapshot: clone(roster),
      ownerTurnEnd: clone(finalized.ownerTurnEnd || {}),
      shieldLedgersBefore, shieldLedgersAfter,
      aegisProtectionsBefore, aegisProtectionsAfter,
      ownerQueuesBefore, ownerQueuesAfter
    });
  }
  return finalized;
}

function validateChaosProviderEvidence(value, label, scenario) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${label} must return an object`);
  }
  requireText(value.evidenceRef, `${label}.evidenceRef`);
  if (typeof value.evidenceSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(value.evidenceSha256)) {
    throw new TypeError(`${label}.evidenceSha256 must be a 64-character SHA-256 digest`);
  }
  if (scenario.syntheticOnly !== true
      && value.evidenceSha256.toLowerCase() !== scenario.sourceEvidenceSha256.toLowerCase()) {
    const error = new Error(`${label} evidence hash must match the scenario source evidence hash for non-synthetic input`);
    error.code = 'STRATEGY_CHAOS_PROVIDER_EVIDENCE_MISMATCH';
    throw error;
  }
  return value;
}

function createScenarioNativeLifecycle({ scenario, arm, branchId, chaosEruptionInputsProvider,
  chaosRecoveryHealMultiplierProvider, providerAudit = null }) {
  const common = { scenarioId: String(scenario.scenarioId), arm, branchId };
  const eruption = typeof chaosEruptionInputsProvider === 'function'
    ? args => {
      const declared = validateChaosProviderEvidence(
        chaosEruptionInputsProvider({ ...clone(args), ...common, phase: 'chaos_eruption' }),
        'chaosEruptionInputsProvider', scenario);
      if (typeof declared.slashBase !== 'number' || !Number.isFinite(declared.slashBase) || declared.slashBase <= 0
          || typeof declared.turnBonus !== 'number' || !Number.isFinite(declared.turnBonus) || declared.turnBonus <= 0
          || !declared.evasionRolls || typeof declared.evasionRolls !== 'object' || Array.isArray(declared.evasionRolls)) {
        throw new TypeError('chaosEruptionInputsProvider must provide positive Slash/turn inputs and an explicit evasionRolls object');
      }
      providerAudit?.push({ phase: 'chaos_eruption', actorId: String(args.actor.id),
        context: clone(args.context), evidenceRef: declared.evidenceRef,
        evidenceSha256: declared.evidenceSha256.toLowerCase(),
        slashBase: declared.slashBase, turnBonus: declared.turnBonus,
        evasionRolls: clone(declared.evasionRolls) });
      return declared;
    }
    : null;
  const recovery = typeof chaosRecoveryHealMultiplierProvider === 'function'
    ? args => {
      const declared = validateChaosProviderEvidence(
        chaosRecoveryHealMultiplierProvider({ ...clone(args), ...common, phase: 'chaos_recovery' }),
        'chaosRecoveryHealMultiplierProvider', scenario);
      if (declared.complete !== true || declared.stage !== 'pre_poison'
          || typeof declared.multiplier !== 'number' || !Number.isFinite(declared.multiplier) || declared.multiplier <= 0) {
        throw new TypeError('chaosRecoveryHealMultiplierProvider must provide a complete positive current pre_poison multiplier');
      }
      providerAudit?.push({ phase: 'chaos_recovery', actorId: String(args.actor.id),
        chainIndex: args.chainIndex, rawHeal: args.rawHeal, context: clone(args.context),
        evidenceRef: declared.evidenceRef, evidenceSha256: declared.evidenceSha256.toLowerCase(),
        multiplier: declared.multiplier, stage: declared.stage, complete: declared.complete });
      return declared;
    }
    : null;
  return createNativeTurnLifecycle({
    chaosEruptionInputsProvider: eruption,
    chaosRecoveryHealMultiplierProvider: recovery,
    manaShieldResidualExpiryPolicy: scenario.manaShieldResidualExpiryPolicy ?? null
  });
}

function scenarioHasPendingChaos(scenario) {
  return scenario.initialState.some(unit => unit.chaosMarks >= 9
    || unit.chaosRecoveryChains.some(chain => chain.turns > 0));
}

function requireChaosProvidersForThresholdTransition(actorId, chaosEruptionInputsProvider,
  chaosRecoveryHealMultiplierProvider) {
  if (typeof chaosEruptionInputsProvider === 'function'
      && typeof chaosRecoveryHealMultiplierProvider === 'function') return;
  const error = new Error(`attack by ${actorId} advanced Chaos to 9, but explicit Eruption and Recovery owner-start providers are missing`);
  error.code = 'STRATEGY_CHAOS_OWNER_START_INPUT_MISSING';
  error.actorId = String(actorId);
  error.requiredInputs = ['chaosEruptionInputsProvider', 'chaosRecoveryHealMultiplierProvider',
    'chaosOwnerStartProviderId', 'chaosOwnerStartProviderConfigHash'];
  throw error;
}

function buildActorObservableSelectorInput(input) {
  return buildSafeActorObservableSelectorInput(input);
}

function selectActorObservableAction({ roster, actorId, legalActions, perspectiveSide,
  actorObservablePolicy, ply, selectorAudit }) {
  const input = buildActorObservableSelectorInput({ roster, actorId, legalActions, perspectiveSide, ply });
  const selectedHandle = actorObservablePolicy(input);
  if (selectedHandle && typeof selectedHandle.then === 'function') {
    throw new TypeError('actorObservablePolicy must be synchronous');
  }
  if (typeof selectedHandle !== 'string' || !/^candidate:\d+$/.test(selectedHandle)) {
    throw new TypeError('actorObservablePolicy must return one structural candidate handle');
  }
  const index = Number(selectedHandle.slice('candidate:'.length));
  if (!Number.isSafeInteger(index) || index < 0 || index >= legalActions.length
      || input.candidates[index]?.handle !== selectedHandle) {
    const error = new RangeError(`actorObservablePolicy returned non-legal candidate ${selectedHandle}`);
    error.code = 'ACTOR_OBSERVABLE_POLICY_SELECTED_UNKNOWN_ACTION';
    error.selectedHandle = selectedHandle;
    throw error;
  }
  selectorAudit.push({
    ply,
    actorRef: input.observation.perspective.actorRef,
    candidateCount: input.candidates.length,
    selectedHandle
  });
  return legalActions[index];
}

function makeSearchCallbacks({ scenario, legalActionsProvider, opponentPolicy, perspectiveSide, maxPlies, arm, branchId,
  chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider, rootRoster = null,
  searchTransitionAudit = null }) {
  const order = scenario.initiativeOrder.map(String);
  const initialActorId = String(scenario.initialActorId);
  const scenarioEngineTransitionsEnabled = Array.isArray(scenario.engineTransitions)
    && scenario.engineTransitions.length > 0;
  const lifecycle = createScenarioNativeLifecycle({ scenario, arm, branchId: `${branchId}:search`,
    chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider });
  const turnProvider = (roster, context) => {
    const terminal = evaluateTerminalState({ combatants: roster });
    if (terminal.terminal) return { done: true };
    const lastActorId = context.lastAction?.actorId ?? null;
    brandR267PreservedJudgmentSealOwners(scenario, roster);
    const next = prepareNextScheduledActor(roster, order, lastActorId, initialActorId, lifecycle, null, 'search');
    if (!next) return { done: true, preparedState: roster };
    const actorId = next.actorId;
    const actor = findUnit(roster, actorId);
    const r267SchedulerState = scenarioEngineTransitionsEnabled
      ? {
        ...((context.schedulerState && typeof context.schedulerState === 'object'
          && !Array.isArray(context.schedulerState)) ? context.schedulerState : {}),
        r267ScenarioApplierState: captureR267ScenarioApplierState(scenario, roster)
      }
      : context.schedulerState ?? null;
    const afterActionScenarioTransition = scenario.engineTransitions?.length
      ? (beforeRoster, afterRoster, triggerEventId) => applyR267ScenarioEngineTransitions({
        scenario, beforeRoster, afterRoster, triggerEventId
      })
      : null;
    const actionSet = validateActionSet(roster, actorId, legalActionsProvider(clone(roster), actorId, {
      scenarioId: scenario.scenarioId,
      phase: 'search_continuation',
      ply: context.ply,
      branchId: `${branchId}:search:ply:${context.ply}`
    }), { afterActionScenarioTransition });
    const selectedActions = actor.side === perspectiveSide
      ? actionSet
      : [pickOpponentAction(actionSet, { actorId, scenarioId: scenario.scenarioId, ply: context.ply }, opponentPolicy,
        { roster, actorId, perspectiveSide: actor.side })];
    return {
      actorId,
      legalActions: selectedActions,
      preparedState: roster,
      ...(scenarioEngineTransitionsEnabled ? { schedulerState: r267SchedulerState } : {})
    };
  };
  turnProvider.initializeState = state => {
    if (!scenarioEngineTransitionsEnabled) return null;
    const initialRoster = Array.isArray(state?.combatants) ? state.combatants : rootRoster;
    if (!Array.isArray(initialRoster)) {
      throw new TypeError('R267 search initialization requires the exact root combatant roster');
    }
    return {
      r267ScenarioApplierState: captureR267ScenarioApplierState(scenario, initialRoster)
    };
  };
  const advanceState = (roster, context) => {
    const action = context?.action;
    const scenarioTransitionEvents = [];
    if (action && scenarioEngineTransitionsEnabled) {
      const beforeRoster = context?.schedulerState?.r267ScenarioApplierState;
      if (!Array.isArray(beforeRoster)) {
        throw new TypeError('R267 search action is missing its bound pre-action applier state');
      }
      const triggerEventId = `${branchId}:search:action:${Number.isSafeInteger(context?.ply) ? context.ply : 0}:${String(action.actorId)}:${String(action.actionId || action.skill?.name || 'action')}`;
      scenarioTransitionEvents.push(...applyR267ScenarioEngineTransitions({
        scenario,
        beforeRoster,
        afterRoster: roster,
        triggerEventId
      }));
      if (Array.isArray(searchTransitionAudit)) {
        for (const event of scenarioTransitionEvents) {
          searchTransitionAudit.push({
            eventId: event.eventId,
            triggerEventId: event.triggerEventId,
            mechanic: event.mechanic,
            transition: event.transition,
            schema: event.schema,
            evidenceClass: event.evidenceClass,
            hypothesisGroupId: event.hypothesisGroupId,
            hypothesisOptionId: event.hypothesisOptionId,
            applierId: event.applierId,
            recipientIds: event.recipientIds.slice(),
            removedEffectCount: event.removedEffectCount,
            beforeStateHash: event.beforeStateHash,
            afterStateHash: event.afterStateHash
          });
        }
      }
    }
    if (action) {
      // A branch may cross from eight to nine marks inside the search horizon.
      // Require the same explicit owner-start inputs that the later lifecycle
      // will consume; never let a partial-mark state fail only on a future turn.
      const actionSkill = getSkill(typeof action.skill === 'string' ? action.skill : action.skill?.name);
      const postActionActor = findUnit(roster, action.actorId);
      if (actionSkill.kind === 'atk' && postActionActor.chaosMarks >= 9) {
        requireChaosProvidersForThresholdTransition(postActionActor.id,
          chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider);
      }
      // Deterministic search resolves token cost phases around the action
      // resolver itself. The scheduler callback owns only between-action and
      // owner-end clocks; settling tokens here would double-charge native
      // support actions and make before_action costs visible too late.
      finalizeScheduledActorTurn(roster, action.actorId, lifecycle, null, 'search');
    }
    brandR267PreservedJudgmentSealOwners(scenario, roster);
    validateInitialRoster(roster);
    return scenarioTransitionEvents.length
      ? { afterState: roster, events: scenarioTransitionEvents }
      : roster;
  };
  return { turnProvider, advanceState, maxPlies };
}

function selectPerspectiveAction({ arm, roster, actorId, legalActions, scenario, legalActionsProvider,
  opponentPolicy, perspectiveSide, searchPlies, nodeBudget, weights, branchId,
  chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider, searchTransitionAudit = null }) {
  const state = { combatants: clone(roster) };
  const shared = {
    state,
    actorId,
    legalActions: clone(legalActions),
    actionResolvers: strategicSelectionResolvers,
    weights,
    luckSamples: 0,
    randomSeed: scenario.randomSeed
  };
  if (arm === 'material_baseline') {
    return chooseStrategicMove(shared).chosenAction;
  }
  const callbacks = makeSearchCallbacks({ scenario, legalActionsProvider, opponentPolicy, perspectiveSide, maxPlies: searchPlies,
    arm, branchId, chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider,
    rootRoster: roster, searchTransitionAudit });
  return chooseStrategicMove({
    ...shared,
    turnProvider: callbacks.turnProvider,
    advanceState: callbacks.advanceState,
    maxPlies: callbacks.maxPlies,
    nodeBudget
  }).chosenAction;
}

function resolveKnownTerminalOutcome(terminal, { branchId, actionCount } = {}) {
  const reject = () => {
    const error = new Error(`branch ${branchId || 'unknown'} reached a terminal state with an unknown or contradictory outcome`);
    error.code = 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN';
    error.actionCount = actionCount ?? null;
    error.terminalReason = terminal?.reason || null;
    error.aliveBySide = terminal?.aliveBySide || null;
    throw error;
  };
  if (!terminal || terminal.terminal !== true || terminal.outcomeKnown !== true) return reject();
  if (terminal.draw === true) {
    // A draw is known only when it comes from the terminal contract's
    // explicit captured-match draw input; null/unknown winner is not enough.
    if (terminal.winnerSide !== null || terminal.reason !== 'captured_match_draw') return reject();
    return { winnerSide: 'draw', draw: true, outcomeKnown: true, reason: terminal.reason };
  }
  // Winner outcomes must carry the complete boolean terminal tuple. Missing,
  // null or non-boolean draw flags are malformed, not implicit losses/wins.
  if (!['ally', 'enemy'].includes(terminal.winnerSide) || terminal.draw !== false) return reject();
  return {
    winnerSide: terminal.winnerSide,
    draw: false,
    outcomeKnown: true,
    reason: terminal.reason || null
  };
}

function mapKnownTerminalOutcomeToUtility(row, perspectiveSide) {
  if (!row || typeof row !== 'object' || typeof row.outcomeKnown !== 'boolean') {
    throw new TypeError('terminal utility requires an explicit known/unknown outcome tuple');
  }
  if (row.outcomeKnown === false) return null;
  if (row.draw === true && row.winnerSide === 'draw') return TERMINAL_UTILITY_SCALE.confirmedDraw;
  if (row.draw === false && ['ally', 'enemy'].includes(row.winnerSide)
      && ['ally', 'enemy'].includes(perspectiveSide)) {
    return row.winnerSide === perspectiveSide ? TERMINAL_UTILITY_SCALE.win : TERMINAL_UTILITY_SCALE.loss;
  }
  throw new TypeError('terminal utility requires a consistent known win/loss/draw tuple');
}

// R173 utility identity binds the full maintained terminal predicate boundary,
// including its own-data reader and roster snapshot helpers when the source module
// exports that descriptor. The fallback is explicitly predicate-only and exists
// only while an older current-main TerminalState module is still deployed.
const TERMINAL_STATE_EVALUATOR_SOURCE = TerminalState.TERMINAL_STATE_EVALUATOR_SOURCE
  || Object.freeze({
    schema: 'veyra.core.terminal_state_evaluator_source.predicate_only_legacy.v1',
    evaluateTerminalState: evaluateTerminalState.toString()
  });
const TERMINAL_UTILITY_EVALUATOR_SOURCE_DESCRIPTOR = Object.freeze({
  schema: 'veyra.r173.terminal_utility_source.v2',
  terminalPredicateEvaluatorSource: TERMINAL_STATE_EVALUATOR_SOURCE,
  knownOutcomeResolverSource: resolveKnownTerminalOutcome.toString(),
  unresolvedOutcomeResolverSource: resolveActionComparisonTerminalOutcome.toString(),
  outcomeToUtilityMapperSource: mapKnownTerminalOutcomeToUtility.toString()
});
const TERMINAL_UTILITY_EVALUATOR_SOURCE_SHA256 =
  hashJson(TERMINAL_UTILITY_EVALUATOR_SOURCE_DESCRIPTOR);

function resolveActionComparisonTerminalOutcome(terminal, { branchId, actionCount } = {}) {
  if (terminal && terminal.terminal === true && terminal.outcomeKnown === false
      && Object.prototype.hasOwnProperty.call(terminal, 'winnerSide') && terminal.winnerSide === null
      && Object.prototype.hasOwnProperty.call(terminal, 'draw') && terminal.draw === null) {
    return {
      winnerSide: null,
      draw: null,
      outcomeKnown: false,
      reason: terminal.reason || null
    };
  }
  return resolveKnownTerminalOutcome(terminal, { branchId, actionCount });
}

function rankActionComparisonCandidates(candidates) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new TypeError('counterfactual action candidates are required for terminal ranking');
  }
  const scoreable = [];
  const unresolved = [];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate.actionKey !== 'string' || !candidate.actionKey.trim()) {
      throw new TypeError('counterfactual candidate actionKey is required');
    }
    if (candidate.outcomeKnown === true
        && ['ally', 'enemy', 'draw'].includes(candidate.winnerSide)
        && Number.isFinite(candidate.terminalUtility)
        && Object.values(TERMINAL_UTILITY_SCALE).includes(candidate.terminalUtility)) {
      scoreable.push(candidate);
      continue;
    }
    if (candidate.outcomeKnown === false
        && candidate.winnerSide === null
        && candidate.draw === null
        && candidate.terminalUtility === null) {
      unresolved.push(candidate);
      continue;
    }
    throw new TypeError('counterfactual candidate has a malformed terminal outcome/utility tuple');
  }
  scoreable.sort((a, b) => b.terminalUtility - a.terminalUtility
    || a.actionKey.localeCompare(b.actionKey));
  unresolved.sort((a, b) => a.actionKey.localeCompare(b.actionKey));
  let previousUtility = null;
  let previousRank = 0;
  const rankedScoreable = scoreable.map((candidate, index) => {
    const rank = candidate.terminalUtility === previousUtility ? previousRank : index + 1;
    previousUtility = candidate.terminalUtility;
    previousRank = rank;
    const bestUtility = scoreable[0].terminalUtility;
    return { ...candidate, rank, regretFromBest: bestUtility - candidate.terminalUtility };
  });
  const rankedUnresolved = unresolved.map(candidate => ({
    ...candidate,
    rank: null,
    regretFromBest: null
  }));
  const bestUtility = scoreable.length > 0 ? scoreable[0].terminalUtility : null;
  const bestCandidates = bestUtility === null
    ? []
    : scoreable.filter(candidate => candidate.terminalUtility === bestUtility);
  const recommendation = unresolved.length > 0
    ? {
      status: 'unresolved_terminal_outcomes',
      actionKeys: [],
      unresolvedActionKeys: unresolved.map(candidate => candidate.actionKey)
    }
    : bestCandidates.length === 1
      ? { status: 'unique_terminal_utility_leader', actionKey: bestCandidates[0].actionKey }
      : { status: 'terminal_utility_tie', actionKeys: bestCandidates.map(candidate => candidate.actionKey) };
  return {
    rankedActions: [...rankedScoreable, ...rankedUnresolved],
    recommendation
  };
}

function captureR267ScenarioApplierState(scenario, roster) {
  const ids = [...new Set((scenario?.engineTransitions || [])
    .flatMap(rule => rule.applierIds || []).map(String))].sort();
  return ids.flatMap(id => {
    const unit = roster.find(row => String(row.id) === id);
    return unit ? [{
      id,
      alive: unit.alive === true,
      hp: Number.isFinite(unit.hp) ? unit.hp : null
    }] : [];
  });
}

function brandR267PreservedJudgmentSealOwners(scenario, roster) {
  const allowed = new Set();
  for (const rule of scenario?.engineTransitions || []) {
    if (rule.mechanic !== 'Judgment Seal'
        || rule.transition !== 'preserve_applier_action_clock_after_death') continue;
    for (const applierId of rule.applierIds || []) {
      const applier = roster.find(unit => String(unit.id) === String(applierId));
      if (!applier || (applier.alive === true && applier.hp > 0)) continue;
      const matching = roster.some(unit => (unit.effects || []).some(effect =>
        effect?.source === 'Judgment Seal'
          && effect.key === 'damage_taken'
          && String(effect.applierId) === String(applierId)));
      if (matching) allowed.add(String(applierId));
    }
  }
  if (allowed.size) R267_PRESERVED_JUDGMENT_SEAL_OWNERS_BY_ROSTER.set(roster, allowed);
  else R267_PRESERVED_JUDGMENT_SEAL_OWNERS_BY_ROSTER.delete(roster);
  return allowed;
}

function applyR267ScenarioEngineTransitions({
  scenario, beforeRoster, afterRoster, triggerEventId
} = {}) {
  const transitions = Array.isArray(scenario?.engineTransitions) ? scenario.engineTransitions : [];
  if (!transitions.length) return [];
  const events = [];
  for (const [transitionIndex, rule] of transitions.entries()) {
    const beforeById = new Map(beforeRoster.map(unit => [String(unit.id), unit]));
    for (const applierIdValue of rule.applierIds || []) {
      const applierId = String(applierIdValue);
      const beforeApplier = beforeById.get(applierId);
      const afterApplier = afterRoster.find(unit => String(unit.id) === applierId);
      if (!beforeApplier || !afterApplier
          || beforeApplier.alive !== true || !(beforeApplier.hp > 0)
          || (afterApplier.alive === true && afterApplier.hp > 0)) continue;

      const stateBeforeTransition = clone(afterRoster);
      const plans = [];
      const affectedRecipientIds = [];
      let removedEffectCount = 0;
      for (const recipient of afterRoster) {
        const effectsDescriptor = Object.getOwnPropertyDescriptor(recipient, 'effects');
        if (!effectsDescriptor) continue;
        if (!Object.prototype.hasOwnProperty.call(effectsDescriptor, 'value')) {
          throw new TypeError('Judgment Seal hypothesis cannot inspect accessor-backed effects');
        }
        const effects = effectsDescriptor.value;
        if (effects == null) continue;
        if (!Array.isArray(effects)) {
          throw new TypeError('Judgment Seal hypothesis requires an effects array');
        }
        const length = readR267ArrayOwnData(effects, 'length', 'Judgment Seal effects');
        if (!Number.isSafeInteger(length) || length < 0) {
          throw new TypeError('Judgment Seal hypothesis encountered a malformed effects length');
        }
        const nextEffects = [];
        let affectedHere = 0;
        for (let effectIndex = 0; effectIndex < length; effectIndex += 1) {
          const effect = readR267ArrayOwnData(effects, String(effectIndex), 'Judgment Seal effects');
          const source = readR267OwnData(effect, 'source', 'Judgment Seal effect', true);
          const keyName = readR267OwnData(effect, 'key', 'Judgment Seal effect', true);
          const ownerId = readR267OwnData(effect, 'applierId', 'Judgment Seal effect', true);
          if (source !== 'Judgment Seal' || keyName !== 'damage_taken'
              || ownerId == null || String(ownerId) !== applierId) {
            nextEffects.push(effect);
            continue;
          }
          const turns = readR267OwnData(effect, 'turns', 'Judgment Seal effect');
          if (!Number.isSafeInteger(turns) || turns < 1) {
            throw new TypeError('Judgment Seal hypothesis cannot process a malformed active effect clock');
          }
          affectedHere += 1;
          if (rule.transition === 'preserve_applier_action_clock_after_death') {
            nextEffects.push(effect);
          } else {
            removedEffectCount += 1;
          }
        }
        if (affectedHere) {
          affectedRecipientIds.push(String(recipient.id));
          if (rule.transition === 'expire_on_applier_death') {
            if (effectsDescriptor.writable !== true) {
              throw new TypeError('Judgment Seal hypothesis requires a writable recipient effects field');
            }
            plans.push({ recipient, nextEffects });
          }
        }
      }
      // Commit only after every recipient/effect row was safely inspected.
      for (const plan of plans) plan.recipient.effects = plan.nextEffects;
      if (affectedRecipientIds.length) {
        events.push({
          eventId: `${triggerEventId}:judgment-seal-death:${transitionIndex}:${applierId}`,
          type: 'mechanic_hypothesis_transition',
          beforeStateHash: hashJson(stateBeforeTransition),
          afterStateHash: hashJson(afterRoster),
          stateBeforeSnapshot: stateBeforeTransition,
          stateAfterSnapshot: clone(afterRoster),
          mechanic: rule.mechanic,
          transition: rule.transition,
          schema: rule.schema,
          evidenceClass: rule.evidenceClass,
          hypothesisGroupId: rule.hypothesisGroupId,
          hypothesisOptionId: rule.hypothesisOptionId,
          assumption: rule.assumption,
          evidenceRefs: rule.evidenceRefs.slice(),
          triggerEventId,
          applierId,
          recipientIds: affectedRecipientIds,
          removedEffectCount
        });
      }
    }
  }
  brandR267PreservedJudgmentSealOwners(scenario, afterRoster);
  return events;
}

function simulateBranch({ scenario, arm, legalActionsProvider, opponentPolicy, opponentPolicyId,
  perspectiveSide, searchPlies, nodeBudget, maxPlies, weights, policyVersion, policyConfigHash,
  chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider, actorObservablePolicy = null,
  forcedRootActionKey = null, forcedRootActorId = null, branchIdOverride = null,
  prevalidatedRootActionSet = null, prevalidatedRootDecisionStateSha256 = null,
  prevalidatedRootDecision = null, reusePrevalidatedRootDecision = false }) {
  let roster = clone(scenario.initialState);
  const branchId = branchIdOverride || `${scenario.scenarioId}:${arm}`;
  const traceEvents = [];
  const initialStateHash = hashJson(roster);
  const initiativeOrder = scenario.initiativeOrder.map(String);
  const initiativeOrderSha256 = hashJson(initiativeOrder);
  const chaosProviderAudit = [];
  const actorObservableSelectorAudit = [];
  const searchTransitionAudit = [];
  const lifecycle = createScenarioNativeLifecycle({ scenario, arm, branchId, chaosEruptionInputsProvider,
    chaosRecoveryHealMultiplierProvider, providerAudit: chaosProviderAudit });
  let lastActorId = null;
  let firstPolicyActionId = null;
  let terminal = null;
  let actionCount = 0;
  let schedulerVisits = 0;
  // NativeTurnLifecycle is stateless between prepareActorTurn calls. When no
  // branch-sensitive Chaos evidence providers are installed, the initial
  // owner-start pass is a pure function of the scenario root. Reuse its exact
  // prepared state and event snapshots rather than repeating the same roster
  // validation/owner-start transaction once per forced root candidate.
  const canReusePreparedRootDecision = reusePrevalidatedRootDecision === true
    && prevalidatedRootDecision != null
    && chaosEruptionInputsProvider == null
    && chaosRecoveryHealMultiplierProvider == null
    && String(prevalidatedRootDecision.actorId) === String(scenario.initialActorId)
    && prevalidatedRootDecision.initialStateSha256 === initialStateHash
    && prevalidatedRootDecision.initiativeOrderSha256 === initiativeOrderSha256
    && typeof prevalidatedRootDecision.decisionStateSha256 === 'string'
    && hashJson(prevalidatedRootDecision.decisionState) === prevalidatedRootDecision.decisionStateSha256
    && Array.isArray(prevalidatedRootDecision.preparedRootTraceEvents);
  let next;
  if (canReusePreparedRootDecision) {
    roster = clone(prevalidatedRootDecision.decisionState);
    const rootEventPrefix = `${prevalidatedRootDecision.branchId}:schedule`;
    const branchEventPrefix = `${branchId}:schedule`;
    for (const sourceEvent of prevalidatedRootDecision.preparedRootTraceEvents) {
      const event = clone(sourceEvent);
      if (typeof event.eventId !== 'string'
          || !event.eventId.startsWith(rootEventPrefix + ':')) {
        throw new Error('prepared root owner-start trace does not match its preflight branch identity');
      }
      event.eventId = branchEventPrefix + event.eventId.slice(rootEventPrefix.length);
      traceEvents.push(event);
    }
    next = {
      actorId: String(prevalidatedRootDecision.actorId),
      preparedStateSha256: prevalidatedRootDecision.decisionStateSha256
    };
  } else {
    next = prepareNextScheduledActor(roster, initiativeOrder, null,
      String(scenario.initialActorId), lifecycle, traceEvents, `${branchId}:schedule`);
  }
  let currentActorId = next?.actorId || null;
  const preparedRootDecisionStateSha256 = next?.preparedStateSha256 ?? null;

  while (actionCount < maxPlies && currentActorId) {
    terminal = evaluateTerminalState({ combatants: roster });
    if (terminal.terminal) break;
    const actorId = currentActorId;
    const actor = findUnit(roster, actorId);
    const afterActionScenarioTransition = scenario.engineTransitions?.length
      ? (beforeRoster, afterRoster, triggerEventId) => applyR267ScenarioEngineTransitions({
        scenario, beforeRoster, afterRoster, triggerEventId
      })
      : null;
    const canReusePreparedRootActionSet = actionCount === 0
      && actor.side === perspectiveSide
      && firstPolicyActionId == null
      && forcedRootActionKey != null
      && String(actorId) === String(forcedRootActorId)
      && Array.isArray(prevalidatedRootActionSet)
      && prevalidatedRootActionSet.length > 0
      && typeof prevalidatedRootDecisionStateSha256 === 'string'
      && preparedRootDecisionStateSha256 === prevalidatedRootDecisionStateSha256;
    const actions = canReusePreparedRootActionSet
      ? clone(prevalidatedRootActionSet)
      : validateActionSet(roster, actorId, legalActionsProvider(clone(roster), actorId, {
        scenarioId: scenario.scenarioId,
        arm,
        ply: actionCount,
        phase: 'simulation',
        branchId: `${branchId}:simulation:ply:${actionCount}`
      }), { afterActionScenarioTransition });
    let action;
    if (actor.side === perspectiveSide && firstPolicyActionId == null && forcedRootActionKey != null) {
      if (String(actorId) !== String(forcedRootActorId)) {
        const error = new Error(`counterfactual root actor changed before its forced action: expected ${forcedRootActorId}, got ${actorId}`);
        error.code = 'COUNTERFACTUAL_ROOT_ACTOR_NOT_FIRST';
        error.expectedActorId = String(forcedRootActorId);
        error.actualActorId = String(actorId);
        throw error;
      }
      const matches = actions.filter(candidate => counterfactualActionExecutionKey(candidate) === forcedRootActionKey);
      if (matches.length !== 1) {
        const error = new Error(`forced root action matched ${matches.length} legal candidates for actor ${actorId}`);
        error.code = 'COUNTERFACTUAL_ROOT_ACTION_REENUMERATION_MISMATCH';
        error.actorId = String(actorId);
        error.matchCount = matches.length;
        error.actionKey = forcedRootActionKey;
        throw error;
      }
      action = matches[0];
    } else {
      action = actor.side === perspectiveSide
        ? (arm === 'actor_observable_policy'
          ? selectActorObservableAction({ roster, actorId, legalActions: actions, perspectiveSide,
            actorObservablePolicy, ply: actionCount, selectorAudit: actorObservableSelectorAudit })
          : selectPerspectiveAction({ arm, roster, actorId, legalActions: actions, scenario, legalActionsProvider,
            opponentPolicy, perspectiveSide, searchPlies, nodeBudget, weights, branchId,
            chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider, searchTransitionAudit }))
        : pickOpponentAction(actions, {
          actorId, scenarioId: scenario.scenarioId, arm, ply: actionCount,
          randomSeed: scenario.randomSeed, phase: 'simulation', branchId,
          rootCandidateActionKey: forcedRootActionKey
        }, opponentPolicy, { roster, actorId, perspectiveSide: actor.side });
    }
    const selected = actions.find(row => String(row.actionId) === String(action.actionId));
    if (!selected) throw new Error(`policy selected unknown action ${action.actionId}`);
    if (actor.side === perspectiveSide && firstPolicyActionId == null) firstPolicyActionId = String(selected.actionId);
    const eventId = `${branchId}:event:${actionCount}`;
    const resolved = resolveAction(roster, selected, eventId, traceEvents, {
      afterActionScenarioTransition: scenario.engineTransitions?.length
        ? (beforeRoster, afterRoster, triggerEventId) => applyR267ScenarioEngineTransitions({
          scenario,
          beforeRoster,
          afterRoster,
          triggerEventId
        })
        : null
    });
    if (resolved.event?.chaosMarkTransition?.thresholdReached === true) {
      requireChaosProvidersForThresholdTransition(selected.actorId,
        chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider);
    }
    roster = resolved.afterState;
    finalizeScheduledActorTurn(roster, actorId, lifecycle, traceEvents, `${branchId}:schedule`);
    lastActorId = actorId;
    actionCount += 1;
    terminal = evaluateTerminalState({ combatants: roster });
    if (terminal.terminal) break;
    next = prepareNextScheduledActor(roster, initiativeOrder, lastActorId, String(scenario.initialActorId), lifecycle,
      traceEvents, `${branchId}:schedule`);
    schedulerVisits += initiativeOrder.length;
    if (!next) break;
    currentActorId = next.actorId;
    if (schedulerVisits > initiativeOrder.length * 24 * Math.max(1, actionCount)) {
      throw new Error(`branch ${branchId} exceeded the bounded status-skip scheduler guard`);
    }
  }

  terminal = evaluateTerminalState({ combatants: roster });
  if (firstPolicyActionId == null) throw new Error(`branch ${branchId} terminated before the evaluated policy took an action`);
  if (!terminal.terminal) {
    const error = new Error(`branch ${branchId} did not reach a terminal state within ${maxPlies} action plies`);
    error.code = 'COUNTERFACTUAL_BRANCH_INCOMPLETE';
    error.actionCount = actionCount;
    throw error;
  }
  // Simultaneous elimination is not a confirmed draw. The shared outcome
  // resolver accepts only a known winner or an explicitly confirmed draw.
  const terminalOutcome = resolveActionComparisonTerminalOutcome(terminal, { branchId, actionCount });
  const terminalEventId = `${branchId}:terminal`;
  traceEvents.push({
    eventId: terminalEventId,
    type: 'terminal',
    reason: terminal.reason,
    winnerSide: terminalOutcome.winnerSide,
    draw: terminalOutcome.draw,
    outcomeKnown: terminalOutcome.outcomeKnown,
    actionCount,
    finalStateHash: hashJson(roster)
  });

  const row = {
    rowId: `${branchId}:row`, branchId,
    sourceMatchId: String(scenario.sourceMatchId),
    sourceEvidenceRef: scenario.syntheticOnly ? null : scenario.sourceEvidenceRef,
    sourceEvidenceSha256: scenario.syntheticOnly ? null : scenario.sourceEvidenceSha256.toLowerCase(),
    initialStateEvidenceRef: scenario.syntheticOnly ? null : scenario.initialStateEvidenceRef,
    sourceMatchStartedAtMs: scenario.sourceMatchStartedAtMs,
    sourceMatchFinalAtMs: scenario.sourceMatchFinalAtMs,
    scenarioId: String(scenario.scenarioId),
    manaShieldResidualExpiryPolicy: scenario.manaShieldResidualExpiryPolicy ?? null,
    scenarioStartedAtMs: scenario.scenarioStartedAtMs,
    pairId: `${scenario.scenarioId}:seed-${scenario.randomSeed}`,
    initialStateHash, finalStateHash: hashJson(roster), terminalEventId,
    terminalReason: terminal.reason, perspectiveSide,
    opponentSide: perspectiveSide === 'ally' ? 'enemy' : 'ally',
    opponentPolicyId, randomSeed: scenario.randomSeed, policyArm: arm,
    actionId: firstPolicyActionId, policyVersion, policyConfigHash,
    outcomeSource: 'counterfactual_simulation', simulationVersion: SIMULATION_VERSION,
    branchTraceComplete: true,
    branchCompletedAtMs: scenario.scenarioStartedAtMs + actionCount,
    winnerSide: terminalOutcome.winnerSide,
    draw: terminalOutcome.draw,
    outcomeKnown: terminalOutcome.outcomeKnown
  };
  return { row, preparedRootDecisionReused: canReusePreparedRootDecision,
    trace: { branchId, scenarioId: scenario.scenarioId,
      manaShieldResidualExpiryPolicy: scenario.manaShieldResidualExpiryPolicy ?? null,
      policyArm: arm,
      initialState: clone(scenario.initialState), initialShieldLedgers: shieldRosterSnapshot(scenario.initialState),
      initialAegisProtections: aegisRosterSnapshot(scenario.initialState),
      initialOwnerQueues: ownerQueueRosterSnapshot(scenario.initialState),
      events: traceEvents, chaosProviderAudit, actorObservableSelectorAudit,
      ...(scenario.engineTransitions?.length ? { searchTransitionAudit } : {}),
      finalState: roster, finalOwnerQueues: ownerQueueRosterSnapshot(roster) } };
}

/**
 * Evaluate every currently supplied legal root action from the identical state.
 * Each candidate is forced exactly once at the root; all later decisions use
 * the same explicitly selected continuation policy and opponent policy. The
 * result is terminal-outcome evidence, not a fitted probability or qualified
 * action-value model. This runner deliberately excludes stochastic luck.
 */

/**
 * Run one complete deterministic engine self-play match. Both policies are
 * invoked only with the same actor-observable projection used by Research266;
 * the full roster remains inside the simulator and transition kernel.
 *
 * This is a simulator-scope runner, not a claim of complete Veyra ruleset
 * coverage. Unsupported lifecycle/action states throw and must not be trained.
 */
function runEngineSelfPlayMatch({
  scenario,
  policies,
  legalActionsProvider,
  legalActionProviderId,
  legalActionProviderConfigHash,
  maxPlies = 160,
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  chaosOwnerStartProviderId = null,
  chaosOwnerStartProviderConfigHash = null,
  branchId = null,
  attackPreviewResolver = resolveDeterministicAttackPreview
} = {}) {
  validateScenario(scenario, 0);
  const hasScenarioEngineTransitions = Array.isArray(scenario.engineTransitions)
    && scenario.engineTransitions.length > 0;
  const hasHypothesisTrace = Array.isArray(scenario.hypothesisTrace)
    && scenario.hypothesisTrace.length > 0;
  if (scenario.hypothesisOnly === true || hasHypothesisTrace || hasScenarioEngineTransitions) {
    const error = new Error(
      'runEngineSelfPlayMatch cannot execute hypothesis-only scenarios; use a hypothesis-aware consumer that retains their state and assumption provenance'
    );
    error.code = hasScenarioEngineTransitions
      ? 'R267_SCENARIO_TRANSITIONS_UNSUPPORTED_BY_ENGINE_SELF_PLAY'
      : 'R267_HYPOTHESIS_SCENARIO_UNSUPPORTED_BY_ENGINE_SELF_PLAY';
    throw error;
  }
  if (typeof legalActionsProvider !== 'function') throw new TypeError('legalActionsProvider is required');
  if (typeof attackPreviewResolver !== 'function') throw new TypeError('attackPreviewResolver must be a function');
  requireText(legalActionProviderId, 'legalActionProviderId');
  if (typeof legalActionProviderConfigHash !== 'string' || !/^[0-9a-f]{64}$/i.test(legalActionProviderConfigHash)) {
    throw new TypeError('legalActionProviderConfigHash must be a SHA-256 digest');
  }
  if (!policies || typeof policies !== 'object') throw new TypeError('policies for ally and enemy are required');
  for (const side of ['ally', 'enemy']) {
    const policy = policies[side];
    if (!policy || typeof policy !== 'object') throw new TypeError(`policies.${side} is required`);
    requireText(policy.id, `policies.${side}.id`);
    requireText(policy.version, `policies.${side}.version`);
    if (typeof policy.configSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(policy.configSha256)) {
      throw new TypeError(`policies.${side}.configSha256 must be a SHA-256 digest`);
    }
    if (typeof policy.selectAction !== 'function') throw new TypeError(`policies.${side}.selectAction must be a synchronous actor-observable selector`);
  }
  if (!Number.isInteger(maxPlies) || maxPlies < 2 || maxPlies > 1000) throw new RangeError('maxPlies must be in [2,1000]');
  if (chaosEruptionInputsProvider != null && typeof chaosEruptionInputsProvider !== 'function') throw new TypeError('chaosEruptionInputsProvider must be a function or null');
  if (chaosRecoveryHealMultiplierProvider != null && typeof chaosRecoveryHealMultiplierProvider !== 'function') throw new TypeError('chaosRecoveryHealMultiplierProvider must be a function or null');
  const hasPendingChaos = scenarioHasPendingChaos(scenario);
  if (hasPendingChaos) {
    if (scenario.initialState.some(unit => unit.chaosMarks >= 9) && typeof chaosEruptionInputsProvider !== 'function') {
      throw new TypeError('chaosEruptionInputsProvider is required for a scenario with pending Chaos Eruption');
    }
    if (typeof chaosRecoveryHealMultiplierProvider !== 'function') {
      throw new TypeError('chaosRecoveryHealMultiplierProvider is required for pending Chaos Recovery/Eruption owner-start resolution');
    }
    requireText(chaosOwnerStartProviderId, 'chaosOwnerStartProviderId');
    if (typeof chaosOwnerStartProviderConfigHash !== 'string' || !/^[0-9a-f]{64}$/i.test(chaosOwnerStartProviderConfigHash)) {
      throw new TypeError('chaosOwnerStartProviderConfigHash must be a SHA-256 digest');
    }
  }

  const roster = clone(scenario.initialState);
  const initialStateHash = hashJson(roster);
  const order = scenario.initiativeOrder.map(String);
  const id = branchId || `${scenario.scenarioId}:engine-self-play:${policies.ally.id}:${policies.enemy.id}`;
  const lifecycle = createScenarioNativeLifecycle({
    scenario, arm: 'engine_self_play', branchId: id,
    chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider
  });
  const events = [];
  const selectorAudit = [];
  const decisionObservations = [];
  let actionCount = 0;
  let schedulerVisits = 0;
  let lastActorId = null;
  let terminal = null;
  let next = prepareNextScheduledActor(roster, order, null, String(scenario.initialActorId), lifecycle, events, `${id}:schedule`);
  let currentActorId = next?.actorId || null;

  while (actionCount < maxPlies && currentActorId) {
    terminal = evaluateTerminalState({ combatants: roster });
    if (terminal.terminal) break;
    const actorId = String(currentActorId);
    const actor = findUnit(roster, actorId);
    const side = String(actor.side);
    if (!SIDES.has(side)) throw new TypeError(`unsupported actor side ${side}`);
    const provided = legalActionsProvider(clone(roster), actorId, {
      scenarioId: scenario.scenarioId,
      phase: 'engine_self_play',
      ply: actionCount,
      branchId: `${id}:ply:${actionCount}`
    });
    const legalActions = validateActionSet(roster, actorId, provided);
    const selectorInput = buildActorObservableSelectorInput({
      roster, actorId, legalActions, perspectiveSide: side, ply: actionCount
    });
    // WPR is a state-to-terminal-outcome evaluator, so retain an allow-listed
    // side-normalized public snapshot at each actual decision, not only at match start.
    const publicValueObservation = buildPublicStateValueObservation(roster, side, null, {
      complete: true,
      evidence: 'engine_self_play_legal_action_set_validated_before_policy_selection',
      actorId,
      legalActions
    });
    decisionObservations.push({
      ply: actionCount, side, policyId: policies[side].id,
      stateSha256: hashJson(publicValueObservation), observation: publicValueObservation
    });
    const policy = policies[side];
    const selectedHandle = policy.selectAction(selectorInput);
    if (selectedHandle && typeof selectedHandle.then === 'function') {
      throw new TypeError(`policy ${policy.id} must be synchronous`);
    }
    if (typeof selectedHandle !== 'string' || !/^candidate:\d+$/.test(selectedHandle)) {
      throw new TypeError(`policy ${policy.id} must return a structural candidate handle`);
    }
    const selectedIndex = Number(selectedHandle.slice('candidate:'.length));
    if (!Number.isSafeInteger(selectedIndex) || selectedIndex < 0
        || selectedIndex >= legalActions.length
        || selectorInput.candidates[selectedIndex]?.handle !== selectedHandle) {
      const error = new RangeError(`policy ${policy.id} selected a candidate outside its current legal set`);
      error.code = 'ENGINE_SELF_PLAY_ILLEGAL_POLICY_SELECTION';
      error.policyId = policy.id;
      error.selectedHandle = selectedHandle;
      throw error;
    }
    const action = legalActions[selectedIndex];
    selectorAudit.push({
      ply: actionCount,
      side,
      policyId: policy.id,
      policyVersion: policy.version,
      actorRef: selectorInput.observation.perspective.actorRef,
      legalActionCount: legalActions.length,
      selectedHandle
    });
    const resolved = resolveAction(roster, action, `${id}:event:${actionCount}`, events, { attackPreviewResolver });
    if (resolved.event?.chaosMarkTransition?.thresholdReached === true) {
      requireChaosProvidersForThresholdTransition(action.actorId, chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider);
    }
    roster.splice(0, roster.length, ...resolved.afterState);
    finalizeScheduledActorTurn(roster, actorId, lifecycle, events, `${id}:schedule`);
    validateInitialRoster(roster);
    lastActorId = actorId;
    actionCount += 1;
    terminal = evaluateTerminalState({ combatants: roster });
    if (terminal.terminal) break;
    next = prepareNextScheduledActor(roster, order, lastActorId, String(scenario.initialActorId), lifecycle, events, `${id}:schedule`);
    schedulerVisits += order.length;
    if (!next) break;
    currentActorId = next.actorId;
    if (schedulerVisits > order.length * 24 * Math.max(1, actionCount)) {
      const error = new Error(`self-play match ${id} exceeded the bounded status-skip scheduler guard`);
      error.code = 'ENGINE_SELF_PLAY_SCHEDULER_GUARD';
      throw error;
    }
  }

  terminal = evaluateTerminalState({ combatants: roster });
  if (!terminal.terminal) {
    const error = new Error(`self-play match ${id} did not reach terminal state within ${maxPlies} action plies`);
    error.code = 'ENGINE_SELF_PLAY_MATCH_INCOMPLETE';
    error.actionCount = actionCount;
    error.lastActorId = lastActorId;
    throw error;
  }
  const terminalOutcome = resolveKnownTerminalOutcome(terminal, { branchId: id, actionCount });
  events.push({
    eventId: `${id}:terminal`, type: 'terminal', reason: terminalOutcome.reason,
    winnerSide: terminalOutcome.winnerSide,
    draw: terminalOutcome.draw,
    outcomeKnown: terminalOutcome.outcomeKnown,
    actionCount, finalStateHash: hashJson(roster)
  });
  return {
    row: {
      scenarioId: String(scenario.scenarioId),
      manaShieldResidualExpiryPolicy: scenario.manaShieldResidualExpiryPolicy ?? null,
      initialStateCluster: String(scenario.initialStateCluster || scenario.scenarioId),
      initialStateHash, finalStateHash: hashJson(roster),
      simulatorVersion: SIMULATION_VERSION,
      legalActionProviderId,
      legalActionProviderConfigHash: legalActionProviderConfigHash.toLowerCase(),
      policies: {
        ally: { id: policies.ally.id, version: policies.ally.version, configSha256: policies.ally.configSha256.toLowerCase() },
        enemy: { id: policies.enemy.id, version: policies.enemy.version, configSha256: policies.enemy.configSha256.toLowerCase() }
      },
      randomSeed: scenario.randomSeed,
      actionCount,
      complete: true,
      terminal: true,
      winnerSide: terminalOutcome.winnerSide,
      draw: terminalOutcome.draw,
      outcomeKnown: terminalOutcome.outcomeKnown,
      terminalReason: terminalOutcome.reason,
      deterministicNoLuck: attackPreviewResolver === resolveDeterministicAttackPreview,
      actorObservableSelectorBoundaryEnforced: true
    },
    trace: {
      branchId: id,
      scenarioId: String(scenario.scenarioId),
      manaShieldResidualExpiryPolicy: scenario.manaShieldResidualExpiryPolicy ?? null,
      initialState: clone(scenario.initialState),
      finalState: clone(roster),
      events,
      selectorAudit,
      decisionObservations,
      traceComplete: true
    }
  };
}

function prepareCounterfactualRootDecision({
  scenario,
  legalActionsProvider,
  perspectiveSide = 'ally',
  continuationPolicy = 'material_baseline',
  maxCandidates = 128,
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  branchId = null,
  allowExplicitNativeEmptySet = false,
  capturePreparedRootTraceEvents = false
} = {}) {
  if (typeof capturePreparedRootTraceEvents !== 'boolean') {
    throw new TypeError('capturePreparedRootTraceEvents must be Boolean');
  }
  if (typeof allowExplicitNativeEmptySet !== 'boolean') {
    throw new TypeError('allowExplicitNativeEmptySet must be Boolean');
  }
  validateScenario(scenario, 0);
  if (typeof legalActionsProvider !== 'function') {
    throw new TypeError('legalActionsProvider is required for root decision preflight');
  }
  if (!SIDES.has(perspectiveSide)) {
    throw new TypeError('perspectiveSide must be ally or enemy');
  }
  if (!['material_baseline', 'search_policy', 'actor_observable_policy'].includes(continuationPolicy)) {
    throw new TypeError('continuationPolicy must explicitly identify the root lifecycle arm');
  }
  if (!Number.isInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 256) {
    throw new RangeError('maxCandidates must be in [1,256]');
  }
  if (chaosEruptionInputsProvider != null && typeof chaosEruptionInputsProvider !== 'function') {
    throw new TypeError('chaosEruptionInputsProvider must be a function or null');
  }
  if (chaosRecoveryHealMultiplierProvider != null
      && typeof chaosRecoveryHealMultiplierProvider !== 'function') {
    throw new TypeError('chaosRecoveryHealMultiplierProvider must be a function or null');
  }

  const rootActorId = String(scenario.initialActorId);
  const rootActor = findUnit(scenario.initialState, rootActorId);
  if (String(rootActor.side) !== perspectiveSide) {
    const error = new Error(
      `scenario ${scenario.scenarioId} initial actor ${rootActorId} is not on perspective side ${perspectiveSide}`
    );
    error.code = 'COUNTERFACTUAL_ROOT_ACTOR_SIDE_MISMATCH';
    throw error;
  }
  if (rootActor.alive !== true || rootActor.hp <= 0 || rootActor.slotVacant === true) {
    const error = new Error(
      `scenario ${scenario.scenarioId} initial actor ${rootActorId} is not an actionable living combatant`
    );
    error.code = 'COUNTERFACTUAL_ROOT_ACTOR_NOT_ACTIONABLE';
    throw error;
  }

  const resolvedBranchId = branchId == null
    ? `${scenario.scenarioId}:counterfactual:root-preflight`
    : requireText(branchId, 'branchId');
  const initialStateSha256 = hashJson(scenario.initialState);
  const initiativeOrder = scenario.initiativeOrder.map(String);
  const initiativeOrderSha256 = hashJson(initiativeOrder);
  const preparedRootTraceEvents = capturePreparedRootTraceEvents ? [] : null;
  const rootDecisionState = clone(scenario.initialState);
  const rootLifecycle = createScenarioNativeLifecycle({
    scenario,
    arm: continuationPolicy,
    branchId: resolvedBranchId,
    chaosEruptionInputsProvider,
    chaosRecoveryHealMultiplierProvider
  });
  const preparedRoot = prepareNextScheduledActor(
    rootDecisionState,
    initiativeOrder,
    null,
    rootActorId,
    rootLifecycle,
    preparedRootTraceEvents,
    resolvedBranchId + ':schedule'
  );
  if (!preparedRoot || String(preparedRoot.actorId) !== rootActorId) {
    const error = new Error(
      `scenario ${scenario.scenarioId} root actor is not the first actionable actor after owner-start preparation`
    );
    error.code = 'COUNTERFACTUAL_ROOT_ACTOR_NOT_FIRST_AFTER_PREPARATION';
    error.expectedActorId = rootActorId;
    error.actualActorId = preparedRoot?.actorId == null ? null : String(preparedRoot.actorId);
    throw error;
  }
  validateInitialRoster(rootDecisionState);
  const decisionStateSha256 = preparedRoot.preparedStateSha256;
  const provided = legalActionsProvider(clone(rootDecisionState), rootActorId, {
    scenarioId: scenario.scenarioId,
    phase: 'counterfactual_root_preflight',
    ply: 0,
    branchId: resolvedBranchId,
    decisionStateSha256
  });
  const afterActionScenarioTransition = scenario.engineTransitions?.length
    ? (beforeRoster, afterRoster, triggerEventId) => applyR267ScenarioEngineTransitions({
      scenario, beforeRoster, afterRoster, triggerEventId
    })
    : null;
  const legalActions = validateActionSet(rootDecisionState, rootActorId, provided, {
    afterActionScenarioTransition,
    allowExplicitNativeEmptySet
  });
  if (legalActions.length > maxCandidates) {
    const error = new RangeError(
      `scenario ${scenario.scenarioId} has ${legalActions.length} legal candidates; limit is ${maxCandidates}`
    );
    error.code = 'COUNTERFACTUAL_ROOT_CANDIDATE_LIMIT';
    error.scenarioId = String(scenario.scenarioId);
    error.legalActionCount = legalActions.length;
    error.maxCandidates = maxCandidates;
    throw error;
  }
  return {
    scenarioId: String(scenario.scenarioId),
    manaShieldResidualExpiryPolicy: scenario.manaShieldResidualExpiryPolicy ?? null,
    actorId: rootActorId,
    side: String(rootActor.side),
    branchId: resolvedBranchId,
    initialStateSha256,
    initiativeOrderSha256,
    decisionStateSha256,
    decisionState: rootDecisionState,
    preparedRootTraceEvents: preparedRootTraceEvents || [],
    legalActionSet: {
      complete: provided.complete === true,
      completeUnderProviderContract: provided.complete === true,
      evidence: provided.evidence,
      nativeDecisionBinding: provided.nativeDecisionBinding
        ? clone(provided.nativeDecisionBinding) : null,
      coverage: clone(provided.coverage),
      legalActionCount: legalActions.length,
      actionKeys: legalActions.map(action => counterfactualActionExecutionKey(action)).sort()
    },
    legalActions
  };
}

function runCounterfactualActionComparison({
  scenarios,
  legalActionsProvider,
  opponentPolicy,
  opponentPolicyId,
  opponentPolicyVersion,
  opponentPolicyConfigHash,
  legalActionProviderId,
  legalActionProviderConfigHash,
  continuationPolicy,
  informationMode,
  actorObservablePolicy = null,
  actorObservablePolicyId = null,
  actorObservablePolicyVersion = null,
  actorObservablePolicyConfigHash = null,
  perspectiveSide = 'ally',
  searchPlies = 4,
  nodeBudget = 1500,
  maxPlies = 100,
  maxCandidates = 128,
  maxTotalBranches = 512,
  weights = {},
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  chaosOwnerStartProviderId = null,
  chaosOwnerStartProviderConfigHash = null,
  reusePrevalidatedRootActionSet = false,
  reusePrevalidatedRootDecision = false
} = {}) {
  if (typeof reusePrevalidatedRootActionSet !== 'boolean') {
    throw new TypeError('reusePrevalidatedRootActionSet must be a boolean');
  }
  if (typeof reusePrevalidatedRootDecision !== 'boolean') {
    throw new TypeError('reusePrevalidatedRootDecision must be a boolean');
  }
  if (!Array.isArray(scenarios) || scenarios.length === 0) throw new TypeError('scenarios must be a nonempty array');
  if (typeof legalActionsProvider !== 'function') throw new TypeError('legalActionsProvider is required and must be caller-certified');
  if (typeof opponentPolicy !== 'function') throw new TypeError('opponentPolicy is required; no hidden default continuation is selected');
  requireText(opponentPolicyId, 'opponentPolicyId');
  requireText(opponentPolicyVersion, 'opponentPolicyVersion');
  requireText(opponentPolicyConfigHash, 'opponentPolicyConfigHash');
  requireText(legalActionProviderId, 'legalActionProviderId');
  requireText(legalActionProviderConfigHash, 'legalActionProviderConfigHash');
  if (!['material_baseline', 'search_policy', 'actor_observable_policy'].includes(continuationPolicy)) {
    throw new TypeError('continuationPolicy must explicitly be material_baseline, search_policy, or actor_observable_policy');
  }
  if (continuationPolicy === 'actor_observable_policy') {
    if (typeof actorObservablePolicy !== 'function') throw new TypeError('actorObservablePolicy is required for actor_observable_policy continuation');
    requireText(actorObservablePolicyId, 'actorObservablePolicyId');
    requireText(actorObservablePolicyVersion, 'actorObservablePolicyVersion');
    requireText(actorObservablePolicyConfigHash, 'actorObservablePolicyConfigHash');
  } else if (actorObservablePolicy != null || actorObservablePolicyId != null
      || actorObservablePolicyVersion != null || actorObservablePolicyConfigHash != null) {
    throw new TypeError('actor-observable policy inputs are only valid with actor_observable_policy continuation');
  }
  // The current native continuation policy and terminal branch simulator read
  // the full modeled roster. Do not let this diagnostic be mistaken for an
  // actor-observable recommender until a bounded partial-observation policy is
  // connected and independently tested.
  if (informationMode !== 'full_information_diagnostic') {
    throw new TypeError('informationMode must be explicitly full_information_diagnostic for the current runner');
  }
  if (!SIDES.has(perspectiveSide)) throw new TypeError('perspectiveSide must be ally or enemy');
  if (!Number.isInteger(searchPlies) || searchPlies < 2 || searchPlies > 8) throw new RangeError('searchPlies must be in [2,8]');
  if (!Number.isInteger(nodeBudget) || nodeBudget < 1 || nodeBudget > 100000) throw new RangeError('nodeBudget must be in [1,100000]');
  if (!Number.isInteger(maxPlies) || maxPlies < 2 || maxPlies > 1000) throw new RangeError('maxPlies must be in [2,1000]');
  if (!Number.isInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 256) throw new RangeError('maxCandidates must be in [1,256]');
  if (!Number.isInteger(maxTotalBranches) || maxTotalBranches < 1 || maxTotalBranches > 10000) {
    throw new RangeError('maxTotalBranches must be in [1,10000]');
  }
  if (!weights || typeof weights !== 'object' || Array.isArray(weights)) throw new TypeError('weights must be an object');
  if (chaosEruptionInputsProvider != null && typeof chaosEruptionInputsProvider !== 'function') {
    throw new TypeError('chaosEruptionInputsProvider must be a function or null');
  }
  if (chaosRecoveryHealMultiplierProvider != null && typeof chaosRecoveryHealMultiplierProvider !== 'function') {
    throw new TypeError('chaosRecoveryHealMultiplierProvider must be a function or null');
  }

  const seenScenarioIds = new Set();
  const syntheticFlags = new Set();
  const validatedScenarios = scenarios.map((scenario, index) => {
    validateScenario(scenario, index);
    if (seenScenarioIds.has(scenario.scenarioId)) throw new TypeError(`duplicate scenarioId ${scenario.scenarioId}`);
    seenScenarioIds.add(scenario.scenarioId);
    syntheticFlags.add(scenario.syntheticOnly);
    return scenario;
  });
  if (syntheticFlags.size !== 1) throw new TypeError('synthetic and non-synthetic scenarios cannot be mixed in one comparison');
  const hasPendingChaos = validatedScenarios.some(scenarioHasPendingChaos);
  if (hasPendingChaos) {
    if (validatedScenarios.some(scenario => scenario.initialState.some(unit => unit.chaosMarks >= 9))
        && typeof chaosEruptionInputsProvider !== 'function') {
      throw new TypeError('chaosEruptionInputsProvider is required for a scenario with pending Chaos Eruption');
    }
    if (typeof chaosRecoveryHealMultiplierProvider !== 'function') {
      throw new TypeError('chaosRecoveryHealMultiplierProvider is required for every pending Chaos Recovery chain or newly created Eruption chain');
    }
    requireText(chaosOwnerStartProviderId, 'chaosOwnerStartProviderId');
    if (typeof chaosOwnerStartProviderConfigHash !== 'string' || !/^[0-9a-f]{64}$/i.test(chaosOwnerStartProviderConfigHash)) {
      throw new TypeError('chaosOwnerStartProviderConfigHash must be a 64-character SHA-256 digest');
    }
  } else if (chaosEruptionInputsProvider || chaosRecoveryHealMultiplierProvider) {
    requireText(chaosOwnerStartProviderId, 'chaosOwnerStartProviderId');
    if (typeof chaosOwnerStartProviderConfigHash !== 'string' || !/^[0-9a-f]{64}$/i.test(chaosOwnerStartProviderConfigHash)) {
      throw new TypeError('chaosOwnerStartProviderConfigHash must be a 64-character SHA-256 digest');
    }
  }

  const policyVersion = continuationPolicy === 'actor_observable_policy'
    ? `forced_root_actor_observable_${actorObservablePolicyVersion}_continuation_v1`
    : `forced_root_${continuationPolicy}_continuation_v1`;
  const baseConfig = {
    task: 'counterfactual_legal_action_comparison',
    continuationPolicy, informationMode, searchPlies, nodeBudget, maxPlies, weights,
    legalActionProviderId, legalActionProviderConfigHash,
    opponentPolicyId, opponentPolicyVersion, opponentPolicyConfigHash,
    actorObservablePolicyId, actorObservablePolicyVersion, actorObservablePolicyConfigHash,
    chaosOwnerStartProviderId, chaosOwnerStartProviderConfigHash,
    // Scenario IDs remain in per-scenario provenance and branch identities.
    // The continuation algorithm identity captures only the ordered lifecycle
    // policy values, so equivalent root groups share one training config.
    manaShieldResidualExpiryPolicies: validatedScenarios.map(
      scenario => scenario.manaShieldResidualExpiryPolicy ?? null
    ),
    reusePrevalidatedRootActionSet,
    reusePrevalidatedRootDecision,
    simulationVersion: SIMULATION_VERSION,
    terminalOutcomeReceiptVersion: ACTION_COMPARISON_TERMINAL_RECEIPT_VERSION
  };
  const rows = [];
  const traces = [];
  const decisions = [];
  let totalBranches = 0;
  let preparedRootDecisionReuseCount = 0;

  for (const scenario of validatedScenarios) {
    const rootPreflight = prepareCounterfactualRootDecision({
      scenario,
      legalActionsProvider,
      perspectiveSide,
      continuationPolicy,
      maxCandidates,
      chaosEruptionInputsProvider,
      chaosRecoveryHealMultiplierProvider,
      capturePreparedRootTraceEvents: reusePrevalidatedRootDecision
    });
    const rootActorId = rootPreflight.actorId;
    const rootDecisionState = rootPreflight.decisionState;
    const rootDecisionStateHash = rootPreflight.decisionStateSha256;
    const rootProvided = rootPreflight.legalActionSet;
    const rootActions = rootPreflight.legalActions;
    totalBranches += rootActions.length;
    if (totalBranches > maxTotalBranches) {
      const error = new RangeError('comparison requires ' + totalBranches + ' branches; limit is ' + maxTotalBranches);
      error.code = 'COUNTERFACTUAL_TOTAL_BRANCH_LIMIT';
      error.totalBranches = totalBranches;
      error.maxTotalBranches = maxTotalBranches;
      throw error;
    }

    const keyedActions = rootActions.map(action => ({
      action,
      actionKey: counterfactualActionExecutionKey(action)
    }));
    const keySet = new Set(keyedActions.map(row => row.actionKey));
    if (keySet.size !== keyedActions.length) {
      const error = new Error(`scenario ${scenario.scenarioId} contains duplicate execution-equivalent root actions`);
      error.code = 'COUNTERFACTUAL_ROOT_ACTION_IDENTITY_COLLISION';
      throw error;
    }

    const decisionId = `${scenario.scenarioId}:decision:${hashJson({
      state: rootDecisionState,
      actorId: rootActorId,
      actionKeys: keyedActions.map(row => row.actionKey).sort()
    }).slice(0, 20)}`;
    const candidates = [];
    const selectorStateBaselines = [
      snapshotStatefulSelector(opponentPolicy, 'opponentPolicy'),
      snapshotStatefulSelector(actorObservablePolicy, 'actorObservablePolicy')
    ].filter(Boolean);
    for (const [candidateIndex, candidate] of keyedActions.entries()) {
      const actionSummary = summarizeCounterfactualAction(candidate.action, candidate.actionKey);
      const branchSuffix = candidate.actionKey.slice(0, 20);
      const branchId = `${scenario.scenarioId}:forced-root:${branchSuffix}:${continuationPolicy}`;
      const policyConfigHash = hashJson({ ...baseConfig, decisionId, forcedRootActionKey: candidate.actionKey });
      let branch;
      restoreStatefulSelectors(selectorStateBaselines);
      try {
        branch = simulateBranch({
          scenario,
          arm: continuationPolicy,
          legalActionsProvider,
          opponentPolicy,
          opponentPolicyId,
          perspectiveSide,
          searchPlies,
          nodeBudget,
          maxPlies,
          weights,
          policyVersion,
          policyConfigHash,
          chaosEruptionInputsProvider,
          chaosRecoveryHealMultiplierProvider,
          actorObservablePolicy,
          forcedRootActionKey: candidate.actionKey,
          forcedRootActorId: rootActorId,
          branchIdOverride: branchId,
          prevalidatedRootActionSet: reusePrevalidatedRootActionSet ? rootActions : null,
          prevalidatedRootDecisionStateSha256:
            (reusePrevalidatedRootActionSet || reusePrevalidatedRootDecision)
              ? rootDecisionStateHash : null,
          prevalidatedRootDecision: reusePrevalidatedRootDecision ? rootPreflight : null,
          reusePrevalidatedRootDecision
        });
        if (branch.preparedRootDecisionReused) preparedRootDecisionReuseCount += 1;
      } finally {
        restoreStatefulSelectors(selectorStateBaselines);
      }
      const terminalUtility = mapKnownTerminalOutcomeToUtility(branch.row, perspectiveSide);
      const candidateRow = {
        candidateIndex,
        ...actionSummary,
        executedRootActionId: branch.row.actionId,
        branchId: branch.row.branchId,
        traceIndex: traces.length,
        winnerSide: branch.row.winnerSide,
        // Preserve the complete primary terminal contract on each ranked
        // action. R369 independently checks these values against the terminal
        // trace and final-roster recount; dropping draw/outcomeKnown here turns
        // every otherwise valid action comparison into a malformed tuple.
        draw: branch.row.draw,
        outcomeKnown: branch.row.outcomeKnown,
        terminalReason: branch.row.terminalReason,
        terminalUtility,
        actionCount: branch.trace.events.filter(event => event.type === 'attack_action' || event.type === 'native_action').length,
        finalStateHash: branch.row.finalStateHash,
        initialStateHash: branch.row.initialStateHash,
        branchTraceComplete: branch.row.branchTraceComplete
      };
      rows.push({ ...branch.row, actionKey: candidate.actionKey, rootAction: actionSummary });
      traces.push(branch.trace);
      candidates.push(candidateRow);
    }

    const { rankedActions, recommendation } = rankActionComparisonCandidates(candidates);
    decisions.push({
      decisionId,
      scenarioId: String(scenario.scenarioId),
      sourceMatchId: String(scenario.sourceMatchId),
      syntheticOnly: scenario.syntheticOnly,
      perspectiveSide,
      actorId: rootActorId,
      initialStateHash: rootDecisionStateHash,
      rootDecisionState: clone(rootDecisionState),
      randomSeed: scenario.randomSeed,
      rootActionSet: {
        completeUnderProviderContract: rootProvided.complete === true,
        evidence: rootProvided.evidence,
        nativeDecisionBinding: rootProvided.nativeDecisionBinding ? clone(rootProvided.nativeDecisionBinding) : null,
        coverage: clone(rootProvided.coverage),
        legalActionCount: rootActions.length,
        actionKeys: keyedActions.map(row => row.actionKey).sort()
      },
      rootLegalActions: clone(rootActions),
      continuationPolicy: { id: continuationPolicy, version: policyVersion, configSha256: hashJson(baseConfig),
        actorObservablePolicy: continuationPolicy === 'actor_observable_policy'
          ? { id: actorObservablePolicyId, version: actorObservablePolicyVersion, configHash: actorObservablePolicyConfigHash } : null },
      opponentPolicy: { id: opponentPolicyId, version: opponentPolicyVersion },
      terminalUtilityScale: { loss: 0, draw: 0.5, win: 1 },
      rankedActions,
      recommendation
    });
  }

  return {
    metadata: {
      generatedBy: 'strategic_counterfactual_runner_research173',
      task: 'counterfactual_legal_action_comparison',
      simulationVersion: SIMULATION_VERSION,
      syntheticOnly: [...syntheticFlags][0],
      scenarioProvenance: validatedScenarios.map(scenario => ({
        scenarioId: String(scenario.scenarioId),
        sourceMatchId: String(scenario.sourceMatchId),
        syntheticOnly: scenario.syntheticOnly,
        manaShieldResidualExpiryPolicy: scenario.manaShieldResidualExpiryPolicy ?? null,
        sourceEvidenceRef: scenario.syntheticOnly ? null : scenario.sourceEvidenceRef,
        sourceEvidenceSha256: scenario.syntheticOnly ? null : scenario.sourceEvidenceSha256.toLowerCase(),
        initialStateEvidenceRef: scenario.syntheticOnly ? null : scenario.initialStateEvidenceRef,
        engineTransitions: clone(scenario.engineTransitions || [])
      })),
      informationMode,
      continuationPolicy: { id: continuationPolicy, version: policyVersion, configSha256: hashJson(baseConfig),
        actorObservablePolicy: continuationPolicy === 'actor_observable_policy'
          ? { id: actorObservablePolicyId, version: actorObservablePolicyVersion, configHash: actorObservablePolicyConfigHash } : null },
      opponentPolicy: { id: opponentPolicyId, version: opponentPolicyVersion, configHash: opponentPolicyConfigHash },
      legalActionProvider: { id: legalActionProviderId, configHash: legalActionProviderConfigHash },
      actorObservablePolicy: continuationPolicy === 'actor_observable_policy'
        ? { id: actorObservablePolicyId, version: actorObservablePolicyVersion, configHash: actorObservablePolicyConfigHash } : null,
      randomization: 'deterministic_no_luck_channels; scenario randomSeed is retained as branch identity only',
      terminalOutcomeReceiptVersion: ACTION_COMPARISON_TERMINAL_RECEIPT_VERSION,
      terminalUtility: 'known win=1, confirmed draw=0.5, loss=0; explicit outcomeKnown=false terminal branches carry null utility and are retained only as candidate-exclusion receipts; unresolved is never converted to draw/loss/win; not calibrated probability',
      terminalUtilityEvaluator: {
        id: 'r173-terminal-predicate-winner-map',
        version: '1',
        method: 'evaluateTerminalState outcomeKnown/winnerSide; known W/L/D map to 1/0/0.5; the exact explicit-unknown tuple is retained with null utility for action-comparison exclusion; WPR rollouts continue to require a known terminal outcome'
      },
      scope: 'all root actions emitted by the caller-certified R173-compatible legal-action provider; each root action is forced once and all branches share the declared continuation and opponent policies',
      qualification: {
        rootActionSetValidatedUnderProviderContract: true,
        serverLegalActionParityAuthenticated: false,
        partialObservationSafe: false,
        actorObservableSelectorBoundaryEnforced: continuationPolicy === 'actor_observable_policy',
        selectorInputExcludesOpponentPrivateStatsAndNativeIdentities: continuationPolicy === 'actor_observable_policy',
        externalPolicyExecutionSandboxed: false,
        stochasticLuckModeled: false,
        branchMustReachTerminal: true,
        strategicPolicyQualified: false
      },
      chaosOwnerStartProvider: (chaosEruptionInputsProvider || chaosRecoveryHealMultiplierProvider)
        ? { id: chaosOwnerStartProviderId, configHash: chaosOwnerStartProviderConfigHash } : null,
      configured: { searchPlies, nodeBudget, maxPlies, maxCandidates, maxTotalBranches, weights }
    },
    decisions,
    rows,
    traces,
    preparedRootDecisionReuse: {
      requested: reusePrevalidatedRootDecision,
      reusedBranchCount: preparedRootDecisionReuseCount,
      candidateBranchCount: totalBranches,
      scope: 'no-chaos-owner-start-evidence-providers; exact initial-state, initiative-order and prepared-root SHA-256 matches required'
    }
  };
}

function preflightCatalogAttackAction(roster, action) {
  validateInitialRoster(roster);
  const skillName = typeof action?.skill === 'string' ? action.skill : action?.skill?.name;
  if (typeof skillName !== 'string' || !skillName.trim()) {
    throw new TypeError('preflight action requires a skill name');
  }
  const normalized = { ...clone(action), skill: skillName };
  const { preview, tokenTransition } = validateActionPreview(roster, normalized, normalized.actionId || skillName);
  return {
    skillName,
    deterministic: true,
    targetDamage: preview.result.damage.target.dealt,
    resourceTransition: clone(preview.result.resourceEvent || null),
    chaosMarkTransition: clone(preview.result.chaosMarkTransition || null),
    resourceBefore: readAdvancedResource(findUnit(roster, normalized.actorId)),
    resourceAfter: readAdvancedResource(findUnit(preview.afterState.combatants, normalized.actorId)),
    damageStages: clone(preview.result.damage.stages),
    targetDamageTransaction: clone(preview.result.damage.target),
    retaliationDamage: preview.result.damage.retaliation.dealt,
    ancillaryEvents: clone(preview.result.riderEvents || []),
    targetMarkTransitions: buildTargetMarkTransitions(roster, preview.afterState.combatants, normalized.actorId),
    targetMarksAfter: preview.afterState.combatants.flatMap((unit, unitIndex) =>
      validateTargetMarks(unit, unitIndex).map(mark => ({
        targetId: String(unit.id), ...clone(mark)
      }))
    ),
    appliedProcs: clone(preview.result.procs || []),
    timedEffectsAfter: preview.afterState.combatants.flatMap(unit => (unit.effects || []).map(effect => ({
      unitId: unit.id,
      ...clone(effect)
    }))),
    afterStateHash: hashJson(preview.afterState.combatants),
    aegisProtectionsBefore: aegisRosterSnapshot(roster),
    aegisProtectionsAfter: aegisRosterSnapshot(preview.afterState.combatants),
    ownerQueuesBefore: ownerQueueRosterSnapshot(roster),
    ownerQueuesAfter: ownerQueueRosterSnapshot(preview.afterState.combatants),
    tokenTransitionRequired: getSkill(skillName).cost > 0,
    tokenTransitionEvidenceRequired: getSkill(skillName).cost > 0,
    tokenTransition: tokenTransition ? clone(tokenTransition) : null
  };
}

function runPairedCounterfactualSimulations({
  scenarios,
  legalActionsProvider,
  opponentPolicy = null,
  opponentPolicyId,
  opponentPolicyVersion,
  opponentPolicyConfigHash,
  legalActionProviderId,
  legalActionProviderConfigHash,
  perspectiveSide = 'ally',
  searchPlies = 4,
  nodeBudget = 1500,
  maxPlies = 100,
  weights = {},
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  chaosOwnerStartProviderId = null,
  chaosOwnerStartProviderConfigHash = null
} = {}) {
  if (!Array.isArray(scenarios) || scenarios.length === 0) throw new TypeError('scenarios must be a nonempty array');
  if (typeof legalActionsProvider !== 'function') throw new TypeError('legalActionsProvider is required and must be caller-certified');
  requireText(opponentPolicyId, 'opponentPolicyId');
  requireText(opponentPolicyVersion, 'opponentPolicyVersion');
  requireText(opponentPolicyConfigHash, 'opponentPolicyConfigHash');
  requireText(legalActionProviderId, 'legalActionProviderId');
  requireText(legalActionProviderConfigHash, 'legalActionProviderConfigHash');
  if (!SIDES.has(perspectiveSide)) throw new TypeError('perspectiveSide must be ally or enemy');
  if (!Number.isInteger(searchPlies) || searchPlies < 2 || searchPlies > 8) throw new RangeError('searchPlies must be in [2,8]');
  if (!Number.isInteger(nodeBudget) || nodeBudget < 1 || nodeBudget > 100000) throw new RangeError('nodeBudget must be in [1,100000]');
  if (!Number.isInteger(maxPlies) || maxPlies < 2 || maxPlies > 1000) throw new RangeError('maxPlies must be in [2,1000]');
  if (!weights || typeof weights !== 'object' || Array.isArray(weights)) throw new TypeError('weights must be an object');
  if (chaosEruptionInputsProvider != null && typeof chaosEruptionInputsProvider !== 'function') throw new TypeError('chaosEruptionInputsProvider must be a function or null');
  if (chaosRecoveryHealMultiplierProvider != null && typeof chaosRecoveryHealMultiplierProvider !== 'function') throw new TypeError('chaosRecoveryHealMultiplierProvider must be a function or null');

  const seenScenarioIds = new Set();
  const syntheticFlags = new Set();
  const validatedScenarios = scenarios.map((scenario, index) => {
    validateScenario(scenario, index);
    if (seenScenarioIds.has(scenario.scenarioId)) throw new TypeError(`duplicate scenarioId ${scenario.scenarioId}`);
    seenScenarioIds.add(scenario.scenarioId);
    syntheticFlags.add(scenario.syntheticOnly);
    return scenario;
  });
  if (syntheticFlags.size !== 1) throw new TypeError('synthetic and non-synthetic scenarios cannot be mixed in one dataset');
  const hasPendingChaos = validatedScenarios.some(scenarioHasPendingChaos);
  if (hasPendingChaos) {
    if (validatedScenarios.some(scenario => scenario.initialState.some(unit => unit.chaosMarks >= 9))
        && typeof chaosEruptionInputsProvider !== 'function') {
      throw new TypeError('chaosEruptionInputsProvider is required for a scenario with pending Chaos Eruption');
    }
    if (typeof chaosRecoveryHealMultiplierProvider !== 'function') {
      throw new TypeError('chaosRecoveryHealMultiplierProvider is required for every pending Chaos Recovery chain or newly created Eruption chain');
    }
    requireText(chaosOwnerStartProviderId, 'chaosOwnerStartProviderId');
    if (typeof chaosOwnerStartProviderConfigHash !== 'string' || !/^[0-9a-f]{64}$/i.test(chaosOwnerStartProviderConfigHash)) {
      throw new TypeError('chaosOwnerStartProviderConfigHash must be a 64-character SHA-256 digest');
    }
  } else if (chaosEruptionInputsProvider || chaosRecoveryHealMultiplierProvider) {
    requireText(chaosOwnerStartProviderId, 'chaosOwnerStartProviderId');
    if (typeof chaosOwnerStartProviderConfigHash !== 'string' || !/^[0-9a-f]{64}$/i.test(chaosOwnerStartProviderConfigHash)) {
      throw new TypeError('chaosOwnerStartProviderConfigHash must be a 64-character SHA-256 digest');
    }
  }

  const baselineVersion = 'material_heuristic_v2';
  const searchVersion = 'strategic_move_policy_v3';
  const manaShieldResidualExpiryPolicies = validatedScenarios.map(scenario => ({
    scenarioId: String(scenario.scenarioId),
    policy: scenario.manaShieldResidualExpiryPolicy ?? null
  }));
  const baselineConfigHash = hashJson({ policy: baselineVersion, weights, legalActionProviderId, legalActionProviderConfigHash,
    opponentPolicyId, opponentPolicyVersion, opponentPolicyConfigHash,
    chaosOwnerStartProviderId, chaosOwnerStartProviderConfigHash,
    manaShieldResidualExpiryPolicies, simulationVersion: SIMULATION_VERSION });
  const searchConfigHash = hashJson({ policy: searchVersion, searchPlies, nodeBudget, weights,
    legalActionProviderId, legalActionProviderConfigHash, opponentPolicyId, opponentPolicyVersion,
    opponentPolicyConfigHash, chaosOwnerStartProviderId, chaosOwnerStartProviderConfigHash,
    manaShieldResidualExpiryPolicies, simulationVersion: SIMULATION_VERSION });

  const rows = [];
  const traces = [];
  for (const scenario of validatedScenarios) {
    for (const arm of ['material_baseline', 'search_policy']) {
      const branch = simulateBranch({
        scenario, arm, legalActionsProvider, opponentPolicy, opponentPolicyId,
        perspectiveSide, searchPlies, nodeBudget, maxPlies, weights,
        policyVersion: arm === 'material_baseline' ? baselineVersion : searchVersion,
        policyConfigHash: arm === 'material_baseline' ? baselineConfigHash : searchConfigHash,
        chaosEruptionInputsProvider, chaosRecoveryHealMultiplierProvider
      });
      rows.push(branch.row);
      traces.push(branch.trace);
    }
  }
  return {
    metadata: {
      generatedBy: 'strategic_counterfactual_runner_research176',
      simulationVersion: SIMULATION_VERSION,
      syntheticOnly: [...syntheticFlags][0],
      scenarioProvenance: validatedScenarios.map(scenario => ({
        scenarioId: String(scenario.scenarioId),
        sourceMatchId: String(scenario.sourceMatchId),
        syntheticOnly: scenario.syntheticOnly,
        manaShieldResidualExpiryPolicy: scenario.manaShieldResidualExpiryPolicy ?? null,
        sourceEvidenceRef: scenario.syntheticOnly ? null : scenario.sourceEvidenceRef,
        sourceEvidenceSha256: scenario.syntheticOnly ? null : scenario.sourceEvidenceSha256.toLowerCase(),
        initialStateEvidenceRef: scenario.syntheticOnly ? null : scenario.initialStateEvidenceRef,
        engineTransitions: clone(scenario.engineTransitions || [])
      })),
      scope: 'caller_certified_catalog_attacks_including_full_meter_ultimates_with_native_plus25_resource_transition_and_bounded_Revive_Sanctified_Breach_native_actions_plus_R160_Meteor_BlackSky_queues_and_native_attack-driven_Chaos_mark_advancement_with_explicit-input_Eruption_Recovery_owner-start_resolution_and_prior_status_mark_shield_Aegis_lifecycles; synthetic action legality only',
      skillCatalog: {
        attackSkillCount: Object.values(skillBook().skills).filter(row => row.kind === 'atk').length,
        classAttackSkills: Object.fromEntries(Object.keys(skillBook().kits).sort().map(className =>
          [className, listCatalogAttackSkills(className)]))
      },
      executedSkillNames: [...new Set(traces.flatMap(trace => trace.events
        .filter(event => event.type === 'attack_action').map(event => event.skill)))].sort(),
      legalActionProvider: { id: legalActionProviderId, configHash: legalActionProviderConfigHash },
      opponentPolicy: { id: opponentPolicyId, version: opponentPolicyVersion, configHash: opponentPolicyConfigHash },
      chaosOwnerStartProvider: (chaosEruptionInputsProvider || chaosRecoveryHealMultiplierProvider)
        ? { id: chaosOwnerStartProviderId, configHash: chaosOwnerStartProviderConfigHash } : null,
      randomization: 'deterministic_no_luck_channels; randomSeed retained as paired scenario identity only',
      supportedMechanics: [
        'catalogue-derived canonical attack-skill dispatch with explicit per-action cost ledgers',
        'explicit own-data exploitTrait attacker state passed into the Engine capped per-debuff attack rider; no trait state is inferred',
        'native Frostfire, Poison, Burn, Bleed and Stun owner-turn lifecycle with guaranteed caller-supplied proc outcomes',
        'seven already-modeled timed modifier families with owner-action expiry',
        'source-owned Brand of Guilt and Death Mark 1.25 target marks; consumed on the applier next attack even when that attack selects another target',
        'source-owned Inquisitor Condemn 1.15 target mark carried from explicit initial state and consumed on the applier next attack',
        'canonical native shield-ledger source carry-in and single-source absorption for generic, Oathshield, Mana Shield, Divine Barrier, Runic Momentum, Runebound Slash, Radiant Guard, Sacred Oath, both captured composite shield bundles, and Revive; synthetic paired scenarios can compare explicit Mana residual discard versus generic-shield retention while source expiry semantics remain unknown; null remains fail-closed; mixed-source priority remains rejected',
        'eight deterministic ultimate attack transitions use an explicitly full 100/100 meter, captured consume-before-action and capped +25 post-action resource gain; Heaven Mercy additionally requires explicit solo applied-heal outcomes because its healing formula is not present in native state',
        'native Heal, Revive and Sanctified Breach resolvers wired through the native action transition bridge; Heal is admitted only with complete living-same-side target coverage, explicit recipient Poison/Miracle Thread state, and a positive caller-supplied pre-Poison multiplier; Revive/Sanctified Breach retain explicit target/recipient sets, token ledgers and captured expiry clocks',
        'native Meteor Sigil delayed queue cast and next-owner-turn explosion; native Black Sky Volley immediate damage, caster-owned refresh and non-overlap rain ticks; audited co-occurrence guards remain enforced',
        'native attack-driven Chaos mark advancement for non-evaded attacks, plus explicit-input Chaos Eruption and Chaos Recovery owner-start transitions; provider-certified Slash base, turn bonus, evasion outcomes and per-chain current pre-Poison heal multipliers; native phase-order and Meteor/Black-Sky overlap guards retained',
        'native Aegis Intervention activation with exhaustive one/two-recipient alternatives, recipient/protector redirect transaction, same-team living Paladin ownership, independent recipient/protector shield ledgers, and native protector-action expiry clock; unresolved multi-protector and damage-derived rider interactions remain excluded',
        'native Divine Barrier attack activation with explicit self-recipient 1v1 or explicit 1–5 same-side recipient 5v5 outcomes, preflighted shield-source isolation, and recipient-relative owner-turn layer clocks',
        'native Radiant Guard attack activation with explicit self-recipient 30% reduction outcome and optional exact self shield/Sacred Oath outcome; unsupported co-grant allocation/expiry cases remain fail-closed',
        'native Taunt caster-owned one/two-owner-action aura from Taunt and connected Rampage Howl casts; aura is projected to actor-observable policy and prioritizes only currently legal taunter targets',
        'Heaven Mercy solo Saint path accepts explicit captured applied caster-heal plus self-recipient team-heal outcomes; these amounts are not derived from hidden healing stats and the 5v5 recipient allocation remains unresolved',
        'Blessed Recovery attack-linked cleanse accepts an explicit supported status and one living same-side non-actor recipient in a complete 5v5 roster; selection, proc probability, and heal amount are not inferred',
        'Runebound Slash isolated attack transition with capture-established 25% target-HP-damage shield grant, one-point minimum for connected fully blocked hits, and source-owned shield absorption; a positive residual at the unresolved recipient-owner-turn boundary remains fail-closed'
      ],
      unsupportedMechanics: [
        'Heal without a complete event-time pre-Poison multiplier or explicit recipient Poison/Miracle Thread state; the multiplier caller remains integration-supplied and unauthenticated; Heaven Mercy 5v5 recipient allocation and universal heal formula remain caller-owned; the implemented solo path requires explicit applied amounts',
        'server-enforced hard Taunt target legality / redirect precedence across skill-specific candidate pools and simultaneous taunters; current runtime applies a candidate-bounded game-managed target preference only',
        'Chaos Eruption/Recovery when the ninth-mark owner-start lacks explicit provider inputs; no inferred Slash base, turn bonus, evasion outcome, Recovery rate, or heal multiplier',
        'Witch Hunt outside its capture-certified 1v1 Inquisitor-versus-one-target path; the paired runner does not broaden this mechanic to 5v5',
        'Black Sky/Meteor co-occurrence, Black Sky/target-DOT overlap and other queue phase overlaps rejected by native owner-turn guards',
        'target marks other than native Brand of Guilt, Death Mark, and Inquisitor Condemn next-applier-action marks',
        'non-certain proc outcomes and unsupported proc families (only explicit chance 0/1 Poison/Bleed/Stun/Frostfire are accepted)',
        'critical, retaliation-critical, and evasion luck channels',
        'overlapping shield sources, unknown absorption priority, Revive with positive generic/other-source overlap, and unsupported owner-phase overlaps',
        'Aegis multiple active protectors per recipient, dead/missing protector continuation, split overkill, AoE/secondary damage, and unresolved damage-derived rider interactions',
        'positive residual at unresolved Runic Momentum, Runebound Slash, Radiant Guard, and composite bundle recipient-owner-start clocks; Runebound Slash additionally rejects pre-existing shields, same-exchange shield procs, mixed-source overlaps and unresolved owner-turn residuals; Mana Shield positive residual at expiry when no explicit synthetic per-world policy is supplied (null remains fail-closed and source expiry behavior is unestablished); Divine Barrier strip interactions; and Revive regrant/source-attribution semantics',
        'resource transitions outside the explicit full-meter ultimate/action-gain contract; class-specific resource readiness and future resource-producing actions are not authoritative legality',
        'unknown per-unit state fields and unsupported timed-effect sources',
        'token gain rules not explicitly supplied in each action ledger'
      ]
    },
    rows,
    traces
  };
}

module.exports = {
  TERMINAL_UTILITY_SCALE,
  terminalUtilityEvaluatorSourceSha256: TERMINAL_UTILITY_EVALUATOR_SOURCE_SHA256,
  terminalUtilityEvaluatorSourceDescriptor: TERMINAL_UTILITY_EVALUATOR_SOURCE_DESCRIPTOR,
  terminalStateEvaluatorSourceDescriptor: TERMINAL_STATE_EVALUATOR_SOURCE,
  mapKnownTerminalOutcomeToUtility,
  SIMULATION_VERSION,
  ACTION_COMPARISON_TERMINAL_RECEIPT_VERSION,
  runPairedCounterfactualSimulations,
  runCounterfactualActionComparison,
  prepareCounterfactualRootDecision,
  counterfactualActionExecutionKey,
  buildActorObservableSelectorInput,
  hashJson,
  listCatalogAttackSkills,
  listCatalogNativeActionSkills,
  preflightCatalogAttackAction,
  resolveAction,
  validateActionSet,
  applyR267ScenarioEngineTransitions,
  validateNativeSupportAction,
  validateResourceTransition,
  validateTargetMarks,
  validateRosterTargetMarkOwnership,
  validateRosterAegisProtectionOwnership,
  buildTargetMarkTransitions,
  shieldLedgerSnapshot,
  shieldRosterSnapshot,
  aegisRosterSnapshot,
  ownerQueueRosterSnapshot,
  ownerTurnResolutionSnapshot,
  validateRosterOwnerQueueOwnership,
  runEngineSelfPlayMatch,
  validateScenario,
  resolveKnownTerminalOutcome,
  resolveActionComparisonTerminalOutcome,
  rankActionComparisonCandidates,
  buildActorObservableSelectorInput
};

