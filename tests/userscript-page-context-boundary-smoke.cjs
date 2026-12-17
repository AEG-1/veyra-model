'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { URL, URLSearchParams } = require('node:url');
const { TextEncoder } = require('node:util');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const OUTPUT = path.join(ROOT, 'dist/veyra-shadow-controller-r508.user.js');
const MATCHMAKING_API_FIXTURE = Object.freeze({
  createUnattendedMatchmakingController() {
    return Object.freeze({
      start() { return false; },
      stop() { return false; },
      getStatus() {
        return Object.freeze({
          status: 'adapter_unavailable',
          adapterAvailable: false,
          enabled: false
        });
      }
    });
  }
});

execFileSync(process.execPath, [path.join(ROOT, 'scripts/build-userscript.js')], {
  cwd: ROOT,
  stdio: 'pipe'
});
const bundle = fs.readFileSync(OUTPUT, 'utf8');

// Exercise the maintained Engine action itself while its realm's Array
// iterator is poisoned. The browser reinjection test below checks the actual
// page bootstrap/refresh/teardown; this direct contract covers the later
// attack-resolution path that can be reached by the reinstalled controller.
require('../scripts/test-support/register-source-loader.cjs');
function makeIteratorPoisonCombatant(id, side, className = 'Warrior') {
  return global.__require('src/core/effects.js').makeCombatant({
    id, side, class: className,
    hp: 100000, maxHP: 100000, shield: 0,
    resource: 0, resourceMax: 100, tokens: 100, tokensMax: 100,
    attackCore: 1000, attackEquipment: 0, petAttackContribution: 0,
    defenseCore: 100, defenseEquipment: 0, petDefenseContribution: 0,
    petDefenseRaw: 0, critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, chaosMarks: 0
  });
}
{
  const effects = global.__require('src/core/effects.js');
  const Engine = global.__require('src/core/engine.js');
  const { RandomStream } = global.__require('src/core/random_triggers.js');
  const { getSkill } = global.__require('src/core/skill_rules.js');
  const advancedResource = global.__require('src/core/advanced_resource.js');
  const strategicValueFeatures = global.__require('src/strategy/strategic_value_features.js');
  const strategicValueObservation = {
    schema: strategicValueFeatures.VALUE_OBSERVATION_SCHEMA,
    perspectiveSide: 'ally',
    units: [
      {
        id: 'value-feature-self',
        side: 'ally',
        class: 'Warrior',
        role: 'frontline',
        alive: true,
        hp: 75,
        maxHP: 100,
        shield: 0,
        effects: []
      },
      {
        id: 'value-feature-opponent',
        side: 'enemy',
        class: 'Mage',
        role: 'backline',
        alive: true,
        hp: 40,
        maxHP: 80,
        shield: 0,
        effects: []
      }
    ]
  };
  const ordinaryStrategicValueFeatures =
    strategicValueFeatures.buildStrategicValueFeatures(strategicValueObservation);
  const attacker = makeIteratorPoisonCombatant('iterator-engine-attacker', 'ally');
  const defender = makeIteratorPoisonCombatant('iterator-engine-defender', 'enemy');
  const kaelanTarget = makeIteratorPoisonCombatant('iterator-kaelan-retaliation-target', 'enemy');
  attacker.effects = [
    { key: 'outgoing_damage', turns: 2, multiplier: 0.95 },
    { key: 'outgoing_damage', turns: 2, multiplier: 0.85 },
    { key: 'outgoing_damage', turns: 2, multiplier: 1.20 }
  ];
  defender.effects = [
    { key: 'damage_taken', turns: 2, multiplier: 0.90 },
    { key: 'damage_taken', turns: 2, multiplier: 1.20 }
  ];

  // Construct every fixture before poisoning the page iterator. makeCombatant()
  // is a normal setup boundary and may use the realm's ordinary array helpers;
  // only the actual mechanics/Engine paths below are under the poisoned realm.
  const arrayLikeUnit = makeIteratorPoisonCombatant('iterator-array-like-unit', 'ally');
  arrayLikeUnit.effects = [{
    key: 'attack_core', multiplier: 0.80, turns: 2,
    source: 'iterator-array-like', applierId: 'iterator-array-like-applier'
  }];
  const arrayLikeRoster = Object.create(Array.prototype);
  Object.defineProperty(arrayLikeRoster, 'length', {
    configurable: true, enumerable: false, writable: true, value: 1
  });
  Object.defineProperty(arrayLikeRoster, '0', {
    configurable: true, enumerable: true, writable: true, value: arrayLikeUnit
  });

  const shieldedAttacker = makeIteratorPoisonCombatant('iterator-shield-attacker', 'ally');
  const shieldedDefender = makeIteratorPoisonCombatant('iterator-shield-defender', 'enemy');
  shieldedDefender.shield = 500;

  const aegisAttacker = makeIteratorPoisonCombatant('iterator-aegis-attacker', 'ally');
  const aegisDefender = makeIteratorPoisonCombatant('iterator-aegis-defender', 'enemy');
  const aegisProtector = makeIteratorPoisonCombatant('iterator-aegis-protector', 'enemy');
  effects.applyAegisProtectionToRecipients([aegisDefender], aegisProtector);
  assert.deepEqual(aegisDefender.aegisProtections, [{
    protectorId: aegisProtector.id,
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  }], 'the pre-existing Aegis link is seeded through the Engine-owned grant API');

  const aegisGrantAttacker = makeIteratorPoisonCombatant(
    'iterator-aegis-grant-attacker', 'ally', 'Paladin');
  const aegisGrantRecipient = makeIteratorPoisonCombatant(
    'iterator-aegis-grant-recipient', 'ally');
  const aegisSetSecondRecipient = makeIteratorPoisonCombatant(
    'iterator-aegis-set-second-recipient', 'ally');
  const aegisGrantDefender = makeIteratorPoisonCombatant(
    'iterator-aegis-grant-defender', 'enemy');
  const originalArrayIterator = Array.prototype[Symbol.iterator];
  let result = null;
  let shieldedResult = null;
  let aegisResult = null;
  let aegisGrantResult = null;
  let aegisRecipientSets = null;
  let kaelanRetaliationResult = null;
  let failure = null;
  let unknownResourceError = null;
  let resourceAliasConflictError = null;
  let resourceMaxAliasConflictError = null;
  let poisonedStrategicValueFeatures = null;
  let poisonedLiveHypothesisSet = null;
  let poisonedLiveHypothesisRanking = null;
  let poisonedCurrentViewerProvider = null;
  let disallowedCurrentViewerProviderError = null;
  let accessorCurrentViewerProviderError = null;
  let currentViewerProviderGetterCalls = 0;
  let scoredHypothesisWorlds = 0;
  let pageArrayIteratorCalls = 0;

  // Build a deterministic ordinary-path control from the same bounded,
  // unweighted alternatives. The browser bundle's isolated-realm smoke below
  // independently verifies lazy imports while its page iterator is poisoned.
  const ordinaryLiveHypothesisDecision =
    global.__require('src/strategy/live_hypothesis_decision.js');
  const ordinaryLiveHypothesisSet = ordinaryLiveHypothesisDecision.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState: [
      { id: 'actor', side: 'ally', position: 1, hp: 100, alive: true },
      { id: 'recipient', side: 'ally', position: 2, hp: 70, alive: true },
      { id: 'enemy', side: 'enemy', position: 1, hp: 80, alive: true }
    ],
    sourceCursor: {
      sinceLogId: 40, lastLogId: 41, status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: [{
      id: 'aegis-recipient-clock',
      rationale: 'A same-response cast is observed; active relation/clock is not exposed in the current roster.',
      evidenceRefs: ['live-response:7001:log:41'],
      options: [
        {
          id: 'inactive',
          assumption: 'No active protection remains at the current cursor.',
          evidenceClass: 'simulator_assumption',
          patches: [{ unitId: 'recipient', path: ['aegisProtections'], op: 'set', value: [] }]
        },
        {
          id: 'one-action',
          assumption: 'One protector-owned action remains.',
          evidenceClass: 'cross_source_inference',
          patches: [{ unitId: 'recipient', path: ['aegisProtections'], op: 'set', value: [{
            protectorId: 'actor', actionsRemaining: 1, sacredOathExtended: false, source: 'Aegis Intervention'
          }]}]
        },
        {
          id: 'two-actions',
          assumption: 'Two protector-owned actions remain.',
          evidenceClass: 'simulator_assumption',
          patches: [{ unitId: 'recipient', path: ['aegisProtections'], op: 'set', value: [{
            protectorId: 'actor', actionsRemaining: 2, sacredOathExtended: false, source: 'Aegis Intervention'
          }]}]
        }
      ]
    }]
  });
  const ordinaryLiveLegalActions = [
    { actionId: 'slash', actorId: 'actor', skill: { name: 'Slash' }, kind: 'atk', targetId: 'enemy' },
    { actionId: 'power-slash', actorId: 'actor', skill: { name: 'Power Slash' }, kind: 'atk', targetId: 'enemy' }
  ];
  let ordinaryScoredHypothesisWorlds = 0;
  const ordinaryLiveHypothesisRanking =
    ordinaryLiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
      hypothesisSet: ordinaryLiveHypothesisSet,
      actorId: 'actor',
      legalActions: ordinaryLiveLegalActions,
      scoreScenario({ scenario, legalActions: candidates }) {
        ordinaryScoredHypothesisWorlds += 1;
        const optionId = scenario.hypothesisTrace[0].optionId;
        const scores = optionId === 'inactive' ? [0.2, 0.5]
          : optionId === 'one-action' ? [1, 0.4] : [0.2, 0.8];
        return {
          rankedActions: candidates.map((action, index) => ({
            action,
            decisionScore: scores[index]
          }))
        };
      }
    });

  try {
    Array.prototype[Symbol.iterator] = function () {
      pageArrayIteratorCalls += 1;
      throw new Error('page Array iterator remained poisoned during Engine attack resolution');
    };
    poisonedStrategicValueFeatures =
      strategicValueFeatures.buildStrategicValueFeatures(strategicValueObservation);

    // First-load the real live-hypothesis decision consumer only after the
    // page iterator is poisoned, then build and score its bounded worlds.
    const liveHypothesisDecision =
      global.__require('src/strategy/live_hypothesis_decision.js');
    const liveBaselineState = [
      { id: 'actor', side: 'ally', position: 1, hp: 100, alive: true },
      { id: 'recipient', side: 'ally', position: 2, hp: 70, alive: true },
      { id: 'enemy', side: 'enemy', position: 1, hp: 80, alive: true }
    ];
    const liveSourceCursor = {
      sinceLogId: 40, lastLogId: 41, status: 'contiguous_response_batch_only'
    };
    const liveHypothesisGroups = [{
      id: 'aegis-recipient-clock',
      rationale: 'A same-response cast is observed; active relation/clock is not exposed in the current roster.',
      evidenceRefs: ['live-response:7001:log:41'],
      options: [
        {
          id: 'inactive',
          assumption: 'No active protection remains at the current cursor.',
          evidenceClass: 'simulator_assumption',
          patches: [{ unitId: 'recipient', path: ['aegisProtections'], op: 'set', value: [] }]
        },
        {
          id: 'one-action',
          assumption: 'One protector-owned action remains.',
          evidenceClass: 'cross_source_inference',
          patches: [{ unitId: 'recipient', path: ['aegisProtections'], op: 'set', value: [{
            protectorId: 'actor', actionsRemaining: 1, sacredOathExtended: false, source: 'Aegis Intervention'
          }]}]
        },
        {
          id: 'two-actions',
          assumption: 'Two protector-owned actions remain.',
          evidenceClass: 'simulator_assumption',
          patches: [{ unitId: 'recipient', path: ['aegisProtections'], op: 'set', value: [{
            protectorId: 'actor', actionsRemaining: 2, sacredOathExtended: false, source: 'Aegis Intervention'
          }]}]
        }
      ]
    }];
    poisonedLiveHypothesisSet = liveHypothesisDecision.buildLiveHypothesisSet({
      matchId: 7001,
      turnNo: 4,
      actorId: 'actor',
      baselineState: liveBaselineState,
      sourceCursor: liveSourceCursor,
      hypothesisGroups: liveHypothesisGroups
    });
    const liveLegalActions = [
      { actionId: 'slash', actorId: 'actor', skill: { name: 'Slash' }, kind: 'atk', targetId: 'enemy' },
      { actionId: 'power-slash', actorId: 'actor', skill: { name: 'Power Slash' }, kind: 'atk', targetId: 'enemy' }
    ];
    poisonedLiveHypothesisRanking = liveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
      hypothesisSet: poisonedLiveHypothesisSet,
      actorId: 'actor',
      legalActions: liveLegalActions,
      scoreScenario({ scenario, initialState, legalActions: candidates }) {
        scoredHypothesisWorlds += 1;
        const optionId = scenario.hypothesisTrace[0].optionId;
        const scores = optionId === 'inactive' ? [0.2, 0.5]
          : optionId === 'one-action' ? [1, 0.4] : [0.2, 0.8];
        return {
          rankedActions: candidates.map((action, index) => ({
            action,
            decisionScore: scores[index]
          }))
        };
      }
    });
    // Exercise the current-viewer provider's public factory while the same
    // page iterator remains poisoned. Its option whitelist is intentionally
    // strict and must consume Reflect.ownKeys output through indexed reads.
    const currentViewerProviderModule =
      global.__require('src/actions/current_viewer_native_legal_action_provider.js');
    poisonedCurrentViewerProvider =
      currentViewerProviderModule.createCurrentViewerNativeLegalActionProvider({
        rulesetId: 'same-realm-iterator-smoke',
        maxActions: 8
      });

    // Exercise both strict rejection paths while the page iterator is still
    // poisoned. Unsupported fields must be rejected by name before invoking
    // their getter; supported fields must still reject accessor descriptors.
    const unsupportedProviderOptions = {};
    Object.defineProperty(unsupportedProviderOptions, 'targetProvider', {
      configurable: true,
      enumerable: true,
      get() {
        currentViewerProviderGetterCalls += 1;
        return () => ({ complete: false });
      }
    });
    try {
      currentViewerProviderModule.createCurrentViewerNativeLegalActionProvider(
        unsupportedProviderOptions);
    } catch (error) {
      disallowedCurrentViewerProviderError = error;
    }

    const accessorProviderOptions = {};
    Object.defineProperty(accessorProviderOptions, 'maxActions', {
      configurable: true,
      enumerable: true,
      get() {
        currentViewerProviderGetterCalls += 1;
        return 8;
      }
    });
    try {
      currentViewerProviderModule.createCurrentViewerNativeLegalActionProvider(
        accessorProviderOptions);
    } catch (error) {
      accessorCurrentViewerProviderError = error;
    }
    assert.equal(effects.activeOutgoingDamageModifier(attacker), 0.85,
      'outgoing modifiers retain strongest-penalty precedence without Array iteration');
    assert.equal(effects.activeDamageTakenModifier(defender), 1.20,
      'incoming modifiers retain vulnerability-first precedence without Array iteration');

    const { listAegisRecipientSets } = global.__require('src/actions/aegis_recipient_sets_shared.js');
    aegisRecipientSets = listAegisRecipientSets([
      aegisGrantAttacker, aegisGrantRecipient, aegisSetSecondRecipient
    ], aegisGrantAttacker);

    try {
      advancedResource.readAdvancedResource({ resource: null });
    } catch (error) {
      unknownResourceError = error;
    }
    try {
      advancedResource.readAdvancedResource({ resource: 10, advanced_resource: 11 });
    } catch (error) {
      resourceAliasConflictError = error;
    }
    try {
      advancedResource.readAdvancedResource({
        resource: 10, resourceMax: 100, advanced_resource_max: 99
      });
    } catch (error) {
      resourceMaxAliasConflictError = error;
    }
    kaelanRetaliationResult = effects.kaelanHealRetaliation(kaelanTarget, {
      retaliationBase: 1000,
      retaliationRate: 0.5,
      globalDamageMultiplier: 0.5,
      targetDamageTakenMultiplier: 1
    });

    // Non-Array array-like rosters may inherit Array.prototype from the page
    // realm. The timer boundary must inspect an own data length and traverse
    // by index instead of falling back to Array.from() and the poisoned
    // inherited iterator.
    assert.deepEqual(effects.advanceApplierAction(arrayLikeRoster, 'iterator-array-like-applier', {
      advanceAegis: false
    }), []);
    assert.equal(arrayLikeUnit.effects[0].turns, 1,
      'array-like own-data roster length advances source-owned clocks without Array iteration');

    result = Engine.resolveAttack({
      attacker,
      defender,
      skill: { name: 'Slash' },
      eventKey: 'userscript-page-iterator-engine-attack',
      rng: new RandomStream(81119),
      procConfig: [],
      combatants: [attacker, defender],
      resourceTransition: null,
      riderOutcomes: {}
    });

    // A positive generic shield makes applyDamage() walk the active shield
    // ledger as part of its preflight; this specifically covers the
    // assertShieldDamageResolvable() traversal while the page iterator stays
    // poisoned (including its generic-shield entry).
    shieldedResult = Engine.resolveAttack({
      attacker: shieldedAttacker,
      defender: shieldedDefender,
      skill: { name: 'Slash' },
      eventKey: 'userscript-page-iterator-engine-shielded-attack',
      rng: new RandomStream(81120),
      procConfig: [],
      combatants: [shieldedAttacker, shieldedDefender],
      resourceTransition: null,
      riderOutcomes: {}
    });

    // Active Aegis exercises the Engine-owned preview clone and the two-party
    // redirect transaction, both of which must remain independent of the
    // page-realm Array iterator on a real protected attack.
    aegisResult = Engine.resolveAttack({
      attacker: aegisAttacker,
      defender: aegisDefender,
      skill: { name: 'Slash' },
      eventKey: 'userscript-page-iterator-engine-aegis-attack',
      rng: new RandomStream(81121),
      procConfig: [],
      combatants: [aegisAttacker, aegisDefender, aegisProtector],
      resourceTransition: null,
      riderOutcomes: {}
    });

    // The explicit Aegis skill grant goes through prepareAegisProtectionBatch:
    // reprepare() validates the original destinations, then commit() preflights
    // every row before its first write. Keep all three passes under the
    // poisoned page iterator and verify the recipient ledger is installed.
    aegisGrantResult = Engine.resolveAttack({
      attacker: aegisGrantAttacker,
      defender: aegisGrantDefender,
      skill: getSkill('Aegis Intervention'),
      eventKey: 'userscript-page-iterator-engine-aegis-grant',
      rng: new RandomStream(81122),
      procConfig: [],
      combatants: [aegisGrantAttacker, aegisGrantRecipient, aegisGrantDefender],
      resourceTransition: {
        gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true
      },
      riderOutcomes: {
        aegisProtection: { recipientIds: [aegisGrantRecipient.id] }
      }
    });
  } catch (error) {
    failure = error;
  } finally {
    Array.prototype[Symbol.iterator] = originalArrayIterator;
  }
  assert.equal(failure, null,
    'Engine.resolveAttack completes with a poisoned Array iterator: ' + (failure?.message || ''));
  assert.equal(unknownResourceError?.code, 'RESOURCE_STATE_UNKNOWN',
    'an explicitly unknown resource alias retains its typed error under a poisoned Array iterator');
  assert.equal(unknownResourceError?.unknownFields?.length, 1);
  assert.equal(unknownResourceError?.unknownFields?.[0], 'resource');
  assert.equal(resourceAliasConflictError?.code, 'RESOURCE_STATE_ALIAS_CONFLICT',
    'current-resource alias disagreement keeps its typed error under a poisoned Array iterator');
  assert.deepEqual(resourceAliasConflictError?.resourceFields,
    { resource: 10, advanced_resource: 11 });
  assert.equal(resourceMaxAliasConflictError?.code, 'RESOURCE_STATE_ALIAS_CONFLICT',
    'resource-maximum alias disagreement keeps its typed error under a poisoned Array iterator');
  assert.deepEqual(resourceMaxAliasConflictError?.resourceMaxFields,
    { resourceMax: 100, advanced_resource_max: 99 });
  assert.equal(typeof poisonedCurrentViewerProvider, 'function',
    'the current-viewer provider factory completes with the page Array iterator poisoned');
  assert.equal(disallowedCurrentViewerProviderError?.code,
    'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_OWNED',
    'unsupported provider fields retain the fixed ownership error under a poisoned iterator');
  assert.deepEqual(disallowedCurrentViewerProviderError?.suppliedFields, ['targetProvider']);
  assert.equal(accessorCurrentViewerProviderError?.code,
    'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_ACCESSOR',
    'supported accessor-backed configuration retains the fixed accessor error under a poisoned iterator');
  assert.equal(accessorCurrentViewerProviderError?.field, 'maxActions');
  assert.equal(currentViewerProviderGetterCalls, 0,
    'unsupported and supported configuration getters are never invoked under a poisoned iterator');
  assert.equal(pageArrayIteratorCalls, 0,
    'strategic feature and live-hypothesis policy paths must not use the poisoned page Array iterator');
  assert.equal(poisonedLiveHypothesisSet?.coverage?.generatedScenarioCount, 3,
    'the real live-hypothesis consumer builds all three Aegis clock worlds under a poisoned iterator');
  assert.equal(ordinaryScoredHypothesisWorlds, 3,
    'the ordinary-path control scores each bounded hypothesis world');
  assert.deepEqual(poisonedLiveHypothesisSet, ordinaryLiveHypothesisSet,
    'hypothesis graph, scenario provenance and coverage match the ordinary path');
  assert.deepEqual(poisonedLiveHypothesisRanking, ordinaryLiveHypothesisRanking,
    'candidate identities, per-world scores and conditional ranking match the ordinary path');
  assert.equal(scoredHypothesisWorlds, 3,
    'the real live-hypothesis scorer visits each bounded world under a poisoned iterator');
  assert.equal(poisonedLiveHypothesisRanking?.status, 'conditional_live_analysis',
    'the real live-hypothesis scorer preserves its conditional-analysis disposition');
  assert.equal(poisonedStrategicValueFeatures['self.hp_fraction_min_alive'],
    ordinaryStrategicValueFeatures['self.hp_fraction_min_alive'],
    'self alive HP minimum remains identical under the poisoned page iterator');
  assert.equal(poisonedStrategicValueFeatures['self.hp_fraction_max_alive'],
    ordinaryStrategicValueFeatures['self.hp_fraction_max_alive'],
    'self alive HP maximum remains identical under the poisoned page iterator');
  assert.equal(poisonedStrategicValueFeatures['opponent.hp_fraction_min_alive'],
    ordinaryStrategicValueFeatures['opponent.hp_fraction_min_alive'],
    'opponent alive HP minimum remains identical under the poisoned page iterator');
  assert.equal(poisonedStrategicValueFeatures['opponent.hp_fraction_max_alive'],
    ordinaryStrategicValueFeatures['opponent.hp_fraction_max_alive'],
    'opponent alive HP maximum remains identical under the poisoned page iterator');
  assert.equal(poisonedStrategicValueFeatures['self.hp_fraction_min_alive'], 0.75);
  assert.equal(poisonedStrategicValueFeatures['self.hp_fraction_max_alive'], 0.75);
  assert.equal(poisonedStrategicValueFeatures['opponent.hp_fraction_min_alive'], 0.5);
  assert.equal(poisonedStrategicValueFeatures['opponent.hp_fraction_max_alive'], 0.5);
  assert.equal(kaelanRetaliationResult?.dealt, 250,
    'Kaelan Last Dawn operand projection remains available without Object.fromEntries under a poisoned iterator');

  assert.ok(result && result.damage?.target?.dealt > 0,
    'Engine attack resolution commits the ordinary primary damage event');
  assert.ok(shieldedResult && shieldedResult.damage?.target?.blocked > 0,
    'Engine resolves generic-shield preflight/absorption without Array iteration');
  assert.ok(aegisResult && aegisResult.damage?.aegisRedirect?.dealtTotal > 0,
    'Engine resolves active Aegis preview cloning and recipient/protector redirect without Array iteration');
  assert.ok(aegisGrantResult,
    'Engine resolves the Aegis skill and explicit recipient grant without Array iteration');
  assert.deepEqual(aegisRecipientSets, [
    ['iterator-aegis-grant-recipient'],
    ['iterator-aegis-set-second-recipient'],
    ['iterator-aegis-grant-recipient', 'iterator-aegis-set-second-recipient']
  ], 'Aegis candidate enumeration validates and builds one-/two-recipient sets without Array iteration');
  assert.deepEqual(aegisGrantRecipient.aegisProtections, [{
    protectorId: aegisGrantAttacker.id,
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  }], 'Aegis protection batch reprepare and commit install the complete recipient ledger');
  assert.equal(aegisGrantAttacker.resource, 25,
    'the Aegis action resource transition commits its +25 gain under the poisoned iterator');
  assert.ok(Array.isArray(result.uncertainty),
    'Engine preserves its uncertainty result shape without iterating caller arrays');
}

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.listeners = Object.create(null);
    this.attributes = Object.create(null);
    this.disabled = false;
    this.value = '';
    this.textContent = '';
    this.removed = false;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  append(...items) {
    for (const item of items) this.appendChild(item);
  }

  appendChild(item) {
    this.children.push(item);
    item.parentElement = this;
    return item;
  }

  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }

  attachShadow() {
    return this;
  }

  remove() {
    this.removed = true;
    if (this.parentElement) {
      this.parentElement.children = this.parentElement.children.filter(item => item !== this);
    }
  }

  click() {
    if (!this.disabled) this.listeners.click?.();
  }
}

