'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const {
  buildActorObservableSelectorInput,
  snapshotActorObservablePublicRoster,
  createVeyraObservationKeyProvider,
  projectVeyraDecisionObservation
} = require('../src/strategy/strategic_observation.js');

const ValueObservation = require('../src/strategy/strategic_value_observation.js');
const FeatureV2 = require('../training/wpr/policy_win_features_r557_v2.js');

const OBSERVED_STATE_FIELDS = [
  'poisonTurns', 'poisoned', 'bleedStacks', 'bleedTurns',
  'reviveShieldAmount', 'reviveShieldTurns',
  'chaosMarks', 'stunTurns', 'burnTurns',
  'burnDamagePenaltyActive', 'burnActionPending', 'tauntTurnsRemaining',
  'tauntSkipNextOwnerEnd', 'tauntSource'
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

// Candidate resource transitions are part of the actor's own current legal
// action, but evidence labels and unrelated action metadata stay private.
{
  const observation = projectVeyraDecisionObservation({
    roster: makeRoster(),
    actorId: 'ally-1',
    legalActions: [
      {
        actorId: 'ally-1', targetId: 'enemy-1',
        skill: { name: 'Sanctified Breach', kind: 'support' }, kind: 'support',
        resourceTransition: { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true },
        resourceTransitionEvidence: 'private-validation-proof'
      },
      {
        actorId: 'ally-1', targetId: 'enemy-1',
        skill: { name: 'Slash', kind: 'atk' }, kind: 'atk',
        resourceTransition: null
      },
      {
        actorId: 'ally-1', targetId: 'enemy-1',
        skill: { name: 'Piercing Starshot', kind: 'atk' }, kind: 'atk',
        resourceTransition: {
          formula: { before: 0, after: 25, max: 100, consumed_before_gain: true }
        }
      }
    ]
  });
  const [gain, none, formula] = observation.legalActions;
  assert.deepEqual({
    gain: gain.resourceTransition.gain,
    max: gain.resourceTransition.max,
    consumeAtMax: gain.resourceTransition.consumeAtMax,
    gainOnlyIfAlive: gain.resourceTransition.gainOnlyIfAlive
  }, { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true });
  assert.equal(Object.prototype.hasOwnProperty.call(none, 'resourceTransition'), true);
  assert.equal(none.resourceTransition, null, 'explicit null remains known no-transition evidence');
  assert.equal(formula.resourceTransition.formula.before, 0);
  assert.equal(formula.resourceTransition.formula.after, 25);
  assert.equal(formula.resourceTransition.formula.consumed_before_gain, true);
  assert.equal(Object.prototype.hasOwnProperty.call(gain, 'resourceTransitionEvidence'), false,
    'resource evidence labels are not exposed as action features');

  let getterCalls = 0;
  const accessorAction = {
    actorId: 'ally-1', targetId: 'enemy-1',
    skill: { name: 'Slash', kind: 'atk' }, kind: 'atk'
  };
  Object.defineProperty(accessorAction, 'resourceTransition', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true };
    }
  });
  const accessorProjection = projectVeyraDecisionObservation({
    roster: makeRoster(), actorId: 'ally-1', legalActions: [accessorAction]
  });
  assert.equal(Object.prototype.hasOwnProperty.call(accessorProjection.legalActions[0], 'resourceTransition'), false,
    'accessor-backed transition is not promoted into a model candidate');
  assert.equal(getterCalls, 0);

  let nestedGetterCalls = 0;
  const malformedTransition = {};
  Object.defineProperty(malformedTransition, 'gain', {
    enumerable: true,
    get() {
      nestedGetterCalls += 1;
      return 25;
    }
  });
  const malformedProjection = projectVeyraDecisionObservation({
    roster: makeRoster(),
    actorId: 'ally-1',
    legalActions: [{
      actorId: 'ally-1', targetId: 'enemy-1',
      skill: { name: 'Slash', kind: 'atk' }, kind: 'atk',
      resourceTransition: malformedTransition
    }]
  });
  assert.equal(malformedProjection.legalActions.length, 1,
    'invalid transition metadata cannot remove an otherwise legal candidate');
  assert.equal(Object.prototype.hasOwnProperty.call(malformedProjection.legalActions[0],
    'resourceTransition'), false,
    'nested accessor transition data remains unknown instead of aborting projection');
  assert.equal(nestedGetterCalls, 0);
}

