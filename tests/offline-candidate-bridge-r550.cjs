'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const { buildFiveSlotCombatModel, vacantSlotId } = require('../src/core/roster_slots.js');
const {
  adaptR501ActionForR173,
  buildR550NativeTargetCoverage,
  createR173LegalActionsProvider,
  createR173LegalActionSetFromR514,
  hashOfflineSelfPlayValueR500,
  normalizeR550TargetCoveragePartition
} = require('../scripts/candidate_coverage_bridge.js');

const offlineProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const runner = api.strategicCounterfactualRunnerResearch173;
const actionIdentity = {
  decisionStateSha256: 'a'.repeat(64),
  scenarioId: 'r550-adapter-contract',
  initialStateCluster: 'r550-adapter-cluster',
  seed: 55000,
  mode: '5v5',
  actorId: 'ally-paladin'
};
const zeroCostSource = {
  skill: { name: 'Slash', kind: 'atk', cost: 0 },
  actorId: actionIdentity.actorId,
  tokenTransition: { cost: 0, gain: 0, max: 100 },
  tokenTransitionEvidence: 'no-op-evidence',
  legalityEvidence: { tokenTransition: 'R501 exact source receipt' }
};
const zeroCostProjected = adaptR501ActionForR173(zeroCostSource, {
  hashJson: runner.hashJson, ...actionIdentity
});
assert.equal(zeroCostProjected.tokenTransition, undefined);
assert.equal(zeroCostProjected.tokenTransitionEvidence, undefined);
assert.equal(zeroCostSource.tokenTransition.cost, 0, 'adapter does not mutate the R501 source candidate');
assert.match(zeroCostProjected.actionId, /^r550:[a-f0-9]{64}$/);
assert.throws(() => adaptR501ActionForR173({
  ...zeroCostSource, tokenTransition: { cost: 5, gain: 0, max: 100 }
}, { hashJson: runner.hashJson, ...actionIdentity }),
error => error?.code === 'R550_ACTION_TOKEN_LEDGER_MISMATCH');

const positiveCostSource = {
  skill: { name: 'Judgment Bash', kind: 'atk', cost: 5 },
  actorId: actionIdentity.actorId,
  tokenTransition: { cost: 5, gain: 0, max: 100 },
  legalityEvidence: { tokenTransition: 'exact positive-cost R501 envelope evidence' }
};
const positiveCostProjected = adaptR501ActionForR173(positiveCostSource, {
  hashJson: runner.hashJson, ...actionIdentity
});
assert.equal(positiveCostProjected.tokenTransition.cost, 5);
assert.equal(positiveCostProjected.tokenTransitionEvidence,
  positiveCostSource.legalityEvidence.tokenTransition);
assert.throws(() => adaptR501ActionForR173({
  ...positiveCostSource, tokenTransition: { cost: 0, gain: 0, max: 100 }
}, { hashJson: runner.hashJson, ...actionIdentity }),
error => error?.code === 'R550_ACTION_TOKEN_LEDGER_MISSING');
assert.equal(typeof offlineProvider.decisionRootReceiptFactory, 'function');
assert.equal(typeof offlineProvider.legalSiblingAuditFactory, 'function');
assert.equal(typeof runner.hashJson, 'function');

// Target coverage is a full-roster partition, not merely three present arrays.
// It must preserve ID types and account for each roster identity exactly once.
const validTargetPartition = {
  evaluatedUnitIds: ['ally-1', 'ally-2', 'enemy-1'],
  eligibleUnitIds: ['enemy-1'],
  excludedUnits: [
    { unitId: 'ally-1', reason: 'same_side', evidence: 'same decision roster' },
    { unitId: 'ally-2', reason: 'same_side', evidence: 'same decision roster' }
  ]
};
assert.deepEqual(
  normalizeR550TargetCoveragePartition(validTargetPartition,
    ['enemy-1', 'ally-2', 'ally-1'], 'partition fixture'),
  {
    evaluatedUnitIds: ['ally-1', 'ally-2', 'enemy-1'],
    eligibleUnitIds: ['enemy-1'],
    excludedUnits: [
      { unitId: 'ally-1', reason: 'same_side', evidence: 'same decision roster' },
      { unitId: 'ally-2', reason: 'same_side', evidence: 'same decision roster' }
    ]
  }
);
const malformedTargetPartitions = [
  { ...validTargetPartition, evaluatedUnitIds: ['ally-1', 'ally-1', 'enemy-1'] },
  { ...validTargetPartition, eligibleUnitIds: ['enemy-1', 'ally-1'] },
  { ...validTargetPartition, excludedUnits: validTargetPartition.excludedUnits.slice(0, 1) },
  { ...validTargetPartition, evaluatedUnitIds: ['ally-1', 'ally-2', 'foreign-1'] },
  { ...validTargetPartition, eligibleUnitIds: [1] },
  { ...validTargetPartition, excludedUnits: [
    { unitId: 'ally-1', reason: '', evidence: 'x' }, validTargetPartition.excludedUnits[1]
  ] }
];
for (const malformed of malformedTargetPartitions) {
  assert.throws(
    () => normalizeR550TargetCoveragePartition(malformed,
      ['ally-1', 'ally-2', 'enemy-1'], 'partition fixture'),
    error => error?.code === 'R550_NATIVE_TARGET_COVERAGE_INVALID'
  );
}
assert.throws(() => normalizeR550TargetCoveragePartition({
  // Both sorted arrays collapse to "a|b|c" under a delimiter join even
  // though the actual evaluated roster identities are different.
  evaluatedUnitIds: ['a|b', 'c'],
  eligibleUnitIds: ['a|b'],
  excludedUnits: [{ unitId: 'c', reason: 'excluded', evidence: 'synthetic fixture' }]
}, ['a', 'b|c'], 'evaluated-roster delimiter collision fixture'),
error => error?.code === 'R550_NATIVE_TARGET_COVERAGE_INVALID'
  && error.message.includes('evaluatedUnitIds do not equal the complete R511 roster'),
'R550 must compare the complete evaluated roster element-by-element');

assert.throws(() => normalizeR550TargetCoveragePartition({
  // The evaluated roster is exact, but these eligible/excluded identities
  // collapse to the same delimiter-joined string as that roster.
  evaluatedUnitIds: ['a', 'b|c'],
  eligibleUnitIds: ['a|b'],
  excludedUnits: [{ unitId: 'c', reason: 'excluded', evidence: 'synthetic fixture' }]
}, ['a', 'b|c'], 'eligible/excluded partition delimiter collision fixture'),
error => error?.code === 'R550_NATIVE_TARGET_COVERAGE_INVALID'
  && error.message.includes('eligible and excluded identities do not partition the evaluated roster'),
'R550 must compare the eligible/excluded identity partition element-by-element before subset checks');

assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Heal',
  skillActions: [
    { targetId: 'a', targetIds: [], targetCount: 1 },
    { targetId: 'b|c', targetIds: [], targetCount: 1 }
  ],
  disposition: {
    targetCoverage: {
      evaluatedUnitIds: ['a|b', 'c'],
      eligibleUnitIds: ['a|b', 'c'],
      excludedUnits: []
    }
  },
  rosterIds: ['a|b', 'c']
}), error => error?.code === 'R550_NATIVE_TARGET_CANDIDATES_INCOMPLETE',
'R550 must compare emitted candidate target IDs element-by-element, not by a delimiter-joined string');



