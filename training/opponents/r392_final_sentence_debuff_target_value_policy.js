'use strict';

// R392 is an R824 game-managed response-policy alternative. It ranks only
// current Engine-issued Final Sentence candidates; it never creates targets,
// candidate handles, probabilities, or live-action permission.
// Capture every intrinsic used by the R392 snapshot boundary before caller-owned
// descriptors can execute Proxy traps and replace same-realm built-ins.
const R392_INTRINSICS = (() => {
  const objectGetPrototypeOf = Object.getPrototypeOf;
  const objectGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const objectDefineProperty = Object.defineProperty;
  const objectCreate = Object.create;
  const objectFreeze = Object.freeze;
  const objectIs = Object.is;
  const objectKeys = Object.keys;
  const reflectOwnKeys = Reflect.ownKeys;
  const reflectApply = Reflect.apply;
  const structuredCloneFunction = globalThis.structuredClone;
  const hasOwnProperty = Object.prototype.hasOwnProperty;
  const arrayIsArray = Array.isArray;
  const ArrayConstructor = Array;
  const NumberIsFinite = Number.isFinite;
  const NumberIsSafeInteger = Number.isSafeInteger;
  const StringConstructor = String;
  const TypeErrorConstructor = TypeError;
  const ErrorConstructor = Error;
  const mathMin = Math.min;
  const mathMax = Math.max;

  const arrayIteratorPrototype = objectGetPrototypeOf(
    reflectApply(Array.prototype[Symbol.iterator], [], [])
  );
  const mapIteratorPrototype = objectGetPrototypeOf(
    reflectApply(Map.prototype.entries, new Map(), [])
  );
  const setIteratorPrototype = objectGetPrototypeOf(
    reflectApply(Set.prototype.values, new Set(), [])
  );

  const prototypeTargets = [
    Object.prototype, Array.prototype, arrayIteratorPrototype,
    Map.prototype, mapIteratorPrototype, Set.prototype, setIteratorPrototype,
    String.prototype, Number.prototype, Boolean.prototype,
    Function.prototype, Date.prototype, RegExp.prototype,
    Error.prototype, TypeError.prototype, RangeError.prototype, Promise.prototype
  ];
  const constructorTargets = [
    Object, Array, Map, Set, String, Number, Boolean,
    Function, Date, RegExp, Math, JSON, Reflect,
    Error, TypeError, RangeError, Promise
  ];
  const globalNames = [
    'Object', 'Array', 'Map', 'Set', 'String', 'Number',
    'Boolean', 'Function', 'Date', 'RegExp', 'Math', 'JSON',
    'Reflect', 'Error', 'TypeError', 'RangeError', 'Promise', 'structuredClone'
  ];

  function captureDescriptorSet(target) {
    const keys = reflectOwnKeys(target);
    const descriptors = new ArrayConstructor(keys.length);
    for (let index = 0; index < keys.length; index += 1) {
      objectDefineProperty(descriptors, '' + index, {
        value: objectGetOwnPropertyDescriptor(target, keys[index]),
        enumerable: true, configurable: true, writable: true
      });
    }
    return {
      target,
      prototype: objectGetPrototypeOf(target),
      keys,
      descriptors
    };
  }

  const prototypeSnapshots = new ArrayConstructor(prototypeTargets.length);
  for (let index = 0; index < prototypeTargets.length; index += 1) {
    objectDefineProperty(prototypeSnapshots, '' + index, {
      value: captureDescriptorSet(prototypeTargets[index]),
      enumerable: true, configurable: true, writable: true
    });
  }
  const constructorSnapshots = new ArrayConstructor(constructorTargets.length);
  for (let index = 0; index < constructorTargets.length; index += 1) {
    objectDefineProperty(constructorSnapshots, '' + index, {
      value: captureDescriptorSet(constructorTargets[index]),
      enumerable: true, configurable: true, writable: true
    });
  }
  const globalDescriptors = new ArrayConstructor(globalNames.length);
  for (let index = 0; index < globalNames.length; index += 1) {
    objectDefineProperty(globalDescriptors, '' + index, {
      value: objectGetOwnPropertyDescriptor(globalThis, globalNames[index]),
      enumerable: true, configurable: true, writable: true
    });
  }
  return {
    objectGetPrototypeOf, objectGetOwnPropertyDescriptor, objectDefineProperty,
    objectCreate, objectFreeze, objectIs, objectKeys,
    objectPrototype: Object.prototype, arrayPrototype: Array.prototype,
    reflectOwnKeys, reflectApply, structuredCloneFunction, hasOwnProperty,
    arrayIsArray, ArrayConstructor, NumberIsFinite, NumberIsSafeInteger,
    StringConstructor, TypeErrorConstructor, ErrorConstructor, mathMin, mathMax,
    prototypeSnapshots, constructorSnapshots, globalNames, globalDescriptors
  };
})();

