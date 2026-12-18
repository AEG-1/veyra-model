'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const Effects = __require("src/core/effects.js");
const Random = __require("src/core/random_triggers.js");
const SkillRules = __require("src/core/skill_rules.js");
let counterfactualModule = null;
const Learning = __require("training/pipeline/engine_selfplay_learning.js");
const SeedManifest = __require("data/plan07_simulator_root_seed_manifest_r557.json");
const SeedManifestV2 = __require("data/plan07_simulator_root_seed_manifest_r557_v2.json");
const SeedManifestV3 = __require("data/plan07_simulator_root_seed_manifest_r557_v3.json");
const SeedManifestV4 = __require("data/plan07_simulator_root_seed_manifest_r557_v4.json");

const SOURCE_ROOT_RECEIPT_SCHEMA = 'veyra.plan07.simulator_source_root_receipt.r557.v1';
const POPULATION_ROOT_RECEIPT_SCHEMA = 'veyra.plan07.simulator_population_root_receipt.r557.v1';
const ROOT_CLUSTER_MANIFEST_SCHEMA = 'veyra.wpr.v2.cross_population_root_cluster_manifest.v1';
const CELL_RUN_RECEIPT_SCHEMA = 'veyra.plan07.wpr_cell_run_receipt.r557.v1';
const SCENARIO_BRANCH_SCHEMA = 'veyra.plan07.simulator_no_luck_scenario_branch.r557.v1';
const SCENARIO_BRANCH_PROTOCOL = 'deterministic_no_luck_branch_identity_only_v1';
const MAX_SCENARIO_BRANCHES = 99;

const R557_V4_CALIBRATION_SEED_INVENTORY_SCHEMA = 'veyra.plan07.simulator_root_seed_inventory.r557.v4.calibration.v1';
const R557_V4_FINAL_TEST_SEED_INVENTORY_SCHEMA = 'veyra.plan07.simulator_root_seed_inventory.r557.v4.final_test.v1';
const R557_V4_SELECTION_RECEIPT_SCHEMA = 'veyra.plan07.stage_d.model_selection_receipt.r494_v4.v1';
const R557_V4_CALIBRATION_RECEIPT_SCHEMA = 'veyra.plan07.stage_d.calibration_receipt.r495_v4.v1';
const R557_V4_CALIBRATION_ROOT_MANIFEST_SCHEMA = 'veyra.plan07.stage_d.calibration_root_manifest.r495_v4.v1';
const POPULATIONS = Object.freeze(['engine_vs_defense_ai','engine_plus_game_ai_teammates_vs_defense_ai','engine_vs_engine']);
const MATCH_MODES = Object.freeze(['1v1','5v5']);
const SPLITS = Object.freeze(['training','model_selection','calibration','final_test']);
const CLASS_NAMES = Object.freeze(Object.keys(SkillRules.skillBook().kits).sort());
const RESOURCE_NAMES = Object.freeze(['Oath','Grace','Focus','Arcane Charge','Rage','Runic Energy','Zeal','Speed Energy']);
const ROOT_GENERATOR_CONFIG = Object.freeze({
  schema:'veyra.plan07.engine_root_generator_config.r557.v1',
  rootGeneratorId:SeedManifest.rootGeneratorId,
  rootGeneratorVersion:SeedManifest.rootGeneratorVersion,
  simulatorVersion:SeedManifest.simulatorVersion,
  rootRoster:Object.freeze({sides:2,slotsPerSide:5,maxHP:1000,resourceMax:100}),
  combatantFactory:'src/core/effects.js::Effects.makeCombatant',
  classCatalog:'src/core/skill_rules.js::skillBook().kits',
  classNames:CLASS_NAMES,
  resourceNames:RESOURCE_NAMES,
  projection:'population-contract-coded-slot-identities_v1',
  rng:'src/core/random_triggers.js::RandomStream',
  randomIntegerMapping:'min+floor(next()*(max-min+1))',
  seedProtocol:'deterministic_no_luck'
});
const ROOT_GENERATOR_CONFIG_SHA256 = Learning.digest(ROOT_GENERATOR_CONFIG);
const ROOT_GENERATOR_VERSION_V1 = 'r557.1';
const ROOT_GENERATOR_VERSION_V2 = 'r557.2';
const ROOT_GENERATOR_CONFIG_V2 = Object.freeze({
  ...ROOT_GENERATOR_CONFIG,
  schema: 'veyra.plan07.engine_root_generator_config.r557.v2',
  rootGeneratorVersion: ROOT_GENERATOR_VERSION_V2,
  splitProtocol: 'frozen_root_cluster_partition_v2'
});
const ROOT_GENERATOR_CONFIG_V2_SHA256 = Learning.digest(ROOT_GENERATOR_CONFIG_V2);
const ROOT_GENERATOR_VERSION_V3 = 'r557.3';
const ROOT_GENERATOR_CONFIG_V3 = Object.freeze({
  ...ROOT_GENERATOR_CONFIG,
  schema: 'veyra.plan07.engine_root_generator_config.r557.v3',
  rootGeneratorVersion: ROOT_GENERATOR_VERSION_V3,
  splitProtocol: 'frozen_root_cluster_partition_v3',
  tokenInitialization: Object.freeze({
    source: 'owner_reported_match_survey_issue_489',
    initialBalance: 40,
    maximum: 40
  })
});
const ROOT_GENERATOR_CONFIG_V3_SHA256 = Learning.digest(ROOT_GENERATOR_CONFIG_V3);
const ROOT_GENERATOR_VERSION_V4 = 'r557.4';
const ROOT_GENERATOR_CONFIG_V4 = Object.freeze({
  ...ROOT_GENERATOR_CONFIG_V3,
  schema: 'veyra.plan07.engine_root_generator_config.r557.v4',
  rootGeneratorVersion: ROOT_GENERATOR_VERSION_V4,
  splitProtocol: 'frozen_root_cluster_partition_v4',
  splitAllocation: Object.freeze({
    training: 20,
    model_selection: 12,
    calibration: 12,
    final_test: 12
  })
});
const ROOT_GENERATOR_CONFIG_V4_SHA256 = Learning.digest(ROOT_GENERATOR_CONFIG_V4);
const R557_V4_TRAINING_SEED_INVENTORY_SCHEMA = 'veyra.plan07.simulator_root_seed_inventory.r557.v4.training.v1';
const R557_V4_MODEL_SELECTION_SEED_INVENTORY_SCHEMA = 'veyra.plan07.simulator_root_seed_inventory.r557.v4.model_selection.v2';
const R557_V4_PRESELECTION_GATE_SCHEMA = 'veyra.plan07.stage_d.preselection_gate.r494_v4.v2';
const ROOT_GENERATOR_CONFIGS = Object.freeze({
  [ROOT_GENERATOR_VERSION_V1]: ROOT_GENERATOR_CONFIG,
  [ROOT_GENERATOR_VERSION_V2]: ROOT_GENERATOR_CONFIG_V2,
  [ROOT_GENERATOR_VERSION_V3]: ROOT_GENERATOR_CONFIG_V3,
  [ROOT_GENERATOR_VERSION_V4]: ROOT_GENERATOR_CONFIG_V4
});
const ROOT_GENERATOR_CONFIG_SHA256S = Object.freeze({
  [ROOT_GENERATOR_VERSION_V1]: ROOT_GENERATOR_CONFIG_SHA256,
  [ROOT_GENERATOR_VERSION_V2]: ROOT_GENERATOR_CONFIG_V2_SHA256,
  [ROOT_GENERATOR_VERSION_V3]: ROOT_GENERATOR_CONFIG_V3_SHA256,
  [ROOT_GENERATOR_VERSION_V4]: ROOT_GENERATOR_CONFIG_V4_SHA256
});
const SEED_MANIFESTS = Object.freeze({
  [ROOT_GENERATOR_VERSION_V1]: SeedManifest,
  [ROOT_GENERATOR_VERSION_V2]: SeedManifestV2,
  [ROOT_GENERATOR_VERSION_V3]: SeedManifestV3,
  [ROOT_GENERATOR_VERSION_V4]: SeedManifestV4
});
const ROOT_RECEIPT_SCHEMAS = Object.freeze({
  [ROOT_GENERATOR_VERSION_V1]: Object.freeze({
    manifest: 'veyra.plan07.simulator_root_seed_manifest.r557.v1',
    sourceIdentity: 'veyra.plan07.simulator_source_root_identity.r557.v1',
    sourceReceipt: 'veyra.plan07.simulator_source_root_receipt.r557.v1',
    clusterIdentity: 'veyra.plan07.simulator_root_cluster.r557.v1',
    populationReceipt: 'veyra.plan07.simulator_population_root_receipt.r557.v1',
    matrixBundle: 'veyra.plan07.simulator_root_matrix_bundle.r557.v1',
    cellRunReceipt: 'veyra.plan07.wpr_cell_run_receipt.r557.v1'
  }),
  [ROOT_GENERATOR_VERSION_V2]: Object.freeze({
    manifest: 'veyra.plan07.simulator_root_seed_manifest.r557.v2',
    sourceIdentity: 'veyra.plan07.simulator_source_root_identity.r557.v2',
    sourceReceipt: 'veyra.plan07.simulator_source_root_receipt.r557.v2',
    clusterIdentity: 'veyra.plan07.simulator_root_cluster.r557.v2',
    populationReceipt: 'veyra.plan07.simulator_population_root_receipt.r557.v2',
    matrixBundle: 'veyra.plan07.simulator_root_matrix_bundle.r557.v2',
    cellRunReceipt: 'veyra.plan07.wpr_cell_run_receipt.r557.v2'
  }),
  [ROOT_GENERATOR_VERSION_V3]: Object.freeze({
    manifest: 'veyra.plan07.simulator_root_seed_manifest.r557.v3',
    sourceIdentity: 'veyra.plan07.simulator_source_root_identity.r557.v3',
    sourceReceipt: 'veyra.plan07.simulator_source_root_receipt.r557.v3',
    clusterIdentity: 'veyra.plan07.simulator_root_cluster.r557.v3',
    populationReceipt: 'veyra.plan07.simulator_population_root_receipt.r557.v3',
    matrixBundle: 'veyra.plan07.simulator_root_matrix_bundle.r557.v3',
    cellRunReceipt: 'veyra.plan07.wpr_cell_run_receipt.r557.v3'
  }),
  [ROOT_GENERATOR_VERSION_V4]: Object.freeze({
    manifest: 'veyra.plan07.simulator_root_seed_manifest.r557.v4',
    sourceIdentity: 'veyra.plan07.simulator_source_root_identity.r557.v4',
    sourceReceipt: 'veyra.plan07.simulator_source_root_receipt.r557.v4',
    clusterIdentity: 'veyra.plan07.simulator_root_cluster.r557.v4',
    populationReceipt: 'veyra.plan07.simulator_population_root_receipt.r557.v4',
    matrixBundle: 'veyra.plan07.simulator_root_matrix_bundle.r557.v4',
    cellRunReceipt: 'veyra.plan07.wpr_cell_run_receipt.r557.v4'
  })
});

function fail(message, code='R557_SOURCE_ROOT_INVALID') { const error=new Error(message); error.code=code; throw error; }
function digest(value) { return Learning.digest(value); }
function clone(value) { return structuredClone(value); }
function freeze(value) {
  if (value && typeof value==='object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze); Object.freeze(value);
  }
  return value;
}
function same(a,b) { return digest(a)===digest(b); }
function sha(value,label) {
  if (typeof value!=='string' || !/^[a-f0-9]{64}$/i.test(value)) fail(label+' must be a SHA-256 digest');
  return value.toLowerCase();
}
function nonempty(value,label) {
  if (typeof value!=='string' || !value.trim()) fail(label+' must be a nonempty string');
  return value.trim();
}
function getCounterfactual() {
  if (counterfactualModule) return counterfactualModule;
  const loaded = __require("src/strategy/strategic_counterfactual_runner.js");
  const hasOwnVersion = !!loaded && Object.prototype.hasOwnProperty.call(loaded, 'SIMULATION_VERSION');
  const version = loaded?.SIMULATION_VERSION;
  if (typeof version !== 'string' || !version.trim()) {
    fail('R557 maintained simulator export is unavailable after module initialization: '
      + JSON.stringify({ type: typeof version, ownProperty: hasOwnVersion, value: version ?? null }),
    'R557_SIMULATOR_VERSION_UNAVAILABLE');
  }
  counterfactualModule = loaded;
  return counterfactualModule;
}
function randomInt(stream,min,max) {
  if (!(stream instanceof Random.RandomStream) || !Number.isInteger(min) || !Number.isInteger(max) || max<min) {
    fail('invalid deterministic integer draw');
  }
  return min+Math.floor(stream.next()*(max-min+1));
}
function resolveRootGeneratorVersion(value = ROOT_GENERATOR_VERSION_V1) {
  if (typeof value !== 'string' || !Object.prototype.hasOwnProperty.call(ROOT_GENERATOR_CONFIGS, value)) {
    fail('R557 rootGeneratorVersion is unsupported', 'R557_GENERATOR_VERSION_UNSUPPORTED');
  }
  return value;
}
function getRootGeneratorConfig(rootGeneratorVersion = ROOT_GENERATOR_VERSION_V1) {
  return ROOT_GENERATOR_CONFIGS[resolveRootGeneratorVersion(rootGeneratorVersion)];
}
function getRootGeneratorConfigSha256(rootGeneratorVersion = ROOT_GENERATOR_VERSION_V1) {
  return ROOT_GENERATOR_CONFIG_SHA256S[resolveRootGeneratorVersion(rootGeneratorVersion)];
}
function getReceiptSchemas(rootGeneratorVersion = ROOT_GENERATOR_VERSION_V1) {
  return ROOT_RECEIPT_SCHEMAS[resolveRootGeneratorVersion(rootGeneratorVersion)];
}
function validatePinnedSeedManifestInternal(input, rootGeneratorVersion) {
  const selectedVersion = resolveRootGeneratorVersion(rootGeneratorVersion
    || (input?.schema === ROOT_RECEIPT_SCHEMAS[ROOT_GENERATOR_VERSION_V4].manifest
      ? ROOT_GENERATOR_VERSION_V4
      : input?.schema === ROOT_RECEIPT_SCHEMAS[ROOT_GENERATOR_VERSION_V3].manifest
        ? ROOT_GENERATOR_VERSION_V3
        : input?.schema === ROOT_RECEIPT_SCHEMAS[ROOT_GENERATOR_VERSION_V2].manifest
          ? ROOT_GENERATOR_VERSION_V2 : ROOT_GENERATOR_VERSION_V1));
  const pinned = SEED_MANIFESTS[selectedVersion];
  const config = getRootGeneratorConfig(selectedVersion);
  const schemas = getReceiptSchemas(selectedVersion);
  const expectedSplitCounts = selectedVersion === ROOT_GENERATOR_VERSION_V4
    ? { training: 20, model_selection: 12, calibration: 12, final_test: 12 }
    : Object.fromEntries(SPLITS.map(split => [
      split, selectedVersion === ROOT_GENERATOR_VERSION_V1 ? 8 : 12
    ]));
  const expectedCount = Object.values(expectedSplitCounts).reduce((sum, count) => sum + count, 0);
  if (!input || typeof input !== 'object' || Array.isArray(input) || input.schema !== schemas.manifest) {
    fail('R557 seed manifest schema is missing or unsupported', 'R557_SEED_MANIFEST_INVALID');
  }
  const allowed = new Set(['schema','rootGeneratorId','rootGeneratorVersion','simulatorVersion','seedProtocol','splitProtocol','seeds']);
  if (Object.keys(input).some(key => !allowed.has(key))) fail('R557 seed manifest has unrecognized keys', 'R557_SEED_MANIFEST_INVALID');
  const maintainedVersion = getCounterfactual().SIMULATION_VERSION;
  if (input.simulatorVersion !== maintainedVersion || input.simulatorVersion !== config.simulatorVersion) {
    fail('R557 pinned simulator version differs from maintained simulator: '
      + JSON.stringify({ manifest: input.simulatorVersion, maintained: maintainedVersion }),
    'R557_SIMULATOR_VERSION_MISMATCH');
  }
  const expectedSplitProtocol = selectedVersion === ROOT_GENERATOR_VERSION_V1
    ? 'frozen_root_cluster_partition_v1'
    : selectedVersion === ROOT_GENERATOR_VERSION_V2
      ? 'frozen_root_cluster_partition_v2'
      : selectedVersion === ROOT_GENERATOR_VERSION_V3
        ? 'frozen_root_cluster_partition_v3' : 'frozen_root_cluster_partition_v4';
  const mismatches = [];
  if (input.rootGeneratorId !== config.rootGeneratorId) mismatches.push('rootGeneratorId');
  if (input.rootGeneratorVersion !== config.rootGeneratorVersion) mismatches.push('rootGeneratorVersion');
  if (input.seedProtocol !== 'deterministic_no_luck') mismatches.push('seedProtocol');
  if (input.splitProtocol !== expectedSplitProtocol) mismatches.push('splitProtocol');
  if (!Array.isArray(input.seeds)) mismatches.push('seeds-not-array');
  else if (input.seeds.length !== expectedCount) mismatches.push('seed-count:' + input.seeds.length);
  if (mismatches.length) fail('R557 pinned seed manifest mismatch: ' + mismatches.join(','), 'R557_SEED_MANIFEST_INVALID');

  const ids = new Set(), values = new Set(), counts = Object.fromEntries(SPLITS.map(split => [split, 0]));
  for (const [index,row] of input.seeds.entries()) {
    if (!row || typeof row !== 'object' || Array.isArray(row)
        || Object.keys(row).sort().join('|') !== 'seed|seedId|splitPartition'
        || typeof row.seedId !== 'string' || !row.seedId.trim()
        || !Number.isSafeInteger(row.seed) || row.seed < 1 || row.seed > 0xffffffff
        || !SPLITS.includes(row.splitPartition)) {
      fail('R557 seed entry ' + index + ' is malformed', 'R557_SEED_ENTRY_INVALID');
    }
    if (ids.has(row.seedId) || values.has(row.seed)) fail('R557 seed IDs and values must be unique', 'R557_SEED_DUPLICATE');
    ids.add(row.seedId); values.add(row.seed); counts[row.splitPartition]++;
  }
  if (SPLITS.some(split => counts[split] !== expectedSplitCounts[split])) {
    fail('R557 frozen split cardinality mismatch: ' + JSON.stringify({
      expected: expectedSplitCounts,
      observed: counts
    }), 'R557_SPLIT_CARDINALITY_INVALID');
  }
  if (digest(input) !== digest(pinned)) fail('caller-provided replacement seed manifests are forbidden', 'R557_SEED_MANIFEST_REPLACEMENT_FORBIDDEN');
  return freeze({
    schema:pinned.schema,rootGeneratorId:pinned.rootGeneratorId,rootGeneratorVersion:pinned.rootGeneratorVersion,
    simulatorVersion:pinned.simulatorVersion,seedProtocol:pinned.seedProtocol,splitProtocol:pinned.splitProtocol,
    seeds:pinned.seeds.map(row=>({seedId:row.seedId,seed:row.seed,splitPartition:row.splitPartition}))
  });
}
function validatePinnedSeedManifest(input, rootGeneratorVersion) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion
    || (input?.schema === ROOT_RECEIPT_SCHEMAS[ROOT_GENERATOR_VERSION_V4].manifest
      ? ROOT_GENERATOR_VERSION_V4
      : input?.schema === ROOT_RECEIPT_SCHEMAS[ROOT_GENERATOR_VERSION_V3].manifest
        ? ROOT_GENERATOR_VERSION_V3
        : input?.schema === ROOT_RECEIPT_SCHEMAS[ROOT_GENERATOR_VERSION_V2].manifest
          ? ROOT_GENERATOR_VERSION_V2 : ROOT_GENERATOR_VERSION_V1));
  if (version === ROOT_GENERATOR_VERSION_V4) {
    fail('full R557.4 seed manifest validation is private; use a scoped inventory API',
      'R557_V4_FULL_MANIFEST_ACCESS_DISABLED');
  }
  return validatePinnedSeedManifestInternal(input, version);
}
const frozenSeedManifestStates = Object.create(null);
function getPinnedSeedManifestState(rootGeneratorVersion = ROOT_GENERATOR_VERSION_V1) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  if (!frozenSeedManifestStates[version]) {
    const manifest = validatePinnedSeedManifestInternal(SEED_MANIFESTS[version], version);
    frozenSeedManifestStates[version] = freeze({manifest,sha256:digest(manifest)});
  }
  return frozenSeedManifestStates[version];
}
function getSeedManifest(rootGeneratorVersion = ROOT_GENERATOR_VERSION_V1) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  if (version === ROOT_GENERATOR_VERSION_V4) {
    fail('full R557.4 seed manifest access is disabled; use a scoped inventory API',
      'R557_V4_FULL_MANIFEST_ACCESS_DISABLED');
  }
  return getPinnedSeedManifestState(version).manifest;
}
function getSeedManifestSha256(rootGeneratorVersion = ROOT_GENERATOR_VERSION_V1) {
  return getPinnedSeedManifestState(rootGeneratorVersion).sha256;
}
function validateR557V4PreselectionGate(gate) {
  if (!gate || typeof gate !== 'object' || Array.isArray(gate)) {
    fail('R557.4 model-selection inventory requires a passed preselection gate',
      'R557_PRESELECTION_GATE_REQUIRED');
  }
  const core = { ...gate };
  delete core.gateSha256;
  const dispositions = Array.isArray(gate.cells)
    ? gate.cells.flatMap(cell => Array.isArray(cell?.policyDispositions)
      ? cell.policyDispositions : [])
    : [];
  const counts = dispositions.reduce((result, row) => {
    if (row.disposition === 'READY_FOR_MODEL_SELECTION') result.ready += 1;
    else if (row.disposition === 'NOT_QUALIFIED') result.notQualified += 1;
    else if (row.disposition === 'NOT_RUN') result.notRun += 1;
    else result.invalid += 1;
    return result;
  }, { ready: 0, notQualified: 0, notRun: 0, invalid: 0 });
  const validGateSha = typeof gate.gateSha256 === 'string'
    && /^[a-f0-9]{64}$/i.test(gate.gateSha256);
  if (gate.schema !== R557_V4_PRESELECTION_GATE_SCHEMA
      || gate.status !== 'passed_with_explicit_policy_dispositions'
      || gate.protocolVersion !== ROOT_GENERATOR_VERSION_V4
      || gate.trainingRootCount !== ROOT_GENERATOR_CONFIG_V4.splitAllocation.training
      || gate.minimumIndependentTrainingRootClustersPerPolicy !== 12
      || gate.evidenceScope !== 'engine_simulator'
      || gate.observedSourceMatchClusterCount !== 0
      || gate.observedGameWprQualification !== 'NOT_QUALIFIED'
      || gate.cellCount !== 6 || !Array.isArray(gate.cells) || gate.cells.length !== 6
      || gate.policyDispositionCount !== 12 || dispositions.length !== 12
      || dispositions.some(row => !row || typeof row.policyKey !== 'string'
        || !row.policyKey.trim() || typeof row.policyRole !== 'string' || !row.policyRole.trim())
      || counts.invalid !== 0 || counts.ready < 1
      || gate.readyPolicyCount !== counts.ready
      || gate.notQualifiedPolicyCount !== counts.notQualified
      || gate.notRunPolicyCount !== counts.notRun
      || gate.selectionPartitionRead !== false || gate.selectionRootsGenerated !== false
      || gate.attemptReserved !== false || gate.calibrationPartitionRead !== false
      || gate.finalTestPartitionRead !== false || gate.modelQualification !== 'not_qualified'
      || new Set(gate.cells.map(cell => cell?.cellKey)).size !== 6
      || gate.cells.some(cell => !cell || !Array.isArray(cell.policyDispositions)
        || cell.policyDispositions.length !== 2)
      || !validGateSha || Learning.digest(core) !== gate.gateSha256.toLowerCase()) {
    fail('R557.4 model-selection inventory requires the intact passed 20-root/two-policy preselection gate',
      'R557_PRESELECTION_GATE_INVALID');
  }
  return gate;
}
function validateV4SeedRows(rows, splitPartition, label, expectedCount) {
  if (!Array.isArray(rows) || rows.length !== expectedCount) {
    fail(label + ' does not contain its exact pinned row count', 'R557_SEED_PARTITION_INVENTORY_INVALID');
  }
  const ids = new Set();
  const values = new Set();
  const result = rows.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)
        || Object.keys(row).sort().join('|') !== 'seed|seedId|splitPartition'
        || typeof row.seedId !== 'string' || !row.seedId.trim()
        || !Number.isSafeInteger(row.seed) || row.seed < 1 || row.seed > 0xffffffff
        || row.splitPartition !== splitPartition
        || ids.has(row.seedId) || values.has(row.seed)) {
      fail(label + ' contains a malformed, duplicated or wrong-partition row at index ' + index,
        'R557_SEED_PARTITION_INVENTORY_INVALID');
    }
    ids.add(row.seedId);
    values.add(row.seed);
    return { seedId: row.seedId, seed: row.seed, splitPartition: row.splitPartition };
  });
  return freeze(result);
}
const V4_SEED_INVENTORY_CAPABILITIES = new WeakMap();
const V4_SCENARIO_INVENTORIES = new WeakMap();
const V4_SCENARIO_INVENTORY = Symbol('veyra.r557.v4.scoped-seed-inventory');

function issueV4SeedInventory(scope, schema, metadata, rows) {
  const seeds = validateV4SeedRows(rows, scope,
    'R557.4 ' + scope + ' seed inventory', metadata.expectedCount);
  const inventory = freeze({ ...metadata.fields, schema, splitPartitionScope: scope, seeds });
  V4_SEED_INVENTORY_CAPABILITIES.set(inventory, {
    rootGeneratorVersion: ROOT_GENERATOR_VERSION_V4,
    scope,
    seedManifestSha256: inventory.seedManifestSha256,
    rowsById: new Map(seeds.map(row => [row.seedId, row]))
  });
  return inventory;
}
function requireV4SeedInventory(seedInventory, seedId, expectedScope) {
  const capability = seedInventory && V4_SEED_INVENTORY_CAPABILITIES.get(seedInventory);
  const row = capability?.rowsById.get(seedId);
  if (!capability
      || capability.rootGeneratorVersion !== ROOT_GENERATOR_VERSION_V4
      || capability.scope !== expectedScope
      || seedInventory.rootGeneratorVersion !== ROOT_GENERATOR_VERSION_V4
      || seedInventory.splitPartitionScope !== expectedScope
      || seedInventory.seedManifestSha256 !== getSeedManifestSha256(ROOT_GENERATOR_VERSION_V4)
      || !row
      || row.splitPartition !== expectedScope) {
    fail('R557.4 root generation requires a source-issued inventory for this exact split and seed',
      'R557_V4_SEED_GENERATION_CAPABILITY_REQUIRED');
  }
  return row;
}
function attachV4ScenarioInventory(scenario, seedInventory) {
  if (seedInventory && V4_SEED_INVENTORY_CAPABILITIES.has(seedInventory)) {
    Object.defineProperty(scenario, V4_SCENARIO_INVENTORY, {
      value: seedInventory, enumerable: true, writable: false, configurable: false
    });
    V4_SCENARIO_INVENTORIES.set(scenario, seedInventory);
  }
  return scenario;
}
function v4ScenarioInventory(scenario, explicitInventory) {
  const inventory = explicitInventory
    || V4_SCENARIO_INVENTORIES.get(scenario)
    || scenario?.[V4_SCENARIO_INVENTORY];
  if (!inventory || !V4_SEED_INVENTORY_CAPABILITIES.has(inventory)) {
    fail('R557.4 scenario verification requires its source-issued split inventory capability',
      'R557_V4_SEED_GENERATION_CAPABILITY_REQUIRED');
  }
  return inventory;
}