function exerciseInvalidStart({ label, href, code }) {
  const body = new Element('body');
  const globalListeners = [];
  const documentListeners = [];
  const addTrackedListener = (collection, name, callback) => {
    collection.push({ name, callback });
  };
  const removeTrackedListener = (collection, name, callback) => {
    for (let index = collection.length - 1; index >= 0; index -= 1) {
      if (collection[index].name === name && collection[index].callback === callback) {
        collection.splice(index, 1);
      }
    }
  };
  const documentRef = {
    body,
    createElement: tag => new Element(tag),
    addEventListener: (name, callback) => addTrackedListener(documentListeners, name, callback),
    removeEventListener: (name, callback) => removeTrackedListener(documentListeners, name, callback)
  };
  const locationRef = { href };
  const fetchCalls = [];
  let nextTimer = 0;
  const context = vm.createContext({
    document: documentRef,
    location: locationRef,
    URL,
    URLSearchParams,
    TextEncoder,
    AbortController,
    performance: { now: () => 1000 },
    addEventListener: (name, callback) => addTrackedListener(globalListeners, name, callback),
    removeEventListener: (name, callback) => removeTrackedListener(globalListeners, name, callback),
    fetch: async (url, options = {}) => {
      fetchCalls.push({ url: String(url), method: options.method || 'GET' });
      throw new Error('unexpected state request for rejected page context');
    },
    setInterval: () => ++nextTimer,
    clearInterval: () => {},
    setTimeout: () => ++nextTimer,
    clearTimeout: () => {}
  });

  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(body.children.length, 1, label + ': the userscript mounted one panel');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(body.children.length, 1,
    label + ': reinjection in the same page realm does not mount a duplicate panel');
  assert.strictEqual(context.__VEYRA_SHADOW_CONTROLLER_R508__, installed,
    label + ': the active installation marker remains authoritative until teardown');
  assert.ok(installed, label + ': the real userscript bootstrap installed its controller');
  assert.equal(installed.getStatus().shadowAvailable, true);
  assert.equal(installed.getStatus().productionSubmissionEnabled, false);
  assert.equal(installed.getStatus().modelAccepted, false);
  assert.equal(Object.hasOwn(installed.getStatus(), 'activationAuthorized'), false,
    label + ': read-only Shadow has a model-acceptance lock and no separate activation approval');

  const panelHost = body.children[0].children[0];
  const pinControls = panelHost.children[2];
  const accountInput = pinControls.children[0].children[0];
  const sideSelect = pinControls.children[1].children[0];
  const controls = panelHost.children[4];
  const startShadow = controls.children.find(button => button.textContent === 'Start shadow');
  const removeFromPage = controls.children.find(button => button.textContent === 'Remove from this page');
  assert.ok(startShadow, label + ': explicit Start shadow control is present');
  assert.ok(removeFromPage, label + ': page-scoped teardown is visible in the installed panel');
  assert.equal(removeFromPage.disabled, false,
    label + ': page-scoped teardown remains available when Start validation fails');

  accountInput.value = 'synthetic-account-123';
  sideSelect.value = 'ally';
  accountInput.listeners.input?.();
  sideSelect.listeners.change?.();
  assert.equal(startShadow.disabled, false, label + ': valid synthetic pins enable the test Start action');
  startShadow.click();

  const status = installed.getStatus();
  assert.equal(status.lastResult, null, label + ': rejected page context creates no Engine result');
  assert.equal(status.lastError?.code, code, label + ': the fixed page-context diagnostic is preserved');
  assert.deepEqual(Object.keys(status.lastError || {}).sort(), ['code'],
    label + ': no raw page, account or exception value is exposed');
  assert.equal(status.shadowRunning, false, label + ': the rejected session never starts');
  assert.equal(status.requestSent, false, label + ': no action request is sent');
  assert.equal(status.productionSubmissionEnabled, false);
  assert.equal(status.modelAccepted, false);
  assert.equal(Object.hasOwn(status, 'activationAuthorized'), false);
  assert.equal(fetchCalls.length, 0, label + ': page validation happens before any state GET');
  assert.equal(JSON.stringify(status).includes('synthetic-account-123'), false,
    label + ': the account pin is not copied into diagnostics');

  assert.ok(globalListeners.length > 0,
    label + ': global page/route lifecycle listeners are registered before removal');
  assert.ok(documentListeners.length > 0,
    label + ': document visibility listener is registered before removal');
  const originalHasOwnProperty = vm.runInContext('Object.prototype.hasOwnProperty', context);
  const originalArrayIterator = vm.runInContext('Array.prototype[Symbol.iterator]', context);
  vm.runInContext(`
    Object.prototype.hasOwnProperty = function () {
      throw new Error('page replaced hasOwnProperty after install');
    };
    Array.prototype[Symbol.iterator] = function () {
      const first = this.length > 0 ? this[0] : '<empty>';
      const second = this.length > 1 ? this[1] : '<none>';
      throw new Error('page replaced Array.prototype iterator after install; receiver length='
        + this.length + ' first=' + (typeof first === 'string' ? first : typeof first)
        + ' second=' + (typeof second === 'string' ? second : typeof second));
    };
  `, context);
  removeFromPage.click();
  assert.equal(body.children.length, 0,
    label + ': hostile page intrinsics do not prevent panel/mount cleanup');
  assert.equal(installed.destroy(), false,
    label + ': global teardown remains idempotent after page removal');
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER_R508__, undefined,
    label + ': page removal releases the versioned install marker');
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER__, undefined,
    label + ': page removal releases the stable install marker');
  assert.equal(globalListeners.length, 0,
    label + ': page removal unregisters every global lifecycle listener');
  assert.equal(documentListeners.length, 0,
    label + ': page removal unregisters the document visibility listener');

  context.__VEYRA_TEST_ORIGINAL_HAS_OWN__ = originalHasOwnProperty;
  context.__VEYRA_TEST_ORIGINAL_ARRAY_ITERATOR__ = originalArrayIterator;
  vm.runInContext(`
    Object.prototype.hasOwnProperty = globalThis.__VEYRA_TEST_ORIGINAL_HAS_OWN__;
    delete globalThis.__VEYRA_TEST_ORIGINAL_HAS_OWN__;
  `, context);
  assert.equal(vm.runInContext(`(() => {
    try { [][Symbol.iterator](); return false; }
    catch (_) { return true; }
  })()`, context), true,
  label + ': the page iterator remains poisoned before reinjection');

  vm.runInContext(bundle, context, { timeout: 30000 });
  const reinstalled = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(vm.runInContext(`(() => {
    try { [][Symbol.iterator](); return false; }
    catch (_) { return true; }
  })()`, context), true,
  label + ': reinjection does not repair or depend on the page-owned iterator');
  assert.ok(reinstalled, label + ': a fresh artifact injection can install after page removal');
  assert.notStrictEqual(reinstalled, installed,
    label + ': reinstall creates a new controller instance');
  assert.equal(body.children.length, 1, label + ': reinstall mounts exactly one panel');
  assert.doesNotThrow(() => reinstalled.refresh(),
    label + ': the reinstalled panel renders while the page iterator remains poisoned');
  assert.equal(vm.runInContext(`(() => {
    try { [][Symbol.iterator](); return false; }
    catch (_) { return true; }
  })()`, context), true,
  label + ': refresh leaves the page-owned iterator poisoned');
  assert.equal(reinstalled.destroy(), true, label + ': the reinstalled instance tears down cleanly while the page iterator remains poisoned');
  assert.equal(vm.runInContext(`(() => {
    try { [][Symbol.iterator](); return false; }
    catch (_) { return true; }
  })()`, context), true,
  label + ': teardown leaves the page-owned iterator poisoned');
  assert.equal(body.children.length, 0, label + ': the reinstalled instance leaves no panel behind');
  vm.runInContext(`
    Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ARRAY_ITERATOR__;
    delete globalThis.__VEYRA_TEST_ORIGINAL_ARRAY_ITERATOR__;
  `, context);
}

