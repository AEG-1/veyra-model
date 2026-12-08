'use strict';

const assert = require('node:assert/strict');
const R246 = require('../runtime/adapters/live_combat_stat_observation_research246.js');

// Freeze the historical-to-R246 map contract separately from the runtime map.
// These names are the exact 43-leaf intersection with the pinned 192-path
// historical formula inventory; this test checks projection, not formula parity.
const EXPECTED_ACTOR_ATTACK = {
  core: {
    base: 'attack_core_base',
    beforeLiveBuffs: 'attack_core_before_live_buffs',
    legacyBonus: 'attack_core_legacy_bonus',
    slotBuffPct: 'attack_slot_buff_pct',
    skillBuffPct: 'attack_skill_buff_pct',
    liveBonus: 'attack_live_bonus',
    effective: 'attack_core_effective'
  },
  equipment: {
    base: 'equipment_attack_base',
    legacyBonus: 'equipment_attack_legacy_bonus',
    effective: 'equipment_attack'
  },
  pet: {
    rawTotal: 'pet_attack_raw_total',
    base: 'pet_attack_base',
    legacyBonusRaw: 'pet_attack_legacy_bonus_raw',
    contributionBase: 'pet_attack_contribution_base',
    contributionLegacyBonus: 'pet_attack_contribution_legacy_bonus',
    contribution: 'pet_attack_contribution'
  }
};

const EXPECTED_TARGET_DEFENSE = {
  core: {
    base: 'defense_core_base',
    beforeLiveBuffs: 'defense_core_before_live_buffs',
    legacyBonus: 'defense_core_legacy_bonus',
    slotBuffPct: 'defense_slot_buff_pct',
    skillBuffPct: 'defense_skill_buff_pct',
    liveBonus: 'defense_live_bonus',
    effective: 'defense_core_effective'
  },
  equipment: {
    base: 'equipment_defense_base',
    legacyBonus: 'equipment_defense_legacy_bonus',
    effective: 'equipment_defense'
  },
  pet: {
    rawTotal: 'pet_defense_raw_total',
    base: 'pet_defense_base',
    legacyBonusRaw: 'pet_defense_legacy_bonus_raw',
    contributionBase: 'pet_defense_contribution_base',
    contributionLegacyBonus: 'pet_defense_contribution_legacy_bonus',
    contribution: 'pet_defense_contribution'
  }
};

const EXPECTED_EXCHANGE = {
  attackerScore: 'exchange_attacker_score',
  defenderScore: 'exchange_defender_score',
  advantage: 'exchange_advantage_score',
  winner: 'exchange_winner',
  attackerCoreUsed: 'score_attacker_attack_core',
  attackerEquipmentUsed: 'score_attacker_equipment_attack',
  defenderCoreUsed: 'score_defender_defense_core',
  defenderEquipmentUsed: 'score_defender_equipment_defense',
  targetDamageBase: 'exchange_target_damage_base',
  selfDamageBase: 'exchange_self_damage_base',
  advancedDamageBaseToTarget: 'advanced_damage_base_to_target'
};

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function copyExpectedFlat(source, mapping) {
  const out = {};
  for (const [destination, sourceField] of Object.entries(mapping)) {
    if (hasOwn(source, sourceField)) out[destination] = source[sourceField];
  }
  return out;
}

function copyExpectedNested(source, mapping) {
  const out = {};
  for (const [group, fields] of Object.entries(mapping)) {
    const projected = copyExpectedFlat(source, fields);
    if (Object.keys(projected).length) out[group] = projected;
  }
  return out;
}

function mappedLeaves(mapping, prefix = '') {
  const leaves = [];
  for (const [key, value] of Object.entries(mapping)) {
    const next = prefix ? prefix + '.' + key : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      leaves.push(...mappedLeaves(value, next));
    } else {
      leaves.push({ projectionPath: next, sourceField: value });
    }
  }
  return leaves;
}

function makePayload(formula) {
  return {
    ok: true,
    match_id: 7001,
    last_log_id: 42,
    match: { turn_no: 3, ended: false },
    new_logs: [{
      id: 42,
      datetime: null,
      details: {
        kind: 'attack',
        formula,
        actor: { key: 'ally-unit-1', side: 'ally', name: null },
        target: { key: 'enemy-unit-1', side: 'enemy', name: null },
        skill: { name: 'Synthetic attack probe' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'ally-unit-1' } } },
      enemy: { players_by_num: { '1': { key: 'enemy-unit-1' } } }
    }
  };
}