function getTrainingSeedInventory(rootGeneratorVersion = ROOT_GENERATOR_VERSION_V4) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  if (version !== ROOT_GENERATOR_VERSION_V4) {
    fail('the training-only inventory API is reserved for the R557.4 split protocol',
      'R557_TRAINING_SEED_INVENTORY_VERSION_MISMATCH');
  }
  const pinned = SEED_MANIFESTS[version];
  const trainingCount = ROOT_GENERATOR_CONFIG_V4.splitAllocation.training;
  if (!Array.isArray(pinned.seeds) || pinned.seeds.length !== 56) {
    fail('R557.4 pinned seed source has an unexpected total cardinality',
      'R557_SEED_MANIFEST_INVALID');
  }
  // R557.4 fixes the training partition as the first 20 entries. This API
  // returns only that prefix; the complete manifest is consulted solely for
  // its opaque source digest, and no later partition row reaches the caller.
  const seeds = validateV4SeedRows(
    pinned.seeds.slice(0, trainingCount), 'training',
    'R557.4 training-only seed inventory', trainingCount
  );
  return issueV4SeedInventory('training', R557_V4_TRAINING_SEED_INVENTORY_SCHEMA, {
    expectedCount: trainingCount,
    fields: {
      rootGeneratorId: pinned.rootGeneratorId,
      rootGeneratorVersion: pinned.rootGeneratorVersion,
      simulatorVersion: pinned.simulatorVersion,
      seedProtocol: pinned.seedProtocol,
      splitProtocol: pinned.splitProtocol,
      seedManifestSha256: getSeedManifestSha256(version)
    }
  }, seeds);
}

const V4_MODEL_SELECTION_AUTHORIZATIONS = new WeakMap();
const V4_CALIBRATION_AUTHORIZATIONS = new WeakMap();
const V4_FINAL_TEST_AUTHORIZATIONS = new WeakMap();
const R557_V4_TRAINING_RECEIPT_SCHEMA = 'veyra.plan07.stage_d.training_run.r557_v4.v1';
const R557_V4_TRAINING_LOCK_SCHEMA = 'veyra.plan07.stage_d.training_run_lock.r557_v4.v1';
const R557_V4_MODEL_SELECTION_AUTH_SCHEMA = 'veyra.plan07.simulator_root_inventory_authorization.r557.v4.v2';


const R557_V4_CURRENT_RUN_POLICIES = Object.freeze({
  model_selection: Object.freeze({
    audience: 'urn:veyra:stage-d:r557-v4:model-selection',
    workflowPath: '.github/workflows/plan07-stage-d-model-selection.yml',
    allowedEvents: Object.freeze(['workflow_run', 'workflow_dispatch'])
  }),
  calibration: Object.freeze({
    audience: 'urn:veyra:stage-d:r557-v4:calibration',
    workflowPath: '.github/workflows/plan07-stage-d-calibration-r557-v4.yml',
    allowedEvents: Object.freeze(['workflow_run'])
  }),
  final_test: Object.freeze({
    audience: 'urn:veyra:stage-d:r557-v4:final-test',
    workflowPath: '.github/workflows/plan07-stage-d-final-test-r557-v4.yml',
    allowedEvents: Object.freeze(['workflow_run'])
  })
});
const R557_V4_GITHUB_OIDC_ISSUER = 'https://token.actions.githubusercontent.com';
const R557_V4_GITHUB_REPOSITORY = 'AEG-1/veyra-model';
const R557_V4_GITHUB_REPOSITORY_ID = '1483939816';
const R557_V4_GITHUB_OIDC_METADATA_URL =
  'https://token.actions.githubusercontent.com/.well-known/openid-configuration';
let cachedR557V4GitHubOidcJwks = null;

// This pure claim validator is exported only so the source-boundary contract can
// exercise wrong-workflow/ref/repository/run cases. It does not fetch a token,
// create an authorization, or issue any split inventory.
function validateR557V4CurrentRunClaims(claims, scope, environment = process.env) {
  const policy = R557_V4_CURRENT_RUN_POLICIES[scope];
  if (!policy) {
    fail('R557.4 final-test inventory is disabled until #496 supplies its dedicated protected-main workflow',
      'R557_V4_FINAL_TEST_WORKFLOW_NOT_CONFIGURED');
  }
  const now = Math.floor(Date.now() / 1000);
  const audienceValid = claims?.aud === policy.audience
    || (Array.isArray(claims?.aud) && claims.aud.length === 1
      && claims.aud[0] === policy.audience);
  const expectedWorkflowRef = R557_V4_GITHUB_REPOSITORY + '/'
    + policy.workflowPath + '@refs/heads/main';
  const expectedRunId = String(environment.GITHUB_RUN_ID || '');
  const expectedRunAttempt = String(environment.GITHUB_RUN_ATTEMPT || '');
  const expectedWorkflowSha = String(environment.GITHUB_WORKFLOW_SHA || '').toLowerCase();
  const validTimeClaims = Number.isSafeInteger(claims?.iat)
    && Number.isSafeInteger(claims?.nbf)
    && Number.isSafeInteger(claims?.exp)
    && claims.iat <= now + 30
    && now - claims.iat <= 600
    && claims.nbf <= now + 30
    && claims.exp > now
    && claims.exp > claims.iat
    && claims.exp - claims.iat <= 600;
  if (!claims || typeof claims !== 'object' || Array.isArray(claims)
      || claims.iss !== R557_V4_GITHUB_OIDC_ISSUER
      || !audienceValid
      || claims.repository !== R557_V4_GITHUB_REPOSITORY
      || String(claims.repository_id || '') !== R557_V4_GITHUB_REPOSITORY_ID
      || claims.repository_owner !== 'AEG-1'
      || claims.ref !== 'refs/heads/main'
      || claims.ref_type !== 'branch'
      || environment.GITHUB_REF !== 'refs/heads/main'
      || claims.workflow_ref !== expectedWorkflowRef
      || !/^[a-f0-9]{40}$/i.test(claims.workflow_sha || '')
      || !/^[a-f0-9]{40}$/i.test(expectedWorkflowSha)
      || String(claims.workflow_sha).toLowerCase() !== expectedWorkflowSha
      || !policy.allowedEvents.includes(claims.event_name)
      || !/^\d+$/.test(expectedRunId)
      || String(claims.run_id || '') !== expectedRunId
      || !/^\d+$/.test(expectedRunAttempt)
      || String(claims.run_attempt || '') !== expectedRunAttempt
      || claims.runner_environment !== 'github-hosted'
      || typeof claims.jti !== 'string' || !claims.jti.trim()
      || !validTimeClaims) {
    fail('R557.4 current GitHub Actions OIDC token is not bound to this protected-main workflow run',
      'R557_CURRENT_WORKFLOW_OIDC_CLAIMS_INVALID');
  }
  return Object.freeze({
    scope,
    audience: policy.audience,
    workflowPath: policy.workflowPath,
    workflowRef: claims.workflow_ref,
    workflowSha: String(claims.workflow_sha).toLowerCase(),
    runId: expectedRunId,
    runAttempt: expectedRunAttempt,
    eventName: claims.event_name,
    jtiSha256: crypto.createHash('sha256').update(claims.jti, 'utf8').digest('hex')
  });
}

function trustedRunnerExecutable(binaryPath, label) {
  try {
    const resolvedPath = fs.realpathSync(binaryPath);
    const stat = fs.statSync(resolvedPath);
    if (!resolvedPath.startsWith('/usr/') || !stat.isFile()
        || stat.uid !== 0 || (stat.mode & 0o022) !== 0 || (stat.mode & 0o111) === 0) {
      fail(label + ' is not the root-owned, non-writable runner executable',
        'R557_TRUSTED_RUNNER_EXECUTABLE_INVALID');
    }
    return resolvedPath;
  } catch (_error) {
    fail(label + ' is not available at its pinned runner path',
      'R557_TRUSTED_RUNNER_EXECUTABLE_INVALID');
  }
}

function executeTrustedCurl(url, bearerToken = null) {
  const curlPath = trustedRunnerExecutable('/usr/bin/curl', 'GitHub OIDC HTTPS client');
  const config = [
    'silent',
    'show-error',
    'fail',
    'max-time = 15',
    'proto = "=https"',
    'url = ' + JSON.stringify(url),
    'header = ' + JSON.stringify('Accept: application/json')
  ];
  if (bearerToken) {
    config.push('header = ' + JSON.stringify('Authorization: bearer ' + bearerToken));
  }
  try {
    return execFileSync(curlPath, ['--config', '-'], {
      input: config.join('\n') + '\n',
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 2 * 1024 * 1024,
      timeout: 20000
    });
  } catch (_error) {
    fail('GitHub OIDC HTTPS request failed closed',
      'R557_CURRENT_WORKFLOW_OIDC_REQUEST_FAILED');
  }
}

function requestR557V4CurrentGitHubOidcToken(audience) {
  const requestUrlValue = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const requestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (typeof requestUrlValue !== 'string' || !requestUrlValue.trim()
      || typeof requestToken !== 'string' || !requestToken.trim()
      || /[\r\n]/.test(requestToken)) {
    fail('R557.4 split inventory requires an OIDC token requested by the current GitHub Actions job',
      'R557_CURRENT_WORKFLOW_OIDC_REQUIRED');
  }
  let requestUrl;
  try {
    requestUrl = new URL(requestUrlValue);
  } catch (_error) {
    fail('GitHub Actions OIDC request endpoint is malformed',
      'R557_CURRENT_WORKFLOW_OIDC_ENDPOINT_INVALID');
  }
  if (requestUrl.protocol !== 'https:'
      || !['pipelines.actions.githubusercontent.com', 'token.actions.githubusercontent.com']
        .includes(requestUrl.hostname)
      || (requestUrl.port && requestUrl.port !== '443')
      || requestUrl.username || requestUrl.password || requestUrl.hash
      || (requestUrl.searchParams.has('audience')
        && requestUrl.searchParams.get('audience') !== audience)) {
    fail('GitHub Actions OIDC request endpoint is not an approved HTTPS endpoint',
      'R557_CURRENT_WORKFLOW_OIDC_ENDPOINT_INVALID');
  }
  requestUrl.searchParams.set('audience', audience);
  let response;
  try {
    response = JSON.parse(executeTrustedCurl(requestUrl.toString(), requestToken));
  } catch (error) {
    if (error && error.code) throw error;
    fail('GitHub Actions OIDC provider returned malformed JSON',
      'R557_CURRENT_WORKFLOW_OIDC_RESPONSE_INVALID');
  }
  if (!response || typeof response.value !== 'string'
      || response.value.split('.').length !== 3 || response.value.length > 32768) {
    fail('GitHub Actions OIDC provider did not return a compact JWT',
      'R557_CURRENT_WORKFLOW_OIDC_RESPONSE_INVALID');
  }
  return response.value;
}

function getR557V4GitHubOidcJwks() {
  if (cachedR557V4GitHubOidcJwks) return cachedR557V4GitHubOidcJwks;
  let metadata;
  try {
    metadata = JSON.parse(executeTrustedCurl(R557_V4_GITHUB_OIDC_METADATA_URL));
  } catch (error) {
    if (error && error.code) throw error;
    fail('GitHub OIDC discovery metadata is malformed',
      'R557_CURRENT_WORKFLOW_OIDC_JWKS_INVALID');
  }
  let jwksUrl;
  try {
    jwksUrl = new URL(metadata.jwks_uri);
  } catch (_error) {
    fail('GitHub OIDC discovery metadata omitted a valid JWKS URL',
      'R557_CURRENT_WORKFLOW_OIDC_JWKS_INVALID');
  }
  if (metadata.issuer !== R557_V4_GITHUB_OIDC_ISSUER
      || jwksUrl.protocol !== 'https:'
      || jwksUrl.hostname !== 'token.actions.githubusercontent.com'
      || jwksUrl.pathname !== '/.well-known/jwks'
      || jwksUrl.search || jwksUrl.hash || jwksUrl.username || jwksUrl.password) {
    fail('GitHub OIDC discovery metadata did not identify the pinned issuer and JWKS endpoint',
      'R557_CURRENT_WORKFLOW_OIDC_JWKS_INVALID');
  }
  let jwks;
  try {
    jwks = JSON.parse(executeTrustedCurl(jwksUrl.toString()));
  } catch (error) {
    if (error && error.code) throw error;
    fail('GitHub OIDC JWKS response is malformed',
      'R557_CURRENT_WORKFLOW_OIDC_JWKS_INVALID');
  }
  if (!jwks || !Array.isArray(jwks.keys) || jwks.keys.length === 0) {
    fail('GitHub OIDC JWKS contains no signing keys',
      'R557_CURRENT_WORKFLOW_OIDC_JWKS_INVALID');
  }
  cachedR557V4GitHubOidcJwks = jwks;
  return jwks;
}

function verifyR557V4GitHubOidcTokenWithJwks(token, expectedAudience, jwks) {
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3 || parts.some(part => !part)
      || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) {
    fail('GitHub Actions OIDC token is not a compact JWT',
      'R557_CURRENT_WORKFLOW_OIDC_INVALID');
  }
  let header;
  let claims;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch (_error) {
    fail('GitHub Actions OIDC JWT header or claims are malformed',
      'R557_CURRENT_WORKFLOW_OIDC_INVALID');
  }
  if (!header || header.alg !== 'RS256' || header.typ !== 'JWT'
      || typeof header.kid !== 'string' || !header.kid.trim()
      || header.crit != null) {
    fail('GitHub Actions OIDC JWT uses an unsupported signing header',
      'R557_CURRENT_WORKFLOW_OIDC_INVALID');
  }
  if (!jwks || !Array.isArray(jwks.keys) || jwks.keys.length === 0) {
    fail('GitHub OIDC JWKS contains no signing keys',
      'R557_CURRENT_WORKFLOW_OIDC_JWKS_INVALID');
  }
  const jwk = jwks.keys.find(key => key && key.kid === header.kid);
  if (!jwk || jwk.kty !== 'RSA'
      || (jwk.use != null && jwk.use !== 'sig')
      || (jwk.alg != null && jwk.alg !== 'RS256')
      || typeof jwk.n !== 'string' || typeof jwk.e !== 'string') {
    fail('GitHub Actions OIDC JWT key ID is not present in the pinned issuer JWKS',
      'R557_CURRENT_WORKFLOW_OIDC_INVALID');
  }
  let signatureValid = false;
  try {
    const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    signatureValid = crypto.verify(
      'RSA-SHA256',
      Buffer.from(parts[0] + '.' + parts[1], 'utf8'),
      publicKey,
      Buffer.from(parts[2], 'base64url')
    );
  } catch (_error) {
    signatureValid = false;
  }
  if (!signatureValid) {
    fail('GitHub Actions OIDC JWT signature does not verify against the supplied JWKS',
      'R557_CURRENT_WORKFLOW_OIDC_SIGNATURE_INVALID');
  }
  if (claims.aud !== expectedAudience
      && !(Array.isArray(claims.aud) && claims.aud.length === 1
        && claims.aud[0] === expectedAudience)) {
    fail('GitHub Actions OIDC JWT was issued for a different split audience',
      'R557_CURRENT_WORKFLOW_OIDC_AUDIENCE_INVALID');
  }
  return claims;
}

function verifyR557V4GitHubOidcToken(token, expectedAudience) {
  // Production always resolves the pinned GitHub issuer's live JWKS. The
  // explicit-JWKS helper below is isolated to metadata-only contract tests.
  return verifyR557V4GitHubOidcTokenWithJwks(
    token, expectedAudience, getR557V4GitHubOidcJwks()
  );
}

// Test-only seam: exercises the exact signature and claim validators with an
// ephemeral fixture key. It cannot request a token or issue any inventory
// capability; production issuers never call this function.
function verifyR557V4CurrentRunTokenForTest(token, scope, fixtureJwks, environment) {
  const policy = R557_V4_CURRENT_RUN_POLICIES[scope];
  if (!policy) {
    fail('R557.4 current-run test verifier requires a configured selection/calibration scope',
      'R557_CURRENT_WORKFLOW_OIDC_TEST_SCOPE_INVALID');
  }
  const claims = verifyR557V4GitHubOidcTokenWithJwks(token, policy.audience, fixtureJwks);
  return validateR557V4CurrentRunClaims(claims, scope, environment);
}


function requireR557V4CurrentRunAuthorization(scope) {
  const policy = R557_V4_CURRENT_RUN_POLICIES[scope];
  if (!policy) {
    fail('R557.4 final-test inventory remains disabled until #496 adds its dedicated protected-main workflow',
      'R557_V4_FINAL_TEST_WORKFLOW_NOT_CONFIGURED');
  }
  const token = requestR557V4CurrentGitHubOidcToken(policy.audience);
  const claims = verifyR557V4GitHubOidcToken(token, policy.audience);
  const claimBinding = validateR557V4CurrentRunClaims(claims, scope, process.env);
  return Object.freeze({
    ...claimBinding,
    tokenSha256: crypto.createHash('sha256').update(token, 'utf8').digest('hex')
  });
}

function verifyR557V4CurrentRunAuthorization(scope) {
  return requireR557V4CurrentRunAuthorization(scope);
}

function r557V4PolicyKey(policy) {
  return policy.id + '@' + policy.version + ':' + policy.configSha256;
}

function validateR557V4TrainingLock(lock, trainingInventory) {
  if (!isR557V4Record(lock)
      || lock.schema !== R557_V4_TRAINING_LOCK_SCHEMA
      || lock.status !== 'preregistered'
      || lock.frozenScope !== 'training_only_development'
      || lock.protocolIdentity?.issueNumber !== 488
      || lock.r557?.rootGeneratorVersion !== ROOT_GENERATOR_VERSION_V4
      || lock.r557?.trainingRootCount !== ROOT_GENERATOR_CONFIG_V4.splitAllocation.training
      || lock.dataAccess?.training !== true
      || lock.dataAccess?.modelSelection !== false
      || lock.dataAccess?.calibration !== false
      || lock.dataAccess?.finalTest !== false
      || lock.dataAccess?.qualification !== false
      || lock.dataAccess?.productionSubmission !== false) {
    fail('R557.4 model-selection authorization requires the exact training-only preregistration',
      'R557_PRESELECTION_AUTHORIZATION_LOCK_INVALID');
  }
  const identityCore = { ...lock };
  delete identityCore.identitySha256;
  delete identityCore.status;
  delete identityCore.lockSha256;
  if (sha(lock.identitySha256, 'trainingLock.identitySha256') !== digest(identityCore)) {
    fail('R557.4 training lock identity digest does not reproduce',
      'R557_PRESELECTION_AUTHORIZATION_LOCK_IDENTITY_MISMATCH');
  }
  const lockCore = { ...lock };
  delete lockCore.lockSha256;
  if (sha(lock.lockSha256, 'trainingLock.lockSha256') !== digest(lockCore)) {
    fail('R557.4 training lock digest does not reproduce',
      'R557_PRESELECTION_AUTHORIZATION_LOCK_DIGEST_MISMATCH');
  }
  const pinned = SEED_MANIFESTS[ROOT_GENERATOR_VERSION_V4];
  const config = ROOT_GENERATOR_CONFIG_V4;
  if (lock.r557.rootGeneratorId !== config.rootGeneratorId
      || lock.r557.rootGeneratorConfigSha256 !== getRootGeneratorConfigSha256(ROOT_GENERATOR_VERSION_V4)
      || lock.r557.seedManifestSha256 !== getSeedManifestSha256(ROOT_GENERATOR_VERSION_V4)
      || lock.r557.trainingSeedIds?.length !== ROOT_GENERATOR_CONFIG_V4.splitAllocation.training
      || !same(
        [...lock.r557.trainingSeedIds].sort(),
        trainingInventory.seeds.map(row => row.seedId).sort()
      )) {
    fail('R557.4 training lock does not bind the exact pinned 20-root training inventory',
      'R557_PRESELECTION_AUTHORIZATION_LOCK_SOURCE_MISMATCH');
  }
  if (!isR557V4Record(lock.sourceSha256)
      || !/^[a-f0-9]{64}$/i.test(lock.sourceSha256['scripts/run_stage_d_training.js'] || '')
      || !/^[a-f0-9]{64}$/i.test(lock.sourceSha256['training/pipeline/engine_simulator_root_source.js'] || '')
      || !/^[a-f0-9]{64}$/i.test(lock.sourceSha256['scripts/run_stage_d_model_selection.js'] || '')) {
    fail('R557.4 lock is missing the exact training, selection or root-source code identities',
      'R557_PRESELECTION_AUTHORIZATION_LOCK_SOURCE_MISSING');
  }
  if (!Array.isArray(lock.cells) || lock.cells.length !== 6
      || !isR557V4Record(lock.providers?.rolloutFeatures)
      || !Array.isArray(lock.providers.rolloutFeatures.featureNames)
      || lock.providers.rolloutFeatures.featureNames.length === 0
      || !isR557V4Record(lock.budgets?.wprFit)) {
    fail('R557.4 preregistration has an incomplete cell, provider or WPR fit identity',
      'R557_PRESELECTION_AUTHORIZATION_LOCK_SHAPE_INVALID');
  }
  const lockCells = new Map();
  for (const cell of lock.cells) {
    const key = cell?.cellKey;
    const canonical = cell?.populationContract;
    if (typeof key !== 'string' || lockCells.has(key)
        || !isR557V4Record(canonical) || !isR557V4Record(cell.policies)
        || !isR557V4Record(cell.policies.A) || !isR557V4Record(cell.policies.B)) {
      fail('R557.4 preregistration contains an invalid or duplicate policy cell',
        'R557_PRESELECTION_AUTHORIZATION_LOCK_CELL_INVALID');
    }
    const validated = validatePopulationContract({
      contract: canonical,
      sha256: cell.populationContractSha256
    });
    if (!same(validated.contract, canonical)
        || validated.sha256 !== cell.populationContractSha256
        || key !== canonical.populationId + '::' + canonical.matchMode) {
      fail('R557.4 preregistered population contract does not reproduce',
        'R557_PRESELECTION_AUTHORIZATION_LOCK_CELL_MISMATCH');
    }
    const policyKeys = ['A', 'B'].map(role => {
      const policy = cell.policies[role];
      if (!isR557V4Record(policy)
          || typeof policy.id !== 'string' || !policy.id.trim()
          || typeof policy.version !== 'string' || !policy.version.trim()
          || !/^[a-f0-9]{64}$/i.test(policy.configSha256 || '')) {
        fail('R557.4 preregistered policy identity is malformed',
          'R557_PRESELECTION_AUTHORIZATION_POLICY_IDENTITY_INVALID');
      }
      return r557V4PolicyKey(policy);
    });
    if (policyKeys[0] === policyKeys[1]) {
      fail('R557.4 population cell repeats a policy identity',
        'R557_PRESELECTION_AUTHORIZATION_POLICY_IDENTITY_DUPLICATE');
    }
    lockCells.set(key, cell);
  }
  const expectedKeys = POPULATIONS.flatMap(populationId =>
    MATCH_MODES.map(matchMode => populationId + '::' + matchMode));
  if (!same([...lockCells.keys()].sort(), expectedKeys.slice().sort())) {
    fail('R557.4 preregistration does not contain the exact six population/mode cells',
      'R557_PRESELECTION_AUTHORIZATION_LOCK_CELL_MATRIX_INVALID');
  }
  const legalActionProvider = lock.providers?.legalAction;
  if (!isR557V4Record(legalActionProvider)
      || typeof legalActionProvider.id !== 'string' || !legalActionProvider.id.trim()
      || !/^[a-f0-9]{64}$/i.test(legalActionProvider.configSha256 || '')
      || legalActionProvider.evidenceTier !== 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'
      || legalActionProvider.actorLoadoutAuthenticated !== false
      || legalActionProvider.tier0Eligible !== false
      || legalActionProvider.candidateBridge !== 'R550_R511_R514_to_R173'
      || legalActionProvider.candidateCompletenessMode !== 'known_subset_diagnostic') {
    fail('R557.4 lock is missing the exact synthetic-only legal-action provider identity',
      'R557_PRESELECTION_AUTHORIZATION_LEGAL_PROVIDER_LOCK_INVALID');
  }
  const provider = lock.providers.rolloutFeatures;
  const providerIdentity = {
    schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
    id: nonempty(provider.id, 'providers.rolloutFeatures.id'),
    version: nonempty(provider.version, 'providers.rolloutFeatures.version'),
    configSha256: sha(provider.configSha256, 'providers.rolloutFeatures.configSha256'),
    sourceSha256: sha(provider.sourceSha256, 'providers.rolloutFeatures.sourceSha256')
  };
  if (new Set(lock.providers.rolloutFeatures.featureNames).size
      !== lock.providers.rolloutFeatures.featureNames.length
      || lock.providers.rolloutFeatures.featureNames.some(name =>
        typeof name !== 'string' || !name.trim())) {
    fail('R557.4 rollout feature schema must be nonempty and unique',
      'R557_PRESELECTION_AUTHORIZATION_FEATURE_SCHEMA_INVALID');
  }
  return { lockCells, providerIdentity, featureNames: lock.providers.rolloutFeatures.featureNames };
}