const invalidContexts = [
  {
    label: 'wrong origin',
    href: 'https://example.invalid/pvp_battle.php?match_id=7001',
    code: 'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED'
  },
  {
    label: 'HTTP instead of the approved HTTPS origin',
    href: 'http://demonicscans.org/pvp_battle.php?match_id=7001',
    code: 'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED'
  },
  {
    label: 'wrong path',
    href: 'https://demonicscans.org/pvp_lobby.php?match_id=7001',
    code: 'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED'
  },
  {
    label: 'path suffix',
    href: 'https://demonicscans.org/pvp_battle.php/other?match_id=7001',
    code: 'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED'
  },
  {
    label: 'URL userinfo',
    href: 'https://user:password@demonicscans.org/pvp_battle.php?match_id=7001',
    code: 'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED'
  },
  {
    label: 'URL fragment',
    href: 'https://demonicscans.org/pvp_battle.php?match_id=7001#fragment',
    code: 'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED'
  },
  {
    label: 'malformed URL',
    href: 'not a valid absolute URL',
    code: 'VEYRA_BROWSER_PAGE_URL_INVALID'
  },
  {
    label: 'missing match ID',
    href: 'https://demonicscans.org/pvp_battle.php',
    code: 'VEYRA_BROWSER_MATCH_ID_INVALID'
  },
  {
    label: 'duplicate match IDs',
    href: 'https://demonicscans.org/pvp_battle.php?match_id=7001&match_id=7002',
    code: 'VEYRA_BROWSER_MATCH_ID_INVALID'
  },
  {
    label: 'zero match ID',
    href: 'https://demonicscans.org/pvp_battle.php?match_id=0',
    code: 'VEYRA_BROWSER_MATCH_ID_INVALID'
  },
  {
    label: 'leading-zero match ID',
    href: 'https://demonicscans.org/pvp_battle.php?match_id=07001',
    code: 'VEYRA_BROWSER_MATCH_ID_INVALID'
  },
  {
    label: 'non-decimal match ID',
    href: 'https://demonicscans.org/pvp_battle.php?match_id=7e3',
    code: 'VEYRA_BROWSER_MATCH_ID_INVALID'
  },
  {
    label: 'unsafe integer match ID',
    href: 'https://demonicscans.org/pvp_battle.php?match_id=9007199254740992',
    code: 'VEYRA_BROWSER_MATCH_ID_INVALID'
  }
];