// Heal's descriptor-bound R501 target source must survive the R550 bridge
// only when its source target coverage partitions the complete roster and
// every emitted single-target action names exactly one eligible recipient.
const healRosterIds = ['ally-cleric-1', 'ally-cleric-2', 'enemy-paladin-1', 'enemy-paladin-2'];
const healTargetCoverage = {
  evaluatedUnitIds: healRosterIds.slice(),
  eligibleUnitIds: ['ally-cleric-2'],
  excludedUnits: [
    { unitId: 'ally-cleric-1', reason: 'actor', evidence: 'R501 descriptor-bound Heal target source' },
    { unitId: 'enemy-paladin-1', reason: 'wrong_side', evidence: 'R501 descriptor-bound Heal target source' },
    { unitId: 'enemy-paladin-2', reason: 'wrong_side', evidence: 'R501 descriptor-bound Heal target source' }
  ]
};
const healCoverage = buildR550NativeTargetCoverage({
  skillName: 'Heal',
  skillActions: [{ targetId: 'ally-cleric-2', targetIds: [], targetCount: 1 }],
  disposition: { targetCoverage: healTargetCoverage },
  rosterIds: healRosterIds
});
assert.deepEqual(healCoverage.evaluatedUnitIds, healRosterIds.slice().sort());
assert.deepEqual(healCoverage.eligibleUnitIds, ['ally-cleric-2']);
assert.equal(healCoverage.excludedUnits.length, 3);
assert.deepEqual(
  [...healCoverage.eligibleUnitIds, ...healCoverage.excludedUnits.map(row => row.unitId)].sort(),
  healRosterIds.slice().sort(),
  'Heal must expose a unique/disjoint evaluated/eligible/excluded full-roster partition'
);
assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Heal',
  skillActions: [{ targetId: 'enemy-paladin-1', targetIds: [], targetCount: 1 }],
  disposition: { targetCoverage: healTargetCoverage },
  rosterIds: healRosterIds
}), error => error.code === 'R550_NATIVE_TARGET_CANDIDATES_INCOMPLETE',
'Heal candidate identities must equal the descriptor-bound eligible target set');
assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Heal',
  skillActions: [{ targetId: 'ally-cleric-2', targetIds: [], targetCount: 1 }],
  disposition: {
    targetCoverage: {
      ...healTargetCoverage,
      excludedUnits: healTargetCoverage.excludedUnits.slice(0, 2)
    }
  },
  rosterIds: healRosterIds
}), error => error.code === 'R550_NATIVE_TARGET_COVERAGE_INVALID',
'Heal may not promote a descriptor-bound target set with an omitted roster identity');
assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Heal',
  skillActions: [{ targetId: 'ally-cleric-2', targetIds: [], targetCount: 1 }],
  disposition: {
    targetCoverage: {
      ...healTargetCoverage,
      excludedUnits: [
        ...healTargetCoverage.excludedUnits,
        { unitId: 'ally-cleric-2', reason: 'overlap', evidence: 'malformed partition' }
      ]
    }
  },
  rosterIds: healRosterIds
}), error => error.code === 'R550_NATIVE_TARGET_COVERAGE_INVALID',
'Heal may not overlap eligible and excluded recipients');
assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Heal',
  skillActions: [{ targetId: 'ally-cleric-2', targetIds: [], targetCount: 1 },
    { targetId: 'ally-cleric-2', targetIds: [], targetCount: 1 }],
  disposition: { targetCoverage: healTargetCoverage },
  rosterIds: healRosterIds
}), error => error.code === 'R550_NATIVE_TARGET_CANDIDATES_INCOMPLETE',
'Heal duplicate candidates must not masquerade as a complete unique recipient set');
assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Heal',
  skillActions: null,
  disposition: { targetCoverage: healTargetCoverage },
  rosterIds: healRosterIds
}), error => error.code === 'R550_NATIVE_TARGET_CANDIDATES_INVALID',
'Heal must reject a malformed candidate collection with a typed fail-closed result');


function makeRoot({ scenarioId, cluster, seed, allySkills, actorId = 'ally-paladin', enemyId = 'enemy-paladin' }) {
  const roster = [
    api.effects.makeCombatant({
      id: actorId, side: 'ally', class: 'Paladin', position: 1,
      hp: 100, maxHP: 100, shield: 0,
      tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
      resource: 0, resourceMax: 100, armorPenBuff: 0,
      critChance: 0, critMultiplier: 1,
      retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0,
      attackCore: 80, attackEquipment: 0, petAttackContribution: 0,
      defenseCore: 80, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0
    }),
    api.effects.makeCombatant({
      id: enemyId, side: 'enemy', class: 'Paladin', position: 1,
      hp: 100, maxHP: 100, shield: 0,
      tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
      resource: 0, resourceMax: 100, armorPenBuff: 0,
      critChance: 0, critMultiplier: 1,
      retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0,
      attackCore: 80, attackEquipment: 0, petAttackContribution: 0,
      defenseCore: 80, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0
    })
  ];
  const identity = { scenarioId, initialStateCluster: cluster, seed };
  const manifests = [
    offlineProvider.actorLoadoutManifestFactory({
      actorId, className: 'Paladin', side: 'ally', mode: '1v1',
      ...identity, skillNames: allySkills,
      assumption: 'Tier 1 synthetic R550 actor manifest; not an authenticated live loadout'
    }),
    offlineProvider.actorLoadoutManifestFactory({
      actorId: enemyId, className: 'Paladin', side: 'enemy', mode: '1v1',
      ...identity, skillNames: ['Judgment Bash'],
      assumption: 'Tier 1 synthetic R550 opponent manifest; not an authenticated live loadout'
    })
  ];
  const binding = {
    scenarioId, initialStateCluster: cluster, seed, mode: '1v1',
    sideOrder: ['ally', 'enemy'],
    initialCycleEligibleActorIds: [actorId, enemyId],
    offlineActorLoadoutManifests: manifests
  };
  return { roster, manifests, binding };
}

function makeProvider(root) {
  return createR173LegalActionsProvider({
    runtimeApi: api,
    offlineProvider,
    scenarioBindings: { [root.binding.scenarioId]: root.binding }
  });
}

const completeRoot = makeRoot({
  scenarioId: 'r550-complete-domain',
  cluster: 'r550-complete-domain-cluster',
  seed: 55001,
  allySkills: ['Judgment Bash']
});
const completeProvider = makeProvider(completeRoot);
const complete = completeProvider(completeRoot.roster, 'ally-paladin', {
  scenarioId: completeRoot.binding.scenarioId,
  phase: 'counterfactual_root_preflight'
});
assert.equal(complete.complete, true);
assert.ok(complete.evidence.includes('R511/R514'));
assert.deepEqual(complete.coverage.skillNames, ['Judgment Bash']);
assert.equal(complete.coverage.actionSetCompleteness, 'complete');
assert.equal(complete.coverage.unresolvedSkills.length, 0);
assert.equal(complete.coverage.unresolvedNativeActions.length, 0);
assert.equal(complete.actions.length, 1);
assert.match(complete.actions[0].actionId, /^r550:[a-f0-9]{64}$/);
assert.equal(complete.actions[0].skill.name, 'Judgment Bash');
assert.equal(
  runner.validateActionSet(completeRoot.roster, 'ally-paladin', complete).length,
  complete.actions.length,
  'the complete bridge result must pass the maintained R173 candidate contract'
);
assert.ok(complete.actions.every(action => action.tokenTransition == null
  || (typeof action.tokenTransitionEvidence === 'string'
    && action.tokenTransitionEvidence === action.legalityEvidence?.tokenTransition)),
  'positive-cost candidates pass through the exact validated R501 token-transition evidence string');