const GameAI = __require('training/opponents/game_ai_behavior_policy_r376.js');


const R392_POLICY_VERSION = 'r392-final-sentence-debuff-target-value-v1';
const R392_BASE_POLICY_VERSION = 'r376-r392-final-sentence-control-v1';
const R392_STATE_SCHEMA = 'veyra.r392.final_sentence_debuff_target_policy_state.v1';
const R392_SKILL = 'Final Sentence';
const R392_ACTOR_CLASS = 'Inquisitor';
const R392_OPTION_KEYS = [
  'id', 'version', 'seed', 'profiles', 'defaultProfile', 'configuration'
];
// PvP supports at most five opposing roster slots. Fail closed beyond that.
const R392_MAX_UNKNOWN_CONDEMN_RECIPIENTS = 5;
const R392_SNAPSHOT_FAILURE = {};

function r392HasOwn(value, key) {
  return R392_INTRINSICS.reflectApply(
    R392_INTRINSICS.hasOwnProperty, value, [key]
  );
}

function r392ArrayAppend(array, value) {
  R392_INTRINSICS.objectDefineProperty(array, '' + array.length, {
    value, enumerable: true, configurable: true, writable: true
  });
  return array;
}

function r392ArrayContains(array, value) {
  for (let index = 0; index < array.length; index += 1) {
    if (R392_INTRINSICS.objectIs(array[index], value)) return true;
  }
  return false;
}

function r392Error(code, message) {
  const error = new R392_INTRINSICS.TypeErrorConstructor(message);
  R392_INTRINSICS.objectDefineProperty(error, 'code', {
    value: code, enumerable: true, configurable: true, writable: true
  });
  throw error;
}

function r392SameDescriptor(current, expected) {
  if (!current || !expected
      || current.enumerable !== expected.enumerable
      || current.configurable !== expected.configurable) return false;
  const currentIsData = r392HasOwn(current, 'value');
  const expectedIsData = r392HasOwn(expected, 'value');
  if (currentIsData !== expectedIsData) return false;
  if (currentIsData) {
    return R392_INTRINSICS.objectIs(current.value, expected.value)
      && current.writable === expected.writable;
  }
  return current.get === expected.get && current.set === expected.set;
}

function r392DescriptorSetIntact(snapshot) {
  if (R392_INTRINSICS.objectGetPrototypeOf(snapshot.target) !== snapshot.prototype) {
    return false;
  }
  const keys = R392_INTRINSICS.reflectOwnKeys(snapshot.target);
  if (keys.length !== snapshot.keys.length) return false;
  for (let index = 0; index < snapshot.keys.length; index += 1) {
    let found = false;
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      if (R392_INTRINSICS.objectIs(keys[keyIndex], snapshot.keys[index])) {
        found = true;
        break;
      }
    }
    if (!found) return false;
    const current = R392_INTRINSICS.objectGetOwnPropertyDescriptor(
      snapshot.target, snapshot.keys[index]
    );
    if (!r392SameDescriptor(current, snapshot.descriptors[index])) return false;
  }
  return true;
}