{
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  let getterCalls = 0;
  const sandbox = {
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL, URLSearchParams, TextEncoder, AbortController,
    performance: { now: () => 1000 },
    fetch: async () => { throw new Error('sentinel conflict must not issue a request'); },
    setInterval: () => 1, clearInterval: () => {},
    setTimeout: () => 1, clearTimeout: () => {}
  };
  Object.defineProperty(sandbox, '__VEYRA_SHADOW_CONTROLLER_R508__', {
    configurable: true,
    get() { getterCalls += 1; return null; }
  });
  const context = vm.createContext(sandbox);
  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(getterCalls, 0,
    'a page-defined install-sentinel getter must not execute during duplicate-install detection');
  assert.equal(body.children.length, 0,
    'an existing accessor sentinel is left untouched rather than replaced or invoked');
}

function exerciseInjectedGlobalAccessor(globalName, expectedCode) {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const fetchCalls = [];
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL, URLSearchParams, TextEncoder, AbortController,
    performance: { now: () => 1000 },
    fetch: async (...args) => {
      fetchCalls.push(args);
      throw new Error('bootstrap dependency accessor must not start a request');
    },
    setInterval: () => 1, clearInterval: () => {},
    setTimeout: () => 1, clearTimeout: () => {}
  });

  // The built artifact installs its three runtime dependencies synchronously
  // before entry.js executes. Replace one descriptor at that exact seam with
  // a hostile page-style accessor; the bootstrap must reject it by inspecting
  // the descriptor, not by invoking it.
  vm.runInContext(`
    (() => {
      const define = Object.defineProperty;
      Object.defineProperty = function(target, key, descriptor) {
        const result = define(target, key, descriptor);
        if (target === globalThis && key === ${JSON.stringify(globalName)}) {
          define(target, key, {
            configurable: true,
            enumerable: false,
            get() {
              globalThis.__VEYRA_TEST_GLOBAL_GETTER_CALLS =
                (globalThis.__VEYRA_TEST_GLOBAL_GETTER_CALLS || 0) + 1;
              return undefined;
            }
          });
        }
        return result;
      };
    })();
  `, context);
  vm.runInContext(bundle, context, { timeout: 30000 });

  assert.equal(context.__VEYRA_TEST_GLOBAL_GETTER_CALLS, undefined,
    globalName + ': bootstrap must not invoke an injected global accessor');
  assert.equal(body.children.length, 1,
    globalName + ': malformed injected API produces a fixed bootstrap diagnostic');
  assert.equal(body.children[0].attributes['data-veyra-bootstrap-status'], expectedCode);
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().bootstrapErrorCode, expectedCode);
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(fetchCalls.length, 0);
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}

exerciseInjectedGlobalAccessor('VEYRA_DECISION_KERNEL_R508', 'VEYRA_BOOTSTRAP_KERNEL_UNAVAILABLE');
exerciseInjectedGlobalAccessor('__VEYRA_BROWSER_SHADOW_HOST_R508', 'VEYRA_BOOTSTRAP_HOST_UNAVAILABLE');
exerciseInjectedGlobalAccessor('__VEYRA_STATUS_PANEL_R508', 'VEYRA_BOOTSTRAP_PANEL_UNAVAILABLE');
function exerciseUrlApiAccessorRejectedAtBootstrap(globalName) {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  let getterCalls = 0;
  const sandbox = {
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL, URLSearchParams, TextEncoder, AbortController,
    performance: { now: () => 1000 },
    fetch: async () => { throw new Error('URL API accessor must fail before any request'); },
    setInterval: () => 1, clearInterval: () => {},
    setTimeout: () => 1, clearTimeout: () => {}
  };
  Object.defineProperty(sandbox, globalName, {
    configurable: true,
    get() {
      getterCalls += 1;
      throw new Error(globalName + ' accessor must not execute during bootstrap');
    }
  });
  const context = vm.createContext(sandbox);
  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.equal(getterCalls, 0,
    globalName + ': bootstrap rejects the accessor by inspecting its descriptor');
  assert.equal(body.children.length, 1,
    globalName + ': unsupported URL API produces one static bootstrap diagnostic');
  assert.equal(body.children[0].attributes['data-veyra-bootstrap-status'],
    'VEYRA_BOOTSTRAP_URL_APIS_UNAVAILABLE');
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.equal(installed.getStatus().bootstrapErrorCode, 'VEYRA_BOOTSTRAP_URL_APIS_UNAVAILABLE');
  assert.equal(installed.getStatus().requestSent, false);
  assert.equal(installed.getStatus().shadowAvailable, false);
  assert.equal(installed.destroy(), true);
  assert.equal(body.children.length, 0);
}
exerciseUrlApiAccessorRejectedAtBootstrap('URL');
exerciseUrlApiAccessorRejectedAtBootstrap('URLSearchParams');

// Run the maintained entry module with a minimal host seam. The fake host
// invokes the actual getStartContext engine-input provider, so these canaries
// test assertCurrentTurnRosterIdentity itself rather than relying on R245 to
// reject the same payload first.
function exerciseBootstrapIdentityOwnDataBoundary() {
  let activePayload;
  let engineInputCalls = 0;
  let client;
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const engineApi = {
    buildGameClientNativeEngineInput() {
      engineInputCalls += 1;
      return Object.freeze({ built: true });
    }
  };
  const browserHostApi = {
    createVeyraBrowserShadowHost({ getStartContext }) {
      return {
        startShadow(pin) {
          const startContext = getStartContext(pin);
          return startContext.engineInputProvider({
            payload: activePayload,
            pageUserId: startContext.pageUserId,
            myBattleSide: startContext.myBattleSide
          });
        },
        stop() { return true; },
        getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: false }); },
        tickNow() { return true; }
      };
    }
  };
  const panelApi = {
    mountVeyraStatusPanel({ client: mountedClient }) {
      client = mountedClient;
      return { refresh() { return true; }, destroy() {} };
    }
  };
  class TestAbortController {
    constructor() {
      this.signal = {
        aborted: false,
        addEventListener() {},
        removeEventListener() {}
      };
    }
    abort() { this.signal.aborted = true; }
  }
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController: TestAbortController,
    fetch: async () => { throw new Error('page-context identity fixture must not issue a state GET'); },
    performance: { now: () => 1000 },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: engineApi,
    __VEYRA_BROWSER_SHADOW_HOST_R508: browserHostApi,
    __VEYRA_STATUS_PANEL_R508: panelApi,
    __VEYRA_MATCHMAKING_CONTROLLER_R508: MATCHMAKING_API_FIXTURE
  });
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.ok(client, 'the maintained entry mounts the panel client against the host (bootstrap='
    + (body.children[0]?.attributes?.['data-veyra-bootstrap-status'] || 'no-fallback') + ')');
  const pin = { pageUserId: '4401', myBattleSide: 'ally' };
  const validPayload = () => ({
    me: { user_id: 4401 },
    turn: { user_id: 4401, side: 'ally', key: 'ally:1' },
    teams: { ally: { players_by_num: { '1': { key: 'ally:1', user_id: 4401 } } } }
  });

  activePayload = validPayload();
  assert.deepEqual(client.startShadow(pin), { built: true });
  assert.equal(engineInputCalls, 1, 'a valid own-data identity chain reaches the Engine builder');

  const accessorCases = [
    ['me.user_id', (payload, getter) => Object.defineProperty(payload.me, 'user_id', {
      configurable: true, enumerable: true, get: getter
    })],
    ['turn.side', (payload, getter) => Object.defineProperty(payload.turn, 'side', {
      configurable: true, enumerable: true, get: getter
    })],
    ['turn.key', (payload, getter) => Object.defineProperty(payload.turn, 'key', {
      configurable: true, enumerable: true, get: getter
    })],
    ['turn.user_id', (payload, getter) => Object.defineProperty(payload.turn, 'user_id', {
      configurable: true, enumerable: true, get: getter
    })],
    ['teams.ally', (payload, getter) => Object.defineProperty(payload.teams, 'ally', {
      configurable: true, enumerable: true, get: getter
    })],
    ['players_by_num slot', (payload, getter) => Object.defineProperty(payload.teams.ally.players_by_num, '1', {
      configurable: true, enumerable: true, get: getter
    })],
    ['mapped row key', (payload, getter) => Object.defineProperty(payload.teams.ally.players_by_num['1'], 'key', {
      configurable: true, enumerable: true, get: getter
    })],
    ['mapped row user_id', (payload, getter) => Object.defineProperty(payload.teams.ally.players_by_num['1'], 'user_id', {
      configurable: true, enumerable: true, get: getter
    })]
  ];
  for (const [label, configure] of accessorCases) {
    activePayload = validPayload();
    let getterCalls = 0;
    const getter = () => { getterCalls += 1; throw new Error(label + ' getter must not execute'); };
    configure(activePayload, getter);
    assert.throws(
      () => client.startShadow(pin),
      error => error?.code === 'GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_MAPPING_MISMATCH',
      label + ': accessor-backed identity must fail closed at the bootstrap provider boundary'
    );
    assert.equal(getterCalls, 0, label + ': getter remains uninvoked');
    assert.equal(engineInputCalls, 1, label + ': malformed identity never reaches the Engine builder');
  }

  activePayload = validPayload();
  let inheritedGetterCalls = 0;
  delete activePayload.me.user_id;
  const inheritedPrototype = Object.create(Object.prototype);
  Object.defineProperty(inheritedPrototype, 'user_id', {
    configurable: true,
    get() { inheritedGetterCalls += 1; return 4401; }
  });
  Object.setPrototypeOf(activePayload.me, inheritedPrototype);
  assert.throws(
    () => client.startShadow(pin),
    error => error?.code === 'GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_MAPPING_MISMATCH',
    'an inherited identity field is unavailable to the bootstrap provider'
  );
  assert.equal(inheritedGetterCalls, 0, 'inherited identity getter remains uninvoked');
  assert.equal(engineInputCalls, 1, 'inherited identity cannot reach the Engine builder');
  context.__VEYRA_SHADOW_CONTROLLER_R508__?.destroy();
}
exerciseBootstrapIdentityOwnDataBoundary();

// Start must use the URL APIs captured from own data descriptors during
// bootstrap, not page-replaced globals that may change before the user clicks.
function exerciseUrlConstructorsPinnedAtBootstrap() {
  let client;
  let hostOptions;
  let observedStartContext;
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const browserHostApi = {
    createVeyraBrowserShadowHost(options) {
      hostOptions = options;
      return {
        startShadow(pin) {
          observedStartContext = options.getStartContext(pin);
          return true;
        },
        stop() { return true; },
        getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: false }); },
        tickNow() { return true; }
      };
    }
  };
  const panelApi = {
    mountVeyraStatusPanel({ client: mountedClient }) {
      client = mountedClient;
      return { refresh() { return true; }, destroy() {} };
    }
  };
  class TestAbortController {
    constructor() {
      this.signal = {
        aborted: false,
        addEventListener() {},
        removeEventListener() {}
      };
    }
    abort() { this.signal.aborted = true; }
  }
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController: TestAbortController,
    fetch: async () => { throw new Error('URL constructor pinning fixture must not issue a GET'); },
    performance: { now: () => 1000 },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: {},
    __VEYRA_BROWSER_SHADOW_HOST_R508: browserHostApi,
    __VEYRA_STATUS_PANEL_R508: panelApi,
    __VEYRA_MATCHMAKING_CONTROLLER_R508: MATCHMAKING_API_FIXTURE
  });
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.ok(client, 'the maintained entry mounts a client after capturing its URL APIs');
  assert.strictEqual(hostOptions.URLCtor, URL,
    'the browser host receives the exact URL constructor captured during bootstrap');
  assert.strictEqual(hostOptions.URLSearchParamsCtor, URLSearchParams,
    'the browser host receives the exact URLSearchParams constructor captured during bootstrap');

  vm.runInContext(`
    Object.defineProperty(globalThis, 'URL', {
      configurable: true,
      get() {
        globalThis.__VEYRA_TEST_REPLACED_URL_GETS =
          (globalThis.__VEYRA_TEST_REPLACED_URL_GETS || 0) + 1;
        throw new Error('page URL accessor must not execute after bootstrap');
      }
    });
    Object.defineProperty(globalThis, 'URLSearchParams', {
      configurable: true,
      get() {
        globalThis.__VEYRA_TEST_REPLACED_URL_SEARCH_PARAMS_GETS =
          (globalThis.__VEYRA_TEST_REPLACED_URL_SEARCH_PARAMS_GETS || 0) + 1;
        throw new Error('page URLSearchParams accessor must not execute after bootstrap');
      }
    });
  `, context);
  assert.equal(client.startShadow({ pageUserId: '4401', myBattleSide: 'ally' }), true,
    'explicit Start uses the constructors pinned at bootstrap');
  assert.equal(observedStartContext.matchId, 7001,
    'the pinned constructor parses the exact supported match URL');
  assert.equal(context.__VEYRA_TEST_REPLACED_URL_GETS, undefined,
    'Start never reads the page-replaced URL accessor');
  assert.equal(context.__VEYRA_TEST_REPLACED_URL_SEARCH_PARAMS_GETS, undefined,
    'Start never reads the page-replaced URLSearchParams accessor');
  context.__VEYRA_SHADOW_CONTROLLER_R508__?.destroy();
}
exerciseUrlConstructorsPinnedAtBootstrap();