assert.equal(new Set(complete.actions.map(action => action.actionId)).size, complete.actions.length);
assert.deepEqual(complete.coverage.eligibleTargetIds, ['enemy-paladin']);
assert.deepEqual(complete.coverage.excludedUnits.map(row => row.unitId), ['ally-paladin']);
assert.equal(complete.coverage.trainingEligible, false);
assert.equal(complete.coverage.winProbabilityEligible, false);
assert.equal(complete.coverage.candidateAudit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(complete.coverage.candidateAudit.actorLoadoutAuthenticated, false);
assert.equal(complete.coverage.candidateAudit.backendLegalityAuthenticated, false);
assert.equal(complete.coverage.candidateAudit.allLegalSiblingsProven, false);
assert.equal(complete.coverage.candidateAudit.candidateActionCount, 1);
assert.match(complete.coverage.candidateAudit.rootReceiptSha256, /^[a-f0-9]{64}$/);
assert.match(complete.coverage.candidateAudit.independentAuditSha256, /^[a-f0-9]{64}$/);

// R550 must independently bind the R514 sibling rows to the R511 candidate
// rows. The digest is an integrity check, not a signature: a re-addressed
// Tier-1 receipt/audit pair must not pass merely by retaining matched=true and
// the original row counts after both audit lists are altered.
const exactReceipt = offlineProvider.decisionRootReceiptFactory({
  roster: completeRoot.roster,
  mode: completeRoot.binding.mode,
  sideOrder: completeRoot.binding.sideOrder,
  actorId: 'ally-paladin',
  phase: 'counterfactual_root_preflight',
  scenarioId: completeRoot.binding.scenarioId,
  initialStateCluster: completeRoot.binding.initialStateCluster,
  seed: completeRoot.binding.seed,
  offlineActorLoadoutManifests: completeRoot.manifests,
  initialCycleEligibleActorIds: completeRoot.binding.initialCycleEligibleActorIds
});
const exactAudit = offlineProvider.legalSiblingAuditFactory({
  receipt: exactReceipt,
  roster: completeRoot.roster,
  mode: completeRoot.binding.mode,
  offlineActorLoadoutManifests: completeRoot.manifests
});

// A digest-valid R511/R514 pair must not normalize whitespace-padded
// manifest skill identities into a canonical catalog entry.
{
  const paddedManifests = structuredClone(completeRoot.manifests);
  paddedManifests[0].skillNames[0] = ' Judgment Bash ';
  const paddedManifestSetSha256 = hashOfflineSelfPlayValueR500(paddedManifests);
  const paddedReceipt = structuredClone(exactReceipt);
  paddedReceipt.provenance.loadoutManifestSetSha256 = paddedManifestSetSha256;
  delete paddedReceipt.receiptSha256;
  paddedReceipt.receiptSha256 = hashOfflineSelfPlayValueR500(paddedReceipt);
  const paddedAudit = structuredClone(exactAudit);
  paddedAudit.actorManifestSetSha256 = paddedManifestSetSha256;
  delete paddedAudit.auditSha256;
  paddedAudit.auditSha256 = hashOfflineSelfPlayValueR500(paddedAudit);
  assert.throws(() => createR173LegalActionSetFromR514({
    runtimeApi: api,
    roster: completeRoot.roster,
    actorId: 'ally-paladin',
    mode: completeRoot.binding.mode,
    scenarioId: completeRoot.binding.scenarioId,
    initialStateCluster: completeRoot.binding.initialStateCluster,
    seed: completeRoot.binding.seed,
    receipt: paddedReceipt,
    audit: paddedAudit,
    offlineActorLoadoutManifests: paddedManifests
  }), error => error.code === 'R550_SKILL_NAME_INVALID',
  'R550 rejects a digest-valid whitespace-padded manifest skill identity instead of trimming it into the catalog name');
}
const expectedOnlyAudit = structuredClone(exactAudit);
const expectedOnlyRow = expectedOnlyAudit.perSkill.find(row => row.skillName === 'Judgment Bash');
assert.equal(expectedOnlyRow.status, 'exact');
assert.equal(expectedOnlyRow.matched, true);
assert.equal(expectedOnlyRow.expected.length, 1);
assert.equal(expectedOnlyRow.actual.length, 1);
expectedOnlyRow.expected[0].targetId = 'tampered-expected-only';
delete expectedOnlyAudit.auditSha256;
expectedOnlyAudit.auditSha256 = hashOfflineSelfPlayValueR500(expectedOnlyAudit);
assert.throws(() => createR173LegalActionSetFromR514({
  runtimeApi: api,
  roster: completeRoot.roster,
  actorId: 'ally-paladin',
  mode: completeRoot.binding.mode,
  scenarioId: completeRoot.binding.scenarioId,
  initialStateCluster: completeRoot.binding.initialStateCluster,
  seed: completeRoot.binding.seed,
  receipt: exactReceipt,
  audit: expectedOnlyAudit,
  offlineActorLoadoutManifests: completeRoot.manifests
}), error => error.code === 'R550_AUDIT_CANDIDATE_SET_MISMATCH',
'R550 rejects a digest-valid R514 audit whose expected rows diverge from both actual rows and the R511 candidate set');

// R511/R514 skill names are identities, not values to be normalized with
// String(). Boxed strings can stringify to an otherwise valid catalog name,
// so the digest-valid receipts below must be rejected for their wrong type.
{
  const boxedReceipt = structuredClone(exactReceipt);
  const row = boxedReceipt.skillDispositionReport.find(item => item.skillName === 'Judgment Bash');
  row.skillName = new String('Judgment Bash');
  delete boxedReceipt.receiptSha256;
  boxedReceipt.receiptSha256 = hashOfflineSelfPlayValueR500(boxedReceipt);
  assert.throws(() => createR173LegalActionSetFromR514({
    runtimeApi: api,
    roster: completeRoot.roster,
    actorId: 'ally-paladin',
    mode: completeRoot.binding.mode,
    scenarioId: completeRoot.binding.scenarioId,
    initialStateCluster: completeRoot.binding.initialStateCluster,
    seed: completeRoot.binding.seed,
    receipt: boxedReceipt,
    audit: exactAudit,
    offlineActorLoadoutManifests: completeRoot.manifests
  }), error => error.code === 'R550_SKILL_NAME_INVALID',
  'R550 rejects a digest-valid boxed R511 skill name rather than accepting String(skillName) identity coercion');
}
{
  const boxedAudit = structuredClone(exactAudit);
  const row = boxedAudit.perSkill.find(item => item.skillName === 'Judgment Bash');
  row.skillName = new String('Judgment Bash');
  delete boxedAudit.auditSha256;
  boxedAudit.auditSha256 = hashOfflineSelfPlayValueR500(boxedAudit);
  assert.throws(() => createR173LegalActionSetFromR514({
    runtimeApi: api,
    roster: completeRoot.roster,
    actorId: 'ally-paladin',
    mode: completeRoot.binding.mode,
    scenarioId: completeRoot.binding.scenarioId,
    initialStateCluster: completeRoot.binding.initialStateCluster,
    seed: completeRoot.binding.seed,
    receipt: exactReceipt,
    audit: boxedAudit,
    offlineActorLoadoutManifests: completeRoot.manifests
  }), error => error.code === 'R550_AUDIT_SKILL_NAME_INVALID',
  'R550 rejects a digest-valid boxed R514 skill name rather than accepting String(skillName) identity coercion');
}

// Actor, roster and manifest identities must preserve exact source types.
const typedActorIdentityRoot = makeRoot({
  scenarioId: 'r550-wrong-typed-actor-id',
  cluster: 'r550-wrong-typed-actor-id-cluster',
  seed: 55004,
  allySkills: ['Judgment Bash'],
  actorId: '1',
  enemyId: '2'
});
const typedActorIdentityReceipt = offlineProvider.decisionRootReceiptFactory({
  roster: typedActorIdentityRoot.roster,
  mode: typedActorIdentityRoot.binding.mode,
  sideOrder: typedActorIdentityRoot.binding.sideOrder,
  actorId: '1',
  phase: 'counterfactual_root_preflight',
  scenarioId: typedActorIdentityRoot.binding.scenarioId,
  initialStateCluster: typedActorIdentityRoot.binding.initialStateCluster,
  seed: typedActorIdentityRoot.binding.seed,
  offlineActorLoadoutManifests: typedActorIdentityRoot.manifests,
  initialCycleEligibleActorIds: typedActorIdentityRoot.binding.initialCycleEligibleActorIds
});
const typedActorIdentityAudit = offlineProvider.legalSiblingAuditFactory({
  receipt: typedActorIdentityReceipt,
  roster: typedActorIdentityRoot.roster,
  mode: typedActorIdentityRoot.binding.mode,
  offlineActorLoadoutManifests: typedActorIdentityRoot.manifests
});
const typedActorIdentityArgs = {
  runtimeApi: api,
  roster: typedActorIdentityRoot.roster,
  mode: typedActorIdentityRoot.binding.mode,
  scenarioId: typedActorIdentityRoot.binding.scenarioId,
  initialStateCluster: typedActorIdentityRoot.binding.initialStateCluster,
  seed: typedActorIdentityRoot.binding.seed,
  receipt: typedActorIdentityReceipt,
  audit: typedActorIdentityAudit,
  offlineActorLoadoutManifests: typedActorIdentityRoot.manifests
};
assert.throws(() => createR173LegalActionSetFromR514({
  ...typedActorIdentityArgs,
  actorId: 1
}), error => error.code === 'R550_ACTOR_IDENTITY_INVALID',
'R550 does not coerce a numeric caller actor ID into the canonical string actor ID "1"');

const numericRosterIdentity = structuredClone(typedActorIdentityRoot.roster);
numericRosterIdentity[0].id = 1;
assert.throws(() => createR173LegalActionSetFromR514({
  ...typedActorIdentityArgs,
  roster: numericRosterIdentity,
  actorId: '1'
}), error => error.code === 'R550_ROSTER_IDENTITY_INVALID',
'R550 rejects a numeric roster identity even when its string form collides with actor "1"');

const numericManifestIdentity = structuredClone(typedActorIdentityRoot.manifests);
numericManifestIdentity[0].actorId = 1;
assert.throws(() => createR173LegalActionSetFromR514({
  ...typedActorIdentityArgs,
  offlineActorLoadoutManifests: numericManifestIdentity,
  actorId: '1'
}), error => error.code === 'R550_ACTOR_IDENTITY_INVALID',
'R550 rejects a numeric manifest actor identity instead of normalizing it to actor "1"');

// Type coercion must not let numeric 1 impersonate the R511 target ID "1".
const typedIdentityRoot = makeRoot({
  scenarioId: 'r550-wrong-typed-target-id',
  cluster: 'r550-wrong-typed-target-id-cluster',
  seed: 55003,
  allySkills: ['Judgment Bash'],
  enemyId: '1'
});
const typedIdentityReceipt = offlineProvider.decisionRootReceiptFactory({
  roster: typedIdentityRoot.roster,
  mode: typedIdentityRoot.binding.mode,
  sideOrder: typedIdentityRoot.binding.sideOrder,
  actorId: 'ally-paladin',
  phase: 'counterfactual_root_preflight',
  scenarioId: typedIdentityRoot.binding.scenarioId,
  initialStateCluster: typedIdentityRoot.binding.initialStateCluster,
  seed: typedIdentityRoot.binding.seed,
  offlineActorLoadoutManifests: typedIdentityRoot.manifests,
  initialCycleEligibleActorIds: typedIdentityRoot.binding.initialCycleEligibleActorIds
});
const typedIdentityAudit = structuredClone(offlineProvider.legalSiblingAuditFactory({
  receipt: typedIdentityReceipt,
  roster: typedIdentityRoot.roster,
  mode: typedIdentityRoot.binding.mode,
  offlineActorLoadoutManifests: typedIdentityRoot.manifests
}));
const typedIdentityRow = typedIdentityAudit.perSkill.find(row => row.skillName === 'Judgment Bash');
assert.equal(typedIdentityRow.expected.length, 1);
assert.equal(typedIdentityRow.actual.length, 1);
assert.equal(typedIdentityRow.expected[0].targetId, '1');
assert.equal(typedIdentityRow.actual[0].targetId, '1');
for (const row of [...typedIdentityRow.expected, ...typedIdentityRow.actual]) {
  row.targetId = 1;
}
delete typedIdentityAudit.auditSha256;
typedIdentityAudit.auditSha256 = hashOfflineSelfPlayValueR500(typedIdentityAudit);
assert.throws(() => createR173LegalActionSetFromR514({
  runtimeApi: api,
  roster: typedIdentityRoot.roster,
  actorId: 'ally-paladin',
  mode: typedIdentityRoot.binding.mode,
  scenarioId: typedIdentityRoot.binding.scenarioId,
  initialStateCluster: typedIdentityRoot.binding.initialStateCluster,
  seed: typedIdentityRoot.binding.seed,
  receipt: typedIdentityReceipt,
  audit: typedIdentityAudit,
  offlineActorLoadoutManifests: typedIdentityRoot.manifests
}), error => error.code === 'R550_AUDIT_CANDIDATE_ROW_INVALID',
'R550 rejects a digest-valid numeric target ID even when String(1) would match R511 target "1"');

const forgedAudit = structuredClone(exactAudit);
const forgedSkillAudit = forgedAudit.perSkill.find(row => row.skillName === 'Judgment Bash');
assert.equal(forgedSkillAudit.status, 'exact');
assert.equal(forgedSkillAudit.matched, true);
assert.equal(forgedSkillAudit.expected.length, 1);
assert.equal(forgedSkillAudit.actual.length, 1);
for (const row of [...forgedSkillAudit.expected, ...forgedSkillAudit.actual]) {
  row.targetId = 'tampered-target';
}
delete forgedAudit.auditSha256;
forgedAudit.auditSha256 = hashOfflineSelfPlayValueR500(forgedAudit);
assert.throws(() => createR173LegalActionSetFromR514({
  runtimeApi: api,
  roster: completeRoot.roster,
  actorId: 'ally-paladin',
  mode: completeRoot.binding.mode,
  scenarioId: completeRoot.binding.scenarioId,
  initialStateCluster: completeRoot.binding.initialStateCluster,
  seed: completeRoot.binding.seed,
  receipt: exactReceipt,
  audit: forgedAudit,
  offlineActorLoadoutManifests: completeRoot.manifests
}), error => error.code === 'R550_AUDIT_CANDIDATE_SET_MISMATCH',
'R550 rejects a digest-valid R514 audit that no longer reproduces the R511 candidate target');

// The reference-kit Slash entry is in the declared actor manifest, but its
// resource/mode pairing is not independently established. Keep the exact
// Judgment Bash sibling and expose Slash as unresolved, never as complete.
const partialRoot = makeRoot({
  scenarioId: 'r550-partial-domain',
  cluster: 'r550-partial-domain-cluster',
  seed: 55002,
  allySkills: ['Judgment Bash', 'Slash']
});
const partialProvider = makeProvider(partialRoot);
const partial = partialProvider(partialRoot.roster, 'ally-paladin', {
  scenarioId: partialRoot.binding.scenarioId,
  phase: 'counterfactual_root_preflight'
});
assert.equal(partial.complete, true);
assert.deepEqual(partial.coverage.skillNames, ['Judgment Bash']);
assert.equal(partial.coverage.actionSetCompleteness, 'known_candidates_with_unresolved_skill_exclusions');
assert.deepEqual(partial.coverage.unresolvedSkills.map(row => row.skillName), ['Slash']);
assert.equal(partial.coverage.unresolvedSkills[0].reasonCode, 'target_set_input_unknown');
assert.equal(partial.coverage.unresolvedSkills[0].targetSetProbe, true);
assert.equal(partial.coverage.unresolvedSkills[0].targetCandidateCountKnown, false);
assert.deepEqual(
  partial.coverage.excludedSkills.find(row => row.skillName === 'Slash').unresolvedInputs,
  ['independentSiblingAudit']
);
assert.equal(partial.coverage.excludedSkills.every(row =>
  typeof row.reason === 'string' && row.reason.length > 0
  && typeof row.evidence === 'string' && row.evidence.length > 0), true);
assert.equal(partial.actions.length, 1);
assert.match(partial.actions[0].actionId, /^r550:[a-f0-9]{64}$/);
assert.equal(new Set(partial.actions.map(action => action.actionId)).size, partial.actions.length);
assert.equal(partial.actions.some(row => row.skill.name === 'Slash'), false);
assert.equal(
  runner.validateActionSet(partialRoot.roster, 'ally-paladin', partial).length,
  partial.actions.length,
  'the known-subset bridge result must pass R173 while retaining unresolved siblings'
);

assert.equal(partial.coverage.trainingEligible, false);
assert.equal(partial.coverage.candidateAudit.allLegalSiblingsProven, false);

// Native-action contract regression: a 5v5 Cleric can retain an audited
// Judgment Seal attack candidate while Heal remains unresolved because no
// Tier-1 target-type assumption is supplied to the R511 decision root.
function makeClericTeamRoot() {
  const roster = [];
  for (const side of ['ally', 'enemy']) {
    for (let position = 1; position <= 5; position += 1) {
      roster.push(api.effects.makeCombatant({
        id: side + '-cleric-' + position,
        side,
        class: 'Cleric',
        position,
        hp: 100,
        maxHP: 100,
        shield: 0,
        tokens: 100,
        tokensMax: 100,
        advancedResourceName: 'Grace',
        resource: 100,
        resourceMax: 100,
        chaosMarks: 0,
        armorPenBuff: 0,
        critChance: 0,
        critMultiplier: 1,
        retaliationCritChance: 0,
        retaliationCritMultiplier: 1,
        evadeChance: 0,
        attackCore: 80,
        attackEquipment: 0,
        petAttackContribution: 0,
        defenseCore: 80,
        defenseEquipment: 0,
        petDefenseContribution: 0,
        petDefenseRaw: 0,
        stunTurns: 0,
        poisonTurns: 0,
        oathShieldCooldown: 0
      }));
    }
  }
  const identity = {
    scenarioId: 'r550-native-heal-unresolved',
    initialStateCluster: 'r550-native-heal-unresolved-cluster',
    seed: 55003
  };
  const manifests = roster.map(unit => offlineProvider.actorLoadoutManifestFactory({
    actorId: unit.id,
    className: 'Cleric',
    side: unit.side,
    mode: '5v5',
    ...identity,
    skillNames: ['Heal', 'Judgment Seal'],
    assumption: 'Tier 1 synthetic Cleric loadout for R550 native-action contract regression; not an authenticated live loadout'
  }));
  const sideOrder = ['ally', 'enemy'];
  const initialCycleEligibleActorIds = [];
  for (let position = 1; position <= 5; position += 1) {
    initialCycleEligibleActorIds.push('ally-cleric-' + position, 'enemy-cleric-' + position);
  }
  return {
    roster,
    binding: {
      ...identity,
      mode: '5v5',
      sideOrder,
      initialCycleEligibleActorIds,
      positionField: 'position',
      offlineActorLoadoutManifests: manifests
    }
  };
}
const nativeRoot = makeClericTeamRoot();
const nativeProvider = makeProvider(nativeRoot);
const nativeResult = nativeProvider(nativeRoot.roster, 'ally-cleric-1', {
  scenarioId: nativeRoot.binding.scenarioId,
  phase: 'counterfactual_root_preflight'
});
assert.equal(nativeResult.complete, true);
assert.equal(nativeResult.coverage.actionSetCompleteness,
  'known_candidates_with_unresolved_native_action_exclusions');
assert.ok(nativeResult.actions.some(action => action.skill.name === 'Judgment Seal'),
  'the independently audited 5v5 attack sibling remains available');
assert.ok(nativeResult.coverage.unresolvedNativeActions.some(row =>
  row.skillName === 'Heal'
  && row.kind === 'heal'
  && row.reasonCode === 'target_set_input_unknown'
  && row.targetSetProbe === true
  && row.targetCandidateCount === 0
  && row.targetCandidateCountKnown === false),
  'Heal without a target-type manifest must be retained as an explicit native unresolved disposition');
const nativeExcludedHeal = nativeResult.coverage.excludedNativeActions.find(row => row.skillName === 'Heal');
assert.equal(nativeExcludedHeal?.status, 'unresolved');
assert.equal(nativeExcludedHeal?.reasonCode, 'target_set_input_unknown');
assert.equal(nativeResult.coverage.trainingEligible, false);
assert.equal(nativeResult.coverage.winProbabilityEligible, false);
assert.equal(
  runner.validateActionSet(nativeRoot.roster, 'ally-cleric-1', nativeResult).length,
  nativeResult.actions.length,
  'R550 native candidate subset must pass the maintained R173 action envelope validator'
);

// An explicit, hashed Tier-1 target-type manifest reaches the R501 provider
// through the R511 decision digest and is independently reconstructed by
// R514. This proves only the synthetic target/candidate adapter contract:
// Heal's R447 pre-Poison multiplier remains unresolved and the root is never
// eligible for training or win-probability use.
const healTargetManifestRoot = makeClericTeamRoot();
const healTargetTypeManifest = offlineProvider.targetTypeManifestFactory({
  evidenceTier: 'TIER1_SYNTHETIC_ASSUMPTION',
  skills: {
    Heal: {
      targetType: 'ally_alive',
      className: 'Cleric',
      modes: ['5v5'],
      evidence: 'Tier-1 test-fixture assumption used only to exercise the offline recipient-set adapter',
      sourceRef: 'tests/offline-candidate-bridge-r550.cjs#heal-target-type'
    }
  }
});
healTargetManifestRoot.binding.offlineTargetTypeManifest = healTargetTypeManifest;
const healTargetManifestProvider = makeProvider(healTargetManifestRoot);
const healTargetManifestResult = healTargetManifestProvider(
  healTargetManifestRoot.roster, 'ally-cleric-1', {
    scenarioId: healTargetManifestRoot.binding.scenarioId,
    phase: 'counterfactual_root_preflight'
  }
);
const healManifestActions = healTargetManifestResult.actions.filter(action => action.skill.name === 'Heal');
const expectedHealTargets = healTargetManifestRoot.roster
  .filter(unit => unit.side === 'ally' && unit.alive === true && unit.slotVacant !== true)
  .map(unit => unit.id).sort();
assert.equal(healManifestActions.length, 5);
assert.deepEqual(healManifestActions.map(action => action.targetId).sort(), expectedHealTargets,
  'ally_alive must include every living same-side unit, including the caster');
const healManifestPartition = healTargetManifestResult.coverage.nativeActionTargetCoverage
  .find(row => row.skillName === 'Heal');
assert.ok(healManifestPartition);
assert.deepEqual(healManifestPartition.eligibleUnitIds, expectedHealTargets);
assert.equal(healManifestPartition.evaluatedUnitIds.length, 10);
assert.equal(healManifestPartition.excludedUnits.length, 5);
assert.equal(healTargetManifestResult.coverage.trainingEligible, false);
assert.equal(healTargetManifestResult.coverage.winProbabilityEligible, false);
assert.equal(healTargetManifestResult.coverage.candidateAudit.evidenceTier,
  'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(healTargetManifestResult.coverage.candidateAudit.actorLoadoutAuthenticated, false);
assert.equal(healTargetManifestResult.coverage.candidateAudit.backendLegalityAuthenticated, false);
assert.equal(healTargetManifestResult.coverage.candidateAudit.allLegalSiblingsProven, false);
const healAuditRow = healTargetManifestResult.coverage.candidateAudit.perSkill
  .find(row => row.skillName === 'Heal');
assert.equal(healAuditRow?.sourceDispositionStatus, 'legal_candidates_outcome_unresolved');
assert.equal(healAuditRow?.outcomeStatus, 'unresolved');
assert.equal(healAuditRow?.outcomeReasonCode, 'heal_multiplier_incomplete');
assert.ok(healAuditRow?.outcomeUnresolvedInputs.includes('eventTimeHealMultiplier'));

// A separate exact self-target manifest produces only the living actor.
const healSelfManifestRoot = makeClericTeamRoot();
healSelfManifestRoot.binding.offlineTargetTypeManifest = offlineProvider.targetTypeManifestFactory({
  evidenceTier: 'TIER1_SYNTHETIC_ASSUMPTION',
  skills: {
    Heal: {
      targetType: 'self',
      className: 'Cleric',
      modes: ['5v5'],
      evidence: 'Tier-1 test-fixture assumption for the offline self-target branch only',
      sourceRef: 'tests/offline-candidate-bridge-r550.cjs#heal-self-target-type'
    }
  }
});
const healSelfManifestResult = makeProvider(healSelfManifestRoot)(
  healSelfManifestRoot.roster, 'ally-cleric-1', {
    scenarioId: healSelfManifestRoot.binding.scenarioId,
    phase: 'counterfactual_root_preflight'
  }
);
const healSelfActions = healSelfManifestResult.actions.filter(action => action.skill.name === 'Heal');
assert.equal(healSelfActions.length, 1);
assert.equal(healSelfActions[0].targetId, 'ally-cleric-1');
assert.deepEqual(healSelfManifestResult.coverage.nativeActionTargetCoverage
  .find(row => row.skillName === 'Heal').eligibleUnitIds, ['ally-cleric-1']);
assert.equal(healSelfManifestResult.coverage.trainingEligible, false);
assert.equal(healSelfManifestResult.coverage.winProbabilityEligible, false);

// Public mode scopes are enforced consistently before candidate generation.
// A 1v1-only manifest cannot leak into a 5v5 root.
const wrongModeManifestRoot = makeClericTeamRoot();
wrongModeManifestRoot.binding.offlineTargetTypeManifest = offlineProvider.targetTypeManifestFactory({
  evidenceTier: 'TIER1_SYNTHETIC_ASSUMPTION',
  skills: {
    Heal: {
      targetType: 'ally_alive',
      className: 'Cleric',
      modes: ['1v1'],
      evidence: 'Tier-1 negative fixture: target-type permission is scoped to solo only',
      sourceRef: 'tests/offline-candidate-bridge-r550.cjs#heal-wrong-mode'
    }
  }
});
const wrongModeManifestResult = makeProvider(wrongModeManifestRoot)(
  wrongModeManifestRoot.roster, 'ally-cleric-1', {
    scenarioId: wrongModeManifestRoot.binding.scenarioId,
    phase: 'counterfactual_root_preflight'
  }
);
assert.equal(wrongModeManifestResult.actions.filter(action => action.skill.name === 'Heal').length, 0);
assert.equal(wrongModeManifestResult.coverage.trainingEligible, false);
assert.equal(wrongModeManifestResult.coverage.winProbabilityEligible, false);

// Tampering with the manifest digest must fail closed before candidate use.
const invalidHealManifestRoot = makeClericTeamRoot();
invalidHealManifestRoot.binding.offlineTargetTypeManifest = {
  ...healTargetTypeManifest,
  sha256: '0'.repeat(64)
};
assert.throws(() => makeProvider(invalidHealManifestRoot)(
  invalidHealManifestRoot.roster, 'ally-cleric-1', {
    scenarioId: invalidHealManifestRoot.binding.scenarioId,
    phase: 'counterfactual_root_preflight'
  }), /exact, valid hashed R501 Tier-1\/2 manifest/);
for (const action of nativeResult.actions) {
  if (action.tokenTransition && Number(action.tokenTransition.cost) > 0) {
    assert.equal(typeof action.tokenTransitionEvidence, 'string');
    assert.ok(action.tokenTransitionEvidence.length > 0);
  }
  if (action.resourceTransition != null) {
    assert.equal(typeof action.resourceTransitionEvidence, 'string');
    assert.ok(action.resourceTransitionEvidence.length > 0);
  }
}

// Missing-sibling canary: even after the receipt is re-addressed, R514 detects
// the omission and the bridge rejects the root rather than emitting a partial set.
assert.equal(runner.hashJson({ presentUndefined: undefined }), runner.hashJson({}),
  'R173 hash omits undefined object members');
assert.notEqual(hashOfflineSelfPlayValueR500({ presentUndefined: undefined }),
  hashOfflineSelfPlayValueR500({}),
  'R500 hash distinguishes explicit undefined from an absent member');
assert.notEqual(
  hashOfflineSelfPlayValueR500([undefined]),
  hashOfflineSelfPlayValueR500([null]),
  'R500 hash distinguishes undefined array slots from explicit null'
);

const rawReceipt = offlineProvider.decisionRootReceiptFactory({
  roster: completeRoot.roster,
  mode: '1v1',
  sideOrder: completeRoot.binding.sideOrder,
  actorId: 'ally-paladin',
  phase: 'counterfactual_root_preflight',
  scenarioId: completeRoot.binding.scenarioId,
  initialStateCluster: completeRoot.binding.initialStateCluster,
  seed: completeRoot.binding.seed,
  offlineActorLoadoutManifests: completeRoot.manifests,
  initialCycleEligibleActorIds: completeRoot.binding.initialCycleEligibleActorIds
});
const missingReceipt = structuredClone(rawReceipt);
missingReceipt.legalActions = [];
delete missingReceipt.receiptSha256;
missingReceipt.receiptSha256 = hashOfflineSelfPlayValueR500(missingReceipt);
const missingAudit = offlineProvider.legalSiblingAuditFactory({
  receipt: missingReceipt,
  roster: completeRoot.roster,
  mode: '1v1',
  offlineActorLoadoutManifests: completeRoot.manifests
});
assert.equal(missingAudit.summary.missingCandidateCount, 1);
assert.throws(() => createR173LegalActionSetFromR514({
  runtimeApi: api,
  roster: completeRoot.roster,
  actorId: 'ally-paladin',
  mode: '1v1',
  scenarioId: completeRoot.binding.scenarioId,
  initialStateCluster: completeRoot.binding.initialStateCluster,
  seed: completeRoot.binding.seed,
  receipt: missingReceipt,
  audit: missingAudit,
  offlineActorLoadoutManifests: completeRoot.manifests
}), error => error?.code === 'R550_NO_INDEPENDENTLY_VERIFIED_CANDIDATES');

const wrongDigest = structuredClone(rawReceipt);
wrongDigest.receiptSha256 = '0'.repeat(64);
const validAudit = offlineProvider.legalSiblingAuditFactory({
  receipt: rawReceipt,
  roster: completeRoot.roster,
  mode: '1v1',
  offlineActorLoadoutManifests: completeRoot.manifests
});
const bridgeArgs = {
  runtimeApi: api,
  roster: completeRoot.roster,
  actorId: 'ally-paladin',
  mode: '1v1',
  scenarioId: completeRoot.binding.scenarioId,
  initialStateCluster: completeRoot.binding.initialStateCluster,
  seed: completeRoot.binding.seed,
  receipt: rawReceipt,
  audit: validAudit,
  offlineActorLoadoutManifests: completeRoot.manifests
};
const firstSameReceiptSet = createR173LegalActionSetFromR514(bridgeArgs);
const secondSameReceiptSet = createR173LegalActionSetFromR514(bridgeArgs);
assert.deepEqual(
  secondSameReceiptSet.actions.map(action => action.actionId),
  firstSameReceiptSet.actions.map(action => action.actionId),
  'R550 action IDs must be deterministic for the exact same immutable R511 receipt and R514 signature'
);
assert.equal(new Set(firstSameReceiptSet.actions.map(action => action.actionId)).size,
  firstSameReceiptSet.actions.length);

assert.throws(() => createR173LegalActionSetFromR514({
  runtimeApi: api,
  roster: completeRoot.roster,
  actorId: 'ally-paladin',
  mode: '1v1',
  scenarioId: completeRoot.binding.scenarioId,
  initialStateCluster: completeRoot.binding.initialStateCluster,
  seed: completeRoot.binding.seed,
  receipt: wrongDigest,
  audit: validAudit,
  offlineActorLoadoutManifests: completeRoot.manifests
}), error => error?.code === 'R550_RECEIPT_DIGEST_MISMATCH');

assert.throws(() => createR173LegalActionsProvider({
  runtimeApi: api, offlineProvider, scenarioBindings: {}
})(completeRoot.roster, 'ally-paladin', {
  scenarioId: completeRoot.binding.scenarioId,
  phase: 'counterfactual_root_preflight'
}), error => error?.code === 'R550_SCENARIO_BINDING_MISSING');

// Current-decision cycle snapshot regression. R273's match simulator does
// not expose its internal cursor through legalActionsProvider context, so R550
// must re-root each R511 decision receipt from that exact supplied roster and
// must never reuse the root's original living set after an actor is defeated.
const fiveRoster = [];
for (const side of ['ally', 'enemy']) {
  for (let position = 1; position <= 5; position += 1) {
    fiveRoster.push({
      id: side + '-paladin-' + position, side, class: 'Paladin', position,
      alive: true, hp: 100, maxHP: 100, shield: 0,
      tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
      resource: 100, resourceMax: 100, stunTurns: 0
    });
  }
}
const fiveIdentity = {
  scenarioId: 'r550-five-v-five-cycle-snapshot',
  initialStateCluster: 'r550-five-v-five-cycle-snapshot-cluster',
  seed: 55005
};
const fiveManifests = fiveRoster.map(unit => offlineProvider.actorLoadoutManifestFactory({
  actorId: unit.id, className: unit.class, side: unit.side, mode: '5v5',
  ...fiveIdentity, skillNames: ['Judgment Bash'],
  assumption: 'Tier 1 synthetic R550 5v5 per-actor loadout; not an authenticated live loadout'
}));
const fiveBinding = {
  ...fiveIdentity, mode: '5v5', sideOrder: ['ally', 'enemy'],
  initialCycleEligibleActorIds: fiveRoster.map(unit => unit.id),
  offlineActorLoadoutManifests: fiveManifests
};
const fiveProvider = createR173LegalActionsProvider({
  runtimeApi: api, offlineProvider,
  scenarioBindings: { [fiveIdentity.scenarioId]: fiveBinding }
});
const firstFiveDecision = fiveProvider(fiveRoster, 'ally-paladin-1', {
  scenarioId: fiveIdentity.scenarioId,
  phase: 'engine_self_play', ply: 0,
  branchId: fiveIdentity.scenarioId + ':seat-A-ally:fixture'
});
assert.equal(firstFiveDecision.complete, true);
assert.equal(firstFiveDecision.actions.length, 5);
assert.equal(firstFiveDecision.coverage.candidateAudit.schedulerBoundary.matchSchedulerCursorParityEstablished, false);

const laterFiveRoster = structuredClone(fiveRoster);
const defeatedEnemy = laterFiveRoster.find(unit => unit.id === 'enemy-paladin-1');
defeatedEnemy.alive = false;
defeatedEnemy.hp = 0;
const laterFiveDecision = fiveProvider(laterFiveRoster, 'ally-paladin-1', {
  scenarioId: fiveIdentity.scenarioId,
  phase: 'engine_self_play', ply: 8,
  branchId: fiveIdentity.scenarioId + ':seat-A-ally:fixture'
});
assert.equal(laterFiveDecision.complete, true);
assert.equal(laterFiveDecision.actions.length, 4);
const laterBoundary = laterFiveDecision.coverage.candidateAudit.schedulerBoundary;
assert.equal(laterBoundary.ply, 8);
assert.equal(laterBoundary.matchSchedulerCursorConsumed, false);
assert.equal(laterBoundary.matchSchedulerCursorParityEstablished, false);
assert.equal(laterBoundary.decisionCycleEligibleActorIds.includes('enemy-paladin-1'), false);
assert.equal(laterBoundary.decisionCycleEligibleActorIds.length, 9);
assert.ok(laterFiveDecision.coverage.candidateAudit.rootIdentity.decisionPhase.includes(':ply:8'));

// Native-action regression: the independently exact Revive sibling is
// retained while Heal remains a skill-local unresolved native action because
// this fixture deliberately supplies no Heal target-type evidence.
const clericRoster = [];
for (const side of ['ally', 'enemy']) {
  for (let position = 1; position <= 5; position += 1) {
    const isDefeatedAlly = side === 'ally' && position === 2;
    clericRoster.push({
      id: side + '-cleric-' + position, side, class: 'Cleric', position,
      alive: !isDefeatedAlly, hp: isDefeatedAlly ? 0 : 100,
      maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
      advancedResourceName: 'Grace', resource: 100, resourceMax: 100,
      stunTurns: 0
    });
  }
}
const clericIdentity = {
  scenarioId: 'r550-native-revive-heal-unresolved',
  initialStateCluster: 'r550-native-revive-heal-unresolved-cluster',
  seed: 55006
};
const clericManifests = clericRoster.map(unit => offlineProvider.actorLoadoutManifestFactory({
  actorId: unit.id, className: unit.class, side: unit.side, mode: '5v5',
  ...clericIdentity,
  skillNames: unit.id === 'ally-cleric-1' ? ['Revive', 'Heal'] : ['Slash'],
  assumption: 'Tier 1 synthetic Cleric per-actor inventory for R550 native-action regression'
}));
const clericBinding = {
  ...clericIdentity, mode: '5v5', sideOrder: ['ally', 'enemy'],
  initialCycleEligibleActorIds: clericRoster.filter(unit => unit.alive).map(unit => unit.id),
  offlineActorLoadoutManifests: clericManifests
};
const clericProvider = createR173LegalActionsProvider({
  runtimeApi: api, offlineProvider,
  scenarioBindings: { [clericIdentity.scenarioId]: clericBinding }
});
const clericCandidates = clericProvider(clericRoster, 'ally-cleric-1', {
  scenarioId: clericIdentity.scenarioId,
  phase: 'engine_self_play', ply: 4,
  branchId: clericIdentity.scenarioId + ':seat-A-ally:native'
});
assert.equal(clericCandidates.complete, true);
assert.deepEqual(clericCandidates.actions.map(row =>
  typeof row.skill === 'string' ? row.skill : row.skill?.name), ['Revive']);
assert.ok(clericCandidates.coverage.nativeActionNames.includes('Revive'));
const reviveTargetCoverage = clericCandidates.coverage.nativeActionTargetPartitionAudit
  .find(row => row.skillName === 'Revive');
assert.ok(reviveTargetCoverage, 'an emitted Revive candidate set must carry its R550 target-partition audit');
assert.equal(clericCandidates.coverage.nativeActionTargetCoverage.some(row =>
  row.skillName === 'Revive'), false,
  'R173 nativeActionTargetCoverage remains Heal-only; Revive coverage is carried by the R550 audit ledger');
assert.equal(reviveTargetCoverage.evaluatedUnitIds.length, clericRoster.length);
assert.deepEqual(reviveTargetCoverage.eligibleUnitIds, ['ally-cleric-2']);
assert.equal(reviveTargetCoverage.excludedUnits.length, clericRoster.length - 1);
assert.deepEqual(
  [...reviveTargetCoverage.eligibleUnitIds, ...reviveTargetCoverage.excludedUnits.map(row => row.unitId)].sort(),
  clericRoster.map(unit => unit.id).sort(),
  'Revive eligible and excluded populations must partition the complete same-decision roster'
);
const unresolvedHeal = clericCandidates.coverage.unresolvedNativeActions.find(row => row.skillName === 'Heal');
assert.ok(unresolvedHeal, 'unsupported Heal target semantics must remain explicitly unresolved');
assert.equal(unresolvedHeal.reasonCode, 'target_set_input_unknown');
assert.equal(unresolvedHeal.targetSetProbe, true);
assert.equal(unresolvedHeal.targetCandidateCountKnown, false);
assert.equal(clericCandidates.coverage.candidateAudit.schedulerBoundary.matchSchedulerCursorParityEstablished, false);

// Direct Revive target-partition cases exercise the exact same maintained
// recipient rule used during promotion: defeated, living-state-known, same-side,
// non-caster recipients only, with all other roster identities excluded.
const reviveRoster = [
  { id: 'ally-revive-actor', side: 'ally', alive: true, hp: 100 },
  { id: 'ally-revive-target', side: 'ally', alive: false, hp: 0 },
  { id: 'ally-revive-living', side: 'ally', alive: true, hp: 50 },
  { id: 'enemy-revive-living', side: 'enemy', alive: true, hp: 100 },
  { id: 'enemy-revive-defeated', side: 'enemy', alive: false, hp: 0 }
];
const reviveRosterIds = reviveRoster.map(unit => unit.id);
const reviveTargetAction = { targetId: 'ally-revive-target', targetIds: [], targetCount: 1 };
const reviveCoverage = buildR550NativeTargetCoverage({
  skillName: 'Revive',
  skillActions: [reviveTargetAction],
  actor: reviveRoster[0],
  roster: reviveRoster,
  rosterIds: reviveRosterIds,
  mode: '5v5'
});
assert.deepEqual(reviveCoverage.eligibleUnitIds, ['ally-revive-target']);
assert.equal(reviveCoverage.excludedUnits.length, reviveRoster.length - 1);
assert.deepEqual(
  [...reviveCoverage.eligibleUnitIds, ...reviveCoverage.excludedUnits.map(row => row.unitId)].sort(),
  reviveRosterIds.slice().sort(),
  'Revive recipient and exclusion sets must partition every same-decision roster identity'
);
assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Revive',
  skillActions: [{ targetId: 'enemy-revive-defeated', targetIds: [], targetCount: 1 }],
  actor: reviveRoster[0],
  roster: reviveRoster,
  rosterIds: reviveRosterIds,
  mode: '5v5'
}), error => error.code === 'R550_NATIVE_TARGET_CANDIDATES_INCOMPLETE',
'Revive candidates may not target defeated opponents or other non-recipient identities');
const incompleteReviveRoster = reviveRoster.map(unit => ({ ...unit }));
incompleteReviveRoster[2].alive = null;
assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Revive',
  skillActions: [reviveTargetAction],
  actor: incompleteReviveRoster[0],
  roster: incompleteReviveRoster,
  rosterIds: reviveRosterIds,
  mode: '5v5'
}), error => error.code === 'R550_NATIVE_TARGET_DOMAIN_INCOMPLETE',
'Revive must abstain when any same-side recipient life-state operand is unknown');
assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Revive',
  skillActions: null,
  actor: reviveRoster[0],
  roster: reviveRoster,
  rosterIds: reviveRosterIds,
  mode: '5v5'
}), error => error.code === 'R550_NATIVE_TARGET_CANDIDATES_INVALID',
'Revive must reject malformed candidate collections with a typed fail-closed result');

