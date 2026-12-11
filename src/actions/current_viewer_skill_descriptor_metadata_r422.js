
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
      if (descriptor) {
        if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
          throw error('R420_SKILL_DESCRIPTOR_FIELD_INVALID',
            `me.skills[${index}].${key} must be an own data property`,
            { field: `me.skills[${index}].${key}`, present: true, valueType: 'accessor' });
        }
        return { present: true, key, value: descriptor.value };
      }
      if (key in value) {
        throw error('R420_SKILL_DESCRIPTOR_FIELD_INVALID',
          `me.skills[${index}].${key} must not be inherited`,
          { field: `me.skills[${index}].${key}`, present: false, valueType: 'inherited' });
      }
    }
    return { present: false, key: null, value: null };
  }
  
  function optionalNumber(value, field, { integer = false, min = -Infinity } = {}) {
    if (value == null || value === '') return null;
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n) || (integer && !Number.isSafeInteger(n)) || n < min) {
      throw error('R420_SKILL_DESCRIPTOR_NUMBER_INVALID', `${field} must be a finite ${integer ? 'safe integer' : 'number'} >= ${min}`, { field, value });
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
  
  function cloneJsonDataWithoutAccessors(value, field, ancestors = new Set()) {
    if (value === null || typeof value !== 'object') return value;
    if (ancestors.has(value)) {
      throw error('R420_SKILL_DESCRIPTOR_JSON_INVALID', `${field} must not contain a cycle`, { field });
    }
    ancestors.add(value);
    let clone;
    if (Array.isArray(value)) {
      clone = [];
      for (let index = 0; index < value.length; index += 1) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor) {
          clone.push(null);
        } else if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
          throw error('R420_SKILL_DESCRIPTOR_JSON_INVALID',
            `${field}[${index}] must be a data property`,
            { field: `${field}[${index}]`, valueType: 'accessor' });
        } else {
          const item = descriptor.value;
          clone.push(item === undefined || typeof item === 'function' || typeof item === 'symbol'
            ? null : cloneJsonDataWithoutAccessors(item, `${field}[${index}]`, ancestors));
        }
      }
    } else {
      clone = Object.create(null);
      for (const key of Object.keys(value)) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
          throw error('R420_SKILL_DESCRIPTOR_JSON_INVALID',
            `${field}.${key} must be an own data property`,
            { field: `${field}.${key}`, valueType: descriptor ? 'accessor' : 'missing' });
        }
        const item = descriptor.value;
        if (item === undefined || typeof item === 'function' || typeof item === 'symbol') continue;
        clone[key] = cloneJsonDataWithoutAccessors(item, `${field}.${key}`, ancestors);
      }
    }
    ancestors.delete(value);
    return clone;
  }

  function jsonValue(value, field) {
    if (value == null) return null;
    const snapshot = cloneJsonDataWithoutAccessors(value, field);
    let encoded;
    try { encoded = JSON.stringify(snapshot); }
    catch (cause) {
      throw error('R420_SKILL_DESCRIPTOR_JSON_INVALID', `${field} must be JSON serializable`, { field, cause: String(cause?.message || cause) });
    }
    if (encoded === undefined) throw error('R420_SKILL_DESCRIPTOR_JSON_INVALID', `${field} must be JSON serializable`, { field });
    return JSON.parse(encoded);
  }
  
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
      const modeValues = jsonValue(allowedModes.value, `me.skills[${index}].${allowedModes.key}`);
      if (!Array.isArray(modeValues) || modeValues.some(v => typeof v !== 'string' || !v.trim())) {
        throw error('R420_SKILL_DESCRIPTOR_MODES_INVALID', `me.skills[${index}].${allowedModes.key} must be an array of nonempty strings`);
      }
      normalizedModes = [...new Set(modeValues.map(v => v.trim()))].sort();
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
    if (value == null || String(value).trim() === '') throw error('R420_DESCRIPTOR_BINDING_IDENTITY_MISSING', `${name} is required`);
    return String(value);
  }
  
  function nonnegativeInteger(value, name) {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 0) throw error('R420_DESCRIPTOR_BINDING_CURSOR_INVALID', `${name} must be a nonnegative safe integer`, { value });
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
      const id = positiveIdentity(skill.id, `skills[${index}].id`);
      const name = positiveIdentity(skill.name, `skills[${index}].name`);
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
    const state = context.gameClientState;
    if (!root || !state || typeof state !== 'object') throw error('R420_DESCRIPTOR_BINDING_CONTEXT_MISSING', 'descriptor binding requires the R347 root and exact same-response gameClientState');
    const checks = [
      ['matchId', String(root.matchId ?? ''), identity.matchId],
      ['lastLogId', Number(root.lastLogId), identity.lastLogId],
      ['turnNo', Number(root.turnNo), identity.turnNo],
      ['actorBattleKey', String(root.actorBattleKey ?? ''), identity.actorBattleKey],
      ['viewerUserId', String(root.viewerUserId ?? ''), identity.viewerUserId],
      ['viewerSide', String(root.viewerSide ?? ''), identity.viewerSide],
      // Engine-local actor IDs (for example `game-client:ally:1`) and
      // source battle keys (for example `ally:1`) are distinct namespaces.
      // Validate the native actor argument against its explicit mapping, then
      // bind that mapping to the page/source identity instead of conflating them.
      ['contextActorNativeId', String(context.gameClientActorId ?? actorId ?? ''), String(actorId ?? '')],
      ['contextActorBattleKey', String(context.gameClientActorBattleKey ?? actorId ?? ''), identity.actorBattleKey],
      ['contextActorUserId', String(context.gameClientActorUserId ?? ''), identity.viewerUserId],
      ['contextSide', String(context.gameClientBattleSide ?? ''), identity.viewerSide],
      ['pageUserId', String(context.gameClientPageUserId ?? ''), identity.pageUserId],
      ['pageUserIdType', typeof context.gameClientPageUserId, identity.pageUserIdType]
    ];
    for (const [field, actual, expected] of checks) if (actual !== expected) mismatch(field, expected, actual);
    const rawMatchId = state.match?.match_id ?? state.match_id;
    const rawLastLogId = Number(state.last_log_id);
    const rawTurnNo = Number(state.match?.turn_no);
    const rawActorKey = String(state.turn?.key ?? '');
    const rawUserId = String(state.me?.user_id ?? '');
    if (String(rawMatchId ?? '') !== identity.matchId) mismatch('state.matchId', identity.matchId, rawMatchId);
    if (rawLastLogId !== identity.lastLogId) mismatch('state.lastLogId', identity.lastLogId, rawLastLogId);
    if (rawTurnNo !== identity.turnNo) mismatch('state.turnNo', identity.turnNo, rawTurnNo);
    if (rawActorKey !== identity.actorBattleKey) mismatch('state.actorBattleKey', identity.actorBattleKey, rawActorKey);
    if (rawUserId !== identity.viewerUserId) mismatch('state.viewerUserId', identity.viewerUserId, rawUserId);
    if (state.turn?.user_id !== context.gameClientPageUserId) mismatch('state.turn.user_id', context.gameClientPageUserId, state.turn?.user_id);
    if (String(state.turn?.side ?? '') !== identity.viewerSide) mismatch('state.turn.side', identity.viewerSide, state.turn?.side);
    if (state.ok !== true || !state.me?.in_match || !state.me?.alive || state.match?.ended
        || state.turn?.user_id !== context.gameClientPageUserId
        || String(state.turn?.side ?? '') !== String(identity.viewerSide)) {
      throw error('R420_DESCRIPTOR_BINDING_DECISION_NOT_CURRENT_ACTOR', 'descriptor binding is not from the live current account actor turn');
    }
    const matches = descriptorBinding.skills.filter(row => row && row.name === String(skillName));
    if (matches.length !== 1) throw error('R420_DESCRIPTOR_BINDING_SKILL_NOT_UNIQUE', `expected exactly one current-viewer descriptor for ${skillName}; found ${matches.length}`);
    const row = matches[0];
    if (row.descriptorMetadata?.schema !== METADATA_SCHEMA) throw error('R420_DESCRIPTOR_BINDING_METADATA_SCHEMA', `${skillName} descriptor metadata has an invalid schema`);
    if (!Array.isArray(state.me?.skills)) mismatch('state.me.skills', 'an explicit current-viewer skill array', state.me?.skills);
    const rawMatches = state.me.skills.map((skill, index) => ({ skill, index }))
      .filter(entry => {
        if (!entry.skill || typeof entry.skill !== 'object' || Array.isArray(entry.skill)) return false;
        const name = firstOwn(entry.skill, ['name'], entry.index);
        return name.present && String(name.value ?? '') === String(skillName);
      });
    if (rawMatches.length !== 1) mismatch('state.skillDescriptorCount', 1, rawMatches.length);
    const rawEntry = rawMatches[0];
    const currentId = firstOwn(rawEntry.skill, ['id'], rawEntry.index);
    if (!currentId.present || String(currentId.value ?? '') !== String(row.id)) {
      mismatch('state.skillDescriptorId', row.id, currentId.value);
    }
    const currentMetadata = normalizeDescriptorMetadata(rawEntry.skill, rawEntry.index);
    if (JSON.stringify(currentMetadata) !== JSON.stringify(row.descriptorMetadata)) {
      mismatch('state.skillDescriptorMetadata', JSON.stringify(row.descriptorMetadata), JSON.stringify(currentMetadata));
    }
    return {
      schema: SCHEMA,
      source: descriptorBinding.source,
      identity: jsonValue(identity, 'descriptorBinding.identity'),
      descriptor: jsonValue(row, `descriptorBinding.skills.${skillName}`),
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