// History traversal and fragment changes do not necessarily unload a page.
// They still invalidate the current battle-page context, so both running
// controllers must stop before the next state poll observes the changed URL.
function exerciseHistoryNavigationStopsControllers() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const listeners = new Map();
  const locationRef = { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' };
  let running = false;
  let matchmakingRunning = false;
  let stopCalls = 0;
  let matchmakingStartCalls = 0;
  let panelRefreshCalls = 0;
  let panelDestroyCalls = 0;
  let client = null;
  const browserHostApi = {
    createVeyraBrowserShadowHost() {
      return {
        startShadow() { running = true; return true; },
        startUnattendedMatchmaking() {
          matchmakingRunning = true;
          matchmakingStartCalls += 1;
          return true;
        },
        stop() {
          stopCalls += 1;
          const wasRunning = running || matchmakingRunning;
          running = false;
          matchmakingRunning = false;
          return wasRunning;
        },
        getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: running }); },
        tickNow() { return false; }
      };
    }
  };
  const panelApi = {
    mountVeyraStatusPanel({ client: mountedClient }) {
      client = mountedClient;
      return {
        refresh() { panelRefreshCalls += 1; return true; },
        destroy() { panelDestroyCalls += 1; }
      };
    }
  };
  const context = vm.createContext({
    document: documentRef,
    location: locationRef,
    URL,
    URLSearchParams,
    AbortController,
    fetch: async () => { throw new Error('history lifecycle fixture must not issue a state GET'); },
    performance: { now: () => 1000 },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: browserHostApi,
    __VEYRA_STATUS_PANEL_R508: panelApi,
    __VEYRA_MATCHMAKING_CONTROLLER_R508: MATCHMAKING_API_FIXTURE,
    addEventListener(name, callback, options) {
      listeners.set(name, { callback, once: options?.once === true });
    },
    removeEventListener(name, callback) {
      const current = listeners.get(name);
      if (current?.callback === callback) listeners.delete(name);
    }
  });

  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.ok(installed, 'the userscript installs with history lifecycle events available');
  const popstate = listeners.get('popstate');
  const hashchange = listeners.get('hashchange');
  assert.equal(typeof popstate?.callback, 'function',
    'the userscript observes back/forward history traversal');
  assert.equal(typeof hashchange?.callback, 'function',
    'the userscript observes fragment navigation');
  assert.equal(popstate.once, false, 'history guards persist until explicit teardown');
  assert.equal(hashchange.once, false, 'fragment guards persist until explicit teardown');

  assert.equal(client.startShadow({ pageUserId: 'history-test-user', myBattleSide: 'ally' }), true);
  assert.equal(client.startUnattendedMatchmaking(), true);
  assert.equal(running, true);
  assert.equal(matchmakingRunning, true);
  assert.equal(matchmakingStartCalls, 1);

  locationRef.href = 'https://demonicscans.org/pvp_battle.php?match_id=7002';
  let eventPropertyReads = 0;
  const hostileEvent = new Proxy(Object.create(null), {
    get() { eventPropertyReads += 1; throw new Error('history event payload must not be inspected'); },
    ownKeys() { eventPropertyReads += 1; throw new Error('history event keys must not be inspected'); },
    getOwnPropertyDescriptor() {
      eventPropertyReads += 1;
      throw new Error('history event descriptors must not be inspected');
    }
  });
  popstate.callback(hostileEvent);
  assert.equal(eventPropertyReads, 0,
    'the history listener never inspects page-supplied event data');
  assert.equal(stopCalls, 1,
    'back/forward navigation stops the host immediately rather than waiting for the next poll');
  assert.equal(running, false);
  assert.equal(matchmakingRunning, false,
    'a page-context navigation also cancels unattended work bound to the old page');
  assert.equal(panelRefreshCalls, 1,
    'the embedded status panel is refreshed after navigation cancellation');
  assert.strictEqual(listeners.get('popstate'), popstate,
    'history cancellation does not remove the guard needed after a later restart');

  assert.equal(client.startShadow({ pageUserId: 'history-test-user', myBattleSide: 'ally' }), true);
  assert.equal(client.startUnattendedMatchmaking(), true);
  locationRef.href = 'https://demonicscans.org/pvp_battle.php?match_id=7002#details';
  hashchange.callback(Object.freeze({ type: 'hashchange' }));
  assert.equal(stopCalls, 2,
    'fragment navigation also cancels active controllers immediately');
  assert.equal(running, false);
  assert.equal(matchmakingRunning, false);
  assert.equal(panelRefreshCalls, 2);

  assert.equal(installed.destroy(), true, 'explicit userscript teardown succeeds');
  assert.equal(listeners.has('popstate'), false,
    'teardown removes the history listener');
  assert.equal(listeners.has('hashchange'), false,
    'teardown removes the fragment listener');
  assert.equal(listeners.has('pagehide'), false,
    'teardown also removes the existing pagehide guard');
  assert.equal(stopCalls, 3, 'teardown still performs its final full Stop');
  assert.equal(panelDestroyCalls, 1, 'teardown destroys the status panel exactly once');
}
exerciseHistoryNavigationStopsControllers();

// The History API can change the page URL without emitting popstate or
// hashchange. The userscript observes pushState/replaceState, stops both
// controllers only when the URL actually changes, preserves method semantics,
// and restores the prototype on teardown without overwriting later page edits.
function exerciseHistoryApiMutationsStopControllers() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const listeners = new Map();
  const locationRef = { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' };
  const calls = [];
  let running = false;
  let matchmakingRunning = false;
  let stopCalls = 0;
  let panelRefreshCalls = 0;
  let panelDestroyCalls = 0;
  let client = null;

  function HistoryCtor() {}
  const originalPushState = function (state, title, url) {
    calls.push({ method: 'pushState', receiver: this, state, title, url });
    if (url !== undefined && url !== null) locationRef.href = new URL(url, locationRef.href).href;
    return 'push-result';
  };
  const originalReplaceState = function (state, title, url) {
    calls.push({ method: 'replaceState', receiver: this, state, title, url });
    if (url !== undefined && url !== null) locationRef.href = new URL(url, locationRef.href).href;
    return 'replace-result';
  };
  HistoryCtor.prototype.pushState = originalPushState;
  HistoryCtor.prototype.replaceState = originalReplaceState;
  const historyRef = Object.create(HistoryCtor.prototype);

  const browserHostApi = {
    createVeyraBrowserShadowHost() {
      return {
        startShadow() { running = true; return true; },
        startUnattendedMatchmaking() { matchmakingRunning = true; return true; },
        stop() {
          stopCalls += 1;
          const wasRunning = running || matchmakingRunning;
          running = false;
          matchmakingRunning = false;
          return wasRunning;
        },
        getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: running }); },
        tickNow() { return false; }
      };
    }
  };
  const panelApi = {
    mountVeyraStatusPanel({ client: mountedClient }) {
      client = mountedClient;
      return {
        refresh() { panelRefreshCalls += 1; return true; },
        destroy() { panelDestroyCalls += 1; }
      };
    }
  };
  const context = vm.createContext({
    document: documentRef,
    location: locationRef,
    history: historyRef,
    History: HistoryCtor,
    URL,
    URLSearchParams,
    AbortController,
    fetch: async () => { throw new Error('History API fixture must not issue a state GET'); },
    performance: { now: () => 1000 },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: browserHostApi,
    __VEYRA_STATUS_PANEL_R508: panelApi,
    __VEYRA_MATCHMAKING_CONTROLLER_R508: MATCHMAKING_API_FIXTURE,
    addEventListener(name, callback, options) {
      listeners.set(name, { callback, once: options?.once === true });
    },
    removeEventListener(name, callback) {
      const current = listeners.get(name);
      if (current?.callback === callback) listeners.delete(name);
    }
  });

  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.ok(installed, 'the userscript installs with History API support available');
  assert.strictEqual(HistoryCtor.prototype.pushState === originalPushState, false,
    'pushState is wrapped while the userscript is installed');
  assert.strictEqual(HistoryCtor.prototype.replaceState === originalReplaceState, false,
    'replaceState is wrapped while the userscript is installed');

  assert.equal(client.startShadow({ pageUserId: 'history-api-user', myBattleSide: 'ally' }), true);
  assert.equal(client.startUnattendedMatchmaking(), true);
  assert.equal(running, true);
  assert.equal(matchmakingRunning, true);

  const stateOnly = Object.freeze({ routeState: 'same-url' });
  assert.equal(historyRef.pushState(stateOnly, 'state-only'), 'push-result',
    'the wrapper preserves the native method return value');
  assert.equal(stopCalls, 0,
    'a state-only History update with no URL change does not stop the current session');
  assert.equal(calls.length, 1);
  assert.strictEqual(calls[0].receiver, historyRef,
    'the original method receives the original History instance as its receiver');
  assert.strictEqual(calls[0].state, stateOnly,
    'the original method receives the original state object without inspection or cloning');

  const routeState = Object.freeze({ route: 'next-match' });
  assert.equal(historyRef.pushState(routeState, 'next-match', '/pvp_battle.php?match_id=7002'), 'push-result');
  assert.equal(stopCalls, 1,
    'pushState route changes synchronously stop both controllers');
  assert.equal(running, false);
  assert.equal(matchmakingRunning, false);
  assert.equal(panelRefreshCalls, 1);
  assert.strictEqual(calls[1].receiver, historyRef);
  assert.strictEqual(calls[1].state, routeState);
  assert.equal(calls[1].url, '/pvp_battle.php?match_id=7002');

  assert.equal(client.startShadow({ pageUserId: 'history-api-user', myBattleSide: 'ally' }), true);
  assert.equal(client.startUnattendedMatchmaking(), true);
  assert.equal(historyRef.replaceState(Object.freeze({ route: 'replaced' }),
    'replace-match', '/pvp_battle.php?match_id=7003'), 'replace-result');
  assert.equal(stopCalls, 2,
    'replaceState route changes synchronously stop both controllers');
  assert.equal(running, false);
  assert.equal(matchmakingRunning, false);
  assert.equal(panelRefreshCalls, 2);
  assert.equal(calls[2].method, 'replaceState');

  assert.equal(client.startShadow({ pageUserId: 'history-api-user', myBattleSide: 'ally' }), true);
  assert.equal(client.startUnattendedMatchmaking(), true);
  Object.defineProperty(locationRef, 'href', {
    configurable: true,
    get() { throw new Error('page URL became unavailable after installation'); }
  });
  assert.equal(historyRef.pushState(Object.freeze({ route: 'unknown-context' }), 'unknown-context'),
    'push-result');
  assert.equal(stopCalls, 3,
    'a successful History operation stops both controllers when URL comparison becomes unavailable');
  assert.equal(running, false);
  assert.equal(matchmakingRunning, false);
  assert.equal(panelRefreshCalls, 3);

  // Page code may replace a wrapper while the userscript is installed. On
  // teardown, restore the still-owned wrapper but do not clobber that later
  // page change.
  const pageReplacement = function pageReplacement() { return 'page-owned'; };
  HistoryCtor.prototype.pushState = pageReplacement;

  // A page may mutate shared intrinsics after userscript installation. History
  // teardown and install-marker removal must use the captured descriptor APIs,
  // not the mutable Object.prototype.hasOwnProperty helper.
  vm.runInContext(`
    Object.prototype.hasOwnProperty = function () {
      throw new Error('page replaced hasOwnProperty after install');
    };
    Array.prototype.slice = function () {
      throw new Error('page replaced Array.prototype.slice after install');
    };
    Array.prototype.reverse = function () {
      throw new Error('page replaced Array.prototype.reverse after install');
    };
    Array.prototype[Symbol.iterator] = function () {
      throw new Error('page replaced Array.prototype[Symbol.iterator] after install');
    };
  `, context);

  assert.equal(installed.destroy(), true,
    'teardown completes after page code poisons hasOwnProperty');
  assert.strictEqual(HistoryCtor.prototype.pushState, pageReplacement,
    'teardown does not overwrite a page-owned replacement');
  assert.strictEqual(HistoryCtor.prototype.replaceState, originalReplaceState,
    'teardown restores the History method that the userscript still owns');
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER_R508__, undefined,
    'teardown removes the versioned install marker through captured descriptor APIs');
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER__, undefined,
    'teardown removes the stable install marker through captured descriptor APIs');
  assert.equal(body.children.length, 0,
    'teardown removes the userscript mount after page code poisons the array iterator');
  assert.equal(panelDestroyCalls, 1,
    'panel cleanup still completes after page code changes the shared intrinsic');
  assert.equal(stopCalls, 4,
    'explicit teardown still performs its full final Stop after History API observation');
}
exerciseHistoryApiMutationsStopControllers();