// Exercise the actual selector-input wrapper: it clones raw actions before
// their final legal-action projection, so resourceTransition must be sanitized
// before that clone can invoke an outer or nested getter.
{
  function selectorInputFor(action) {
    return buildActorObservableSelectorInput({
      roster: makeRoster(),
      actorId: 'ally-1',
      perspectiveSide: 'ally',
      legalActions: [action],
      ply: 0
    });
  }
  let outerGetterCalls = 0;
  const outerAccessorAction = {
    actorId: 'ally-1', targetId: 'enemy-1',
    skill: { name: 'Slash', kind: 'atk' }, kind: 'atk'
  };
  Object.defineProperty(outerAccessorAction, 'resourceTransition', {
    enumerable: true,
    get() {
      outerGetterCalls += 1;
      return { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true };
    }
  });
  const outerInput = selectorInputFor(outerAccessorAction);
  assert.equal(outerInput.candidates.length, 1,
    'an outer transition accessor cannot remove an otherwise-valid selector candidate');
  assert.equal(Object.prototype.hasOwnProperty.call(outerInput.candidates[0], 'resourceTransition'), false);
  assert.equal(outerGetterCalls, 0,
    'the selector wrapper sanitizes an outer transition accessor before structuredClone');

  let nestedGetterCalls = 0;
  const nestedTransition = {};
  Object.defineProperty(nestedTransition, 'gain', {
    enumerable: true,
    get() {
      nestedGetterCalls += 1;
      return 25;
    }
  });
  const nestedInput = selectorInputFor({
    actorId: 'ally-1', targetId: 'enemy-1',
    skill: { name: 'Slash', kind: 'atk' }, kind: 'atk',
    resourceTransition: nestedTransition
  });
  assert.equal(nestedInput.candidates.length, 1,
    'nested transition accessors cannot abort or remove selector candidates');
  assert.equal(Object.prototype.hasOwnProperty.call(nestedInput.candidates[0], 'resourceTransition'), false);
  assert.equal(nestedGetterCalls, 0,
    'the selector wrapper does not clone an unsafe nested transition object');

  // A caller descriptor trap must not replace the global clone function before
  // the selector's next clone. The guard rejects the changed binding, the
  // captured intrinsic is never redirected, and the original descriptor is
  // restored exactly after this hostile-source regression.
  {
    const originalStructuredCloneDescriptor =
      Object.getOwnPropertyDescriptor(globalThis, 'structuredClone');
    assert.ok(originalStructuredCloneDescriptor
      && typeof originalStructuredCloneDescriptor.value === 'function');
    let poisonedStructuredCloneCalls = 0;
    let poisoned = false;
    const poisonAction = new Proxy({
      actorId: 'ally-1', targetId: 'enemy-1',
      skill: { name: 'Slash', kind: 'atk' }, kind: 'atk',
      resourceTransition: { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true }
    }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'resourceTransition' && !poisoned) {
          poisoned = true;
          Object.defineProperty(globalThis, 'structuredClone', {
            ...originalStructuredCloneDescriptor,
            value: function(...args) {
              poisonedStructuredCloneCalls += 1;
              return Reflect.apply(originalStructuredCloneDescriptor.value, globalThis, args);
            }
          });
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    try {
      assert.throws(() => selectorInputFor(poisonAction),
        /actor-observable snapshot global binding changed during caller reflection/);
      assert.equal(poisoned, true);
      assert.equal(poisonedStructuredCloneCalls, 0,
        'the selector must not dispatch through a structuredClone replacement installed by a caller trap');
    } finally {
      Object.defineProperty(globalThis, 'structuredClone', originalStructuredCloneDescriptor);
    }
    assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'structuredClone'),
      originalStructuredCloneDescriptor,
      'the hostile intrinsic canary restores the exact original global descriptor');
  }

  // A transition descriptor callback must not be followed by ambient array
  // iteration after the page realm has been modified. The selector rejects
  // the poisoned iterator before traversing Object.keys(action)'s result.
  {
    const originalIteratorDescriptor =
      Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
    assert.ok(originalIteratorDescriptor
      && typeof originalIteratorDescriptor.value === 'function');
    let poisonedIteratorCalls = 0;
    let poisoned = false;
    const poisonIteratorAction = new Proxy({
      actorId: 'ally-1', targetId: 'enemy-1',
      skill: { name: 'Slash', kind: 'atk' }, kind: 'atk',
      resourceTransition: { gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true }
    }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'resourceTransition' && !poisoned) {
          poisoned = true;
          Object.defineProperty(Array.prototype, Symbol.iterator, {
            ...originalIteratorDescriptor,
            value: function(...args) {
              poisonedIteratorCalls += 1;
              return Reflect.apply(originalIteratorDescriptor.value, this, args);
            }
          });
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    let selectorError = null;
    let iteratorCallsBeforeCleanup = null;
    try {
      try {
        selectorInputFor(poisonIteratorAction);
      } catch (error) {
        selectorError = error;
      }
      // Capture this before running assertion helpers: Node's own assertion
      // machinery may legitimately use the ambient array iterator.
      iteratorCallsBeforeCleanup = poisonedIteratorCalls;
    } finally {
      Object.defineProperty(Array.prototype, Symbol.iterator, originalIteratorDescriptor);
    }
    assert.ok(selectorError,
      'the selector must reject a changed intrinsic before processing the candidate');
    assert.match(selectorError.message,
      /actor-observable snapshot intrinsic changed during caller reflection/);
    assert.equal(poisoned, true);
    assert.equal(iteratorCallsBeforeCleanup, 0,
      'the selector must detect a poisoned iterator before ambient traversal');
    assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
      originalIteratorDescriptor,
      'the hostile iterator canary restores the exact original descriptor');
  }
}

