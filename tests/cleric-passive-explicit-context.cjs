'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const effects = api.effects;

function makeCombatant(id, side, className, { hp = 500, maxHP = 1000, ...fields } = {}) {
  return effects.makeCombatant({
    id, side, class: className, hp, maxHP, tokens: 100, tokensMax: 100,
    ...fields
  });
}

function expectContextError(defender, attacker, options, code, field) {
  const before = structuredClone(defender);
  assert.throws(
    () => effects.clericPassive(defender, attacker, options),
    error => error.code === code && (field == null || error.field === field)
  );
  assert.deepEqual(defender, before,
    'invalid or incomplete passive-trigger context must not mutate the recipient');
}

const attacker = makeCombatant('passive-attacker', 'enemy', 'Warrior');

// The two trigger facts are required inputs. Neither an omitted context nor a
// partial context may silently mean "not Mirror" and "positive damage".
for (const [options, field] of [
  [undefined, null],
  [{}, null],
  [{ mirror: false }, 'incomingDamage'],
  [{ incomingDamage: 10 }, 'mirror']
]) {
  const defender = makeCombatant('passive-incomplete-' + String(field), 'ally', 'Cleric');
  expectContextError(defender, attacker, options,
    'STRATEGY_CLERIC_PASSIVE_CONTEXT_INCOMPLETE', field);
}

const invalidContexts = [
  [[], null],
  [{ mirror: 'false', incomingDamage: 10 }, 'mirror'],
  [{ mirror: null, incomingDamage: 10 }, 'mirror'],
  [{ mirror: false, incomingDamage: '10' }, 'incomingDamage'],
  [{ mirror: false, incomingDamage: -1 }, 'incomingDamage'],
  [{ mirror: false, incomingDamage: NaN }, 'incomingDamage'],
  [{ mirror: false, incomingDamage: Infinity }, 'incomingDamage'],
  [{ mirror: false, incomingDamage: null }, 'incomingDamage']
];
for (const [index, [options, field]] of invalidContexts.entries()) {
  const defender = makeCombatant('passive-invalid-' + index, 'ally', 'Cleric');
  expectContextError(defender, attacker, options,
    'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID', field);
}

const inheritedContext = Object.create({ mirror: false, incomingDamage: 10 });
expectContextError(
  makeCombatant('passive-inherited', 'ally', 'Cleric'),
  attacker,
  inheritedContext,
  'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
  'mirror'
);

let mirrorGetterRead = false;
const accessorContext = { incomingDamage: 10 };
Object.defineProperty(accessorContext, 'mirror', {
  enumerable: true,
  get() {
    mirrorGetterRead = true;
    return false;
  }
});
expectContextError(
  makeCombatant('passive-accessor', 'ally', 'Cleric'),
  attacker,
  accessorContext,
  'STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
  'mirror'
);
assert.equal(mirrorGetterRead, false, 'accessor context is rejected without invoking its getter');

// Explicit negative trigger contexts are valid observations, but do not heal.
for (const [index, options] of [
  { mirror: true, incomingDamage: 10 },
  { mirror: false, incomingDamage: 0 }
].entries()) {
  const defender = makeCombatant('passive-noop-' + index, 'ally', 'Cleric');
  const before = structuredClone(defender);
  assert.equal(effects.clericPassive(defender, attacker, options), null);
  assert.deepEqual(defender, before);
}

// The declared deterministic amount applies only to the supported defender
// line and a non-line attacker, with explicit non-Mirror positive-damage input.
for (const className of ['Cleric', 'Saint', 'Inquisitor']) {
  const defender = makeCombatant('passive-' + className, 'ally', className);
  const result = effects.clericPassive(defender, attacker, {
    mirror: false,
    incomingDamage: 10
  });
  assert.equal(result.source, 'Cleric Passive');
  assert.equal(result.input, 15);
  assert.equal(result.healed, 15);
  assert.equal(defender.hp, 515);
}

