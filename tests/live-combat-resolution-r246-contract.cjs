'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const SkillRules = require('../src/core/skill_rules.js');
const assert = require('node:assert/strict');
const {
  extractLiveCombatStatObservationsResearch246,
  RESOLUTION_FIELDS
} = require('../runtime/adapters/live_combat_stat_observation.js');

const HISTORICAL_RESOLUTION_FIELDS = [
  "skill_exchange_multiplier",
  "skill_extra_damage",
  "retaliation_token_multiplier",
  "clash_retaliation_token_multiplier",
  "pre_outgoing_target_damage",
  "pre_outgoing_self_damage",
  "combat_outgoing_multiplier",
  "outgoing_multiplier",
  "power_slash_multiplier",
  "turn_bonus_steps",
  "turn_bonus_interval",
  "turn_bonus_multiplier",
  "global_damage_multiplier",
  "actor_exchange_damage_multiplier",
  "target_exchange_damage_multiplier",
  "target_damage_taken_multiplier",
  "actor_damage_taken_multiplier",
  "pre_critical_target_damage",
  "pre_critical_self_damage",
  "critical_chance",
  "critical_triggered",
  "critical_multiplier",
  "retaliation_critical_chance",
  "retaliation_critical_triggered",
  "retaliation_critical_multiplier",
  "target_damage_input",
  "self_damage_input",
  "target_blocked",
  "target_damage_dealt",
  "self_blocked",
  "self_damage_dealt"
];
assert.equal(HISTORICAL_RESOLUTION_FIELDS.length, 31);
assert.deepEqual(Object.values(RESOLUTION_FIELDS).slice().sort(),
  HISTORICAL_RESOLUTION_FIELDS.slice().sort(),
  'R246 resolution map must match this bounded 31-path historical slice exactly');