// Public event observations must not expose the private skill that produced
// a passive/status effect. Action events retain their skill label, and an
// already-public own skillName field remains distinct from a skill-derived name.
{
  const roster = makeRoster();
  const observation = projectVeyraDecisionObservation({
    roster,
    actorId: 'ally-1',
    legalActions: [],
    publicHistory: [
      {
        kind: 'passive',
        actorId: 'enemy-1',
        targetId: 'ally-1',
        skill: { name: 'PRIVATE_RAMPAGE_HOWL_SKILL' },
        effect: 'Taunt'
      },
      {
        kind: 'status',
        actorId: 'enemy-1',
        targetId: 'ally-1',
        skill: { name: 'PRIVATE_POISON_SKILL' },
        effect: 'Poison'
      },
      {
        kind: 'attack',
        actorId: 'ally-1',
        targetId: 'enemy-1',
        skill: { name: 'Slash' },
        effect: 'Damage'
      },
      {
        kind: 'status',
        actorId: 'enemy-1',
        targetId: 'ally-1',
        skillName: 'PubliclyAttributed Taunt',
        skill: { name: 'PRIVATE_UNDERLYING_SKILL' },
        effect: 'Taunt'
      }
    ]
  });
  assert.deepEqual(observation.publicHistory, [
    {
      effectName: 'Taunt',
      actorRef: 'enemy:1',
      targetRef: 'ally:1'
    },
    {
      effectName: 'Poison',
      actorRef: 'enemy:1',
      targetRef: 'ally:1'
    },
    {
      skillName: 'Slash',
      effectName: 'Damage',
      actorRef: 'ally:1',
      targetRef: 'enemy:1'
    },
    {
      skillName: 'PubliclyAttributed Taunt',
      effectName: 'Taunt',
      actorRef: 'enemy:1',
      targetRef: 'ally:1'
    }
  ], 'only action event skill labels or explicitly public skillName values enter public history');
  const serialized = JSON.stringify(observation.publicHistory);
  for (const privateSkill of [
    'PRIVATE_RAMPAGE_HOWL_SKILL', 'PRIVATE_POISON_SKILL', 'PRIVATE_UNDERLYING_SKILL'
  ]) {
    assert.equal(serialized.includes(privateSkill), false,
      'a passive/status effect must not disclose its private underlying skill: ' + privateSkill);
  }
  assert.equal(serialized.includes('Slash'), true,
    'an action event retains its skill label in public history');
  assert.equal(serialized.includes('PubliclyAttributed Taunt'), true,
    'an already-public source-backed skillName remains available');

  // Unclassified event rows do not establish that a nested skill label is
  // public. Missing, unknown and accessor-backed kinds all fail closed.
  const unclassifiedEvents = [
    {
      actorId: 'enemy-1', targetId: 'ally-1',
      skill: { name: 'PRIVATE_MISSING_KIND' }, effect: 'Taunt'
    },
    {
      kind: 'future_unknown_kind',
      actorId: 'enemy-1', targetId: 'ally-1',
      skill: { name: 'PRIVATE_UNKNOWN_KIND' }, effect: 'Poison'
    }
  ];
  let kindGetterCalls = 0;
  let skillNameGetterCalls = 0;
  let skillGetterCalls = 0;
  let nestedNameGetterCalls = 0;
  const accessorKindEvent = {
    actorId: 'enemy-1', targetId: 'ally-1',
    skill: { name: 'PRIVATE_ACCESSOR_KIND' }, effect: 'Taunt'
  };
  Object.defineProperty(accessorKindEvent, 'kind', {
    enumerable: true,
    get() {
      kindGetterCalls += 1;
      return 'attack';
    }
  });
  const accessorSkillNameEvent = {
    kind: 'status', actorId: 'enemy-1', targetId: 'ally-1',
    effect: 'Taunt'
  };
  Object.defineProperty(accessorSkillNameEvent, 'skillName', {
    enumerable: true,
    get() {
      skillNameGetterCalls += 1;
      return 'PRIVATE_ACCESSOR_SKILLNAME';
    }
  });
  const accessorSkillEvent = {
    kind: 'attack',
    actorId: 'ally-1', targetId: 'enemy-1',
    effect: 'Damage'
  };
  Object.defineProperty(accessorSkillEvent, 'skill', {
    enumerable: true,
    get() {
      skillGetterCalls += 1;
      return { name: 'PRIVATE_ACCESSOR_SKILL' };
    }
  });
  const accessorNestedName = {};
  Object.defineProperty(accessorNestedName, 'name', {
    enumerable: true,
    get() {
      nestedNameGetterCalls += 1;
      return 'PRIVATE_ACCESSOR_NESTED_NAME';
    }
  });
  const accessorNestedSkillEvent = {
    kind: 'attack',
    actorId: 'ally-1', targetId: 'enemy-1',
    skill: accessorNestedName,
    effect: 'Damage'
  };
  const unclassifiedProjection = projectVeyraDecisionObservation({
    roster: makeRoster(),
    actorId: 'ally-1',
    legalActions: [],
    publicHistory: [
      ...unclassifiedEvents,
      accessorKindEvent,
      accessorSkillNameEvent,
      accessorSkillEvent,
      accessorNestedSkillEvent
    ]
  });
  assert.deepEqual(unclassifiedProjection.publicHistory, [
    { effectName: 'Taunt', actorRef: 'enemy:1', targetRef: 'ally:1' },
    { effectName: 'Poison', actorRef: 'enemy:1', targetRef: 'ally:1' },
    { effectName: 'Taunt', actorRef: 'enemy:1', targetRef: 'ally:1' },
    { effectName: 'Taunt', actorRef: 'enemy:1', targetRef: 'ally:1' },
    { effectName: 'Damage', actorRef: 'ally:1', targetRef: 'enemy:1' },
    { effectName: 'Damage', actorRef: 'ally:1', targetRef: 'enemy:1' }
  ], 'only an explicitly allowlisted action kind may derive a public label from nested skill.name');
  assert.deepEqual({
    kindGetterCalls,
    skillNameGetterCalls,
    skillGetterCalls,
    nestedNameGetterCalls
  }, {
    kindGetterCalls: 0,
    skillNameGetterCalls: 0,
    skillGetterCalls: 0,
    nestedNameGetterCalls: 0
  }, 'public event projection must inspect kind and every skill label through own data descriptors');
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

// An enumerable own getter on any R244/R246 status or mechanic field
// must never be executed or appear as a known public observation.
{
  const getterCalls = Object.fromEntries(OBSERVED_STATE_FIELDS.map(field => [field, 0]));
  const target = makeUnit('enemy-1', 'enemy', {
    position: 1,
    sourceFieldStates: Object.fromEntries(OBSERVED_STATE_FIELDS.map(field => [field, 'accessor']))
  });
  for (const field of OBSERVED_STATE_FIELDS) {
    Object.defineProperty(target, field, {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls[field] += 1;
        if (field === 'tauntSource') return 'Taunt';
        return field === 'burnDamagePenaltyActive' || field === 'burnActionPending'
          || field === 'tauntSkipNextOwnerEnd' ? true : 7;
      }
    });
  }
  const input = build([makeRoster()[0], target]);
  assert.deepEqual(getterCalls, Object.fromEntries(OBSERVED_STATE_FIELDS.map(field => [field, 0])));
  const opponent = projectedOpponent(input);
  for (const field of OBSERVED_STATE_FIELDS) {
    assert.equal(Object.hasOwn(opponent.public, field), false,
      'an accessor-backed mechanic field must not become a public observation: ' + field);
  }
}