function r392IntrinsicsIntact() {
  for (let index = 0; index < R392_INTRINSICS.prototypeSnapshots.length; index += 1) {
    if (!r392DescriptorSetIntact(R392_INTRINSICS.prototypeSnapshots[index])) return false;
  }
  for (let index = 0; index < R392_INTRINSICS.constructorSnapshots.length; index += 1) {
    if (!r392DescriptorSetIntact(R392_INTRINSICS.constructorSnapshots[index])) return false;
  }
  for (let index = 0; index < R392_INTRINSICS.globalNames.length; index += 1) {
    const current = R392_INTRINSICS.objectGetOwnPropertyDescriptor(
      globalThis, R392_INTRINSICS.globalNames[index]
    );
    if (!r392SameDescriptor(current, R392_INTRINSICS.globalDescriptors[index])) return false;
  }
  return true;
}

function r392PlainRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (R392_INTRINSICS.arrayIsArray(value)) return false;
    const prototype = R392_INTRINSICS.objectGetPrototypeOf(value);
    return prototype === R392_INTRINSICS.objectPrototype || prototype === null;
  } catch (_error) {
    return false;
  }
}

// Deeply detach only bounded, ordinary arrays and plain own-data records.
// Every source descriptor/prototype participates in the final read-set check.
// Symbols, accessors, sparse arrays, exotic prototypes, cycles and oversized
// projections are rejected rather than re-opened during R376 replay.
function r392SnapshotOwnDataTree(value, readSet, ancestors, budget, depth) {
  if (value === null || value === undefined
      || typeof value === 'string' || typeof value === 'boolean'
      || typeof value === 'number' || typeof value === 'bigint') return value;
  if (typeof value !== 'object' || depth > 24 || budget.nodes >= 12000) {
    return R392_SNAPSHOT_FAILURE;
  }
  for (let index = 0; index < ancestors.length; index += 1) {
    if (ancestors[index] === value) return R392_SNAPSHOT_FAILURE;
  }
  budget.nodes += 1;
  let isArray;
  let prototype;
  try {
    isArray = R392_INTRINSICS.arrayIsArray(value);
    prototype = R392_INTRINSICS.objectGetPrototypeOf(value);
  } catch (_error) {
    return R392_SNAPSHOT_FAILURE;
  }

  r392ArrayAppend(ancestors, value);
  let output;
  if (isArray) {
    if (prototype !== R392_INTRINSICS.arrayPrototype) {
      ancestors.length -= 1;
      return R392_SNAPSHOT_FAILURE;
    }
    let lengthDescriptor;
    let keys;
    try {
      lengthDescriptor = R392_INTRINSICS.objectGetOwnPropertyDescriptor(value, 'length');
      keys = R392_INTRINSICS.reflectOwnKeys(value);
    } catch (_error) {
      ancestors.length -= 1;
      return R392_SNAPSHOT_FAILURE;
    }
    if (!lengthDescriptor || !r392HasOwn(lengthDescriptor, 'value')
        || !R392_INTRINSICS.NumberIsSafeInteger(lengthDescriptor.value)
        || lengthDescriptor.value < 0 || lengthDescriptor.value > 10000
        || keys.length !== lengthDescriptor.value + 1) {
      ancestors.length -= 1;
      return R392_SNAPSHOT_FAILURE;
    }
    const length = lengthDescriptor.value;
    r392ArrayAppend(readSet, { object: value, prototype, keys });
    r392ArrayAppend(readSet, {
      object: value, key: 'length', prototype, descriptor: lengthDescriptor
    });
    output = new R392_INTRINSICS.ArrayConstructor(length);
    for (let index = 0; index < length; index += 1) {
      let descriptor;
      try {
        descriptor = R392_INTRINSICS.objectGetOwnPropertyDescriptor(value, '' + index);
      } catch (_error) {
        ancestors.length -= 1;
        return R392_SNAPSHOT_FAILURE;
      }
      if (!descriptor || descriptor.enumerable !== true || !r392HasOwn(descriptor, 'value')) {
        ancestors.length -= 1;
        return R392_SNAPSHOT_FAILURE;
      }
      r392ArrayAppend(readSet, {
        object: value, key: '' + index, prototype, descriptor
      });
      const child = r392SnapshotOwnDataTree(
        descriptor.value, readSet, ancestors, budget, depth + 1
      );
      if (child === R392_SNAPSHOT_FAILURE) {
        ancestors.length -= 1;
        return R392_SNAPSHOT_FAILURE;
      }
      R392_INTRINSICS.objectDefineProperty(output, '' + index, {
        value: child, enumerable: true, configurable: true, writable: true
      });
    }
  } else {
    if (prototype !== R392_INTRINSICS.objectPrototype && prototype !== null) {
      ancestors.length -= 1;
      return R392_SNAPSHOT_FAILURE;
    }
    let keys;
    try {
      keys = R392_INTRINSICS.reflectOwnKeys(value);
    } catch (_error) {
      ancestors.length -= 1;
      return R392_SNAPSHOT_FAILURE;
    }
    if (keys.length > 512) {
      ancestors.length -= 1;
      return R392_SNAPSHOT_FAILURE;
    }
    r392ArrayAppend(readSet, { object: value, prototype, keys });
    output = R392_INTRINSICS.objectCreate(null);
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      if (typeof key !== 'string') {
        ancestors.length -= 1;
        return R392_SNAPSHOT_FAILURE;
      }
      let descriptor;
      try {
        descriptor = R392_INTRINSICS.objectGetOwnPropertyDescriptor(value, key);
      } catch (_error) {
        ancestors.length -= 1;
        return R392_SNAPSHOT_FAILURE;
      }
      if (!descriptor || descriptor.enumerable !== true || !r392HasOwn(descriptor, 'value')) {
        ancestors.length -= 1;
        return R392_SNAPSHOT_FAILURE;
      }
      r392ArrayAppend(readSet, {
        object: value, key, prototype, descriptor
      });
      const child = r392SnapshotOwnDataTree(
        descriptor.value, readSet, ancestors, budget, depth + 1
      );
      if (child === R392_SNAPSHOT_FAILURE) {
        ancestors.length -= 1;
        return R392_SNAPSHOT_FAILURE;
      }
      R392_INTRINSICS.objectDefineProperty(output, key, {
        value: child, enumerable: true, configurable: true, writable: true
      });
    }
  }
  ancestors.length -= 1;
  return output;
}

