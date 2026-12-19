'use strict';

// 5v5 mixed-class simulator training run: Engine self-play -> public-state WPR
// features -> cluster-split train/holdout -> trainWpr -> holdout evaluation ->
// model file.
//
// Classes and skills come from training/coverage/playable_5v5.json (the skills
// scripts/coverage_matrix.js found playable in 5v5). Ultimates, Heal/Revive and
// other support skills are not covered yet. The model is simulator-only; it
// makes no claim about live-server parity.
//
// Usage: node scripts/train_wpr_5v5_model.js [--roots N] [--out DIR] [--seed N]
// (~2s per root; run `npm run build:refresh` first.)

const fs = require('node:fs');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const ROOT = path.resolve(__dirname, '..');
const api = require(path.join(ROOT, 'dist/veyra-headless-runtime-r508.cjs'));
const Learning = require(path.join(ROOT, 'training/pipeline/engine_selfplay_learning.js'));
const SelfPlay = require(path.join(ROOT, 'training/pipeline/engine_selfplay_runner.js'));
const PLAYABLE = require(path.join(ROOT, 'training/coverage/playable_5v5.json'));
const { createR173LegalActionsProvider } = require(path.join(ROOT, 'scripts/candidate_coverage_bridge.js'));

function parseArgs(argv) {
  const options = { roots: 200, out: path.join(ROOT, 'training/models/wpr-5v5-mixed'), seed: 71000 };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === '--roots') { options.roots = Number(value); i += 1; }
    else if (key === '--out') { options.out = path.resolve(value); i += 1; }
    else if (key === '--seed') { options.seed = Number(value); i += 1; }
    else throw new Error(`Unknown argument: ${key}`);
  }
  if (!Number.isInteger(options.roots) || options.roots < 30) throw new Error('--roots must be an integer >= 30');
  if (!Number.isInteger(options.seed)) throw new Error('--seed must be an integer');
  return options;
}

// Deterministic generator so a given --seed always yields the same roots.
function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePolicy(id, salt) {
  const version = '1.0.0';
  const configSha256 = Learning.digest({ id, version, selection: 'hash_pseudo_random_structural_candidate', salt });
  return Object.freeze({
    id, version, configSha256,
    selectAction(input) {
      if (input?.schema !== 'r266_actor_observable_selector_input_v1'
          || !Array.isArray(input.candidates) || input.candidates.length === 0) {
        throw new TypeError('policy requires a nonempty actor-observable candidate set');
      }
      const h = Learning.digest({ salt, handles: input.candidates.map(c => c.handle) });
      return input.candidates[parseInt(h.slice(0, 8), 16) % input.candidates.length].handle;
    }
  });
}

function round(value, digits = 6) {
  return Number.isFinite(value) ? Number(value.toFixed(digits)) : null;
}

function binaryMetrics(pairs) {
  // pairs: [{ p, y }] with y in {0,1}
  const n = pairs.length;
  const eps = 1e-12;
  const base = pairs.reduce((s, r) => s + r.y, 0) / n;
  const brier = pairs.reduce((s, r) => s + (r.p - r.y) ** 2, 0) / n;
  const logLoss = pairs.reduce((s, r) =>
    s - (r.y * Math.log(Math.max(r.p, eps)) + (1 - r.y) * Math.log(Math.max(1 - r.p, eps))), 0) / n;
  const brierRef = pairs.reduce((s, r) => s + (base - r.y) ** 2, 0) / n;
  const logLossRef = pairs.reduce((s, r) =>
    s - (r.y * Math.log(Math.max(base, eps)) + (1 - r.y) * Math.log(Math.max(1 - base, eps))), 0) / n;
  const pos = pairs.filter(r => r.y === 1);
  const neg = pairs.filter(r => r.y === 0);
  let auc = null;
  if (pos.length && neg.length) {
    let wins = 0;
    for (const a of pos) for (const b of neg) wins += a.p > b.p ? 1 : a.p === b.p ? 0.5 : 0;
    auc = wins / (pos.length * neg.length);
  }
  const accuracy = pairs.filter(r => (r.p >= 0.5 ? 1 : 0) === r.y).length / n;
  return {
    n, prevalence: round(base), brier: round(brier),
    brierSkill: brierRef > 0 ? round(1 - brier / brierRef) : null,
    logLoss: round(logLoss),
    logLossSkill: logLossRef > 0 ? round(1 - logLoss / logLossRef) : null,
    auc: round(auc), accuracy: round(accuracy)
  };
}