// Inherited accessors and inherited data values remain unknown. The prototype
// is inspected only through descriptors; neither getter may run.
{
  const target = makeUnit('enemy-1', 'enemy', {
    position: 1,
    sourceFieldStates: {
      poisonTurns: 'inherited',
      poisoned: 'inherited',
      bleedStacks: 'inherited',
      bleedTurns: 'inherited',
      reviveShieldAmount: 'inherited',
      reviveShieldTurns: 'inherited',
      chaosMarks: 'inherited',
      stunTurns: 'inherited',
      burnTurns: 'inherited',
      burnDamagePenaltyActive: 'inherited',
      burnActionPending: 'inherited',
      tauntTurnsRemaining: 'inherited',
      tauntSkipNextOwnerEnd: 'inherited',
      tauntSource: 'inherited'
    }
  });
  let getterCalls = 0;
  const prototype = Object.create(Object.getPrototypeOf(target));
  Object.defineProperties(prototype, {
    poisonTurns: {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return 2; }
    },
    poisoned: { configurable: true, enumerable: true, value: true },
    bleedStacks: { configurable: true, enumerable: true, value: 2 },
    bleedTurns: {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return 3; }
    },
    reviveShieldAmount: { configurable: true, enumerable: true, value: 2.5 },
    reviveShieldTurns: { configurable: true, enumerable: true, value: 2 },
    chaosMarks: { configurable: true, enumerable: true, value: 4 },
    stunTurns: {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return 3; }
    },
    burnTurns: { configurable: true, enumerable: true, value: 2 },
    burnDamagePenaltyActive: {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return true; }
    },
    burnActionPending: { configurable: true, enumerable: true, value: true },
    tauntTurnsRemaining: {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return 1; }
    },
    tauntSkipNextOwnerEnd: { configurable: true, enumerable: true, value: true },
    tauntSource: { configurable: true, enumerable: true, value: 'Rampage Howl' }
  });
  Object.setPrototypeOf(target, prototype);
  const input = build([makeRoster()[0], target]);
  assert.equal(getterCalls, 0);
  const opponent = projectedOpponent(input);
  for (const field of OBSERVED_STATE_FIELDS) {
    assert.equal(Object.hasOwn(opponent.public, field), false,
      'an inherited runtime-state field must not become a public observation: ' + field);
  }
}

