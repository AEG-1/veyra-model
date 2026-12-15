
'use strict';

/**
 * Compose one Engine-controlled actor with independently stateful game-managed
 * teammates on the same side. The opposing side remains a normal
 * game-managed policy. This adapter delegates to existing policies and never
 * creates, expands, or repairs a legal-action set.
 *
 * Qualification is intentionally limited to synthetic scheduled-match
 * integration. It does not authenticate the game-managed profile, legal-action
 * provider, combat root, or real-match transfer.
 */

const crypto = nativeRequire('crypto');

const STATE_SCHEMA = 'veyra.engine_plus_game_managed_side_policy_state_r377_v1';
const POLICY_VERSION = 'r377-engine-plus-game-managed-side-v1';

function isRecord(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
  return structuredClone(value);
}

function descriptorError(label, field, reason) {
  const error = new TypeError(label + '.' + field + ' ' + reason);
  error.code = 'R377_COMPONENT_POLICY_DESCRIPTOR_INVALID';
  return error;
}

function hasPrototypeDataProperty(value, field, label) {
  const visited = new Set();
  let prototype;
  try {
    prototype = Object.getPrototypeOf(value);
  } catch (_error) {
    throw descriptorError(label, field, 'prototype chain could not be inspected safely');
  }
  let depth = 0;
  while (prototype !== null) {
    if ((typeof prototype !== 'object' && typeof prototype !== 'function')
        || visited.has(prototype) || depth >= 64) {
      throw descriptorError(label, field, 'prototype chain is invalid or exceeds the inspection bound');
    }
    visited.add(prototype);
    depth += 1;
    let inheritedDescriptor;
    try {
      inheritedDescriptor = Object.getOwnPropertyDescriptor(prototype, field);
    } catch (_error) {
      throw descriptorError(label, field, 'prototype property could not be inspected safely');
    }
    if (inheritedDescriptor) return true;
    try {
      prototype = Object.getPrototypeOf(prototype);
    } catch (_error) {
      throw descriptorError(label, field, 'prototype chain could not be inspected safely');
    }
  }
  return false;
}

function ownDataProperty(value, field, label, optional = false) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(value, field);
  } catch (_error) {
    throw descriptorError(label, field, 'could not be inspected safely');
  }
  if (!descriptor) {
    const inherited = hasPrototypeDataProperty(value, field, label);
    if (optional && !inherited) return undefined;
    throw descriptorError(label, field, inherited
      ? 'must be an own data property; inherited callbacks are not accepted'
      : 'must be an own data property');
  }
  if (!Object.hasOwn(descriptor, 'value')) {
    throw descriptorError(label, field, 'must be an own data property; accessors are not accepted');
  }
  return descriptor.value;
}

function anchorPolicyReflection(value, label) {
  let prototype;
  try {
    // Close the Proxy reflection boundary before trusting an absent optional
    // hook. A Proxy cannot claim a false prototype once its target is
    // non-extensible; if it cannot be sealed, fail closed.
    if (Object.isExtensible(value)) Object.preventExtensions(value);
    if (Object.isExtensible(value)) {
      throw new TypeError('policy object remained extensible');
    }
    prototype = Object.getPrototypeOf(value);
  } catch (_error) {
    throw descriptorError(label, 'policy', 'must expose a stable non-extensible object and prototype');
  }
  // Component callbacks are own-data properties. Accept only ordinary object
  // roots; custom/proxy prototype layers are not a trusted policy factory
  // boundary and cannot be used to hide inherited state hooks.
  if (prototype !== Object.prototype && prototype !== null) {
    throw descriptorError(label, 'policy', 'must use Object.prototype or null; inherited policy surfaces are not accepted');
  }
}

function policyDescriptor(policy, label) {
  if (!isRecord(policy)) {
    throw new TypeError(label + ' must be an ordinary policy object');
  }
  anchorPolicyReflection(policy, label);
  const id = ownDataProperty(policy, 'id', label);
  const version = ownDataProperty(policy, 'version', label);
  const configSha256 = ownDataProperty(policy, 'configSha256', label);
  const selectAction = ownDataProperty(policy, 'selectAction', label);
  const snapshotState = ownDataProperty(policy, 'snapshotState', label, true);
  const restoreState = ownDataProperty(policy, 'restoreState', label, true);
  if (typeof id !== 'string' || !id.trim()
      || typeof version !== 'string' || !version.trim()
      || typeof configSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(configSha256)
      || typeof selectAction !== 'function') {
    throw new TypeError(label + ' requires own-data id, version, SHA-256 configSha256 and synchronous selectAction');
  }
  if (snapshotState != null && typeof snapshotState !== 'function') {
    throw new TypeError(label + ' snapshotState must be a function when supplied');
  }
  if (restoreState != null && typeof restoreState !== 'function') {
    throw new TypeError(label + ' restoreState must be a function when supplied');
  }
  const hasSnapshot = typeof snapshotState === 'function';
  const hasRestore = typeof restoreState === 'function';
  if (hasSnapshot !== hasRestore) {
    throw new TypeError(label + ' must provide both snapshotState and restoreState, or neither');
  }
  return Object.freeze({
    id,
    version,
    configSha256: configSha256.toLowerCase(),
    stateful: hasSnapshot,
    selectAction,
    snapshotState: hasSnapshot ? snapshotState : null,
    restoreState: hasRestore ? restoreState : null
  });
}
function hashIdentity(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
}