// Sanctified Breach is a party-target action. Its exact domain is all
// living occupied allies including the caster, but only after the full 5+5
// fixed slot roster (including canonical vacant-slot sentinels) is proven.
const sanctifiedRealRoster = [];
for (const side of ['ally', 'enemy']) {
  for (let position = 1; position <= 5; position += 1) {
    if (side === 'ally' && position === 5) continue;
    const defeatedAlly = side === 'ally' && position === 2;
    sanctifiedRealRoster.push({
      id: side + '-cleric-' + position,
      side,
      class: 'Cleric',
      position,
      alive: !defeatedAlly,
      hp: defeatedAlly ? 0 : 100,
      maxHP: 100
    });
  }
}
const sanctifiedSlotModel = buildFiveSlotCombatModel(sanctifiedRealRoster);
const sanctifiedRoster = sanctifiedSlotModel.roster;
const sanctifiedActor = sanctifiedRoster.find(unit => unit.id === 'ally-cleric-1');
const sanctifiedRosterIds = sanctifiedRoster.map(unit => unit.id);
const sanctifiedAction = { targetId: null, targetIds: [], targetCount: 3 };
const sanctifiedCoverage = buildR550NativeTargetCoverage({
  skillName: 'Sanctified Breach',
  skillActions: [sanctifiedAction],
  disposition: null,
  actor: sanctifiedActor,
  roster: sanctifiedRoster,
  rosterIds: sanctifiedRosterIds,
  mode: '5v5'
});
assert.deepEqual(sanctifiedCoverage.eligibleUnitIds,
  ['ally-cleric-1', 'ally-cleric-3', 'ally-cleric-4']);