// When the second History method cannot be wrapped, roll back the first
// wrapper and keep the read-only userscript install usable.
function exerciseHistoryApiPartialRegistrationRollsBack() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const listeners = new Map();
  const locationRef = { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' };
  function HistoryCtor() {}
  const originalPushState = function () { return 'push'; };
  HistoryCtor.prototype.pushState = originalPushState;
  Object.defineProperty(HistoryCtor.prototype, 'replaceState', {
    configurable: true,
    enumerable: false,
    get() { return 'not-a-method'; }
  });
  const context = vm.createContext({
    document: documentRef,
    location: locationRef,
    history: Object.create(HistoryCtor.prototype),
    History: HistoryCtor,
    URL,
    URLSearchParams,
    AbortController,
    fetch: async () => { throw new Error('History rollback fixture must not issue a state GET'); },
    performance: { now: () => 1000 },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: {
      createVeyraBrowserShadowHost() {
        return {
          stop() { return false; },
          getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: false }); },
          tickNow() { return false; }
        };
      }
    },
    __VEYRA_STATUS_PANEL_R508: {
      mountVeyraStatusPanel() { return { refresh() { return true; }, destroy() {} }; }
    },
    __VEYRA_MATCHMAKING_CONTROLLER_R508: MATCHMAKING_API_FIXTURE,
    addEventListener(name, callback, options) {
      listeners.set(name, { callback, once: options?.once === true });
    },
    removeEventListener(name, callback) {
      const current = listeners.get(name);
      if (current?.callback === callback) listeners.delete(name);
    }
  });
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.ok(context.__VEYRA_SHADOW_CONTROLLER_R508__,
    'a partially unavailable History API hook does not prevent userscript installation');
  assert.strictEqual(HistoryCtor.prototype.pushState, originalPushState,
    'the first wrapper is restored when the second method is not a data function');
  assert.equal(typeof Object.getOwnPropertyDescriptor(
    HistoryCtor.prototype, 'replaceState'
  )?.get, 'function', 'the page-owned replaceState accessor remains unchanged');
  context.__VEYRA_SHADOW_CONTROLLER_R508__.destroy();
}
exerciseHistoryApiPartialRegistrationRollsBack();

// If the page rejects the second history-listener registration, roll back the
// first listener so a partial lifecycle hook is never left installed.
function exerciseHistoryListenerRegistrationFailureRollsBack() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const listeners = new Map();
  const removals = [];
  let stopCalls = 0;
  let panelDestroyCalls = 0;
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController,
    fetch: async () => { throw new Error('registration rollback fixture must not issue a state GET'); },
    performance: { now: () => 1000 },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: {
      createVeyraBrowserShadowHost() {
        return {
          stop() { stopCalls += 1; return false; },
          getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: false }); },
          tickNow() { return false; }
        };
      }
    },
    __VEYRA_STATUS_PANEL_R508: {
      mountVeyraStatusPanel() {
        return { refresh() { return true; }, destroy() { panelDestroyCalls += 1; } };
      }
    },
    __VEYRA_MATCHMAKING_CONTROLLER_R508: MATCHMAKING_API_FIXTURE,
    addEventListener(name, callback, options) {
      if (name === 'hashchange') throw new Error('simulated page listener registration failure');
      listeners.set(name, { callback, once: options?.once === true });
    },
    removeEventListener(name, callback) {
      removals.push(name);
      const current = listeners.get(name);
      if (current?.callback === callback) listeners.delete(name);
    }
  });

  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.ok(installed,
    'a failed optional history hook does not prevent the read-only userscript from installing');
  assert.ok(listeners.has('pagehide'),
    'the existing pagehide safety listener remains installed');
  assert.equal(listeners.has('popstate'), false,
    'the first history listener is removed after the second registration fails');
  assert.equal(listeners.has('hashchange'), false,
    'the failed history listener is not retained');
  assert.deepEqual(removals, ['popstate'],
    'partial registration rollback removes exactly the listener that was installed');

  assert.equal(installed.destroy(), true);
  assert.equal(listeners.size, 0,
    'explicit teardown removes the remaining lifecycle listeners');
  assert.equal(stopCalls, 1,
    'userscript teardown still stops the host after optional history-listener failure');
  assert.equal(panelDestroyCalls, 1);
}
exerciseHistoryListenerRegistrationFailureRollsBack();

// Navigating away (including entering the back-forward cache) stops the
// running shadow session immediately. Returning to the page never auto-starts.
function exercisePagehideStopsShadowSession() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const listeners = new Map();
  let running = false;
  let matchmakingRunning = false;
  let startCalls = 0;
  let matchmakingStartCalls = 0;
  let matchmakingStopCalls = 0;
  let client = null;
  let stopCalls = 0;
  let panelDestroyCalls = 0;
  const browserHostApi = {
    createVeyraBrowserShadowHost() {
      return {
        startShadow() { startCalls += 1; running = true; return true; },
        startUnattendedMatchmaking() {
          matchmakingStartCalls += 1;
          matchmakingRunning = true;
          return true;
        },
        stop() {
          stopCalls += 1;
          const wasRunning = running || matchmakingRunning;
          running = false;
          if (matchmakingRunning) matchmakingStopCalls += 1;
          matchmakingRunning = false;
          return wasRunning;
        },
        getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: running }); },
        tickNow() { return false; }
      };
    }
  };
  const panelApi = {
    mountVeyraStatusPanel({ client: mountedClient }) {
      client = mountedClient;
      return { refresh() { return true; }, destroy() { panelDestroyCalls += 1; } };
    }
  };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController,
    fetch: async () => { throw new Error('page lifecycle fixture must not issue a state GET'); },
    performance: { now: () => 1000 },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: browserHostApi,
    __VEYRA_STATUS_PANEL_R508: panelApi,
    __VEYRA_MATCHMAKING_CONTROLLER_R508: MATCHMAKING_API_FIXTURE,
    addEventListener(name, callback, options) {
      listeners.set(name, { callback, once: options?.once === true });
    },
    removeEventListener(name, callback) {
      const current = listeners.get(name);
      if (current?.callback === callback) listeners.delete(name);
    }
  });
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.ok(installed, 'the userscript installs normally when page lifecycle events are available');
  const pagehide = listeners.get('pagehide');
  assert.equal(typeof pagehide?.callback, 'function', 'the userscript observes pagehide');
  assert.equal(pagehide.once, false, 'the pagehide listener persists across bfcache restores');
  assert.equal(startCalls, 0, 'installation never starts a shadow session implicitly');
  assert.equal(client.startShadow({ pageUserId: 'test-user', myBattleSide: 'ally' }), true,
    'the test starts through the same explicit panel client path');
  assert.equal(startCalls, 1, 'the host starts only after an explicit Start call');
  assert.equal(running, true);
  assert.equal(client.startUnattendedMatchmaking(), true,
    'the separate matchmaking controller can be explicitly started');
  assert.equal(matchmakingRunning, true);
  assert.equal(matchmakingStartCalls, 1);
  assert.equal(listeners.has('pageshow'), false, 'restoration never installs an auto-resume handler');

  const listener = pagehide.callback;
  listener({ persisted: true });
  assert.equal(stopCalls, 1, 'pagehide stops the active Shadow and matchmaking controllers');
  assert.equal(running, false, 'pagehide leaves the browser host stopped');
  assert.equal(matchmakingRunning, false, 'pagehide cancels the unattended controller');
  assert.equal(matchmakingStopCalls, 1);
  assert.equal(startCalls, 1, 'pagehide does not start or resume a session');
  assert.equal(listeners.get('pagehide'), pagehide,
    'the pagehide guard remains installed after the first navigation into the bfcache');

  // Model a bfcache restore followed by a deliberate user restart. There is no
  // pageshow auto-resume, but a second pagehide must still cancel new work.
  assert.equal(client.startShadow({ pageUserId: 'test-user', myBattleSide: 'ally' }), true);
  assert.equal(startCalls, 2);
  assert.equal(client.startUnattendedMatchmaking(), true);
  assert.equal(matchmakingRunning, true);
  assert.equal(matchmakingStartCalls, 2);
  listener({ persisted: false });
  assert.equal(stopCalls, 2, 'a subsequent pagehide also performs a full shutdown');
  assert.equal(running, false);
  assert.equal(matchmakingRunning, false,
    'a matchmaking session started after bfcache restoration cannot leak across navigation');
  assert.equal(matchmakingStopCalls, 2);
  assert.equal(listeners.get('pagehide'), pagehide,
    'the listener remains available until explicit userscript destruction');

  installed.destroy();
  assert.equal(listeners.has('pagehide'), false, 'destroy removes the persistent pagehide listener');
  assert.equal(stopCalls, 3, 'destroy still performs its normal final global Stop');
  assert.equal(panelDestroyCalls, 1, 'normal teardown still destroys the status panel');
}
exercisePagehideStopsShadowSession();

