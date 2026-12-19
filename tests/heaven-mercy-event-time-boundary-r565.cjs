'use strict';

// R565 bounds the Engine's explicit Heaven Mercy event-time applied-heal
// input. This Tier 1 synthetic Engine test defines no heal multiplier,
// recipient-selection rule, proc probability, or authenticated loadout.
const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const skillBook = require('../data/skill_book.json');

const SKILL = 'Heaven Mercy';
assert.equal(skillBook.skills[SKILL].kind, 'atk');
assert.equal(skillBook.skills[SKILL].ult, true);
assert.equal(skillBook.kits.Saint.includes(SKILL), true);

function fighter({ id, side, className, hp = 80000, maxHP = 100000,
  attackCore = 400, attackEquipment = 80, defenseCore = 500,
  defenseEquipment = 100, evadeChance = 0, poisonTurns = 0 }) {
  return api.effects.makeCombatant({
    id, side, class: className, hp, maxHP, shield: 0,
    tokens: 100, tokensMax: 100, chaosMarks: 0,
    resource: 0, resourceMax: 100, advancedResourceName: side === 'ally' ? 'Grace' : 'Oath',
    attackCore, attackEquipment, defenseCore, defenseEquipment,
    critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance, poisonTurns
  });
}

function makeFiveVFive({ evaded = false, casterClass = 'Saint' } = {}) {
  return [
    fighter({ id: 'saint-caster', side: 'ally', className: casterClass, hp: 80000,
      attackCore: 1200, attackEquipment: 240 }),
    fighter({ id: 'ally-2', side: 'ally', className: 'Paladin', hp: 99950, poisonTurns: 4 }),
    fighter({ id: 'ally-3', side: 'ally', className: 'Paladin', hp: 75000, poisonTurns: 3 }),
    fighter({ id: 'ally-4', side: 'ally', className: 'Paladin', hp: 90000 }),
    fighter({ id: 'ally-5', side: 'ally', className: 'Paladin', hp: 88000 }),
    fighter({ id: 'enemy-1', side: 'enemy', className: evaded ? null : 'Paladin', hp: 90000,
      attackCore: 100, attackEquipment: 20, evadeChance: evaded ? 1 : 0 }),
    fighter({ id: 'enemy-2', side: 'enemy', className: 'Paladin' }),
    fighter({ id: 'enemy-3', side: 'enemy', className: 'Paladin' }),
    fighter({ id: 'enemy-4', side: 'enemy', className: 'Paladin' }),
    fighter({ id: 'enemy-5', side: 'enemy', className: 'Paladin' })
  ];
}

function resolve(roster, outcome, seed, skillName = SKILL) {
  const attacker = roster.find(unit => unit.id === 'saint-caster' || unit.id === 'solo-saint');
  const defender = roster.find(unit => unit.id === 'enemy-1' || unit.id === 'solo-target');
  const riderOutcomes = outcome === undefined ? {} : { heavenMercy: outcome };
  return api.engine.resolveAttack({
    attacker, defender, skill: { name: skillName },
    eventKey: 'r565-heaven-mercy-' + seed, rng: new api.triggers.RandomStream(seed),
    combatants: roster, procConfig: [], resourceTransition: null, riderOutcomes
  });
}

function assertAtomicFailure(roster, outcome, seed, code, skillName = SKILL) {
  const before = structuredClone(roster);
  assert.throws(() => resolve(roster, outcome, seed, skillName),
    error => error.code === code,
    'invalid or unresolved Heaven Mercy event-time input must fail with ' + code);
  assert.deepEqual(roster, before, 'rejected Heaven Mercy outcome must not partially mutate combatants');
}

// 5v5 positive case: caller supplies already-applied amounts and exact living
// same-side recipient IDs. The Engine caps HP at maxHP and does not apply
// Poison/Miracle Thread a second time to an already-applied amount.
const fiveVFive = makeFiveVFive();
const caster = fiveVFive.find(unit => unit.id === 'saint-caster');
const cappedRecipient = fiveVFive.find(unit => unit.id === 'ally-2');
const poisonedRecipient = fiveVFive.find(unit => unit.id === 'ally-3');
const supplied = {
  casterHealApplied: 500,
  recipientHeals: [
    { recipientId: 'ally-2', appliedAmount: 1200 },
    { recipientId: 'ally-3', appliedAmount: 250 }
  ]
};
const result = resolve(fiveVFive, supplied, 56501);
assert.equal(result.damage.evasion.triggered, false);
const casterEvent = result.riderEvents.find(event => event.effect === 'heaven_mercy_caster_heal');
const teamEvents = result.riderEvents.filter(event => event.effect === 'heaven_mercy_team_heal');
assert.ok(casterEvent);
assert.equal(teamEvents.length, 2);
assert.equal(casterEvent.input, 500);
assert.equal(casterEvent.observedAppliedAmount, true);
assert.equal(caster.hp, casterEvent.hpAfter);
assert.equal(casterEvent.hpAfter - casterEvent.hpBefore, casterEvent.healed);
const cappedEvent = teamEvents.find(event => event.recipientId === 'ally-2');
const poisonEvent = teamEvents.find(event => event.recipientId === 'ally-3');
assert.equal(cappedEvent.input, 1200);
assert.equal(cappedEvent.healed, 50, 'actual heal is capped by recipient maxHP');
assert.equal(poisonEvent.input, 250);
assert.equal(poisonEvent.healed, 250, 'applied amount is not reduced a second time for Poison');
assert.equal(cappedRecipient.hp, cappedRecipient.maxHP);
assert.equal(poisonedRecipient.poisonTurns, 3, 'Heaven Mercy does not rewrite the Poison clock');