function identityStillMatches(policy, expected, label) {
  const actual = policyDescriptor(policy, label);
  const changedCallbacks = {
    selectAction: actual.selectAction !== expected.selectAction,
    snapshotState: actual.snapshotState !== expected.snapshotState,
    restoreState: actual.restoreState !== expected.restoreState
  };
  if (actual.id !== expected.id || actual.version !== expected.version
      || actual.configSha256 !== expected.configSha256 || actual.stateful !== expected.stateful
      || Object.values(changedCallbacks).some(Boolean)) {
    const error = new Error(label + ' identity or callback references changed after hybrid policy construction');
    error.code = 'R377_COMPONENT_POLICY_IDENTITY_CHANGED';
    error.expected = {
      id: expected.id,
      version: expected.version,
      configSha256: expected.configSha256,
      stateful: expected.stateful
    };
    error.actual = {
      id: actual.id,
      version: actual.version,
      configSha256: actual.configSha256,
      stateful: actual.stateful
    };
    error.changedCallbacks = changedCallbacks;
    throw error;
  }
}
function readActorRef(input, rosterSize) {
  if (!isRecord(input) || !isRecord(input.observation)
      || !isRecord(input.observation.perspective) || !Array.isArray(input.candidates)
      || input.candidates.length === 0) {
    throw new TypeError('actor-observable selector input with nonempty legal candidates is required');
  }
  const actorRef = String(input.observation.perspective.actorRef || '');
  const match = /^self:([1-5])$/.exec(actorRef);
  if (!match || Number(match[1]) > rosterSize) {
    const error = new TypeError(`actorRef must be a structural self:1..self:${rosterSize} reference`);
    error.code = 'R377_ACTOR_REF_INVALID';
    error.actorRef = actorRef;
    throw error;
  }
  const handles = input.candidates.map((candidate, index) => {
    const handle = candidate?.handle;
    if (typeof handle !== 'string' || !/^candidate:\d+$/.test(handle)) {
      throw new TypeError(`candidate ${index} has no structural candidate handle`);
    }
    return handle;
  });
  if (new Set(handles).size !== handles.length) {
    const error = new Error('candidate handles must be unique within the current legal set');
    error.code = 'R377_DUPLICATE_CANDIDATE_HANDLE';
    throw error;
  }
  return { actorRef, handles: new Set(handles) };
}

function stateSnapshot(policy, descriptor) {
  return descriptor.stateful
    ? { stateful: true, state: clone(Reflect.apply(descriptor.snapshotState, policy, [])) }
    : { stateful: false, state: null };
}

function validateStatePart(part, descriptor, label) {
  if (!isRecord(part) || part.stateful !== descriptor.stateful) {
    throw new TypeError(`${label} statefulness does not match the configured component policy`);
  }
  if (descriptor.stateful && !Object.hasOwn(part, 'state')) {
    throw new TypeError(`${label} state snapshot is missing`);
  }
  if (!descriptor.stateful && part.state !== null) {
    throw new TypeError(`${label} stateless component must not carry mutable state`);
  }
}