function validateR557V4TrainingReceiptIdentity(training, lock) {
  if (!isR557V4Record(training) || training.schema !== R557_V4_TRAINING_RECEIPT_SCHEMA) {
    fail('R557.4 model-selection authorization requires a training receipt',
      'R557_PRESELECTION_AUTHORIZATION_TRAINING_RECEIPT_REQUIRED');
  }
  const receiptCore = { ...training };
  delete receiptCore.receiptSha256;
  if (sha(training.receiptSha256, 'trainingReceipt.receiptSha256') !== digest(receiptCore)) {
    fail('R557.4 training receipt digest does not reproduce',
      'R557_PRESELECTION_AUTHORIZATION_TRAINING_RECEIPT_DIGEST_MISMATCH');
  }
  const lockedLegalProvider = lock.providers?.legalAction;
  const declaredLegalProvider = training.providers?.legalActionProvider;
  if (!isR557V4Record(declaredLegalProvider)
      || !same(declaredLegalProvider.ids, [lockedLegalProvider?.id])
      || !same(declaredLegalProvider.configSha256s, [lockedLegalProvider?.configSha256])
      || declaredLegalProvider.evidenceTier !== lockedLegalProvider?.evidenceTier
      || declaredLegalProvider.actorLoadoutAuthenticated !== lockedLegalProvider?.actorLoadoutAuthenticated
      || declaredLegalProvider.tier0Eligible !== lockedLegalProvider?.tier0Eligible) {
    fail('R557.4 training receipt legal-action provider declaration differs from the exact preregistered provider',
      'R557_PRESELECTION_AUTHORIZATION_TRAINING_PROVIDER_IDENTITY_MISMATCH');
  }
  if (training.runScope !== 'r557_v4_training_partition_only'
      || training.qualificationEligible !== false
      || training.finalTestAccessed !== false
      || training.calibrationAccessed !== false
      || training.modelSelectionAccessed !== false
      || training.actionSubmissionEnabled !== false
      || typeof training.sourceCommit !== 'string'
      || !/^[a-f0-9]{40}$/i.test(training.sourceCommit)
      || training.runnerSourceSha256 !== lock.sourceSha256['scripts/run_stage_d_training.js']
      || training.trainingLockSha256 !== lock.lockSha256
      || training.trainingLockIdentitySha256 !== lock.identitySha256) {
    fail('R557.4 training receipt is not bound to the exact preregistered training-only run',
      'R557_PRESELECTION_AUTHORIZATION_TRAINING_RECEIPT_BINDING_MISMATCH');
  }
  if (!isR557V4Record(training.candidateCoverage)
      || training.candidateCoverage.scope !== 'known_subset_diagnostic'
      || training.candidateCoverage.disposition !== 'NOT_ESTABLISHED_KNOWN_SUBSET_DIAGNOSTIC_ONLY'
      || training.candidateCoverage.receiptSha256 !== null) {
    fail('R557.4 training coverage disposition differs from the current frozen study',
      'R557_PRESELECTION_AUTHORIZATION_COVERAGE_SCOPE_MISMATCH');
  }
  const source = training.source;
  if (!isR557V4Record(source)
      || source.rootCount !== ROOT_GENERATOR_CONFIG_V4.splitAllocation.training
      || source.rootGeneratorVersion !== ROOT_GENERATOR_VERSION_V4
      || source.seedManifestSha256 !== lock.r557.seedManifestSha256
      || !/^[a-f0-9]{64}$/i.test(source.sourceRootRegistrySha256 || '')
      || !/^[a-f0-9]{64}$/i.test(source.populationRootReceiptRegistrySha256 || '')
      || !Array.isArray(training.cells) || training.cells.length !== 6) {
    fail('R557.4 training receipt does not contain its exact training-only root and cell outputs',
      'R557_PRESELECTION_AUTHORIZATION_TRAINING_RECEIPT_SHAPE_INVALID');
  }
  return source;
}

function verifyR557V4ArtifactAttestation(receiptPath, receipt, workflowPath, sourceCommit, artifactLabel) {
  if (typeof receiptPath !== 'string' || !receiptPath.trim()
      || typeof sourceCommit !== 'string' || !/^[a-f0-9]{40}$/i.test(sourceCommit)) {
    fail(artifactLabel + ' requires an attested receipt file and exact protected-main source commit',
      'R557_TRAINING_ATTESTATION_REQUIRED');
  }
  const resolvedPath = path.resolve(receiptPath);
  let raw;
  let parsed;
  try {
    raw = fs.readFileSync(resolvedPath);
    parsed = JSON.parse(raw.toString('utf8'));
  } catch (_error) {
    fail(artifactLabel + ' receipt file is missing or is not valid JSON',
      'R557_TRAINING_ATTESTATION_REQUIRED');
  }
  if (!same(parsed, receipt)) {
    fail(artifactLabel + ' in-memory receipt differs from the attested file contents',
      'R557_TRAINING_ATTESTATION_CONTENT_MISMATCH');
  }
  const subjectSha256 = crypto.createHash('sha256').update(raw).digest('hex');
  let verificationOutput;
  try {
    const trustedGhPath = trustedRunnerExecutable('/usr/bin/gh', 'GitHub artifact attestation verifier');
    verificationOutput = execFileSync(trustedGhPath, [
      'attestation', 'verify', resolvedPath,
      '--repo', 'AEG-1/veyra-model',
      '--signer-workflow', 'AEG-1/veyra-model/' + workflowPath,
      '--source-ref', 'refs/heads/main',
      '--source-digest', sourceCommit,
      '--format', 'json'
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 });
  } catch (_error) {
    fail(artifactLabel + ' lacks a valid GitHub-signed attestation from the exact protected-main workflow and commit',
      'R557_TRAINING_ATTESTATION_INVALID');
  }
  let verified;
  try {
    verified = JSON.parse(verificationOutput);
  } catch (_error) {
    fail(artifactLabel + ' attestation verifier returned malformed output',
      'R557_TRAINING_ATTESTATION_INVALID');
  }
  const subjectVerified = Array.isArray(verified) && verified.some(entry => {
    const subjects = entry?.verificationResult?.statement?.subject;
    return Array.isArray(subjects) && subjects.some(subject =>
      subject?.digest?.sha256 === subjectSha256);
  });
  if (!subjectVerified) {
    fail(artifactLabel + ' attestation does not bind the exact receipt file bytes',
      'R557_TRAINING_ATTESTATION_SUBJECT_MISMATCH');
  }
  return subjectSha256;
}

function validateR557V4TrainingRootReceipts(training, lock, trainingInventory, lockCells, fixtureResolver = null) {
  // Preselection consumes the signed/attested training artifact. Validate its
  // receipt graph without rerunning the root producer. The 20 source roots and
  // 120 population projections are generated only by protected-main #487;
  // model selection verifies their immutable receipt identities and row hashes.
  const manifest = training?.source?.rootClusterManifest;
  if (!isR557V4Record(manifest)
      || manifest.schema !== ROOT_CLUSTER_MANIFEST_SCHEMA
      || manifest.splitPartitionScope !== 'training'
      || !isR557V4Record(manifest.source)
      || manifest.source.splitPartitionScope !== 'training') {
    fail('R557.4 training receipt root manifest is not training-scoped',
      'R557_PRESELECTION_AUTHORIZATION_ROOT_MANIFEST_INVALID');
  }
  const manifestCore = { ...manifest };
  delete manifestCore.sha256;
  if (sha(manifest.sha256, 'training.rootClusterManifest.sha256') !== digest(manifestCore)) {
    fail('R557.4 training root manifest digest does not reproduce',
      'R557_PRESELECTION_AUTHORIZATION_ROOT_MANIFEST_DIGEST_MISMATCH');
  }
  const split = validateR557V4SplitManifest(manifest.splitManifest, {
    trainingClusters: ROOT_GENERATOR_CONFIG_V4.splitAllocation.training,
    modelSelectionClusters: 0,
    calibrationClusters: 0,
    finalTestClusters: 0
  }, 'R557.4 training', 'R557_PRESELECTION_AUTHORIZATION_SPLIT_MANIFEST_INVALID');

  const expectedConfigSha = getRootGeneratorConfigSha256(ROOT_GENERATOR_VERSION_V4);
  const expectedSeedManifestSha = getSeedManifestSha256(ROOT_GENERATOR_VERSION_V4);
  const simulatorVersion = getCounterfactual().SIMULATION_VERSION;
  if (manifest.source.rootGeneratorId !== lock.r557.rootGeneratorId
      || manifest.source.rootGeneratorVersion !== ROOT_GENERATOR_VERSION_V4
      || manifest.source.rootGeneratorConfigSha256 !== expectedConfigSha
      || manifest.source.rootGeneratorConfigSha256 !== lock.r557.rootGeneratorConfigSha256
      || manifest.source.seedManifestSha256 !== expectedSeedManifestSha
      || manifest.source.seedManifestSha256 !== lock.r557.seedManifestSha256
      || manifest.source.simulatorVersion !== simulatorVersion
      || training.source.seedManifestSha256 !== expectedSeedManifestSha) {
    fail('R557.4 root manifest source identity differs from the exact pinned training lock',
      'R557_PRESELECTION_AUTHORIZATION_ROOT_SOURCE_MISMATCH');
  }
  if (!Array.isArray(trainingInventory?.seeds)
      || trainingInventory.seeds.length !== ROOT_GENERATOR_CONFIG_V4.splitAllocation.training
      || trainingInventory.schema !== R557_V4_TRAINING_SEED_INVENTORY_SCHEMA
      || trainingInventory.splitPartitionScope !== 'training'
      || trainingInventory.seedManifestSha256 !== expectedSeedManifestSha) {
    fail('R557.4 validator requires the exact training-only seed inventory',
      'R557_PRESELECTION_AUTHORIZATION_ROOT_SEED_INVENTORY_INVALID');
  }
  const seedById = new Map();
  for (const seed of trainingInventory.seeds) {
    if (!isR557V4Record(seed) || seed.splitPartition !== 'training'
        || typeof seed.seedId !== 'string' || !seed.seedId
        || !Number.isSafeInteger(seed.seed) || seedById.has(seed.seedId)) {
      fail('R557.4 training inventory contains an invalid or duplicate seed identity',
        'R557_PRESELECTION_AUTHORIZATION_ROOT_SEED_INVALID');
    }
    seedById.set(seed.seedId, seed);
  }
  const expectedSeedIds = [...seedById.keys()].sort();
  if (expectedSeedIds.length !== ROOT_GENERATOR_CONFIG_V4.splitAllocation.training) {
    fail('R557.4 training inventory must contain exactly twenty independent seed identities',
      'R557_PRESELECTION_AUTHORIZATION_ROOT_SEED_INVALID');
  }
  if (!Array.isArray(manifest.cells) || manifest.cells.length !== 6) {
    fail('R557.4 training root manifest must contain all six population/mode cells',
      'R557_PRESELECTION_AUTHORIZATION_ROOT_CELL_MATRIX_INVALID');
  }
  const manifestCells = new Map();
  for (const cell of manifest.cells) {
    const key = cell?.populationId + '::' + cell?.matchMode;
    if (!lockCells.has(key) || manifestCells.has(key)
        || cell.populationContractSha256 !== lockCells.get(key).populationContractSha256
        || !Array.isArray(cell.roots)
        || cell.roots.length !== ROOT_GENERATOR_CONFIG_V4.splitAllocation.training) {
      fail('R557.4 training root cell does not match its locked population contract and 20 roots',
        'R557_PRESELECTION_AUTHORIZATION_ROOT_CELL_INVALID');
    }
    manifestCells.set(key, cell);
  }
  if (!same([...manifestCells.keys()].sort(), [...lockCells.keys()].sort())) {
    fail('R557.4 training root manifest omits a locked population/mode cell',
      'R557_PRESELECTION_AUTHORIZATION_ROOT_CELL_MATRIX_INVALID');
  }
  const schemas = getReceiptSchemas(ROOT_GENERATOR_VERSION_V4);
  const sourceRootsById = new Map();
  // Independence is a state-level property, not just an opaque root ID.
  // A different actor/initiative receipt must not re-label the exact same
  // initial combat state as another independent training cluster.
  const stateClusterByHash = new Map();
  const rootsByCell = new Map();
  const populationRootReceiptRegistry = [];
  const trainingClusters = split.trainingClusters.slice().sort();

  for (const key of [...lockCells.keys()].sort()) {
    const lockCell = lockCells.get(key);
    const contract = lockCell.populationContract;
    const manifestCell = manifestCells.get(key);
    const rootsByCluster = new Map();
    const seenSeeds = new Set();
    for (const rawRoot of manifestCell.roots) {
      const sourceReceipt = rawRoot?.sourceRootReceipt;
      if (!isR557V4Record(sourceReceipt) || sourceReceipt.schema !== schemas.sourceReceipt) {
        fail('R557.4 source-root receipt schema is invalid: ' + key,
          'R557_PRESELECTION_AUTHORIZATION_ROOT_RECEIPT_INVALID');
      }
      const sourceReceiptCore = { ...sourceReceipt };
      delete sourceReceiptCore.sha256;
      if (sha(sourceReceipt.sha256, key + '.sourceRootReceipt.sha256') !== digest(sourceReceiptCore)) {
        fail('R557.4 source-root receipt digest does not reproduce: ' + key,
          'R557_PRESELECTION_AUTHORIZATION_ROOT_RECEIPT_MISMATCH');
      }
      const identity = sourceReceipt.identity;
      if (!isR557V4Record(identity) || identity.schema !== schemas.sourceIdentity
          || identity.rootGeneratorId !== lock.r557.rootGeneratorId
          || identity.rootGeneratorVersion !== ROOT_GENERATOR_VERSION_V4
          || identity.rootGeneratorConfigSha256 !== expectedConfigSha
          || identity.seedManifestSha256 !== expectedSeedManifestSha
          || identity.simulatorVersion !== simulatorVersion
          || identity.splitPartition !== 'training'
          || !/^[a-f0-9]{64}$/i.test(identity.initialStateSha256 || '')
          || !/^[a-f0-9]{64}$/i.test(identity.initiativeOrderSha256 || '')
          || typeof identity.initialActorId !== 'string' || !identity.initialActorId) {
        fail('R557.4 source-root identity does not bind the exact training generator/seed/simulator: ' + key,
          'R557_PRESELECTION_AUTHORIZATION_ROOT_SOURCE_MISMATCH');
      }
      const seed = seedById.get(identity.seedId);
      if (!seed || seed.seed !== identity.seed || seed.splitPartition !== identity.splitPartition
          || seenSeeds.has(identity.seedId)) {
        fail('R557.4 training root receipt contains a missing, duplicate or later-split seed: ' + key,
          'R557_PRESELECTION_AUTHORIZATION_ROOT_SEED_INVALID');
      }
      seenSeeds.add(identity.seedId);
      const sourceRootIdentitySha256 = digest(identity);
      const clusterId = digest({
        schema: schemas.clusterIdentity,
        sourceRootIdentitySha256
      });
      if (sourceReceipt.sourceRootIdentitySha256 !== sourceRootIdentitySha256
          || sourceReceipt.clusterId !== clusterId
          || rawRoot.sourceRootIdentitySha256 !== sourceRootIdentitySha256
          || rawRoot.clusterId !== clusterId
          || rawRoot.sourceRootReceiptSha256 !== sourceReceipt.sha256) {
        fail('R557.4 source-root receipt identity/cluster binding does not reproduce: ' + key,
          'R557_PRESELECTION_AUTHORIZATION_ROOT_RECEIPT_MISMATCH');
      }

      const priorStateCluster = stateClusterByHash.get(identity.initialStateSha256.toLowerCase());
      if (priorStateCluster !== undefined && priorStateCluster !== clusterId) {
        fail('identical training initial states cannot be counted as distinct independent source-root clusters',
          'R557_PRESELECTION_AUTHORIZATION_ROOT_STATE_ALIAS');
      }
      stateClusterByHash.set(identity.initialStateSha256.toLowerCase(), clusterId);

      const priorSource = sourceRootsById.get(sourceRootIdentitySha256);
      if (priorSource && (priorSource.clusterId !== clusterId
          || priorSource.seedId !== seed.seedId
          || !same(priorSource.sourceRootReceipt, sourceReceipt))) {
        fail('R557.4 source-root identity changes across population/mode cells',
          'R557_PRESELECTION_AUTHORIZATION_ROOT_CROSS_CELL_MISMATCH');
      }
      if (!priorSource) {
        sourceRootsById.set(sourceRootIdentitySha256, {
          sourceRootIdentitySha256,
          clusterId,
          seedId: seed.seedId,
          seedEntry: seed,
          sourceRootReceiptSha256: sourceReceipt.sha256,
          sourceRootReceipt: sourceReceipt
        });
      }

      const populationReceipt = rawRoot.populationRootReceipt;
      if (!isR557V4Record(populationReceipt) || populationReceipt.schema !== schemas.populationReceipt) {
        fail('R557.4 population-root receipt schema is invalid: ' + key,
          'R557_PRESELECTION_AUTHORIZATION_ROOT_RECEIPT_INVALID');
      }
      const populationReceiptCore = { ...populationReceipt };
      delete populationReceiptCore.sha256;
      if (sha(populationReceipt.sha256, key + '.populationRootReceipt.sha256')
          !== digest(populationReceiptCore)) {
        fail('R557.4 population-root receipt digest does not reproduce: ' + key,
          'R557_PRESELECTION_AUTHORIZATION_ROOT_RECEIPT_MISMATCH');
      }
      if (populationReceipt.sourceRootIdentitySha256 !== sourceRootIdentitySha256
          || populationReceipt.sourceRootReceiptSha256 !== sourceReceipt.sha256
          || populationReceipt.clusterId !== clusterId
          || populationReceipt.rootGeneratorId !== lock.r557.rootGeneratorId
          || populationReceipt.rootGeneratorVersion !== ROOT_GENERATOR_VERSION_V4
          || populationReceipt.rootGeneratorConfigSha256 !== expectedConfigSha
          || populationReceipt.seedManifestSha256 !== expectedSeedManifestSha
          || populationReceipt.seedId !== seed.seedId || populationReceipt.seed !== seed.seed
          || populationReceipt.splitPartition !== 'training'
          || populationReceipt.simulatorVersion !== simulatorVersion
          || populationReceipt.populationId !== contract.populationId
          || populationReceipt.matchMode !== contract.matchMode
          || populationReceipt.populationContractSha256 !== lockCell.populationContractSha256
          || !same(populationReceipt.controllerCounts, contract.controllerCounts)
          || !same(populationReceipt.startingAliveCounts, contract.startingAliveCounts)
          || !/^[a-f0-9]{64}$/i.test(populationReceipt.initialStateSha256 || '')
          || rawRoot.initialStateSha256 !== populationReceipt.initialStateSha256
          || rawRoot.populationRootReceiptSha256 !== populationReceipt.sha256) {
        fail('R557.4 population-root receipt does not bind its exact seed/cell/state identity: ' + key,
          'R557_PRESELECTION_AUTHORIZATION_ROOT_RECEIPT_MISMATCH');
      }
      const actorMatch = /^(ally|enemy)-([1-5])$/.exec(identity.initialActorId);
      if (!actorMatch) {
        fail('R557.4 source-root actor identity is malformed: ' + key,
          'R557_PRESELECTION_AUTHORIZATION_ROOT_ACTOR_INVALID');
      }
      const actorSide = actorMatch[1];
      const actorPosition = Number(actorMatch[2]);
      const controllerCounts = contract.controllerCounts[actorSide];
      const expectedController = actorPosition <= controllerCounts.engine ? 'engine'
        : actorPosition <= controllerCounts.engine + controllerCounts.gameAi ? 'game_ai'
          : actorPosition <= controllerCounts.engine + controllerCounts.gameAi + controllerCounts.player
            ? 'player' : null;
      const expectedPopulationActorId = expectedController
        ? actorSide + ':' + contract.populationId + ':' + expectedController + ':' + actorPosition : null;
      if (!expectedPopulationActorId || populationReceipt.initialActorId !== expectedPopulationActorId) {
        fail('R557.4 population-root initial actor is not the projection of its source-root actor: ' + key,
          'R557_PRESELECTION_AUTHORIZATION_ROOT_ACTOR_INVALID');
      }

      // The training receipt must carry the exact projected state and scenario
      // identity needed by the later pair ledger. The selection workflow may
      // validate these attested values, but it must never regenerate the root.
      const teamSize = contract.matchMode === '1v1' ? 1 : 5;
      const expectedInitiativeOrder = [];
      for (const side of actorSide === 'ally' ? ['ally', 'enemy'] : ['enemy', 'ally']) {
        const counts = contract.controllerCounts[side];
        for (let position = 1; position <= teamSize; position += 1) {
          const controller = position <= counts.engine ? 'engine'
            : position <= counts.engine + counts.gameAi ? 'game_ai'
              : position <= counts.engine + counts.gameAi + counts.player ? 'player' : null;
          if (!controller) {
            fail('R557.4 population initiative order has an uncovered controller slot: ' + key,
              'R557_PRESELECTION_AUTHORIZATION_ROOT_ACTOR_INVALID');
          }
          expectedInitiativeOrder.push(
            side + ':' + contract.populationId + ':' + controller + ':' + position
          );
        }
      }
      const initialStateSnapshot = rawRoot.initialStateSnapshot;
      const snapshotIds = Array.isArray(initialStateSnapshot)
        ? initialStateSnapshot.map(unit => unit && typeof unit.id === 'string' ? unit.id : null).sort()
        : [];
      const expectedSnapshotIds = expectedInitiativeOrder.slice().sort();
      const expectedScenarioId = 'r557:' + seed.seedId + ':' + contract.populationId + ':' + contract.matchMode;
      if (rawRoot.scenarioId !== expectedScenarioId
          || rawRoot.initialActorId !== expectedPopulationActorId
          || rawRoot.randomSeed !== seed.seed
          || !Array.isArray(rawRoot.initiativeOrder)
          || !same(rawRoot.initiativeOrder, expectedInitiativeOrder)
          || rawRoot.initiativeOrderSha256 !== digest(expectedInitiativeOrder)
          || !Array.isArray(initialStateSnapshot)
          || initialStateSnapshot.length !== teamSize * 2
          || !same(snapshotIds, expectedSnapshotIds)
          || digest(initialStateSnapshot) !== populationReceipt.initialStateSha256
          || rawRoot.syntheticOnly !== true
          || rawRoot.sourceEvidenceSha256 !== null) {
        fail('R557.4 training root manifest must preserve the attested synthetic population snapshot and scenario identity: ' + key,
          'R557_PRESELECTION_AUTHORIZATION_ROOT_SNAPSHOT_INVALID');
      }
      if (fixtureResolver !== null) {
        if (!(fixtureResolver.sourceRootsBySeedId instanceof Map)
            || !(fixtureResolver.populationScenariosByCellAndSeedId instanceof Map)) {
          fail('R557.4 test fixture resolver is malformed',
            'R557_PRESELECTION_AUTHORIZATION_TEST_FIXTURE_INVALID');
        }
        const fixtureSourceRoot = fixtureResolver.sourceRootsBySeedId.get(seed.seedId);
        const fixtureScenario = fixtureResolver.populationScenariosByCellAndSeedId.get(key + '::' + seed.seedId);
        if (!fixtureSourceRoot || !fixtureScenario
            || !same(fixtureSourceRoot.sourceRootReceipt, sourceReceipt)
            || !same(fixtureScenario.populationRootReceipt, populationReceipt)
            || !same(fixtureScenario.initialState, initialStateSnapshot)
            || fixtureScenario.scenarioId !== expectedScenarioId
            || fixtureScenario.initialActorId !== expectedPopulationActorId
            || fixtureScenario.randomSeed !== seed.seed
            || !same(fixtureScenario.initiativeOrder, expectedInitiativeOrder)) {
          fail('R557.4 fixed test fixture does not match its receipt graph: ' + key,
            'R557_PRESELECTION_AUTHORIZATION_TEST_FIXTURE_MISMATCH');
        }
      }
      if (rootsByCluster.has(clusterId)) {
        fail('R557.4 training cell duplicates an independent source-root cluster: ' + key,
          'R557_PRESELECTION_AUTHORIZATION_ROOT_CLUSTER_DUPLICATE');
      }

      rootsByCluster.set(clusterId, {
        clusterId,
        sourceRootIdentitySha256,
        sourceRootReceiptSha256: sourceReceipt.sha256,
        sourceRootReceipt: sourceReceipt,
        populationRootReceiptSha256: populationReceipt.sha256,
        populationRootReceipt: populationReceipt,
        initialStateSha256: populationReceipt.initialStateSha256,
        initialStateSnapshot,
        scenarioId: expectedScenarioId,
        initialActorId: expectedPopulationActorId,
        initiativeOrder: expectedInitiativeOrder,
        randomSeed: seed.seed,
        syntheticOnly: true
      });
      populationRootReceiptRegistry.push({
        cellKey: key,
        sourceRootIdentitySha256,
        populationRootReceiptSha256: populationReceipt.sha256,
        initialStateSha256: populationReceipt.initialStateSha256
      });
    }
    if (seenSeeds.size !== trainingInventory.seeds.length
        || !same([...seenSeeds].sort(), trainingInventory.seeds.map(row => row.seedId).sort())
        || !same([...rootsByCluster.keys()].sort(), trainingClusters)) {
      fail('R557.4 training cell does not cover the exact 20 independent training roots: ' + key,
        'R557_PRESELECTION_AUTHORIZATION_ROOT_INVENTORY_INCOMPLETE');
    }
    rootsByCell.set(key, rootsByCluster);
  }

  const sourceRootRegistry = [...sourceRootsById.values()].map(root => ({
    sourceRootIdentitySha256: root.sourceRootIdentitySha256,
    clusterId: root.clusterId,
    sourceRootReceiptSha256: root.sourceRootReceiptSha256
  })).sort((left, right) => left.sourceRootIdentitySha256.localeCompare(right.sourceRootIdentitySha256));
  populationRootReceiptRegistry.sort((left, right) =>
    (left.cellKey + '::' + left.sourceRootIdentitySha256)
      .localeCompare(right.cellKey + '::' + right.sourceRootIdentitySha256));
  const populationMatrixSha256 = digest([...manifestCells.values()].map(cell => ({
    populationId: cell.populationId,
    matchMode: cell.matchMode,
    populationContractSha256: cell.populationContractSha256
  })).sort((left, right) =>
    (left.populationId + '::' + left.matchMode)
      .localeCompare(right.populationId + '::' + right.matchMode)));
  const sourceRootRegistrySha256 = digest(sourceRootRegistry);
  const populationRootReceiptRegistrySha256 = digest(populationRootReceiptRegistry);
  if (manifest.populationMatrixSha256 !== populationMatrixSha256
      || manifest.source.sourceRootRegistrySha256 !== sourceRootRegistrySha256
      || training.source.sourceRootRegistrySha256 !== sourceRootRegistrySha256
      || training.source.populationRootReceiptRegistrySha256 !== populationRootReceiptRegistrySha256) {
    fail('R557.4 training receipt source registries do not reconcile to the receipt graph',
      'R557_PRESELECTION_AUTHORIZATION_ROOT_REGISTRY_MISMATCH');
  }
  return {
    manifest,
    manifestSha256: manifest.sha256,
    source: manifest.source,
    trainingClusters,
    rootsByCell
  };
}