// A document visibility transition stops the foreground-only Shadow poller.
// The event payload is ignored, there is no hidden/visible getter read, and
// returning to the tab never resumes without a fresh explicit Start.
function exerciseVisibilityChangeStopsShadowSession() {
  const body = new Element('body');
  const documentListeners = new Map();
  const pageListeners = new Map();
  const documentRef = {
    body,
    createElement: tag => new Element(tag),
    addEventListener(name, callback) {
      documentListeners.set(name, callback);
    },
    removeEventListener(name, callback) {
      if (documentListeners.get(name) === callback) documentListeners.delete(name);
    }
  };
  let running = false;
  let startCalls = 0;
  let stopCalls = 0;
  let stopShadowCalls = 0;
  let refreshCalls = 0;
  let client = null;
  const browserHostApi = {
    createVeyraBrowserShadowHost() {
      return {
        startShadow() { startCalls += 1; running = true; return true; },
        stopShadow() {
          stopShadowCalls += 1;
          const wasRunning = running;
          running = false;
          return wasRunning;
        },
        stop() { stopCalls += 1; const wasRunning = running; running = false; return wasRunning; },
        getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: running }); },
        tickNow() { return false; }
      };
    }
  };
  const panelApi = {
    mountVeyraStatusPanel({ client: mountedClient }) {
      client = mountedClient;
      return {
        refresh() { refreshCalls += 1; return true; },
        destroy() {}
      };
    }
  };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController,
    fetch: async () => { throw new Error('visibility lifecycle fixture must not issue a state GET'); },
    performance: { now: () => 1000 },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: browserHostApi,
    __VEYRA_STATUS_PANEL_R508: panelApi,
    __VEYRA_MATCHMAKING_CONTROLLER_R508: MATCHMAKING_API_FIXTURE,
    addEventListener(name, callback, options) {
      pageListeners.set(name, { callback, once: options?.once === true });
    },
    removeEventListener(name, callback) {
      const current = pageListeners.get(name);
      if (current?.callback === callback) pageListeners.delete(name);
    }
  });
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  assert.ok(installed, 'the userscript installs normally with document lifecycle events');
  const visibilityChange = documentListeners.get('visibilitychange');
  assert.equal(typeof visibilityChange, 'function',
    'the userscript observes document visibility transitions');
  assert.equal(startCalls, 0, 'installation never starts Shadow implicitly');
  assert.ok(client, 'the panel receives the host client after successful initialization');
  assert.equal(client.startShadow({
    pageUserId: 'visibility-test-user', myBattleSide: 'ally'
  }), true, 'the session starts through the explicit client path');
  assert.equal(running, true, 'the session starts only through explicit Start');
  assert.equal(startCalls, 1);

  let eventTrapCalls = 0;
  const hostileEvent = new Proxy(Object.create(null), {
    get() { eventTrapCalls += 1; throw new Error('event properties must not be inspected'); },
    ownKeys() { eventTrapCalls += 1; throw new Error('event keys must not be inspected'); },
    getOwnPropertyDescriptor() {
      eventTrapCalls += 1;
      throw new Error('event descriptors must not be inspected');
    }
  });
  visibilityChange(hostileEvent);
  assert.equal(stopShadowCalls, 1, 'a visibility transition uses the Shadow-only stop path');
  assert.equal(stopCalls, 0, 'visibility changes do not invoke global Stop');
  assert.equal(running, false, 'the backgrounded session no longer polls');
  assert.equal(startCalls, 1, 'visibility changes never auto-resume a stopped session');
  assert.equal(eventTrapCalls, 0, 'the page-controlled visibility event object is never inspected');
  assert.equal(refreshCalls, 1, 'the status panel refreshes immediately to show the stopped state');

  // A later transition back to the visible tab cannot resume the old session.
  visibilityChange(Object.freeze({ type: 'visibilitychange' }));
  assert.equal(running, false);
  assert.equal(startCalls, 1);
  assert.equal(stopShadowCalls, 2, 'subsequent transitions remain harmless Shadow-only stops');
  assert.equal(stopCalls, 0, 'repeated visibility changes still leave global Stop untouched');

  installed.destroy();
  assert.equal(documentListeners.has('visibilitychange'), false,
    'destroy removes the document visibility listener');
  assert.equal(pageListeners.has('pagehide'), false,
    'destroy also removes the pagehide listener');
  assert.equal(stopCalls, 1, 'destroy still performs its normal final global Stop');
  assert.equal(stopShadowCalls, 2, 'destroy does not add another Shadow-only stop');
}
exerciseVisibilityChangeStopsShadowSession();

// A hostile page cannot execute an accessor when the entry looks up its
// Window lifecycle method. The shadow panel may still initialize, but no
// page-controlled callback is trusted or invoked during bootstrap.
function exerciseLifecycleMethodAccessorBoundary() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  let getterCalls = 0;
  const sandbox = {
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: {
      createVeyraBrowserShadowHost() {
        return {
          startShadow() { return true; }, stop() { return true; },
          getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: false }); },
          tickNow() { return false; }
        };
      }
    },
    __VEYRA_STATUS_PANEL_R508: {
      mountVeyraStatusPanel() { return { refresh() { return true; }, destroy() {} }; }
    },
    __VEYRA_MATCHMAKING_CONTROLLER_R508: MATCHMAKING_API_FIXTURE
  };
  Object.defineProperty(sandbox, 'addEventListener', {
    configurable: true,
    get() { getterCalls += 1; throw new Error('page lifecycle accessor must not execute'); }
  });
  const context = vm.createContext(sandbox);
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.equal(getterCalls, 0, 'the userscript never reads a page-defined lifecycle accessor');
  assert.ok(context.__VEYRA_SHADOW_CONTROLLER_R508__,
    'the optional lifecycle hook does not block the locked shadow panel when unavailable');
  context.__VEYRA_SHADOW_CONTROLLER_R508__.destroy();
}
exerciseLifecycleMethodAccessorBoundary();

// The lifecycle descriptor resolver shares the bootstrap's bounded,
// cycle-safe prototype walk. Even inherited methods beyond the 64-level
// boundary must not be discovered or invoked.
function exerciseLifecycleMethodPrototypeWalkBounded() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const counters = { addCalls: 0, removeCalls: 0 };
  const sandbox = {
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    Reflect: { apply: Reflect.apply },
    AbortController,
    fetch: async () => { throw new Error('bounded lifecycle fixture must not issue a GET'); },
    performance: { now: () => 1000 },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: {
      createVeyraBrowserShadowHost() {
        return {
          startShadow() { return true; },
          stop() { return true; },
          getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: false }); },
          tickNow() { return false; }
        };
      }
    },
    __VEYRA_STATUS_PANEL_R508: {
      mountVeyraStatusPanel() { return { refresh() { return true; }, destroy() {} }; }
    },
    __VEYRA_MATCHMAKING_CONTROLLER_R508: MATCHMAKING_API_FIXTURE,
    __VEYRA_LIFECYCLE_COUNTERS: counters
  };
  const context = vm.createContext(sandbox);
  // Build the chain from inside the VM so the globalThis prototype walk
  // genuinely encounters 70 inherited layers before the event methods.
  vm.runInContext(`
    const originalGlobalPrototype = Object.getPrototypeOf(globalThis);
    let prototype = Object.create(originalGlobalPrototype);
    Object.defineProperties(prototype, {
      addEventListener: {
        value() { globalThis.__VEYRA_LIFECYCLE_COUNTERS.addCalls += 1; }
      },
      removeEventListener: {
        value() { globalThis.__VEYRA_LIFECYCLE_COUNTERS.removeCalls += 1; }
      }
    });
    for (let depth = 0; depth < 70; depth += 1) {
      prototype = Object.create(prototype);
    }
    Object.setPrototypeOf(globalThis, prototype);
  `, context, { timeout: 30000 });
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.ok(context.__VEYRA_SHADOW_CONTROLLER_R508__,
    'bounded lookup does not prevent installation of the safe shadow panel');
  assert.equal(counters.addCalls, 0,
    'lifecycle methods beyond the 64-level descriptor bound are not discovered');
  context.__VEYRA_SHADOW_CONTROLLER_R508__.destroy();
  assert.equal(counters.removeCalls, 0,
    'teardown never invokes a lifecycle method outside the bounded prototype walk');
}
exerciseLifecycleMethodPrototypeWalkBounded();


 
// destroy() removes a still-registered pagehide callback before navigation.
// Retaining and invoking the old callback afterwards must be inert.
function exerciseDestroyBeforePagehideRemovesListener() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const listeners = new Map();
  let client = null;
  let running = false;
  let startCalls = 0;
  let stopCalls = 0;
  let panelDestroyCalls = 0;
  const browserHostApi = {
    createVeyraBrowserShadowHost() {
      return {
        startShadow() { startCalls += 1; running = true; return true; },
        stop() { stopCalls += 1; const wasRunning = running; running = false; return wasRunning; },
        getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: running }); },
        tickNow() { return false; }
      };
    }
  };
  const panelApi = {
    mountVeyraStatusPanel({ client: mountedClient }) {
      client = mountedClient;
      return { refresh() { return true; }, destroy() { panelDestroyCalls += 1; } };
    }
  };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    AbortController,
    fetch: async () => { throw new Error('page teardown fixture must not issue a state GET'); },
    performance: { now: () => 1000 },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: browserHostApi,
    __VEYRA_STATUS_PANEL_R508: panelApi,
    __VEYRA_MATCHMAKING_CONTROLLER_R508: MATCHMAKING_API_FIXTURE,
    addEventListener(name, callback, options) {
      listeners.set(name, { callback, once: options?.once === true });
    },
    removeEventListener(name, callback) {
      const current = listeners.get(name);
      if (current?.callback === callback) listeners.delete(name);
    }
  });
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  const installed = context.__VEYRA_SHADOW_CONTROLLER_R508__;
  const pagehide = listeners.get('pagehide');
  assert.equal(typeof pagehide?.callback, 'function');
  const retainedCallback = pagehide.callback;

  let reflectApplyGetterCalls = 0;
  const reflectApi = vm.runInContext('Reflect', context);
  Object.defineProperty(reflectApi, 'apply', {
    configurable: true,
    get() {
      reflectApplyGetterCalls += 1;
      throw new Error('late Reflect.apply accessor must remain untouched');
    }
  });

  client.startShadow({ pageUserId: 'test-user', myBattleSide: 'ally' });
  assert.equal(startCalls, 1);
  assert.equal(running, true);
  assert.equal(installed.destroy(), true);
  assert.equal(listeners.has('pagehide'), false,
    'destroy removes a still-registered pagehide listener before the event');
  assert.equal(reflectApplyGetterCalls, 0,
    'listener teardown uses the captured Reflect.apply even after page mutation');
  assert.equal(stopCalls, 1);
  assert.equal(running, false);
  assert.equal(panelDestroyCalls, 1);

  retainedCallback({ persisted: true });
  assert.equal(stopCalls, 1,
    'a retained pagehide callback cannot stop the host after controller destruction');
  assert.equal(startCalls, 1, 'teardown never restarts the shadow host');
}
exerciseDestroyBeforePagehideRemovesListener();

// If removeEventListener is accessor-shadowed, do not register pagehide at all,
// even when addEventListener is otherwise callable.
function exerciseRemoveLifecycleMethodAccessorBoundary() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  let getterCalls = 0;
  let addCalls = 0;
  const sandbox = {
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    VEYRA_DECISION_KERNEL_R508: { buildGameClientNativeEngineInput() {} },
    __VEYRA_BROWSER_SHADOW_HOST_R508: {
      createVeyraBrowserShadowHost() {
        return {
          startShadow() { return true; }, stop() { return true; },
          getStatus() { return Object.freeze({ shadowAvailable: true, shadowRunning: false }); },
          tickNow() { return false; }
        };
      }
    },
    __VEYRA_STATUS_PANEL_R508: {
      mountVeyraStatusPanel() { return { refresh() { return true; }, destroy() {} }; }
    },
    __VEYRA_MATCHMAKING_CONTROLLER_R508: MATCHMAKING_API_FIXTURE,
    addEventListener() { addCalls += 1; }
  };
  Object.defineProperty(sandbox, 'removeEventListener', {
    configurable: true,
    get() { getterCalls += 1; throw new Error('page removeEventListener accessor must not execute'); }
  });
  const context = vm.createContext(sandbox);
  const entrySource = fs.readFileSync(path.join(ROOT, 'src/userscript/entry.js'), 'utf8');
  vm.runInContext(entrySource, context, { timeout: 30000 });
  assert.equal(getterCalls, 0, 'the userscript never reads a page-defined removeEventListener accessor');
  assert.equal(addCalls, 0, 'pagehide is disabled unless both safe lifecycle methods are available');
  assert.ok(context.__VEYRA_SHADOW_CONTROLLER_R508__);
  context.__VEYRA_SHADOW_CONTROLLER_R508__.destroy();
}
exerciseRemoveLifecycleMethodAccessorBoundary();