function extract(formula) {
  return R246.extractLiveCombatStatObservationsResearch246(
    makePayload(formula),
    { sinceLogId: 41 }
  );
}

async function main() {
  assert.deepEqual(R246.ACTOR_ATTACK_FIELDS, EXPECTED_ACTOR_ATTACK,
    'the maintained actor-attack projection stays aligned to its 16 historical leaves');
  assert.deepEqual(R246.TARGET_DEFENSE_FIELDS, EXPECTED_TARGET_DEFENSE,
    'the maintained target-defense projection stays aligned to its 16 historical leaves');
  assert.deepEqual(R246.EXCHANGE_FIELDS, EXPECTED_EXCHANGE,
    'the maintained exchange projection stays aligned to its 11 historical leaves');

  const actorLeaves = mappedLeaves(EXPECTED_ACTOR_ATTACK);
  const targetLeaves = mappedLeaves(EXPECTED_TARGET_DEFENSE);
  const exchangeLeaves = mappedLeaves(EXPECTED_EXCHANGE);
  const allLeaves = [...actorLeaves, ...targetLeaves, ...exchangeLeaves];
  assert.equal(actorLeaves.length, 16);
  assert.equal(targetLeaves.length, 16);
  assert.equal(exchangeLeaves.length, 11);
  assert.equal(allLeaves.length, 43);
  assert.equal(new Set(allLeaves.map(row => row.sourceField)).size, 43);

  // Complete source projection: all 43 named leaves are present. Unique
  // sentinels let every projected destination be checked independently.
  const formula = {};
  let numericSentinel = 100;
  for (const leaf of allLeaves) {
    formula[leaf.sourceField] = leaf.sourceField === 'exchange_winner'
      ? 'synthetic-winner-label'
      : numericSentinel++;
  }
  formula.unmapped_future_leaf = { retained: true };
  const originalPayload = makePayload(formula);
  const payloadBefore = structuredClone(originalPayload);
  const result = R246.extractLiveCombatStatObservationsResearch246(
    originalPayload,
    { sinceLogId: 41 }
  );
  assert.equal(result.attackObservations.length, 1);
  const attack = result.attackObservations[0];

  assert.deepEqual(attack.actorCombatStats.attack,
    copyExpectedNested(formula, EXPECTED_ACTOR_ATTACK));
  assert.deepEqual(attack.targetCombatStats.defense,
    copyExpectedNested(formula, EXPECTED_TARGET_DEFENSE));
  assert.deepEqual(attack.exchange,
    copyExpectedFlat(formula, EXPECTED_EXCHANGE));
  assert.deepEqual(attack.rawFormula, formula,
    'unknown or future formula fields remain in the raw observation');
  assert.equal(attack.formulaFieldsPresent.length, 44);
  assert.ok(attack.formulaFieldsPresent.includes('unmapped_future_leaf'));
  assert.deepEqual(originalPayload, payloadBefore,
    'the observation adapter must not mutate the source response');
  assert.equal(result.cursor.status, 'contiguous_response_batch_only');
  assert.equal(result.cursor.expectedLogCount, 1);
  assert.equal(result.completeness.liveCurrentStatsEstablishedByHistoricalFormulaRows, false);

  // Absence is not a default. Only own-present keys are projected; observed
  // zero, null, false and empty-string values are retained without coercion.
  const sparseFormula = {
    attack_core_base: 0,
    attack_core_effective: null,
    attack_skill_buff_pct: false,
    exchange_winner: '',
    unmapped_future_leaf: 'keep-raw-only'
  };
  const sparse = extract(sparseFormula).attackObservations[0];
  assert.deepEqual(sparse.actorCombatStats.attack, {
    core: { base: 0, effective: null, skillBuffPct: false }
  });
  assert.deepEqual(sparse.targetCombatStats.defense, {});
  assert.deepEqual(sparse.exchange, { winner: '' });
  assert.deepEqual(sparse.rawFormula, sparseFormula);
  assert.deepEqual(sparse.formulaFieldsPresent, [
    'attack_core_base', 'attack_core_effective', 'attack_skill_buff_pct',
    'exchange_winner', 'unmapped_future_leaf'
  ]);
  assert.equal(hasOwn(sparse.actorCombatStats.attack.core, 'beforeLiveBuffs'), false);
  assert.equal(hasOwn(sparse.targetCombatStats.defense, 'core'), false);
  assert.equal(hasOwn(sparse.exchange, 'attackerScore'), false);

  console.log('R246 43-field projection contract passed; source presence, zero/null/false/empty states, absent fields and raw passthrough preserved');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
