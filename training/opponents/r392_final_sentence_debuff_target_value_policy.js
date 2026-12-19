'use strict';

// R392 is an R824 game-managed response-policy alternative. It ranks only
// current Engine-issued Final Sentence candidates; it never creates targets,
// candidate handles, probabilities, or live-action permission.
const GameAI = __require('training/opponents/game_ai_behavior_policy_r376.js');

const R392_POLICY_VERSION = 'r392-final-sentence-debuff-target-value-v1';
const R392_BASE_POLICY_VERSION = 'r376-r392-final-sentence-control-v1';
const R392_STATE_SCHEMA = 'veyra.r392.final_sentence_debuff_target_policy_state.v1';
const R392_SKILL = 'Final Sentence';
const R392_ACTOR_CLASS = 'Inquisitor';
const R392_OPTION_KEYS = new Set([
  'id', 'version', 'seed', 'profiles', 'defaultProfile', 'configuration'
]);

function r392Error(code, message) {
  const error = new TypeError(message);
  error.code = code;
  throw error;
}

function r392HasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function r392OwnDataField(object, key, readSet) {
  if (object === null || (typeof object !== 'object' && typeof object !== 'function')) return null;
  let prototype;
  let descriptor;
  try {
    prototype = Object.getPrototypeOf(object);
    descriptor = Object.getOwnPropertyDescriptor(object, key);
  } catch (_error) {
    return null;
  }
  if (!descriptor || descriptor.enumerable !== true || !r392HasOwn(descriptor, 'value')) return null;
  if (readSet) readSet.push({ object, key, prototype, descriptor });
  return descriptor.value;
}

function r392PlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch (_error) {
    return false;
  }
}

function r392CaptureDenseArray(value, label, readSet) {
  let isArray;
  let prototype;
  let lengthDescriptor;
  try {
    isArray = Array.isArray(value);
    prototype = Object.getPrototypeOf(value);
    lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
  } catch (_error) {
    return null;
  }
  if (!isArray || prototype !== Array.prototype || !lengthDescriptor
      || !r392HasOwn(lengthDescriptor, 'value')
      || !Number.isSafeInteger(lengthDescriptor.value)
      || lengthDescriptor.value < 0 || lengthDescriptor.value > 10000) return null;

  const length = lengthDescriptor.value;
  readSet.push({ object: value, key: 'length', prototype, descriptor: lengthDescriptor });
  const values = [];
  for (let index = 0; index < length; index += 1) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    } catch (_error) {
      return null;
    }
    if (!descriptor || descriptor.enumerable !== true || !r392HasOwn(descriptor, 'value')) return null;
    readSet.push({ object: value, key: String(index), prototype, descriptor });
    values.push(descriptor.value);
  }
  return values;
}

function r392SameDescriptor(current, expected) {
  return !!current && !!expected
    && current.enumerable === expected.enumerable
    && current.configurable === expected.configurable
    && current.writable === expected.writable
    && r392HasOwn(current, 'value')
    && r392HasOwn(expected, 'value')
    && Object.is(current.value, expected.value);
}

function r392ReadSetStillCurrent(readSet) {
  for (let index = 0; index < readSet.length; index += 1) {
    const entry = readSet[index];
    try {
      if (Object.getPrototypeOf(entry.object) !== entry.prototype
          || !r392SameDescriptor(
            Object.getOwnPropertyDescriptor(entry.object, entry.key),
            entry.descriptor
          )) return false;
    } catch (_error) {
      return false;
    }
  }
  return true;
}

function r392FindUniqueUnit(units, ref, readSet) {
  let found = null;
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (!r392PlainRecord(unit)) return null;
    const unitRef = r392OwnDataField(unit, 'ref', readSet);
    if (typeof unitRef !== 'string' || !unitRef) return null;
    if (unitRef !== ref) continue;
    if (found !== null) return null;
    found = unit;
  }
  return found;
}

