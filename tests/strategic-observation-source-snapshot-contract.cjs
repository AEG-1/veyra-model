'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const {
  buildActorObservableSelectorInput,
  createVeyraObservationKeyProvider
} = require('../src/strategy/strategic_observation.js');

const MECHANIC_FIELDS = [
  'chaosMarks', 'stunTurns', 'burnTurns',
  'burnDamagePenaltyActive', 'burnActionPending', 'tauntTurnsRemaining'
];

function makeUnit(id, side, extras = {}) {
  return {
    id, side, position: 1, class: 'Warrior', role: 'Warrior',
    hp: 100, maxHP: 100, alive: true, shield: 0,
    tokens: 0, tokensMax: 10, resource: 0, resourceMax: 100,
    ...extras
  };
}

function makeRoster(targetExtras = {}) {
  return [
    makeUnit('ally-1', 'ally', {
      position: 1,
      chaosMarks: 0,
      stunTurns: 0,
      burnTurns: 0,
      burnDamagePenaltyActive: false,
      burnActionPending: false
    }),
    makeUnit('enemy-1', 'enemy', {
      position: 1,
      chaosMarks: 0,
      stunTurns: 0,
      burnTurns: 0,
      burnDamagePenaltyActive: false,
      burnActionPending: false,
      ...targetExtras
    })
  ];
}

function build(roster) {
  return buildActorObservableSelectorInput({
    roster,
    actorId: 'ally-1',
    perspectiveSide: 'ally',
    legalActions: [{
      actionId: 'slash-1',
      actorId: 'ally-1',
      targetId: 'enemy-1',
      skill: { name: 'Slash', kind: 'atk' },
      kind: 'atk'
    }],
    ply: 0
  });
}

function projectedOpponent(input) {
  const row = input.observation.units.find(unit => unit.side === 'opponent');
  assert.ok(row, 'selector input must contain the opponent structural unit');
  return row;
}

// Party AP is a runtime aggregate used by the Engine's attack formula.
// Expose the acting unit's own value to its selector without leaking the
// opponent's private runtime value or adding a temporary effect to the static
// opponent hidden-profile schema.
{
  const roster = makeRoster();
  roster[0].armorPenBuff = 0.13;
  roster[1].armorPenBuff = 0.50;

  const input = build(roster);
  const actor = input.observation.units.find(unit => unit.side === 'self');
  const opponent = projectedOpponent(input);

  assert.equal(actor.actorPrivate.armorPenBuff, 0.13,
    'the acting unit must observe its current Party AP aggregate for decision-time selection');
  assert.equal(Object.hasOwn(opponent, 'actorPrivate'), false,
    'opponent private runtime armor penetration must not be exposed');
  assert.equal(Object.hasOwn(opponent.public, 'armorPenBuff'), false,
    'the actor-private runtime stat must not be promoted into public opponent state');
}

// A current-viewer source ledger can exist while omitting the Party AP
// tuple. The Engine's default armorPenBuff: 0 must remain unknown in that case.
{
  const roster = makeRoster();
  roster[0].armorPenBuff = 0;
  roster[0].sourceFieldStates = {};
  const input = build(roster);
  const actor = input.observation.units.find(unit => unit.side === 'self');
  assert.equal(Object.hasOwn(actor.actorPrivate, 'armorPenBuff'), false,
    'an unobserved current-viewer Party AP tuple must not turn a simulator zero into a known feature');
}

// When the complete same-response Party AP tuple is source-observed, the
// acting unit's aggregate remains available to its own selector.
{
  const roster = makeRoster();
  roster[0].armorPenBuff = 0.13;
  roster[0].sourceFieldStates = {
    partyArmorPenTurns: 'number_positive',
    partyArmorPenBuff: 'number_positive',
    partyArmorPenApplierId: 'nonempty_string',
    partyArmorPenSkipNextOwnerEnd: 'boolean_false'
  };
  const input = build(roster);
  const actor = input.observation.units.find(unit => unit.side === 'self');
  assert.equal(actor.actorPrivate.armorPenBuff, 0.13,
    'a fully source-observed Party AP tuple must preserve its runtime aggregate');
}

// Accessor-backed Party AP runtime state remains unknown and must not execute.
{
  const roster = makeRoster();
  let getterCalls = 0;
  Object.defineProperty(roster[0], 'armorPenBuff', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 0.13;
    }
  });
  const input = build(roster);
  const actor = input.observation.units.find(unit => unit.side === 'self');

  assert.equal(getterCalls, 0);
  assert.equal(Object.hasOwn(actor.actorPrivate, 'armorPenBuff'), false,
    'an accessor cannot become an actor-private numeric decision feature');
}