// If the Window refuses the final install-sentinel definition after the
// host, panel timer and pagehide listener are installed, bootstrap must roll
// back every partial resource and leave only a static, redacted failure alert.
function exerciseInstallSentinelRegistrationFailureRollsBack() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const listeners = new Map();
  const clearedIntervals = [];
  const activeIntervals = new Map();
  const testState = { hostStopCalls: 0, panelDestroyCalls: 0, fetchCalls: 0 };
  let pagehideCallback = null;
  let nextInterval = 0;
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL,
    URLSearchParams,
    TextEncoder,
    AbortController,
    performance: { now: () => 1000 },
    fetch: async () => {
      testState.fetchCalls += 1;
      throw new Error('unexpected request during bootstrap rollback');
    },
    setInterval(callback, delay) {
      const handle = ++nextInterval;
      activeIntervals.set(handle, { callback, delay });
      return handle;
    },
    clearInterval(handle) {
      clearedIntervals.push(handle);
      activeIntervals.delete(handle);
    },
    setTimeout: () => ++nextInterval,
    clearTimeout: () => {},
    addEventListener(name, callback, options) {
      listeners.set(name, { callback, once: options?.once === true });
      if (name === 'pagehide') pagehideCallback = callback;
    },
    removeEventListener(name, callback) {
      const current = listeners.get(name);
      if (current?.callback === callback) listeners.delete(name);
    },
    __VEYRA_REGISTRATION_FAILURE_TEST_STATE: testState
  });

  const patchPrelude = [
    '(() => {',
    '  const nativeDefine = Object.defineProperty;',
    '  Object.defineProperty = function(target, key, descriptor) {',
    "    if (target === globalThis && key === '__VEYRA_SHADOW_CONTROLLER_R508__') {",
    "      throw new TypeError('simulated page-global install registration failure');",
    '    }',
    '    const result = Reflect.apply(nativeDefine, Object, [target, key, descriptor]);',
    "    if (target === globalThis && key === '__VEYRA_BROWSER_SHADOW_HOST_R508') {",
    '      const api = descriptor.value;',
    '      const wrapped = Object.freeze({',
    '        ...api,',
    '        createVeyraBrowserShadowHost(options) {',
    '          const host = api.createVeyraBrowserShadowHost(options);',
    '          return Object.freeze({',
    '            getStatus: (...args) => host.getStatus(...args),',
    '            startShadow: (...args) => host.startShadow(...args),',
    '            tickNow: (...args) => host.tickNow(...args),',
    '            stop(...args) {',
    '              globalThis.__VEYRA_REGISTRATION_FAILURE_TEST_STATE.hostStopCalls += 1;',
    '              host.stop(...args);',
    "              throw new Error('PRIVATE_HOST_STOP_FAILURE');",
    '            }',
    '          });',
    '        }',
    '      });',
    '      Reflect.apply(nativeDefine, Object, [target, key, {',
    '        value: wrapped, configurable: true, enumerable: false, writable: false',
    '      }]);',
    '    }',
    "    if (target === globalThis && key === '__VEYRA_STATUS_PANEL_R508') {",
    '      const api = descriptor.value;',
    '      const wrapped = Object.freeze({',
    '        ...api,',
    '        mountVeyraStatusPanel(options) {',
    '          const panel = api.mountVeyraStatusPanel(options);',
    '          return Object.freeze({',
    '            element: panel.element,',
    '            refresh: (...args) => panel.refresh(...args),',
    '            destroy() {',
    '              globalThis.__VEYRA_REGISTRATION_FAILURE_TEST_STATE.panelDestroyCalls += 1;',
    '              panel.destroy();',
    "              throw new Error('PRIVATE_PANEL_DESTROY_FAILURE');",
    '            }',
    '          });',
    '        }',
    '      });',
    '      Reflect.apply(nativeDefine, Object, [target, key, {',
    '        value: wrapped, configurable: true, enumerable: false, writable: false',
    '      }]);',
    '    }',
    '    return result;',
    '  };',
    '})();'
  ].join('\n');
  vm.runInContext(patchPrelude, context);
  vm.runInContext(bundle, context, { timeout: 30000 });

  assert.equal(body.children.length, 1,
    'the failed partial mount is removed and replaced by one static failure alert');
  const fallback = body.children[0];
  assert.equal(fallback.attributes['data-veyra-bootstrap-status'],
    'VEYRA_BOOTSTRAP_INSTALL_REGISTRATION_FAILED');
  const visibleText = fallback.children[0].children.map(child => child.textContent).join(' ');
  assert.match(visibleText, /No game action was taken/);
  assert.equal(visibleText.includes('PRIVATE_HOST_STOP_FAILURE'), false);
  assert.equal(visibleText.includes('PRIVATE_PANEL_DESTROY_FAILURE'), false);
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER_R508__, undefined,
    'a controller is not exposed when its duplicate-install handle could not be registered');
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER__, undefined,
    'a partial stable singleton is removed when alias registration fails');
  assert.equal(testState.hostStopCalls, 1,
    'registration failure attempts Stop even when the host teardown reports an error');
  assert.equal(testState.panelDestroyCalls, 1,
    'registration failure destroys the panel even when its teardown reports an error');
  assert.equal(clearedIntervals.length, 1,
    'panel destruction clears its live status refresh timer');
  assert.equal(activeIntervals.size, 0,
    'no panel refresh callback is left scheduled after rollback');
  assert.equal(listeners.has('pagehide'), false,
    'registration failure removes the already-installed pagehide listener');
  assert.equal(testState.fetchCalls, 0,
    'bootstrap rollback sends no state request or action request');
  assert.equal(typeof pagehideCallback, 'function',
    'the failure was injected after the pagehide listener was registered');
  pagehideCallback({ persisted: true });
  assert.equal(testState.hostStopCalls, 1,
    'a retained pagehide callback is inert after the failed installation is destroyed');
}
exerciseInstallSentinelRegistrationFailureRollsBack();

for (const testCase of invalidContexts) exerciseInvalidStart(testCase);



function exerciseLegacyInstallMarkerBlocksDuplicateRuntime() {
  for (const marker of [
    '__VEYRA_SHADOW_CONTROLLER_R508__',
    '__VEYRA_SHADOW_CONTROLLER__'
  ]) {
    const body = new Element('body');
    const documentRef = { body, createElement: tag => new Element(tag) };
    const sandbox = {
      document: documentRef,
      location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
      URL, URLSearchParams, TextEncoder, AbortController,
      performance: { now: () => 1000 },
      fetch: async () => { throw new Error('duplicate-install fixture must not issue a state GET'); },
      setInterval: () => 1, clearInterval: () => {},
      setTimeout: () => 1, clearTimeout: () => {},
      __VEYRA_UPGRADE_COUNTS: { destroyGetter: 0 }
    };
    const context = vm.createContext(sandbox);
    vm.runInContext([
      'const prior = {};',
      'Object.defineProperty(prior, "destroy", {',
      '  get() {',
      '    globalThis.__VEYRA_UPGRADE_COUNTS.destroyGetter += 1;',
      '    throw new Error("page-owned prior destroy getter must not execute");',
      '  }',
      '});',
      'Object.defineProperty(globalThis, ' + JSON.stringify(marker) + ', {',
      '  value: prior, configurable: true, enumerable: false, writable: false',
      '});'
    ].join('\n'), context);
    const previous = context[marker];
    vm.runInContext(bundle, context, { timeout: 30000 });
    assert.equal(context.__VEYRA_UPGRADE_COUNTS.destroyGetter, 0,
      marker + ': duplicate detection never reads or calls a page-owned destroy property');
    assert.strictEqual(context[marker], previous,
      marker + ': the existing controller marker is preserved untouched');
    assert.equal(context.__VEYRA_SHADOW_CONTROLLER__,
      marker === '__VEYRA_SHADOW_CONTROLLER__' ? previous : undefined,
      marker + ': the stable marker is preserved only when it was the pre-existing marker');
    assert.equal(context.__VEYRA_SHADOW_CONTROLLER_R508__,
      marker === '__VEYRA_SHADOW_CONTROLLER_R508__' ? previous : undefined,
      marker + ': the compatibility alias is preserved only when it was the pre-existing marker');
    assert.equal(body.children.length, 0,
      marker + ': the blocked duplicate does not create a second panel or poller');
  }
}
exerciseLegacyInstallMarkerBlocksDuplicateRuntime();

function exerciseStableSingletonIsIdempotentAndReleasable() {
  const body = new Element('body');
  const documentRef = { body, createElement: tag => new Element(tag) };
  const context = vm.createContext({
    document: documentRef,
    location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
    URL, URLSearchParams, TextEncoder, AbortController,
    performance: { now: () => 1000 },
    fetch: async () => { throw new Error('singleton fixture must not issue a state GET'); },
    setInterval: () => 1, clearInterval: () => {},
    setTimeout: () => 1, clearTimeout: () => {}
  });
  vm.runInContext(bundle, context, { timeout: 30000 });
  const installed = context.__VEYRA_SHADOW_CONTROLLER__;
  assert.ok(installed, 'the stable marker is registered for the active controller');
  assert.strictEqual(installed, context.__VEYRA_SHADOW_CONTROLLER_R508__,
    'the stable marker and R508 compatibility alias identify the same controller');
  assert.equal(installed.version, '0.0.0-r508-shadow',
    'the controller exposes its install version');
  assert.equal(body.children.length, 1);

  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.strictEqual(context.__VEYRA_SHADOW_CONTROLLER__, installed,
    're-evaluating the same artifact preserves its existing controller');
  assert.equal(body.children.length, 1,
    're-evaluating the artifact cannot create a second panel or poller');

  assert.equal(installed.destroy(), true, 'explicit teardown succeeds');
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER__, undefined,
    'teardown releases the stable singleton');
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER_R508__, undefined,
    'teardown releases the version-specific compatibility alias');
  assert.equal(body.children.length, 0);

  vm.runInContext(bundle, context, { timeout: 30000 });
  assert.ok(context.__VEYRA_SHADOW_CONTROLLER__,
    'a clean explicit teardown permits a later deliberate installation');
  assert.equal(body.children.length, 1);
  assert.equal(context.__VEYRA_SHADOW_CONTROLLER__.destroy(), true);
}
exerciseStableSingletonIsIdempotentAndReleasable();

function exerciseUserscriptUpgradeAfterNavigationUsesFreshRealm() {
  function createPage() {
    const body = new Element('body');
    const documentRef = { body, createElement: tag => new Element(tag) };
    const context = vm.createContext({
      document: documentRef,
      location: { href: 'https://demonicscans.org/pvp_battle.php?match_id=7001' },
      URL, URLSearchParams, TextEncoder, AbortController,
      performance: { now: () => 1000 },
      fetch: async () => { throw new Error('upgrade fixture must not issue a state GET'); },
      setInterval: () => 1, clearInterval: () => {},
      setTimeout: () => 1, clearTimeout: () => {}
    });
    return { body, context };
  }

  const oldPage = createPage();
  vm.runInContext(bundle, oldPage.context, { timeout: 30000 });
  assert.equal(oldPage.context.__VEYRA_SHADOW_CONTROLLER__?.version, '0.0.0-r508-shadow',
    'the original artifact installs in its own page realm');

  // A userscript source update is observed on a new document navigation.
  // Use a future version marker/label to model the next published artifact;
  // the new page has a fresh global and cannot inherit the retired realm's
  // in-memory panel, timer or host references.
  const nextBundle = replaceOnceForUpgrade(
    bundle,
    "const VERSIONED_INSTALL_KEY = '__VEYRA_SHADOW_CONTROLLER_R508__';",
    "const VERSIONED_INSTALL_KEY = '__VEYRA_SHADOW_CONTROLLER_R509__';"
  ).replace(
    "const INSTALL_VERSION = '0.0.0-r508-shadow';",
    "const INSTALL_VERSION = '0.0.0-r509-shadow';"
  );
  const newPage = createPage();
  vm.runInContext(nextBundle, newPage.context, { timeout: 30000 });
  const upgraded = newPage.context.__VEYRA_SHADOW_CONTROLLER__;
  assert.ok(upgraded, 'the new artifact installs after navigation');
  assert.equal(upgraded.version, '0.0.0-r509-shadow',
    'the new page exposes the new install version');
  assert.strictEqual(upgraded, newPage.context.__VEYRA_SHADOW_CONTROLLER_R509__,
    'the new artifact publishes its own compatibility alias');
  assert.equal(newPage.context.__VEYRA_SHADOW_CONTROLLER_R508__, undefined,
    'the fresh realm does not retain the previous version alias');
  assert.equal(newPage.body.children.length, 1,
    'the upgraded artifact mounts exactly one panel in the new realm');
  upgraded.destroy();
  oldPage.context.__VEYRA_SHADOW_CONTROLLER__?.destroy();
}
function replaceOnceForUpgrade(source, needle, replacement) {
  const index = source.indexOf(needle);
  assert.notEqual(index, -1, 'the simulated release marker must exist');
  return source.slice(0, index) + replacement + source.slice(index + needle.length);
}
exerciseUserscriptUpgradeAfterNavigationUsesFreshRealm();

process.stdout.write(
  'Installed userscript page-context boundary passed (' + invalidContexts.length
    + ' URL fail-closed cases + 6 getter-safety cases)\n');