function validateR557V4TrainingCellPairDispositionLedger(
  cell, lockCell, rootsByCluster, rootClusterManifestSha256, providerIdentity, selfPlayBudget,
  expectedLegalActionProvider
) {
  const expectedRootCount = ROOT_GENERATOR_CONFIG_V4.splitAllocation.training;
  const maxPlies = selfPlayBudget?.maxPlies;
  const maxPairs = selfPlayBudget?.maxPairs;
  if (!Number.isSafeInteger(maxPlies) || maxPlies < 1 || maxPairs !== expectedRootCount
      || selfPlayBudget?.seatSwapped !== true) {
    fail('R557.4 self-play budget must execute all 20 training roots with seat-swapped pairs',
      'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_BUDGET_INVALID');
  }
  const failLedger = (message, code = 'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_INVALID') =>
    fail(message, code);
  const tournament = cell?.tournament;
  if (!isR557V4Record(tournament) || !isR557V4Record(tournament.metadata)
      || !(rootsByCluster instanceof Map) || rootsByCluster.size !== expectedRootCount
      || cell.sourceRootCount !== expectedRootCount
      || tournament.scheduledPairCount !== expectedRootCount
      || !Array.isArray(tournament.pairResults)
      || !Array.isArray(tournament.blockedMatches)
      || tournament.completedPairCount !== tournament.pairResults.length
      || tournament.blockedPairCount !== tournament.blockedMatches.length
      || tournament.pairResults.length + tournament.blockedMatches.length !== expectedRootCount) {
    failLedger('R557.4 tournament must preserve exactly one completed/blocked disposition for each of its 20 scheduled training roots',
      'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_COVERAGE_INVALID');
  }

  const policyA = lockCell?.policies?.A;
  const policyB = lockCell?.policies?.B;
  const expectedProviderSha256 = digest(providerIdentity);
  const metadata = tournament.metadata;
  const expectedProvenance = {
    kind: 'engine_self_play',
    humanActionLabels: false,
    historicalWinnerLabel: false
  };
  const cellPolicyA = cell.policyIdentities?.policyA;
  const cellPolicyB = cell.policyIdentities?.policyB;
  const legalProvider = cell.legalActionProvider;
  if (!isR557V4Record(expectedLegalActionProvider)
      || legalProvider?.id !== expectedLegalActionProvider.id
      || legalProvider?.configSha256 !== expectedLegalActionProvider.configSha256
      || legalProvider?.actorLoadoutAuthenticated !== expectedLegalActionProvider.actorLoadoutAuthenticated
      || legalProvider?.tier0Eligible !== expectedLegalActionProvider.tier0Eligible) {
    failLedger('R557.4 cell legal-action provider differs from the exact preregistered synthetic-only provider',
      'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_LEGAL_PROVIDER_MISMATCH');
  }
  const metadataProvider = metadata.rolloutFeatureProviderIdentity;
  const metadataLegalProvider = metadata.legalActionProvider;
  if (metadata.schema !== 'veyra.engine_selfplay_tournament_research274.v1'
      || !same(metadata.provenance, expectedProvenance)
      || metadata.simulatorVersion !== lockCell.populationContract?.simulatorVersion
      || !same(metadata.policies?.A, policyA)
      || !same(metadata.policies?.B, policyB)
      || !same(cellPolicyA, policyA)
      || !same(cellPolicyB, policyB)
      || !isR557V4Record(legalProvider)
      || typeof legalProvider.id !== 'string' || !legalProvider.id.trim()
      || !/^[a-f0-9]{64}$/i.test(legalProvider.configSha256 || '')
      || legalProvider.actorLoadoutAuthenticated !== false
      || legalProvider.tier0Eligible !== false
      || metadataLegalProvider?.id !== legalProvider.id
      || metadataLegalProvider?.configSha256 !== legalProvider.configSha256
      || !same(metadataProvider, providerIdentity)
      || metadata.rolloutFeatureProviderIdentitySha256 !== expectedProviderSha256) {
    failLedger('R557.4 tournament provider, policy or simulator identity differs from the exact training cell',
      'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_IDENTITY_MISMATCH');
  }

  const rootsBySourceIdentity = new Map();
  const rootsByScenarioId = new Map();
  for (const [clusterId, root] of rootsByCluster) {
    if (!isR557V4Record(root)
        || root.clusterId !== clusterId
        || typeof root.scenarioId !== 'string' || !root.scenarioId.trim()
        || !Number.isSafeInteger(root.randomSeed)
        || !Array.isArray(root.initialStateSnapshot)
        || digest(root.initialStateSnapshot) !== root.initialStateSha256
        || typeof root.initialActorId !== 'string' || !root.initialActorId.trim()
        || !Array.isArray(root.initiativeOrder)
        || root.syntheticOnly !== true
        || !/^[a-f0-9]{64}$/i.test(root.sourceRootIdentitySha256 || '')
        || !/^[a-f0-9]{64}$/i.test(root.sourceRootReceiptSha256 || '')
        || !/^[a-f0-9]{64}$/i.test(root.populationRootReceiptSha256 || '')
        || !/^[a-f0-9]{64}$/i.test(root.initialStateSha256 || '')
        || rootsBySourceIdentity.has(root.sourceRootIdentitySha256)
        || rootsByScenarioId.has(root.scenarioId)) {
      failLedger('R557.4 regenerated training-root inventory is ambiguous for pair disposition',
        'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_ROOT_IDENTITY_INVALID');
    }
    rootsBySourceIdentity.set(root.sourceRootIdentitySha256, root);
    rootsByScenarioId.set(root.scenarioId, root);
  }

  const disposedClusters = new Set();
  const completedPairClusters = new Map();
  const completedPairOutcomes = new Map();
  const pairIds = new Set();
  const terminalOutcomeCounts = {
    policyAWins: 0,
    policyBWins: 0,
    draws: 0,
    unclassified: 0
  };
  for (const pairResult of tournament.pairResults) {
    const pair = pairResult?.pair;
    if (!isR557V4Record(pair) || !Array.isArray(pairResult.results)
        || pairResult.results.length !== 2 || !Array.isArray(pairResult.games)
        || pairResult.games.length !== 2) {
      failLedger('R557.4 completed pair must retain its two seat-swapped terminal results and game receipts',
        'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_COMPLETED_PAIR_INVALID');
    }
    const root = rootsBySourceIdentity.get(pair.sourceRootIdentitySha256);
    if (!root || disposedClusters.has(root.clusterId)
        || pair.initialStateSha256 !== root.initialStateSha256
        || pair.sourceRootReceiptSha256 !== root.sourceRootReceiptSha256
        || pair.populationRootReceiptSha256 !== root.populationRootReceiptSha256
        || pair.rootClusterManifestSha256 !== rootClusterManifestSha256
        || pair.seed !== root.randomSeed
        || pair.complete !== true || pair.terminal !== true
        || !same(pair.provenance, expectedProvenance)
        || !same(pair.policyA, policyA) || !same(pair.policyB, policyB)
        || !same(pair.rolloutFeatureProviderIdentity, providerIdentity)
        || pair.rolloutFeatureProviderIdentitySha256 !== expectedProviderSha256
        || !/^[a-f0-9]{64}$/i.test(pair.pairId || '')
        || !/^[a-f0-9]{64}$/i.test(pair.scenarioSha256 || '')
        || !/^[a-f0-9]{64}$/i.test(pair.simulatorConfigSha256 || '')
        || pairIds.has(pair.pairId)) {
      failLedger('R557.4 completed pair is not bound to exactly one regenerated training root and the locked policy/provider',
        'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_PAIR_BINDING_MISMATCH');
    }

    // Recompute the R273 scenario, simulator and paired-policy identities from
    // the regenerated root and locked providers; do not trust claimed digests.
    const expectedScenarioSha256 = digest({
      scenarioId: root.scenarioId,
      initialState: root.initialStateSnapshot,
      initialActorId: root.initialActorId,
      initiativeOrder: root.initiativeOrder.map(String),
      randomSeed: root.randomSeed,
      syntheticOnly: true,
      sourceEvidenceSha256: null,
      rootProvenance: {
        sourceRootIdentitySha256: root.sourceRootIdentitySha256,
        sourceRootReceiptSha256: root.sourceRootReceiptSha256,
        populationRootReceiptSha256: root.populationRootReceiptSha256,
        rootClusterManifestSha256
      }
    });
    const expectedSimulatorConfigSha256 = digest({
      simulationVersion: lockCell.populationContract.simulatorVersion,
      legalActionProviderId: legalProvider.id,
      legalActionProviderConfigHash: legalProvider.configSha256.toLowerCase(),
      maxPlies,
      deterministicNoLuck: true,
      chaosOwnerStartProviderId: null,
      chaosOwnerStartProviderConfigHash: null
    });
    const canonicalPolicies = [policyA, policyB].slice().sort((left, right) =>
      r557V4PolicyKey(left).localeCompare(r557V4PolicyKey(right)));
    const expectedPairId = digest({
      policies: canonicalPolicies,
      initialStateSha256: root.initialStateSha256,
      scenarioSha256: expectedScenarioSha256,
      simulatorConfigSha256: expectedSimulatorConfigSha256,
      seed: root.randomSeed,
      rolloutFeatureProviderIdentity: providerIdentity
    });
    if (pair.scenarioSha256 !== expectedScenarioSha256
        || pair.simulatorConfigSha256 !== expectedSimulatorConfigSha256
        || pair.pairId !== expectedPairId) {
      fail('R557.4 completed pair scenario, simulator and pair digests must reproduce from its exact root and locked inputs',
        'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_PAIR_IDENTITY_MISMATCH');
    }

    const expectedSeats = [['ally', 'enemy'], ['enemy', 'ally']];
    for (let resultIndex = 0; resultIndex < pairResult.results.length; resultIndex += 1) {
      const result = pairResult.results[resultIndex];
      const game = pairResult.games[resultIndex];
      const expectedAllyPolicy = resultIndex === 0 ? policyA : policyB;
      const expectedEnemyPolicy = resultIndex === 0 ? policyB : policyA;
      const validOutcome = game?.winnerSide === 'draw'
        ? game.draw === true && game.outcomeKnown === true
        : ['ally', 'enemy'].includes(game?.winnerSide)
          && game.draw === false && game.outcomeKnown === true;
      const expectedWinner = game?.winnerSide === 'draw' ? 'draw'
        : game?.winnerSide === result?.policyASeat ? 'A' : 'B';
      if (!isR557V4Record(result) || !isR557V4Record(game)
          || result.complete !== true || result.terminal !== true
          || result.policyASeat !== expectedSeats[resultIndex][0]
          || result.policyBSeat !== expectedSeats[resultIndex][1]
          || result.winner !== expectedWinner
          || result.initialStateSha256 !== pair.initialStateSha256
          || result.scenarioSha256 !== pair.scenarioSha256
          || result.seed !== pair.seed
          || result.simulatorConfigSha256 !== pair.simulatorConfigSha256
          || !/^[a-f0-9]{64}$/i.test(result.terminalStateSha256 || '')
          || game.complete !== true || game.terminal !== true || !validOutcome
          || game.scenarioId !== root.scenarioId
          || game.initialStateCluster !== root.clusterId
          || game.initialStateHash !== root.initialStateSha256
          || game.randomSeed !== root.randomSeed
          || !Number.isSafeInteger(game.actionCount) || game.actionCount < 0 || game.actionCount > maxPlies
          || game.simulatorVersion !== lockCell.populationContract.simulatorVersion
          || game.legalActionProviderId !== legalProvider.id
          || game.legalActionProviderConfigHash !== legalProvider.configSha256
          || !same(game.policies?.ally, expectedAllyPolicy)
          || !same(game.policies?.enemy, expectedEnemyPolicy)
          || game.deterministicNoLuck !== true
          || game.actorObservableSelectorBoundaryEnforced !== true
          || game.finalStateHash !== result.terminalStateSha256) {
        failLedger('R557.4 completed pair must bind two complete, seat-swapped terminal games to exact root/provider/policy identities',
          'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_TERMINAL_RESULT_INVALID');
      }
      if (result.winner === 'A') terminalOutcomeCounts.policyAWins += 1;
      else if (result.winner === 'B') terminalOutcomeCounts.policyBWins += 1;
      else terminalOutcomeCounts.draws += 1;
    }
    const policyAOutcomes = [];
    const policyBOutcomes = [];
    for (let gameIndex = 0; gameIndex < pairResult.results.length; gameIndex += 1) {
      const result = pairResult.results[gameIndex];
      const actionCount = pairResult.games[gameIndex].actionCount;
      if (result.winner === 'draw') {
        policyAOutcomes.push({ outcome: 'draw', terminalStateSha256: result.terminalStateSha256, actionCount });
        policyBOutcomes.push({ outcome: 'draw', terminalStateSha256: result.terminalStateSha256, actionCount });
      } else if (result.winner === 'A') {
        policyAOutcomes.push({ outcome: 'ally', terminalStateSha256: result.terminalStateSha256, actionCount });
        policyBOutcomes.push({ outcome: 'enemy', terminalStateSha256: result.terminalStateSha256, actionCount });
      } else {
        policyAOutcomes.push({ outcome: 'enemy', terminalStateSha256: result.terminalStateSha256, actionCount });
        policyBOutcomes.push({ outcome: 'ally', terminalStateSha256: result.terminalStateSha256, actionCount });
      }
    }
    completedPairOutcomes.set(pair.pairId, {
      A: policyAOutcomes,
      B: policyBOutcomes
    });
    disposedClusters.add(root.clusterId);
    pairIds.add(pair.pairId);
    completedPairClusters.set(pair.pairId, root.clusterId);
  }

  for (const blocked of tournament.blockedMatches) {
    if (!isR557V4Record(blocked)
        || typeof blocked.scenarioId !== 'string' || !blocked.scenarioId.trim()
        || typeof blocked.initialStateCluster !== 'string' || !blocked.initialStateCluster.trim()
        || typeof blocked.code !== 'string' || !/^[A-Z0-9_]{1,100}$/.test(blocked.code)
        || typeof blocked.message !== 'string' || !blocked.message.trim()) {
      failLedger('R557.4 blocked training root must retain its scenario, cluster, failure code and reason',
        'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_BLOCKED_DISPOSITION_INVALID');
    }
    const root = rootsByScenarioId.get(blocked.scenarioId);
    if (!root || root.clusterId !== blocked.initialStateCluster || disposedClusters.has(root.clusterId)) {
      failLedger('R557.4 blocked disposition is not bound to one previously unclassified training root',
        'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_BLOCKED_ROOT_MISMATCH');
    }
    if (blocked.terminalDiagnostic != null) {
      const diagnostic = blocked.terminalDiagnostic;
      if (!isR557V4Record(diagnostic)
          || diagnostic.schema !== 'veyra.engine_selfplay.terminal_blocker_diagnostic.v1'
          || diagnostic.disposition !== 'unknown_terminal_outcome_not_scored'
          || !isR557V4Record(diagnostic.outcome)
          || diagnostic.outcome.outcomeKnown !== false
          || diagnostic.outcome.winnerSide !== null
          || diagnostic.outcome.draw !== null) {
        failLedger('R557.4 blocked terminal diagnostic must preserve unknown outcome without fabricating a result',
          'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_TERMINAL_DIAGNOSTIC_INVALID');
      }
    }
    disposedClusters.add(root.clusterId);
  }

  if (disposedClusters.size !== expectedRootCount
      || !same([...disposedClusters].sort(), [...rootsByCluster.keys()].sort())
      || !isR557V4Record(tournament.terminalOutcomeCounts)
      || !same(tournament.terminalOutcomeCounts, terminalOutcomeCounts)) {
    failLedger('R557.4 completed and blocked pair receipts do not form the exact 20-root disposition ledger',
      'R557_PRESELECTION_AUTHORIZATION_PAIR_LEDGER_COVERAGE_INVALID');
  }
  return { completedPairClusters, completedPairOutcomes, completedPairCount: pairIds.size, blockedPairCount: tournament.blockedMatches.length,
    maxPlies };
}


function validateR557V4TrainingRolloutPairOutcomeCoverage(rollouts, policyRole, pairLedger) {
  const expectedByPair = pairLedger?.completedPairOutcomes;
  const maxPlies = pairLedger?.maxPlies;
  if (!Array.isArray(rollouts) || !(expectedByPair instanceof Map)
      || (policyRole !== 'A' && policyRole !== 'B')
      || !Number.isSafeInteger(maxPlies) || maxPlies < 1) {
    fail('R557.4 WPR rollout reconciliation requires the exact completed-pair ledger, policy role and self-play budget',
      'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_LEDGER_INVALID');
  }
  const observedByPair = new Map();
  for (const row of rollouts) {
    const expectedGames = expectedByPair.get(row?.pairId)?.[policyRole];
    const gameIndex = row?.pairGameIndex;
    if (!Array.isArray(expectedGames) || expectedGames.length !== 2
        || !Number.isSafeInteger(gameIndex) || gameIndex < 0 || gameIndex > 1
        || !['ally', 'enemy', 'draw'].includes(row.outcome)
        || !/^[a-f0-9]{64}$/i.test(row.terminalStateSha256 || '')
        || !/^[a-f0-9]{64}$/i.test(row.decisionStateSha256 || '')
        || !Number.isSafeInteger(row.decisionPly) || row.decisionPly < -1 || row.decisionPly >= maxPlies) {
      fail('R557.4 WPR row references an unknown pair/game or malformed decision/outcome identity',
        'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_OUTCOME_MISMATCH');
    }
    const expectedGame = expectedGames[gameIndex];
    if (!isR557V4Record(expectedGame)
        || !Number.isSafeInteger(expectedGame.actionCount)
        || (row.decisionPly === -1
          ? row.decisionSource !== 'initial_state_root_fallback'
          : row.decisionSource !== 'actual_decision' || row.decisionPly >= expectedGame.actionCount)
        || row.outcome !== expectedGame.outcome
        || row.terminalStateSha256 !== expectedGame.terminalStateSha256) {
      fail('R557.4 WPR row decision source/ply, outcome and terminal hash must match its exact seat-swapped game',
        'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_OUTCOME_MISMATCH');
    }
    let observed = observedByPair.get(row.pairId);
    if (!observed) {
      observed = [
        { count: 0, decisionStateHashes: new Set(), fallbackSeen: false },
        { count: 0, decisionStateHashes: new Set(), fallbackSeen: false }
      ];
      observedByPair.set(row.pairId, observed);
    }
    const gameObserved = observed[gameIndex];
    if ((row.decisionPly === -1 && gameObserved.count !== 0)
        || (row.decisionPly !== -1 && gameObserved.fallbackSeen)) {
      fail('R557.4 initial-state fallback cannot be mixed with actual decision rows for one policy/game',
        'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_DECISION_SOURCE_CONFLICT');
    }
    if (gameObserved.decisionStateHashes.has(row.decisionStateSha256)) {
      fail('R557.4 WPR training pair repeats a decision-state row for the same seat-swapped game',
        'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_ROW_DUPLICATE');
    }
    gameObserved.decisionStateHashes.add(row.decisionStateSha256);
    gameObserved.count += 1;
    if (row.decisionPly === -1) gameObserved.fallbackSeen = true;
  }

  for (const [pairId, expectedPair] of expectedByPair) {
    const expectedGames = expectedPair[policyRole];
    const observed = observedByPair.get(pairId);
    if (!observed || !Array.isArray(expectedGames) || expectedGames.length !== 2
        || observed[0].count < 1 || observed[1].count < 1) {
      fail('R557.4 fitted WPR rows must cover both seat-swapped terminal games for every completed training pair',
        'R557_PRESELECTION_AUTHORIZATION_WPR_PAIR_COVERAGE_INCOMPLETE');
    }
  }
  return { completedPairCount: expectedByPair.size, rolloutRowCount: rollouts.length };
}

function validateR557V4TrainingRolloutPairOutcomeCoverageForTest(rollouts, policyRole, pairLedger) {
  return validateR557V4TrainingRolloutPairOutcomeCoverage(rollouts, policyRole, pairLedger);
}

function validateR557V4TrainingCellPairDispositionLedgerForTest(
  cell, lockCell, rootsByCluster, rootClusterManifestSha256, providerIdentity, selfPlayBudget,
  expectedLegalActionProvider
) {
  return validateR557V4TrainingCellPairDispositionLedger(
    cell, lockCell, rootsByCluster, rootClusterManifestSha256, providerIdentity, selfPlayBudget,
    expectedLegalActionProvider
  );
}
function validateR557V4TrainingReceiptIdentityForTest(training, lock) {
  return validateR557V4TrainingReceiptIdentity(training, lock);
}
function validateR557V4TrainingRootReceiptsForTest(
  training, lock, trainingInventory, lockCells, fixtureResolver = null
) {
  if (fixtureResolver !== null
      && (!isR557V4Record(fixtureResolver)
        || !(fixtureResolver.sourceRootsBySeedId instanceof Map)
        || !(fixtureResolver.populationScenariosByCellAndSeedId instanceof Map))) {
    fail('R557.4 test fixture resolver must use explicit source/population lookup maps',
      'R557_PRESELECTION_AUTHORIZATION_TEST_FIXTURE_INVALID');
  }
  return validateR557V4TrainingRootReceipts(
    training, lock, trainingInventory, lockCells, fixtureResolver
  );
}
function validateR557V4TrainingPolicyRowsForTest(training, lock, rootInventory, providerIdentity) {
  return validateR557V4TrainingPolicyRows(training, lock, rootInventory, providerIdentity);
}
function validateR557V4PreselectionGateForTest(gate) {
  return validateR557V4PreselectionGate(gate);
}
function validateR557V4PreselectionForTest(training, lock, gate, shortlist, fixtureResolver = null) {
  const trainingInventory = getTrainingSeedInventory(ROOT_GENERATOR_VERSION_V4);
  const lockContext = validateR557V4TrainingLock(lock, trainingInventory);
  validateR557V4TrainingReceiptIdentity(training, lock);
  const rootInventory = validateR557V4TrainingRootReceipts(
    training, lock, trainingInventory, lockContext.lockCells, fixtureResolver
  );
  const policyContext = validateR557V4TrainingPolicyRows(
    training, lock, rootInventory, lockContext.providerIdentity
  );
  validateR557V4PreselectionAgainstTraining(
    training, lock, gate, shortlist, lockContext, rootInventory, policyContext
  );
  return Object.freeze({ rootInventory, policyContext });
}

function getR557V4IndependentSourceMatchClusterIds(rollouts, rootsByCluster) {
  if (!Array.isArray(rollouts) || !(rootsByCluster instanceof Map)) return [];
  const clusters = new Set();
  for (const row of rollouts) {
    const root = rootsByCluster.get(row?.initialStateCluster);
    // The R557.4 training inventory is regenerated from deterministic
    // simulator seeds and its roots are required to remain synthetic. The
    // current R273 self-play receipt binds outcome rows to those roots, but
    // does not carry an authenticated observed-world match materialization.
    // Do not infer a source match from the seed, scenario ID or root hash. A
    // future source-backed admission path must validate an explicit mapping
    // from the exact WPR row/policy to a real materialized match before this
    // gate can admit it.
    if (!root || root.syntheticOnly !== false || row?.syntheticOnly !== false) continue;

    const world = row.sourceWorldIdentity;
    const material = world?.scenarioMaterializationIdentity;
    if (!isR557V4Record(world) || world.evidenceClass !== 'observed_context'
        || typeof world.worldId !== 'string' || !world.worldId.trim()
        || !/^[a-f0-9]{64}$/i.test(world.worldStateSha256 || '')
        || typeof world.evidenceRef !== 'string' || !world.evidenceRef.trim()
        || /^fixture:\/\//i.test(world.evidenceRef.trim())
        || !/^[a-f0-9]{64}$/i.test(world.evidenceSha256 || '')
        || !isR557V4Record(material)
        || material.schema !== 'veyra.opponent_runtime_state.engine_scenario_materialization.r824.v1'
        || typeof material.matchId !== 'string' || !material.matchId.trim()
        || material.worldId !== world.worldId
        || material.inputWorldStateSha256 !== world.worldStateSha256
        || !/^[a-f0-9]{64}$/i.test(material.configSha256 || '')
        || !/^[a-f0-9]{64}$/i.test(material.sourceSha256 || '')
        || !/^[a-f0-9]{64}$/i.test(material.scenarioSha256 || '')) {
      continue;
    }
    const sourceMatchIdSha256 = Learning.digest({
      schema: 'veyra.wpr.candidate_continuation_source_match_id.r419.v1',
      matchId: material.matchId
    });
    const sourceMatchClusterId = Learning.digest({
      schema: 'veyra.wpr.candidate_continuation_source_match_cluster.r419.v1',
      sourceMatchIdSha256
    });
    if (row.sourceMatchIdSha256 !== sourceMatchIdSha256
        || row.sourceMatchClusterId !== sourceMatchClusterId) continue;
    clusters.add(sourceMatchClusterId);
  }
  return [...clusters].sort();
}

function getR557V4IndependentSourceMatchClusterIdsForTest(rollouts, rootsByCluster) {
  return getR557V4IndependentSourceMatchClusterIds(rollouts, rootsByCluster);
}

