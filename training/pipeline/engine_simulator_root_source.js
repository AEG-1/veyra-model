'use strict';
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
const R557_V4_MODEL_SELECTION_SEED_INVENTORY_SCHEMA = 'veyra.plan07.simulator_root_seed_inventory.r557.v4.model_selection.v1';
const R557_V4_PRESELECTION_GATE_SCHEMA = 'veyra.plan07.stage_d.preselection_gate.r494_v4.v1';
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
      || gate.minimumIndependentSourceClustersPerPolicy !== 12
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
function getModelSelectionSeedInventory(
  rootGeneratorVersion = ROOT_GENERATOR_VERSION_V4,
  preselectionGate
) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  if (version !== ROOT_GENERATOR_VERSION_V4) {
    fail('the model-selection-only inventory API is reserved for the R557.4 split protocol',
      'R557_MODEL_SELECTION_SEED_INVENTORY_VERSION_MISMATCH');
  }
  validateR557V4PreselectionGate(preselectionGate);
  const pinned = SEED_MANIFESTS[version];
  const config = ROOT_GENERATOR_CONFIG_V4;
  const seedManifestSha256 = getSeedManifestSha256(version);
  if (preselectionGate.rootGeneratorId !== pinned.rootGeneratorId
      || preselectionGate.rootGeneratorVersion !== pinned.rootGeneratorVersion
      || preselectionGate.seedManifestSha256 !== seedManifestSha256) {
    fail('R557.4 preselection gate is bound to a different pinned seed source',
      'R557_PRESELECTION_GATE_SOURCE_MISMATCH');
  }
  const training = getTrainingSeedInventory(version).seeds;
  const selectionOffset = config.splitAllocation.training;
  const selectionCount = config.splitAllocation.model_selection;
  // The selection projection is unavailable until the gate above has passed.
  // It reads only the next 12 rows; calibration and final-test rows remain
  // outside this API and are never returned to model selection.
  const selection = validateV4SeedRows(
    pinned.seeds.slice(selectionOffset, selectionOffset + selectionCount),
    'model_selection', 'R557.4 model-selection seed inventory', selectionCount
  );
  const trainingIds = new Set(training.map(row => row.seedId));
  const trainingValues = new Set(training.map(row => row.seed));
  if (selection.some(row => trainingIds.has(row.seedId) || trainingValues.has(row.seed))) {
    fail('R557.4 model-selection and training seed inventories overlap',
      'R557_SEED_PARTITION_OVERLAP');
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
      preselectionGateSha256: preselectionGate.gateSha256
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
function getCalibrationSeedInventory(rootGeneratorVersion = ROOT_GENERATOR_VERSION_V4, selectionReceipt) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  if (version !== ROOT_GENERATOR_VERSION_V4) {
    fail('the calibration-only inventory API is reserved for the R557.4 split protocol',
      'R557_CALIBRATION_SEED_INVENTORY_VERSION_MISMATCH');
  }
  validateR557V4SelectionReceipt(selectionReceipt);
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
      trainingReceiptSha256: selectionReceipt.trainingReceiptSha256
    }
  }, seeds);
}
function getFinalTestSeedInventory(
  rootGeneratorVersion = ROOT_GENERATOR_VERSION_V4, calibrationReceipt, selectionReceipt
) {
  const version = resolveRootGeneratorVersion(rootGeneratorVersion);
  if (version !== ROOT_GENERATOR_VERSION_V4) {
    fail('the final-test-only inventory API is reserved for the R557.4 split protocol',
      'R557_FINAL_TEST_SEED_INVENTORY_VERSION_MISMATCH');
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
      calibrationReceiptSha256: calibrationReceipt.receiptSha256,
      calibrationPlanSha256: calibrationReceipt.planSha256,
      selectionReceiptSha256: calibrationReceipt.selectionReceiptSha256,
      trainingReceiptSha256: calibrationReceipt.trainingReceiptSha256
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
  getTrainingSeedInventory,getModelSelectionSeedInventory,
  getCalibrationSeedInventory,getFinalTestSeedInventory,
  R557_V4_CALIBRATION_SEED_INVENTORY_SCHEMA,R557_V4_FINAL_TEST_SEED_INVENTORY_SCHEMA,
  validatePinnedSeedManifest,generateSourceRoot,generatePopulationRoot,verifyPopulationScenario,getWprRootReceiptBindings,
  createDeterministicNoLuckBranchesR557,
  buildRootClusterManifest,createWprCellRunReceipt,validateWprCellRunReceipt
});
