
  const gameClientState = __require('runtime/adapters/game_client_state_adapter.js');
  const SourceResponseIdentity = __require('runtime/adapters/source_response_identity.js');
  const CURRENT_VIEWER_SKILL_READINESS_CAPABILITY = new WeakMap();
  const R420_WEAK_MAP_GET = WeakMap.prototype.get;
  const R420_WEAK_MAP_SET = WeakMap.prototype.set;

  const SCHEMA = 'veyra.current_viewer_skill_descriptor_binding.r420.v1';
  const METADATA_SCHEMA = 'veyra.current_viewer_skill_descriptor_metadata.r422.v2';

  const R420_SET = Set;
  const R420_SET_ADD = R420_SET.prototype.add;
  const R420_REFLECT_APPLY = Reflect.apply;
  const R420_OBJECT = Object;
  const R420_OBJECT_FREEZE = R420_OBJECT.freeze;
  const R420_REFLECT_OWN_KEYS = Reflect.ownKeys;
  const R420_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
  const R420_SET_SIZE_GET = R420_GET_OWN_PROPERTY_DESCRIPTOR(R420_SET.prototype, 'size').get;
  const R420_GET_PROTOTYPE_OF = Object.getPrototypeOf;
  const R420_SET_HAS = R420_SET.prototype.has;
  const R420_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
  const R420_ERROR = Error;
  const R420_DEFINE_PROPERTY = Object.defineProperty;
  const R420_NUMBER = Number;
  const R420_NUMBER_IS_FINITE = Number.isFinite;
  const R420_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
  const R420_ARRAY_IS_ARRAY = Array.isArray;
  const R420_STRING = String;
  const R420_READINESS_FIELDS = freezeR420([
    'cooldownRemaining', 'chargesRemaining', 'available'
  ]);
  const R420_STRING_TRIM = String.prototype.trim;

  function freezeR420(value) {
    return R420_REFLECT_APPLY(R420_OBJECT_FREEZE, R420_OBJECT, [value]);
  }

  function own(value, key) {
    return R420_REFLECT_APPLY(R420_HAS_OWN_PROPERTY, value, [key]);
  }

  function error(code, message, details = {}) {
    const e = new R420_ERROR(message);
    R420_DEFINE_PROPERTY(e, 'code', {
      value: code,
      enumerable: true,
      configurable: true,
      writable: true
    });
    if (details && typeof details === 'object') {
      const keys = R420_REFLECT_OWN_KEYS(details);
      for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
        const key = keys[keyIndex];
        if (typeof key !== 'string') continue;
        const descriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(details, key);
        if (!descriptor || !own(descriptor, 'value') || descriptor.enumerable !== true) continue;
        R420_DEFINE_PROPERTY(e, key, {
          value: descriptor.value,
          enumerable: true,
          configurable: true,
          writable: true
        });
      }
    }
    return e;
  }

  function firstOwn(value, keys, index = 0) {
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      const descriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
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
  

  // R422 readiness descriptors are observations, not authorization. Preserve
  // their original source-wire class so a normalized null cannot erase the
  // distinction between JSON null, own undefined, empty string, or absence.
  function readinessWireValueState(value) {
    if (value === null) return 'null';
    if (value === undefined) return 'undefined';
    if (typeof value === 'boolean') return value ? 'boolean_true' : 'boolean_false';
    if (typeof value === 'number') {
      if (!R420_NUMBER_IS_FINITE(value)) return 'number_nonfinite';
      return value === 0 ? 'number_zero' : value > 0 ? 'number_positive' : 'number_negative';
    }
    if (typeof value === 'string') {
      if (value === '') return 'empty_string';
      if (R420_REFLECT_APPLY(R420_STRING_TRIM, value, []) === '') return 'whitespace_string';
      const numeric = R420_NUMBER(value);
      if (R420_NUMBER_IS_FINITE(numeric)) {
        return numeric === 0 ? 'numeric_string_zero'
          : numeric > 0 ? 'numeric_string_positive' : 'numeric_string_negative';
      }
      return 'non_numeric_string';
    }
    return typeof value === 'object' ? 'object'
      : typeof value === 'function' ? 'function'
        : typeof value === 'symbol' ? 'symbol' : 'malformed_type';
  }

  function readinessReflectionFailure(index, field, operation, reason = 'reflection_error') {
    const path = `me.skills[${index}].${field}`;
    throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
      `${path} ${operation} could not be inspected`, {
        field: path, path, present: false, valueType: reason
      });
  }

  function readinessFieldSourceState(raw, aliases, index) {
    let ownMatches = 0;
    let ownDescriptor = null;
    for (let aliasIndex = 0; aliasIndex < aliases.length; aliasIndex += 1) {
      const alias = aliases[aliasIndex];
      let descriptor;
      try {
        descriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(raw, alias);
      } catch (_reflectionError) {
        readinessReflectionFailure(index, alias, 'own descriptor');
      }
      if (!descriptor) continue;
      if (!own(descriptor, 'value')) {
        const path = `me.skills[${index}].${alias}`;
        throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
          `${path} must be an own data property`, {
            field: path, path, present: true, valueType: 'accessor'
          });
      }
      ownMatches += 1;
      ownDescriptor = descriptor;
    }
    if (ownMatches > 1) return 'multiple_aliases';
    if (ownMatches === 1) {
      return ownDescriptor.enumerable === true
        ? readinessWireValueState(ownDescriptor.value) : 'non_enumerable';
    }

    let prototype;
    try {
      prototype = R420_GET_PROTOTYPE_OF(raw);
    } catch (_reflectionError) {
      readinessReflectionFailure(index, aliases[0], 'prototype chain');
    }
    const seen = new R420_SET();
    R420_REFLECT_APPLY(R420_SET_ADD, seen, [raw]);
    let depth = 0;
    let inheritedAliasCount = 0;
    const inheritedAliases = new R420_SET();
    while (prototype !== null) {
      if (R420_REFLECT_APPLY(R420_SET_HAS, seen, [prototype])) {
        readinessReflectionFailure(index, aliases[0], 'prototype chain', 'prototype_cycle');
      }
      if (depth >= 128) {
        readinessReflectionFailure(index, aliases[0], 'prototype chain', 'prototype_depth_limit');
      }
      R420_REFLECT_APPLY(R420_SET_ADD, seen, [prototype]);
      depth += 1;
      for (let aliasIndex = 0; aliasIndex < aliases.length; aliasIndex += 1) {
        let descriptor;
        try {
          descriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(prototype, aliases[aliasIndex]);
        } catch (_reflectionError) {
          readinessReflectionFailure(index, aliases[aliasIndex], 'inherited descriptor');
        }
        if (descriptor && !R420_REFLECT_APPLY(R420_SET_HAS, inheritedAliases, [aliases[aliasIndex]])) {
          R420_REFLECT_APPLY(R420_SET_ADD, inheritedAliases, [aliases[aliasIndex]]);
          inheritedAliasCount += 1;
        }
      }
      if (inheritedAliasCount > 1) return 'multiple_aliases';
      try {
        prototype = R420_GET_PROTOTYPE_OF(prototype);
      } catch (_reflectionError) {
        readinessReflectionFailure(index, aliases[0], 'prototype chain');
      }
    }
    return inheritedAliasCount === 1 ? 'inherited' : 'absent';
  }

  // A descriptor source-state label is only meaningful when it agrees with
  // the value retained in the same detached rawDescriptor snapshot. Proxies
  // are outside the production Response.json() contract, but this reconciliation
  // also makes detectable multi-read disagreement fail closed in tests and
  // direct adapter integrations.
  function reconcileTokenDescriptorSourceState(sourceState, rawDescriptorSnapshot, field) {
    if (sourceState !== 'boolean_false' && sourceState !== 'empty_string'
        && sourceState !== 'whitespace_string') return sourceState;
    let descriptor;
    try {
      descriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(rawDescriptorSnapshot, field);
    } catch (_reflectionError) {
      return 'reflection_error';
    }
    if (!descriptor || !own(descriptor, 'value') || descriptor.enumerable !== true) {
      return 'reflection_error';
    }
    const value = descriptor.value;
    if (sourceState === 'boolean_false') {
      return value === false ? sourceState : 'reflection_error';
    }
    if (sourceState === 'empty_string') {
      return value === '' ? sourceState : 'reflection_error';
    }
    return typeof value === 'string' && value.length > 0
        && R420_REFLECT_APPLY(R420_STRING_TRIM, value, []).length === 0
      ? sourceState : 'reflection_error';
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
      return R420_NUMBER(value);
    } catch {
      throw error(code, `${field} ${description}`, { field, valueType });
    }
  }

  function optionalNumber(value, field, { integer = false, min = -Infinity } = {}) {
    if (value == null || value === '') return null;
    const n = numericPrimitive(value, field, 'R420_SKILL_DESCRIPTOR_NUMBER_INVALID',
      'must be a finite ' + (integer ? 'safe integer' : 'number') + ' >= ' + min);
    if (!R420_NUMBER_IS_FINITE(n) || (integer && !R420_NUMBER_IS_SAFE_INTEGER(n)) || n < min) {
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
    return R420_STRING(value);
  }
  
  const MAX_R420_JSON_ARRAY_LENGTH = 65536;
  const OMIT_JSON_VALUE = Symbol('omit-json-value');

  function ownArrayPropertyDescriptor(value, property, field) {
    try {
      return R420_GET_OWN_PROPERTY_DESCRIPTOR(value, property);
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
    const seen = new R420_SET();
    R420_REFLECT_APPLY(R420_SET_ADD, seen, [value]);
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
        inherited = R420_GET_OWN_PROPERTY_DESCRIPTOR(prototype, property);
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
    if (typeof value === 'number') return R420_NUMBER_IS_FINITE(value) ? value : null;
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
    if (R420_ARRAY_IS_ARRAY(value)) {
      result = [];
      const lengthField = `${field}.length`;
      const lengthDescriptor = ownArrayPropertyDescriptor(value, 'length', lengthField);
      if (!lengthDescriptor || !own(lengthDescriptor, 'value')
          || typeof lengthDescriptor.value !== 'number'
          || !R420_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value) || lengthDescriptor.value < 0) {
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
        const descriptor = ownArrayPropertyDescriptor(value, R420_STRING(index), itemField);
        if (!descriptor) {
          if (inheritedArraySlotExists(value, R420_STRING(index), itemField)) {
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
      const keys = Object.keys(value);
      for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
        const key = keys[keyIndex];
        const itemField = `${field}.${key}`;
        const descriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
        if (!descriptor) continue;
        if (!own(descriptor, 'value')) {
          throw error('R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID',
            `${itemField} must be an own data property`, {
              field: itemField, path: itemField, present: true, valueType: 'accessor'
            });
        }
        const cloned = cloneOwnJsonValue(descriptor.value, itemField, seen);
        if (cloned !== OMIT_JSON_VALUE) {
          R420_DEFINE_PROPERTY(result, key, {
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
    if (!raw || typeof raw !== 'object' || R420_ARRAY_IS_ARRAY(raw)) {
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
    const freeTokenChanceModeSourceState =
      readinessFieldSourceState(raw, ['free_token_chance_mode'], index);
    // Boolean false is a source classification, not a text-mode value. Keep
    // the normalized text slot null while the private source sidecar retains
    // the exact wire state for the opt-in feature path.
    const freeTokenChanceMode = freeTokenChanceModeSourceState === 'boolean_false'
      ? { value: null, sourceField: 'free_token_chance_mode', present: true }
      : text('freeTokenChanceMode', ['free_token_chance_mode']);
    const cooldownRemaining = numeric('cooldownRemaining', ['cooldown_remaining', 'cooldownRemaining'], { min: 0 });
    const chargesRemaining = numeric('chargesRemaining', ['charges_remaining', 'chargesRemaining'], { min: 0 });
    const available = flag('available', ['available']);
    const readinessSourceStates = {
      cooldownRemaining: readinessFieldSourceState(raw,
        ['cooldown_remaining', 'cooldownRemaining'], index),
      chargesRemaining: readinessFieldSourceState(raw,
        ['charges_remaining', 'chargesRemaining'], index),
      available: readinessFieldSourceState(raw, ['available'], index)
    };
    const allowedModes = firstOwn(raw, ['allowed_modes', 'modes'], index);
    const allowedModesSourceState =
      readinessFieldSourceState(raw, ['allowed_modes', 'modes'], index);
    let normalizedModes = null;
    if (allowedModes.present && allowedModes.value != null) {
      // Clone only own array data descriptors before iteration. Array methods
      // on the raw value would invoke own or inherited index getters before the
      // later rawDescriptor snapshot could reject them.
      const modesPath = `me.skills[${index}].${allowedModes.key}`;
      const observedModes = jsonValue(allowedModes.value, modesPath);
      if (!R420_ARRAY_IS_ARRAY(observedModes)) {
        throw error('R420_SKILL_DESCRIPTOR_MODES_INVALID', `me.skills[${index}].${allowedModes.key} must be an array of nonempty strings`);
      }
      const seenModes = new R420_SET();
      normalizedModes = [];
      for (let modeIndex = 0; modeIndex < observedModes.length; modeIndex += 1) {
        const mode = observedModes[modeIndex];
        if (typeof mode !== 'string' || !R420_REFLECT_APPLY(R420_STRING_TRIM, mode, [])) {
          throw error('R420_SKILL_DESCRIPTOR_MODES_INVALID',
            `me.skills[${index}].${allowedModes.key} must be an array of nonempty strings`);
        }
        const normalizedMode = R420_REFLECT_APPLY(R420_STRING_TRIM, mode, []);
        if (!seenModes.has(normalizedMode)) {
          R420_REFLECT_APPLY(R420_SET_ADD, seenModes, [normalizedMode]);
          normalizedModes[normalizedModes.length] = normalizedMode;
        }
      }
      normalizedModes.sort();
    }
    const advancedEffectJson = firstOwn(raw, ['advanced_effect_json'], index);
    const icon = text('icon', ['icon']);
    const richBase = skillNumericId.present || descriptorType.present || effectId.present || rate.present
      || flatBonus.present || costBase.present || costScaled.present || freeTokenChance.present;
    const richAdvanced = advancedSkillId.present || advancedClassId.present || advancedEffectKey.present
      || advancedEffectJson.present || damageMultiplier.present;
    const presentFields = Object.keys(raw).sort();
    // Capture the enumerable JSON-safe raw descriptor once, then reconcile
    // the separately typed source labels against that frozen source of truth.
    // A changing Proxy cannot claim boolean_false/empty/whitespace for another
    // value that was captured into rawDescriptor.
    const rawDescriptorSnapshot = jsonValue(raw, `me.skills[${index}]`);
    const tokenDescriptorSourceStates = freezeR420({
      freeTokenChance: reconcileTokenDescriptorSourceState(
        readinessFieldSourceState(raw, ['free_token_chance'], index),
        rawDescriptorSnapshot, 'free_token_chance'),
      freeTokenChanceMode: reconcileTokenDescriptorSourceState(
        readinessFieldSourceState(raw, ['free_token_chance_mode'], index),
        rawDescriptorSnapshot, 'free_token_chance_mode')
    });
    const resourceDescriptorSourceStates = freezeR420({
      descriptorResourceCost: readinessFieldSourceState(raw, ['resource_cost', 'resCost'], index),
      requiresFullResource: readinessFieldSourceState(raw, ['requires_full_resource', 'full'], index)
    });
    const metadata = {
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
      readinessSourceStates,
      allowedModes: normalizedModes,
      sourceFieldsPresent: presentFields,
      // R422: lossless JSON observation, not a rule or legality input.
      rawDescriptor: rawDescriptorSnapshot
    };
    // Private source classifications survive normalization without changing
    // the JSON descriptor contract or leaking raw descriptor state.
    R420_DEFINE_PROPERTY(metadata, 'tokenDescriptorSourceStates', {
      value: tokenDescriptorSourceStates,
      enumerable: false,
      configurable: false,
      writable: false
    });
    // Keep the exact wire knownness of allowed_modes/modes out of the public
    // descriptor JSON while making it available to the same-response private
    // model feature path. Inherited and non-enumerable values are not missing.
    R420_DEFINE_PROPERTY(metadata, 'allowedModesSourceState', {
      value: allowedModesSourceState,
      enumerable: false,
      configurable: false,
      writable: false
    });
    R420_DEFINE_PROPERTY(metadata, 'resourceDescriptorSourceStates', {
      value: resourceDescriptorSourceStates,
      enumerable: false,
      configurable: false,
      writable: false
    });
    return metadata;
  }
  
  function positiveIdentity(value, name) {
    if ((typeof value !== 'string' && typeof value !== 'number')
        || (typeof value === 'string' && R420_REFLECT_APPLY(R420_STRING_TRIM, value, []) === '')) {
      throw error('R420_DESCRIPTOR_BINDING_IDENTITY_MISSING', `${name} is required`);
    }
    return R420_STRING(value);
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
      descriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(skill, key);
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
        inherited = R420_GET_OWN_PROPERTY_DESCRIPTOR(prototype, key);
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
    if (!R420_NUMBER_IS_SAFE_INTEGER(n) || n < 0) {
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
    if (binding.viewerSide !== 'ally' && binding.viewerSide !== 'enemy') {
      throw error('R420_DESCRIPTOR_BINDING_SIDE_INVALID', 'viewerSide must be ally or enemy');
    }
    if (!R420_ARRAY_IS_ARRAY(skills) || skills.length === 0) {
      throw error('R420_DESCRIPTOR_BINDING_SKILLS_MISSING', 'current-viewer skills must be a nonempty array');
    }
    const ids = new R420_SET();
    const names = new R420_SET();
    const rows = [];
    for (let index = 0; index < skills.length; index += 1) {
      const skill = skills[index];
      if (!skill || typeof skill !== 'object' || R420_ARRAY_IS_ARRAY(skill)) {
        throw error('R420_DESCRIPTOR_BINDING_SKILL_INVALID', `skills[${index}] must be an object`);
      }
      const id = requiredOwnSkillIdentity(skill, 'id', index);
      const name = requiredOwnSkillIdentity(skill, 'name', index);
      if (R420_REFLECT_APPLY(R420_SET_HAS, ids, [id])
          || R420_REFLECT_APPLY(R420_SET_HAS, names, [name])) {
        throw error('R420_DESCRIPTOR_BINDING_SKILL_DUPLICATE',
          `current-viewer skill id/name is duplicated: ${id}/${name}`);
      }
      R420_REFLECT_APPLY(R420_SET_ADD, ids, [id]);
      R420_REFLECT_APPLY(R420_SET_ADD, names, [name]);
      const metadata = skill.descriptorMetadata || normalizeDescriptorMetadata(skill, index);
      if (metadata.schema !== METADATA_SCHEMA) {
        throw error('R420_DESCRIPTOR_BINDING_METADATA_SCHEMA',
          `skills[${index}] has an unexpected descriptor metadata schema`);
      }
      rows[index] = {
        id, name,
        targetType: skill.targetType == null ? null : R420_STRING(skill.targetType),
        tokenCost: skill.tokenCost == null ? null : optionalNumber(skill.tokenCost, `skills[${index}].tokenCost`, { min: 0 }),
        resourceCost: skill.resourceCost == null ? null : optionalNumber(skill.resourceCost, `skills[${index}].resourceCost`, { min: 0 }),
        requiresFullResource: skill.requiresFullResource === true,
        descriptorMetadata: jsonValue(metadata, `skills[${index}].descriptorMetadata`)
      };
    }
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
    if (!descriptorBinding || typeof descriptorBinding !== 'object' || R420_ARRAY_IS_ARRAY(descriptorBinding)
        || descriptorBinding.schema !== SCHEMA || !descriptorBinding.identity || !R420_ARRAY_IS_ARRAY(descriptorBinding.skills)) {
      throw error('R420_DESCRIPTOR_BINDING_SCHEMA_INVALID', 'current-viewer skill descriptor binding has an invalid schema');
    }
    const identity = descriptorBinding.identity;
    const root = context.rootConstruction;
    const normalizedState = context.gameClientNormalizedState;
    const state = context.gameClientState;
    if (!root || (!normalizedState && (!state || typeof state !== 'object'))) {
      throw error('R420_DESCRIPTOR_BINDING_CONTEXT_MISSING',
        'descriptor binding requires the R347 root and the normalizer-issued pre-callback R244 state');
    }
    const checks = [
      ['matchId', R420_STRING(root.matchId ?? ''), identity.matchId],
      ['lastLogId', R420_NUMBER(root.lastLogId), identity.lastLogId],
      ['turnNo', R420_NUMBER(root.turnNo), identity.turnNo],
      ['actorBattleKey', R420_STRING(root.actorBattleKey ?? ''), identity.actorBattleKey],
      ['viewerUserId', R420_STRING(root.viewerUserId ?? ''), identity.viewerUserId],
      ['viewerSide', R420_STRING(root.viewerSide ?? ''), identity.viewerSide],
      // Engine-local actor IDs (for example `game-client:ally:1`) and
      // source battle keys (for example `ally:1`) are distinct namespaces.
      // Validate the native actor argument against its explicit mapping, then
      // bind that mapping to the page/source identity instead of conflating them.
      ['contextActorNativeId', R420_STRING(context.gameClientActorId ?? actorId ?? ''), R420_STRING(actorId ?? '')],
      ['contextActorBattleKey', R420_STRING(context.gameClientActorBattleKey ?? actorId ?? ''), identity.actorBattleKey],
      ['contextActorUserId', R420_STRING(context.gameClientActorUserId ?? ''), identity.viewerUserId],
      ['contextSide', R420_STRING(context.gameClientBattleSide ?? ''), identity.viewerSide],
      ['pageUserId', R420_STRING(context.gameClientPageUserId ?? ''), identity.pageUserId],
      ['pageUserIdType', typeof context.gameClientPageUserId, identity.pageUserIdType]
    ];
    for (let index = 0; index < checks.length; index += 1) {
      const check = checks[index];
      const field = check[0];
      const actual = check[1];
      const expected = check[2];
      if (actual !== expected) mismatch(field, expected, actual);
    }

    let inventoryRows;
    if (normalizedState) {
      const viewerBinding = gameClientState.readNormalizedR244CurrentViewerBinding(normalizedState);
      const inventoryObservation = gameClientState.readNormalizedR244SkillInventoryObservation(normalizedState);
      if (!viewerBinding || viewerBinding.currentViewerTurnVerified !== true
          || !inventoryObservation || !Object.isFrozen(inventoryObservation)
          || !Object.isFrozen(inventoryObservation.skills)
          || !R420_ARRAY_IS_ARRAY(inventoryObservation.skills)) {
        throw error('R420_DESCRIPTOR_BINDING_CONTEXT_MISSING',
          'descriptor binding requires the normalizer-issued R244 current-viewer and skill-inventory capabilities');
      }
      const snapshotChecks = [
        ['state.matchId', R420_STRING(normalizedState.match?.matchId ?? ''), identity.matchId],
        ['state.lastLogId', normalizedState.stream?.lastLogId, identity.lastLogId],
        ['state.turnNo', normalizedState.match?.turnNo, identity.turnNo],
        ['state.actorBattleKey', R420_STRING(normalizedState.turn?.key ?? ''), identity.actorBattleKey],
        ['state.viewerUserId', R420_STRING(normalizedState.me?.userId ?? ''), identity.viewerUserId],
        ['state.viewerSide', R420_STRING(normalizedState.turn?.side ?? ''), identity.viewerSide],
        ['state.pageUserId', normalizedState.decision?.pageUserId, identity.pageUserId],
        ['state.pageUserIdType', normalizedState.decision?.pageUserIdType, identity.pageUserIdType],
        ['viewerBinding.matchId', R420_STRING(viewerBinding.matchId), identity.matchId],
        ['viewerBinding.lastLogId', viewerBinding.lastLogId, identity.lastLogId],
        ['viewerBinding.turnNo', viewerBinding.turnNo, identity.turnNo],
        ['viewerBinding.unitKey', R420_STRING(viewerBinding.unitKey), identity.actorBattleKey],
        ['viewerBinding.side', viewerBinding.side, identity.viewerSide],
        ['viewerBinding.actorId', viewerBinding.actorId, R420_STRING(context.gameClientActorId ?? actorId ?? '')],
        ['inventory.matchId', R420_STRING(inventoryObservation.matchId), identity.matchId],
        ['inventory.lastLogId', inventoryObservation.lastLogId, identity.lastLogId],
        ['inventory.turnNo', inventoryObservation.turnNo, identity.turnNo],
        ['inventory.actorUnitKey', R420_STRING(inventoryObservation.actorUnitKey), identity.actorBattleKey],
        ['inventory.actorSide', inventoryObservation.actorSide, identity.viewerSide],
        ['inventory.pageUserId', R420_STRING(inventoryObservation.pageUserId), identity.viewerUserId]
      ];
      for (let index = 0; index < snapshotChecks.length; index += 1) {
        const check = snapshotChecks[index];
        const field = check[0];
        const actual = check[1];
        const expected = check[2];
        if (actual !== expected) mismatch(field, expected, actual);
      }
      if (normalizedState.decision?.canSubmitServerRequest !== true
          || normalizedState.decision?.isViewerTurn !== true
          || normalizedState.decision?.userIdStrictlyMatches !== true
          || normalizedState.decision?.meUserIdMatchesPageUserId !== true) {
        throw error('R420_DESCRIPTOR_BINDING_DECISION_NOT_CURRENT_ACTOR',
          'the normalizer-issued R244 snapshot is not bound to the living current account turn owner');
      }
      const expectedSourceFieldState = inventoryObservation.skills.length === 0
        ? 'empty_array' : 'nonempty_array';
      let invalidInventorySkillRow = false;
      for (let index = 0; index < inventoryObservation.skills.length; index += 1) {
        const row = inventoryObservation.skills[index];
        if (!row || !Object.isFrozen(row)) invalidInventorySkillRow = true;
      }
      if (inventoryObservation.schemaVersion !== '1.0.0'
          || inventoryObservation.source !== 'r244_normalized_me_skills'
          || inventoryObservation.sourceEndpoint !== 'pvp_battle_state.php'
          || inventoryObservation.sourcePath !== 'me.skills'
          || inventoryObservation.temporalScope !== 'current_same_response_actor_inventory'
          || inventoryObservation.sourceFieldState !== expectedSourceFieldState
          || invalidInventorySkillRow) {
        throw error('R420_DESCRIPTOR_BINDING_SCHEMA_INVALID',
          'normalizer-issued R244 skill inventory has an invalid same-response source schema');
      }
      inventoryRows = inventoryObservation.skills;
    } else {
      // Compatibility for direct/offline consumers that do not come through
      // the maintained transport. The live Engine path always supplies the
      // private normalized-state capability above.
      const rawMatchId = state.match?.match_id ?? state.match_id;
      const rawLastLogId = R420_NUMBER(state.last_log_id);
      const rawTurnNo = R420_NUMBER(state.match?.turn_no);
      const rawActorKey = R420_STRING(state.turn?.key ?? '');
      const rawUserId = R420_STRING(state.me?.user_id ?? '');
      if (R420_STRING(rawMatchId ?? '') !== identity.matchId) mismatch('state.matchId', identity.matchId, rawMatchId);
      if (rawLastLogId !== identity.lastLogId) mismatch('state.lastLogId', identity.lastLogId, rawLastLogId);
      if (rawTurnNo !== identity.turnNo) mismatch('state.turnNo', identity.turnNo, rawTurnNo);
      if (rawActorKey !== identity.actorBattleKey) mismatch('state.actorBattleKey', identity.actorBattleKey, rawActorKey);
      if (rawUserId !== identity.viewerUserId) mismatch('state.viewerUserId', identity.viewerUserId, rawUserId);
      if (state.turn?.user_id !== context.gameClientPageUserId) mismatch('state.turn.user_id', context.gameClientPageUserId, state.turn?.user_id);
      if (R420_STRING(state.turn?.side ?? '') !== identity.viewerSide) mismatch('state.turn.side', identity.viewerSide, state.turn?.side);
      if (state.ok !== true || state.me?.in_match !== true || state.me?.alive !== true
          || state.match?.ended !== false
          || state.me?.user_id !== context.gameClientPageUserId
          || state.turn?.user_id !== context.gameClientPageUserId
          || R420_STRING(state.turn?.side ?? '') !== R420_STRING(identity.viewerSide)) {
        throw error('R420_DESCRIPTOR_BINDING_DECISION_NOT_CURRENT_ACTOR',
          'descriptor binding is not from the strictly bound live current account actor turn');
      }
      if (!R420_ARRAY_IS_ARRAY(state.me?.skills)) mismatch('state.me.skills', 'an explicit current-viewer skill array', state.me?.skills);
      inventoryRows = state.me.skills;
    }

    const requestedSkillName = R420_STRING(skillName);
    const matches = [];
    for (let index = 0; index < descriptorBinding.skills.length; index += 1) {
      const candidate = descriptorBinding.skills[index];
      if (candidate && candidate.name === requestedSkillName) {
        matches[matches.length] = candidate;
      }
    }
    if (matches.length !== 1) throw error('R420_DESCRIPTOR_BINDING_SKILL_NOT_UNIQUE', `expected exactly one current-viewer descriptor for ${skillName}; found ${matches.length}`);
    const row = matches[0];
    if (row.descriptorMetadata?.schema !== METADATA_SCHEMA) throw error('R420_DESCRIPTOR_BINDING_METADATA_SCHEMA', `${skillName} descriptor metadata has an invalid schema`);
    const requestedSkillIdentity = positiveIdentity(skillName, 'skillName');
    const rawMatches = [];
    for (let index = 0; index < inventoryRows.length; index += 1) {
      const skill = inventoryRows[index];
      if (!skill || typeof skill !== 'object' || R420_ARRAY_IS_ARRAY(skill)) continue;
      const observedName = readOwnSkillIdentity(skill, 'name', index);
      if (!observedName.present) continue;
      const observedSkillName = positiveIdentity(observedName.value, observedName.field);
      if (observedSkillName === requestedSkillIdentity) {
        rawMatches[rawMatches.length] = { skill, index, name: observedSkillName };
      }
    }
    if (rawMatches.length !== 1) mismatch('state.skillDescriptorCount', 1, rawMatches.length);
    const rawEntry = rawMatches[0];
    const rawId = readOwnSkillIdentity(rawEntry.skill, 'id', rawEntry.index);
    const normalizedRawId = rawId.present
      ? positiveIdentity(rawId.value, rawId.field) : null;
    if (normalizedRawId !== R420_STRING(row.id)) {
      mismatch('state.skillDescriptorId', row.id, rawId.present ? rawId.value : null);
    }
    const currentMetadata = normalizedState
      ? rawEntry.skill.descriptorMetadata
      : normalizeDescriptorMetadata(rawEntry.skill, rawEntry.index);
    if (JSON.stringify(currentMetadata) !== JSON.stringify(row.descriptorMetadata)) {
      mismatch('state.skillDescriptorMetadata', JSON.stringify(row.descriptorMetadata), JSON.stringify(currentMetadata));
    }
    const resolvedBinding = {
      schema: SCHEMA,
      source: descriptorBinding.source,
      identity: jsonValue(identity, 'descriptorBinding.identity'),
      descriptor: jsonValue(row, `descriptorBinding.skills.${skillName}`),
      limitations: descriptorBinding.limitations.slice()
    };
    // Bind the resolved descriptor to the exact response object identity.
    // Visible match/turn/log/actor watermarks are not sufficient: separate
    // polls may legitimately reuse all of them while readiness has changed.
    if (normalizedState) {
      const sourceResponseIdentity =
        SourceResponseIdentity.getNormalizedR244SourceResponseIdentity(normalizedState);
      // SourceResponseIdentity is cached per raw payload object, so it alone
      // cannot distinguish an immutable transport snapshot from a later
      // re-normalization after caller mutation. Live readiness is issued only
      // from the exact first snapshot registered by the trusted transport.
      // NativeActionCatalog intentionally removes the mutable raw response
      // graph from later callback contexts while retaining this exact normalized
      // snapshot. Prefer the pair check when the payload is present; otherwise
      // verify opaque membership in the transport-registered snapshot set.
      const isTransportRegisteredSnapshot = state === undefined
        ? SourceResponseIdentity.isRegisteredPreCallbackNormalizedR244Snapshot(normalizedState)
        : state !== null && typeof state === 'object'
          && SourceResponseIdentity.isRegisteredPreCallbackNormalizedR244State(
            normalizedState, state
          );
      if (sourceResponseIdentity && typeof sourceResponseIdentity === 'object'
          && isTransportRegisteredSnapshot) {
        const metadata = currentMetadata;
        const readinessStatesDescriptor =
          R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, 'readinessSourceStates');
        if (!readinessStatesDescriptor || !own(readinessStatesDescriptor, 'value')
            || !readinessStatesDescriptor.value
            || typeof readinessStatesDescriptor.value !== 'object'
            || R420_ARRAY_IS_ARRAY(readinessStatesDescriptor.value)) {
          throw error('R420_DESCRIPTOR_BINDING_METADATA_SCHEMA',
            'readiness source-state snapshot is missing from the resolved descriptor');
        }
        const readiness = {};
        for (let fieldIndex = 0; fieldIndex < R420_READINESS_FIELDS.length; fieldIndex += 1) {
          const field = R420_READINESS_FIELDS[fieldIndex];
          const valueDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, field);
          const stateDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(
            readinessStatesDescriptor.value, field
          );
          if (!valueDescriptor || !own(valueDescriptor, 'value')
              || !stateDescriptor || !own(stateDescriptor, 'value')
              || typeof stateDescriptor.value !== 'string') {
            throw error('R420_DESCRIPTOR_BINDING_METADATA_SCHEMA',
              `readiness field ${field} is not a complete own-data snapshot`);
          }
          readiness[field] = freezeR420({
            value: valueDescriptor.value,
            sourceState: stateDescriptor.value
          });
        }
        const capability = freezeR420({
          sourceResponseIdentity,
          matchId: identity.matchId,
          lastLogId: identity.lastLogId,
          turnNo: identity.turnNo,
          actorBattleKey: identity.actorBattleKey,
          viewerUserId: identity.viewerUserId,
          viewerSide: identity.viewerSide,
          pageUserId: identity.pageUserId,
          pageUserIdType: identity.pageUserIdType,
          actorId: R420_STRING(context.gameClientActorId ?? actorId ?? ''),
          skillName: requestedSkillName,
          readiness: freezeR420(readiness),
          descriptorMetadata: metadata
        });
        R420_REFLECT_APPLY(
          R420_WEAK_MAP_SET, CURRENT_VIEWER_SKILL_READINESS_CAPABILITY,
          [resolvedBinding, capability]
        );
      }
    }
    return resolvedBinding;
  }

  function copyCurrentViewerSkillReadinessCapability(source, target) {
    if (!source || typeof source !== 'object' || !target || typeof target !== 'object') return false;
    const capability = R420_REFLECT_APPLY(
      R420_WEAK_MAP_GET, CURRENT_VIEWER_SKILL_READINESS_CAPABILITY, [source]
    );
    if (!capability) return false;
    R420_REFLECT_APPLY(
      R420_WEAK_MAP_SET, CURRENT_VIEWER_SKILL_READINESS_CAPABILITY, [target, capability]
    );
    return true;
  }

  // The R244 inventory freezer deliberately serializes enumerable descriptor
  // fields only. Copy this separately typed, non-enumerable source-state
  // sidecar across that one trusted snapshot boundary without widening the
  // serialized R422 descriptor schema.
  function copyCurrentViewerTokenDescriptorSourceStates(source, target) {
    if (!source || typeof source !== 'object' || !target || typeof target !== 'object') {
      return false;
    }
    const sourceStatesDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(
      source, 'tokenDescriptorSourceStates'
    );
    if (!sourceStatesDescriptor) return false;
    if (!own(sourceStatesDescriptor, 'value')
        || sourceStatesDescriptor.enumerable !== false
        || sourceStatesDescriptor.configurable !== false
        || sourceStatesDescriptor.writable !== false
        || !sourceStatesDescriptor.value
        || typeof sourceStatesDescriptor.value !== 'object'
        || R420_ARRAY_IS_ARRAY(sourceStatesDescriptor.value)) {
      return false;
    }
    const sourceStates = sourceStatesDescriptor.value;
    const copiedStates = {};
    const fields = ['freeTokenChance', 'freeTokenChanceMode'];
    for (let index = 0; index < fields.length; index += 1) {
      const field = fields[index];
      const valueDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(sourceStates, field);
      if (!valueDescriptor || !own(valueDescriptor, 'value')
          || valueDescriptor.enumerable !== true
          || valueDescriptor.configurable !== false
          || valueDescriptor.writable !== false
          || typeof valueDescriptor.value !== 'string') {
        return false;
      }
      R420_DEFINE_PROPERTY(copiedStates, field, {
        value: valueDescriptor.value,
        enumerable: true,
        configurable: false,
        writable: false
      });
    }
    R420_DEFINE_PROPERTY(target, 'tokenDescriptorSourceStates', {
      value: freezeR420(copiedStates),
      enumerable: false,
      configurable: false,
      writable: false
    });
    return true;
  }


  // The R244 freezer snapshots descriptor metadata with enumerable keys only.
  // Transfer the page-mode knownness marker separately, just like the token
  // source-state capsule, without publishing it in the serialized descriptor.
  function copyCurrentViewerAllowedModesSourceState(source, target) {
    if (!source || typeof source !== 'object' || !target || typeof target !== 'object') {
      return false;
    }
    const stateDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(source, 'allowedModesSourceState');
    if (!stateDescriptor || !own(stateDescriptor, 'value')
        || stateDescriptor.enumerable !== false
        || stateDescriptor.configurable !== false
        || stateDescriptor.writable !== false
        || typeof stateDescriptor.value !== 'string') return false;
    R420_DEFINE_PROPERTY(target, 'allowedModesSourceState', {
      value: stateDescriptor.value,
      enumerable: false,
      configurable: false,
      writable: false
    });
    return true;
  }

  // R244's normalized inventory snapshot omits non-enumerable descriptor
  // metadata. Carry the R422 resource-cost/full-resource knownness capsule
  // separately, alongside token chance and page-mode capsules.
  function copyCurrentViewerResourceDescriptorSourceStates(source, target) {
    if (!source || typeof source !== 'object' || !target || typeof target !== 'object') {
      return false;
    }
    const statesDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(
      source, 'resourceDescriptorSourceStates'
    );
    if (!statesDescriptor || !own(statesDescriptor, 'value')
        || statesDescriptor.enumerable !== false
        || statesDescriptor.configurable !== false
        || statesDescriptor.writable !== false
        || !statesDescriptor.value || typeof statesDescriptor.value !== 'object'
        || R420_ARRAY_IS_ARRAY(statesDescriptor.value)) return false;
    const sourceStates = statesDescriptor.value;
    const copiedStates = {};
    const fields = ['descriptorResourceCost', 'requiresFullResource'];
    for (let index = 0; index < fields.length; index += 1) {
      const field = fields[index];
      const valueDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(sourceStates, field);
      if (!valueDescriptor || !own(valueDescriptor, 'value')
          || valueDescriptor.enumerable !== true
          || valueDescriptor.configurable !== false
          || valueDescriptor.writable !== false
          || typeof valueDescriptor.value !== 'string') return false;
      R420_DEFINE_PROPERTY(copiedStates, field, {
        value: valueDescriptor.value,
        enumerable: true,
        configurable: false,
        writable: false
      });
    }
    R420_DEFINE_PROPERTY(target, 'resourceDescriptorSourceStates', {
      value: freezeR420(copiedStates),
      enumerable: false,
      configurable: false,
      writable: false
    });
    return true;
  }

  function readinessRawWireValue(metadata, field) {
    const firstAlias = field === 'cooldownRemaining' ? 'cooldown_remaining'
      : field === 'chargesRemaining' ? 'charges_remaining' : 'available';
    const secondAlias = field === 'cooldownRemaining' ? 'cooldownRemaining'
      : field === 'chargesRemaining' ? 'chargesRemaining' : null;
    const aliasCount = secondAlias === null ? 1 : 2;
    const rawDescriptorField = R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, 'rawDescriptor');
    const sourceFieldsField = R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, 'sourceFieldsPresent');
    if (!rawDescriptorField || !own(rawDescriptorField, 'value')
        || !rawDescriptorField.value || typeof rawDescriptorField.value !== 'object'
        || !sourceFieldsField || !own(sourceFieldsField, 'value')
        || !R420_ARRAY_IS_ARRAY(sourceFieldsField.value)) {
      return { status: 'uninspectable', value: undefined };
    }
    const sourceFields = sourceFieldsField.value;
    const lengthDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(sourceFields, 'length');
    if (!lengthDescriptor || !own(lengthDescriptor, 'value')
        || !R420_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value) || lengthDescriptor.value < 0
        || lengthDescriptor.value > 128) {
      return { status: 'uninspectable', value: undefined };
    }
    let selectedAlias = null;
    let matches = 0;
    for (let index = 0; index < lengthDescriptor.value; index += 1) {
      const fieldDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(
        sourceFields, R420_STRING(index)
      );
      if (!fieldDescriptor || !own(fieldDescriptor, 'value')
          || typeof fieldDescriptor.value !== 'string') {
        return { status: 'uninspectable', value: undefined };
      }
      if (fieldDescriptor.value === firstAlias) {
        matches += 1;
        selectedAlias = firstAlias;
      }
      if (aliasCount === 2 && fieldDescriptor.value === secondAlias) {
        matches += 1;
        selectedAlias = secondAlias;
      }
    }
    if (matches !== 1) return { status: 'uninspectable', value: undefined };
    const rawField = R420_GET_OWN_PROPERTY_DESCRIPTOR(rawDescriptorField.value, selectedAlias);
    if (!rawField || !own(rawField, 'value') || rawField.enumerable !== true) {
      return { status: 'uninspectable', value: undefined };
    }
    return { status: 'data', value: rawField.value };
  }

  function tokenDescriptorRawWireValue(metadata, alias) {
    const rawDescriptorField = R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, 'rawDescriptor');
    const sourceFieldsField = R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, 'sourceFieldsPresent');
    if (!rawDescriptorField || !own(rawDescriptorField, 'value')
        || !rawDescriptorField.value || typeof rawDescriptorField.value !== 'object'
        || !sourceFieldsField || !own(sourceFieldsField, 'value')
        || !R420_ARRAY_IS_ARRAY(sourceFieldsField.value)) {
      return { status: 'uninspectable', value: undefined };
    }
    const rawDescriptor = rawDescriptorField.value;
    const sourceFields = sourceFieldsField.value;
    const lengthDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(sourceFields, 'length');
    if (!lengthDescriptor || !own(lengthDescriptor, 'value')
        || !R420_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
        || lengthDescriptor.value < 0 || lengthDescriptor.value > 128) {
      return { status: 'uninspectable', value: undefined };
    }
    let sourceMatches = 0;
    for (let index = 0; index < lengthDescriptor.value; index += 1) {
      const fieldDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(sourceFields, R420_STRING(index));
      if (!fieldDescriptor || !own(fieldDescriptor, 'value')
          || fieldDescriptor.enumerable !== true || typeof fieldDescriptor.value !== 'string') {
        return { status: 'uninspectable', value: undefined };
      }
      if (fieldDescriptor.value === alias) sourceMatches += 1;
    }
    const rawField = R420_GET_OWN_PROPERTY_DESCRIPTOR(rawDescriptor, alias);
    if (!rawField) {
      return sourceMatches === 0
        ? { status: 'missing', value: undefined }
        : { status: 'uninspectable', value: undefined };
    }
    if (!own(rawField, 'value')) return { status: 'accessor', value: undefined };
    if (rawField.enumerable !== true) return { status: 'non_enumerable', value: undefined };
    if (sourceMatches !== 1) return { status: 'uninspectable', value: undefined };
    return { status: 'data', value: rawField.value };
  }

  function resourceDescriptorRawWireValue(metadata, aliases) {
    let selected = null;
    for (let index = 0; index < aliases.length; index += 1) {
      const observed = tokenDescriptorRawWireValue(metadata, aliases[index]);
      if (observed.status === 'missing') continue;
      if (selected !== null) return { status: 'uninspectable', value: undefined };
      selected = observed;
    }
    return selected || { status: 'missing', value: undefined };
  }

  function tokenDescriptorFieldObservation(sourceState, rawWire, fieldKind) {
    // Keep the exact source classifier beside the compact numeric feature
    // category. The feature vector expands selected distinctions below, while
    // downstream audits can still inspect every original readinessWireValueState.
    const observed = (category, value = 0) => ({ category, value, sourceState });
    if (sourceState === 'absent' && rawWire.status === 'missing') {
      return observed('missing');
    }
    if (sourceState === 'inherited') return observed('inherited');
    if (sourceState === 'multiple_aliases') return observed('multiple_aliases');
    if (sourceState === 'non_enumerable' || rawWire.status === 'non_enumerable') {
      return observed('non_enumerable');
    }
    if (sourceState === 'accessor' || rawWire.status === 'accessor') {
      return observed('accessor');
    }
    if (sourceState === 'reflection_error' || sourceState === 'not_reported'
        || rawWire.status === 'uninspectable') {
      return observed('uninspectable');
    }
    if (rawWire.status !== 'data') return observed('uninspectable');
    // Recheck the exact detached raw value at consumption time too. The
    // normalizer reconciles these labels already, but this second boundary
    // prevents an altered or mismatched capsule from being learned as source
    // knowledge even if it arrives through a later adapter path.
    if (sourceState === 'boolean_false') {
      return rawWire.value === false ? observed('false') : observed('uninspectable');
    }
    if (sourceState === 'empty_string') {
      return rawWire.value === '' ? observed('empty_string') : observed('uninspectable');
    }
    if (sourceState === 'whitespace_string') {
      return typeof rawWire.value === 'string' && rawWire.value.length > 0
          && R420_REFLECT_APPLY(R420_STRING_TRIM, rawWire.value, []).length === 0
        ? observed('whitespace_string') : observed('uninspectable');
    }
    if (rawWire.value === null) {
      return observed(sourceState === 'null' ? 'null' : 'malformed');
    }
    if (fieldKind === 'number') {
      if (typeof rawWire.value === 'number' && R420_NUMBER_IS_FINITE(rawWire.value)) {
        // Raw numeric value only: not a probability, proc rate, cost, or rule.
        return observed('known', rawWire.value);
      }
      return observed('malformed');
    }
    if (fieldKind === 'mode') {
      if (typeof rawWire.value === 'string'
          && R420_REFLECT_APPLY(R420_STRING_TRIM, rawWire.value, []).length > 0) {
        return observed('observed');
      }
      return observed('malformed');
    }
    return observed('uninspectable');
  }


  // R422 page mode hints remain observational only. Reconcile the normalized
  // allowedModes view with the detached raw descriptor so a multi-read source
  // graph cannot publish a different mode list through the private sidecar.
  function allowedModesRawWireValue(metadata) {
    const rawDescriptorField = R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, 'rawDescriptor');
    const sourceFieldsField = R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, 'sourceFieldsPresent');
    if (!rawDescriptorField || !own(rawDescriptorField, 'value')
        || !rawDescriptorField.value || typeof rawDescriptorField.value !== 'object'
        || !sourceFieldsField || !own(sourceFieldsField, 'value')
        || !R420_ARRAY_IS_ARRAY(sourceFieldsField.value)) {
      return { status: 'uninspectable', value: undefined };
    }
    const sourceFields = sourceFieldsField.value;
    const lengthDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(sourceFields, 'length');
    if (!lengthDescriptor || !own(lengthDescriptor, 'value')
        || !R420_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
        || lengthDescriptor.value < 0 || lengthDescriptor.value > 128) {
      return { status: 'uninspectable', value: undefined };
    }
    let selectedAlias = null;
    let matches = 0;
    for (let index = 0; index < lengthDescriptor.value; index += 1) {
      const fieldDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(sourceFields, R420_STRING(index));
      if (!fieldDescriptor || !own(fieldDescriptor, 'value')
          || fieldDescriptor.enumerable !== true || typeof fieldDescriptor.value !== 'string') {
        return { status: 'uninspectable', value: undefined };
      }
      if (fieldDescriptor.value === 'allowed_modes' || fieldDescriptor.value === 'modes') {
        matches += 1;
        selectedAlias = fieldDescriptor.value;
      }
    }
    if (matches === 0) return { status: 'missing', value: undefined };
    if (matches !== 1) return { status: 'multiple_aliases', value: undefined };
    const rawField = R420_GET_OWN_PROPERTY_DESCRIPTOR(rawDescriptorField.value, selectedAlias);
    if (!rawField) return { status: 'uninspectable', value: undefined };
    if (!own(rawField, 'value')) return { status: 'accessor', value: undefined };
    if (rawField.enumerable !== true) return { status: 'non_enumerable', value: undefined };
    return { status: 'data', value: rawField.value };
  }

  function allowedModesObservation(sourceState, rawWire, normalizedModes) {
    const empty = {
      category: 'uninspectable',
      includesSolo: false,
      includesTeam: false,
      includesOther: false,
      valueCount: 0
    };
    if (sourceState === 'absent') {
      return { ...empty, category: rawWire.status === 'missing' ? 'missing' : 'uninspectable' };
    }
    if (sourceState === 'inherited') {
      return { ...empty, category: rawWire.status === 'missing' ? 'inherited' : 'uninspectable' };
    }
    if (sourceState === 'non_enumerable') {
      return { ...empty, category: rawWire.status === 'missing' ? 'non_enumerable' : 'uninspectable' };
    }
    if (sourceState === 'multiple_aliases') {
      return { ...empty, category: rawWire.status === 'data' || rawWire.status === 'multiple_aliases'
        ? 'multiple_aliases' : 'uninspectable' };
    }
    if (sourceState === 'reflection_error' || sourceState === 'not_reported') {
      return empty;
    }
    if (sourceState === 'null') {
      return rawWire.status === 'data' && rawWire.value === null && normalizedModes === null
        ? { ...empty, category: 'null' } : { ...empty, category: 'uninspectable' };
    }
    if (sourceState !== 'object' || rawWire.status !== 'data'
        || !R420_ARRAY_IS_ARRAY(rawWire.value) || !R420_ARRAY_IS_ARRAY(normalizedModes)) {
      return {
        ...empty,
        category: rawWire.status === 'accessor' ? 'accessor'
          : rawWire.status === 'non_enumerable' ? 'non_enumerable'
            : rawWire.status === 'data' || sourceState === 'undefined' ? 'malformed' : 'uninspectable'
      };
    }
    const rawLengthDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(rawWire.value, 'length');
    const normalizedLengthDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(normalizedModes, 'length');
    if (!rawLengthDescriptor || !own(rawLengthDescriptor, 'value')
        || !R420_NUMBER_IS_SAFE_INTEGER(rawLengthDescriptor.value)
        || rawLengthDescriptor.value < 0 || rawLengthDescriptor.value > 32
        || !normalizedLengthDescriptor || !own(normalizedLengthDescriptor, 'value')
        || !R420_NUMBER_IS_SAFE_INTEGER(normalizedLengthDescriptor.value)
        || normalizedLengthDescriptor.value < 0 || normalizedLengthDescriptor.value > 32) {
      return { ...empty, category: 'uninspectable' };
    }
    const modeSet = new R420_SET();
    let includesSolo = false;
    let includesTeam = false;
    let includesOther = false;
    for (let index = 0; index < rawLengthDescriptor.value; index += 1) {
      const modeDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(rawWire.value, R420_STRING(index));
      if (!modeDescriptor || !own(modeDescriptor, 'value') || modeDescriptor.enumerable !== true
          || typeof modeDescriptor.value !== 'string'
          || R420_REFLECT_APPLY(R420_STRING_TRIM, modeDescriptor.value, []).length === 0) {
        return { ...empty, category: 'malformed' };
      }
      const mode = R420_REFLECT_APPLY(R420_STRING_TRIM, modeDescriptor.value, []);
      R420_REFLECT_APPLY(R420_SET_ADD, modeSet, [mode]);
      if (mode === 'solo') includesSolo = true;
      else if (mode === 'team') includesTeam = true;
      else includesOther = true;
    }
    if (R420_REFLECT_APPLY(R420_SET_SIZE_GET, modeSet, []) !== normalizedLengthDescriptor.value) {
      return { ...empty, category: 'uninspectable' };
    }
    const normalizedSet = new R420_SET();
    for (let index = 0; index < normalizedLengthDescriptor.value; index += 1) {
      const modeDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(normalizedModes, R420_STRING(index));
      if (!modeDescriptor || !own(modeDescriptor, 'value') || modeDescriptor.enumerable !== true
          || typeof modeDescriptor.value !== 'string'
          || !R420_REFLECT_APPLY(R420_SET_HAS, modeSet, [modeDescriptor.value])
          || R420_REFLECT_APPLY(R420_SET_HAS, normalizedSet, [modeDescriptor.value])) {
        return { ...empty, category: 'uninspectable' };
      }
      R420_REFLECT_APPLY(R420_SET_ADD, normalizedSet, [modeDescriptor.value]);
    }
    return {
      category: normalizedLengthDescriptor.value === 0 ? 'empty' : 'known',
      includesSolo,
      includesTeam,
      includesOther,
      valueCount: normalizedLengthDescriptor.value
    };
  }


  function readinessCategory(sourceState, value, field, rawWire) {
    if (sourceState === 'absent') return { category: 'missing', value: 0 };
    if (sourceState === 'inherited') return { category: 'inherited', value: 0 };
    if (sourceState === 'multiple_aliases') return { category: 'multiple_aliases', value: 0 };
    if (sourceState === 'non_enumerable') return { category: 'non_enumerable', value: 0 };
    if (sourceState === 'null') {
      return rawWire.status === 'data' && rawWire.value === null && value === null
        ? { category: 'null', value: 0 } : { category: 'malformed', value: 0 };
    }
    if (sourceState === 'accessor') return { category: 'accessor', value: 0 };
    if (sourceState === 'reflection_error' || sourceState === 'not_reported') {
      return { category: 'uninspectable', value: 0 };
    }
    if (field === 'available') {
      const expected = sourceState === 'boolean_true'
        || sourceState === 'number_positive' || sourceState === 'numeric_string_positive';
      const rawTypeMatches = rawWire.status === 'data' && (
        sourceState === 'boolean_true' || sourceState === 'boolean_false'
          ? typeof rawWire.value === 'boolean' && rawWire.value === expected
          : sourceState === 'number_zero' ? rawWire.value === 0
            : sourceState === 'number_positive' ? rawWire.value === 1
              : sourceState === 'numeric_string_zero' ? rawWire.value === '0'
                : sourceState === 'numeric_string_positive' ? rawWire.value === '1' : false
      );
      return typeof value === 'boolean' && value === expected && rawTypeMatches
        ? { category: value ? 'true' : 'false', value: 0 }
        : { category: 'malformed', value: 0 };
    }
    if (sourceState === 'number_zero' || sourceState === 'number_positive'
        || sourceState === 'numeric_string_zero' || sourceState === 'numeric_string_positive') {
      const numericStringState = sourceState === 'numeric_string_zero'
        || sourceState === 'numeric_string_positive';
      const rawWireTypeMatches = rawWire.status === 'data'
        && (numericStringState ? typeof rawWire.value === 'string'
          : typeof rawWire.value === 'number');
      let rawNumeric = rawWireTypeMatches ? rawWire.value : NaN;
      if (rawWireTypeMatches && typeof rawNumeric === 'string') {
        try {
          rawNumeric = R420_NUMBER(rawNumeric);
        } catch {
          rawNumeric = NaN;
        }
      }
      const expectedZero = sourceState === 'number_zero' || sourceState === 'numeric_string_zero';
      const valid = rawWireTypeMatches
        && typeof value === 'number' && R420_NUMBER_IS_FINITE(value)
        && value >= 0
        && typeof rawNumeric === 'number' && R420_NUMBER_IS_FINITE(rawNumeric)
        && rawNumeric === value && (expectedZero ? value === 0 : value > 0);
      return valid
        ? { category: numericStringState ? 'numeric_string' : 'known', value }
        : { category: 'malformed', value: 0 };
    }
    return { category: 'malformed', value: 0 };
  }


  function readBoundCurrentViewerSkillAllowedModes(
    source, ownerProfileBinding, actorId, skillName
  ) {
    const uninspectable = freezeR420({
      bindingStatus: 'uninspectable',
      category: 'uninspectable',
      includesSolo: false,
      includesTeam: false,
      includesOther: false,
      valueCount: 0
    });
    const stale = freezeR420({ ...uninspectable, bindingStatus: 'stale' });
    const skillMismatch = freezeR420({ ...uninspectable, bindingStatus: 'skill_mismatch' });
    if (!source || typeof source !== 'object') return uninspectable;
    const capability = R420_REFLECT_APPLY(
      R420_WEAK_MAP_GET, CURRENT_VIEWER_SKILL_READINESS_CAPABILITY, [source]
    );
    if (!capability) return uninspectable;
    if (!ownerProfileBinding || typeof ownerProfileBinding !== 'object'
        || !ownerProfileBinding.sourceResponseIdentity
        || capability.sourceResponseIdentity !== ownerProfileBinding.sourceResponseIdentity
        || capability.matchId !== R420_STRING(ownerProfileBinding.matchId)
        || capability.lastLogId !== ownerProfileBinding.lastLogId
        || capability.turnNo !== ownerProfileBinding.turnNo
        || capability.actorBattleKey !== ownerProfileBinding.actorUnitKey
        || capability.viewerUserId !== ownerProfileBinding.viewerUserId
        || capability.viewerSide !== ownerProfileBinding.actorSide
        || capability.pageUserId !== ownerProfileBinding.pageUserId
        || capability.pageUserIdType !== ownerProfileBinding.pageUserIdType
        || capability.actorId !== R420_STRING(actorId)
        || capability.actorId !== R420_STRING(ownerProfileBinding.actorId)) return stale;
    if (capability.skillName !== R420_STRING(skillName)) return skillMismatch;
    const metadata = capability.descriptorMetadata;
    if (!metadata || typeof metadata !== 'object' || R420_ARRAY_IS_ARRAY(metadata)) {
      return uninspectable;
    }
    const normalizedModesDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, 'allowedModes');
    const sourceStateDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, 'allowedModesSourceState');
    if (!normalizedModesDescriptor || !own(normalizedModesDescriptor, 'value')
        || !sourceStateDescriptor || !own(sourceStateDescriptor, 'value')
        || sourceStateDescriptor.enumerable !== false
        || typeof sourceStateDescriptor.value !== 'string') return uninspectable;
    const rawWire = allowedModesRawWireValue(metadata);
    return freezeR420({
      bindingStatus: 'bound',
      ...allowedModesObservation(
        sourceStateDescriptor.value, rawWire, normalizedModesDescriptor.value
      )
    });
  }

  function readBoundCurrentViewerSkillReadiness(
    source, ownerProfileBinding, actorId, skillName
  ) {
    const uninspectable = {
      bindingStatus: 'uninspectable',
      cooldownRemaining: { category: 'uninspectable', value: 0 },
      chargesRemaining: { category: 'uninspectable', value: 0 },
      available: { category: 'uninspectable', value: 0 }
    };
    if (!source || typeof source !== 'object') return uninspectable;
    const capability = R420_REFLECT_APPLY(
      R420_WEAK_MAP_GET, CURRENT_VIEWER_SKILL_READINESS_CAPABILITY, [source]
    );
    if (!capability) return uninspectable;
    if (!ownerProfileBinding || typeof ownerProfileBinding !== 'object'
        || !ownerProfileBinding.sourceResponseIdentity
        || capability.sourceResponseIdentity !== ownerProfileBinding.sourceResponseIdentity
        || capability.matchId !== R420_STRING(ownerProfileBinding.matchId)
        || capability.lastLogId !== ownerProfileBinding.lastLogId
        || capability.turnNo !== ownerProfileBinding.turnNo
        || capability.actorBattleKey !== ownerProfileBinding.actorUnitKey
        || capability.viewerUserId !== ownerProfileBinding.viewerUserId
        || capability.viewerSide !== ownerProfileBinding.actorSide
        || capability.pageUserId !== ownerProfileBinding.pageUserId
        || capability.pageUserIdType !== ownerProfileBinding.pageUserIdType
        || capability.actorId !== R420_STRING(actorId)
        || capability.actorId !== R420_STRING(ownerProfileBinding.actorId)) {
      return {
        bindingStatus: 'stale',
        cooldownRemaining: { category: 'uninspectable', value: 0 },
        chargesRemaining: { category: 'uninspectable', value: 0 },
        available: { category: 'uninspectable', value: 0 }
      };
    }
    if (capability.skillName !== R420_STRING(skillName)) {
      return {
        bindingStatus: 'skill_mismatch',
        cooldownRemaining: { category: 'uninspectable', value: 0 },
        chargesRemaining: { category: 'uninspectable', value: 0 },
        available: { category: 'uninspectable', value: 0 }
      };
    }
    const readiness = {};
    for (let fieldIndex = 0; fieldIndex < R420_READINESS_FIELDS.length; fieldIndex += 1) {
      const field = R420_READINESS_FIELDS[fieldIndex];
      const fieldValue = capability.readiness[field];
      const rawWire = readinessRawWireValue(capability.descriptorMetadata, field);
      readiness[field] = readinessCategory(
        fieldValue.sourceState, fieldValue.value, field, rawWire
      );
    }
    return { bindingStatus: 'bound', ...readiness };
  }

  function resourceDescriptorFieldObservation(sourceState, rawWire, normalizedValue, fieldKind) {
    const observed = (category, value = 0) => ({ category, value, sourceState });
    if (sourceState === 'absent' && rawWire.status === 'missing') return observed('missing');
    if (sourceState === 'inherited') return observed('inherited');
    if (sourceState === 'multiple_aliases') return observed('multiple_aliases');
    if (sourceState === 'non_enumerable' || rawWire.status === 'non_enumerable') {
      return observed('non_enumerable');
    }
    if (sourceState === 'accessor' || rawWire.status === 'accessor') return observed('accessor');
    if (sourceState === 'reflection_error' || sourceState === 'not_reported') {
      return observed('uninspectable');
    }
    if (sourceState === 'undefined' || sourceState === 'malformed_type'
        || sourceState === 'non_numeric_string' || sourceState === 'whitespace_string'
        || sourceState === 'number_negative' || sourceState === 'numeric_string_negative') {
      return observed('malformed');
    }
    if (rawWire.status === 'uninspectable') return observed('uninspectable');
    if (sourceState === 'null') {
      return rawWire.status === 'data' && rawWire.value === null && normalizedValue === null
        ? observed('null') : observed('uninspectable');
    }
    if (sourceState === 'empty_string') {
      return rawWire.status === 'data' && rawWire.value === '' && normalizedValue === null
        ? observed('empty_string') : observed('uninspectable');
    }
    if (rawWire.status !== 'data') return observed('uninspectable');

    const raw = rawWire.value;
    if (fieldKind === 'number') {
      if (sourceState === 'boolean_false' || sourceState === 'boolean_true') {
        const expected = sourceState === 'boolean_true';
        return typeof raw === 'boolean' && raw === expected
          && normalizedValue === (expected ? 1 : 0)
          ? observed(expected ? 'true' : 'false') : observed('uninspectable');
      }
      if (sourceState === 'number_zero' || sourceState === 'number_positive') {
        const valid = typeof raw === 'number' && R420_NUMBER_IS_FINITE(raw)
          && raw >= 0 && normalizedValue === raw
          && (sourceState === 'number_zero' ? raw === 0 : raw > 0);
        return valid
          ? observed(sourceState, normalizedValue) : observed('uninspectable');
      }
      if (sourceState === 'numeric_string_zero' || sourceState === 'numeric_string_positive') {
        const numeric = typeof raw === 'string' ? R420_NUMBER(raw) : NaN;
        const valid = typeof raw === 'string' && R420_NUMBER_IS_FINITE(numeric)
          && numeric >= 0 && normalizedValue === numeric
          && (sourceState === 'numeric_string_zero' ? numeric === 0 : numeric > 0);
        return valid ? observed(sourceState, normalizedValue) : observed('uninspectable');
      }
      return observed('malformed');
    }

    if (fieldKind === 'boolean') {
      if (sourceState === 'boolean_true' || sourceState === 'boolean_false') {
        const expected = sourceState === 'boolean_true';
        return typeof raw === 'boolean' && raw === expected && normalizedValue === expected
          ? observed(expected ? 'true' : 'false') : observed('uninspectable');
      }
      if (sourceState === 'number_zero' || sourceState === 'number_positive') {
        const expected = sourceState === 'number_positive';
        return typeof raw === 'number' && raw === (expected ? 1 : 0)
          && normalizedValue === expected
          ? observed(expected ? 'number_one' : 'number_zero') : observed('malformed');
      }
      if (sourceState === 'numeric_string_zero' || sourceState === 'numeric_string_positive') {
        const expected = sourceState === 'numeric_string_positive';
        return typeof raw === 'string' && raw === (expected ? '1' : '0')
          && normalizedValue === expected
          ? observed(expected ? 'numeric_string_one' : 'numeric_string_zero')
          : observed('malformed');
      }
      return observed('malformed');
    }
    return observed('uninspectable');
  }

  function readBoundCurrentViewerTokenDescriptorObservations(
    source, ownerProfileBinding, actorId, skillName
  ) {
    const uninspectable = {
      bindingStatus: 'uninspectable',
      freeTokenChance: { category: 'uninspectable', value: 0 },
      freeTokenChanceMode: { category: 'uninspectable', value: 0 }
    };
    const stale = {
      bindingStatus: 'stale',
      freeTokenChance: { category: 'uninspectable', value: 0 },
      freeTokenChanceMode: { category: 'uninspectable', value: 0 }
    };
    const skillMismatch = {
      bindingStatus: 'skill_mismatch',
      freeTokenChance: { category: 'uninspectable', value: 0 },
      freeTokenChanceMode: { category: 'uninspectable', value: 0 }
    };
    if (!source || typeof source !== 'object') return uninspectable;
    const capability = R420_REFLECT_APPLY(
      R420_WEAK_MAP_GET, CURRENT_VIEWER_SKILL_READINESS_CAPABILITY, [source]
    );
    if (!capability) return uninspectable;
    if (!ownerProfileBinding || typeof ownerProfileBinding !== 'object'
        || !ownerProfileBinding.sourceResponseIdentity
        || capability.sourceResponseIdentity !== ownerProfileBinding.sourceResponseIdentity
        || capability.matchId !== R420_STRING(ownerProfileBinding.matchId)
        || capability.lastLogId !== ownerProfileBinding.lastLogId
        || capability.turnNo !== ownerProfileBinding.turnNo
        || capability.actorBattleKey !== ownerProfileBinding.actorUnitKey
        || capability.viewerUserId !== ownerProfileBinding.viewerUserId
        || capability.viewerSide !== ownerProfileBinding.actorSide
        || capability.pageUserId !== ownerProfileBinding.pageUserId
        || capability.pageUserIdType !== ownerProfileBinding.pageUserIdType
        || capability.actorId !== R420_STRING(actorId)
        || capability.actorId !== R420_STRING(ownerProfileBinding.actorId)) return stale;
    if (capability.skillName !== R420_STRING(skillName)) return skillMismatch;

    const metadata = capability.descriptorMetadata;
    if (!metadata || typeof metadata !== 'object' || R420_ARRAY_IS_ARRAY(metadata)) {
      return uninspectable;
    }
    const statesDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, 'tokenDescriptorSourceStates');
    if (!statesDescriptor || !own(statesDescriptor, 'value')
        || !statesDescriptor.value || typeof statesDescriptor.value !== 'object'
        || R420_ARRAY_IS_ARRAY(statesDescriptor.value)) return uninspectable;
    const states = statesDescriptor.value;
    const chanceState = R420_GET_OWN_PROPERTY_DESCRIPTOR(states, 'freeTokenChance');
    const modeState = R420_GET_OWN_PROPERTY_DESCRIPTOR(states, 'freeTokenChanceMode');
    if (!chanceState || !own(chanceState, 'value') || typeof chanceState.value !== 'string'
        || !modeState || !own(modeState, 'value') || typeof modeState.value !== 'string') {
      return uninspectable;
    }
    return {
      bindingStatus: 'bound',
      freeTokenChance: tokenDescriptorFieldObservation(
        chanceState.value, tokenDescriptorRawWireValue(metadata, 'free_token_chance'), 'number'
      ),
      freeTokenChanceMode: tokenDescriptorFieldObservation(
        modeState.value, tokenDescriptorRawWireValue(metadata, 'free_token_chance_mode'), 'mode'
      )
    };
  }

  function readBoundCurrentViewerSkillResourceDescriptorObservations(
    source, ownerProfileBinding, actorId, skillName
  ) {
    const emptyFields = {
      descriptorResourceCost: { category: 'uninspectable', value: 0, sourceState: 'not_reported' },
      requiresFullResource: { category: 'uninspectable', value: 0, sourceState: 'not_reported' }
    };
    const uninspectable = { bindingStatus: 'uninspectable', ...emptyFields };
    const stale = { bindingStatus: 'stale', ...emptyFields };
    const skillMismatch = { bindingStatus: 'skill_mismatch', ...emptyFields };
    if (!source || typeof source !== 'object') return uninspectable;
    const capability = R420_REFLECT_APPLY(
      R420_WEAK_MAP_GET, CURRENT_VIEWER_SKILL_READINESS_CAPABILITY, [source]
    );
    if (!capability) return uninspectable;
    if (!ownerProfileBinding || typeof ownerProfileBinding !== 'object'
        || !ownerProfileBinding.sourceResponseIdentity
        || capability.sourceResponseIdentity !== ownerProfileBinding.sourceResponseIdentity
        || capability.matchId !== R420_STRING(ownerProfileBinding.matchId)
        || capability.lastLogId !== ownerProfileBinding.lastLogId
        || capability.turnNo !== ownerProfileBinding.turnNo
        || capability.actorBattleKey !== ownerProfileBinding.actorUnitKey
        || capability.viewerUserId !== ownerProfileBinding.viewerUserId
        || capability.viewerSide !== ownerProfileBinding.actorSide
        || capability.pageUserId !== ownerProfileBinding.pageUserId
        || capability.pageUserIdType !== ownerProfileBinding.pageUserIdType
        || capability.actorId !== R420_STRING(actorId)
        || capability.actorId !== R420_STRING(ownerProfileBinding.actorId)) return stale;
    if (capability.skillName !== R420_STRING(skillName)) return skillMismatch;

    const metadata = capability.descriptorMetadata;
    if (!metadata || typeof metadata !== 'object' || R420_ARRAY_IS_ARRAY(metadata)) {
      return uninspectable;
    }
    const statesDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(
      metadata, 'resourceDescriptorSourceStates'
    );
    const costDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, 'descriptorResourceCost');
    const fullResourceDescriptor = R420_GET_OWN_PROPERTY_DESCRIPTOR(metadata, 'requiresFullResource');
    if (!statesDescriptor || !own(statesDescriptor, 'value')
        || statesDescriptor.enumerable !== false
        || statesDescriptor.configurable !== false || statesDescriptor.writable !== false
        || !statesDescriptor.value || typeof statesDescriptor.value !== 'object'
        || R420_ARRAY_IS_ARRAY(statesDescriptor.value)
        || !costDescriptor || !own(costDescriptor, 'value') || costDescriptor.enumerable !== true
        || !fullResourceDescriptor || !own(fullResourceDescriptor, 'value')
        || fullResourceDescriptor.enumerable !== true) return uninspectable;
    const states = statesDescriptor.value;
    const costState = R420_GET_OWN_PROPERTY_DESCRIPTOR(states, 'descriptorResourceCost');
    const fullResourceState = R420_GET_OWN_PROPERTY_DESCRIPTOR(states, 'requiresFullResource');
    if (!costState || !own(costState, 'value') || costState.enumerable !== true
        || costState.configurable !== false || costState.writable !== false
        || typeof costState.value !== 'string'
        || !fullResourceState || !own(fullResourceState, 'value')
        || fullResourceState.enumerable !== true || fullResourceState.configurable !== false
        || fullResourceState.writable !== false || typeof fullResourceState.value !== 'string') {
      return uninspectable;
    }

    return freezeR420({
      bindingStatus: 'bound',
      descriptorResourceCost: freezeR420(resourceDescriptorFieldObservation(
        costState.value,
        resourceDescriptorRawWireValue(metadata, ['resource_cost', 'resCost']),
        costDescriptor.value,
        'number'
      )),
      requiresFullResource: freezeR420(resourceDescriptorFieldObservation(
        fullResourceState.value,
        resourceDescriptorRawWireValue(metadata, ['requires_full_resource', 'full']),
        fullResourceDescriptor.value,
        'boolean'
      ))
    });
  }

  // Reconcile the complete post-adapter inventory with the exact descriptor
  // snapshot captured before page callbacks. Per-skill checks alone miss skills
  // removed from the later inventory because those rows are never enumerated.
  function assertCurrentViewerSkillInventoryBinding(context, actorId, inventorySkillNames) {
    const descriptorBinding = context?.currentViewerSkillDescriptorBinding;
    if (descriptorBinding == null) return null;
    if (!descriptorBinding || typeof descriptorBinding !== 'object' || R420_ARRAY_IS_ARRAY(descriptorBinding)
        || descriptorBinding.schema !== SCHEMA || !R420_ARRAY_IS_ARRAY(descriptorBinding.skills)) {
      throw error('R420_DESCRIPTOR_BINDING_SCHEMA_INVALID',
        'current-viewer skill inventory binding has an invalid schema');
    }
    if (!R420_ARRAY_IS_ARRAY(inventorySkillNames)) {
      mismatch('inventory.skillNames', descriptorBinding.skills.length, null);
    }
    const expectedNames = [];
    for (let index = 0; index < descriptorBinding.skills.length; index += 1) {
      const row = descriptorBinding.skills[index];
      if (!row || typeof row.name !== 'string' || !R420_REFLECT_APPLY(R420_STRING_TRIM, row.name, [])) {
        throw error('R420_DESCRIPTOR_BINDING_SCHEMA_INVALID',
          `descriptorBinding.skills[${index}].name must be a nonempty string`);
      }
      expectedNames[index] = row.name;
    }
    const expectedSet = new R420_SET();
    for (let index = 0; index < expectedNames.length; index += 1) {
      R420_REFLECT_APPLY(R420_SET_ADD, expectedSet, [expectedNames[index]]);
    }
    let invalidInventorySkillName = false;
    for (let index = 0; index < inventorySkillNames.length; index += 1) {
      const name = inventorySkillNames[index];
      if (typeof name !== 'string' || !R420_REFLECT_APPLY(R420_STRING_TRIM, name, [])) {
        invalidInventorySkillName = true;
      }
    }
    if (R420_REFLECT_APPLY(R420_SET_SIZE_GET, expectedSet, []) !== expectedNames.length
        || invalidInventorySkillName) {
      throw error('R420_DESCRIPTOR_BINDING_SCHEMA_INVALID',
        'current-viewer descriptor and runtime inventory names must be unique nonempty strings');
    }
    const actualSet = new R420_SET();
    for (let index = 0; index < inventorySkillNames.length; index += 1) {
      R420_REFLECT_APPLY(R420_SET_ADD, actualSet, [inventorySkillNames[index]]);
    }
    // Keep the established per-skill error for a callback that substitutes a
    // different skill. The new inventory-level error below is reserved for a
    // previously-bound skill silently disappearing from the later inventory.
    let unknownInventorySkillName = false;
    for (let index = 0; index < inventorySkillNames.length; index += 1) {
      if (!R420_REFLECT_APPLY(R420_SET_HAS, expectedSet, [inventorySkillNames[index]])) {
        unknownInventorySkillName = true;
      }
    }
    if (unknownInventorySkillName) {
      throw error('R420_DESCRIPTOR_BINDING_SKILL_NOT_UNIQUE',
        'runtime inventory contains a skill without exactly one matching pre-callback descriptor');
    }
    if (R420_REFLECT_APPLY(R420_SET_SIZE_GET, actualSet, []) !== inventorySkillNames.length
        || expectedNames.length !== inventorySkillNames.length
        || (() => {
          for (let index = 0; index < expectedNames.length; index += 1) {
            if (!R420_REFLECT_APPLY(R420_SET_HAS, actualSet, [expectedNames[index]])) return true;
          }
          return false;
        })()) {
      mismatch('inventory.skillNames', expectedNames.length, inventorySkillNames.length);
    }

    // Validate every captured row, including entries outside the canonical
    // class kit. This catches changed IDs/metadata that an action-loop-only
    // descriptor check would never visit.
    for (let index = 0; index < expectedNames.length; index += 1) {
      resolveCurrentViewerSkillDescriptorBinding(context, actorId, expectedNames[index]);
    }
    return true;
  }

  module.exports = {
    SCHEMA,
    METADATA_SCHEMA,
    normalizeDescriptorMetadata,
    createCurrentViewerSkillDescriptorBinding,
    resolveCurrentViewerSkillDescriptorBinding,
    assertCurrentViewerSkillInventoryBinding,
    copyCurrentViewerSkillReadinessCapability,
    copyCurrentViewerTokenDescriptorSourceStates,
    copyCurrentViewerAllowedModesSourceState,
    copyCurrentViewerResourceDescriptorSourceStates,
    readBoundCurrentViewerSkillResourceDescriptorObservations,
    readBoundCurrentViewerSkillReadiness,
    readBoundCurrentViewerSkillAllowedModes,
    readBoundCurrentViewerTokenDescriptorObservations
  };