// Recipient Poison retains the maintained half-heal behavior.
const poisonedDefender = makeCombatant('passive-poisoned', 'ally', 'Cleric', {
  poisonTurns: 1
});
const poisonedResult = effects.clericPassive(poisonedDefender, attacker, {
  mirror: false,
  incomingDamage: 10
});
assert.equal(poisonedResult.healed, 7.5);
assert.equal(poisonedDefender.hp, 507.5);

// The already-modeled eligibility exclusions remain intact.
for (const [index, defender, source] of [
  [0, makeCombatant('passive-non-healer', 'ally', 'Mage'), attacker],
  [1, makeCombatant('passive-healer-attacker', 'ally', 'Cleric'), makeCombatant('passive-healer-source', 'enemy', 'Saint')],
  [2, makeCombatant('passive-defeated', 'ally', 'Inquisitor', { hp: 0 }), attacker]
]) {
  const before = structuredClone(defender);
  assert.equal(effects.clericPassive(defender, source, {
    mirror: false,
    incomingDamage: 10
  }), null);
  assert.deepEqual(defender, before, 'ineligible passive context must not mutate the recipient: ' + index);
}


 
// The existing helper contract above is also consumed by maintained
// resolveAttack(). This verifies the passive changes real Engine state rather
// than remaining an isolated effects helper.
function runEnginePassiveAttack({
  attackerClass = 'Warrior',
  defenderClass = 'Cleric',
  skillName = 'Slash',
  defenderOptions = {},
  attackerOptions = {},
  extraCombatants = []
} = {}) {
  const engineAttacker = makeCombatant('engine-passive-attacker', 'ally', attackerClass, {
    hp: 80000, maxHP: 100000,
    attackCore: 5000, attackEquipment: 100,
    defenseCore: 100, defenseEquipment: 20,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, chaosMarks: 0,
    ...attackerOptions
  });
  const engineDefender = makeCombatant('engine-passive-defender', 'enemy', defenderClass, {
    hp: 70000, maxHP: 100000,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, chaosMarks: 0,
    ...defenderOptions
  });
  const combatants = [engineAttacker, engineDefender, ...extraCombatants];
  const result = api.engine.resolveAttack({
    attacker: engineAttacker,
    defender: engineDefender,
    skill: { name: skillName },
    eventKey: 'cleric-passive-engine-consumer-contract',
    rng: new api.triggers.RandomStream(78431),
    procConfig: [],
    combatants,
    resourceTransition: null,
    riderOutcomes: {}
  });
  return { attacker: engineAttacker, defender: engineDefender, combatants, result };
}

function passiveEvent(result) {
  return result.riderEvents.find(event => event.effect === 'cleric_passive_heal') || null;
}

for (const className of ['Cleric', 'Saint', 'Inquisitor']) {
  const attack = runEnginePassiveAttack({ defenderClass: className });
  assert.ok(attack.result.damage.target.dealt > 0,
    className + ': the test attack must deal primary HP damage');
  const event = passiveEvent(attack.result);
  assert.ok(event, className + ': resolveAttack must consume the existing passive helper');
  assert.equal(event.recipientId, 'engine-passive-defender');
  assert.equal(event.source, 'Cleric Passive');
  assert.equal(event.healed, 1500,
    className + ': passive amount is 1.5% of recipient max HP');
  assert.equal(event.timing, 'after_primary_before_retaliation');
  assert.equal(attack.defender.hp,
    70000 - attack.result.damage.target.dealt + 1500,
    className + ': Engine HP includes primary damage and passive heal exactly once');
}

{
  const attack = runEnginePassiveAttack({
    defenderOptions: { poisonTurns: 1 }
  });
  const event = passiveEvent(attack.result);
  assert.ok(event, 'a poisoned Cleric still receives its passive when eligible');
  assert.equal(event.healed, 750,
    'the existing Poison half-heal rule applies to the passive');
  assert.equal(attack.defender.hp,
    70000 - attack.result.damage.target.dealt + 750);
}

