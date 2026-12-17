'use strict';

require('../scripts/test-support/register-source-loader.cjs');
global.__nativeRequire = require;
global.nativeRequire = require;
const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const GameAI = global.__require('training/opponents/game_ai_behavior_policy_r376.js');
const StrategicObservation = global.__require('src/strategy/strategic_observation.js');

const OWNER_ID = 'r386-shield-synergy-owner';
const POLICY_SEED = 38601;
const BASELINE_VERSION = 'r376-r386-shield-control-v1';
const SHIELDED_ROWS = [
  { id: 'r386-low-hp-unshielded', hp: 100, shield: 0 },
  { id: 'r386-high-hp-shielded', hp: 800, shield: 500 }
];

function makeInput(skillName, rows, actorClass = 'Grand Mage') {
  const actor = {
    id: OWNER_ID, side: 'ally', class: actorClass, position: 1,
    hp: 100000, maxHP: 100000, shield: 0, alive: true,
    tokens: 100, tokensMax: 100, resource: 100, resourceMax: 100, effects: []
  };
  const roster = [actor];
  const legalActions = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const target = {
      id: row.id, side: 'enemy', class: 'Warrior', position: index + 1,
      hp: row.hp, maxHP: 1000, alive: true
    };
    if (Object.prototype.hasOwnProperty.call(row, 'shield')) target.shield = row.shield;
    else if (row.shieldNonEnumerable === true) Object.defineProperty(target, 'shield', {
      value: row.shieldValue, enumerable: false, configurable: true
    });
    else if (row.shieldAccessor === true) Object.defineProperty(target, 'shield', {
      enumerable: true, configurable: true, get() {
        row.shieldGetterCalls = (row.shieldGetterCalls || 0) + 1;
        return row.shieldValue;
      }
    });
    roster.push(target);
    legalActions.push({
      actionId: 'r386:' + skillName + ':' + row.id,
      actorId: OWNER_ID,
      skill: skillName,
      kind: 'atk',
      targetId: row.id
    });
  }
  return StrategicObservation.buildActorObservableSelectorInput({
    roster, actorId: OWNER_ID, legalActions, perspectiveSide: 'ally', ply: 6
  });
}

function makeR376Control(skillName) {
  return GameAI.createGameAiBehaviorPolicy({
    id: 'r386-r376-control-' + skillName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    version: BASELINE_VERSION,
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: [skillName], targetType: 'st_low' }
  });
}

function makeR386Policy(skillName) {
  const descriptor = Ensemble.createR386ShieldSynergyPolicyDescriptor({
    id: 'r386-shield-synergy-' + skillName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: [skillName], targetType: 'st_low' }
  });
  assert.equal(descriptor.version, GameAI.R386_SHIELD_SYNERGY_POLICY_VERSION);
  assert.match(descriptor.configSha256, /^[a-f0-9]{64}$/);
  return descriptor.createPolicy();
}

function assertSelected(policy, input, expectedHandle, message) {
  const selectedHandle = policy.selectAction(input);
  assert.ok(input.candidates.some(candidate => candidate.handle === selectedHandle),
    'R386 must return a handle from the exact Engine-projected legal candidate set');
  assert.equal(selectedHandle, expectedHandle, message);
  return input.candidates[Number(selectedHandle.slice('candidate:'.length))];
}

// Mana Collapse has a canonical target-conditional shield damage rider.
// R376 retains its existing low-HP preference; R386 uses the known shielded
// target without changing legal candidates or the Engine mechanic.
{
  const baselineInput = makeInput('Mana Collapse', SHIELDED_ROWS);
  const shieldInput = makeInput('Mana Collapse', SHIELDED_ROWS);
  const baselineTarget = assertSelected(
    makeR376Control('Mana Collapse'), baselineInput, 'candidate:0',
    'R376 baseline retains its low-HP target choice'
  );
  const shieldTarget = assertSelected(
    makeR386Policy('Mana Collapse'), shieldInput, 'candidate:1',
    'R386 prefers the known-shielded legal target for Mana Collapse'
  );
  assert.equal(shieldTarget.target, shieldInput.observation.units[2].ref);
  assert.notEqual(shieldTarget.target, baselineTarget.target);
  assert.equal(GameAI.getSkill('Mana Collapse')?.riders?.damageVsShieldMultiplier, 1.35,
    'the policy is qualified by the canonical Engine rider');
}