assert.equal(sanctifiedCoverage.evaluatedUnitIds.length, 10);
assert.equal(sanctifiedCoverage.excludedUnits.length, 7);
assert.equal(sanctifiedCoverage.excludedUnits.find(row =>
  row.unitId === vacantSlotId('ally', 5))?.reason, 'vacant_slot',
  'a canonical vacant ally slot occupies one of the five team positions but is never a party recipient');
assert.equal(sanctifiedCoverage.excludedUnits.find(row =>
  row.unitId === 'ally-cleric-2')?.reason, 'not_living_same_side_recipient');
assert.equal(sanctifiedCoverage.excludedUnits.filter(row =>
  row.reason === 'wrong_side').length, 5);
assert.deepEqual(
  [...sanctifiedCoverage.eligibleUnitIds,
    ...sanctifiedCoverage.excludedUnits.map(row => row.unitId)].sort(),
  sanctifiedRosterIds.slice().sort(),
  'Sanctified Breach recipients and exclusions must partition all ten fixed slots exactly once'
);

const imbalancedSanctifiedRoster = structuredClone(sanctifiedRoster);
const vacantAlly = imbalancedSanctifiedRoster.find(unit => unit.slotVacant === true);
vacantAlly.side = 'enemy';
vacantAlly.id = vacantSlotId('enemy', vacantAlly.position);
assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Sanctified Breach',
  skillActions: [sanctifiedAction],
  actor: sanctifiedActor,
  roster: imbalancedSanctifiedRoster,
  rosterIds: imbalancedSanctifiedRoster.map(unit => unit.id),
  mode: '5v5'
}), error => error.code === 'R550_NATIVE_TARGET_DOMAIN_INCOMPLETE',
'four ally slots and six enemy rows may not masquerade as a fixed 5v5 partition');