// An enumerable own getter on any of the five Engine-sensitive status fields
// must never be executed or appear as a known public observation.
{
  const getterCalls = Object.fromEntries(MECHANIC_FIELDS.map(field => [field, 0]));
  const target = makeUnit('enemy-1', 'enemy', {
    position: 1,
    sourceFieldStates: Object.fromEntries(MECHANIC_FIELDS.map(field => [field, 'accessor']))
  });
  for (const field of MECHANIC_FIELDS) {
    Object.defineProperty(target, field, {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls[field] += 1;
        return field === 'burnDamagePenaltyActive' || field === 'burnActionPending'
          ? true : 7;
      }
    });
  }
  const input = build([makeRoster()[0], target]);
  assert.deepEqual(getterCalls, Object.fromEntries(MECHANIC_FIELDS.map(field => [field, 0])));
  const opponent = projectedOpponent(input);
  assert.equal(Object.hasOwn(opponent.public, 'stunTurns'), false);
  assert.equal(Object.hasOwn(opponent.public, 'burnTurns'), false);
  assert.equal(Object.hasOwn(opponent.public, 'tauntTurnsRemaining'), false);
}

// Inherited accessors and inherited data values remain unknown. The prototype
// is inspected only through descriptors; neither getter may run.
{
  const target = makeUnit('enemy-1', 'enemy', {
    position: 1,
    sourceFieldStates: {
      stunTurns: 'inherited', burnTurns: 'inherited', tauntTurnsRemaining: 'inherited'
    }
  });
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperties(prototype, {
    stunTurns: {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return 3; }
    },
    burnTurns: { configurable: true, enumerable: true, value: 2 },
    tauntTurnsRemaining: {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return 1; }
    }
  });
  Object.setPrototypeOf(target, prototype);
  const input = build([makeRoster()[0], target]);
  assert.equal(getterCalls, 0);
  const opponent = projectedOpponent(input);
  assert.equal(Object.hasOwn(opponent.public, 'stunTurns'), false);
  assert.equal(Object.hasOwn(opponent.public, 'burnTurns'), false);
  assert.equal(Object.hasOwn(opponent.public, 'tauntTurnsRemaining'), false);
}

// Exact own-data zero/false and the valid Burn final-action latch survive.
// The same descriptor snapshot also preserves the source-state distinctions.
{
  const target = makeUnit('enemy-1', 'enemy', {
    position: 1,
    chaosMarks: 0,
    stunTurns: 0,
    burnTurns: 0,
    burnDamagePenaltyActive: false,
    burnActionPending: true,
    tauntTurnsRemaining: 1,
    sourceFieldStates: {
      chaosMarks: 'number_zero',
      stunTurns: 'number_zero',
      burnTurns: 'number_zero',
      burnDamagePenaltyActive: 'boolean_false',
      burnActionPending: 'boolean_true',
      tauntTurnsRemaining: 'number_positive'
    }
  });
  const input = build([makeRoster()[0], target]);
  const opponent = projectedOpponent(input);
  assert.equal(opponent.public.stunTurns, 0);
  assert.equal(opponent.public.burnTurns, 0);
  assert.equal(opponent.public.tauntTurnsRemaining, 1,
    'the valid observed Taunt clock must reach the actor-observable selector');
}

// Malformed values and source-tag mismatches are omitted rather than coerced.
{
  const malformed = makeUnit('enemy-1', 'enemy', {
    position: 1,
    stunTurns: '3',
    burnTurns: 1,
    tauntTurnsRemaining: 3,
    sourceFieldStates: {
      stunTurns: 'nonempty_string',
      burnTurns: 'number_zero'
    }
  });
  const input = build([makeRoster()[0], malformed]);
  const opponent = projectedOpponent(input);
  assert.equal(Object.hasOwn(opponent.public, 'stunTurns'), false,
    'a string clock cannot become a numeric status feature');
  assert.equal(Object.hasOwn(opponent.public, 'burnTurns'), false,
    'a mismatched source-state tag cannot authorize the copied value');
  assert.equal(Object.hasOwn(opponent.public, 'tauntTurnsRemaining'), false,
    'an out-of-range Taunt clock cannot become an actor-observable target preference');
}