// Skills without the selected-defender shield rider preserve R376 targeting.
{
  const input = makeInput('Slash', SHIELDED_ROWS);
  assertSelected(makeR386Policy('Slash'), input, 'candidate:0',
    'shield state does not change target choice for a skill without the Engine rider');
}

// An unknown shield on any current legal target disables this decision's
// preference. Unknown, malformed and non-enumerable are not treated as zero.
for (const [label, rows] of [
  ['missing shield', [
    { id: 'r386-unknown-shield', hp: 10 },
    { id: 'r386-known-shield-a', hp: 800, shield: 500 }
  ]],
  ['malformed shield', [
    { id: 'r386-malformed-shield', hp: 10, shield: '500' },
    { id: 'r386-known-shield-b', hp: 800, shield: 500 }
  ]],
  ['non-enumerable shield', [
    { id: 'r386-hidden-shield', hp: 10, shieldNonEnumerable: true, shieldValue: 0 },
    { id: 'r386-known-shield-c', hp: 800, shield: 500 }
  ]]
]) {
  const input = makeInput('Mana Collapse', rows);
  assertSelected(makeR386Policy('Mana Collapse'), input, 'candidate:0',
    label + ': unresolved legal-target shield state preserves baseline targeting');
}

// Accessor-backed shield is not read by the projection or selector.
{
  const rows = [
    { id: 'r386-accessor-shield', hp: 10, shieldAccessor: true, shieldValue: 0 },
    { id: 'r386-known-shield-d', hp: 800, shield: 500 }
  ];
  const input = makeInput('Mana Collapse', rows);
  assertSelected(makeR386Policy('Mana Collapse'), input, 'candidate:0',
    'accessor-backed shield cannot establish a target preference');
  assert.equal(rows[0].shieldGetterCalls || 0, 0, 'the shield getter must never execute');
}

function resolveManaCollapse(targetShield, seed) {
  const attacker = api.effects.makeCombatant({
    id: 'r386-mana-collapse-actor-' + seed, side: 'ally', class: 'Grand Mage',
    position: 1, hp: 100000, maxHP: 100000, shield: 0,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Mana',
    resource: 100, resourceMax: 100, attackCore: 1200, attackEquipment: 0,
    defenseCore: 100, defenseEquipment: 0, critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0
  });
  const defender = api.effects.makeCombatant({
    id: 'r386-mana-collapse-target-' + seed, side: 'enemy', class: 'Warrior',
    position: 1, hp: 100000, maxHP: 100000, shield: targetShield,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
    resource: 100, resourceMax: 100, attackCore: 100, attackEquipment: 0,
    defenseCore: 100, defenseEquipment: 0, critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0
  });
  return api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Mana Collapse' },
    eventKey: 'r386-mana-collapse-' + seed, rng: new api.triggers.RandomStream(seed),
    combatants: [attacker, defender], procConfig: [], riderOutcomes: {},
    resourceTransition: null
  });
}

const unshieldedEngine = resolveManaCollapse(0, 38641);
const shieldedEngine = resolveManaCollapse(80000, 38642);
assert.equal(unshieldedEngine.skillRiders.skillRiderMultiplier, 1);
assert.equal(shieldedEngine.skillRiders.skillRiderMultiplier, 1.35,
  'the Engine applies Mana Collapse 1.35 only against a shielded selected defender');

// R386 remains an independently pinned simulator policy, not a generic R376
// configuration switch.
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r376-unversioned-shield-synergy',
  configuration: { shieldAwareTargetPreference: true }
}), error => error?.code === 'R386_POLICY_VERSION_MISMATCH');
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r386-version-disabled',
  version: GameAI.R386_SHIELD_SYNERGY_POLICY_VERSION,
  configuration: { shieldAwareTargetPreference: false }
}), error => error?.code === 'R386_POLICY_VERSION_MISMATCH');

console.log('R386 shield-aware target synergy passed; simulator assumption only.');
