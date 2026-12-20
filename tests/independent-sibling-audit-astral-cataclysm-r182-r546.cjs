'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const skillBook = require('../data/skill_book.json');
const riderBook = require('../data/skill_riders.json');

const SKILL = 'Astral Cataclysm';
const RIDER = riderBook.skills[SKILL];

assert.equal(skillBook.skills[SKILL].kind, 'atk');
assert.equal(skillBook.skills[SKILL].ult, true);
assert.equal(skillBook.skills[SKILL].mult, 12);
assert.deepEqual(RIDER, {
  splashSkillDamageMultiplier: 12,
  debuffedSplashMultiplier: 1.5,
  splashIgnoresCritAndGlobal: true
});

function fighter({
  id,
  side,
  className = 'Paladin',
  hp = 100000000,
  maxHP = 100000000,
  shield = 0,
  attackCore = 2000,
  attackEquipment = 400,
  defenseCore = 500,
  defenseEquipment = 100,
  critChance = 0,
  critMultiplier = 1,
  evadeChance = 0,
  poisonTurns = 0,
  bleedStacks = 0,
  bleedTurns = 0,
  burnTurns = 0,
  stunTurns = 0,
  effects = []
}) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: className,
    hp,
    maxHP,
    shield,
    attackCore,
    attackEquipment,
    defenseCore,
    defenseEquipment,
    critChance,
    critMultiplier,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance,
    resource: 0,
    resourceMax: 100,
    advancedResourceName: side === 'ally' ? 'Arcane Charge' : 'Oath',
    tokens: 40,
    tokensMax: 40,
    chaosMarks: 0,
    poisonTurns,
    bleedStacks,
    bleedTurns,
    burnTurns,
    stunTurns
  });
  unit.effects.push(...effects.map(effect => ({ ...effect })));
  return unit;
}

function makeRoster({ evaded = false } = {}) {
  const attacker = fighter({
    id: 'astral-caster',
    side: 'ally',
    className: 'Grand Mage',
    attackCore: 12000,
    attackEquipment: 2400,
    critChance: 1,
    critMultiplier: 2.25
  });
  const protector = fighter({
    id: 'ally-protector',
    side: 'ally',
    className: 'Paladin',
    attackCore: 900,
    attackEquipment: 180
  });
  const primary = fighter({
    id: 'primary-target',
    side: 'enemy',
    className: evaded ? 'Assassin' : 'Paladin',
    attackCore: 300,
    attackEquipment: 60,
    evadeChance: evaded ? 1 : 0
  });
  const secondary = [
    fighter({ id: 'secondary-plain', side: 'enemy' }),
    fighter({ id: 'secondary-stun-only', side: 'enemy', stunTurns: 2 }),
    fighter({ id: 'secondary-poison', side: 'enemy', poisonTurns: 1 }),
    fighter({ id: 'secondary-bleed', side: 'enemy', bleedStacks: 1, bleedTurns: 2 }),
    fighter({ id: 'secondary-burn', side: 'enemy', burnTurns: 1 }),
    fighter({
      id: 'secondary-outgoing-penalty',
      side: 'enemy',
      effects: [{ key: 'outgoing_damage', multiplier: 0.9, turns: 1, source: 'synthetic-contract' }]
    }),
    fighter({
      id: 'secondary-explicit-debuff',
      side: 'enemy',
      effects: [{ key: 'synthetic_debuff', multiplier: 1, turns: 1, debuff: true }]
    })
  ];
  const deadSecondary = fighter({ id: 'secondary-dead', side: 'enemy', hp: 0 });
  deadSecondary.hp = 0;
  deadSecondary.alive = false;
  return {
    attacker,
    protector,
    primary,
    secondary,
    deadSecondary,
    allies: [attacker, protector],
    roster: [attacker, protector, primary, ...secondary, deadSecondary]
  };
}