function validateR557V4TrainingPolicyRows(training, lock, rootInventory, providerIdentity) {
  if (!Array.isArray(training.cells) || training.cells.length !== 6) {
    fail('R557.4 training receipt must preserve all six policy cells',
      'R557_PRESELECTION_AUTHORIZATION_POLICY_CELLS_INVALID');
  }
  const trainingCells = new Map();
  for (const cell of training.cells) {
    const key = cell?.populationId + '::' + cell?.matchMode;
    if (!lock.cells.some(row => row.cellKey === key) || trainingCells.has(key)) {
      fail('R557.4 training receipt has an unknown or duplicate WPR cell',
        'R557_PRESELECTION_AUTHORIZATION_POLICY_CELL_INVALID');
    }
    trainingCells.set(key, cell);
  }
  const providerIdentitySha256 = digest(providerIdentity);
  const providerFeatureNames = lock.providers.rolloutFeatures.featureNames;
  const policyEvidence = new Map();
  let readyPolicyCount = 0;
  let notQualifiedPolicyCount = 0;
  let notRunPolicyCount = 0;
  const observedSourceMatchClusterIds = new Set();
  for (const lockCell of lock.cells) {
    const key = lockCell.cellKey;
    const cell = trainingCells.get(key);
    if (!cell || !isR557V4Record(cell.populationContract)
        || !same(cell.populationContract.contract, lockCell.populationContract)
        || cell.populationContract.sha256 !== lockCell.populationContractSha256
        || !isR557V4Record(cell.wpr)) {
      fail('R557.4 training WPR cell does not bind the exact locked population contract',
        'R557_PRESELECTION_AUTHORIZATION_POLICY_CELL_BINDING_MISMATCH');
    }
    const pairLedger = validateR557V4TrainingCellPairDispositionLedger(
      cell, lockCell, rootInventory.rootsByCell.get(key),
      rootInventory.manifestSha256, providerIdentity, lock.budgets.selfPlay,
      lock.providers.legalAction
    );
    const expectedRows = new Map();
    for (const role of ['A', 'B']) {
      const policy = lockCell.policies[role];
      const policyKey = r557V4PolicyKey(policy);
      if (expectedRows.has(policyKey)) {
        fail('R557.4 WPR receipt repeats a policy key in one cell',
          'R557_PRESELECTION_AUTHORIZATION_POLICY_KEY_DUPLICATE');
      }
      const modelEntry = cell.wpr[policyKey];
      let disposition = 'NOT_RUN';
      let readyEvidence = null;
      if (modelEntry) {
        if (!isR557V4Record(modelEntry)) {
          fail('R557.4 WPR policy entry must be an immutable disposition object',
            'R557_PRESELECTION_AUTHORIZATION_POLICY_ENTRY_INVALID');
        }
        if (modelEntry.disposition === 'trained_development_only_uncalibrated') {
          const model = modelEntry.model;
          const rollouts = modelEntry.rollouts;
          if (!isR557V4Record(model) || !Array.isArray(rollouts)
              || rollouts.length !== model.trainingRolloutCount
              || digest(rollouts) !== model.trainingRowsSha256
              || model.policyId !== policy.id || model.policyVersion !== policy.version
              || model.policyConfigSha256 !== policy.configSha256
              || model.simulatorVersion !== lockCell.populationContract.simulatorVersion
              || !same(model.featureNames, providerFeatureNames)
              || !same(model.trainerOptions, lock.budgets.wprFit)
              || model.rolloutFeatureProviderIdentitySha256 !== providerIdentitySha256
              || !same(model.rolloutFeatureProviderIdentity, providerIdentity)) {
            fail('R557.4 trained WPR model does not bind the exact policy, rows, provider and fit protocol',
              'R557_PRESELECTION_AUTHORIZATION_WPR_MODEL_IDENTITY_MISMATCH');
          }
          Learning.validateWprModel(model);
          const observedClusters = new Set();
          const stateHashByCluster = new Map();
          const clusterByStateHash = new Map();
          const decisiveClusters = new Set();
          for (const row of rollouts) {
            Learning.validateRollout(row);
            const root = rootInventory.rootsByCell.get(key)?.get(row.initialStateCluster);
            const stateHash = String(row.initialStateSha256 || '').toLowerCase();
            const pairCluster = pairLedger.completedPairClusters.get(row.pairId);
            if (!root || pairCluster !== row.initialStateCluster
                || row.populationId !== cell.populationId
                || row.matchMode !== cell.matchMode
                || row.populationContractSha256 !== lockCell.populationContractSha256
                || row.rootProvenanceStatus !== 'source_generated_r557'
                || root.syntheticOnly !== true
                || row.syntheticOnly !== true
                || row.sourceEvidenceSha256 !== null
                || row.cluster !== row.initialStateCluster
                || stateHash !== root.initialStateSha256
                || row.sourceRootIdentitySha256 !== root.sourceRootIdentitySha256
                || row.sourceRootReceiptSha256 !== root.sourceRootReceiptSha256
                || row.populationRootReceiptSha256 !== root.populationRootReceiptSha256
                || !same(row.sourceRootReceipt, root.sourceRootReceipt)
                || !same(row.populationRootReceipt, root.populationRootReceipt)
                || !same(row.initialStateSnapshot, root.initialStateSnapshot)
                || digest(row.initialStateSnapshot) !== stateHash
                || row.rootClusterManifestSha256 !== rootInventory.manifestSha256
                || row.seedManifestSha256 !== lock.r557.seedManifestSha256
                || row.rootGeneratorId !== lock.r557.rootGeneratorId
                || row.rootGeneratorVersion !== ROOT_GENERATOR_VERSION_V4
                || row.rootGeneratorConfigSha256 !== lock.r557.rootGeneratorConfigSha256
                || row.simulatorVersion !== lockCell.populationContract.simulatorVersion
                || row.rolloutFeatureProviderIdentitySha256 !== providerIdentitySha256
                || !same(row.rolloutFeatureProviderIdentity, providerIdentity)
                || row.policyId !== policy.id || row.policyVersion !== policy.version
                || row.policyConfigSha256 !== policy.configSha256) {
              fail('R557.4 WPR rollout does not reconcile to the exact source-root receipt and policy',
                'R557_PRESELECTION_AUTHORIZATION_WPR_ROW_LINEAGE_MISMATCH');
            }
            const priorStateHash = stateHashByCluster.get(row.initialStateCluster);
            const priorCluster = clusterByStateHash.get(stateHash);
            if (priorStateHash !== undefined && priorStateHash !== stateHash
                || priorCluster !== undefined && priorCluster !== row.initialStateCluster) {
              fail('R557.4 WPR training rows alias independent cluster/state identities',
                'R557_PRESELECTION_AUTHORIZATION_WPR_ROW_ALIAS');
            }
            stateHashByCluster.set(row.initialStateCluster, stateHash);
            clusterByStateHash.set(stateHash, row.initialStateCluster);
            observedClusters.add(row.initialStateCluster);
            if (row.outcome !== 'draw') decisiveClusters.add(row.initialStateCluster);
          }
          validateR557V4TrainingRolloutPairOutcomeCoverage(rollouts, role, pairLedger);
          const clusterIds = [...observedClusters].sort();
          const stateHashes = [...stateHashByCluster.values()].sort();
          const rootIdentities = [...stateHashByCluster.entries()]
            .map(([cluster, initialStateSha256]) => ({ initialStateSha256, cluster }))
            .sort((left, right) => left.initialStateSha256.localeCompare(right.initialStateSha256));
          const decisiveClusterIds = [...decisiveClusters].sort();
          if (observedClusters.size < 12
              || !same(model.trainingInitialStateClusters, clusterIds)
              || !same(model.trainingInitialStateHashes, stateHashes)
              || !same(model.trainingRootIdentities, rootIdentities)
              || model.trainingDecisiveInitialStateClusterCount !== decisiveClusters.size
              || model.trainingDecisiveInitialStateClustersSha256 !== digest(decisiveClusterIds)
              || model.trainingDrawOnlyInitialStateClusterCount !== observedClusters.size - decisiveClusters.size) {
            fail('R557.4 WPR policy does not prove at least 12 exact independent source training clusters',
              'R557_PRESELECTION_AUTHORIZATION_WPR_CLUSTER_FLOOR');
          }
          const sourceMatchClusterIds = getR557V4IndependentSourceMatchClusterIds(
            rollouts, rootInventory.rootsByCell.get(key)
          );
          sourceMatchClusterIds.forEach(clusterId => observedSourceMatchClusterIds.add(clusterId));
          // R557.4 is a simulator study: the independent unit is the
          // preregistered training source-root cluster. Observed-game source
          // coverage is reported independently and never inferred from these
          // deliberately synthetic roots.
          disposition = 'READY_FOR_MODEL_SELECTION';
          readyPolicyCount += 1;
          readyEvidence = {
            policyRole: role,
            policyKey,
            policyIdentity: { id: policy.id, version: policy.version, configSha256: policy.configSha256 },
            disposition,
            evidenceScope: 'engine_simulator',
            observedSourceMatchClusterCount: sourceMatchClusterIds.length,
            trainingRolloutCount: model.trainingRolloutCount,
            trainingClusterCount: clusterIds.length,
            trainingRowsSha256: model.trainingRowsSha256,
            trainingBaselineModelSha256: model.modelSha256,
            trainingClusterIds: clusterIds,
            trainingClusterIdsSha256: digest(clusterIds),
            trainingRootIdentities: rootIdentities.slice().sort((left, right) =>
              left.cluster.localeCompare(right.cluster)),
            trainingRootIdentitiesSha256: digest(rootIdentities.slice().sort((left, right) =>
              left.cluster.localeCompare(right.cluster)))
          };
        } else if (modelEntry.disposition === 'NOT_QUALIFIED'
            || modelEntry.disposition === 'NOT_RUN') {
          disposition = modelEntry.disposition;
          if (disposition === 'NOT_QUALIFIED') {
            notQualifiedPolicyCount += 1;
          } else {
            notRunPolicyCount += 1;
          }
          readyEvidence = {
            policyRole: role,
            policyKey,
            policyIdentity: { id: policy.id, version: policy.version, configSha256: policy.configSha256 },
            disposition,
            reasonCode: typeof modelEntry.blocker?.code === 'string' && modelEntry.blocker.code.trim()
              ? modelEntry.blocker.code.trim()
              : disposition === 'NOT_RUN'
                ? 'STAGE_D_POLICY_TRAINING_ENTRY_NOT_RUN' : 'STAGE_D_POLICY_TRAINING_NOT_QUALIFIED',
            reason: typeof modelEntry.blocker?.message === 'string' && modelEntry.blocker.message.trim()
              ? modelEntry.blocker.message.trim()
              : disposition === 'NOT_RUN'
                ? 'The preregistered policy has an explicit NOT_RUN training disposition.'
                : 'The preregistered policy has an explicit NOT_QUALIFIED training disposition.',
            blocker: isR557V4Record(modelEntry.blocker) ? {
              code: typeof modelEntry.blocker.code === 'string' ? modelEntry.blocker.code : null,
              message: typeof modelEntry.blocker.message === 'string' ? modelEntry.blocker.message : null
            } : null,
            rolloutCount: Number.isSafeInteger(modelEntry.rolloutCount) ? modelEntry.rolloutCount : null,
            decisiveCount: Number.isSafeInteger(modelEntry.decisiveCount) ? modelEntry.decisiveCount : null,
            rootClusterCount: Number.isSafeInteger(modelEntry.rootClusterCount) ? modelEntry.rootClusterCount : null
          };
        } else {
          fail('R557.4 training receipt contains an unsupported WPR disposition',
            'R557_PRESELECTION_AUTHORIZATION_POLICY_DISPOSITION_INVALID');
        }
      } else {
        notRunPolicyCount += 1;
        readyEvidence = {
          policyRole: role,
          policyKey,
          policyIdentity: { id: policy.id, version: policy.version, configSha256: policy.configSha256 },
          disposition: 'NOT_RUN',
          reasonCode: 'STAGE_D_POLICY_TRAINING_ENTRY_MISSING',
          reason: 'The training receipt contains no WPR training entry for this preregistered policy.',
          blocker: null,
          rolloutCount: null,
          decisiveCount: null,
          rootClusterCount: null
        };
      }
      if (disposition === 'READY_FOR_MODEL_SELECTION') {
        const expectedRolloutCount = readyEvidence.trainingRolloutCount;
        if (!Number.isSafeInteger(expectedRolloutCount) || expectedRolloutCount < 1) {
          fail('R557.4 trained policy has an empty rollout receipt',
            'R557_PRESELECTION_AUTHORIZATION_WPR_ROW_COUNT_INVALID');
        }
      }
      expectedRows.set(policyKey, readyEvidence);
    }
    for (const keyName of Object.keys(cell.wpr)) {
      if (![...expectedRows.keys()].includes(keyName)) {
        fail('R557.4 training WPR entry is outside the exact two locked policy identities',
          'R557_PRESELECTION_AUTHORIZATION_POLICY_KEY_MISMATCH');
      }
    }
    policyEvidence.set(key, expectedRows);
  }
  if (trainingCells.size !== 6) {
    fail('R557.4 training receipt must preserve all six locked population/mode cells',
      'R557_PRESELECTION_AUTHORIZATION_POLICY_CELL_INVALID');
  }
  if (readyPolicyCount < 1) {
    fail('R557.4 training receipt has no policy eligible for model selection',
      'R557_PRESELECTION_AUTHORIZATION_NO_READY_POLICY');
  }
  return { policyEvidence, readyPolicyCount, notQualifiedPolicyCount, notRunPolicyCount,
    evidenceScope: 'engine_simulator', observedSourceMatchClusterCount: observedSourceMatchClusterIds.size };
}

function validateR557V4PreselectionAgainstTraining(training, lock, gate, shortlist,
  lockContext, rootInventory, policyContext) {
  validateR557V4PreselectionGate(gate);
  const expectedGateBindings = {
    trainingReceiptSha256: training.receiptSha256,
    trainingSourceCommit: training.sourceCommit,
    trainingRunnerSourceSha256: training.runnerSourceSha256,
    trainingLockSha256: lock.lockSha256,
    trainingLockIdentitySha256: lock.identitySha256,
    trainingSourceInventorySha256: digest(lock.sourceSha256),
    rootGeneratorId: lock.r557.rootGeneratorId,
    rootGeneratorVersion: ROOT_GENERATOR_VERSION_V4,
    rootGeneratorConfigSha256: lock.r557.rootGeneratorConfigSha256,
    seedManifestSha256: lock.r557.seedManifestSha256,
    simulatorVersion: getCounterfactual().SIMULATION_VERSION,
    trainingRootManifestSha256: rootInventory.manifestSha256,
    trainingSplitManifestSha256: training.source.rootClusterManifest.splitManifest.sha256,
    sourceRootRegistrySha256: training.source.sourceRootRegistrySha256,
    populationRootReceiptRegistrySha256: training.source.populationRootReceiptRegistrySha256,
    populationMatrixSha256: training.source.rootClusterManifest.populationMatrixSha256
  };
  for (const [field, value] of Object.entries(expectedGateBindings)) {
    if (gate[field] !== value) {
      fail('R557.4 preselection gate does not bind the validated training receipt/lock/root evidence: ' + field,
        'R557_PRESELECTION_AUTHORIZATION_GATE_BINDING_MISMATCH');
    }
  }
  if (gate.evidenceScope !== 'engine_simulator'
      || gate.observedSourceMatchClusterCount !== policyContext.observedSourceMatchClusterCount
      || gate.observedGameWprQualification !== 'NOT_QUALIFIED'
      || !same(gate.providerIdentity, lockContext.providerIdentity)
      || gate.readyPolicyCount !== policyContext.readyPolicyCount
      || gate.notQualifiedPolicyCount !== policyContext.notQualifiedPolicyCount
      || gate.notRunPolicyCount !== policyContext.notRunPolicyCount) {
    fail('R557.4 preselection policy/provider counts do not match the actual training receipt',
      'R557_PRESELECTION_AUTHORIZATION_GATE_POLICY_MISMATCH');
  }
  const gateCells = new Map(gate.cells.map(cell => [cell.cellKey, cell]));
  const groupsByPolicy = new Map();
  for (const group of shortlist.candidateGroups) {
    const key = group?.descriptor?.cellKey + '\u0000' + group?.descriptor?.policyKey;
    if (groupsByPolicy.has(key)) {
      fail('R557.4 candidate shortlist duplicates a ready policy group',
        'R557_PRESELECTION_AUTHORIZATION_CANDIDATE_GROUP_DUPLICATE');
    }
    groupsByPolicy.set(key, group);
  }
  for (const [cellKey, rows] of policyContext.policyEvidence) {
    const gateCell = gateCells.get(cellKey);
    if (!gateCell || gateCell.populationId + '::' + gateCell.matchMode !== cellKey
        || gateCell.populationContractSha256 !== lockContext.lockCells.get(cellKey).populationContractSha256
        || !Array.isArray(gateCell.policyDispositions) || gateCell.policyDispositions.length !== 2) {
      fail('R557.4 preselection gate cell differs from the locked training cell',
        'R557_PRESELECTION_AUTHORIZATION_GATE_CELL_MISMATCH');
    }
    const gateRows = new Map(gateCell.policyDispositions.map(row => [row.policyKey, row]));
    if (gateRows.size !== 2) {
      fail('R557.4 preselection gate cell has duplicate policy rows',
        'R557_PRESELECTION_AUTHORIZATION_GATE_POLICY_DUPLICATE');
    }
    for (const [policyKey, actual] of rows) {
      const gateRow = gateRows.get(policyKey);
      if (!gateRow || gateRow.policyRole !== actual.policyRole
          || gateRow.disposition !== actual.disposition
          || (actual.disposition === 'READY_FOR_MODEL_SELECTION'
            && (gateRow.evidenceScope !== 'engine_simulator'
              || gateRow.observedSourceMatchClusterCount !== actual.observedSourceMatchClusterCount))
          || !same(gateRow.policyIdentity, actual.policyIdentity)) {
        fail('R557.4 preselection policy disposition is not derived from its training WPR receipt',
          'R557_PRESELECTION_AUTHORIZATION_GATE_POLICY_ROW_MISMATCH');
      }
      const groupKey = cellKey + '\u0000' + policyKey;
      const group = groupsByPolicy.get(groupKey);
      if (actual.disposition === 'READY_FOR_MODEL_SELECTION') {
        if (!group || gateRow.trainingRolloutCount !== actual.trainingRolloutCount
            || gateRow.trainingClusterCount !== actual.trainingClusterCount
            || gateRow.trainingRowsSha256 !== actual.trainingRowsSha256
            || gateRow.trainingBaselineModelSha256 !== actual.trainingBaselineModelSha256
            || !same(gateRow.trainingClusterIds, actual.trainingClusterIds)
            || gateRow.trainingClusterIdsSha256 !== actual.trainingClusterIdsSha256
            || !same(gateRow.trainingRootIdentities, actual.trainingRootIdentities)
            || gateRow.trainingRootIdentitiesSha256 !== actual.trainingRootIdentitiesSha256
            || gateRow.candidateGroupSha256 !== group.descriptor.groupSha256
            || gateRow.candidateSetSha256 !== group.descriptor.candidateSetSha256
            || gateRow.candidateCount !== group.descriptor.candidateCount) {
          fail('R557.4 READY policy gate row is not bound to its validated WPR rows and candidate group',
            'R557_PRESELECTION_AUTHORIZATION_GATE_READY_POLICY_MISMATCH');
        }
      } else {
        const blockedMismatch = group
          ? 'candidate_group_present'
          : gateRow.reasonCode !== actual.reasonCode
            ? 'reason_code'
            : gateRow.reason !== actual.reason
              ? 'reason'
              : !Object.prototype.hasOwnProperty.call(gateRow, 'blocker')
                ? 'blocker_presence'
                : !same(gateRow.blocker, actual.blocker)
                  ? 'blocker'
                  : !Object.prototype.hasOwnProperty.call(gateRow, 'rolloutCount')
                    ? 'rollout_count_presence'
                    : gateRow.rolloutCount !== actual.rolloutCount
                      ? 'rollout_count'
                      : !Object.prototype.hasOwnProperty.call(gateRow, 'decisiveCount')
                        ? 'decisive_count_presence'
                        : gateRow.decisiveCount !== actual.decisiveCount
                          ? 'decisive_count'
                          : !Object.prototype.hasOwnProperty.call(gateRow, 'rootClusterCount')
                            ? 'root_cluster_count_presence'
                            : gateRow.rootClusterCount !== actual.rootClusterCount
                              ? 'root_cluster_count' : null;
        if (blockedMismatch) {
          fail('R557.4 blocked/unrun gate disposition differs from the exact training receipt: '
            + blockedMismatch + ' (' + cellKey + ' / ' + policyKey + ')',
            'R557_PRESELECTION_AUTHORIZATION_GATE_BLOCKED_POLICY_MISMATCH');
        }
      }
    }
  }

  const candidateGroups = shortlist.candidateGroups;
  const orderedGroups = candidateGroups.slice().sort((left, right) =>
    (left.descriptor.cellKey + '::' + left.descriptor.policyKey)
      .localeCompare(right.descriptor.cellKey + '::' + right.descriptor.policyKey));
  if (!same(candidateGroups, orderedGroups)
      || !Array.isArray(shortlist.cellSummaries) || shortlist.cellSummaries.length !== 6
      || shortlist.policyGroupCount !== candidateGroups.length
      || shortlist.candidateManifestSha256 !== digest(candidateGroups.map(group => group.descriptor))
      || shortlist.candidateCount !== candidateGroups.reduce((sum, group) =>
        sum + group.candidates.length, 0)
      || gate.candidateManifestSha256 !== shortlist.candidateManifestSha256
      || gate.candidateCount !== shortlist.candidateCount
      || gate.readyPolicyCount !== shortlist.policyGroupCount) {
    fail('R557.4 candidate shortlist/manifest does not reproduce the exact gate identity',
      'R557_PRESELECTION_AUTHORIZATION_CANDIDATE_MANIFEST_MISMATCH');
  }
  for (const group of candidateGroups) {
    const descriptor = group.descriptor;
    const baseRows = policyContext.policyEvidence.get(descriptor.cellKey)?.get(descriptor.policyKey);
    const lockCell = lockContext.lockCells.get(descriptor.cellKey);
    if (!baseRows || baseRows.disposition !== 'READY_FOR_MODEL_SELECTION'
        || !lockCell
        || descriptor.cellKey !== descriptor.populationId + '::' + descriptor.matchMode
        || descriptor.populationContractSha256 !== lockCell.populationContractSha256
        || !same(descriptor.policyIdentity, baseRows.policyIdentity)
        || !Array.isArray(group.candidates) || group.candidates.length !== 3
        || !Array.isArray(descriptor.candidates) || descriptor.candidates.length !== group.candidates.length) {
      fail('R557.4 candidate group is not bound to a READY training policy and provider',
        'R557_PRESELECTION_AUTHORIZATION_CANDIDATE_GROUP_INVALID');
    }
    const candidateDescriptors = [];
    const seenLambdas = new Set();
    for (const candidate of group.candidates) {
      const model = candidate.model;
      const candidateDescriptor = candidate.descriptor;
      if (!isR557V4Record(model) || !isR557V4Record(candidateDescriptor)) {
        fail('R557.4 candidate model/descriptor is missing',
          'R557_PRESELECTION_AUTHORIZATION_CANDIDATE_INVALID');
      }
      Learning.validateWprModel(model);
      const candidateCore = { ...candidateDescriptor };
      delete candidateCore.candidateSha256;
      const lambda = candidateDescriptor.trainerOptions?.lambda;
      if (candidateDescriptor.candidateSha256 !== digest(candidateCore)
          || candidateDescriptor.modelSha256 !== model.modelSha256
          || candidateDescriptor.policyKey !== descriptor.policyKey
          || candidateDescriptor.cellKey !== descriptor.cellKey
          || candidateDescriptor.populationId !== descriptor.populationId
          || candidateDescriptor.matchMode !== descriptor.matchMode
          || candidateDescriptor.populationContractSha256 !== descriptor.populationContractSha256
          || candidateDescriptor.trainingRowsSha256 !== baseRows.trainingRowsSha256
          || candidateDescriptor.baselineTrainingModelSha256 !== baseRows.trainingBaselineModelSha256
          || !same(candidateDescriptor.trainingInitialStateClusters, baseRows.trainingClusterIds)
          || candidateDescriptor.featureProviderIdentitySha256 !== digest(lockContext.providerIdentity)
          || !same(candidateDescriptor.featureProviderIdentity, lockContext.providerIdentity)
          || candidateDescriptor.featureNamesSha256 !== digest(lockContext.featureNames)
          || model.trainingRowsSha256 !== baseRows.trainingRowsSha256
          || model.policyId !== baseRows.policyIdentity.id
          || model.policyVersion !== baseRows.policyIdentity.version
          || model.policyConfigSha256 !== baseRows.policyIdentity.configSha256
          || model.rolloutFeatureProviderIdentitySha256 !== digest(lockContext.providerIdentity)
          || !same(model.rolloutFeatureProviderIdentity, lockContext.providerIdentity)
          || !same(model.featureNames, lockContext.featureNames)
          || !Number.isFinite(lambda) || seenLambdas.has(lambda)
          || !same(model.trainerOptions, candidateDescriptor.trainerOptions)) {
        fail('R557.4 candidate model is not derived from the exact policy training rows and provider',
          'R557_PRESELECTION_AUTHORIZATION_CANDIDATE_MODEL_MISMATCH');
      }
      seenLambdas.add(lambda);
      candidateDescriptors.push(candidateDescriptor);
    }
    if (!same(candidateDescriptors, descriptor.candidates)
        || candidateDescriptors.map(row => row.trainerOptions.lambda).sort((a, b) => a - b)
          .join('|') !== '0.003|0.01|0.03') {
      fail('R557.4 candidate set does not match the frozen three-lambda model shortlist',
        'R557_PRESELECTION_AUTHORIZATION_CANDIDATE_SET_MISMATCH');
    }
    const groupCore = { ...descriptor };
    delete groupCore.groupSha256;
    if (descriptor.candidateCount !== candidateDescriptors.length
        || descriptor.candidateSetSha256 !== digest(candidateDescriptors)
        || descriptor.groupSha256 !== digest(groupCore)) {
      fail('R557.4 candidate group digest/count does not reproduce',
        'R557_PRESELECTION_AUTHORIZATION_CANDIDATE_GROUP_DIGEST_MISMATCH');
    }
  }
  return true;
}

function authorizeR557V4ModelSelection(training, lock, preselectionGate, shortlist, trainingReceiptPath) {
  const trainingInventory = getTrainingSeedInventory(ROOT_GENERATOR_VERSION_V4);
  const lockContext = validateR557V4TrainingLock(lock, trainingInventory);
  const source = validateR557V4TrainingReceiptIdentity(training, lock);

  // Validate cheap JSON bindings first, but do not regenerate any root until
  // the training receipt has a genuine protected-main GitHub attestation.
  validateR557V4PreselectionGate(preselectionGate);
  const earlyGateBindings = {
    trainingReceiptSha256: training.receiptSha256,
    trainingSourceCommit: training.sourceCommit,
    trainingRunnerSourceSha256: training.runnerSourceSha256,
    trainingLockSha256: lock.lockSha256,
    trainingLockIdentitySha256: lock.identitySha256,
    trainingSourceInventorySha256: digest(lock.sourceSha256),
    trainingRootManifestSha256: source.rootClusterManifest.sha256,
    trainingSplitManifestSha256: source.rootClusterManifest.splitManifest.sha256,
    sourceRootRegistrySha256: source.sourceRootRegistrySha256,
    populationRootReceiptRegistrySha256: source.populationRootReceiptRegistrySha256,
    populationMatrixSha256: source.rootClusterManifest.populationMatrixSha256
  };
  for (const [field, value] of Object.entries(earlyGateBindings)) {
    if (preselectionGate[field] !== value) {
      fail('R557.4 preselection gate does not bind the supplied training receipt/lock: ' + field,
        'R557_PRESELECTION_AUTHORIZATION_GATE_BINDING_MISMATCH');
    }
  }

  // Receipt integrity is not current-run authority. Require the genuine
  // model-selection workflow's short-lived OIDC token before root validation
  // or any selection-inventory capability can be issued.
  const currentRunAuthorization = requireR557V4CurrentRunAuthorization('model_selection');
  const trainingReceiptAttestationSha256 = verifyR557V4ArtifactAttestation(
    trainingReceiptPath, training,
    '.github/workflows/plan07-stage-d-training.yml', training.sourceCommit,
    'R557.4 training receipt'
  );

  const rootInventory = validateR557V4TrainingRootReceipts(
    training, lock, trainingInventory, lockContext.lockCells
  );
  const policyContext = validateR557V4TrainingPolicyRows(
    training, lock, rootInventory, lockContext.providerIdentity
  );
  validateR557V4PreselectionAgainstTraining(
    training, lock, preselectionGate, shortlist, lockContext, rootInventory, policyContext
  );
  const authorization = Object.freeze({});
  V4_MODEL_SELECTION_AUTHORIZATIONS.set(authorization, Object.freeze({
    schema: R557_V4_MODEL_SELECTION_AUTH_SCHEMA,
    trainingReceiptSha256: training.receiptSha256,
    trainingLockSha256: lock.lockSha256,
    trainingLockIdentitySha256: lock.identitySha256,
    seedManifestSha256: getSeedManifestSha256(ROOT_GENERATOR_VERSION_V4),
    preselectionGateSha256: preselectionGate.gateSha256,
    rootClusterManifestSha256: source.rootClusterManifest.sha256,
    trainingReceiptAttestationSha256,
    evidenceScope: 'engine_simulator',
    observedSourceMatchClusterCount: policyContext.observedSourceMatchClusterCount,
    observedGameWprQualification: 'NOT_QUALIFIED',
    currentRunAuthorization
  }));
  return authorization;
}