function r392PublicRecord(unit, readSet) {
  const publicSource = r392OwnDataField(unit, 'public', readSet);
  return r392PlainRecord(publicSource) ? publicSource : null;
}

// The normal actor-observation projection exposes debuffCount but deliberately
// omits raw targetMarks/applier identifiers. Engine transitions clear all marks
// owned by the acting Inquisitor after its action and can add at most one new
// Condemn mark to that action's defender. The current decision therefore has
// either no applicable mark or one mark on one recipient. Enumerate those
// correlated alternatives; do not invent simultaneous marks on several targets.
function r392RobustCondemnWinner(targetRows, maxDebuffStacks) {
  if (targetRows.length === 0) return null;

  let robustWinner = null;
  // -1 represents no Condemn mark on a current candidate; each nonnegative
  // index represents the single recipient that carries the Inquisitor's mark.
  for (let markedIndex = -1; markedIndex < targetRows.length; markedIndex += 1) {
    let bestIndex = -1;
    let bestScore = -1;
    let tied = false;
    for (let index = 0; index < targetRows.length; index += 1) {
      const hasOwnCondemn = index === markedIndex;
      // Engine.resolveAttack caps the raw debuff count first, then subtracts
      // this Inquisitor's own Condemn mark. Reversing these operations changes
      // the score for targets above the rider cap and can invent a false
      // robust winner when the real Engine scores tie.
      const cappedDebuffCount = Math.min(maxDebuffStacks, targetRows[index].debuffCount);
      const score = Math.max(0, cappedDebuffCount - (hasOwnCondemn ? 1 : 0));
      if (score > bestScore) {
        bestIndex = index;
        bestScore = score;
        tied = false;
      } else if (score === bestScore) {
        tied = true;
      }
    }
    if (bestIndex < 0 || tied) return null;
    const winner = targetRows[bestIndex].targetRef;
    if (robustWinner === null) robustWinner = winner;
    else if (robustWinner !== winner) return null;
  }
  return robustWinner;
}