function resolve({
  globalDamageMultiplier = 0.25,
  evaded = false,
  rosterFixture = makeRoster({ evaded }),
  riderOverrides = null
} = {}) {
  const result = api.engine.resolveAttack({
    attacker: rosterFixture.attacker,
    defender: rosterFixture.primary,
    skill: { name: SKILL, ...(riderOverrides === null ? {} : { riders: riderOverrides }) },
    eventKey: 'astral-cataclysm-interaction-contract',
    rng: new api.triggers.RandomStream(54601),
    modifiers: { globalDamageMultiplier },
    resourceTransition: null,
    riderOutcomes: {},
    procConfig: [],
    combatants: rosterFixture.roster
  });
  return { ...rosterFixture, result };
}

function splashEvents(result) {
  return result.riderEvents.filter(event => event.source === SKILL && event.tag === 'astral_splash');
}

// 1. The maintained debuff predicate is intentionally narrower than "has a
// status". Stun by itself is not a debuff for Astral Cataclysm's ×1.5 splash.
const lowGlobal = resolve({ globalDamageMultiplier: 0.25 });
assert.equal(lowGlobal.result.damage.evasion.triggered, false);
assert.equal(lowGlobal.result.damage.targetCrit.triggered, true);
assert.ok(lowGlobal.result.damage.targetPostCrit > lowGlobal.result.damage.stages.preCritTarget,
  'the primary critical modifier increases the post-global primary damage above its pre-critical input');
const lowSplash = splashEvents(lowGlobal.result);
assert.equal(lowSplash.length, lowGlobal.secondary.length,
  'one splash event is emitted for each living secondary enemy and no other roster row');
const baseSplash = lowGlobal.result.damage.stages.afterSkill;
assert.ok(baseSplash > 0);

// Splash outcomes carry the exact secondary recipient identity so
// downstream traces do not need to infer recipients from event ordering.
for (let index = 0; index < lowGlobal.secondary.length; index += 1) {
  const unit = lowGlobal.secondary[index];
  const event = lowSplash[index];
  assert.equal(event.source, SKILL);
  assert.equal(event.tag, 'astral_splash');
  assert.equal(event.targetId, String(unit.id), 'splash outcome must identify its exact recipient');
  const expectsDebuff = [
    'secondary-poison',
    'secondary-bleed',
    'secondary-burn',
    'secondary-outgoing-penalty',
    'secondary-explicit-debuff'
  ].includes(unit.id);
  assert.equal(event.input, baseSplash * (expectsDebuff ? 1.5 : 1), unit.id);
  assert.ok(event.dealt > 0);
  assert.equal(unit.hp, 100000000 - event.dealt, unit.id + ' receives exactly its corresponding splash event');
}
assert.equal(lowGlobal.primary.hp, 100000000 - lowGlobal.result.damage.target.dealt,
  'the primary target receives only the primary critical hit');
assert.equal(lowGlobal.attacker.hp, 100000000 - lowGlobal.result.damage.retaliation.dealt,
  'the attacker receives only the exchange retaliation');
assert.equal(lowGlobal.protector.hp, 100000000, 'an ally is not a splash target');
assert.equal(lowGlobal.deadSecondary.hp, 0, 'a dead enemy is excluded');

// The independent catalog rider, not the primary action multiplier, controls
// the special splash amount. This is a contract probe, not a new game rule.
const configuredMultiplier = resolve({
  riderOverrides: { ...RIDER, splashSkillDamageMultiplier: 6 }
});
const configuredMultiplierSplash = splashEvents(configuredMultiplier.result);
assert.equal(configuredMultiplierSplash.length, lowSplash.length);
for (let index = 0; index < configuredMultiplierSplash.length; index += 1) {
  const unit = configuredMultiplier.secondary[index];
  const expectsDebuff = [
    'secondary-poison', 'secondary-bleed', 'secondary-burn',
    'secondary-outgoing-penalty', 'secondary-explicit-debuff'
  ].includes(unit.id);
  assert.equal(configuredMultiplierSplash[index].input,
    baseSplash * (6 / RIDER.splashSkillDamageMultiplier)
      * (expectsDebuff ? RIDER.debuffedSplashMultiplier : 1),
    'the dedicated splash multiplier is consumed independently of the primary skill multiplier');
}