function getModelSelectionSeedInventory(
  rootGeneratorVersion = ROOT_GENERATOR_VERSION_V4,
  authorization
) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  if (version !== ROOT_GENERATOR_VERSION_V4) {
    fail('the model-selection-only inventory API is reserved for the R557.4 split protocol',
      'R557_MODEL_SELECTION_SEED_INVENTORY_VERSION_MISMATCH');
  }
  const proof = authorization && V4_MODEL_SELECTION_AUTHORIZATIONS.get(authorization);
  if (!proof || proof.schema !== R557_V4_MODEL_SELECTION_AUTH_SCHEMA
      || proof.evidenceScope !== 'engine_simulator'
      || !Number.isSafeInteger(proof.observedSourceMatchClusterCount)
      || proof.observedSourceMatchClusterCount < 0
      || proof.observedGameWprQualification !== 'NOT_QUALIFIED'
      || proof.currentRunAuthorization?.scope !== 'model_selection'
      || proof.currentRunAuthorization.workflowPath
        !== R557_V4_CURRENT_RUN_POLICIES.model_selection.workflowPath) {
    fail('R557.4 model-selection inventory requires a source-issued training/receipt authorization capability',
      'R557_MODEL_SELECTION_AUTHORIZATION_REQUIRED');
  }
  const pinned = SEED_MANIFESTS[version];
  const config = ROOT_GENERATOR_CONFIG_V4;
  const seedManifestSha256 = getSeedManifestSha256(version);
  if (proof.seedManifestSha256 !== seedManifestSha256
      || proof.trainingLockSha256 == null
      || proof.trainingLockIdentitySha256 == null
      || proof.trainingReceiptSha256 == null
      || proof.rootClusterManifestSha256 == null
      || !/^[a-f0-9]{64}$/i.test(proof.preselectionGateSha256 || '')) {
    fail('R557.4 model-selection authorization is not bound to the current pinned source and receipt chain',
      'R557_MODEL_SELECTION_AUTHORIZATION_INVALID');
  }
  const training = getTrainingSeedInventory(version).seeds;
  const selectionOffset = config.splitAllocation.training;
  const selectionCount = config.splitAllocation.model_selection;
  // Only an opaque issuer capability may release the twelve selection rows.
  // Calibration and final-test seeds remain outside this projection.
  const selection = validateV4SeedRows(
    pinned.seeds.slice(selectionOffset, selectionOffset + selectionCount),
    'model_selection', 'R557.4 model-selection seed inventory', selectionCount
  );
  const trainingIds = new Set(training.map(row => row.seedId));
  const trainingValues = new Set(training.map(row => row.seed));
  if (selection.some(row => trainingIds.has(row.seedId) || trainingValues.has(row.seed))) {
    fail('R557.4 model-selection and training seed inventories overlap', 'R557_SEED_PARTITION_OVERLAP');
  }
  return issueV4SeedInventory('model_selection', R557_V4_MODEL_SELECTION_SEED_INVENTORY_SCHEMA, {
    expectedCount: selectionCount,
    fields: {
      rootGeneratorId: pinned.rootGeneratorId,
      rootGeneratorVersion: pinned.rootGeneratorVersion,
      simulatorVersion: pinned.simulatorVersion,
      seedProtocol: pinned.seedProtocol,
      splitProtocol: pinned.splitProtocol,
      seedManifestSha256,
      currentWorkflowAuthorizationSha256: proof.currentRunAuthorization.tokenSha256,
      currentWorkflowRunId: proof.currentRunAuthorization.runId,
      currentWorkflowRunAttempt: proof.currentRunAuthorization.runAttempt,
      currentWorkflowSha: proof.currentRunAuthorization.workflowSha,
      preselectionGateSha256: proof.preselectionGateSha256,
      trainingReceiptSha256: proof.trainingReceiptSha256,
      trainingLockSha256: proof.trainingLockSha256,
      trainingLockIdentitySha256: proof.trainingLockIdentitySha256,
      evidenceScope: proof.evidenceScope,
      observedSourceMatchClusterCount: proof.observedSourceMatchClusterCount,
      observedGameWprQualification: proof.observedGameWprQualification
    }
  }, selection);
}

function isR557V4Record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function validateR557V4SplitManifest(split, expectedCounts, label, code) {
  if (!isR557V4Record(split)) fail(label + ' split manifest is missing', code);
  const core = { ...split };
  delete core.sha256;
  const keys = ['calibrationClusters', 'finalTestClusters', 'modelSelectionClusters', 'trainingClusters'];
  if (Object.keys(core).sort().join('|') !== keys.join('|')
      || sha(split.sha256, label + '.splitManifest.sha256') !== digest(core)) {
    fail(label + ' split manifest digest or shape is invalid', code);
  }
  const seen = new Set();
  for (const key of keys) {
    const rows = core[key];
    if (!Array.isArray(rows) || rows.length !== expectedCounts[key]
        || rows.some(row => typeof row !== 'string' || !row.trim())
        || new Set(rows).size !== rows.length) {
      fail(label + ' split cardinality or cluster identities are invalid: ' + key, code);
    }
    for (const row of rows) {
      if (seen.has(row)) fail(label + ' split partitions overlap', code);
      seen.add(row);
    }
  }
  return core;
}
function validateR557V4ScopedRootManifest(manifest, scope, expectedCounts, label, code) {
  if (!isR557V4Record(manifest) || manifest.splitPartitionScope !== scope
      || !isR557V4Record(manifest.source) || manifest.source.splitPartitionScope !== scope) {
    fail(label + ' root manifest has the wrong partition scope', code);
  }
  const core = { ...manifest };
  delete core.sha256;
  validateR557V4SplitManifest(manifest.splitManifest, expectedCounts, label, code);
  if (sha(manifest.sha256, label + '.sha256') !== digest(core)) {
    fail(label + ' root manifest digest is invalid', code);
  }
  return manifest.splitManifest;
}
function verifyR557V4Receipt(receipt, schema, label, code) {
  if (!isR557V4Record(receipt) || receipt.schema !== schema) fail(label + ' receipt schema is invalid', code);
  const core = { ...receipt };
  delete core.receiptSha256;
  if (sha(receipt.receiptSha256, label + '.receiptSha256') !== digest(core)) {
    fail(label + ' receipt digest is invalid', code);
  }
  return receipt;
}
function authorizeR557V4Calibration(
  training, lock, trainingReceiptPath, selectionReceipt, selectionReceiptPath
) {
  const currentRunAuthorization = requireR557V4CurrentRunAuthorization('calibration');
  const trainingInventory = getTrainingSeedInventory(ROOT_GENERATOR_VERSION_V4);
  validateR557V4TrainingLock(lock, trainingInventory);
  const trainingSource = validateR557V4TrainingReceiptIdentity(training, lock);
  const trainingReceiptAttestationSha256 = verifyR557V4ArtifactAttestation(
    trainingReceiptPath, training,
    '.github/workflows/plan07-stage-d-training.yml', training.sourceCommit,
    'R557.4 training receipt'
  );
  validateR557V4SelectionReceipt(selectionReceipt);
  if (selectionReceipt.trainingReceiptSha256 !== training.receiptSha256
      || selectionReceipt.trainingSourceCommit !== training.sourceCommit
      || selectionReceipt.trainingLockSha256 !== lock.lockSha256
      || selectionReceipt.trainingLockIdentitySha256 !== lock.identitySha256
      || selectionReceipt.rootClusterManifest?.source?.rootGeneratorVersion !== ROOT_GENERATOR_VERSION_V4
      || selectionReceipt.rootClusterManifest?.source?.seedManifestSha256 !== lock.r557.seedManifestSha256
      || typeof selectionReceipt.selectionWorkflowCommit !== 'string'
      || !/^[a-f0-9]{40}$/i.test(selectionReceipt.selectionWorkflowCommit)) {
    fail('R557.4 selection receipt is not bound to the exact attested training receipt and lock',
      'R557_CALIBRATION_AUTHORIZATION_SELECTION_BINDING_MISMATCH');
  }
  const selectionReceiptAttestationSha256 = verifyR557V4ArtifactAttestation(
    selectionReceiptPath, selectionReceipt,
    '.github/workflows/plan07-stage-d-model-selection.yml',
    selectionReceipt.selectionWorkflowCommit, 'R557.4 selection receipt'
  );
  const authorization = Object.freeze({});
  V4_CALIBRATION_AUTHORIZATIONS.set(authorization, Object.freeze({
    schema: 'veyra.plan07.stage_d.calibration_inventory_authorization.r557_v4.v1',
    trainingReceiptSha256: training.receiptSha256,
    trainingReceiptAttestationSha256,
    trainingSourceCommit: training.sourceCommit,
    trainingLockSha256: lock.lockSha256,
    trainingLockIdentitySha256: lock.identitySha256,
    trainingRootClusterManifestSha256: trainingSource.rootClusterManifest.sha256,
    selectionReceipt,
    selectionReceiptSha256: selectionReceipt.receiptSha256,
    selectionReceiptAttestationSha256,
    selectionWorkflowCommit: selectionReceipt.selectionWorkflowCommit,
    currentRunAuthorization
  }));
  return authorization;
}


function authorizeR557V4FinalTest(
  training, lock, trainingReceiptPath,
  selectionReceipt, selectionReceiptPath,
  calibrationReceipt, calibrationReceiptPath
) {
  // The signed upstream receipt chain is necessary but not sufficient: this
  // issuer also requires the dedicated final-test workflow's current-job OIDC.
  const currentRunAuthorization = requireR557V4CurrentRunAuthorization('final_test');
  const trainingInventory = getTrainingSeedInventory(ROOT_GENERATOR_VERSION_V4);
  validateR557V4TrainingLock(lock, trainingInventory);
  const trainingSource = validateR557V4TrainingReceiptIdentity(training, lock);

  // The final-test issuer requires three independently signed upstream
  // artifacts. A caller-resealed JSON receipt or a copied capability is not
  // proof that any preceding protected-main partition completed.
  const trainingReceiptAttestationSha256 = verifyR557V4ArtifactAttestation(
    trainingReceiptPath, training,
    '.github/workflows/plan07-stage-d-training.yml', training.sourceCommit,
    'R557.4 training receipt'
  );

  validateR557V4SelectionReceipt(selectionReceipt);
  if (selectionReceipt.trainingReceiptSha256 !== training.receiptSha256
      || selectionReceipt.trainingSourceCommit !== training.sourceCommit
      || selectionReceipt.trainingLockSha256 !== lock.lockSha256
      || selectionReceipt.trainingLockIdentitySha256 !== lock.identitySha256
      || typeof selectionReceipt.selectionWorkflowCommit !== 'string'
      || !/^[a-f0-9]{40}$/i.test(selectionReceipt.selectionWorkflowCommit)) {
    fail('R557.4 selection receipt does not bind the exact attested training receipt and lock',
      'R557_FINAL_TEST_SELECTION_BINDING_MISMATCH');
  }
  const selectionReceiptAttestationSha256 = verifyR557V4ArtifactAttestation(
    selectionReceiptPath, selectionReceipt,
    '.github/workflows/plan07-stage-d-model-selection.yml',
    selectionReceipt.selectionWorkflowCommit, 'R557.4 selection receipt'
  );

  validateR557V4CalibrationReceipt(calibrationReceipt, selectionReceipt);
  const calibrationWorkflowCommit = calibrationReceipt?.evaluatorIdentity?.calibrationWorkflowCommit;
  if (calibrationReceipt.trainingReceiptSha256 !== training.receiptSha256
      || calibrationReceipt.trainingLockSha256 !== lock.lockSha256
      || calibrationReceipt.trainingLockIdentitySha256 !== lock.identitySha256
      || calibrationReceipt.selectionReceiptSha256 !== selectionReceipt.receiptSha256
      || calibrationReceipt.selectionPlanSha256 !== selectionReceipt.planSha256
      || typeof calibrationWorkflowCommit !== 'string'
      || !/^[a-f0-9]{40}$/i.test(calibrationWorkflowCommit)) {
    fail('R557.4 calibration receipt does not bind the exact attested training/selection chain',
      'R557_FINAL_TEST_CALIBRATION_BINDING_MISMATCH');
  }
  const calibrationReceiptAttestationSha256 = verifyR557V4ArtifactAttestation(
    calibrationReceiptPath, calibrationReceipt,
    '.github/workflows/plan07-stage-d-calibration-r557-v4.yml',
    calibrationWorkflowCommit, 'R557.4 calibration receipt'
  );

  const authorization = Object.freeze({});
  V4_FINAL_TEST_AUTHORIZATIONS.set(authorization, Object.freeze({
    schema: 'veyra.plan07.stage_d.final_test_inventory_authorization.r557_v4.v1',
    seedManifestSha256: getSeedManifestSha256(ROOT_GENERATOR_VERSION_V4),
    trainingReceiptSha256: training.receiptSha256,
    trainingSourceCommit: training.sourceCommit,
    trainingReceiptAttestationSha256,
    trainingLockSha256: lock.lockSha256,
    trainingLockIdentitySha256: lock.identitySha256,
    trainingRootClusterManifestSha256: trainingSource.rootClusterManifest.sha256,
    selectionReceiptSha256: selectionReceipt.receiptSha256,
    selectionReceiptAttestationSha256,
    selectionRootClusterManifestSha256: selectionReceipt.rootClusterManifest.sha256,
    selectionWorkflowCommit: selectionReceipt.selectionWorkflowCommit,
    calibrationReceiptSha256: calibrationReceipt.receiptSha256,
    calibrationReceiptAttestationSha256,
    calibrationRootManifestSha256: sha(calibrationReceipt.calibrationRootManifest.rootClusterManifestSha256, 'R557.4 calibration root manifest digest'),
    calibrationWorkflowCommit,
    currentRunAuthorization
  }));
  return authorization;
}

