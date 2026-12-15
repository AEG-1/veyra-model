const SourceResponseIdentity = __require("runtime/adapters/source_response_identity.js");

  const SCHEMA = 'veyra.current_viewer_skill_descriptor_binding.r420.v1';
  const METADATA_SCHEMA = 'veyra.current_viewer_skill_descriptor_metadata.r422.v1';
  
  function error(code, message, details = {}) {
    const e = new Error(message);
    e.code = code;
    Object.assign(e, details);
    return e;
  }
  
  function own(value, key) {
    return Object.prototype.hasOwnProperty.call(value, key);
  }
  
  function firstOwn(value, keys, index = 0) {
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor) continue;
      if (!own(descriptor, 'value')) {
        const field = `me.skills[${index}].${key}`;
        throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
          `${field} must be an own data property`, {
            field, path: field, present: true, valueType: 'accessor'
          });
      }
      return { present: true, key, value: descriptor.value };
    }
    return { present: false, key: null, value: null };
  }
  
  // Numeric metadata accepts the existing JavaScript primitive conversion
  // domain, but must never invoke caller-controlled object/function coercion.
  // Descriptor access is checked by firstOwn(); this is the value-type guard
  // after that own-data read.
  function numericPrimitive(value, field, code, description) {
    const valueType = value === null ? 'null' : typeof value;
    if (valueType === 'object' || valueType === 'function' || valueType === 'symbol') {
      throw error(code, `${field} ${description}`, { field, valueType });
    }
    try {
      return Number(value);
    } catch {
      throw error(code, `${field} ${description}`, { field, valueType });
    }
  }

  function optionalNumber(value, field, { integer = false, min = -Infinity } = {}) {
    if (value == null || value === '') return null;
    const n = numericPrimitive(value, field, 'R420_SKILL_DESCRIPTOR_NUMBER_INVALID',
      'must be a finite ' + (integer ? 'safe integer' : 'number') + ' >= ' + min);
    if (!Number.isFinite(n) || (integer && !Number.isSafeInteger(n)) || n < min) {
      throw error('R420_SKILL_DESCRIPTOR_NUMBER_INVALID',
        `${field} must be a finite ${integer ? 'safe integer' : 'number'} >= ${min}`,
        { field, valueType: typeof value });
    }
    return n;
  }
  
  function optionalBoolean(value, field) {
    if (value == null || value === '') return null;
    if (value === true || value === 1 || value === '1') return true;
    if (value === false || value === 0 || value === '0') return false;
    throw error('R420_SKILL_DESCRIPTOR_BOOLEAN_INVALID', `${field} must be boolean or 0/1`, { field, value });
  }
  
  function optionalText(value, field) {
    if (value == null || value === '') return null;
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw error('R420_SKILL_DESCRIPTOR_TEXT_INVALID', `${field} must be a string or number`, { field, valueType: typeof value });
    }
    return String(value);
  }
  
  const MAX_R420_JSON_ARRAY_LENGTH = 65536;
  const OMIT_JSON_VALUE = Symbol('omit-json-value');

  function ownArrayPropertyDescriptor(value, property, field) {
    try {
      return Object.getOwnPropertyDescriptor(value, property);
    } catch (_reflectionError) {
      throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
        `${field} could not be inspected`, {
          field, path: field, present: false, valueType: 'reflection_error'
        });
    }
  }

  function inheritedArraySlotExists(value, property, field) {
    let prototype;
    try {
      prototype = Object.getPrototypeOf(value);
    } catch (_reflectionError) {
      throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
        `${field} prototype chain could not be inspected`, {
          field, path: field, present: false, valueType: 'reflection_error'
        });
    }
    const seen = new Set([value]);
    let depth = 0;
    while (prototype !== null) {
      if (seen.has(prototype)) {
        throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
          `${field} prototype chain contains a cycle`, {
            field, path: field, present: false, valueType: 'prototype_cycle'
          });
      }
      if (depth >= 128) {
        throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
          `${field} prototype chain exceeds the inspection limit`, {
            field, path: field, present: false, valueType: 'prototype_depth_limit'
          });
      }
      seen.add(prototype);
      depth += 1;

      let inherited;
      try {
        inherited = Object.getOwnPropertyDescriptor(prototype, property);
      } catch (_reflectionError) {
        throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
          `${field} inherited slot could not be inspected`, {
            field, path: field, present: false, valueType: 'reflection_error'
          });
      }
      if (inherited) return true;
      try {
        prototype = Object.getPrototypeOf(prototype);
      } catch (_reflectionError) {
        throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
          `${field} prototype chain could not be inspected`, {
            field, path: field, present: false, valueType: 'reflection_error'
          });
      }
    }
    return false;
  }

  // Trust boundary: in the maintained current-viewer path, raw descriptors and
  // nested arrays/records are values returned by the native Response.json() parser
  // in game_client_action_transport.readBattleState(). This is not a generic
  // serializer for arbitrary caller-supplied JavaScript graphs or Proxies. A Proxy
  // can legally lie consistently from getPrototypeOf/getOwnPropertyDescriptor;
  // such objects are outside this input contract. The descriptor checks below
  // remain defense in depth for detectable accessors/reflection failures.
  function cloneOwnJsonValue(value, field, seen) {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'undefined' || typeof value === 'function' || typeof value === 'symbol') {
      return OMIT_JSON_VALUE;
    }
    if (typeof value === 'bigint') {
      throw error('R420_SKILL_DESCRIPTOR_JSON_INVALID', `${field} must be JSON serializable`, { field });
    }
    if (typeof value !== 'object') return OMIT_JSON_VALUE;
    if (seen.has(value)) {
      throw error('R420_SKILL_DESCRIPTOR_JSON_INVALID', `${field} must not contain a cycle`, { field });
    }
    seen.add(value);
    let result;
    if (Array.isArray(value)) {
      result = [];
      const lengthField = `${field}.length`;
      const lengthDescriptor = ownArrayPropertyDescriptor(value, 'length', lengthField);
      if (!lengthDescriptor || !own(lengthDescriptor, 'value')
          || typeof lengthDescriptor.value !== 'number'
          || !Number.isSafeInteger(lengthDescriptor.value) || lengthDescriptor.value < 0) {
        const valueType = !lengthDescriptor ? 'missing'
          : !own(lengthDescriptor, 'value') ? 'accessor' : typeof lengthDescriptor.value;
        throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
          `${lengthField} must be an own nonnegative safe-integer data property`, {
            field: lengthField, path: lengthField, present: Boolean(lengthDescriptor), valueType
          });
      }
      const length = lengthDescriptor.value;
      if (length > MAX_R420_JSON_ARRAY_LENGTH) {
        throw error('R420_SKILL_DESCRIPTOR_JSON_INVALID',
          `${lengthField} exceeds the maximum supported array length`, {
            field: lengthField, path: lengthField,
            valueType: 'array_length_limit',
            maximumLength: MAX_R420_JSON_ARRAY_LENGTH
          });
      }
      for (let index = 0; index < length; index += 1) {
        const itemField = `${field}[${index}]`;
        const descriptor = ownArrayPropertyDescriptor(value, String(index), itemField);
        if (!descriptor) {
          if (inheritedArraySlotExists(value, String(index), itemField)) {
            throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
              `${itemField} must not be inherited`, {
                field: itemField, path: itemField, present: false, valueType: 'inherited'
              });
          }
          result.push(null);
          continue;
        }
        if (!own(descriptor, 'value')) {
          throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
            `${itemField} must be an own data property`, {
              field: itemField, path: itemField, present: true, valueType: 'accessor'
            });
        }
        const cloned = cloneOwnJsonValue(descriptor.value, itemField, seen);
        result.push(cloned === OMIT_JSON_VALUE ? null : cloned);
      }
    } else {
      result = {};
      for (const key of Object.keys(value)) {
        const itemField = `${field}.${key}`;
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor) continue;
        if (!own(descriptor, 'value')) {
          throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
            `${itemField} must be an own data property`, {
              field: itemField, path: itemField, present: true, valueType: 'accessor'
            });
        }
        const cloned = cloneOwnJsonValue(descriptor.value, itemField, seen);
        if (cloned !== OMIT_JSON_VALUE) {
          Object.defineProperty(result, key, {
            value: cloned, enumerable: true, writable: true, configurable: true
          });
        }
      }
    }
    seen.delete(value);
    return result;
  }

  function jsonValue(value, field) {
    if (value == null) return null;
    const cloned = cloneOwnJsonValue(value, field, new WeakSet());
    if (cloned === OMIT_JSON_VALUE) {
      throw error('R420_SKILL_DESCRIPTOR_JSON_INVALID', `${field} must be JSON serializable`, { field });
    }
    return cloned;
  }
  
  // `raw` is the skill object from the JSON-parser-produced current-viewer
  // response graph. Callers must not substitute caller-built Proxy/custom-prototype
  // graphs; JavaScript has no reliable general Proxy detector at this boundary.
  function normalizeDescriptorMetadata(raw, index = 0) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw error('R420_SKILL_DESCRIPTOR_INVALID', `me.skills[${index}] must be an object`);
    }
    const numeric = (name, keys, opts) => {
      const found = firstOwn(raw, keys, index);
      return { value: found.present ? optionalNumber(found.value, `me.skills[${index}].${found.key}`, opts) : null,
        sourceField: found.key, present: found.present };
    };
    const text = (name, keys) => {
      const found = firstOwn(raw, keys, index);
      return { value: found.present ? optionalText(found.value, `me.skills[${index}].${found.key}`) : null,
        sourceField: found.key, present: found.present };
    };
    const flag = (name, keys) => {
      const found = firstOwn(raw, keys, index);
      return { value: found.present ? optionalBoolean(found.value, `me.skills[${index}].${found.key}`) : null,
        sourceField: found.key, present: found.present };
    };
    const skillNumericId = numeric('skillNumericId', ['skill_numeric_id'], { integer: true });
    const descriptorType = text('descriptorType', ['type']);
    const effectId = numeric('effectId', ['effect_id'], { integer: true });
    const rate = numeric('rate', ['rate']);
    const flatBonus = numeric('flatBonus', ['flat_bonus']);
    const costBase = numeric('costBase', ['cost_base']);
    const costScaled = numeric('costScaled', ['cost_scaled']);
    const costMultiplier = numeric('costMultiplier', ['cost_multiplier']);
    const freeTokenChance = numeric('freeTokenChance', ['free_token_chance']);
    const advancedSkillId = numeric('advancedSkillId', ['advanced_skill_id'], { integer: true });
    const advancedClassId = numeric('advancedClassId', ['advanced_class_id'], { integer: true });
    const advancedEffectKey = text('advancedEffectKey', ['advanced_effect_key']);
    const damageMultiplier = numeric('damageMultiplier', ['damage_mult']);
    const descriptorResourceCost = numeric('descriptorResourceCost', ['resource_cost', 'resCost'], { min: 0 });
    const requiresFullResource = flag('requiresFullResource', ['requires_full_resource', 'full']);
    const freeTokenChanceMode = text('freeTokenChanceMode', ['free_token_chance_mode']);
    const cooldownRemaining = numeric('cooldownRemaining', ['cooldown_remaining', 'cooldownRemaining'], { min: 0 });
    const chargesRemaining = numeric('chargesRemaining', ['charges_remaining', 'chargesRemaining'], { min: 0 });
    const available = flag('available', ['available']);
    const allowedModes = firstOwn(raw, ['allowed_modes', 'modes'], index);
    let normalizedModes = null;
    if (allowedModes.present && allowedModes.value != null) {
      // Clone only own array data descriptors before iteration. Array methods
      // on the raw value would invoke own or inherited index getters before the
      // later rawDescriptor snapshot could reject them.
      const modesPath = `me.skills[${index}].${allowedModes.key}`;
      const observedModes = jsonValue(allowedModes.value, modesPath);
      if (!Array.isArray(observedModes) || observedModes.some(v => typeof v !== 'string' || !v.trim())) {
        throw error('R420_SKILL_DESCRIPTOR_MODES_INVALID', `me.skills[${index}].${allowedModes.key} must be an array of nonempty strings`);
      }
      normalizedModes = [...new Set(observedModes.map(v => v.trim()))].sort();
    }
    const advancedEffectJson = firstOwn(raw, ['advanced_effect_json'], index);
    const icon = text('icon', ['icon']);
    const richBase = skillNumericId.present || descriptorType.present || effectId.present || rate.present
      || flatBonus.present || costBase.present || costScaled.present || freeTokenChance.present;
    const richAdvanced = advancedSkillId.present || advancedClassId.present || advancedEffectKey.present
      || advancedEffectJson.present || damageMultiplier.present;
    const presentFields = Object.keys(raw).sort();
    return {
      schema: METADATA_SCHEMA,
      descriptorSchema: richAdvanced ? 'rich_advanced' : richBase ? 'rich_base' : 'legacy',
      skillNumericId: skillNumericId.value,
      descriptorType: descriptorType.value,
      effectId: effectId.value,
      rate: rate.value,
      flatBonus: flatBonus.value,
      costBase: costBase.value,
      costScaled: costScaled.value,
      costMultiplier: costMultiplier.value,
      freeTokenChance: freeTokenChance.value,
      freeTokenChanceMode: freeTokenChanceMode.value,
      icon: icon.value,
      advancedSkillId: advancedSkillId.value,
      advancedClassId: advancedClassId.value,
      advancedEffectKey: advancedEffectKey.value,
      advancedEffectJson: advancedEffectJson.present ? jsonValue(advancedEffectJson.value, `me.skills[${index}].${advancedEffectJson.key}`) : null,
      damageMultiplier: damageMultiplier.value,
      descriptorResourceCost: descriptorResourceCost.value,
      requiresFullResource: requiresFullResource.value,
      cooldownRemaining: cooldownRemaining.value,
      chargesRemaining: chargesRemaining.value,
      available: available.value,
      allowedModes: normalizedModes,
      sourceFieldsPresent: presentFields,
      // R422: lossless JSON observation, not a rule or legality input.
      rawDescriptor: jsonValue(raw, `me.skills[${index}]`)
    };
  }
  
  function positiveIdentity(value, name) {
    if ((typeof value !== 'string' && typeof value !== 'number')
        || (typeof value === 'string' && value.trim() === '')) {
      throw error('R420_DESCRIPTOR_BINDING_IDENTITY_MISSING', `${name} is required`);
    }
    return String(value);
  }

  function skillIdentityReflectionError(field, operation) {
    return error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
      `${field} ${operation} could not be inspected`, {
        field, path: field, present: false, valueType: 'reflection_error'
      });
  }

  function readOwnSkillIdentity(skill, key, index) {
    const field = `me.skills[${index}].${key}`;
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(skill, key);
    } catch {
      throw skillIdentityReflectionError(field, 'own descriptor');
    }
    if (descriptor) {
      if (!own(descriptor, 'value')) {
        throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
          `${field} must be an own data property`, {
            field, path: field, present: true, valueType: 'accessor'
          });
      }
      return { present: true, value: descriptor.value, field };
    }

    // A prototype value is not a source observation. Inspect descriptors in
    // the chain without invoking a getter. Proxy reflection can return cycles
    // or throw arbitrary values, so bound traversal and never inspect catches.
    let prototype;
    try {
      prototype = Object.getPrototypeOf(skill);
    } catch {
      throw skillIdentityReflectionError(field, 'prototype chain');
    }
    const seenPrototypes = new Set([skill]);
    let prototypeDepth = 0;
    while (prototype !== null) {
      if (seenPrototypes.has(prototype)) {
        throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
          `${field} prototype chain contains a cycle`, {
            field, path: field, present: false, valueType: 'prototype_cycle'
          });
      }
      if (prototypeDepth >= 128) {
        throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
          `${field} prototype chain exceeds the inspection limit`, {
            field, path: field, present: false, valueType: 'prototype_depth_limit'
          });
      }
      seenPrototypes.add(prototype);
      prototypeDepth += 1;

      let inherited;
      try {
        inherited = Object.getOwnPropertyDescriptor(prototype, key);
      } catch {
        throw skillIdentityReflectionError(field, 'prototype descriptor');
      }
      if (inherited) {
        throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
          `${field} must be an own data property`, {
            field, path: field, present: false, valueType: 'inherited'
          });
      }
      try {
        prototype = Object.getPrototypeOf(prototype);
      } catch {
        throw skillIdentityReflectionError(field, 'prototype chain');
      }
    }
    return { present: false, value: undefined, field };
  }

  function requiredOwnSkillIdentity(skill, key, index) {
    const observed = readOwnSkillIdentity(skill, key, index);
    if (!observed.present) {
      throw error('R420_DESCRIPTOR_BINDING_IDENTITY_MISSING',
        `${observed.field} is required`, {
          field: observed.field, path: observed.field, present: false, valueType: 'missing'
        });
    }
    return positiveIdentity(observed.value, observed.field);
  }
  
  function nonnegativeInteger(value, name) {
    const n = numericPrimitive(value, name, 'R420_DESCRIPTOR_BINDING_CURSOR_INVALID',
      'must be a nonnegative safe integer');
    if (!Number.isSafeInteger(n) || n < 0) {
      throw error('R420_DESCRIPTOR_BINDING_CURSOR_INVALID',
        `${name} must be a nonnegative safe integer`,
        { field: name, valueType: value === null ? 'null' : typeof value });
    }
    return n;
  }
  
  function createCurrentViewerSkillDescriptorBinding({
    matchId, lastLogId, turnNo, actorBattleKey, viewerUserId, viewerSide, pageUserId, pageUserIdType, skills
  } = {}) {
    const binding = {
      matchId: positiveIdentity(matchId, 'matchId'),
      lastLogId: nonnegativeInteger(lastLogId, 'lastLogId'),
      turnNo: nonnegativeInteger(turnNo, 'turnNo'),
      actorBattleKey: positiveIdentity(actorBattleKey, 'actorBattleKey'),
      viewerUserId: positiveIdentity(viewerUserId, 'viewerUserId'),
      viewerSide: positiveIdentity(viewerSide, 'viewerSide'),
      pageUserId: positiveIdentity(pageUserId, 'pageUserId'),
      pageUserIdType: positiveIdentity(pageUserIdType, 'pageUserIdType')
    };
    if (!['ally', 'enemy'].includes(binding.viewerSide)) throw error('R420_DESCRIPTOR_BINDING_SIDE_INVALID', 'viewerSide must be ally or enemy');
    if (!Array.isArray(skills) || skills.length === 0) throw error('R420_DESCRIPTOR_BINDING_SKILLS_MISSING', 'current-viewer skills must be a nonempty array');
    const ids = new Set();
    const names = new Set();
    const rows = skills.map((skill, index) => {
      if (!skill || typeof skill !== 'object' || Array.isArray(skill)) throw error('R420_DESCRIPTOR_BINDING_SKILL_INVALID', `skills[${index}] must be an object`);
      const id = requiredOwnSkillIdentity(skill, 'id', index);
      const name = requiredOwnSkillIdentity(skill, 'name', index);
      if (ids.has(id) || names.has(name)) throw error('R420_DESCRIPTOR_BINDING_SKILL_DUPLICATE', `current-viewer skill id/name is duplicated: ${id}/${name}`);
      ids.add(id); names.add(name);
      const metadata = skill.descriptorMetadata || normalizeDescriptorMetadata(skill, index);
      if (metadata.schema !== METADATA_SCHEMA) throw error('R420_DESCRIPTOR_BINDING_METADATA_SCHEMA', `skills[${index}] has an unexpected descriptor metadata schema`);
      return {
        id, name,
        targetType: skill.targetType == null ? null : String(skill.targetType),
        tokenCost: skill.tokenCost == null ? null : optionalNumber(skill.tokenCost, `skills[${index}].tokenCost`, { min: 0 }),
        resourceCost: skill.resourceCost == null ? null : optionalNumber(skill.resourceCost, `skills[${index}].resourceCost`, { min: 0 }),
        requiresFullResource: skill.requiresFullResource === true,
        descriptorMetadata: jsonValue(metadata, `skills[${index}].descriptorMetadata`)
      };
    });
    return {
      schema: SCHEMA,
      source: 'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
      identity: binding,
      skills: rows,
      limitations: [
        'client-visible descriptor metadata, not server-authoritative legality',
        'current viewer actor only; no opponent or teammate private inventory inference',
        'descriptor numeric fields are exposed as observations and do not override native formula or token-cost rules'
      ]
    };
  }
  
  function mismatch(field, expected, actual) {
    throw error('R420_DESCRIPTOR_BINDING_STALE', `current-viewer skill descriptor binding mismatches ${field}`, { field, expected, actual: actual ?? null });
  }
  
  function resolveCurrentViewerSkillDescriptorBinding(context, actorId, skillName) {
    const descriptorBinding = context?.currentViewerSkillDescriptorBinding;
    if (descriptorBinding == null) return null;
    if (!descriptorBinding || typeof descriptorBinding !== 'object' || Array.isArray(descriptorBinding)
        || descriptorBinding.schema !== SCHEMA || !descriptorBinding.identity || !Array.isArray(descriptorBinding.skills)) {
      throw error('R420_DESCRIPTOR_BINDING_SCHEMA_INVALID', 'current-viewer skill descriptor binding has an invalid schema');
    }

    const identity = descriptorBinding.identity;
    const root = context.rootConstruction;
    const inventoryObservation = context.gameClientSkillInventoryObservation;
    const inventoryCapability = SourceResponseIdentity.readNormalizedR244SkillInventoryCapability(
      inventoryObservation);
    if (!root || !inventoryCapability
        || inventoryCapability.sourceResponseIdentity !== context.gameClientSourceResponseIdentity
) {
      throw error('R420_DESCRIPTOR_BINDING_CONTEXT_MISSING',
        'descriptor binding requires the unchanged normalizer-issued R244 inventory and exact source-response identity');
    }

    const checks = [
      ['matchId', String(root.matchId ?? ''), identity.matchId],
      ['lastLogId', Number(root.lastLogId), identity.lastLogId],
      ['turnNo', Number(root.turnNo), identity.turnNo],
      ['actorBattleKey', String(root.actorBattleKey ?? ''), identity.actorBattleKey],
      ['viewerUserId', String(root.viewerUserId ?? ''), identity.viewerUserId],
      ['viewerSide', String(root.viewerSide ?? ''), identity.viewerSide],
      ['contextActorNativeId', String(context.gameClientActorId ?? actorId ?? ''), String(actorId ?? '')],
      ['contextActorBattleKey', String(context.gameClientActorBattleKey ?? actorId ?? ''), identity.actorBattleKey],
      ['contextActorUserId', String(context.gameClientActorUserId ?? ''), identity.viewerUserId],
      ['contextSide', String(context.gameClientBattleSide ?? ''), identity.viewerSide],
      ['pageUserId', String(context.gameClientPageUserId ?? ''), identity.pageUserId],
      ['pageUserIdType', typeof context.gameClientPageUserId, identity.pageUserIdType],
      ['inventoryMatchId', String(inventoryObservation.matchId), identity.matchId],
      ['inventoryLastLogId', Number(inventoryObservation.lastLogId), identity.lastLogId],
      ['inventoryTurnNo', Number(inventoryObservation.turnNo), identity.turnNo],
      ['inventoryActorUnitKey', String(inventoryObservation.actorUnitKey ?? ''), identity.actorBattleKey],
      ['inventoryActorSide', String(inventoryObservation.actorSide ?? ''), identity.viewerSide],
      ['inventoryViewerUserId', String(inventoryObservation.pageUserId ?? ''), identity.viewerUserId]
    ];
    for (const [field, actual, expected] of checks) {
      if (actual !== expected) mismatch(field, expected, actual);
    }
    // The R244 inventory sidecar is issued only from a verified own-turn
    // normalization. Its private viewer binding carries the strict raw
    // me.user_id/USER_ID equality proof; never re-read the mutable response
    // graph after the page-owned Engine callback.
    const currentViewerBinding = inventoryCapability.currentViewerBinding;
    if (!currentViewerBinding
        || currentViewerBinding.currentViewerTurnVerified !== true
        || String(currentViewerBinding.matchId) !== identity.matchId
        || currentViewerBinding.turnNo !== identity.turnNo
        || currentViewerBinding.lastLogId !== identity.lastLogId
        || currentViewerBinding.unitKey !== identity.actorBattleKey
        || currentViewerBinding.side !== identity.viewerSide
        // The R244 actorId is a page/source identifier; context.gameClientActorId
        // belongs to the Engine-local roster namespace. Their bridge is checked
        // separately through gameClientActorBattleKey and actorBattleKey.
        || identity.pageUserId !== String(context.gameClientPageUserId)
        || identity.pageUserIdType !== typeof context.gameClientPageUserId) {
      throw error('R420_DESCRIPTOR_BINDING_CONTEXT_MISSING',
        'descriptor binding requires the normalizer-issued strict current-viewer identity capability');
    }
    if (inventoryObservation.schemaVersion !== '1.0.0'
        || inventoryObservation.source !== 'r244_normalized_me_skills'
        || inventoryObservation.sourceEndpoint !== 'pvp_battle_state.php'
        || inventoryObservation.sourcePath !== 'me.skills'
        || inventoryObservation.temporalScope !== 'current_same_response_actor_inventory'
        || !Array.isArray(inventoryObservation.skills)
        || inventoryObservation.sourceFieldState !== (inventoryObservation.skills.length === 0
          ? 'empty_array' : 'nonempty_array')) {
      throw error('R420_DESCRIPTOR_BINDING_SCHEMA_INVALID',
        'R244 inventory capability has an invalid same-response source schema');
    }

    const matches = inventoryObservation.skills
      .map((row, index) => row && row.name === String(skillName) ? { row, index } : null)
      .filter(Boolean);
    if (matches.length !== 1) {
      throw error('R420_DESCRIPTOR_BINDING_SKILL_NOT_UNIQUE',
        `expected exactly one pre-callback R244 descriptor for ${skillName}; found ${matches.length}`);
    }
    const { row } = matches[0];
    const boundMatches = descriptorBinding.skills.filter(entry => entry && entry.name === String(skillName));
    if (boundMatches.length !== 1) {
      throw error('R420_DESCRIPTOR_BINDING_SKILL_NOT_UNIQUE',
        `expected exactly one R420 descriptor for ${skillName}; found ${boundMatches.length}`);
    }
    const bound = boundMatches[0];
    if (String(row.id) !== String(bound.id)) {
      mismatch('inventory.skillDescriptorId', bound.id, row.id);
    }
    if (JSON.stringify(row.descriptorMetadata) !== JSON.stringify(bound.descriptorMetadata)) {
      mismatch('inventory.skillDescriptorMetadata',
        JSON.stringify(bound.descriptorMetadata), JSON.stringify(row.descriptorMetadata));
    }
    return {
      schema: SCHEMA,
      source: descriptorBinding.source,
      identity: jsonValue(identity, 'descriptorBinding.identity'),
      descriptor: jsonValue(bound, `descriptorBinding.skills.${skillName}`),
      limitations: descriptorBinding.limitations.slice()
    };
  }
  module.exports = {
    SCHEMA,
    METADATA_SCHEMA,
    normalizeDescriptorMetadata,
    createCurrentViewerSkillDescriptorBinding,
    resolveCurrentViewerSkillDescriptorBinding
  };