// A getter inside the own-data sourceFieldStates map is untrusted too.
// It must not be executed or silently ignored as though no source tag existed.
{
  let stateGetterCalls = 0;
  const sourceFieldStates = {};
  Object.defineProperty(sourceFieldStates, 'stunTurns', {
    configurable: true,
    enumerable: true,
    get() {
      stateGetterCalls += 1;
      return 'number_zero';
    }
  });
  Object.defineProperty(sourceFieldStates, 'tauntTurnsRemaining', {
    configurable: true,
    enumerable: true,
    get() {
      stateGetterCalls += 1;
      return 'number_positive';
    }
  });
  const target = makeUnit('enemy-1', 'enemy', {
    position: 1, stunTurns: 0, tauntTurnsRemaining: 1, sourceFieldStates
  });
  const input = build([makeRoster()[0], target]);
  assert.equal(stateGetterCalls, 0);
  assert.equal(Object.hasOwn(projectedOpponent(input).public, 'stunTurns'), false,
    'an accessor-backed sidecar tag cannot authorize the raw status value');
  assert.equal(Object.hasOwn(projectedOpponent(input).public, 'tauntTurnsRemaining'), false,
    'an accessor-backed Taunt sidecar tag cannot authorize the raw clock');
}

// A nested display effect accessor is omitted from the safe snapshot too;
// the descriptor-safe graph clone never delegates raw nested objects to
// structuredClone().
{
  let getterCalls = 0;
  const effect = { kind: 'Taunt' };
  Object.defineProperty(effect, 'turns', {
    enumerable: true,
    get() { getterCalls += 1; return 2; }
  });
  const target = makeUnit('enemy-1', 'enemy', { position: 1, effects: [effect] });
  const input = build([makeRoster()[0], target]);
  assert.equal(getterCalls, 0);
  const opponent = projectedOpponent(input);
  assert.deepEqual(opponent.public.effects, [{ kind: 'Taunt' }]);
}


// The optional current-viewer skill provider is a second observation ingress.
// Skill fields must be own data: accessors and inherited clocks cannot execute
// or appear as current runtime-known availability/cooldown state.
function observeProviderSkills(skills) {
  const provider = createVeyraObservationKeyProvider({
    actorKnownSkillsProvider: () => skills
  });
  return provider({
    roster: makeRoster(),
    actorId: 'ally-1',
    legalActions: [{
      actionId: 'slash-1',
      actorId: 'ally-1',
      targetId: 'enemy-1',
      skill: { name: 'Slash', kind: 'atk' },
      kind: 'atk'
    }],
    turnObservation: null
  });
}
{
  assert.equal(observeProviderSkills(undefined).actorKnownSkillsObserved, false);
  assert.equal(observeProviderSkills(null).actorKnownSkillsObserved, false);
  assert.equal(observeProviderSkills([]).actorKnownSkillsObserved, true);

  const defaultProvider = createVeyraObservationKeyProvider();
  const base = {
    roster: makeRoster(),
    actorId: 'ally-1',
    legalActions: [{
      actionId: 'slash-1', actorId: 'ally-1', targetId: 'enemy-1',
      skill: { name: 'Slash', kind: 'atk' }, kind: 'atk'
    }],
    turnObservation: null
  };
  assert.equal(defaultProvider(base).actorKnownSkillsObserved, false,
    'absent runtimeKnownSkills does not become observed-empty');
  const emptyRoster = makeRoster();
  emptyRoster[0].runtimeKnownSkills = [];
  assert.equal(defaultProvider({ ...base, roster: emptyRoster }).actorKnownSkillsObserved, true,
    'own-data empty runtimeKnownSkills is observed-empty');

  let getterCalls = 0;
  const accessorRoster = makeRoster();
  Object.defineProperty(accessorRoster[0], 'runtimeKnownSkills', {
    enumerable: true, get() { getterCalls += 1; return []; }
  });
  assert.equal(defaultProvider({ ...base, roster: accessorRoster }).actorKnownSkillsObserved, false);
  assert.equal(getterCalls, 0, 'runtimeKnownSkills accessors are not invoked');

  const inheritedRoster = makeRoster();
  inheritedRoster[0] = Object.assign(Object.create({ runtimeKnownSkills: [] }), inheritedRoster[0]);
  assert.equal(defaultProvider({ ...base, roster: inheritedRoster }).actorKnownSkillsObserved, false,
    'inherited runtimeKnownSkills is not response evidence');
}