function makePayload(formula, kind = 'attack') {
  return {
    ok: true,
    season_match: { id: 90210 },
    match: { turn_no: 17, ended: false },
    last_log_id: 2,
    new_logs: [{
      id: 2,
      datetime: 'synthetic-clock-unverified',
      details: {
        kind,
        formula,
        actor: { key: 'synthetic-actor', side: 'ally', name: 'actor' },
        target: { key: 'synthetic-target', side: 'enemy', name: 'target' },
        skill: { name: 'Synthetic Attack' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

const formula = Object.fromEntries(HISTORICAL_RESOLUTION_FIELDS.map((field, index) => [
  field,
  field === 'critical_triggered' ? true
    : field === 'retaliation_critical_triggered' ? false
      : 1.125 + index
]));
formula.unmapped_synthetic_marker = 'retained-without-projection';
const payload = makePayload(formula);
const before = structuredClone(payload);
const batch = extractLiveCombatStatObservationsResearch246(payload);
assert.equal(batch.attackObservations.length, 1);
const [observation] = batch.attackObservations;
assert.equal(observation.observationKind, 'attack_exchange_formula_snapshot');
assert.equal(observation.temporalScope, 'this_exchange_only');
assert.equal(observation.currentStatsPromotion,
  'forbidden_without_newer_observation_or_explicit_state_rule');
assert.deepEqual(observation.resolution, Object.fromEntries(
  Object.entries(RESOLUTION_FIELDS).map(([destination, field]) => [destination, formula[field]])
));
assert.deepEqual(observation.formulaFieldsPresent, Object.keys(formula));
assert.deepEqual(observation.rawFormula, formula);
assert.equal(observation.resolution.criticalTriggered, true);
assert.equal(observation.resolution.retaliationCriticalTriggered, false);
assert.deepEqual(payload, before, 'resolution observation must not mutate the source response');

const partialFormula = {
  skill_exchange_multiplier: 0,
  pre_critical_target_damage: null,
  critical_triggered: false,
  target_blocked: 0,
  self_damage_dealt: 0,
  unmapped_synthetic_marker: 0
};
const partial = extractLiveCombatStatObservationsResearch246(makePayload(partialFormula)).attackObservations[0];
assert.deepEqual(partial.resolution, {
  skillMultiplier: 0,
  preCriticalTargetDamage: null,
  criticalTriggered: false,
  targetBlocked: 0,
  selfDamageDealt: 0
}, 'explicit zero, null and false survive; absent fields remain absent');
assert.deepEqual(partial.formulaFieldsPresent, Object.keys(partialFormula));
assert.equal(partial.rawFormula.unmapped_synthetic_marker, 0);

const nonAttack = extractLiveCombatStatObservationsResearch246(makePayload(formula, 'status'));
assert.equal(nonAttack.attackObservations.length, 0,
  'resolution fields are not projected as an attack exchange for status/passive/support events');
assert.equal(nonAttack.logRows[0].hasFormula, true);
assert.equal(nonAttack.effectObservations[0].formula.critical_triggered, true,
  'non-attack formula data remains an event observation without resolution interpretation');

// R246 exposes the typed passive/status event's name and application-time
// duration without claiming this is the current remaining counter.
{
  const poisonBatch = extractLiveCombatStatObservationsResearch246(
    makePayload({
      effect: 'Poison',
      duration_full_turns: 3
    }, 'status'),
    { sinceLogId: 1 }
  );
  assert.equal(poisonBatch.cursor.status, 'contiguous_response_batch_only');
  assert.equal(poisonBatch.effectObservations.length, 1);
  const [poison] = poisonBatch.effectObservations;
  assert.equal(poison.source, 'pvp_battle_state.php');
  assert.equal(poison.kind, 'status');
  assert.equal(poison.effect, 'Poison');
  assert.equal(poison.durationFullTurns, 3);
  assert.equal(poison.temporalScope,
    'event_application_or_refresh_requires_lifecycle_reducer');
  assert.equal(poison.actor.key, 'synthetic-actor');
  assert.equal(poison.target.key, 'synthetic-target');
  assert.equal(poison.matchId, 90210);
  assert.equal(poison.logId, 2);
}

// A typed passive/status event exposes event-time application duration
// without promoting it to a current remaining Poison clock.
{
  const poisonBatch = extractLiveCombatStatObservationsResearch246(
    makePayload({
      effect: 'Poison',
      duration_full_turns: 3
    }, 'status'),
    { sinceLogId: 1 }
  );
  assert.equal(poisonBatch.cursor.status, 'contiguous_response_batch_only');
  assert.equal(poisonBatch.effectObservations.length, 1);
  const [poison] = poisonBatch.effectObservations;
  assert.equal(poison.source, 'pvp_battle_state.php');
  assert.equal(poison.kind, 'status');
  assert.equal(poison.effect, 'Poison');
  assert.equal(poison.durationFullTurns, 3);
  assert.equal(poison.temporalScope,
    'event_application_or_refresh_requires_lifecycle_reducer');
  assert.equal(poison.actor.key, 'synthetic-actor');
  assert.equal(poison.target.key, 'synthetic-target');
  assert.equal(poison.matchId, 90210);
  assert.equal(poison.logId, 2);
}

const { resolveCrit } = require('../src/core/combat_math.js');
assert.equal(resolveCrit(101, false, 1.5), 101);
assert.equal(resolveCrit(101, true, 1.5), 152);
assert.equal(resolveCrit(101, true, 1), 101);
assert.throws(() => resolveCrit(Number.NaN, true, 1.5), /Invalid crit inputs/);
assert.throws(() => resolveCrit(101, true, Number.POSITIVE_INFINITY), /Invalid crit inputs/);

// Astral Cataclysm's secondary splash is a separate base-skill calculation.
// It ignores the primary exchange's critical/global multipliers, applies the
// explicit 1.5x rider only to Engine-recognized debuffed recipients, and hits
// every other living opponent (not the direct target or allies).
{
  const astral = SkillRules.getSkill('Astral Cataclysm');
  assert.equal(astral.exchangeMultiplier, 12);
  assert.equal(astral.riders.splashSkillDamageMultiplier, 12);
  assert.equal(astral.riders.debuffedSplashMultiplier, 1.5);
  assert.equal(astral.riders.splashIgnoresCritAndGlobal, true);

  function fighter({
    id, side, hp = 100000, attackCore = 1600, defenseCore = 100,
    critChance = 0, critMultiplier = 1, poisonTurns = 0, stunTurns = 0
  }) {
    return api.effects.makeCombatant({
      id, side, class: side === 'ally' ? 'Grand Mage' : 'Warrior',
      maxHP: 100000, hp, shield: 0,
      attackCore, attackEquipment: 0,
      defenseCore, defenseEquipment: 0,
      critChance, critMultiplier,
      retaliationCritChance: 0, retaliationCritMultiplier: 1,
      evadeChance: 0,
      resource: 0, resourceMax: 100, advancedResourceName: 'Mana',
      tokens: 100, tokensMax: 100, chaosMarks: 0,
      poisonTurns, poisoned: poisonTurns > 0, stunTurns
    });
  }

  function resolveAstral({ critChance, critMultiplier, globalDamageMultiplier, seed }) {
    const attacker = fighter({
      id: 'astral-attacker', side: 'ally', critChance, critMultiplier
    });
    const primary = fighter({ id: 'astral-primary', side: 'enemy' });
    const plain = fighter({ id: 'astral-plain-secondary', side: 'enemy' });
    const poisoned = fighter({
      id: 'astral-poisoned-secondary', side: 'enemy', poisonTurns: 2
    });
    const stunnedOnly = fighter({
      id: 'astral-stunned-secondary', side: 'enemy', stunTurns: 2
    });
    const deadSecondary = fighter({
      id: 'astral-dead-secondary', side: 'enemy', hp: 0
    });
    const ally = fighter({ id: 'astral-ally', side: 'ally' });
    const primaryHpBefore = primary.hp;
    const secondaryTargets = [plain, poisoned, stunnedOnly, deadSecondary, ally];
    const secondaryHpBefore = new Map(secondaryTargets.map(unit => [unit.id, unit.hp]));
    const result = api.engine.resolveAttack({
      attacker,
      defender: primary,
      skill: { name: 'Astral Cataclysm' },
      modifiers: { globalDamageMultiplier },
      eventKey: 'astral-splash-' + seed,
      rng: new api.triggers.RandomStream(seed),
      combatants: [attacker, primary, plain, poisoned, stunnedOnly, deadSecondary, ally],
      procConfig: [],
      riderOutcomes: {},
      resourceTransition: null
    });
    const splash = result.riderEvents
      .filter(event => event.tag === 'astral_splash')
      .map(event => ({ targetId: event.targetId, dealt: event.dealt }))
      .sort((left, right) => left.targetId.localeCompare(right.targetId));
    const secondaryHpDeltas = secondaryTargets
      .map(unit => ({ targetId: unit.id, dealt: secondaryHpBefore.get(unit.id) - unit.hp }))
      .sort((left, right) => left.targetId.localeCompare(right.targetId));
    return {
      primaryDamage: primaryHpBefore - primary.hp,
      splash,
      secondaryHpDeltas
    };
  }

  const ordinaryPrimary = resolveAstral({
    critChance: 0, critMultiplier: 1, globalDamageMultiplier: 0.25, seed: 60401
  });
  const boostedPrimary = resolveAstral({
    critChance: 1, critMultiplier: 2, globalDamageMultiplier: 1.25, seed: 60402
  });

  assert.notEqual(ordinaryPrimary.primaryDamage, boostedPrimary.primaryDamage,
    'the primary exchange must respond to its critical/global formula inputs');
  const expectedSplash = [
    { targetId: 'astral-plain-secondary', dealt: 19200 },
    { targetId: 'astral-poisoned-secondary', dealt: 28800 },
    { targetId: 'astral-stunned-secondary', dealt: 19200 }
  ];
  assert.deepEqual(ordinaryPrimary.splash, expectedSplash);
  assert.deepEqual(boostedPrimary.splash, expectedSplash,
    'secondary splash must remain independent of primary critical/global multipliers');
  const expectedSecondaryHpDeltas = [
    { targetId: 'astral-ally', dealt: 0 },
    { targetId: 'astral-dead-secondary', dealt: 0 },
    { targetId: 'astral-plain-secondary', dealt: 19200 },
    { targetId: 'astral-poisoned-secondary', dealt: 28800 },
    { targetId: 'astral-stunned-secondary', dealt: 19200 }
  ];
  assert.deepEqual(ordinaryPrimary.secondaryHpDeltas, expectedSecondaryHpDeltas,
    'splash receipts must correspond to actual HP transitions and leave dead opponents/allies untouched');
  assert.deepEqual(boostedPrimary.secondaryHpDeltas, expectedSecondaryHpDeltas,
    'recipient HP transitions must remain independent of primary critical/global multipliers');
  for (const scenario of [ordinaryPrimary, boostedPrimary]) {
    const hpDeltaByTarget = new Map(scenario.secondaryHpDeltas.map(row => [row.targetId, row.dealt]));
    for (const event of scenario.splash) {
      assert.equal(event.dealt, hpDeltaByTarget.get(event.targetId),
        'each astral_splash event amount must equal the recipient HP loss');
    }
  }
  assert.equal(ordinaryPrimary.splash.some(event =>
    event.targetId === 'astral-primary' || event.targetId === 'astral-ally'
      || event.targetId === 'astral-dead-secondary'), false);
  assert.equal(ordinaryPrimary.splash.some(event =>
    event.targetId === 'astral-stunned-secondary' && event.dealt === 28800), false,
  'Stun alone is not counted as an Astral splash debuff');
}

// Astral secondary splash must not bypass an active Aegis recipient.
{
  function aegisFighter(id, side) {
    return api.effects.makeCombatant({
      id, side, class: side === 'ally' ? 'Grand Mage' : 'Paladin',
      maxHP: 100000, hp: 100000, shield: 0,
      attackCore: 1600, attackEquipment: 0,
      defenseCore: 100, defenseEquipment: 0,
      critChance: 0, critMultiplier: 1,
      retaliationCritChance: 0, retaliationCritMultiplier: 1,
      evadeChance: 0,
      resource: 0, resourceMax: 100, advancedResourceName: 'Mana',
      tokens: 100, tokensMax: 100, chaosMarks: 0
    });
  }
  const attacker = aegisFighter('astral-aegis-attacker', 'ally');
  const primary = aegisFighter('astral-aegis-primary', 'enemy');
  const protectedSecondary = aegisFighter('astral-aegis-secondary', 'enemy');
  const protector = aegisFighter('astral-aegis-protector', 'enemy');
  api.effects.applyAegisProtectionToRecipients([protectedSecondary], protector);
  assert.equal(protectedSecondary.aegisProtections.length, 1);
  assert.equal(protectedSecondary.aegisProtections[0].protectorId, protector.id);
  assert.equal(protectedSecondary.aegisProtections[0].actionsRemaining, 1);

  const participants = [attacker, primary, protectedSecondary, protector];
  const before = participants.map(unit => ({
    id: unit.id,
    hp: unit.hp,
    shield: unit.shield,
    resource: unit.resource,
    aegisProtections: structuredClone(unit.aegisProtections)
  }));
  assert.throws(() => api.engine.resolveAttack({
    attacker,
    defender: primary,
    skill: { name: 'Astral Cataclysm' },
    eventKey: 'astral-secondary-aegis-fail-closed',
    rng: new api.triggers.RandomStream(60403),
    combatants: participants,
    procConfig: [],
    riderOutcomes: {},
    resourceTransition: null
  }), error => error.code === 'STRATEGY_AEGIS_SECONDARY_DAMAGE_INTERACTION_UNRESOLVED'
    && error.skill === 'Astral Cataclysm'
    && error.recipientIds.includes(protectedSecondary.id),
  'Astral splash must fail closed while any living secondary recipient has an active Aegis link');
  assert.deepEqual(participants.map(unit => ({
    id: unit.id,
    hp: unit.hp,
    shield: unit.shield,
    resource: unit.resource,
    aegisProtections: structuredClone(unit.aegisProtections)
  })), before,
  'the unresolved secondary Aegis interaction must reject before primary damage, shield, resource or link mutation');
}

console.log('R246 resolution-stage projection and Astral splash contract passed; 31 source fields, absent/null/zero/false, non-attack exclusion, crit helper boundaries and per-recipient splash and Aegis fail-closed formulas verified');