const malformedSideRoster = structuredClone(sanctifiedRoster);
malformedSideRoster.find(unit => unit.id === 'enemy-cleric-5').side = 'opponent';
assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Sanctified Breach',
  skillActions: [sanctifiedAction],
  actor: sanctifiedActor,
  roster: malformedSideRoster,
  rosterIds: malformedSideRoster.map(unit => unit.id),
  mode: '5v5'
}), error => error.code === 'R550_NATIVE_TARGET_DOMAIN_INCOMPLETE',
'non-canonical roster side labels must fail closed');

const duplicateSlotRoster = structuredClone(sanctifiedRoster);
duplicateSlotRoster.find(unit => unit.id === 'ally-cleric-4').position = 3;
assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Sanctified Breach',
  skillActions: [sanctifiedAction],
  actor: sanctifiedActor,
  roster: duplicateSlotRoster,
  rosterIds: duplicateSlotRoster.map(unit => unit.id),
  mode: '5v5'
}), error => error.code === 'R550_NATIVE_TARGET_DOMAIN_INCOMPLETE',
'duplicate slot positions and missing canonical positions must fail closed');

const malformedVacantSlotRoster = structuredClone(sanctifiedRoster);
const malformedVacantSlot = malformedVacantSlotRoster.find(unit => unit.slotVacant === true);
malformedVacantSlot.alive = true;
malformedVacantSlot.hp = 10;
assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Sanctified Breach',
  skillActions: [sanctifiedAction],
  actor: sanctifiedActor,
  roster: malformedVacantSlotRoster,
  rosterIds: malformedVacantSlotRoster.map(unit => unit.id),
  mode: '5v5'
}), error => error.code === 'R550_NATIVE_TARGET_DOMAIN_INCOMPLETE',
'vacant positions must retain the canonical zero-HP, defeated-slot sentinel');

assert.throws(() => buildR550NativeTargetCoverage({
  skillName: 'Sanctified Breach',
  skillActions: [{ ...sanctifiedAction, targetCount: 2 }],
  actor: sanctifiedActor,
  roster: sanctifiedRoster,
  rosterIds: sanctifiedRosterIds,
  mode: '5v5'
}), error => error.code === 'R550_NATIVE_TARGET_CANDIDATES_INCOMPLETE',
'the party action targetCount must exactly match all three living occupied allies');

console.log('R550 candidate bridge passed: exact candidates, R511/R514 identity binding and full native-target partitions validated; Tier-1 only');
