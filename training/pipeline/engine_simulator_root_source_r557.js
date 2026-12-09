'use strict';
const Effects = __require("src/core/effects.js");
const Random = __require("src/core/random_triggers.js");
const SkillRules = __require("src/core/skill_rules.js");
let counterfactualModule = null;
const Learning = __require("training/pipeline/engine_selfplay_learning.js");
const SeedManifest = __require("data/plan07_simulator_root_seed_manifest_r557.json");

const SOURCE_ROOT_RECEIPT_SCHEMA = 'veyra.plan07.simulator_source_root_receipt.r557.v1';
const POPULATION_ROOT_RECEIPT_SCHEMA = 'veyra.plan07.simulator_population_root_receipt.r557.v1';
const ROOT_CLUSTER_MANIFEST_SCHEMA = 'veyra.wpr.v2.cross_population_root_cluster_manifest.v1';
const CELL_RUN_RECEIPT_SCHEMA = 'veyra.plan07.wpr_cell_run_receipt.r557.v1';
const SCENARIO_BRANCH_SCHEMA = 'veyra.plan07.simulator_no_luck_scenario_branch.r557.v1';
const SCENARIO_BRANCH_PROTOCOL = 'deterministic_no_luck_branch_identity_only_v1';
const MAX_SCENARIO_BRANCHES = 99;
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
  const loaded = __require("src/strategy/strategic_counterfactual_runner_research173.js");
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
function validatePinnedSeedManifest(input=SeedManifest) {
  if (!input || typeof input!=='object' || Array.isArray(input)
      || input.schema!=='veyra.plan07.simulator_root_seed_manifest.r557.v1') {
    fail('R557 seed manifest schema is missing or unsupported','R557_SEED_MANIFEST_INVALID');
  }
  const allowed=new Set(['schema','rootGeneratorId','rootGeneratorVersion','simulatorVersion','seedProtocol','splitProtocol','seeds']);
  if (Object.keys(input).some(key=>!allowed.has(key))) fail('R557 seed manifest has unrecognized keys','R557_SEED_MANIFEST_INVALID');
  const maintainedVersion = getCounterfactual().SIMULATION_VERSION;
  if (input.simulatorVersion !== maintainedVersion) {
    fail('R557 pinned simulator version differs from maintained simulator: '
      + JSON.stringify({ manifest: input.simulatorVersion, maintained: maintainedVersion }),
    'R557_SIMULATOR_VERSION_MISMATCH');
  }
  const manifestMismatches = [];
  if (input.rootGeneratorId !== 'veyra-plan07-deterministic-engine-root-generator') manifestMismatches.push('rootGeneratorId');
  if (input.rootGeneratorVersion !== 'r557.1') manifestMismatches.push('rootGeneratorVersion');
  if (input.seedProtocol !== 'deterministic_no_luck') manifestMismatches.push('seedProtocol');
  if (input.splitProtocol !== 'frozen_root_cluster_partition_v1') manifestMismatches.push('splitProtocol');
  if (!Array.isArray(input.seeds)) manifestMismatches.push('seeds-not-array');
  else if (input.seeds.length !== 32) manifestMismatches.push('seed-count:' + input.seeds.length);
  if (manifestMismatches.length) {
    fail('R557 pinned seed manifest mismatch: ' + manifestMismatches.join(','),
      'R557_SEED_MANIFEST_INVALID');
  }
  const ids=new Set(), values=new Set(), counts=Object.fromEntries(SPLITS.map(split=>[split,0]));
  for (const [index,row] of input.seeds.entries()) {
    if (!row || typeof row!=='object' || Array.isArray(row)
        || Object.keys(row).sort().join('|')!=='seed|seedId|splitPartition'
        || typeof row.seedId!=='string' || !row.seedId.trim()
        || !Number.isSafeInteger(row.seed) || row.seed<1 || row.seed>0xffffffff
        || !SPLITS.includes(row.splitPartition)) {
      fail('R557 seed entry '+index+' is malformed','R557_SEED_ENTRY_INVALID');
    }
    if (ids.has(row.seedId) || values.has(row.seed)) fail('R557 seed IDs and values must be unique','R557_SEED_DUPLICATE');
    ids.add(row.seedId); values.add(row.seed); counts[row.splitPartition]++;
  }
  if (SPLITS.some(split=>counts[split]!==8)) fail('R557 requires eight roots in each frozen split partition','R557_SPLIT_CARDINALITY_INVALID');
  if (input!==SeedManifest && digest(input)!==digest(SeedManifest)) {
    fail('caller-provided replacement seed manifests are forbidden','R557_SEED_MANIFEST_REPLACEMENT_FORBIDDEN');
  }
  return freeze({
    schema:SeedManifest.schema,rootGeneratorId:SeedManifest.rootGeneratorId,
    rootGeneratorVersion:SeedManifest.rootGeneratorVersion,simulatorVersion:SeedManifest.simulatorVersion,
    seedProtocol:SeedManifest.seedProtocol,splitProtocol:SeedManifest.splitProtocol,
    seeds:SeedManifest.seeds.map(row=>({seedId:row.seedId,seed:row.seed,splitPartition:row.splitPartition}))
  });
}
let frozenSeedManifestState = null;
function getPinnedSeedManifestState() {
  if (!frozenSeedManifestState) {
    const manifest = validatePinnedSeedManifest(SeedManifest);
    frozenSeedManifestState = freeze({ manifest, sha256: digest(manifest) });
  }
  return frozenSeedManifestState;
}
function getSeedManifest() { return getPinnedSeedManifestState().manifest; }
function getSeedManifestSha256() { return getPinnedSeedManifestState().sha256; }
function seedEntryForId(seedId) {
  const id=nonempty(seedId,'seedId');
  const row=getSeedManifest().seeds.find(item=>item.seedId===id);
  if (!row) fail('seedId is not in the frozen R557 manifest','R557_SEED_NOT_IN_MANIFEST');
  return row;
}
function makeBaseRootState(seedEntry) {
  const stream=new Random.RandomStream(seedEntry.seed), roster=[];
  for (const side of ['ally','enemy']) for (let position=1;position<=5;position++) {
    const className=CLASS_NAMES[randomInt(stream,0,CLASS_NAMES.length-1)];
    const maxHP=1000, hp=randomInt(stream,620,maxHP);
    roster.push(Effects.makeCombatant({
      id:side+'-'+position,side,maxHP,hp,
      shield:randomInt(stream,0,90),resource:randomInt(stream,0,100),resourceMax:100,
      armorPenBuff:0,
      critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance:0,
      class:className,position,tokens:randomInt(stream,35,100),tokensMax:100,
      advancedResourceName:RESOURCE_NAMES[randomInt(stream,0,RESOURCE_NAMES.length-1)],
      chaosMarks:0,attackCore:randomInt(stream,80,145),attackEquipment:randomInt(stream,0,18),
      petAttackContribution:randomInt(stream,0,12),defenseCore:randomInt(stream,80,145),
      defenseEquipment:randomInt(stream,0,18),petDefenseContribution:randomInt(stream,0,12),petDefenseRaw:0
    }));
  }
  return roster;
}
function generateSourceRoot(seedId) {
  const seedEntry=seedEntryForId(seedId), initialState=makeBaseRootState(seedEntry);
  const initialStateSha256=digest(initialState);
  const initialActorSide=seedEntry.seed%2===0?'ally':'enemy';
  const initialActorId=initialActorSide+'-1';
  const initiativeOrder=initialActorSide==='ally'
    ? initialState.map(unit=>String(unit.id))
    : [...initialState.filter(unit=>unit.side==='enemy'),...initialState.filter(unit=>unit.side==='ally')].map(unit=>String(unit.id));
  const identity={
    schema:'veyra.plan07.simulator_source_root_identity.r557.v1',
    rootGeneratorId:ROOT_GENERATOR_CONFIG.rootGeneratorId,
    rootGeneratorVersion:ROOT_GENERATOR_CONFIG.rootGeneratorVersion,
    rootGeneratorConfigSha256:ROOT_GENERATOR_CONFIG_SHA256,
    seedManifestSha256:getSeedManifestSha256(),
    seedId:seedEntry.seedId,seed:seedEntry.seed,splitPartition:seedEntry.splitPartition,
    simulatorVersion:getCounterfactual().SIMULATION_VERSION,initialStateSha256,initialActorId,
    initiativeOrderSha256:digest(initiativeOrder)
  };
  const sourceRootIdentitySha256=digest(identity);
  const clusterId=digest({schema:'veyra.plan07.simulator_root_cluster.r557.v1',sourceRootIdentitySha256});
  const core={schema:SOURCE_ROOT_RECEIPT_SCHEMA,identity,sourceRootIdentitySha256,clusterId};
  const sourceRootReceipt=freeze({...core,sha256:digest(core)});
  return freeze({seedEntry,initialState,initialActorId,initiativeOrder,initialStateSha256,sourceRootIdentitySha256,clusterId,sourceRootReceipt});
}
function validatePopulationContract(descriptor) {
  // Resolve lazily: R419 loads the learning pipeline, which in turn loads R273 and this generator.
  const R419 = __require('training/wpr/engine_selfplay_wpr_population_r419.js');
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
function generatePopulationRoot({seedId,populationContract}={}) {
  const root=generateSourceRoot(seedId), validated=validatePopulationContract(populationContract), contract=validated.contract;
  const teamSize=contract.matchMode==='1v1'?1:5, idMap=new Map(), initialState=[];
  for (const side of ['ally','enemy']) for (let position=1;position<=teamSize;position++) {
    const controller=controllerAtSlot(contract,side,position), sourceId=side+'-'+position;
    const original=root.initialState.find(unit=>String(unit.id)===sourceId);
    if (!original) fail('R557 source root is missing a population slot','R557_POPULATION_PROJECTION_INVALID');
    const unit=clone(original);
    unit.id=side+':'+contract.populationId+':'+controller+':'+position;
    unit.position=position;
    if (position>contract.startingAliveCounts[side]) {unit.hp=0;unit.alive=false;}
    idMap.set(sourceId,unit.id); initialState.push(unit);
  }
  const initialActorId=idMap.get(root.initialActorId);
  if (!initialActorId) fail('R557 projection did not retain the source-root initial actor','R557_POPULATION_PROJECTION_INVALID');
  const initiativeOrder=root.initiativeOrder.filter(id=>idMap.has(id)).map(id=>idMap.get(id));
  if (initiativeOrder.length!==initialState.length) fail('R557 initiative projection is incomplete','R557_POPULATION_PROJECTION_INVALID');
  const initialStateSha256=digest(initialState);
  const receiptCore={
    schema:POPULATION_ROOT_RECEIPT_SCHEMA,
    sourceRootIdentitySha256:root.sourceRootIdentitySha256,sourceRootReceiptSha256:root.sourceRootReceipt.sha256,
    clusterId:root.clusterId,rootGeneratorId:ROOT_GENERATOR_CONFIG.rootGeneratorId,
    rootGeneratorVersion:ROOT_GENERATOR_CONFIG.rootGeneratorVersion,rootGeneratorConfigSha256:ROOT_GENERATOR_CONFIG_SHA256,
    seedManifestSha256:getSeedManifestSha256(),seedId:root.seedEntry.seedId,seed:root.seedEntry.seed,
    splitPartition:root.seedEntry.splitPartition,simulatorVersion:getCounterfactual().SIMULATION_VERSION,
    populationId:contract.populationId,matchMode:contract.matchMode,populationContractSha256:validated.sha256,
    controllerCounts:clone(contract.controllerCounts),startingAliveCounts:clone(contract.startingAliveCounts),
    initialStateSha256,initialActorId
  };
  const populationRootReceipt=freeze({...receiptCore,sha256:digest(receiptCore)});
  const scenario={
    schema:'veyra.plan07.simulator_population_root_scenario.r557.v1',
    scenarioId:'r557:'+root.seedEntry.seedId+':'+contract.populationId+':'+contract.matchMode,
    sourceMatchId:'r557:'+root.sourceRootIdentitySha256,sourceMatchStartedAtMs:0,sourceMatchFinalAtMs:1,scenarioStartedAtMs:0,
    initialState,initialActorId,initiativeOrder,randomSeed:root.seedEntry.seed,rootGenerationSeed:root.seedEntry.seed,
    syntheticOnly:true,initialStateCluster:root.clusterId,initialStateSha256,simulatorVersion:getCounterfactual().SIMULATION_VERSION,
    populationId:contract.populationId,matchMode:contract.matchMode,populationContractSha256:validated.sha256,
    populationContract:clone(contract),controllerCounts:clone(contract.controllerCounts),
    startingAliveCounts:clone(contract.startingAliveCounts),splitPartition:root.seedEntry.splitPartition,
    seedManifestSha256:getSeedManifestSha256(),rootGeneratorId:ROOT_GENERATOR_CONFIG.rootGeneratorId,
    rootGeneratorVersion:ROOT_GENERATOR_CONFIG.rootGeneratorVersion,rootGeneratorConfigSha256:ROOT_GENERATOR_CONFIG_SHA256,
    sourceRootIdentitySha256:root.sourceRootIdentitySha256,sourceRootReceipt:root.sourceRootReceipt,
    sourceRootReceiptSha256:root.sourceRootReceipt.sha256,populationRootReceipt,
    populationRootReceiptSha256:populationRootReceipt.sha256,rootProvenanceStatus:'source_generated_r557',
    qualificationEligible:false
  };
  getCounterfactual().validateScenario(scenario,0);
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

function verifyPopulationScenario(scenario,{initialState=scenario?.initialState}={}) {
  if (!scenario || typeof scenario!=='object' || !scenario.sourceRootReceipt
      || !scenario.populationRootReceipt || !scenario.populationContract) {
    fail('R557 scenario must carry source-root and population-root receipts','R557_ROOT_RECEIPT_MISSING');
  }
  const root=generateSourceRoot(scenario.sourceRootReceipt.identity?.seedId);
  if (!same(scenario.sourceRootReceipt,root.sourceRootReceipt)
      || scenario.sourceRootIdentitySha256!==root.sourceRootIdentitySha256
      || scenario.sourceRootReceiptSha256!==root.sourceRootReceipt.sha256
      || scenario.initialStateCluster!==root.clusterId) {
    fail('R557 source receipt cannot be reproduced from the pinned seed generator','R557_SOURCE_ROOT_RECEIPT_MISMATCH');
  }
  const expected=generatePopulationRoot({seedId:root.seedEntry.seedId,
    populationContract:{contract:scenario.populationContract,sha256:scenario.populationContractSha256}});
  const branchIdentity=validateScenarioBranch(scenario,expected);
  if (!same(initialState,expected.initialState) || !same(scenario.populationRootReceipt,expected.populationRootReceipt)
      || scenario.populationRootReceiptSha256!==expected.populationRootReceiptSha256
      || scenario.sourceMatchId!==expected.sourceMatchId
      || scenario.initialActorId!==expected.initialActorId || !same(scenario.initiativeOrder,expected.initiativeOrder)
      || scenario.rootGenerationSeed!==expected.rootGenerationSeed
      || scenario.simulatorVersion!==expected.simulatorVersion || scenario.initialStateSha256!==expected.initialStateSha256
      || scenario.seedManifestSha256!==getSeedManifestSha256() || scenario.rootGeneratorConfigSha256!==ROOT_GENERATOR_CONFIG_SHA256
      || scenario.populationId!==expected.populationId || scenario.matchMode!==expected.matchMode
      || scenario.populationContractSha256!==expected.populationContractSha256 || scenario.splitPartition!==expected.splitPartition
      || scenario.rootProvenanceStatus!=='source_generated_r557' || scenario.qualificationEligible!==false) {
    fail('R557 population descendant does not reproduce from its frozen seed and R419 contract','R557_POPULATION_ROOT_RECEIPT_MISMATCH');
  }
  sha(scenario.rootClusterManifestSha256,'rootClusterManifestSha256');
  return freeze({
    sourceRootIdentitySha256:root.sourceRootIdentitySha256,sourceRootReceiptSha256:root.sourceRootReceipt.sha256,
    populationRootReceiptSha256:expected.populationRootReceiptSha256,clusterId:root.clusterId,
    initialStateSha256:expected.initialStateSha256,seedManifestSha256:getSeedManifestSha256(),
    rootGeneratorId:ROOT_GENERATOR_CONFIG.rootGeneratorId,rootGeneratorVersion:ROOT_GENERATOR_CONFIG.rootGeneratorVersion,
    rootGeneratorConfigSha256:ROOT_GENERATOR_CONFIG_SHA256,simulatorVersion:getCounterfactual().SIMULATION_VERSION,
    populationId:expected.populationId,matchMode:expected.matchMode,populationContractSha256:expected.populationContractSha256,
    splitPartition:expected.splitPartition,rootClusterManifestSha256:scenario.rootClusterManifestSha256,
    branchIdentity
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
  const sourceBinding=verifyPopulationScenario(scenario);
  const rootSeed=scenario.rootGenerationSeed;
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
    const verified=verifyPopulationScenario(branch);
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
function buildRootClusterManifest({populationContracts}={}) {
  getPinnedSeedManifestState();
  if (!Array.isArray(populationContracts) || populationContracts.length!==POPULATIONS.length*MATCH_MODES.length) {
    fail('R557 root generation requires all six validated R419 population/mode contracts','R557_POPULATION_MATRIX_INCOMPLETE');
  }
  const byCell=new Map();
  for (const descriptor of populationContracts) {
    const contract=validatePopulationContract(descriptor).contract, key=contract.populationId+'::'+contract.matchMode;
    if (byCell.has(key)) fail('R557 population/mode contract is duplicated','R557_POPULATION_MATRIX_DUPLICATE');
    byCell.set(key,{contract,sha256:descriptor.sha256});
  }
  const expected=POPULATIONS.flatMap(populationId=>MATCH_MODES.map(mode=>populationId+'::'+mode));
  if (expected.some(key=>!byCell.has(key))) fail('R557 population/mode matrix is incomplete','R557_POPULATION_MATRIX_INCOMPLETE');
  const roots=getSeedManifest().seeds.map(row=>generateSourceRoot(row.seedId));
  const scenariosByCell={},cells=[];
  for (const key of expected) {
    const descriptor=byCell.get(key), scenarios=roots.map(root=>generatePopulationRoot({seedId:root.seedEntry.seedId,populationContract:descriptor}));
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
  for (const root of roots) {
    const key=root.seedEntry.splitPartition==='training'?'trainingClusters'
      :root.seedEntry.splitPartition==='model_selection'?'modelSelectionClusters'
        :root.seedEntry.splitPartition==='calibration'?'calibrationClusters':'finalTestClusters';
    splitCore[key].push(root.clusterId);
  }
  Object.values(splitCore).forEach(rows=>rows.sort());
  const splitManifest=freeze({...splitCore,sha256:digest(splitCore)});
  const sourceRootRegistry=roots.map(root=>({
    sourceRootIdentitySha256:root.sourceRootIdentitySha256,clusterId:root.clusterId,sourceRootReceiptSha256:root.sourceRootReceipt.sha256
  })).sort((a,b)=>a.sourceRootIdentitySha256.localeCompare(b.sourceRootIdentitySha256));
  const sourceRootReceiptRegistrySha256=digest(sourceRootRegistry);
  const populationRootReceiptRegistry=cells.flatMap(cell=>cell.roots.map(root=>({
    cellKey:cell.populationId+'::'+cell.matchMode,sourceRootIdentitySha256:root.sourceRootIdentitySha256,
    populationRootReceiptSha256:root.populationRootReceiptSha256,initialStateSha256:root.initialStateSha256
  }))).sort((a,b)=>(a.cellKey+'::'+a.sourceRootIdentitySha256).localeCompare(b.cellKey+'::'+b.sourceRootIdentitySha256));
  const populationRootReceiptRegistrySha256=digest(populationRootReceiptRegistry);
  const sortedCells=cells.sort((a,b)=>(a.populationId+'::'+a.matchMode).localeCompare(b.populationId+'::'+b.matchMode));
  const populationMatrixSha256=digest(sortedCells.map(cell=>({
    populationId:cell.populationId,matchMode:cell.matchMode,populationContractSha256:cell.populationContractSha256
  })));
  const source={
    simulatorVersion:getCounterfactual().SIMULATION_VERSION,rootGeneratorId:ROOT_GENERATOR_CONFIG.rootGeneratorId,
    rootGeneratorVersion:ROOT_GENERATOR_CONFIG.rootGeneratorVersion,rootGeneratorConfigSha256:ROOT_GENERATOR_CONFIG_SHA256,
    seedManifestSha256:getSeedManifestSha256(),sourceRootRegistrySha256:sourceRootReceiptRegistrySha256
  };
  const manifestCore={schema:ROOT_CLUSTER_MANIFEST_SCHEMA,source,populationMatrixSha256,cells:sortedCells,splitManifest};
  const manifest=freeze({...manifestCore,sha256:digest(manifestCore)});
  for (const key of Object.keys(scenariosByCell)) {
    scenariosByCell[key]=scenariosByCell[key].map(scenario=>freeze({...scenario,rootClusterManifestSha256:manifest.sha256}));
  }
  return freeze({
    schema:'veyra.plan07.simulator_root_matrix_bundle.r557.v1',rootGeneratorConfig:ROOT_GENERATOR_CONFIG,
    rootGeneratorConfigSha256:ROOT_GENERATOR_CONFIG_SHA256,seedManifest:getSeedManifest(),seedManifestSha256:getSeedManifestSha256(),
    rootClusterManifest:manifest,sourceRootRegistry,sourceRootReceiptRegistrySha256,
    populationRootReceiptRegistry,populationRootReceiptRegistrySha256,sourceRootReceipts:roots.map(root=>root.sourceRootReceipt),
    cellScenarios:scenariosByCell,summary:{
      sourceRootCount:roots.length,populationCellCount:sortedCells.length,populationScenarioCount:sortedCells.length*roots.length,
      rootsPerSplit:{training:splitCore.trainingClusters.length,modelSelection:splitCore.modelSelectionClusters.length,
        calibration:splitCore.calibrationClusters.length,finalTest:splitCore.finalTestClusters.length},
      sourceDomain:'engine_simulator',labelSource:'engine_terminal_outcome',seedProtocol:'deterministic_no_luck',
      sourceDomainAuthenticated:false,qualificationEligible:false,productionSubmissionQualified:false
    }
  });
}
function createWprCellRunReceipt({cellBinding,rows}={}) {
  getPinnedSeedManifestState();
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
    schema:CELL_RUN_RECEIPT_SCHEMA,populationId:cellBinding.populationId,matchMode:cellBinding.matchMode,
    populationContractSha256:cellBinding.populationContractSha256,rootClusterManifestSha256:cellBinding.rootClusterManifestSha256,
    cellBindingSha256:sha(cellBinding.sha256,'cell binding sha256'),
    sourceRootReceiptRegistrySha256:sha(cellBinding.sourceRootReceiptRegistrySha256,'source receipt registry sha'),
    populationRootReceiptRegistrySha256:sha(cellBinding.populationRootReceiptRegistrySha256,'population receipt registry sha'),
    rowReceiptSetSha256:digest(rowReceipts),rowCount:rowReceipts.length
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
  getSeedManifest,getSeedManifestSha256,
  validatePinnedSeedManifest,generateSourceRoot,generatePopulationRoot,verifyPopulationScenario,getWprRootReceiptBindings,
  createDeterministicNoLuckBranchesR557,
  buildRootClusterManifest,createWprCellRunReceipt,validateWprCellRunReceipt
});