function r392ReadSetStillCurrent(readSet) {
  for (let index = 0; index < readSet.length; index += 1) {
    const entry = readSet[index];
    try {
      if (R392_INTRINSICS.objectGetPrototypeOf(entry.object) !== entry.prototype) return false;
      if (entry.keys) {
        const currentKeys = R392_INTRINSICS.reflectOwnKeys(entry.object);
        if (currentKeys.length !== entry.keys.length) return false;
        for (let keyIndex = 0; keyIndex < entry.keys.length; keyIndex += 1) {
          let found = false;
          for (let currentIndex = 0; currentIndex < currentKeys.length; currentIndex += 1) {
            if (R392_INTRINSICS.objectIs(currentKeys[currentIndex], entry.keys[keyIndex])) {
              found = true;
              break;
            }
          }
          if (!found) return false;
        }
      } else if (!r392SameDescriptor(
        R392_INTRINSICS.objectGetOwnPropertyDescriptor(entry.object, entry.key),
        entry.descriptor
      )) {
        return false;
      }
    } catch (_error) {
      return false;
    }
  }
  return true;
}

function r392CreateDetachedInput(input) {
  const readSet = [];
  const snapshot = r392SnapshotOwnDataTree(
    input, readSet, [], { nodes: 0 }, 0
  );
  if (snapshot === R392_SNAPSHOT_FAILURE
      || !r392PlainRecord(snapshot)
      || !r392IntrinsicsIntact()) return null;

  // A descriptor walk alone cannot prove the graph is callback-free: a Proxy
  // nested late in the tree can mutate an earlier field from its descriptor
  // trap after that field has already been visited. The captured structured
  // clone operation rejects Proxy objects anywhere in the original graph.
  // Accessors/symbols/exotic records have already been rejected by the
  // descriptor-only snapshot above, so this probe invokes no caller getters.
  try {
    R392_INTRINSICS.structuredCloneFunction(input);
  } catch (_cloneError) {
    return null;
  }
  // Once cloning succeeds, the source contains no Proxy callbacks. Reconfirm
  // the complete descriptor/prototype/key read set after the rejection probe,
  // then return only the detached own-data projection.
  if (!r392ReadSetStillCurrent(readSet) || !r392IntrinsicsIntact()) return null;
  return snapshot;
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
      const cappedDebuffCount = R392_INTRINSICS.mathMin(maxDebuffStacks, targetRows[index].debuffCount);
      const score = R392_INTRINSICS.mathMax(0, cappedDebuffCount - (hasOwnCondemn ? 1 : 0));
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

function r392FindTargetRow(rows, targetRef) {
  for (let index = 0; index < rows.length; index += 1) {
    if (rows[index].targetRef === targetRef) return rows[index];
  }
  return null;
}

function r392CollectPreferredHandles(snapshot, selectedHandle, rider) {
  if (!r392PlainRecord(snapshot)) return null;
  const observation = snapshot.observation;
  const candidates = snapshot.candidates;
  if (!r392PlainRecord(observation)
      || !R392_INTRINSICS.arrayIsArray(candidates)
      || candidates.length === 0) return null;
  const perspective = observation.perspective;
  const units = observation.units;
  if (!r392PlainRecord(perspective) || !R392_INTRINSICS.arrayIsArray(units)) return null;
  const actorRef = perspective.actorRef;
  if (typeof actorRef !== 'string' || !actorRef) return null;

  let actor = null;
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index];
    if (!r392PlainRecord(unit) || typeof unit.ref !== 'string' || !unit.ref) return null;
    if (unit.ref === actorRef) {
      if (actor !== null) return null;
      actor = unit;
    }
  }
  if (!actor || actor.side !== 'self'
      || !r392PlainRecord(actor.public)
      || actor.public.class !== R392_ACTOR_CLASS) return null;

  const skillRows = [];
  const targetRows = [];
  let selectedHandleFound = false;
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    if (!r392PlainRecord(candidate) || typeof candidate.skill !== 'string') return null;
    if (candidate.skill !== R392_SKILL) continue;
    if ((candidate.kind !== 'atk' && candidate.kind !== 'attack')
        || typeof candidate.target !== 'string' || !candidate.target
        || candidate.handle !== 'candidate:' + index) return null;
    if (candidate.handle === selectedHandle) selectedHandleFound = true;
    r392ArrayAppend(skillRows, {
      handle: candidate.handle,
      targetRef: candidate.target
    });

    if (r392FindTargetRow(targetRows, candidate.target) === null) {
      if (targetRows.length >= R392_MAX_UNKNOWN_CONDEMN_RECIPIENTS) return null;
      let target = null;
      for (let unitIndex = 0; unitIndex < units.length; unitIndex += 1) {
        if (units[unitIndex].ref === candidate.target) {
          if (target !== null) return null;
          target = units[unitIndex];
        }
      }
      if (!target || target.side !== 'opponent'
          || !r392PlainRecord(target.public)) return null;
      const targetPublic = target.public;
      const debuffCount = targetPublic.debuffCount;
      if (targetPublic.alive !== true
          || typeof targetPublic.hp !== 'number'
          || !R392_INTRINSICS.NumberIsFinite(targetPublic.hp)
          || targetPublic.hp <= 0
          || typeof debuffCount !== 'number'
          || !R392_INTRINSICS.NumberIsSafeInteger(debuffCount)
          || debuffCount < 0) return null;
      r392ArrayAppend(targetRows, {
        targetRef: candidate.target,
        debuffCount
      });
    }
  }
  if (!selectedHandleFound || skillRows.length === 0) return null;
  const robustWinner = r392RobustCondemnWinner(targetRows, rider.maxDebuffStacks);
  if (robustWinner === null) return null;

  const preferredHandles = [];
  for (let index = 0; index < skillRows.length; index += 1) {
    if (skillRows[index].targetRef === robustWinner) {
      r392ArrayAppend(preferredHandles, skillRows[index].handle);
    }
  }
  return {
    preferredHandles,
    snapshot,
    candidates
  };
}