// Exact own-data zero/false and the valid Burn final-action latch survive.
// The same descriptor snapshot also preserves the source-state distinctions.
{
  const target = makeUnit('enemy-1', 'enemy', {
    position: 1,
    poisonTurns: 2,
    poisoned: true,
    bleedStacks: 2,
    bleedTurns: 3,
    reviveShieldAmount: 2.5,
    reviveShieldTurns: 2,
    chaosMarks: 0,
    stunTurns: 0,
    burnTurns: 0,
    burnDamagePenaltyActive: false,
    burnActionPending: true,
    tauntTurnsRemaining: 1,
    tauntSkipNextOwnerEnd: true,
    tauntSource: 'Rampage Howl',
    sourceFieldStates: {
      poisonTurns: 'number_positive',
      poisoned: 'boolean_true',
      bleedStacks: 'number_positive',
      bleedTurns: 'number_positive',
      reviveShieldAmount: 'number_positive',
      reviveShieldTurns: 'number_positive',
      chaosMarks: 'number_zero',
      stunTurns: 'number_zero',
      burnTurns: 'number_zero',
      burnDamagePenaltyActive: 'boolean_false',
      burnActionPending: 'boolean_true',
      tauntTurnsRemaining: 'number_positive',
      tauntSkipNextOwnerEnd: 'boolean_true',
      tauntSource: 'nonempty_string'
    }
  });
  const input = build([makeRoster()[0], target]);
  const opponent = projectedOpponent(input);
  assert.equal(opponent.public.poisonTurns, 2);
  assert.equal(opponent.public.poisoned, true);
  assert.equal(opponent.public.poisonStatusKnownness.poisonTurns, 'number_positive');
  assert.equal(opponent.public.poisonStatusKnownness.poisoned, 'boolean_true');
  assert.equal(opponent.public.bleedStacks, 2);
  assert.equal(opponent.public.bleedTurns, 3);
  assert.equal(opponent.public.reviveShieldAmount, 2.5,
    'the observed fractional Revive shield amount must reach the actor-observable selector');
  assert.equal(opponent.public.reviveShieldTurns, 2,
    'the observed Revive shield clock must reach the actor-observable selector');
  assert.equal(opponent.public.chaosMarks, 0,
    'observed zero Chaos Marks must reach the actor-observable selector');
  assert.equal(opponent.public.stunTurns, 0);
  assert.equal(opponent.public.burnTurns, 0);
  assert.equal(opponent.public.burnDamagePenaltyActive, false,
    'observed false Burn penalty must remain distinct from unavailable state');
  assert.equal(opponent.public.burnActionPending, true,
    'the observed final-action Burn latch must reach the actor-observable selector');
  assert.equal(opponent.public.tauntTurnsRemaining, 1,
    'the valid observed Taunt clock must reach the actor-observable selector');
  assert.equal(opponent.public.tauntSkipNextOwnerEnd, true,
    'the observed Taunt owner-end skip latch must reach the actor-observable selector');
  assert.equal(opponent.public.tauntSource, 'Rampage Howl',
    'the observed Taunt source must reach the actor-observable selector');
}

// An expired Taunt is distinct from an unavailable Taunt tuple. Its exact
// zero/false/null state is retained rather than inferred from omitted fields.
{
  const target = makeUnit('enemy-1', 'enemy', {
    position: 1,
    poisonTurns: 0,
    poisoned: false,
    bleedStacks: 0,
    bleedTurns: 0,
    reviveShieldAmount: 0,
    reviveShieldTurns: 0,
    tauntTurnsRemaining: 0,
    tauntSkipNextOwnerEnd: false,
    tauntSource: null,
    sourceFieldStates: {
      poisonTurns: 'number_zero',
      poisoned: 'boolean_false',
      bleedStacks: 'number_zero',
      bleedTurns: 'number_zero',
      reviveShieldAmount: 'number_zero',
      reviveShieldTurns: 'number_zero',
      tauntTurnsRemaining: 'number_zero',
      tauntSkipNextOwnerEnd: 'boolean_false',
      tauntSource: 'null'
    }
  });
  const opponent = projectedOpponent(build([makeRoster()[0], target]));
  assert.equal(opponent.public.poisonTurns, 0);
  assert.equal(opponent.public.poisoned, false);
  assert.equal(opponent.public.bleedStacks, 0);
  assert.equal(opponent.public.bleedTurns, 0);
  assert.equal(opponent.public.reviveShieldAmount, 0);
  assert.equal(opponent.public.reviveShieldTurns, 0);
  assert.equal(opponent.public.tauntTurnsRemaining, 0);
  assert.equal(opponent.public.tauntSkipNextOwnerEnd, false);
  assert.equal(Object.hasOwn(opponent.public, 'tauntSource'), true);
  assert.equal(opponent.public.tauntSource, null);
}