{
  const attack = runEnginePassiveAttack({ attackerClass: 'Saint' });
  assert.equal(attack.result.damage.target.dealt > 0, true);
  assert.equal(passiveEvent(attack.result), null,
    'a Cleric-line attacker must not activate the recipient Cleric passive');
  assert.equal(attack.defender.hp, 70000 - attack.result.damage.target.dealt);
}

{
  const attack = runEnginePassiveAttack({ defenderClass: 'Mage' });
  assert.equal(attack.result.damage.target.dealt > 0, true);
  assert.equal(passiveEvent(attack.result), null,
    'non-Cleric-line recipients do not receive Cleric Passive');
}

{
  const attack = runEnginePassiveAttack({
    attackerClass: 'Magic Knight',
    skillName: 'Mirror Aegis'
  });
  assert.equal(attack.result.damage.target.dealt > 0, true);
  assert.equal(passiveEvent(attack.result), null,
    'Mirror Aegis is excluded from Cleric Passive');
}

{
  const attack = runEnginePassiveAttack({
    defenderOptions: { evadeChance: 1 }
  });
  assert.equal(attack.result.damage.target.dealt, 0);
  assert.equal(passiveEvent(attack.result), null,
    'an evaded attack does not trigger Cleric Passive');
}

{
  const attack = runEnginePassiveAttack({
    attackerOptions: { attackCore: 50000 },
    defenderOptions: { hp: 1 }
  });
  assert.equal(attack.defender.alive, false,
    'the primary hit kills the non-Saint Cleric recipient');
  assert.equal(passiveEvent(attack.result), null,
    'a defeated passive recipient cannot heal after the lethal primary hit');
}

{
  // An Aegis protector can take HP damage while the protected Cleric's full
// share is shield-absorbed. The aggregate event is positive, but the
// recipient-specific event is zero, so the Cleric passive must not trigger.
{
  const aegisAttacker = makeCombatant('engine-passive-aegis-attacker', 'ally', 'Warrior', {
    hp: 80000, maxHP: 100000,
    attackCore: 5000, attackEquipment: 100,
    defenseCore: 100, defenseEquipment: 20,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, chaosMarks: 0
  });
  const aegisDefender = makeCombatant('engine-passive-aegis-defender', 'enemy', 'Cleric', {
    hp: 70000, maxHP: 100000, shield: 1000000,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, chaosMarks: 0
  });
  const protector = makeCombatant('engine-passive-protector', 'enemy', 'Warrior', {
    hp: 70000, maxHP: 100000,
    attackCore: 100, attackEquipment: 20,
    defenseCore: 50, defenseEquipment: 10,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, chaosMarks: 0
  });
  effects.applyAegisProtection(aegisDefender, protector, {
    sacredOathExtended: false
  });
  const result = api.engine.resolveAttack({
    attacker: aegisAttacker,
    defender: aegisDefender,
    skill: { name: 'Slash' },
    eventKey: 'cleric-passive-aegis-recipient-contract',
    rng: new api.triggers.RandomStream(78432),
    procConfig: [],
    combatants: [aegisAttacker, aegisDefender, protector],
    resourceTransition: null,
    riderOutcomes: {}
  });
  assert.ok(result.damage.target.dealt > 0,
    'the Aegis protector receives the separate damage share');
  assert.equal(result.damage.target.aegisRecipientDealt, 0,
    'the protected Cleric\'s own shield absorbs its entire share');
  assert.equal(aegisDefender.hp, 70000,
    'the protected Cleric has no HP damage to trigger the passive');
  assert.equal(passiveEvent(result), null,
    'protector HP loss is not misattributed to the protected Cleric');
}

console.log('Cleric Passive Engine consumer contract passed: real resolveAttack applies the deterministic heal once, respects Poison/class/Mirror/evasion/death rules, and uses the protected recipient HP share under Aegis.');