function r392CollectPreferredHandles(input, selectedHandle, rider) {
  try {
    if (!r392PlainRecord(input)) return null;
    const readSet = [];
    const observation = r392OwnDataField(input, 'observation', readSet);
    const candidatesValue = r392OwnDataField(input, 'candidates', readSet);
    if (!r392PlainRecord(observation)) return null;
    const perspective = r392OwnDataField(observation, 'perspective', readSet);
    const unitsValue = r392OwnDataField(observation, 'units', readSet);
    if (!r392PlainRecord(perspective)) return null;
    const actorRef = r392OwnDataField(perspective, 'actorRef', readSet);
    if (typeof actorRef !== 'string' || !actorRef) return null;

    const units = r392CaptureDenseArray(unitsValue, 'observation.units', readSet);
    const candidates = r392CaptureDenseArray(candidatesValue, 'candidates', readSet);
    if (!units || !candidates || candidates.length === 0) return null;

    const actor = r392FindUniqueUnit(units, actorRef, readSet);
    if (!actor) return null;
    const actorSide = r392OwnDataField(actor, 'side', readSet);
    if (actorSide !== 'self') return null;
    const actorPublic = r392PublicRecord(actor, readSet);
    if (!actorPublic) return null;
    const actorClass = r392OwnDataField(actorPublic, 'class', readSet);
    if (actorClass !== R392_ACTOR_CLASS) return null;

    const skillRows = [];
    const targetRowsByRef = new Map();
    let selectedHandleFound = false;
    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index];
      if (!r392PlainRecord(candidate)) return null;
      const skill = r392OwnDataField(candidate, 'skill', readSet);
      if (typeof skill !== 'string') return null;
      if (skill !== R392_SKILL) continue;

      const kind = r392OwnDataField(candidate, 'kind', readSet);
      const targetRef = r392OwnDataField(candidate, 'target', readSet);
      const handle = r392OwnDataField(candidate, 'handle', readSet);
      if ((kind !== 'atk' && kind !== 'attack')
          || typeof targetRef !== 'string' || !targetRef
          || typeof handle !== 'string'
          || handle !== 'candidate:' + String(index)) return null;
      if (handle === selectedHandle) selectedHandleFound = true;
      skillRows.push({ handle, targetRef });

      if (!targetRowsByRef.has(targetRef)) {
        const target = r392FindUniqueUnit(units, targetRef, readSet);
        if (!target) return null;
        const targetSide = r392OwnDataField(target, 'side', readSet);
        if (targetSide !== 'opponent') return null;
        const targetPublic = r392PublicRecord(target, readSet);
        if (!targetPublic) return null;
        const alive = r392OwnDataField(targetPublic, 'alive', readSet);
        const hp = r392OwnDataField(targetPublic, 'hp', readSet);
        const debuffCount = r392OwnDataField(targetPublic, 'debuffCount', readSet);
        if (alive !== true
            || typeof hp !== 'number' || !Number.isFinite(hp) || hp <= 0
            || typeof debuffCount !== 'number'
            || !Number.isSafeInteger(debuffCount) || debuffCount < 0) return null;
        targetRowsByRef.set(targetRef, { targetRef, debuffCount });
      }
    }

    const plyPrototype = Object.getPrototypeOf(input);
    const plyDescriptor = Object.getOwnPropertyDescriptor(input, 'ply');
    let inputPlyPresent = false;
    let inputPly = undefined;
    if (plyDescriptor) {
      if (plyPrototype !== Object.prototype && plyPrototype !== null
          || plyDescriptor.enumerable !== true || !r392HasOwn(plyDescriptor, 'value')) return null;
      readSet.push({ object: input, key: 'ply', prototype: plyPrototype, descriptor: plyDescriptor });
      inputPlyPresent = true;
      inputPly = plyDescriptor.value;
    }

    if (!selectedHandleFound || skillRows.length === 0 || !r392ReadSetStillCurrent(readSet)) return null;
    const targetRows = Array.from(targetRowsByRef.values());
    const robustWinner = r392RobustCondemnWinner(targetRows, rider.maxDebuffStacks);
    if (robustWinner === null) return null;

    const preferredHandles = [];
    for (let index = 0; index < skillRows.length; index += 1) {
      if (skillRows[index].targetRef === robustWinner) preferredHandles.push(skillRows[index].handle);
    }
    return {
      preferredHandles,
      candidates,
      observation,
      inputPlyPresent,
      inputPly
    };
  } catch (_error) {
    return null;
  }
}