// Malformed values and source-tag mismatches are omitted rather than coerced.
{
  const malformed = makeUnit('enemy-1', 'enemy', {
    position: 1,
    poisonTurns: '2',
    poisoned: 'true',
    bleedStacks: -1,
    bleedTurns: 1.5,
    reviveShieldAmount: '2.5',
    reviveShieldTurns: 1.5,
    chaosMarks: '0',
    stunTurns: '3',
    burnTurns: 1,
    burnDamagePenaltyActive: 0,
    burnActionPending: 'pending',
    tauntTurnsRemaining: 3,
    tauntSkipNextOwnerEnd: 1,
    tauntSource: 'Untrusted Source',
    sourceFieldStates: {
      poisonTurns: 'nonempty_string',
      poisoned: 'nonempty_string',
      bleedStacks: 'number_negative',
      bleedTurns: 'number_positive',
      reviveShieldAmount: 'nonempty_string',
      reviveShieldTurns: 'number_positive',
      chaosMarks: 'nonempty_string',
      stunTurns: 'nonempty_string',
      burnTurns: 'number_zero',
      burnDamagePenaltyActive: 'malformed_type',
      burnActionPending: 'nonempty_string',
      tauntTurnsRemaining: 'number_out_of_range',
      tauntSkipNextOwnerEnd: 'malformed_type',
      tauntSource: 'nonempty_string'
    }
  });
  const input = build([makeRoster()[0], malformed]);
  const opponent = projectedOpponent(input);
  for (const field of OBSERVED_STATE_FIELDS) {
    assert.equal(Object.hasOwn(opponent.public, field), false,
      'malformed or mismatched runtime state must remain unknown: ' + field);
  }
  assert.equal(opponent.public.poisonStatusKnownness.poisonTurns, 'nonempty_string',
    'a sanitized-away malformed Poison turn counter retains its source-state label');
  assert.equal(opponent.public.poisonStatusKnownness.poisoned, 'nonempty_string',
    'a sanitized-away malformed compatibility flag retains its source-state label');
}

// Non-enumerable own-data runtime values remain unknown after projection.
// Do not promote their descriptor into a source-observed JSON field merely
// because the actor-observation snapshot needs a detached plain record.
{
  const target = makeUnit('enemy-1', 'enemy', {
    position: 1,
    poisoned: true
  });
  Object.defineProperty(target, 'poisonTurns', {
    configurable: true, enumerable: false, writable: true, value: 2
  });
  const opponent = projectedOpponent(build([makeRoster()[0], target]));
  assert.equal(Object.hasOwn(opponent.public, 'poisonTurns'), false,
    'non-enumerable Poison clock stays unavailable');
  assert.equal(opponent.public.poisonStatusKnownness.poisonTurns, 'non_enumerable',
    'projection records that the clock was present but non-enumerable');
  assert.equal(opponent.public.poisoned, true,
    'an independently valid compatibility flag remains visible');
  assert.equal(opponent.public.poisonStatusKnownness.poisoned, 'boolean_true');
}