function validateR557V4SelectionReceipt(receipt) {
  verifyR557V4Receipt(receipt, R557_V4_SELECTION_RECEIPT_SCHEMA,
    'R494 selection', 'R557_SELECTION_RECEIPT_INVALID');
  validateR557V4ScopedRootManifest(receipt.rootClusterManifest, 'model_selection', {
    trainingClusters: 0, modelSelectionClusters: 12, calibrationClusters: 0, finalTestClusters: 0
  }, 'R494 selection', 'R557_SELECTION_RECEIPT_INVALID');
  if (receipt.modelSelectionSeedCount !== 12
      || receipt.modelSelectionPartitionAccessed !== true
      || receipt.calibrationPartitionAccessed !== false
      || receipt.finalTestPartitionAccessed !== false
      || receipt.qualificationEligible !== false
      || receipt.actionSelectionQualified !== false
      || receipt.actionSubmissionEnabled !== false) {
    fail('R494 receipt is incomplete or crosses its selection-only partition boundary',
      'R557_SELECTION_RECEIPT_INVALID');
  }
  for (const field of ['planSha256', 'trainingReceiptSha256', 'trainingLockSha256', 'trainingLockIdentitySha256']) {
    sha(receipt[field], 'R494 selection.' + field);
  }

  // The R494 receipt is the upstream source of truth for which population/mode
  // cells actually selected a development model. R495 final-test unlock must
  // never be allowed to reclassify one of those cells as NOT_RUN.
  const expectedCellKeys = POPULATIONS.flatMap(populationId =>
    MATCH_MODES.map(matchMode => populationId + '::' + matchMode)).sort();
  if (!Array.isArray(receipt.cells) || receipt.cells.length !== expectedCellKeys.length) {
    fail('R494 receipt must preserve all six population/mode cell dispositions',
      'R557_SELECTION_RECEIPT_INVALID');
  }
  const seenCells = new Set();
  for (const cell of receipt.cells) {
    if (!isR557V4Record(cell)
        || !POPULATIONS.includes(cell.populationId)
        || !MATCH_MODES.includes(cell.matchMode)
        || cell.cellKey !== cell.populationId + '::' + cell.matchMode
        || seenCells.has(cell.cellKey)
        || !Array.isArray(cell.policyGroups)) {
      fail('R494 receipt contains a malformed or duplicate population/mode cell',
        'R557_SELECTION_RECEIPT_INVALID');
    }
    seenCells.add(cell.cellKey);
    const seenPolicies = new Set();
    for (const group of cell.policyGroups) {
      if (!isR557V4Record(group)
          || typeof group.policyKey !== 'string' || !group.policyKey.trim()
          || seenPolicies.has(group.policyKey)
          || !isR557V4Record(group.policyIdentity)
          || typeof group.policyIdentity.id !== 'string' || !group.policyIdentity.id.trim()
          || typeof group.policyIdentity.version !== 'string' || !group.policyIdentity.version.trim()
          || !/^[a-f0-9]{64}$/.test(group.policyIdentity.configSha256 || '')
          || !['SELECTED_DEVELOPMENT_CANDIDATE', 'NOT_QUALIFIED_NO_WINNER'].includes(group.disposition)) {
        fail('R494 receipt contains a malformed, duplicate or unsupported policy-group disposition',
          'R557_SELECTION_RECEIPT_INVALID');
      }
      seenPolicies.add(group.policyKey);
      if (group.disposition === 'SELECTED_DEVELOPMENT_CANDIDATE') {
        if (!isR557V4Record(group.selectedCandidate)
            || typeof group.selectedCandidate.candidateId !== 'string'
            || !group.selectedCandidate.candidateId.trim()
            || !/^[a-f0-9]{64}$/.test(group.selectedCandidate.candidateSha256 || '')
            || !/^[a-f0-9]{64}$/.test(group.selectedCandidate.modelSha256 || '')) {
          fail('R494 selected development policy group is missing its immutable candidate identity',
            'R557_SELECTION_RECEIPT_INVALID');
        }
      } else if (group.selectedCandidate != null) {
        fail('R494 unselected policy group cannot retain a selected candidate',
          'R557_SELECTION_RECEIPT_INVALID');
      }
    }
  }
  if (!same([...seenCells].sort(), expectedCellKeys)) {
    fail('R494 receipt does not preserve the exact six-cell population/mode matrix',
      'R557_SELECTION_RECEIPT_INVALID');
  }
  return receipt;
}
function validateR557V4CalibrationRootManifest(manifest) {
  const invalid = message => fail(message, 'R557_CALIBRATION_RECEIPT_INVALID');
  if (!isR557V4Record(manifest) || manifest.schema !== R557_V4_CALIBRATION_ROOT_MANIFEST_SCHEMA
      || manifest.rootGeneratorVersion !== ROOT_GENERATOR_VERSION_V4
      || !Array.isArray(manifest.generatedPartitions)
      || manifest.generatedPartitions.length !== 1 || manifest.generatedPartitions[0] !== 'calibration'
      || manifest.sourceRootCount !== 12 || !Array.isArray(manifest.sourceRootRegistry)
      || manifest.sourceRootRegistry.length !== 12
      || !Array.isArray(manifest.cells) || manifest.cells.length < 1
      || manifest.cells.length > POPULATIONS.length * MATCH_MODES.length
      || manifest.populationRootCount !== manifest.cells.length * 12
      || !Array.isArray(manifest.populationRootReceiptRegistry)
      || manifest.populationRootReceiptRegistry.length !== manifest.populationRootCount
      || !isR557V4Record(manifest.finalTest) || manifest.finalTest.expectedSeedCount !== 12
      || manifest.finalTest.generatedSourceRootCount !== 0
      || manifest.finalTest.generatedPopulationRootCount !== 0 || manifest.finalTest.accessed !== false
      || manifest.seedManifestSha256 !== getSeedManifestSha256(ROOT_GENERATOR_VERSION_V4)
      || manifest.rootGeneratorConfigSha256 !== getRootGeneratorConfigSha256(ROOT_GENERATOR_VERSION_V4)) {
    invalid('R495 calibration root manifest is invalid or contains final-test access');
  }

  const split = validateR557V4SplitManifest(manifest.splitManifest, {
    trainingClusters: 20, modelSelectionClusters: 12, calibrationClusters: 12, finalTestClusters: 0
  }, 'R495 calibration', 'R557_CALIBRATION_RECEIPT_INVALID');
  sha(manifest.sourceRootRegistrySha256, 'R495 calibration source-root registry digest');
  sha(manifest.populationRootReceiptRegistrySha256, 'R495 calibration population-root registry digest');
  if (manifest.sourceRootRegistrySha256 !== digest(manifest.sourceRootRegistry)) {
    invalid('R495 source-root registry digest does not match its complete registry');
  }

  // The root registry is the canonical 12-root identity set for this
  // calibration execution. Cardinality alone is insufficient: a resealed
  // receipt must not substitute a different cluster or duplicate an identity.
  const sourceByCluster = new Map();
  const sourceByIdentity = new Map();
  for (const row of manifest.sourceRootRegistry) {
    if (!isR557V4Record(row)) invalid('R495 source-root registry contains a malformed row');
    const identity = sha(row.sourceRootIdentitySha256, 'R495 source-root identity');
    const clusterId = sha(row.clusterId, 'R495 source-root cluster ID');
    const receiptSha256 = sha(row.sourceRootReceiptSha256, 'R495 source-root receipt digest');
    if (sourceByCluster.has(clusterId) || sourceByIdentity.has(identity)) {
      invalid('R495 source-root registry repeats a source identity or cluster');
    }
    sourceByCluster.set(clusterId, {
      sourceRootIdentitySha256: identity,
      clusterId,
      sourceRootReceiptSha256: receiptSha256
    });
    sourceByIdentity.set(identity, clusterId);
  }
  const calibrationClusters = split.calibrationClusters.slice().sort();
  if (!same([...sourceByCluster.keys()].sort(), calibrationClusters)) {
    invalid('R495 source-root registry does not equal the 12 calibration split clusters');
  }
  const sortedSourceRegistry = manifest.sourceRootRegistry.slice()
    .sort((a, b) => a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
  if (!same(manifest.sourceRootRegistry, sortedSourceRegistry)) {
    invalid('R495 source-root registry ordering is not canonical');
  }

  // Every active population/mode cell must contain exactly the same 12
  // calibration source roots. The separate population receipt registry must
  // be precisely the sorted flattening of those cell records.
  const cellKeys = new Set();
  const expectedPopulationRegistry = [];
  for (const cell of manifest.cells) {
    if (!isR557V4Record(cell)
        || !POPULATIONS.includes(cell.populationId)
        || !MATCH_MODES.includes(cell.matchMode)
        || cell.cellKey !== cell.populationId + '::' + cell.matchMode
        || cellKeys.has(cell.cellKey)
        || !Array.isArray(cell.roots) || cell.roots.length !== 12) {
      invalid('R495 calibration root manifest has a malformed or duplicate population cell');
    }
    sha(cell.populationContractSha256, 'R495 population contract digest');
    cellKeys.add(cell.cellKey);
    const cellClusters = new Set();
    const cellIdentities = new Set();
    for (const row of cell.roots) {
      if (!isR557V4Record(row)) invalid('R495 calibration cell has a malformed root row');
      const identity = sha(row.sourceRootIdentitySha256, 'R495 cell source-root identity');
      const clusterId = sha(row.clusterId, 'R495 cell source-root cluster ID');
      const initialStateSha256 = sha(row.initialStateSha256, 'R495 cell initial-state digest');
      const sourceReceiptSha256 = sha(row.sourceRootReceiptSha256, 'R495 cell source-root receipt digest');
      const populationReceiptSha256 = sha(row.populationRootReceiptSha256, 'R495 cell population-root receipt digest');
      const source = sourceByCluster.get(clusterId);
      if (!source || source.sourceRootIdentitySha256 !== identity
          || source.sourceRootReceiptSha256 !== sourceReceiptSha256
          || cellClusters.has(clusterId) || cellIdentities.has(identity)) {
        invalid('R495 calibration cell roots do not match the complete source-root registry');
      }
      cellClusters.add(clusterId);
      cellIdentities.add(identity);
      expectedPopulationRegistry.push({
        cellKey: cell.cellKey,
        clusterId,
        sourceRootIdentitySha256: identity,
        populationRootReceiptSha256: populationReceiptSha256,
        initialStateSha256
      });
    }
    if (!same([...cellClusters].sort(), calibrationClusters)
        || !same([...cellIdentities].sort(), [...sourceByIdentity.keys()].sort())) {
      invalid('R495 calibration cell does not contain the same complete 12-root source set');
    }
  }

  expectedPopulationRegistry.sort((a, b) =>
    (a.cellKey + '::' + a.clusterId).localeCompare(b.cellKey + '::' + b.clusterId));
  if (expectedPopulationRegistry.length !== manifest.populationRootCount
      || manifest.populationRootReceiptRegistrySha256 !== digest(manifest.populationRootReceiptRegistry)
      || !same(manifest.populationRootReceiptRegistry, expectedPopulationRegistry)) {
    invalid('R495 population-root receipt registry is not the exact flattening of the per-cell roots');
  }

  const core = { ...manifest };
  delete core.rootClusterManifestSha256;
  if (sha(manifest.rootClusterManifestSha256, 'calibration root manifest digest') !== digest(core)) {
    invalid('R495 calibration root manifest digest is invalid');
  }
  return manifest;
}
function validateR557V4CalibrationReceipt(receipt, selectionReceipt) {
  verifyR557V4Receipt(receipt, R557_V4_CALIBRATION_RECEIPT_SCHEMA,
    'R495 calibration', 'R557_CALIBRATION_RECEIPT_INVALID');
  validateR557V4SelectionReceipt(selectionReceipt);
  const rootManifest = validateR557V4CalibrationRootManifest(receipt.calibrationRootManifest);
  const selectedGroupsByCell = new Map();
  for (const selectionCell of selectionReceipt.cells) {
    const selectedGroups = selectionCell.policyGroups.filter(group =>
      group.disposition === 'SELECTED_DEVELOPMENT_CANDIDATE');
    selectedGroupsByCell.set(selectionCell.cellKey, selectedGroups);
  }
  if (receipt.selectionReceiptSha256 !== selectionReceipt.receiptSha256) {
    fail('R495 receipt must bind the exact upstream R494 selection receipt',
      'R557_CALIBRATION_RECEIPT_INVALID');
  }
  if (receipt.trainingPartitionAccessed !== true
      || receipt.modelSelectionPartitionConsumedUpstream !== true
      || receipt.calibrationPartitionAccessed !== true
      || receipt.finalTestPartitionAccessed !== false
      || receipt.finalTestRootGenerationCount !== 0
      || receipt.finalTestRootReadCount !== 0
      || receipt.calibrationSeedCount !== 12
      || receipt.calibrationSourceRootCount !== 12
      || receipt.calibrationPopulationRootCount !== rootManifest.populationRootCount
      || receipt.sourceRootReceiptRegistrySha256 !== rootManifest.sourceRootRegistrySha256
      || receipt.populationRootReceiptRegistrySha256 !== rootManifest.populationRootReceiptRegistrySha256
      || receipt.qualificationEligible !== false
      || receipt.actionSelectionQualified !== false
      || receipt.actionSubmissionEnabled !== false) {
    fail('R495 receipt is incomplete, mismatched to its root manifest, or crosses the final-test partition boundary',
      'R557_CALIBRATION_RECEIPT_INVALID');
  }
  for (const field of ['planSha256', 'selectionPlanSha256', 'trainingReceiptSha256',
    'trainingLockSha256', 'trainingLockIdentitySha256', 'selectionReceiptSha256']) {
    sha(receipt[field], 'R495 calibration.' + field);
  }

  // The outer receipt records all six population/mode cells, including cells
  // that were explicitly NOT_RUN. Only cells carrying a calibration root
  // manifest projection are root-bearing; their set must match the manifest
  // exactly. This prevents a resealed manifest from dropping a completed cell
  // (or manufacturing roots for a NOT_RUN cell).
  const expectedReceiptCellKeys = new Set(POPULATIONS.flatMap(populationId =>
    MATCH_MODES.map(matchMode => populationId + '::' + matchMode)));
  if (!Array.isArray(receipt.cells) || receipt.cells.length !== expectedReceiptCellKeys.size) {
    fail('R495 receipt must preserve all six population/mode cell dispositions',
      'R557_CALIBRATION_RECEIPT_INVALID');
  }
  const receiptCellKeys = new Set();
  const rootBearingReceiptCellKeys = new Set();
  const manifestCellsByKey = new Map(rootManifest.cells.map(cell => [cell.cellKey, cell]));
  const completedDisposition = 'CALIBRATION_COMPLETED_WITH_DEVELOPMENT_CANDIDATES';
  const unqualifiedDisposition = 'NOT_QUALIFIED_OR_NOT_RUN';
  const notRunDisposition = 'NOT_RUN_NO_SELECTED_DEVELOPMENT_CANDIDATE';

  for (const cell of receipt.cells) {
    if (!isR557V4Record(cell)
        || !POPULATIONS.includes(cell.populationId)
        || !MATCH_MODES.includes(cell.matchMode)
        || cell.cellKey !== cell.populationId + '::' + cell.matchMode
        || !expectedReceiptCellKeys.has(cell.cellKey)
        || receiptCellKeys.has(cell.cellKey)
        || !Array.isArray(cell.policyGroups)) {
      fail('R495 receipt contains a malformed or duplicate population/mode cell',
        'R557_CALIBRATION_RECEIPT_INVALID');
    }
    receiptCellKeys.add(cell.cellKey);
    const manifestCell = manifestCellsByKey.get(cell.cellKey);
    const hasManifestCell = cell.calibrationRootManifestCell != null;
    const hasCompletedPolicyGroup = cell.policyGroups.some(group =>
      isR557V4Record(group)
        && group.disposition === 'CROSS_FITTED_CALIBRATION_COMPLETED_DEVELOPMENT_ONLY');

    const selectedGroups = selectedGroupsByCell.get(cell.cellKey) || [];
    if (cell.disposition === notRunDisposition) {
      const hasRootClusters = cell.calibrationRootClusters != null
        && (!Array.isArray(cell.calibrationRootClusters) || cell.calibrationRootClusters.length !== 0);
      if (selectedGroups.length !== 0
          || cell.calibrationRootCount !== 0 || hasManifestCell || hasRootClusters
          || manifestCell || hasCompletedPolicyGroup) {
        fail('R495 NOT_RUN cell must not claim or hide generated calibration roots',
          'R557_CALIBRATION_RECEIPT_INVALID');
      }
      continue;
    }

    if (cell.disposition !== completedDisposition && cell.disposition !== unqualifiedDisposition) {
      fail('R495 receipt cell has an unsupported calibration disposition',
        'R557_CALIBRATION_RECEIPT_INVALID');
    }
    const calibrationGroupsByKey = new Map();
    if (!Array.isArray(cell.policyGroups)) {
      fail('R495 root-bearing cell must preserve its selected policy groups',
        'R557_CALIBRATION_RECEIPT_INVALID');
    }
    for (const group of cell.policyGroups) {
      if (!isR557V4Record(group)
          || typeof group.policyKey !== 'string' || !group.policyKey.trim()
          || calibrationGroupsByKey.has(group.policyKey)) {
        fail('R495 root-bearing cell contains a malformed or duplicate calibration policy group',
          'R557_CALIBRATION_RECEIPT_INVALID');
      }
      calibrationGroupsByKey.set(group.policyKey, group);
    }
    const selectedPolicyKeys = selectedGroups.map(group => group.policyKey).sort();
    if (!selectedGroups.length
        || !same([...calibrationGroupsByKey.keys()].sort(), selectedPolicyKeys)
        || selectedGroups.some(group => {
          const calibrated = calibrationGroupsByKey.get(group.policyKey);
          return !calibrated || !same(calibrated.policyIdentity, group.policyIdentity);
        })) {
      fail('R495 root-bearing policy groups must exactly match the upstream R494 selected development groups',
        'R557_CALIBRATION_RECEIPT_INVALID');
    }
    if (!manifestCell || !hasManifestCell || cell.calibrationRootCount !== 12
        || !Array.isArray(cell.calibrationRootClusters) || cell.calibrationRootClusters.length !== 12
        || !same(cell.calibrationRootManifestCell, manifestCell)
        || !same(cell.calibrationRootClusters, manifestCell.roots.map(row => row.clusterId).slice().sort())
        || cell.policyGroups.length === 0
        || (cell.disposition === completedDisposition && !hasCompletedPolicyGroup)
        || (cell.disposition === unqualifiedDisposition && hasCompletedPolicyGroup)) {
      fail('R495 receipt root-bearing cell does not match its exact manifest cell and 12-root disposition',
        'R557_CALIBRATION_RECEIPT_INVALID');
    }
    rootBearingReceiptCellKeys.add(cell.cellKey);
  }

  if (!same([...receiptCellKeys].sort(), [...expectedReceiptCellKeys].sort())
      || !same([...rootBearingReceiptCellKeys].sort(), [...manifestCellsByKey.keys()].sort())) {
    fail('R495 receipt and calibration root manifest do not contain the same complete active cell set',
      'R557_CALIBRATION_RECEIPT_INVALID');
  }
  return receipt;
}
function getCalibrationSeedInventory(rootGeneratorVersion = ROOT_GENERATOR_VERSION_V4, selectionReceipt, authorization) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  if (version !== ROOT_GENERATOR_VERSION_V4) {
    fail('the calibration-only inventory API is reserved for the R557.4 split protocol',
      'R557_CALIBRATION_SEED_INVENTORY_VERSION_MISMATCH');
  }
  // Check the source-issued capability and exact receipt object identity
  // before inspecting any caller-supplied receipt fields. An unauthorized
  // caller must not be able to use malformed receipt contents as a validity
  // oracle. The identity is retained in the private WeakMap at issuance.
  const proof = authorization && V4_CALIBRATION_AUTHORIZATIONS.get(authorization);
  if (!proof || proof.schema !== 'veyra.plan07.stage_d.calibration_inventory_authorization.r557_v4.v1'
      || proof.currentRunAuthorization?.scope !== 'calibration'
      || proof.currentRunAuthorization.workflowPath
        !== R557_V4_CURRENT_RUN_POLICIES.calibration.workflowPath
      || proof.selectionReceipt !== selectionReceipt) {
    fail('R557.4 calibration inventory requires a source-issued attested selection receipt capability',
      'R557_CALIBRATION_AUTHORIZATION_REQUIRED');
  }
  // The authorized object may still have been mutated after capability
  // issuance. Revalidate its digest and all source/partition bindings only
  // after authorization and exact-object matching have succeeded.
  validateR557V4SelectionReceipt(selectionReceipt);
  if (proof.selectionReceiptSha256 !== selectionReceipt.receiptSha256
      || proof.trainingReceiptSha256 !== selectionReceipt.trainingReceiptSha256
      || proof.trainingLockSha256 !== selectionReceipt.trainingLockSha256
      || proof.trainingLockIdentitySha256 !== selectionReceipt.trainingLockIdentitySha256) {
    fail('R557.4 calibration authorization no longer matches the verified selection receipt',
      'R557_CALIBRATION_AUTHORIZATION_REQUIRED');
  }
  const pinned = getPinnedSeedManifestState(version).manifest;
  const allocation = ROOT_GENERATOR_CONFIG_V4.splitAllocation;
  if (!Array.isArray(pinned.seeds) || pinned.seeds.length !== 56) {
    fail('R557.4 pinned seed source has an unexpected total cardinality', 'R557_SEED_MANIFEST_INVALID');
  }
  const training = validateV4SeedRows(pinned.seeds.slice(0, allocation.training),
    'training', 'R557.4 upstream training inventory', allocation.training);
  const selectionStart = allocation.training;
  const selection = validateV4SeedRows(pinned.seeds.slice(selectionStart,
    selectionStart + allocation.model_selection), 'model_selection',
    'R557.4 upstream model-selection inventory', allocation.model_selection);
  const calibrationStart = selectionStart + allocation.model_selection;
  const seeds = validateV4SeedRows(pinned.seeds.slice(calibrationStart,
    calibrationStart + allocation.calibration), 'calibration',
    'R557.4 calibration-only seed inventory', allocation.calibration)
    .slice().sort((a, b) => a.seedId.localeCompare(b.seedId));
  const priorIds = new Set([...training, ...selection].map(row => row.seedId));
  const priorSeeds = new Set([...training, ...selection].map(row => row.seed));
  if (seeds.some(row => priorIds.has(row.seedId) || priorSeeds.has(row.seed))) {
    fail('R557.4 calibration inventory overlaps a completed upstream partition', 'R557_SEED_PARTITION_OVERLAP');
  }
  return issueV4SeedInventory('calibration', R557_V4_CALIBRATION_SEED_INVENTORY_SCHEMA, {
    expectedCount: allocation.calibration,
    fields: {
      rootGeneratorId: pinned.rootGeneratorId,
      rootGeneratorVersion: pinned.rootGeneratorVersion,
      simulatorVersion: pinned.simulatorVersion,
      seedProtocol: pinned.seedProtocol,
      splitProtocol: pinned.splitProtocol,
      seedManifestSha256: getSeedManifestSha256(version),
      selectionReceiptSha256: selectionReceipt.receiptSha256,
      selectionPlanSha256: selectionReceipt.planSha256,
      selectionWorkflowCommit: selectionReceipt.selectionWorkflowCommit,
      selectionReceiptAttestationSha256: proof.selectionReceiptAttestationSha256,
      currentWorkflowAuthorizationSha256: proof.currentRunAuthorization.tokenSha256,
      currentWorkflowRunId: proof.currentRunAuthorization.runId,
      currentWorkflowRunAttempt: proof.currentRunAuthorization.runAttempt,
      currentWorkflowSha: proof.currentRunAuthorization.workflowSha,
      trainingReceiptSha256: selectionReceipt.trainingReceiptSha256
    }
  }, seeds);
}
function validateR557V4FinalTestAuthorizationBindings(
  proof, calibrationReceipt, selectionReceipt,
  rootGeneratorVersion = ROOT_GENERATOR_VERSION_V4
) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  const policy = R557_V4_CURRENT_RUN_POLICIES.final_test;
  const run = proof?.currentRunAuthorization;
  if (!policy || version !== ROOT_GENERATOR_VERSION_V4
      || !isR557V4Record(proof)
      || proof.schema !== 'veyra.plan07.stage_d.final_test_inventory_authorization.r557_v4.v1'
      || !isR557V4Record(run)
      || run.scope !== 'final_test'
      || run.audience !== policy.audience
      || run.workflowPath !== policy.workflowPath
      || run.workflowRef !== R557_V4_GITHUB_REPOSITORY + '/' + policy.workflowPath + '@refs/heads/main'
      || !/^[a-f0-9]{40}$/i.test(run.workflowSha || '')
      || !/^\d+$/.test(run.runId || '')
      || !/^\d+$/.test(run.runAttempt || '')
      || !policy.allowedEvents.includes(run.eventName)
      || !/^[a-f0-9]{64}$/i.test(run.jtiSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(run.tokenSha256 || '')) {
    fail('R557.4 final-test capability is not bound to the dedicated protected-main current workflow run',
      'R557_FINAL_TEST_AUTHORIZATION_MISMATCH');
  }

  const expectedBindings = {
    seedManifestSha256: getSeedManifestSha256(version),
    trainingReceiptSha256: selectionReceipt?.trainingReceiptSha256,
    trainingSourceCommit: selectionReceipt?.trainingSourceCommit,
    trainingLockSha256: selectionReceipt?.trainingLockSha256,
    trainingLockIdentitySha256: selectionReceipt?.trainingLockIdentitySha256,
    selectionReceiptSha256: selectionReceipt?.receiptSha256,
    selectionRootClusterManifestSha256: selectionReceipt?.rootClusterManifest?.sha256,
    selectionWorkflowCommit: selectionReceipt?.selectionWorkflowCommit,
    calibrationReceiptSha256: calibrationReceipt?.receiptSha256,
    calibrationRootManifestSha256: calibrationReceipt?.calibrationRootManifest?.rootClusterManifestSha256,
    calibrationWorkflowCommit: calibrationReceipt?.evaluatorIdentity?.calibrationWorkflowCommit
  };
  for (const [field, expected] of Object.entries(expectedBindings)) {
    if (typeof expected !== 'string' || !expected || proof[field] !== expected) {
      fail('R557.4 final-test authorization is not bound to the exact upstream receipt identity: ' + field,
        'R557_FINAL_TEST_AUTHORIZATION_MISMATCH');
    }
  }
  if (calibrationReceipt?.trainingReceiptSha256 !== proof.trainingReceiptSha256
      || calibrationReceipt?.trainingLockSha256 !== proof.trainingLockSha256
      || calibrationReceipt?.trainingLockIdentitySha256 !== proof.trainingLockIdentitySha256) {
    fail('R557.4 calibration receipt and final-test authorization disagree on the training receipt/lock',
      'R557_FINAL_TEST_AUTHORIZATION_MISMATCH');
  }
  for (const field of [
    'trainingReceiptAttestationSha256',
    'trainingRootClusterManifestSha256',
    'selectionReceiptAttestationSha256',
    'calibrationReceiptAttestationSha256'
  ]) {
    sha(proof[field], 'R557.4 final-test authorization.' + field);
  }
  if (!/^[a-f0-9]{40}$/i.test(proof.trainingSourceCommit || '')
      || !/^[a-f0-9]{40}$/i.test(proof.selectionWorkflowCommit || '')
      || !/^[a-f0-9]{40}$/i.test(proof.calibrationWorkflowCommit || '')) {
    fail('R557.4 final-test authorization contains a malformed protected-main workflow commit',
      'R557_FINAL_TEST_AUTHORIZATION_MISMATCH');
  }
  return true;
}

function getFinalTestSeedInventory(
  rootGeneratorVersion = ROOT_GENERATOR_VERSION_V4,
  calibrationReceipt, selectionReceipt, authorization
) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  if (version !== ROOT_GENERATOR_VERSION_V4) {
    fail('the final-test-only inventory API is reserved for the R557.4 split protocol',
      'R557_FINAL_TEST_SEED_INVENTORY_VERSION_MISMATCH');
  }
  const proof = authorization && V4_FINAL_TEST_AUTHORIZATIONS.get(authorization);
  if (!proof || proof.schema !== 'veyra.plan07.stage_d.final_test_inventory_authorization.r557_v4.v1') {
    fail('R557.4 final-test inventory requires the source-issued three-receipt and current-run capability',
      'R557_FINAL_TEST_AUTHORIZATION_REQUIRED');
  }
  if (!isR557V4Record(calibrationReceipt) || !isR557V4Record(selectionReceipt)) {
    fail('completed R557.4 calibration and selection receipts are required before final-test inventory access',
      'R557_CALIBRATION_RECEIPT_REQUIRED');
  }

  validateR557V4CalibrationReceipt(calibrationReceipt, selectionReceipt);
  validateR557V4SelectionReceipt(selectionReceipt);
  if (calibrationReceipt.selectionReceiptSha256 !== selectionReceipt.receiptSha256
      || calibrationReceipt.selectionPlanSha256 !== selectionReceipt.planSha256
      || calibrationReceipt.trainingReceiptSha256 !== selectionReceipt.trainingReceiptSha256
      || calibrationReceipt.trainingLockSha256 !== selectionReceipt.trainingLockSha256
      || calibrationReceipt.trainingLockIdentitySha256 !== selectionReceipt.trainingLockIdentitySha256) {
    fail('R495 receipt does not bind the exact completed R494 selection receipt',
      'R557_CALIBRATION_RECEIPT_INVALID');
  }
  const selectionSplit = selectionReceipt.rootClusterManifest.splitManifest;
  const calibrationManifest = calibrationReceipt.calibrationRootManifest;
  const calibrationSelectionClusters = calibrationManifest.splitManifest.modelSelectionClusters
    .slice().sort().join('|');
  if (calibrationManifest.selectionRootManifestSha256 !== selectionReceipt.rootClusterManifest.sha256
      || calibrationSelectionClusters !== selectionSplit.modelSelectionClusters.slice().sort().join('|')) {
    fail('R495 calibration roots do not bind the exact consumed R494 selection manifest',
      'R557_CALIBRATION_RECEIPT_INVALID');
  }
  validateR557V4FinalTestAuthorizationBindings(
    proof, calibrationReceipt, selectionReceipt, version
  );

  const pinned = getPinnedSeedManifestState(version).manifest;
  const allocation = ROOT_GENERATOR_CONFIG_V4.splitAllocation;
  if (!Array.isArray(pinned.seeds) || pinned.seeds.length !== 56) {
    fail('R557.4 pinned seed source has an unexpected total cardinality', 'R557_SEED_MANIFEST_INVALID');
  }
  const training = validateV4SeedRows(pinned.seeds.slice(0, allocation.training),
    'training', 'R557.4 final-test upstream training inventory', allocation.training);
  const selectionStart = allocation.training;
  const selection = validateV4SeedRows(pinned.seeds.slice(selectionStart,
    selectionStart + allocation.model_selection), 'model_selection',
    'R557.4 final-test upstream selection inventory', allocation.model_selection);
  const calibrationStart = selectionStart + allocation.model_selection;
  const calibration = validateV4SeedRows(pinned.seeds.slice(calibrationStart,
    calibrationStart + allocation.calibration), 'calibration',
    'R557.4 final-test upstream calibration inventory', allocation.calibration);
  const finalStart = calibrationStart + allocation.calibration;
  const seeds = validateV4SeedRows(pinned.seeds.slice(finalStart,
    finalStart + allocation.final_test), 'final_test',
    'R557.4 final-test-only seed inventory', allocation.final_test);
  const priorIds = new Set([...training, ...selection, ...calibration].map(row => row.seedId));
  const priorSeeds = new Set([...training, ...selection, ...calibration].map(row => row.seed));
  if (seeds.some(row => priorIds.has(row.seedId) || priorSeeds.has(row.seed))) {
    fail('R557.4 final-test inventory overlaps a consumed upstream partition', 'R557_SEED_PARTITION_OVERLAP');
  }
  return issueV4SeedInventory('final_test', R557_V4_FINAL_TEST_SEED_INVENTORY_SCHEMA, {
    expectedCount: allocation.final_test,
    fields: {
      rootGeneratorId: pinned.rootGeneratorId,
      rootGeneratorVersion: pinned.rootGeneratorVersion,
      simulatorVersion: pinned.simulatorVersion,
      seedProtocol: pinned.seedProtocol,
      splitProtocol: pinned.splitProtocol,
      seedManifestSha256: getSeedManifestSha256(version),
      trainingReceiptSha256: proof.trainingReceiptSha256,
      trainingSourceCommit: proof.trainingSourceCommit,
      trainingReceiptAttestationSha256: proof.trainingReceiptAttestationSha256,
      trainingLockSha256: proof.trainingLockSha256,
      trainingLockIdentitySha256: proof.trainingLockIdentitySha256,
      trainingRootClusterManifestSha256: proof.trainingRootClusterManifestSha256,
      selectionReceiptSha256: proof.selectionReceiptSha256,
      selectionReceiptAttestationSha256: proof.selectionReceiptAttestationSha256,
      selectionRootClusterManifestSha256: proof.selectionRootClusterManifestSha256,
      selectionWorkflowCommit: proof.selectionWorkflowCommit,
      calibrationReceiptSha256: proof.calibrationReceiptSha256,
      calibrationReceiptAttestationSha256: proof.calibrationReceiptAttestationSha256,
      calibrationRootManifestSha256: proof.calibrationRootManifestSha256,
      calibrationWorkflowCommit: proof.calibrationWorkflowCommit,
      currentWorkflowAuthorizationSha256: proof.currentRunAuthorization.tokenSha256,
      currentWorkflowJtiSha256: proof.currentRunAuthorization.jtiSha256,
      currentWorkflowRunId: proof.currentRunAuthorization.runId,
      currentWorkflowRunAttempt: proof.currentRunAuthorization.runAttempt,
      currentWorkflowRef: proof.currentRunAuthorization.workflowRef,
      currentWorkflowSha: proof.currentRunAuthorization.workflowSha
    }
  }, seeds);
}
function seedEntryForId(seedId, rootGeneratorVersion = ROOT_GENERATOR_VERSION_V1, seedInventory) {
  const id = nonempty(seedId, 'seedId');
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  if (version === ROOT_GENERATOR_VERSION_V4) {
    const capability = seedInventory && V4_SEED_INVENTORY_CAPABILITIES.get(seedInventory);
    if (!capability) {
      fail('raw R557.4 seed IDs cannot be resolved without a scoped inventory capability',
        'R557_V4_SEED_GENERATION_CAPABILITY_REQUIRED');
    }
    return requireV4SeedInventory(seedInventory, id, capability.scope);
  }
  const row = getSeedManifest(version).seeds.find(item => item.seedId === id);
  if (!row) fail('R557 seedId is not in the pinned manifest: ' + id, 'R557_SEED_NOT_IN_MANIFEST');
  return row;
}
function makeBaseRootState(seedEntry, rootGeneratorVersion = ROOT_GENERATOR_VERSION_V1) {
  const stream=new Random.RandomStream(seedEntry.seed), roster=[];
  for (const side of ['ally','enemy']) for (let position=1;position<=5;position++) {
    const className=CLASS_NAMES[randomInt(stream,0,CLASS_NAMES.length-1)];
    const maxHP=1000, hp=randomInt(stream,620,maxHP);
    // Preserve the original v1/v2 draw order: shield, resource, token,
    // advanced-resource name, then combat stats. v3 discards only the sampled
    // legacy token value after consuming that same draw.
    const shield=randomInt(stream,0,90), resource=randomInt(stream,0,100);
    const sampledLegacyTokens=randomInt(stream,35,100);
    const advancedResourceName=RESOURCE_NAMES[randomInt(stream,0,RESOURCE_NAMES.length-1)];
    const matchStartBaseline = rootGeneratorVersion === ROOT_GENERATOR_VERSION_V3
      || rootGeneratorVersion === ROOT_GENERATOR_VERSION_V4;
    roster.push(Effects.makeCombatant({
      id:side+'-'+position,side,maxHP,hp,
      shield,resource,resourceMax:100,
      armorPenBuff:0,
      critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance:0,
      class:className,position,
      tokens:matchStartBaseline ? 40 : sampledLegacyTokens,
      tokensMax:matchStartBaseline ? 40 : 100,
      advancedResourceName,
      chaosMarks:0,attackCore:randomInt(stream,80,145),attackEquipment:randomInt(stream,0,18),
      petAttackContribution:randomInt(stream,0,12),defenseCore:randomInt(stream,80,145),
      defenseEquipment:randomInt(stream,0,18),petDefenseContribution:randomInt(stream,0,12),petDefenseRaw:0
    }));
  }
  return roster;
}
function generateSourceRoot(seedId, {
  rootGeneratorVersion = ROOT_GENERATOR_VERSION_V1,
  seedInventory
} = {}) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  const config = getRootGeneratorConfig(version);
  const schemas = getReceiptSchemas(version);
  const manifestState = getPinnedSeedManifestState(version);
  const seedEntry = seedEntryForId(seedId, version, seedInventory);
  const initialState = makeBaseRootState(seedEntry, version);
  const initialStateSha256=digest(initialState),initialActorSide=seedEntry.seed%2===0?'ally':'enemy';
  const initialActorId=initialActorSide+'-1';
  const initiativeOrder=initialActorSide==='ally'
    ? initialState.map(unit=>String(unit.id))
    : [...initialState.filter(unit=>unit.side==='enemy'),...initialState.filter(unit=>unit.side==='ally')].map(unit=>String(unit.id));
  const identity={
    schema:schemas.sourceIdentity,rootGeneratorId:config.rootGeneratorId,
    rootGeneratorVersion:config.rootGeneratorVersion,rootGeneratorConfigSha256:getRootGeneratorConfigSha256(version),
    seedManifestSha256:manifestState.sha256,seedId:seedEntry.seedId,seed:seedEntry.seed,
    splitPartition:seedEntry.splitPartition,simulatorVersion:getCounterfactual().SIMULATION_VERSION,
    initialStateSha256,initialActorId,initiativeOrderSha256:digest(initiativeOrder)
  };
  const sourceRootIdentitySha256=digest(identity);
  const clusterId=digest({schema:schemas.clusterIdentity,sourceRootIdentitySha256});
  const core={schema:schemas.sourceReceipt,identity,sourceRootIdentitySha256,clusterId};
  const sourceRootReceipt=freeze({...core,sha256:digest(core)});
  return freeze({seedEntry,initialState,initialActorId,initiativeOrder,initialStateSha256,sourceRootIdentitySha256,clusterId,sourceRootReceipt});
}
function validatePopulationContract(descriptor) {
  // Resolve lazily: R419 loads the learning pipeline, which in turn loads R273 and this generator.
  const R419 = __require('training/wpr/engine_selfplay_wpr_population.js');
  if (!descriptor || typeof descriptor!=='object' || !descriptor.contract) fail('R557 requires a validated R419 population contract');
  const contractSha256=sha(descriptor.sha256,'population contract digest');
  const verifiedContract=R419.validatePopulationDomain(descriptor.contract);
  if (verifiedContract.sha256!==contractSha256 || digest(verifiedContract.contract)!==contractSha256) {
    fail('R557 population contract does not match the canonical R419 validation result','R557_POPULATION_CONTRACT_MISMATCH');
  }
  const contract=verifiedContract.contract;
  if (!POPULATIONS.includes(contract.populationId) || !MATCH_MODES.includes(contract.matchMode)
      || contract.sourceKind!=='engine_simulator' || contract.labelSource!=='engine_terminal_outcome'
      || contract.seedProtocol!=='deterministic_no_luck' || contract.simulatorVersion!==getCounterfactual().SIMULATION_VERSION
      || !contract.controllerCounts || !contract.startingAliveCounts) {
    fail('R557 population contract does not match the maintained simulator source domain','R557_POPULATION_CONTRACT_MISMATCH');
  }
  const slots=contract.matchMode==='1v1'?1:5;
  for (const side of ['ally','enemy']) {
    const counts=contract.controllerCounts[side];
    if (!counts || ['engine','gameAi','player'].some(key=>!Number.isInteger(counts[key]) || counts[key]<0)
        || counts.engine+counts.gameAi+counts.player!==slots
        || !Number.isInteger(contract.startingAliveCounts[side])
        || contract.startingAliveCounts[side]<1 || contract.startingAliveCounts[side]>slots) {
      fail('R557 controller/alive counts do not fit the declared match mode','R557_POPULATION_CONTRACT_MISMATCH');
    }
  }
  return {contract:clone(contract),sha256:contractSha256};
}
function controllerAtSlot(contract,side,position) {
  const counts=contract.controllerCounts[side];
  if (position<=counts.engine) return 'engine';
  if (position<=counts.engine+counts.gameAi) return 'game_ai';
  if (position<=counts.engine+counts.gameAi+counts.player) return 'player';
  fail('R557 controller projection has an uncovered slot','R557_POPULATION_PROJECTION_INVALID');
}
function generatePopulationRoot({
  seedId,
  populationContract,
  rootGeneratorVersion = ROOT_GENERATOR_VERSION_V1,
  seedInventory
} = {}) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  const config = getRootGeneratorConfig(version);
  const schemas = getReceiptSchemas(version);
  const manifestState = getPinnedSeedManifestState(version);
  const root = generateSourceRoot(seedId, { rootGeneratorVersion: version, seedInventory });
  const validated=validatePopulationContract(populationContract),contract=validated.contract;
  const teamSize=contract.matchMode==='1v1'?1:5,idMap=new Map(),initialState=[];
  for(const side of ['ally','enemy']) for(let position=1;position<=teamSize;position++){
    const controller=controllerAtSlot(contract,side,position),sourceId=side+'-'+position;
    const original=root.initialState.find(unit=>String(unit.id)===sourceId);
    if(!original)fail('R557 source root is missing a population slot','R557_POPULATION_PROJECTION_INVALID');
    const unit=clone(original);unit.id=side+':'+contract.populationId+':'+controller+':'+position;unit.position=position;
    if(position>contract.startingAliveCounts[side]){unit.hp=0;unit.alive=false;}
    idMap.set(sourceId,unit.id);initialState.push(unit);
  }
  const initialActorId=idMap.get(root.initialActorId);
  if(!initialActorId)fail('R557 projection did not retain the source-root initial actor','R557_POPULATION_PROJECTION_INVALID');
  const initiativeOrder=root.initiativeOrder.filter(id=>idMap.has(id)).map(id=>idMap.get(id));
  if(initiativeOrder.length!==initialState.length)fail('R557 initiative projection is incomplete','R557_POPULATION_PROJECTION_INVALID');
  const initialStateSha256=digest(initialState);
  const receiptCore={
    schema:schemas.populationReceipt,sourceRootIdentitySha256:root.sourceRootIdentitySha256,
    sourceRootReceiptSha256:root.sourceRootReceipt.sha256,clusterId:root.clusterId,
    rootGeneratorId:config.rootGeneratorId,rootGeneratorVersion:config.rootGeneratorVersion,
    rootGeneratorConfigSha256:getRootGeneratorConfigSha256(version),seedManifestSha256:manifestState.sha256,
    seedId:root.seedEntry.seedId,seed:root.seedEntry.seed,splitPartition:root.seedEntry.splitPartition,
    simulatorVersion:getCounterfactual().SIMULATION_VERSION,populationId:contract.populationId,matchMode:contract.matchMode,
    populationContractSha256:validated.sha256,controllerCounts:clone(contract.controllerCounts),
    startingAliveCounts:clone(contract.startingAliveCounts),initialStateSha256,initialActorId
  };
  const populationRootReceipt=freeze({...receiptCore,sha256:digest(receiptCore)});
  const scenario={
    schema:'veyra.plan07.simulator_population_root_scenario.r557.v1',
    scenarioId:'r557:'+root.seedEntry.seedId+':'+contract.populationId+':'+contract.matchMode,
    sourceMatchId:'r557:'+root.sourceRootIdentitySha256,sourceMatchStartedAtMs:0,sourceMatchFinalAtMs:1,scenarioStartedAtMs:0,
    initialState,initialActorId,initiativeOrder,randomSeed:root.seedEntry.seed,rootGenerationSeed:root.seedEntry.seed,
    syntheticOnly:true,initialStateCluster:root.clusterId,initialStateSha256,simulatorVersion:getCounterfactual().SIMULATION_VERSION,
    populationId:contract.populationId,matchMode:contract.matchMode,populationContractSha256:validated.sha256,
    populationContract:clone(contract),controllerCounts:clone(contract.controllerCounts),startingAliveCounts:clone(contract.startingAliveCounts),
    splitPartition:root.seedEntry.splitPartition,seedManifestSha256:manifestState.sha256,
    rootGeneratorId:config.rootGeneratorId,rootGeneratorVersion:config.rootGeneratorVersion,
    rootGeneratorConfigSha256:getRootGeneratorConfigSha256(version),sourceRootIdentitySha256:root.sourceRootIdentitySha256,
    sourceRootReceipt:root.sourceRootReceipt,sourceRootReceiptSha256:root.sourceRootReceipt.sha256,
    populationRootReceipt,populationRootReceiptSha256:populationRootReceipt.sha256,
    rootProvenanceStatus:'source_generated_r557',qualificationEligible:false
  };
  getCounterfactual().validateScenario(scenario,0);
  if (version === ROOT_GENERATOR_VERSION_V4) attachV4ScenarioInventory(scenario, seedInventory);
  return freeze(scenario);
}
function validateScenarioBranch(scenario,expected) {
  const branch=scenario.scenarioBranch;
  if (branch==null) {
    if (scenario.scenarioId!==expected.scenarioId || scenario.randomSeed!==expected.randomSeed) {
      fail('R557 base scenario identity differs from its pinned generated population root','R557_POPULATION_ROOT_RECEIPT_MISMATCH');
    }
    return freeze({kind:'source_root_seed_identity',branchIndex:0,branchCount:1,branchId:expected.randomSeed});
  }
  const branchKeys=['branchCount','branchId','branchIndex','protocol','rootSeed','schema','sourceScenarioId'];
  if (!branch || typeof branch!=='object' || Array.isArray(branch)
      || Object.keys(branch).sort().join('|')!==branchKeys.join('|')
      || branch.schema!==SCENARIO_BRANCH_SCHEMA
      || branch.protocol!==SCENARIO_BRANCH_PROTOCOL
      || branch.sourceScenarioId!==expected.scenarioId
      || !Number.isSafeInteger(branch.rootSeed) || branch.rootSeed!==expected.randomSeed
      || !Number.isSafeInteger(branch.branchCount) || branch.branchCount<2 || branch.branchCount>MAX_SCENARIO_BRANCHES
      || !Number.isSafeInteger(branch.branchIndex) || branch.branchIndex<1 || branch.branchIndex>branch.branchCount) {
    fail('R557 derived scenario branch metadata is invalid','R557_SCENARIO_BRANCH_INVALID');
  }
  const expectedBranchId=expected.randomSeed*100+branch.branchIndex;
  if (!Number.isSafeInteger(expectedBranchId) || branch.branchId!==expectedBranchId
      || scenario.randomSeed!==expectedBranchId
      || scenario.scenarioId!==expected.scenarioId+':branch-'+branch.branchIndex) {
    fail('R557 derived scenario branch identity does not match its pinned root seed and branch index',
      'R557_SCENARIO_BRANCH_INVALID');
  }
  return freeze({kind:'deterministic_no_luck_branch_identity',branchIndex:branch.branchIndex,
    branchCount:branch.branchCount,branchId:branch.branchId,rootSeed:branch.rootSeed,protocol:branch.protocol});
}

