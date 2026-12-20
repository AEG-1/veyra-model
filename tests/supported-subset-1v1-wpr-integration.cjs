'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const SelfPlay = require('../training/pipeline/engine_selfplay_runner.js');
const { createR173LegalActionsProvider } = require('../scripts/candidate_coverage_bridge.js');

const offlineProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const featureProvider = SelfPlay.resolveRegisteredRolloutFeatureProvider('veyra-public-state-win-features');

assert.ok(featureProvider, 'the maintained public-state WPR feature provider must be registered');

const featureProviderIdentity = {
  schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
  id: featureProvider.id,
  version: featureProvider.version,
  configSha256: featureProvider.configSha256,
  sourceSha256: featureProvider.sourceSha256
};

function makePaladin(id, side, hp, attackCore) {
  return api.effects.makeCombatant({
    id,
    side,
    class: 'Paladin',
    position: 1,
    hp,
    maxHP: 100,
    shield: 0,
    tokens: 40,
    tokensMax: 40,
    advancedResourceName: 'Oath',
    resource: 0,
    resourceMax: 100,
    armorPenBuff: 0,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    attackCore,
    attackEquipment: 0,
    petAttackContribution: 0,
    defenseCore: 35,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0,
    stunTurns: 0,
    poisonTurns: 0,
    oathShieldCooldown: 0,
    miracleThreadHealCut: 0
  });
}

function makePolicy(id) {
  const version = '1.0.0';
  const configSha256 = Learning.digest({
    id,
    version,
    selection: 'first_structural_candidate'
  });
  return Object.freeze({
    id,
    version,
    configSha256,
    selectAction(input) {
      if (input?.schema !== 'r266_actor_observable_selector_input_v1'
          || !Array.isArray(input.candidates) || input.candidates.length === 0) {
        throw new TypeError('1v1 diagnostic policy requires a nonempty actor-observable candidate set');
      }
      return input.candidates[0].handle;
    }
  });
}

const scenarios = [];
const scenarioBindings = Object.create(null);
for (let index = 0; index < 10; index += 1) {
  const scenarioId = 'supported-subset-1v1-wpr-' + String(index + 1).padStart(2, '0');
  const seed = 56001 + index;
  const initialStateCluster = Learning.digest({
    schema: 'veyra.supported_subset_1v1_wpr_root.v1',
    scenarioId,
    seed
  });
  const ally = makePaladin('ally-paladin', 'ally', 100, 400);
  const enemy = makePaladin('enemy-paladin', 'enemy', 52 + index * 3, 400);
  const initialState = [ally, enemy];
  const manifests = [
    offlineProvider.actorLoadoutManifestFactory({
      actorId: ally.id,
      className: 'Paladin',
      side: 'ally',
      mode: '1v1',
      scenarioId,
      initialStateCluster,
      seed,
      skillNames: ['Judgment Bash'],
      assumption: 'Tier-1 synthetic 1v1 Paladin loadout; not an authenticated live inventory'
    }),
    offlineProvider.actorLoadoutManifestFactory({
      actorId: enemy.id,
      className: 'Paladin',
      side: 'enemy',
      mode: '1v1',
      scenarioId,
      initialStateCluster,
      seed,
      skillNames: ['Judgment Bash'],
      assumption: 'Tier-1 synthetic 1v1 Paladin loadout; not an authenticated live inventory'
    })
  ];

  scenarioBindings[scenarioId] = {
    scenarioId,
    initialStateCluster,
    seed,
    mode: '1v1',
    sideOrder: ['ally', 'enemy'],
    initialCycleEligibleActorIds: [ally.id, enemy.id],
    offlineActorLoadoutManifests: manifests
  };

  const sourceMatchStartedAtMs = 1000000 + index * 1000;
  scenarios.push({
    scenarioId,
    sourceMatchId: 'synthetic-only:' + scenarioId,
    sourceMatchStartedAtMs,
    sourceMatchFinalAtMs: sourceMatchStartedAtMs + 100,
    scenarioStartedAtMs: sourceMatchStartedAtMs + 10,
    randomSeed: seed,
    initialStateCluster,
    initialActorId: ally.id,
    initiativeOrder: [ally.id, enemy.id],
    syntheticOnly: true,
    initialState
  });
}

const legalActionsProvider = createR173LegalActionsProvider({
  runtimeApi: api,
  offlineProvider,
  scenarioBindings
});