// A getter inside the own-data sourceFieldStates map is untrusted too.
// It must not be executed or silently ignored as though no source tag existed.
{
  let stateGetterCalls = 0;
  const sourceFieldStates = {};
  Object.defineProperty(sourceFieldStates, 'poisonTurns', {
    configurable: true,
    enumerable: true,
    get() {
      stateGetterCalls += 1;
      return 'number_positive';
    }
  });
  Object.defineProperty(sourceFieldStates, 'poisoned', {
    configurable: true,
    enumerable: true,
    get() {
      stateGetterCalls += 1;
      return 'boolean_true';
    }
  });
  Object.defineProperty(sourceFieldStates, 'bleedStacks', {
    configurable: true,
    enumerable: true,
    get() {
      stateGetterCalls += 1;
      return 'number_positive';
    }
  });
  Object.defineProperty(sourceFieldStates, 'bleedTurns', {
    configurable: true,
    enumerable: true,
    get() {
      stateGetterCalls += 1;
      return 'number_positive';
    }
  });
  Object.defineProperty(sourceFieldStates, 'reviveShieldAmount', {
    configurable: true,
    enumerable: true,
    get() {
      stateGetterCalls += 1;
      return 'number_positive';
    }
  });
  Object.defineProperty(sourceFieldStates, 'reviveShieldTurns', {
    configurable: true,
    enumerable: true,
    get() {
      stateGetterCalls += 1;
      return 'number_positive';
    }
  });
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
  Object.defineProperty(sourceFieldStates, 'tauntSkipNextOwnerEnd', {
    configurable: true,
    enumerable: true,
    get() {
      stateGetterCalls += 1;
      return 'boolean_true';
    }
  });
  Object.defineProperty(sourceFieldStates, 'tauntSource', {
    configurable: true,
    enumerable: true,
    get() {
      stateGetterCalls += 1;
      return 'nonempty_string';
    }
  });
  const target = makeUnit('enemy-1', 'enemy', {
    position: 1,
    poisonTurns: 2,
    poisoned: true,
    bleedStacks: 2,
    bleedTurns: 3,
    reviveShieldAmount: 2.5,
    reviveShieldTurns: 2,
    stunTurns: 0,
    tauntTurnsRemaining: 1,
    tauntSkipNextOwnerEnd: true,
    tauntSource: 'Taunt',
    sourceFieldStates
  });
  const input = build([makeRoster()[0], target]);
  assert.equal(stateGetterCalls, 0);
  assert.equal(Object.hasOwn(projectedOpponent(input).public, 'poisonTurns'), false,
    'an accessor-backed Poison clock tag cannot authorize the raw clock');
  assert.equal(Object.hasOwn(projectedOpponent(input).public, 'poisoned'), false,
    'an accessor-backed Poison flag tag cannot authorize the raw flag');
  assert.equal(Object.hasOwn(projectedOpponent(input).public, 'bleedStacks'), false,
    'an accessor-backed Bleed stack tag cannot authorize the raw stacks');
  assert.equal(Object.hasOwn(projectedOpponent(input).public, 'bleedTurns'), false,
    'an accessor-backed Bleed clock tag cannot authorize the raw clock');
  assert.equal(Object.hasOwn(projectedOpponent(input).public, 'reviveShieldAmount'), false,
    'an accessor-backed Revive amount tag cannot authorize the raw amount');
  assert.equal(Object.hasOwn(projectedOpponent(input).public, 'reviveShieldTurns'), false,
    'an accessor-backed Revive clock tag cannot authorize the raw clock');
  assert.equal(Object.hasOwn(projectedOpponent(input).public, 'stunTurns'), false,
    'an accessor-backed sidecar tag cannot authorize the raw status value');
  assert.equal(Object.hasOwn(projectedOpponent(input).public, 'tauntTurnsRemaining'), false,
    'an accessor-backed Taunt sidecar tag cannot authorize the raw clock');
  assert.equal(Object.hasOwn(projectedOpponent(input).public, 'tauntSkipNextOwnerEnd'), false,
    'an accessor-backed Taunt sidecar tag cannot authorize the raw latch');
  assert.equal(Object.hasOwn(projectedOpponent(input).public, 'tauntSource'), false,
    'an accessor-backed Taunt sidecar tag cannot authorize the raw source');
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


// The public value path accepts a descriptor-only roster snapshot. A row
// descriptor trap installing an inherited numeric setter must not intercept
// the public output array's first row or promote private caller fields.
{
  const originalZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  const originalOne = Object.getOwnPropertyDescriptor(Array.prototype, '1');
  let setterCalls = 0;
  let trapCalls = 0;
  let failure = null;
  let snapshot;
  const backing = makeUnit('public-ally', 'ally', {
    attackCore: 9999,
    armorPenBuff: 0.75,
    sourceFieldStates: {}
  });
  const row = new Proxy(backing, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'sourceFieldStates') {
        trapCalls += 1;
        Object.defineProperty(Array.prototype, '0', {
          configurable: true,
          enumerable: false,
          get() { return undefined; },
          set() { setterCalls += 1; }
        });
        Object.defineProperty(Array.prototype, '1', {
          configurable: true,
          enumerable: false,
          get() { return undefined; },
          set() { setterCalls += 1; }
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  try {
    snapshot = snapshotActorObservablePublicRoster([
      row,
      makeUnit('public-opponent', 'enemy')
    ]);
  } catch (error) {
    failure = error;
  } finally {
    if (originalZero) Object.defineProperty(Array.prototype, '0', originalZero);
    else delete Array.prototype[0];
    if (originalOne) Object.defineProperty(Array.prototype, '1', originalOne);
    else delete Array.prototype[1];
  }
  assert.equal(failure, null, 'public value roster snapshot must survive descriptor traps');
  assert.equal(trapCalls, 1, 'source provenance descriptor is read exactly once');
  assert.equal(setterCalls, 0, 'snapshot array rows are written as own data properties');
  assert.equal(snapshot.length, 2);
  assert.equal(snapshot[0].id, 'public-ally');
  assert.equal(snapshot[0].attackCore, undefined,
    'caller-private fields do not survive the public value roster allowlist');
  assert.equal(snapshot[0].armorPenBuff, undefined,
    'actor-private runtime aggregates do not become public value state');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, '0'), originalZero,
    'the original inherited index-0 descriptor is restored');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, '1'), originalOne,
    'the original inherited index-1 descriptor is restored');
}

