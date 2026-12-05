
'use strict';

// Pass through decision-time profile observations from the exact current
// pvp_battle_state.php response. Unknown nested game fields are preserved;
// private skill inventory and top-level account identity are not profile data.
const SKILL_INVENTORY_FIELDS = new Set([
  'skills', 'skillNames', 'skillInventory', 'availableSkills', 'opponentSkills',
  'opponentSkillInventory', 'skillDescriptors', 'privateSkills', 'loadoutSkills'
]);
const TOP_LEVEL_IDENTITY_FIELDS = new Set([
  'id', 'user_id', 'userId', 'username', 'display_name', 'displayName',
  'email', 'avatar', 'avatar_url', 'profile_url'
]);

function cloneObservation(value, path, excludedSkillFields) {
  if (Array.isArray(value)) return value.map((item, index) => cloneObservation(item, `${path}[${index}]`, excludedSkillFields));
  if (!value || typeof value !== 'object') return value;
  const result = {};
  for (const [key, nested] of Object.entries(value)) {
    if (SKILL_INVENTORY_FIELDS.has(key)) {
      excludedSkillFields.add(key);
      continue;
    }
    result[key] = cloneObservation(nested, path ? `${path}.${key}` : key, excludedSkillFields);
  }
  return result;
}

function projectCurrentViewerProfileFields(rawMe) {
  if (!rawMe || typeof rawMe !== 'object' || Array.isArray(rawMe)) {
    throw new TypeError('same-response payload.me must be an object for R444 profile observation projection');
  }
  const rawFields = {};
  const excludedTopLevelIdentityFields = [];
  const excludedSkillInventoryFields = new Set();
  for (const [key, value] of Object.entries(rawMe)) {
    if (TOP_LEVEL_IDENTITY_FIELDS.has(key)) {
      excludedTopLevelIdentityFields.push(key);
      continue;
    }
    if (SKILL_INVENTORY_FIELDS.has(key)) {
      excludedSkillInventoryFields.add(key);
      continue;
    }
    rawFields[key] = cloneObservation(value, key, excludedSkillInventoryFields);
  }
  return {
    rawFields: structuredClone(rawFields),
    excludedTopLevelIdentityFields: excludedTopLevelIdentityFields.sort(),
    excludedSkillInventoryFields: [...excludedSkillInventoryFields].sort()
  };
}

module.exports = { projectCurrentViewerProfileFields };