function createR392PolicyInstance(baseOptions, identity, rider) {
  const base = GameAI.createGameAiBehaviorPolicy(baseOptions);

  function selectAction(input) {
    const stateBefore = base.snapshotState();
    const firstHandle = base.selectAction(input);
    const ranking = r392CollectPreferredHandles(input, firstHandle, rider);
    if (!ranking || ranking.preferredHandles.indexOf(firstHandle) >= 0) return firstHandle;

    const stateAfterFirst = base.snapshotState();
    const preferredSet = new Set(ranking.preferredHandles);
    const filteredCandidates = [];
    for (let index = 0; index < ranking.candidates.length; index += 1) {
      const candidate = ranking.candidates[index];
      const skill = candidate.skill;
      if (skill !== R392_SKILL || preferredSet.has(candidate.handle)) {
        filteredCandidates.push(candidate);
      }
    }

    const filteredInput = Object.create(null);
    Object.defineProperty(filteredInput, 'observation', {
      value: ranking.observation, enumerable: true, configurable: true, writable: true
    });
    Object.defineProperty(filteredInput, 'candidates', {
      value: filteredCandidates, enumerable: true, configurable: true, writable: true
    });
    if (ranking.inputPlyPresent) {
      Object.defineProperty(filteredInput, 'ply', {
        value: ranking.inputPly, enumerable: true, configurable: true, writable: true
      });
    }

    try {
      base.restoreState(stateBefore);
      const preferredHandle = base.selectAction(filteredInput);
      if (preferredSet.has(preferredHandle)) return preferredHandle;
    } catch (_error) {
      // Keep the valid upstream R376 result if narrowed replay cannot complete.
    }
    base.restoreState(stateAfterFirst);
    return firstHandle;
  }

  function snapshotState() {
    return {
      schema: R392_STATE_SCHEMA,
      policyId: identity.id,
      version: identity.version,
      configSha256: identity.configSha256,
      policyState: base.snapshotState()
    };
  }

  function restoreState(snapshot) {
    const readSet = [];
    if (!r392PlainRecord(snapshot)) {
      r392Error('R392_POLICY_STATE_IDENTITY_MISMATCH',
        'R392 policy snapshot identity/schema does not match this configured policy');
    }
    const schema = r392OwnDataField(snapshot, 'schema', readSet);
    const policyId = r392OwnDataField(snapshot, 'policyId', readSet);
    const version = r392OwnDataField(snapshot, 'version', readSet);
    const configSha256 = r392OwnDataField(snapshot, 'configSha256', readSet);
    const policyState = r392OwnDataField(snapshot, 'policyState', readSet);
    if (schema !== R392_STATE_SCHEMA
        || policyId !== identity.id
        || version !== identity.version
        || configSha256 !== identity.configSha256
        || policyState === null
        || !r392ReadSetStillCurrent(readSet)) {
      r392Error('R392_POLICY_STATE_IDENTITY_MISMATCH',
        'R392 policy snapshot identity/schema does not match this configured policy');
    }
    const prior = base.snapshotState();
    try {
      const result = base.restoreState(policyState);
      return {
        ...result,
        policyId: identity.id,
        version: identity.version,
        configSha256: identity.configSha256
      };
    } catch (error) {
      base.restoreState(prior);
      throw error;
    }
  }

  function describe() {
    return {
      ...base.describe(),
      id: identity.id,
      version: identity.version,
      configSha256: identity.configSha256,
      finalSentenceDebuffTargetValuePreference:
        'rank_only_current_legal_Final_Sentence_targets_by_the_canonical_capped_per_debuff_rider',
      finalSentenceDebuffTargetValueQualification:
        'conditional_simulator_policy_hypothesis_only_not_observed_opponent_targeting_or_server_target_legality;Inquisitor_only',
      finalSentenceDebuffCountSource:
        'same_response_current_target_public_debuffCount_enumerable_own_data_only',
      finalSentenceOwnCondemnHandling:
        'targetMarks_and_applier_identity_are_not_in_the_current_public_projection;enumerate_no_applicable_mark_or_one_Condemn_mark_on_one_candidate_recipient_without_probabilities;override_only_for_a_unique_winner_in_every_state',
      finalSentenceDebuffUnknownHandling:
        'when_any_current_legal_target_count_is_missing_inherited_accessor_malformed_or_unreadable_preserve_the_upstream_R376_choice',
      finalSentenceDebuffScore:
        'max(0,min(maxDebuffStacks,debuffCount)-ownCondemnMark);ranks_only_this_skill_rider_component_not_total_expected_damage',
      finalSentenceMaximumUnknownRecipients: R392_MAX_UNKNOWN_CONDEMN_RECIPIENTS,
      probabilitiesAssigned: false,
      liveSubmissionAuthorized: false
    };
  }

  return Object.freeze({
    id: identity.id,
    version: identity.version,
    configSha256: identity.configSha256,
    selectAction,
    snapshotState,
    restoreState,
    describe
  });
}