function verifyPopulationScenario(scenario, { initialState = scenario?.initialState, seedInventory } = {}) {
  if(!scenario||typeof scenario!=='object'||!scenario.sourceRootReceipt||!scenario.populationRootReceipt||!scenario.populationContract)
    fail('R557 scenario must carry source-root and population-root receipts','R557_ROOT_RECEIPT_MISSING');
  const version = resolveRootGeneratorVersion(
    scenario.rootGeneratorVersion || scenario.sourceRootReceipt.identity?.rootGeneratorVersion || ROOT_GENERATOR_VERSION_V1
  );
  const inventory = version === ROOT_GENERATOR_VERSION_V4
    ? v4ScenarioInventory(scenario, seedInventory) : undefined;
  const manifestState = getPinnedSeedManifestState(version);
  const config = getRootGeneratorConfig(version);
  const configSha256 = getRootGeneratorConfigSha256(version);
  if (version === ROOT_GENERATOR_VERSION_V4
      && scenario.splitPartition !== inventory.splitPartitionScope) {
    fail('R557.4 scenario split does not match its generation capability',
      'R557_V4_SEED_GENERATION_CAPABILITY_REQUIRED');
  }
  const root = generateSourceRoot(scenario.sourceRootReceipt.identity?.seedId, {
    rootGeneratorVersion: version, seedInventory: inventory
  });
  if(!same(scenario.sourceRootReceipt,root.sourceRootReceipt)||scenario.sourceRootIdentitySha256!==root.sourceRootIdentitySha256
      ||scenario.sourceRootReceiptSha256!==root.sourceRootReceipt.sha256||scenario.initialStateCluster!==root.clusterId)
    fail('R557 source receipt cannot be reproduced from the pinned seed generator','R557_SOURCE_ROOT_RECEIPT_MISMATCH');
  const expected = generatePopulationRoot({
    seedId: root.seedEntry.seedId,
    populationContract: {
      contract: scenario.populationContract, sha256: scenario.populationContractSha256
    },
    rootGeneratorVersion: version,
    seedInventory: inventory
  });
  const branchIdentity=validateScenarioBranch(scenario,expected);
  if(!same(initialState,expected.initialState)||!same(scenario.populationRootReceipt,expected.populationRootReceipt)
      ||scenario.populationRootReceiptSha256!==expected.populationRootReceiptSha256||scenario.sourceMatchId!==expected.sourceMatchId
      ||scenario.initialActorId!==expected.initialActorId||!same(scenario.initiativeOrder,expected.initiativeOrder)
      ||scenario.rootGenerationSeed!==expected.rootGenerationSeed||scenario.simulatorVersion!==expected.simulatorVersion
      ||scenario.initialStateSha256!==expected.initialStateSha256||scenario.seedManifestSha256!==manifestState.sha256
      ||scenario.rootGeneratorId!==config.rootGeneratorId||scenario.rootGeneratorVersion!==config.rootGeneratorVersion
      ||scenario.rootGeneratorConfigSha256!==configSha256||scenario.populationId!==expected.populationId
      ||scenario.matchMode!==expected.matchMode||scenario.populationContractSha256!==expected.populationContractSha256
      ||scenario.splitPartition!==expected.splitPartition||scenario.rootProvenanceStatus!=='source_generated_r557'
      ||scenario.qualificationEligible!==false)
    fail('R557 population descendant does not reproduce from its frozen seed and R419 contract','R557_POPULATION_ROOT_RECEIPT_MISMATCH');
  sha(scenario.rootClusterManifestSha256,'rootClusterManifestSha256');
  return freeze({
    sourceRootIdentitySha256:root.sourceRootIdentitySha256,sourceRootReceiptSha256:root.sourceRootReceipt.sha256,
    populationRootReceiptSha256:expected.populationRootReceiptSha256,clusterId:root.clusterId,initialStateSha256:expected.initialStateSha256,
    seedManifestSha256:manifestState.sha256,rootGeneratorId:config.rootGeneratorId,rootGeneratorVersion:config.rootGeneratorVersion,
    rootGeneratorConfigSha256:configSha256,simulatorVersion:getCounterfactual().SIMULATION_VERSION,
    populationId:expected.populationId,matchMode:expected.matchMode,populationContractSha256:expected.populationContractSha256,
    splitPartition:expected.splitPartition,rootClusterManifestSha256:scenario.rootClusterManifestSha256,branchIdentity
  });
}
function createDeterministicNoLuckBranchesR557(scenario,branchCount=2) {
  if (!Number.isSafeInteger(branchCount) || branchCount<2 || branchCount>MAX_SCENARIO_BRANCHES) {
    fail('R557 branchCount must be an integer from 2 through '+MAX_SCENARIO_BRANCHES,
      'R557_SCENARIO_BRANCH_COUNT_INVALID');
  }
  if (scenario?.scenarioBranch!=null) {
    fail('R557 branch generation requires the canonical unbranched population root scenario',
      'R557_SCENARIO_BRANCH_SOURCE_INVALID');
  }
  const inventory = scenario?.rootGeneratorVersion === ROOT_GENERATOR_VERSION_V4
    ? v4ScenarioInventory(scenario) : undefined;
  const sourceBinding = verifyPopulationScenario(scenario, { seedInventory: inventory });
  const rootSeed = scenario.rootGenerationSeed;
  // branchCount records requested group cardinality, not evidence by itself.
  // R273 validates the exact count/index set when the supplied group is consumed;
  // standalone root-receipt verification cannot establish sibling completeness.
  const branches=Array.from({length:branchCount},(_,offset)=>{
    const branchIndex=offset+1;
    const branchId=rootSeed*100+branchIndex;
    if (!Number.isSafeInteger(branchId)) {
      fail('R557 deterministic branch identity exceeds the safe integer range','R557_SCENARIO_BRANCH_COUNT_INVALID');
    }
    const branch=clone(scenario);
    branch.scenarioId=scenario.scenarioId+':branch-'+branchIndex;
    branch.randomSeed=branchId;
    branch.scenarioBranch={
      schema:SCENARIO_BRANCH_SCHEMA,protocol:SCENARIO_BRANCH_PROTOCOL,
      sourceScenarioId:scenario.scenarioId,rootSeed,branchIndex,branchCount,branchId
    };
    if (inventory) attachV4ScenarioInventory(branch, inventory);
    const verified = verifyPopulationScenario(branch, { seedInventory: inventory });
    for (const key of ['sourceRootIdentitySha256','sourceRootReceiptSha256','populationRootReceiptSha256',
      'clusterId','initialStateSha256','seedManifestSha256','rootGeneratorId','rootGeneratorVersion',
      'rootGeneratorConfigSha256','simulatorVersion','populationId','matchMode','populationContractSha256',
      'splitPartition','rootClusterManifestSha256']) {
      if (verified[key]!==sourceBinding[key]) {
        fail('R557 branch derivation changed its immutable '+key,'R557_SCENARIO_BRANCH_PROVENANCE_CHANGED');
      }
    }
    return freeze(branch);
  });
  return freeze(branches);
}
function getWprRootReceiptBindings(scenario,initialState=scenario?.initialState) {
  if (!scenario || typeof scenario!=='object') return null;
  const producerFields=[
    'sourceRootReceipt','sourceRootReceiptSha256','sourceRootIdentitySha256',
    'populationRootReceipt','populationRootReceiptSha256','rootGeneratorId',
    'rootGeneratorVersion','rootGeneratorConfigSha256','seedManifestSha256',
    'populationId','matchMode','populationContractSha256','rootClusterManifestSha256'
  ];
  const declaresProducer=producerFields.some(key=>Object.prototype.hasOwnProperty.call(scenario,key))
    || scenario.rootProvenanceStatus==='source_generated_r557';
  if (!declaresProducer) return null;
  const verified=verifyPopulationScenario(scenario,{initialState});
  const { branchIdentity, ...receiptBindings }=verified;
  return freeze(receiptBindings);
}
function buildRootClusterManifest({populationContracts,rootGeneratorVersion=ROOT_GENERATOR_VERSION_V1}={}) {
  const version=resolveRootGeneratorVersion(rootGeneratorVersion);
  if (version === ROOT_GENERATOR_VERSION_V4) {
    fail('the aggregate all-partition root builder is disabled for R557.4; use a scoped inventory and partition runner',
      'R557_V4_AGGREGATE_ROOT_BUILDER_DISABLED');
  }
  const config=getRootGeneratorConfig(version);
  const configSha256=getRootGeneratorConfigSha256(version),schemas=getReceiptSchemas(version),manifestState=getPinnedSeedManifestState(version);
  if(!Array.isArray(populationContracts)||populationContracts.length!==POPULATIONS.length*MATCH_MODES.length)
    fail('R557 root generation requires all six validated R419 population/mode contracts','R557_POPULATION_MATRIX_INCOMPLETE');
  const byCell=new Map();
  for(const descriptor of populationContracts){
    const contract=validatePopulationContract(descriptor).contract,key=contract.populationId+'::'+contract.matchMode;
    if(byCell.has(key))fail('R557 population/mode contract is duplicated','R557_POPULATION_MATRIX_DUPLICATE');
    byCell.set(key,{contract,sha256:descriptor.sha256});
  }
  const expected=POPULATIONS.flatMap(populationId=>MATCH_MODES.map(mode=>populationId+'::'+mode));
  if(expected.some(key=>!byCell.has(key)))fail('R557 population/mode matrix is incomplete','R557_POPULATION_MATRIX_INCOMPLETE');
  const roots=manifestState.manifest.seeds.map(row=>generateSourceRoot(row.seedId,{rootGeneratorVersion:version}));
  const scenariosByCell={},cells=[];
  for(const key of expected){
    const descriptor=byCell.get(key),scenarios=roots.map(root=>generatePopulationRoot({
      seedId:root.seedEntry.seedId,populationContract:descriptor,rootGeneratorVersion:version
    }));
    scenariosByCell[key]=scenarios;
    const rootEntries=scenarios.map(scenario=>({
      sourceRootIdentitySha256:scenario.sourceRootIdentitySha256,clusterId:scenario.initialStateCluster,
      initialStateSha256:scenario.initialStateSha256,sourceRootReceiptSha256:scenario.sourceRootReceiptSha256,
      populationRootReceiptSha256:scenario.populationRootReceiptSha256,sourceRootReceipt:scenario.sourceRootReceipt,
      populationRootReceipt:scenario.populationRootReceipt
    })).sort((a,b)=>a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
    cells.push({populationId:descriptor.contract.populationId,matchMode:descriptor.contract.matchMode,
      populationContractSha256:descriptor.sha256,roots:rootEntries});
  }
  const splitCore={trainingClusters:[],modelSelectionClusters:[],calibrationClusters:[],finalTestClusters:[]};
  for(const root of roots){
    const key=root.seedEntry.splitPartition==='training'?'trainingClusters'
      :root.seedEntry.splitPartition==='model_selection'?'modelSelectionClusters'
      :root.seedEntry.splitPartition==='calibration'?'calibrationClusters':'finalTestClusters';
    splitCore[key].push(root.clusterId);
  }
  Object.values(splitCore).forEach(rows=>rows.sort());
  const splitManifest=freeze({...splitCore,sha256:digest(splitCore)});
  const sourceRootRegistry=roots.map(root=>({sourceRootIdentitySha256:root.sourceRootIdentitySha256,
    clusterId:root.clusterId,sourceRootReceiptSha256:root.sourceRootReceipt.sha256}))
    .sort((a,b)=>a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
  const sourceRootReceiptRegistrySha256=digest(sourceRootRegistry);
  const populationRootReceiptRegistry=cells.flatMap(cell=>cell.roots.map(root=>({
    cellKey:cell.populationId+'::'+cell.matchMode,sourceRootIdentitySha256:root.sourceRootIdentitySha256,
    populationRootReceiptSha256:root.populationRootReceiptSha256,initialStateSha256:root.initialStateSha256
  }))).sort((a,b)=>(a.cellKey+'::'+a.sourceRootIdentitySha256).localeCompare(b.cellKey+'::'+b.sourceRootIdentitySha256));
  const populationRootReceiptRegistrySha256=digest(populationRootReceiptRegistry);
  const sortedCells=cells.sort((a,b)=>(a.populationId+'::'+a.matchMode).localeCompare(b.populationId+'::'+b.matchMode));
  const populationMatrixSha256=digest(sortedCells.map(cell=>({populationId:cell.populationId,matchMode:cell.matchMode,
    populationContractSha256:cell.populationContractSha256})));
  const source={simulatorVersion:getCounterfactual().SIMULATION_VERSION,rootGeneratorId:config.rootGeneratorId,
    rootGeneratorVersion:config.rootGeneratorVersion,rootGeneratorConfigSha256:configSha256,
    seedManifestSha256:manifestState.sha256,sourceRootRegistrySha256:sourceRootReceiptRegistrySha256};
  const manifestCore={schema:ROOT_CLUSTER_MANIFEST_SCHEMA,source,populationMatrixSha256,cells:sortedCells,splitManifest};
  const rootClusterManifest=freeze({...manifestCore,sha256:digest(manifestCore)});
  for(const key of Object.keys(scenariosByCell))
    scenariosByCell[key]=scenariosByCell[key].map(scenario=>freeze({...scenario,rootClusterManifestSha256:rootClusterManifest.sha256}));
  const summary={sourceRootCount:roots.length,populationCellCount:sortedCells.length,populationScenarioCount:sortedCells.length*roots.length,
    rootsPerSplit:{training:splitCore.trainingClusters.length,modelSelection:splitCore.modelSelectionClusters.length,
      calibration:splitCore.calibrationClusters.length,finalTest:splitCore.finalTestClusters.length},
    sourceDomain:'engine_simulator',labelSource:'engine_terminal_outcome',seedProtocol:'deterministic_no_luck',
    sourceDomainAuthenticated:false,qualificationEligible:false,productionSubmissionQualified:false};
  if(version!==ROOT_GENERATOR_VERSION_V1)summary.rootGeneratorVersion=version;
  return freeze({schema:schemas.matrixBundle,rootGeneratorConfig:config,rootGeneratorConfigSha256:configSha256,
    ...(version!==ROOT_GENERATOR_VERSION_V1?{rootGeneratorVersion:version}:{}),
    seedManifest:manifestState.manifest,seedManifestSha256:manifestState.sha256,rootClusterManifest,
    sourceRootRegistry,sourceRootReceiptRegistrySha256,populationRootReceiptRegistry,populationRootReceiptRegistrySha256,
    sourceRootReceipts:roots.map(root=>root.sourceRootReceipt),cellScenarios:scenariosByCell,summary});
}
function createWprCellRunReceipt({cellBinding,rows}={}) {
  const rootGeneratorVersion=resolveRootGeneratorVersion(cellBinding?.rootGeneratorVersion||ROOT_GENERATOR_VERSION_V1);
  const schemas=getReceiptSchemas(rootGeneratorVersion);
  getPinnedSeedManifestState(rootGeneratorVersion);
  if (!cellBinding || typeof cellBinding!=='object' || !Array.isArray(rows) || !rows.length) {
    fail('R557 WPR run receipt requires validated cell binding and nonempty rows');
  }
  const rowReceipts=rows.map(row=>({
    sourceRootIdentitySha256:sha(row.sourceRootIdentitySha256,'row.sourceRootIdentitySha256'),
    sourceRootReceiptSha256:sha(row.sourceRootReceiptSha256,'row.sourceRootReceiptSha256'),
    populationRootReceiptSha256:sha(row.populationRootReceiptSha256,'row.populationRootReceiptSha256'),
    initialStateSha256:sha(row.initialStateSha256,'row.initialStateSha256')
  })).sort((a,b)=>a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
  if (new Set(rowReceipts.map(row=>row.sourceRootIdentitySha256)).size!==rowReceipts.length) fail('R557 WPR run receipt repeats a source root');
  const core={
    schema:schemas.cellRunReceipt,populationId:cellBinding.populationId,matchMode:cellBinding.matchMode,
    populationContractSha256:cellBinding.populationContractSha256,rootClusterManifestSha256:cellBinding.rootClusterManifestSha256,
    cellBindingSha256:sha(cellBinding.sha256,'cell binding sha256'),
    sourceRootReceiptRegistrySha256:sha(cellBinding.sourceRootReceiptRegistrySha256,'source receipt registry sha'),
    populationRootReceiptRegistrySha256:sha(cellBinding.populationRootReceiptRegistrySha256,'population receipt registry sha'),
    rowReceiptSetSha256:digest(rowReceipts),rowCount:rowReceipts.length,
    ...(rootGeneratorVersion!==ROOT_GENERATOR_VERSION_V1?{rootGeneratorVersion}: {})
  };
  return freeze({...core,sha256:digest(core)});
}
function validateWprCellRunReceipt(receipt,args={}) {
  if (!same(receipt,createWprCellRunReceipt(args))) fail('R557 WPR run receipt differs from exact cell/root/row receipts','R557_CELL_RUN_RECEIPT_MISMATCH');
  return true;
}

module.exports=Object.freeze({
  SOURCE_ROOT_RECEIPT_SCHEMA,POPULATION_ROOT_RECEIPT_SCHEMA,ROOT_CLUSTER_MANIFEST_SCHEMA,CELL_RUN_RECEIPT_SCHEMA,
  ROOT_GENERATOR_CONFIG,ROOT_GENERATOR_CONFIG_SHA256,
  ROOT_GENERATOR_VERSION_V1,ROOT_GENERATOR_VERSION_V2,ROOT_GENERATOR_VERSION_V3,ROOT_GENERATOR_VERSION_V4,
  ROOT_GENERATOR_CONFIG_V2,ROOT_GENERATOR_CONFIG_V2_SHA256,
  ROOT_GENERATOR_CONFIG_V3,ROOT_GENERATOR_CONFIG_V3_SHA256,
  ROOT_GENERATOR_CONFIG_V4,ROOT_GENERATOR_CONFIG_V4_SHA256,
  getRootGeneratorConfig,getRootGeneratorConfigSha256,getReceiptSchemas,
  getSeedManifest,getSeedManifestSha256,
  getTrainingSeedInventory,getModelSelectionSeedInventory,authorizeR557V4ModelSelection,
  validateR557V4TrainingCellPairDispositionLedgerForTest,
  validateR557V4TrainingReceiptIdentityForTest,
  validateR557V4TrainingRootReceipts: (training, lock, trainingInventory, lockCells) =>
    validateR557V4TrainingRootReceipts(training, lock, trainingInventory, lockCells),
  validateR557V4TrainingRootReceiptsForTest,
  validateR557V4TrainingPolicyRowsForTest,
  validateR557V4PreselectionGateForTest,
  validateR557V4PreselectionForTest,
  getR557V4IndependentSourceMatchClusterIdsForTest,
  validateR557V4TrainingRolloutPairOutcomeCoverageForTest,
  validateR557V4CurrentRunClaims,verifyR557V4CurrentRunTokenForTest,
  verifyR557V4CurrentRunAuthorization,
  authorizeR557V4Calibration,authorizeR557V4FinalTest,
  validateR557V4FinalTestAuthorizationBindings,
  validateR557V4SelectionReceipt,getCalibrationSeedInventory,getFinalTestSeedInventory,
  R557_V4_CALIBRATION_SEED_INVENTORY_SCHEMA,R557_V4_FINAL_TEST_SEED_INVENTORY_SCHEMA,
  validatePinnedSeedManifest,generateSourceRoot,generatePopulationRoot,verifyPopulationScenario,getWprRootReceiptBindings,
  createDeterministicNoLuckBranchesR557,
  buildRootClusterManifest,createWprCellRunReceipt,validateWprCellRunReceipt
});