// An explicit pre-critical/pre-global basis is required for this specialized
// lane. Missing or false declarations remain unresolved and mutate nothing.
for (const riderVariant of [
  { ...RIDER, splashIgnoresCritAndGlobal: false },
  (() => { const value = { ...RIDER }; delete value.splashIgnoresCritAndGlobal; return value; })()
]) {
  const fixture = makeRoster();
  const before = structuredClone(fixture.roster);
  assert.throws(
    () => resolve({ rosterFixture: fixture, riderOverrides: riderVariant }),
    error => error?.code === 'STRATEGY_SKILL_RIDERS_INVALID'
      && error?.field === 'splashIgnoresCritAndGlobal'
  );
  assert.deepEqual(fixture.roster, before,
    'an unsupported splash damage basis is rejected before combatant mutation');
}

// 2. The special splash lane uses the pre-critical/pre-global skill stage.
// Changing the global multiplier changes the primary hit but not secondary
// splash input; the critical primary hit is not copied to splash targets.
const highGlobal = resolve({ globalDamageMultiplier: 0.85 });
const highSplash = splashEvents(highGlobal.result);
assert.equal(highSplash.length, lowSplash.length);
assert.deepEqual(highSplash.map(event => event.targetId), lowSplash.map(event => event.targetId));
for (let index = 0; index < highSplash.length; index += 1) {
  assert.equal(highSplash[index].input, lowSplash[index].input,
    'global damage changes the primary lane, not the pre-global Astral splash input');
}
assert.notEqual(
  highGlobal.result.damage.targetPostCrit,
  lowGlobal.result.damage.targetPostCrit,
  'the primary hit reflects its global multiplier while the splash lane does not'
);

// 3. If the primary attack is evaded, secondary splash is suppressed entirely.
const evaded = resolve({ evaded: true });
assert.equal(evaded.result.damage.evasion.triggered, true);
assert.equal(splashEvents(evaded.result).length, 0);
for (const unit of evaded.secondary) {
  assert.equal(unit.hp, 100000000, `evaded primary leaves ${unit.id} unchanged`);
}

// 4. An active Aegis recipient in the secondary enemy domain blocks this
// un-intercepted AoE path before any combatant state is mutated.
const protectedFixture = makeRoster();
const protectedSecondary = protectedFixture.secondary.find(unit => unit.id === 'secondary-poison');
const enemyProtector = fighter({
  id: 'enemy-aegis-protector',
  side: 'enemy',
  className: 'Paladin'
});
protectedFixture.roster.push(enemyProtector);
api.effects.applyAegisProtection(protectedSecondary, enemyProtector);
const protectedBefore = structuredClone(protectedFixture.roster);
assert.throws(
  () => api.engine.resolveAttack({
    attacker: protectedFixture.attacker,
    defender: protectedFixture.primary,
    skill: { name: SKILL },
    eventKey: 'astral-cataclysm-active-aegis-boundary',
    rng: new api.triggers.RandomStream(54602),
    modifiers: { globalDamageMultiplier: 0.25 },
    resourceTransition: null,
    riderOutcomes: {},
    procConfig: [],
    combatants: protectedFixture.roster
  }),
  error => error?.code === 'STRATEGY_AEGIS_SECONDARY_DAMAGE_INTERACTION_UNRESOLVED'
);
assert.deepEqual(protectedFixture.roster, protectedBefore,
  'the Aegis/Astral unresolved interaction fails before changing HP, shield, resource or status');

console.log(
  'R546 Astral Cataclysm interaction contract passed: 12× pre-crit/global secondary lane, 1.5× explicit debuff set, stun-only excluded, primary/ally/dead excluded, evasion suppresses splash, and active secondary Aegis blocks atomically; synthetic Engine contract only'
);