{
  let getterCalls = 0;
  const inherited = Object.create(Object.prototype);
  Object.defineProperty(inherited, 'cooldownRemaining', {
    enumerable: true,
    get() { getterCalls += 1; return 3; }
  });
  const skill = Object.create(inherited);
  Object.defineProperties(skill, {
    name: { enumerable: true, value: 'Slash' },
    available: {
      enumerable: true,
      get() { getterCalls += 1; return true; }
    },
    chargesRemaining: { enumerable: true, value: 0 },
    tokenCost: { enumerable: true, value: 0 },
    mode: {
      enumerable: true,
      get() { getterCalls += 1; return 'normal'; }
    }
  });
  const observation = observeProviderSkills([skill]);
  assert.equal(getterCalls, 0,
    'provider skill accessors and inherited cooldown accessors must never execute');
  assert.deepEqual(observation.actorKnownSkills, [{
    index: 0, skillName: 'Slash', chargesRemaining: 0, tokenCost: 0
  }], 'known zero costs/charges survive, while accessor and inherited fields stay unknown');
}

{
  let getterCalls = 0;
  const skill = { skillName: 'Mend', available: false };
  Object.defineProperty(skill, 'name', {
    enumerable: true,
    get() { getterCalls += 1; return 'Poison'; }
  });
  const observation = observeProviderSkills([skill]);
  assert.equal(getterCalls, 0,
    'an accessor-backed preferred name must not execute when an own data fallback exists');
  assert.deepEqual(observation.actorKnownSkills, [{
    index: 0, skillName: 'Mend', available: false
  }]);
}

{
  let getterCalls = 0;
  const skill = {};
  Object.defineProperty(skill, 'name', {
    enumerable: true,
    get() { getterCalls += 1; return 'fabricated'; }
  });
  assert.throws(() => observeProviderSkills([skill]), /own data name/);
  assert.equal(getterCalls, 0,
    'an accessor-only skill name must fail closed without invoking the getter');
}

{
  let getterCalls = 0;
  const accessorSlot = [];
  Object.defineProperty(accessorSlot, '0', {
    enumerable: true,
    get() { getterCalls += 1; return 'Slash'; }
  });
  assert.throws(() => observeProviderSkills(accessorSlot), /dense own-data entry/);
  assert.equal(getterCalls, 0,
    'an accessor-backed skill array slot must not execute');
  assert.throws(() => observeProviderSkills(new Array(1)), /dense own-data entry/,
    'a sparse skill array must not silently erase an inventory position');
}