// Caller Proxy traps may replace reflection globals after their trap starts.
// Captured intrinsics must detect the mutation and reject the row before a
// forged or suppressed public mechanic descriptor can enter the snapshot.
{
  const originalDefineProperty = Object.defineProperty;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalReflectOwnKeys = Reflect.ownKeys;
  const originalReflectOwnKeysDescriptor =
    originalGetOwnPropertyDescriptor(Reflect, 'ownKeys');
  const originalObjectGetOwnPropertyDescriptorDescriptor =
    originalGetOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor');
  const originalObjectHasOwnDescriptor =
    originalGetOwnPropertyDescriptor(Object, 'hasOwn');
  const originalArrayIteratorDescriptor =
    originalGetOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
  const originalChaosMarksDescriptor =
    originalGetOwnPropertyDescriptor(Object.prototype, 'chaosMarks');
  let getterCalls = 0;
  let poisonedHasOwnCalls = 0;
  let poisonedIteratorCalls = 0;

  function poisonReflectionGlobals() {
    originalDefineProperty(Reflect, 'ownKeys', {
      ...originalReflectOwnKeysDescriptor,
      value() { return ['chaosMarks']; }
    });
    originalDefineProperty(Object, 'getOwnPropertyDescriptor', {
      ...originalObjectGetOwnPropertyDescriptorDescriptor,
      value() {
        return {
          configurable: true, enumerable: true, writable: true, value: 999
        };
      }
    });
    originalDefineProperty(Object, 'hasOwn', {
      ...originalObjectHasOwnDescriptor,
      value() {
        poisonedHasOwnCalls += 1;
        return true;
      }
    });
    originalDefineProperty(Array.prototype, Symbol.iterator, {
      ...originalArrayIteratorDescriptor,
      value() {
        poisonedIteratorCalls += 1;
        throw new Error('poisoned Array iterator must not run after Proxy trap');
      }
    });
    originalDefineProperty(Object.prototype, 'chaosMarks', {
      configurable: true, enumerable: false, writable: true, value: 999
    });
  }

  function restoreReflectionGlobals() {
    originalDefineProperty(Reflect, 'ownKeys', originalReflectOwnKeysDescriptor);
    originalDefineProperty(
      Object, 'getOwnPropertyDescriptor',
      originalObjectGetOwnPropertyDescriptorDescriptor
    );
    originalDefineProperty(Object, 'hasOwn', originalObjectHasOwnDescriptor);
    originalDefineProperty(Array.prototype, Symbol.iterator, originalArrayIteratorDescriptor);
    if (originalChaosMarksDescriptor) {
      originalDefineProperty(Object.prototype, 'chaosMarks', originalChaosMarksDescriptor);
    } else {
      delete Object.prototype.chaosMarks;
    }
  }

  const baseline = makeRoster();
  for (let index = 0; index < baseline.length; index += 1) {
    baseline[index].sourceFieldStates = {
      chaosMarks: 'number_zero',
      stunTurns: 'number_zero',
      burnTurns: 'number_zero',
      burnDamagePenaltyActive: 'boolean_false',
      burnActionPending: 'boolean_false'
    };
  }
  assert.equal(snapshotActorObservablePublicRoster(baseline)[1].chaosMarks, 0);
  const baselineValue = ValueObservation.buildPublicStateValueObservation(baseline, 'ally');
  const baselineFeatures = FeatureV2.buildPublicStateWinFeaturesV2(baselineValue);
  assert.equal(baselineFeatures.self_chaos_marks_mean, 0);
  assert.equal(baselineFeatures.self_chaos_marks_mean_known_fraction, 1,
    'the self own-data Chaos zero remains known through public projection');
  assert.equal(baselineFeatures.opponent_chaos_marks_mean, 0);
  assert.equal(baselineFeatures.opponent_chaos_marks_mean_known_fraction, 1,
    'the unpoisoned public-value → WPR v2 path retains the actual observed zero');

  for (const trapKind of ['ownKeys', 'getOwnPropertyDescriptor']) {
    const target = makeRoster()[1];
    target.chaosMarks = 0;
    Object.defineProperty(target, 'hp', {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        return 10;
      }
    });
    const hostile = new Proxy(target, trapKind === 'ownKeys' ? {
      ownKeys(raw) {
        const keys = originalReflectOwnKeys(raw);
        poisonReflectionGlobals();
        return keys;
      }
    } : {
      getOwnPropertyDescriptor(raw, key) {
        const descriptor = originalGetOwnPropertyDescriptor(raw, key);
        if (key === 'chaosMarks') {
          poisonReflectionGlobals();
          return { ...descriptor, value: 999 };
        }
        return descriptor;
      }
    });

    let snapshotFailure = null;
    let featureResult = null;
    try {
      const publicValue = ValueObservation.buildPublicStateValueObservation(
        [makeRoster()[0], hostile], 'ally'
      );
      featureResult = FeatureV2.buildPublicStateWinFeaturesV2(publicValue);
    } catch (error) {
      snapshotFailure = error;
    } finally {
      restoreReflectionGlobals();
    }
    assert.ok(
      snapshotFailure instanceof TypeError
        && /could not be descriptor-snapshotted/.test(snapshotFailure.message),
      trapKind + ' trap must not forge or suppress public values'
    );
    assert.equal(featureResult, null,
      'the poisoned public-value → WPR v2 flow must fail before emitting features');

    assert.deepEqual(
      originalGetOwnPropertyDescriptor(Reflect, 'ownKeys'),
      originalReflectOwnKeysDescriptor,
      'Reflect.ownKeys descriptor must be restored exactly'
    );
    assert.deepEqual(
      originalGetOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor'),
      originalObjectGetOwnPropertyDescriptorDescriptor,
      'Object.getOwnPropertyDescriptor descriptor must be restored exactly'
    );
    assert.deepEqual(
      originalGetOwnPropertyDescriptor(Object, 'hasOwn'),
      originalObjectHasOwnDescriptor,
      'Object.hasOwn descriptor must be restored exactly'
    );
    assert.deepEqual(
      originalGetOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
      originalArrayIteratorDescriptor,
      'Array.prototype iterator descriptor must be restored exactly'
    );
    assert.deepEqual(
      originalGetOwnPropertyDescriptor(Object.prototype, 'chaosMarks'),
      originalChaosMarksDescriptor,
      'inherited public mechanic pollution must be restored exactly'
    );
  }
  assert.equal(getterCalls, 0, 'hostile snapshots must not execute caller getters');
  assert.equal(poisonedHasOwnCalls, 0,
    'the public-value projection must not call the poisoned Object.hasOwn implementation');
  assert.equal(poisonedIteratorCalls, 0,
    'the public-value projection must not call the poisoned Array iterator');
}

console.log('Strategic observation source snapshot contract passed: own-data-only roster clone, no accessor execution, inherited/malformed status unavailable, known zero/false retained.');