function createR392PolicyInstance(baseOptions, identity, rider) {
  const base = GameAI.createGameAiBehaviorPolicy(baseOptions);

  function selectAction(input) {
    // Validate and detach before the maintained R376 selector can read any
    // caller-owned field. Invalid/Proxy input must not be passed to R376 as a
    // fallback because its ordinary selector intentionally reads its input.
    const snapshot = r392CreateDetachedInput(input);
    if (!snapshot) {
      r392Error('R392_SELECTOR_INPUT_INVALID',
        'R392 selector input must be a stable plain own-data tree without Proxy or accessor state');
    }
    const stateBefore = base.snapshotState();
    const firstHandle = base.selectAction(snapshot);
    const ranking = r392CollectPreferredHandles(snapshot, firstHandle, rider);
    if (!ranking || r392ArrayContains(ranking.preferredHandles, firstHandle)) return firstHandle;

    // The only records passed into replay are the descriptor-verified detached
    // tree. If caller traps changed shared intrinsics, do not re-enter R376.
    if (!r392IntrinsicsIntact()) return firstHandle;
    const stateAfterFirst = base.snapshotState();
    const preferredCandidates = [];
    const preferredHandles = ranking.preferredHandles;
    for (let index = 0; index < ranking.candidates.length; index += 1) {
      const candidate = ranking.candidates[index];
      if (candidate.skill !== R392_SKILL
          || r392ArrayContains(preferredHandles, candidate.handle)) {
        r392ArrayAppend(preferredCandidates, candidate);
      }
    }

    const filteredInput = R392_INTRINSICS.objectCreate(null);
    R392_INTRINSICS.objectDefineProperty(filteredInput, 'observation', {
      value: ranking.snapshot.observation,
      enumerable: true, configurable: true, writable: true
    });
    R392_INTRINSICS.objectDefineProperty(filteredInput, 'candidates', {
      value: preferredCandidates,
      enumerable: true, configurable: true, writable: true
    });
    if (r392HasOwn(ranking.snapshot, 'ply')) {
      R392_INTRINSICS.objectDefineProperty(filteredInput, 'ply', {
        value: ranking.snapshot.ply,
        enumerable: true, configurable: true, writable: true
      });
    }

    try {
      base.restoreState(stateBefore);
      const preferredHandle = base.selectAction(filteredInput);
      if (r392ArrayContains(preferredHandles, preferredHandle)) return preferredHandle;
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
    const detached = r392CreateDetachedInput(snapshot);
    if (!detached
        || detached.schema !== R392_STATE_SCHEMA
        || detached.policyId !== identity.id
        || detached.version !== identity.version
        || detached.configSha256 !== identity.configSha256
        || detached.policyState === null
        || detached.policyState === undefined) {
      r392Error('R392_POLICY_STATE_IDENTITY_MISMATCH',
        'R392 policy snapshot identity/schema does not match this configured policy');
    }
    const prior = base.snapshotState();
    try {
      const result = base.restoreState(detached.policyState);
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
      finalSentenceMaximumUnknownCondemnRecipients: R392_MAX_UNKNOWN_CONDEMN_RECIPIENTS,
      finalSentenceOwnCondemnHandling:
        'targetMarks_and_applier_identity_are_not_in_the_current_public_projection;enumerate_no_applicable_mark_or_one_Condemn_mark_on_one_candidate_recipient_without_probabilities;override_only_for_a_unique_winner_in_every_state',
      finalSentenceDebuffUnknownHandling:
        'missing_or_malformed_own_data_debuffCount_preserves_upstream_R376_choice;inherited_accessor_non_enumerable_Proxy_or_uncloneable_selector_input_throws_R392_SELECTOR_INPUT_INVALID_before_R376',
      finalSentenceDebuffScore:
        'max(0,min(maxDebuffStacks,debuffCount)-ownCondemnMark);ranks_only_this_skill_rider_component_not_total_expected_damage',
      probabilitiesAssigned: false,
      liveSubmissionAuthorized: false
    };
  }

  return R392_INTRINSICS.objectFreeze({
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
  const detachedOptions = options == null
    ? R392_INTRINSICS.objectCreate(null)
    : r392CreateDetachedInput(options);
  if (!detachedOptions) {
    r392Error('R392_POLICY_CONFIGURATION_INVALID', 'options must be a bounded plain own-data record');
  }
  const optionKeys = R392_INTRINSICS.reflectOwnKeys(detachedOptions);
  for (let index = 0; index < optionKeys.length; index += 1) {
    const key = optionKeys[index];
    let supported = false;
    for (let optionIndex = 0; optionIndex < R392_OPTION_KEYS.length; optionIndex += 1) {
      if (key === R392_OPTION_KEYS[optionIndex]) { supported = true; break; }
    }
    if (typeof key !== 'string' || !supported) {
      r392Error('R392_POLICY_CONFIGURATION_INVALID', 'options contains an unsupported field');
    }
  }
  if (detachedOptions.version !== undefined && detachedOptions.version !== R392_POLICY_VERSION) {
    r392Error('R392_POLICY_VERSION_MISMATCH', 'R392 policy version is pinned and cannot be overridden');
  }

  const id = detachedOptions.id === undefined
    ? 'veyra-r392-final-sentence-debuff-target-value-policy' : detachedOptions.id;
  if (typeof id !== 'string' || id.trim().length === 0) {
    r392Error('R392_POLICY_CONFIGURATION_INVALID', 'policy id must be a nonempty string');
  }
  const canonical = GameAI.getSkill(R392_SKILL);
  const riders = canonical && canonical.riders;
  if (!riders || typeof riders.perDebuffMultiplier !== 'number'
      || !R392_INTRINSICS.NumberIsFinite(riders.perDebuffMultiplier)
      || riders.perDebuffMultiplier <= 0) {
    r392Error('R392_CANONICAL_RIDER_UNAVAILABLE',
      'Final Sentence must retain its canonical positive perDebuffMultiplier rider');
  }
  const maxDebuffStacks = riders.maxDebuffStacks || 3;
  if (!R392_INTRINSICS.NumberIsSafeInteger(maxDebuffStacks) || maxDebuffStacks < 1) {
    r392Error('R392_CANONICAL_RIDER_UNAVAILABLE',
      'Final Sentence maxDebuffStacks must remain a positive safe integer');
  }

  const baseOptions = {
    id,
    version: R392_BASE_POLICY_VERSION,
    seed: detachedOptions.seed === undefined ? 38701 : detachedOptions.seed,
    profiles: detachedOptions.profiles === undefined ? {} : detachedOptions.profiles,
    defaultProfile: detachedOptions.defaultProfile === undefined
      ? { rotationSlots: [R392_SKILL], targetType: 'st_low' } : detachedOptions.defaultProfile,
    configuration: detachedOptions.configuration === undefined ? {} : detachedOptions.configuration
  };
  const initialBase = GameAI.createGameAiBehaviorPolicy(baseOptions);
  const rider = R392_INTRINSICS.objectFreeze({
    perDebuffMultiplier: riders.perDebuffMultiplier,
    maxDebuffStacks
  });
  const identity = R392_INTRINSICS.objectFreeze({
    id,
    version: R392_POLICY_VERSION,
    configSha256: GameAI.hashConfig({
      modelVersion: R392_POLICY_VERSION,
      basePolicyConfigSha256: initialBase.configSha256,
      skill: R392_SKILL,
      actorClass: R392_ACTOR_CLASS,
      perDebuffMultiplier: rider.perDebuffMultiplier,
      maxDebuffStacks: rider.maxDebuffStacks,
      condemnKnownness: 'no_mark_or_one_unweighted_unknown_mark_among_structural_recipients',
      targetKnownness: 'enumerable_own_data_debuffCount_required_for_every_current_legal_target'
    })
  });
  return R392_INTRINSICS.objectFreeze({
    id: identity.id,
    version: identity.version,
    configSha256: identity.configSha256,
    createPolicy: () => createR392PolicyInstance(baseOptions, identity, rider)
  });
}

module.exports = R392_INTRINSICS.objectFreeze({
  R392_POLICY_VERSION,
  R392_BASE_POLICY_VERSION,
  createR392FinalSentenceDebuffTargetValuePolicyDescriptor
});