{
  const trapFailure = Object.freeze({ untrusted: true });
  let descriptorTrapCalls = 0;
  const hostileArray = new Proxy(['Slash'], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length') {
        descriptorTrapCalls += 1;
        throw trapFailure;
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(() => observeProviderSkills(hostileArray), /descriptor-snapshotted/,
    'length-descriptor trap failures must normalize to a stable projection error');
  assert.equal(descriptorTrapCalls, 1,
    'the adversarial proxy must exercise the descriptor read used by the projection');
  const revoked = Proxy.revocable(['Slash'], {});
  revoked.revoke();
  assert.throws(() => observeProviderSkills(revoked.proxy), /descriptor-snapshotted/,
    'revoked skill-array proxies must fail closed');
}

// Public value-feature import and projection must remain usable after the page
// has replaced the shared Array iterator. This exercises the lazy module
// initializer, Map/Set-backed aggregates, per-action target de-duplication,
// class/effect features and bounded public history in one public observation.
{
  const valueObservation = {
    schema: 'veyra_public_state_value_observation_v3',
    perspectiveSide: 'self',
    units: [
      {
        side: 'self', alive: true, hp: 72, maxHP: 100, shield: 12,
        resource: 40, resourceMax: 100, tokens: 6, damageDealt: 15,
        poisonTurns: 1, bleedStacks: 2, bleedTurns: 2, burnTurns: 1,
        stunTurns: 0, debuffCount: 1, frostfireRemaining: 8,
        class: 'Warrior', role: 'Warrior',
        effects: [{ kind: 'Burn', stacks: 1, turns: 1 }, { kind: 'Poison', stacks: 1, turns: 2 }]
      },
      {
        side: 'opponent', alive: true, hp: 35, maxHP: 100, shield: 3,
        resource: 20, resourceMax: 80, tokens: 2, damageDealt: 25,
        poisonTurns: 0, bleedStacks: 0, bleedTurns: 0, burnTurns: 2,
        stunTurns: 1, debuffCount: 2, frostfireRemaining: 0,
        class: 'Mage', role: 'Mage',
        effects: [{ kind: 'Taunt', stacks: 1, turns: 2 }]
      }
    ],
    turn: {
      available: true, turnNo: 4, actionIndex: 1, eventOrder: 2,
      remainingActions: 1, activeActorSide: 'self',
      scheduledActors: [
        { side: 'self', class: 'Warrior', role: 'Warrior' },
        { side: 'opponent', class: 'Mage', role: 'Mage' }
      ],
      phase: 'before_action'
    },
    decision: {
      available: true, complete: true, actorRef: 'self:1',
      actorKnownSkillsObserved: true,
      actorKnownSkills: [
        { skillName: 'Slash', available: true, cooldownRemaining: 0, chargesRemaining: 2, tokenCost: 1, resourceCost: 0 },
        { skillName: 'Mend', available: false, cooldownRemaining: 2, chargesRemaining: 0, tokenCost: 0, resourceCost: 3 }
      ],
      actions: [
        { skill: 'Slash', kind: 'attack', mode: 'solo', variant: 'normal', targets: ['opponent:1'], target: 'opponent:1', tokenCost: 1, resourceCost: 0 },
        { skill: 'Mend', kind: 'heal', mode: 'team', variant: 'enhanced', targets: ['self:1'], target: 'self:1', tokenCost: 0, resourceCost: 3 }
      ]
    },
    history: {
      available: true, complete: true, cursorAligned: true, truncated: false,
      suppliedEventCount: 3, windowEvents: 8,
      asOf: { turnNo: 4, actionIndex: 1, eventOrder: 2 },
      events: [
        { turnNo: 3, actionIndex: 1, eventOrder: 1, type: 'attack', actorSide: 'self', targetSide: 'opponent', actorRef: 'self:1', targetRef: 'opponent:1', actorClass: 'Warrior', targetClass: 'Mage', skillName: 'Slash', phase: 'action', resultType: 'hit', damage: 15 },
        { turnNo: 3, actionIndex: 1, eventOrder: 2, type: 'status', actorSide: 'opponent', targetSide: 'self', actorRef: 'opponent:1', targetRef: 'self:1', actorClass: 'Mage', targetClass: 'Warrior', skillName: 'Fireball', phase: 'post_action', resultType: 'applied', effectName: 'burn', amount: 2, turns: 2 },
        { turnNo: 3, actionIndex: 2, eventOrder: 1, type: 'heal', actorSide: 'self', targetSide: 'self', actorRef: 'self:1', targetRef: 'self:1', actorClass: 'Warrior', targetClass: 'Warrior', skillName: 'Mend', phase: 'action', resultType: 'healed', heal: 10 }
      ]
    }
  };

  const originalIterator = Array.prototype[Symbol.iterator];
  let iteratorCalls = 0;
  let failure = null;
  let poisonedFeatures;
  try {
    Array.prototype[Symbol.iterator] = function () {
      iteratorCalls += 1;
      throw new Error('strategic value features must not consume the page Array iterator');
    };
    const { buildStrategicValueFeatures, VALUE_OBSERVATION_SCHEMA } =
      require('../src/strategy/strategic_value_features.js');
    assert.equal(VALUE_OBSERVATION_SCHEMA, 'veyra_public_state_value_observation_v3');
    poisonedFeatures = buildStrategicValueFeatures(valueObservation);
  } catch (error) {
    failure = error;
  } finally {
    Array.prototype[Symbol.iterator] = originalIterator;
  }
  assert.equal(failure, null,
    'lazy value-feature import and complete public feature extraction survive a poisoned Array iterator');
  assert.equal(iteratorCalls, 0, 'public value-feature extraction must not invoke Array iteration');

  const { buildStrategicValueFeatures } = require('../src/strategy/strategic_value_features.js');
  const ordinaryFeatures = buildStrategicValueFeatures(valueObservation);
  assert.deepEqual(poisonedFeatures, ordinaryFeatures,
    'poisoned and ordinary public value-feature extraction must preserve identical output');
  assert.equal(poisonedFeatures['decision.legal_action_count'], 2);
  assert.equal(poisonedFeatures['history.event_count'], 3);
  assert.equal(poisonedFeatures['decision.unique_eligible_target_count'], 2);
  assert.equal(poisonedFeatures['self.effect_count'], 2);
  assert.equal(poisonedFeatures['opponent.effect_count'], 1);
}

console.log('Strategic observation source snapshot contract passed: own-data-only roster clone, no accessor execution, inherited/malformed status unavailable, known zero/false retained.');