// Bounded solo case: the only living same-side recipient is the Saint caster.
const soloRoster = [
  fighter({ id: 'solo-saint', side: 'ally', className: 'Saint', hp: 80000 }),
  fighter({ id: 'solo-target', side: 'enemy', className: 'Paladin', hp: 90000,
    attackCore: 100, attackEquipment: 20 })
];
const soloResult = api.engine.resolveAttack({
  attacker: soloRoster[0], defender: soloRoster[1], skill: { name: SKILL },
  eventKey: 'r565-heaven-mercy-solo', rng: new api.triggers.RandomStream(56502),
  combatants: soloRoster, procConfig: [], resourceTransition: null,
  riderOutcomes: { heavenMercy: { casterHealApplied: 125,
    recipientHeals: [{ recipientId: 'solo-saint', appliedAmount: 75 }] } }
});
assert.equal(soloResult.damage.evasion.triggered, false);
assert.equal(soloResult.riderEvents.filter(event =>
  event.effect === 'heaven_mercy_caster_heal' || event.effect === 'heaven_mercy_team_heal').length, 2);
assert.equal(soloResult.riderEvents.find(event => event.effect === 'heaven_mercy_team_heal').recipientId, 'solo-saint');

// Missing/malformed outcomes, wrong recipients, and unsupported roster/actor
// shapes stay fail-closed and atomic.
assertAtomicFailure(makeFiveVFive(), undefined, 56510, 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED');
assertAtomicFailure(makeFiveVFive(), null, 56511, 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED');
for (const amount of [null, '500', 0, -1]) {
  assertAtomicFailure(makeFiveVFive(), { casterHealApplied: amount, recipientHeals: [] },
    56512, 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED');
}
// Non-finite values are rejected even earlier by the generic bounded
// JSON-like rider-outcome snapshot, before Heaven Mercy's skill-specific
// semantic validator is allowed to inspect them.
for (const amount of [Infinity, NaN]) {
  assertAtomicFailure(makeFiveVFive(), { casterHealApplied: amount, recipientHeals: [] },
    56523, 'STRATEGY_RIDER_OUTCOMES_INVALID');
}
assertAtomicFailure(makeFiveVFive(), { casterHealApplied: 100, recipientHeals: null },
  56513, 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED');
assertAtomicFailure(makeFiveVFive(), { casterHealApplied: 100, recipientHeals: [
  { recipientId: 'ally-2', appliedAmount: 50, extra: true }
]}, 56514, 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED');
assertAtomicFailure(makeFiveVFive(), { casterHealApplied: 100, recipientHeals: [
  { recipientId: 'ally-2', appliedAmount: 50 },
  { recipientId: 'ally-2', appliedAmount: 60 }
]}, 56515, 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED');
assertAtomicFailure(makeFiveVFive(), { casterHealApplied: 100, recipientHeals: [
  { recipientId: 'enemy-2', appliedAmount: 50 }
]}, 56516, 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED');
const deadRecipientRoster = makeFiveVFive();
deadRecipientRoster.find(unit => unit.id === 'ally-2').alive = false;
deadRecipientRoster.find(unit => unit.id === 'ally-2').hp = 0;
assertAtomicFailure(deadRecipientRoster, { casterHealApplied: 100, recipientHeals: [
  { recipientId: 'ally-2', appliedAmount: 50 }
]}, 56517, 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED');
assertAtomicFailure(makeFiveVFive(), { casterHealApplied: 100, recipientHeals: [
  { recipientId: 'unknown-actor', appliedAmount: 50 }
]}, 56518, 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED');
assertAtomicFailure(makeFiveVFive().slice(0, 8), { casterHealApplied: 100, recipientHeals: [
  { recipientId: 'ally-2', appliedAmount: 50 }
]}, 56519, 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED');
assertAtomicFailure(makeFiveVFive({ casterClass: 'Paladin' }), {
  casterHealApplied: 100, recipientHeals: [{ recipientId: 'ally-2', appliedAmount: 50 }]
}, 56520, 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED');
assertAtomicFailure(makeFiveVFive(), { casterHealApplied: 100, recipientHeals: [] },
  56521, 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED', 'Slash');

// Explicit applied outcomes cannot be committed for an evaded cast.
assertAtomicFailure(makeFiveVFive({ evaded: true }), supplied, 56522,
  'STRATEGY_HEAVEN_MERCY_EVADED_OUTCOME_INVALID');

console.log('R565 Heaven Mercy event-time boundary passed: explicit caller-supplied caster/recipient applied amounts only; living same-side recipient and complete-roster checks; HP cap and Poison non-reapplication; bounded 1v1 caster-only recipient; missing/malformed/contradictory/evaded outcomes fail closed atomically; no heal formula or recipient-selection inference; Tier 1 synthetic only');