function makeUnit(cls, id, side, position, hp, attackCore) {
  return api.effects.makeCombatant({
    id, side, class: cls, position, hp, maxHP: 100, shield: 0,
    tokens: 100, tokensMax: 100, advancedResourceName: PLAYABLE[cls].resourceName, resource: 0, resourceMax: 100,
    armorPenBuff: 0, critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance: 0, attackCore, attackEquipment: 0,
    petAttackContribution: 0, defenseCore: 35, defenseEquipment: 0, petDefenseContribution: 0,
    petDefenseRaw: 0, stunTurns: 0, poisonTurns: 0, oathShieldCooldown: 0, miracleThreadHealCut: 0
  });
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const rng = makeRng(options.seed);
  const classes = Object.keys(PLAYABLE);
  const offlineProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
  const featureProvider = SelfPlay.resolveRegisteredRolloutFeatureProvider('veyra-public-state-win-features');
  if (!featureProvider) throw new Error('the registered public-state WPR feature provider is missing');
  const featureProviderIdentity = {
    schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
    id: featureProvider.id, version: featureProvider.version,
    configSha256: featureProvider.configSha256, sourceSha256: featureProvider.sourceSha256
  };

  const scenarios = [];
  const scenarioBindings = Object.create(null);
  const classCounts = {};
  for (let index = 0; index < options.roots; index += 1) {
    const scenarioId = 'wpr-5v5-mixed-' + String(index + 1).padStart(4, '0');
    const seed = options.seed + index;
    const initialStateCluster = Learning.digest({ schema: 'veyra.wpr_5v5_mixed_root.v1', scenarioId, seed });
    const units = [];
    for (const side of ['ally', 'enemy']) {
      for (let position = 1; position <= 5; position += 1) {
        const cls = classes[Math.floor(rng() * classes.length)];
        classCounts[cls] = (classCounts[cls] || 0) + 1;
        const hp = side === 'ally' ? 55 + Math.floor(rng() * 46) : 40 + Math.floor(rng() * 71);
        units.push(makeUnit(cls, `${side}-${position}`, side, position, hp, 300 + Math.floor(rng() * 201)));
      }
    }
    const manifests = units.map(u => offlineProvider.actorLoadoutManifestFactory({
      actorId: u.id, className: u.class, side: u.side, mode: '5v5', scenarioId,
      initialStateCluster, seed, skillNames: PLAYABLE[u.class].skills,
      assumption: 'Synthetic 5v5 mixed-class loadout from the coverage matrix; not an authenticated live inventory'
    }));
    const order = [];
    for (let position = 1; position <= 5; position += 1) order.push(`ally-${position}`, `enemy-${position}`);
    scenarioBindings[scenarioId] = {
      scenarioId, initialStateCluster, seed, mode: '5v5', sideOrder: ['ally', 'enemy'],
      initialCycleEligibleActorIds: order, positionField: 'position', offlineActorLoadoutManifests: manifests
    };
    const startedAt = 1000000 + index * 1000;
    scenarios.push({
      scenarioId, sourceMatchId: 'synthetic-only:' + scenarioId,
      sourceMatchStartedAtMs: startedAt, sourceMatchFinalAtMs: startedAt + 100,
      scenarioStartedAtMs: startedAt + 10, randomSeed: seed, initialStateCluster,
      initialActorId: 'ally-1', initiativeOrder: order, syntheticOnly: true, initialState: units
    });
  }

  const legalActionsProvider = createR173LegalActionsProvider({
    runtimeApi: api, offlineProvider, scenarioBindings
  });
  const policy = makePolicy('wpr-5v5-mixed-policy', 'A');
  const opponent = makePolicy('wpr-5v5-mixed-opponent', 'B');
  const started = Date.now();
  const tournament = SelfPlay.runSelfPlayTournament({
    scenarios, policies: { A: policy, B: opponent }, legalActionsProvider,
    legalActionProviderId: offlineProvider.providerId,
    legalActionProviderConfigHash: offlineProvider.providerConfigSha256,
    rolloutFeatureProvider: featureProvider.provider,
    rolloutFeatureProviderIdentity: featureProviderIdentity,
    maxPlies: 200, maxPairs: scenarios.length
  });
  const selfPlaySeconds = (Date.now() - started) / 1000;

  const key = `${policy.id}@${policy.version}:${policy.configSha256}`;
  const rollouts = tournament.rolloutsByPolicy[key] || [];
  const split = Learning.splitByInitialStateCluster(rollouts, 0.2, 'veyra-wpr-5v5-mixed-holdout-v1');
  const model = Learning.trainWpr({
    rollouts: split.train, featureNames: featureProvider.featureNames,
    policyId: policy.id, policyVersion: policy.version, policyConfigSha256: policy.configSha256
  });
  Learning.validateWprModel(model);
  const decisive = row => row.outcome === 'ally' || row.outcome === 'enemy';
  const pairsOf = rows => rows.filter(decisive)
    .map(row => ({ p: Learning.predictWpr(model, row.features), y: row.outcome === 'ally' ? 1 : 0 }));
  const holdoutPairs = pairsOf(split.holdout);
  if (!holdoutPairs.length) throw new Error('holdout contains no decisive rollouts');
  const blockedReasons = {};
  for (const b of tournament.blockedMatches) {
    const k = String(b.code || b.reason || b.error || 'unknown').slice(0, 100);
    blockedReasons[k] = (blockedReasons[k] || 0) + 1;
  }
  const metrics = {
    schema: 'veyra.wpr_training_run.v1',
    scope: '5v5 mixed-class, coverage-matrix-playable skills, Engine simulator only',
    liveServerParityAuthenticated: false,
    roots: options.roots, seed: options.seed,
    classUnitCounts: classCounts,
    seatSwappedPairs: tournament.pairs.length,
    blockedMatches: tournament.blockedMatches.length, blockedReasons,
    rollouts: { total: rollouts.length, decisive: rollouts.filter(decisive).length,
      train: split.train.length, holdout: split.holdout.length },
    clusters: { train: split.trainClusters.length, holdout: split.holdoutClusters.length },
    selfPlaySeconds: round(selfPlaySeconds, 1),
    modelSha256: model.modelSha256,
    train: binaryMetrics(pairsOf(split.train)),
    holdout: binaryMetrics(holdoutPairs)
  };
  fs.mkdirSync(options.out, { recursive: true });
  fs.writeFileSync(path.join(options.out, 'model.json'), JSON.stringify(model, null, 2) + '\n');
  fs.writeFileSync(path.join(options.out, 'metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
  process.stdout.write(JSON.stringify(metrics, null, 2) + '\n');
  process.stdout.write(`Wrote ${path.relative(ROOT, path.join(options.out, 'model.json'))}\n`);
}

main();