function createEnginePlusGameManagedSidePolicy({
  id,
  version = POLICY_VERSION,
  engineActorRef,
  rosterSize,
  enginePolicy,
  gameManagedPolicy
} = {}) {
  if (typeof id !== 'string' || !id.trim() || typeof version !== 'string' || !version.trim()) {
    throw new TypeError('hybrid policy id and version must be nonempty strings');
  }
  if (![1, 5].includes(rosterSize)) throw new RangeError('rosterSize must be 1 for 1v1 or 5 for 5v5');
  if (typeof engineActorRef !== 'string' || !new RegExp(`^self:[1-${rosterSize}]$`).test(engineActorRef)) {
    throw new TypeError(`engineActorRef must be a structural self:1..self:${rosterSize} reference`);
  }

  const engineDescriptor = policyDescriptor(enginePolicy, 'enginePolicy');
  const gameManagedDescriptor = policyDescriptor(gameManagedPolicy, 'gameManagedPolicy');
  // Callback references are process-local guards, not serialized policy
  // identity. Keep the historical four-field component identity so R377
  // config digests remain byte-for-byte stable.
  const componentIdentity = descriptor => Object.freeze({
    id: descriptor.id,
    version: descriptor.version,
    configSha256: descriptor.configSha256,
    stateful: descriptor.stateful
  });
  const identity = Object.freeze({
    schema: 'veyra.engine_plus_game_managed_side_policy_r377_v1',
    id,
    version,
    engineActorRef,
    rosterSize,
    enginePolicy: componentIdentity(engineDescriptor),
    gameManagedPolicy: componentIdentity(gameManagedDescriptor)
  });
  const configSha256 = hashIdentity(identity);

  function componentSnapshot() {
    identityStillMatches(enginePolicy, engineDescriptor, 'enginePolicy');
    identityStillMatches(gameManagedPolicy, gameManagedDescriptor, 'gameManagedPolicy');
    return {
      engine: stateSnapshot(enginePolicy, engineDescriptor),
      gameManaged: stateSnapshot(gameManagedPolicy, gameManagedDescriptor)
    };
  }

  function restoreComponentSnapshots(parts) {
    const restoreOrder = [
      { policy: enginePolicy, descriptor: engineDescriptor, part: parts.engine, label: 'enginePolicy' },
      { policy: gameManagedPolicy, descriptor: gameManagedDescriptor, part: parts.gameManaged, label: 'gameManagedPolicy' }
    ];
    for (const item of restoreOrder) validateStatePart(item.part, item.descriptor, item.label);

    const before = componentSnapshot();
    const attempted = [];
    try {
      for (const item of restoreOrder) {
        if (!item.descriptor.stateful) continue;
        attempted.push(item);
        Reflect.apply(item.descriptor.restoreState, item.policy, [clone(item.part.state)]);
      }
    } catch (error) {
      const rollbackErrors = [];
      for (const item of attempted.reverse()) {
        try { Reflect.apply(item.descriptor.restoreState, item.policy, [clone(before[item.label === 'enginePolicy' ? 'engine' : 'gameManaged'].state)]); }
        catch (rollbackError) { rollbackErrors.push(rollbackError); }
      }
      if (rollbackErrors.length) {
        const combined = new Error('hybrid policy restore failed and component rollback was incomplete');
        combined.code = 'R377_HYBRID_RESTORE_ROLLBACK_FAILED';
        combined.cause = error;
        combined.rollbackErrors = rollbackErrors;
        throw combined;
      }
      throw error;
    }
  }

  function selectAction(input) {
    identityStillMatches(enginePolicy, engineDescriptor, 'enginePolicy');
    identityStillMatches(gameManagedPolicy, gameManagedDescriptor, 'gameManagedPolicy');
    const { actorRef, handles } = readActorRef(input, rosterSize);
    const selectedComponent = actorRef === engineActorRef ? enginePolicy : gameManagedPolicy;
    const selectedDescriptor = actorRef === engineActorRef ? engineDescriptor : gameManagedDescriptor;
    const selectedRole = actorRef === engineActorRef ? 'engine' : 'game_managed';
    const selectedHandle = Reflect.apply(selectedDescriptor.selectAction, selectedComponent, [input]);
    if (selectedHandle && typeof selectedHandle.then === 'function') {
      const error = new TypeError(`${selectedRole} policy ${selectedComponent.id} must be synchronous`);
      error.code = 'R377_ASYNC_POLICY_NOT_SUPPORTED';
      throw error;
    }
    if (typeof selectedHandle !== 'string' || !handles.has(selectedHandle)) {
      const error = new RangeError(`${selectedRole} policy selected outside the current engine-generated legal candidates`);
      error.code = 'R377_HYBRID_SELECTION_OUTSIDE_CANDIDATES';
      error.policyId = selectedComponent.id;
      error.actorRef = actorRef;
      error.selectedHandle = selectedHandle ?? null;
      throw error;
    }
    return selectedHandle;
  }

  return Object.freeze({
    id,
    version,
    configSha256,
    engineActorRef,
    rosterSize,
    selectAction,
    snapshotState() {
      return {
        schema: STATE_SCHEMA,
        policyId: id,
        version,
        configSha256,
        engineActorRef,
        rosterSize,
        components: componentSnapshot()
      };
    },
    restoreState(snapshot) {
      if (!isRecord(snapshot) || snapshot.schema !== STATE_SCHEMA
          || snapshot.policyId !== id || snapshot.version !== version
          || snapshot.configSha256 !== configSha256 || snapshot.engineActorRef !== engineActorRef
          || snapshot.rosterSize !== rosterSize || !isRecord(snapshot.components)) {
        const error = new Error('hybrid policy snapshot identity/schema does not match this configured Engine/game-managed composition');
        error.code = 'R377_POLICY_STATE_IDENTITY_MISMATCH';
        throw error;
      }
      identityStillMatches(enginePolicy, engineDescriptor, 'enginePolicy');
      identityStillMatches(gameManagedPolicy, gameManagedDescriptor, 'gameManagedPolicy');
      restoreComponentSnapshots(snapshot.components);
      return { restored: true, policyId: id, configSha256 };
    },
    describe() {
      return {
        schema: identity.schema,
        id,
        version,
        configSha256,
        rosterSize,
        engineActorRef,
        enginePolicy: engineDescriptor,
        gameManagedPolicy: gameManagedDescriptor,
        routing: 'one_explicit_actor_to_engine_policy_all_other_same-side_actors_to_independent_game_managed_policy',
        legalActionBoundary: 'delegates_only_current_actor_observable_candidates_no_action_generation_or_expansion',
        qualification: 'synthetic_scheduled_match_integration_only_not_source_authenticated'
      };
    }
  });
}

module.exports = {
  STATE_SCHEMA,
  POLICY_VERSION,
  createEnginePlusGameManagedSidePolicy
};