// Confirm both seats have the same exact 1v1 candidate domain before any
// self-play. The Tier-1 manifest remains explicitly non-authenticated and
// cannot qualify a legal-candidate or action-selection domain.
for (const actorId of ['ally-paladin', 'enemy-paladin']) {
  const root = scenarios[0];
  const candidateSet = legalActionsProvider(root.initialState, actorId, {
    scenarioId: root.scenarioId,
    phase: 'counterfactual_root_preflight'
  });
  assert.equal(candidateSet.complete, true);
  assert.equal(candidateSet.coverage.actionSetCompleteness, 'complete');
  assert.deepEqual(candidateSet.coverage.skillNames, ['Judgment Bash']);
  assert.equal(candidateSet.actions.length, 1);
  assert.equal(candidateSet.coverage.trainingEligible, false);
  assert.equal(candidateSet.coverage.candidateAudit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.equal(candidateSet.coverage.candidateAudit.actorLoadoutAuthenticated, false);
  assert.equal(candidateSet.coverage.candidateAudit.backendLegalityAuthenticated, false);
}

const policyA = makePolicy('supported-subset-1v1-wpr-policy-a');
const policyB = makePolicy('supported-subset-1v1-wpr-policy-b');
const tournament = SelfPlay.runSelfPlayTournament({
  scenarios,
  policies: { A: policyA, B: policyB },
  legalActionsProvider,
  legalActionProviderId: offlineProvider.providerId,
  legalActionProviderConfigHash: offlineProvider.providerConfigSha256,
  rolloutFeatureProvider: featureProvider.provider,
  rolloutFeatureProviderIdentity: featureProviderIdentity,
  maxPlies: 80,
  maxPairs: scenarios.length
});

assert.equal(tournament.pairs.length, scenarios.length,
  'all ten independent 1v1 roots must complete both seat-swapped games; blocked='
    + JSON.stringify(tournament.blockedMatches.slice(0, 10)));
assert.equal(tournament.blockedMatches.length, 0,
  'the supported Judgment Bash subset must not be blocked by an unrelated 5v5 assumption');
assert.equal(tournament.metadata.qualification.simulatorRelativeOnly, true);
assert.equal(tournament.metadata.qualification.liveServerParityAuthenticated, false);
assert.equal(tournament.metadata.qualification.completeRulesetCoverageAuthenticated, false);

const policyKey = policy => policy.id + '@' + policy.version + ':' + policy.configSha256;
const policyARollouts = tournament.rolloutsByPolicy[policyKey(policyA)] || [];
assert.ok(policyARollouts.length >= 20,
  'ten roots and two seat assignments must produce the WPR trainer minimum of twenty rollouts');
assert.equal(new Set(policyARollouts.map(row => row.initialStateCluster)).size, 10,
  'the WPR fit must retain ten independent root clusters');
assert.ok(policyARollouts.some(row => row.outcome === 'ally'));
assert.ok(policyARollouts.some(row => row.outcome === 'enemy'));
assert.ok(policyARollouts.every(row => row.rootProvenanceStatus === 'unverified_legacy_caller_scenario'),
  'synthetic fixture rollouts must not be relabelled as source-generated R557 roots');
assert.ok(policyARollouts.every(row => row.features.self_unit_count === 1
  && row.features.opponent_unit_count === 1),
  'the registered public-state WPR provider must preserve the balanced 1v1 feature shape');
assert.ok(policyARollouts.every(row =>
  row.rolloutFeatureProviderIdentity.id === 'veyra-public-state-win-features'));

const model = Learning.trainWpr({
  rollouts: policyARollouts,
  featureNames: featureProvider.featureNames,
  policyId: policyA.id,
  policyVersion: policyA.version,
  policyConfigSha256: policyA.configSha256
});
assert.equal(Learning.validateWprModel(model), true);
assert.equal(model.policyId, policyA.id);
assert.equal(model.policyConfigSha256, policyA.configSha256);
assert.equal(model.trainingInitialStateClusters.length, 10);
assert.equal(model.trainingDecisiveInitialStateClusterCount, 10);
assert.ok(model.trainingOutcomeCounts.policySideWins > 0);
assert.ok(model.trainingOutcomeCounts.opponentSideWins > 0);
for (const row of policyARollouts) {
  const probability = Learning.predictWpr(model, row.features);
  assert.ok(Number.isFinite(probability) && probability >= 0 && probability <= 1);
}


function assertSeatSwappedRolloutBindings(rows, policyRole) {
  const pairById = new Map(tournament.pairs.map(result => [result.pair.pairId, result]));
  const gameCoverage = new Map();
  const seenDecisionStates = new Set();
  for (const row of rows) {
    assert.ok(Number.isSafeInteger(row.pairGameIndex) && (row.pairGameIndex === 0 || row.pairGameIndex === 1),
      'every WPR observation must identify its exact seat-swapped game');
    assert.match(row.decisionStateSha256, /^[a-f0-9]{64}$/);
    assert.ok(Number.isSafeInteger(row.decisionPly) && row.decisionPly >= -1 && row.decisionPly < 80);
    const pairResult = pairById.get(row.pairId);
    assert.ok(pairResult, 'every WPR observation must bind a completed pair');
    const terminal = pairResult.results[row.pairGameIndex];
    const game = pairResult.games[row.pairGameIndex];
    assert.ok(terminal, 'the indexed seat-swapped game must have a terminal receipt');
    assert.ok(game && Number.isSafeInteger(game.actionCount)
      && game.actionCount >= 0 && game.actionCount <= 80,
    'the indexed game must retain its exact bounded terminal action count');
    if (row.decisionPly === -1) {
      assert.equal(row.decisionSource, 'initial_state_root_fallback',
        'a no-decision game must identify its root-only WPR fallback');
    } else {
      assert.equal(row.decisionSource, 'actual_decision',
        'a nonnegative WPR ply must identify an actual policy decision');
      assert.ok(row.decisionPly < game.actionCount,
        'the WPR decision must occur before its exact seat-swapped game terminates');
    }
    const expectedOutcome = terminal.winner === 'draw' ? 'draw'
      : policyRole === 'A' ? terminal.winner === 'A' ? 'ally' : 'enemy'
        : terminal.winner === 'B' ? 'ally' : 'enemy';
    assert.equal(row.outcome, expectedOutcome,
      'the WPR outcome must match this policy role in the indexed game');
    assert.equal(row.terminalStateSha256, terminal.terminalStateSha256,
      'the WPR row must bind the exact terminal state for its indexed game');
    const decisionKey = row.pairId + '::' + row.pairGameIndex + '::' + row.decisionStateSha256;
    assert.equal(seenDecisionStates.has(decisionKey), false,
      'a game may contribute a decision state only once after state deduplication');
    seenDecisionStates.add(decisionKey);
    let coverage = gameCoverage.get(row.pairId);
    if (!coverage) {
      coverage = new Set();
      gameCoverage.set(row.pairId, coverage);
    }
    coverage.add(row.pairGameIndex);
  }
  assert.equal(gameCoverage.size, tournament.pairs.length,
    'each completed pair must contribute WPR rows');
  for (const [pairId, coverage] of gameCoverage) {
    assert.deepEqual([...coverage].sort(), [0, 1],
      'each completed pair must preserve WPR observations from both seat-swapped games: ' + pairId);
  }
}
assertSeatSwappedRolloutBindings(policyARollouts, 'A');

const policyBRollouts = tournament.rolloutsByPolicy[policyKey(policyB)] || [];
assert.ok(policyBRollouts.length >= 20,
  'the second policy must independently meet the WPR decisive-rollout floor');
assert.equal(new Set(policyBRollouts.map(row => row.initialStateCluster)).size, 10,
  'the second policy fit must retain ten independent roots, not count seat swaps as new roots');
assert.ok(policyBRollouts.some(row => row.outcome === 'ally'));
assert.ok(policyBRollouts.some(row => row.outcome === 'enemy'));
assert.ok(policyBRollouts.every(row => row.policyId === policyB.id
  && row.policyConfigSha256 === policyB.configSha256),
'second-policy rollouts must retain their exact policy identity/configuration');

assertSeatSwappedRolloutBindings(policyBRollouts, 'B');

const secondModel = Learning.trainWpr({
  rollouts: policyBRollouts,
  featureNames: featureProvider.featureNames,
  policyId: policyB.id,
  policyVersion: policyB.version,
  policyConfigSha256: policyB.configSha256
});
assert.equal(Learning.validateWprModel(secondModel), true);
assert.equal(secondModel.policyId, policyB.id);
assert.equal(secondModel.policyConfigSha256, policyB.configSha256);
assert.equal(secondModel.trainingInitialStateClusters.length, 10);
assert.notEqual(secondModel.modelSha256, model.modelSha256,
  'policy-specific identity must remain bound into distinct WPR model digests');
for (const row of policyBRollouts) {
  const probability = Learning.predictWpr(secondModel, row.features);
  assert.ok(Number.isFinite(probability) && probability >= 0 && probability <= 1);
}

// Do not evaluate either model on its training rows. This contract proves only
// the synthetic 1v1 candidate -> Engine self-play -> public WPR feature -> fit
// path; it is not source-backed R509 coverage, calibration or qualification.
console.log('Supported-subset 1v1 candidate/self-play/WPR integration passed (synthetic Tier-1 diagnostic only).');