function createR392FinalSentenceDebuffTargetValuePolicyDescriptor(options = {}) {
  if (options == null) options = Object.create(null);
  if (!r392PlainRecord(options)) {
    r392Error('R392_POLICY_CONFIGURATION_INVALID', 'options must be a plain own-data record');
  }
  let keys;
  try {
    keys = Reflect.ownKeys(options);
  } catch (_error) {
    r392Error('R392_POLICY_CONFIGURATION_INVALID', 'options could not be safely inspected');
  }
  const safeOptions = Object.create(null);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (typeof key !== 'string' || !R392_OPTION_KEYS.has(key)) {
      r392Error('R392_POLICY_CONFIGURATION_INVALID', 'options contains an unsupported field');
    }
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(options, key);
    } catch (_error) {
      r392Error('R392_POLICY_CONFIGURATION_INVALID', 'options field could not be safely inspected');
    }
    if (!descriptor || descriptor.enumerable !== true || !r392HasOwn(descriptor, 'value')) {
      r392Error('R392_POLICY_CONFIGURATION_INVALID', 'options fields must be enumerable own data');
    }
    Object.defineProperty(safeOptions, key, {
      value: descriptor.value, enumerable: true, configurable: true, writable: true
    });
  }
  if (safeOptions.version !== undefined && safeOptions.version !== R392_POLICY_VERSION) {
    r392Error('R392_POLICY_VERSION_MISMATCH', 'R392 policy version is pinned and cannot be overridden');
  }

  const id = safeOptions.id === undefined
    ? 'veyra-r392-final-sentence-debuff-target-value-policy' : safeOptions.id;
  if (typeof id !== 'string' || !id.trim()) {
    r392Error('R392_POLICY_CONFIGURATION_INVALID', 'policy id must be a nonempty string');
  }
  const canonical = GameAI.getSkill(R392_SKILL);
  const riders = canonical && canonical.riders;
  if (!riders || typeof riders.perDebuffMultiplier !== 'number'
      || !Number.isFinite(riders.perDebuffMultiplier) || riders.perDebuffMultiplier <= 0) {
    r392Error('R392_CANONICAL_RIDER_UNAVAILABLE',
      'Final Sentence must retain its canonical positive perDebuffMultiplier rider');
  }
  const maxDebuffStacks = riders.maxDebuffStacks || 3;
  if (!Number.isSafeInteger(maxDebuffStacks) || maxDebuffStacks < 1) {
    r392Error('R392_CANONICAL_RIDER_UNAVAILABLE',
      'Final Sentence maxDebuffStacks must remain a positive safe integer');
  }

  const baseOptions = {
    id,
    version: R392_BASE_POLICY_VERSION,
    seed: safeOptions.seed === undefined ? 38701 : safeOptions.seed,
    profiles: safeOptions.profiles === undefined ? {} : safeOptions.profiles,
    defaultProfile: safeOptions.defaultProfile === undefined
      ? { rotationSlots: [R392_SKILL], targetType: 'st_low' } : safeOptions.defaultProfile,
    configuration: safeOptions.configuration === undefined ? {} : safeOptions.configuration
  };
  const initialBase = GameAI.createGameAiBehaviorPolicy(baseOptions);
  const rider = Object.freeze({
    perDebuffMultiplier: riders.perDebuffMultiplier,
    maxDebuffStacks
  });
  const identity = Object.freeze({
    id,
    version: R392_POLICY_VERSION,
    configSha256: GameAI.hashConfig({
      modelVersion: R392_POLICY_VERSION,
      basePolicyConfigSha256: initialBase.configSha256,
      skill: R392_SKILL,
      actorClass: R392_ACTOR_CLASS,
      perDebuffMultiplier: rider.perDebuffMultiplier,
      maxDebuffStacks: rider.maxDebuffStacks,
      condemnKnownness: 'one_unweighted_unknown_bit_per_structural_recipient',
      targetKnownness: 'enumerable_own_data_debuffCount_required_for_every_current_legal_target'
    })
  });
  return Object.freeze({
    id: identity.id,
    version: identity.version,
    configSha256: identity.configSha256,
    createPolicy: () => createR392PolicyInstance(baseOptions, identity, rider)
  });
}

module.exports = Object.freeze({
  R392_POLICY_VERSION,
  R392_BASE_POLICY_VERSION,
  createR392FinalSentenceDebuffTargetValuePolicyDescriptor
});
