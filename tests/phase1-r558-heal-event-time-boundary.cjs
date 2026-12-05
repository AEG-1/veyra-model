'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const skillBook = require('../data/skill_book.json');
const R189 = require('../data/nonultimate_no_advanced_resource_readiness_rules_research189.json');

const SKILL = 'Heal';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const rootReceiptFactory = provider.decisionRootReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

assert.equal(skillBook.skills[SKILL].kind, 'heal');
assert.equal(skillBook.skills[SKILL].cost, 5);
assert.deepEqual(
  Object.entries(skillBook.kits).filter(([, names]) => names.includes(SKILL)).map(([name]) => name).sort(),
  ['Cleric', 'Inquisitor', 'Saint']
);
assert.equal(R189.skills[SKILL].tokenCost, 5);
assert.equal(R189.skills[SKILL].advancedResourceFormulaFields, false);
assert.equal(R189.skills[SKILL].matchingAdvancedResourceEvents, 0);
assert.equal(R189.runtimeContract.resourceReadiness, 'not_applicable');
assert.equal(R189.runtimeContract.resourceTransition, 'must be explicitly null');
assert.equal(R189.boundaries.some(row => row.includes('complete state-derived pre-poison healMultiplier')), true);
assert.equal(R189.boundaries.some(row => row.includes('does not prove their target/mode/cooldown/status eligibility')), true);

const cases = [
  { name: 'missing_multiplier', className: 'Cleric', actorSide: 'ally', fields: {} },
  { name: 'explicit_null_multiplier', className: 'Inquisitor', actorSide: 'enemy', fields: {
    healMultiplier: null, healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison', healMultiplierEvidence: 'synthetic assertion only'
  } },
  { name: 'zero_multiplier', className: 'Saint', actorSide: 'ally', fields: {
    healMultiplier: 0, healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison', healMultiplierEvidence: 'synthetic assertion only'
  } },
  { name: 'negative_multiplier', className: 'Cleric', actorSide: 'enemy', fields: {
    healMultiplier: -0.2, healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison', healMultiplierEvidence: 'synthetic assertion only'
  } },
  { name: 'coercible_string_multiplier', className: 'Inquisitor', actorSide: 'ally', fields: {
    healMultiplier: '1.30', healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison', healMultiplierEvidence: 'synthetic assertion only'
  } },
  { name: 'incomplete_flag', className: 'Saint', actorSide: 'enemy', fields: {
    healMultiplier: 1.30, healMultiplierComplete: false,
    healMultiplierStage: 'pre_poison', healMultiplierEvidence: 'synthetic assertion only'
  } },
  { name: 'wrong_multiplier_stage', className: 'Cleric', actorSide: 'ally', fields: {
    healMultiplier: 1.30, healMultiplierComplete: true,
    healMultiplierStage: 'post_poison', healMultiplierEvidence: 'synthetic assertion only'
  } },
  { name: 'missing_evidence', className: 'Inquisitor', actorSide: 'enemy', fields: {
    healMultiplier: 1.30, healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison'
  } },
  // Even a complete-shaped multiplier with caller-asserted evidence cannot
  // synthesize a missing actor-bound target-type rule or recipient domain.
  { name: 'synthetic_complete_multiplier_without_target_rule', className: 'Saint', actorSide: 'ally', fields: {
    healMultiplier: 1.30, healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison',
    healMultiplierEvidence: 'synthetic caller assertion; no state-component derivation'
  } }
];

function makeRoster(config, variant) {
  const actorId = config.actorSide + '-healer';
  const roster = [];
  for (let i = 0; i < 5; i += 1) {
    const side = i === 0 ? config.actorSide : (config.actorSide === 'ally' ? 'enemy' : 'ally');
    const id = i === 0 ? actorId : side + '-paladin-' + i + '-' + config.name;
    const actor = i === 0;
    const unit = {
      id,
      side,
      class: actor ? config.className : 'Paladin',
      position: (i + variant) % 5 + 1,
      alive: true,
      hp: 100000 - variant * 101 - i * 17,
      maxHP: 100000,
      shield: variant * 3 + i,
      tokens: 100 - i,
      tokensMax: 100,
      stunTurns: 0
    };
    if (!actor) {
      unit.advancedResourceName = 'Oath';
      unit.resource = 25;
      unit.resourceMax = 100;
    } else {
      Object.assign(unit, config.fields);
    }
    roster.push(unit);
  }
  // Complete the 5v5 roster while preserving the configured healer as the
  // sole actor. Other allies/opponents are not used to infer Heal targets.
  for (let i = 1; i < 5; i += 1) {
    const side = config.actorSide === 'ally' ? 'ally' : 'enemy';
    roster.push({
      id: side + '-support-' + i + '-' + config.name,
      side,
      class: 'Paladin',
      position: (i + variant) % 5 + 1,
      alive: true,
      hp: 90000 - i * 100,
      maxHP: 100000,
      shield: i,
      tokens: 90,
      tokensMax: 100,
      stunTurns: 0,
      advancedResourceName: 'Oath',
      resource: 25,
      resourceMax: 100
    });
  }
  return roster;
}

const tested = [];
for (let index = 0; index < cases.length; index += 1) {
  const config = cases[index];
  const seed = 55801 + index;
  const actorId = config.actorSide + '-healer';
  const scenarioId = 'r558-heal-boundary-' + config.name;
  const initialStateCluster = 'r558-heal-boundary-cluster-' + config.name;
  const roster = makeRoster(config, index);
  const actor = roster.find(unit => unit.id === actorId);
  const manifests = roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    scenarioId,
    initialStateCluster,
    seed,
    skillNames: unit.id === actorId ? [SKILL] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R558 actor inventory; not an authenticated current loadout'
  }));
  const receipt = rootReceiptFactory({
    roster,
    mode: '5v5',
    sideOrder: config.actorSide === 'ally' ? ['ally', 'enemy'] : ['enemy', 'ally'],
    actorId,
    phase: 'action_decision',
    scenarioId,
    initialStateCluster,
    seed,
    offlineActorLoadoutManifests: manifests,
    initialCycleEligibleActorIds: roster.map(unit => unit.id)
  });
  assert.equal(receipt.rootIdentity.actorId, actorId, config.name + ' actor binding');
  assert.equal(manifests.find(row => row.actorId === actorId).skillNames.includes(SKILL), true);
  assert.equal(Object.prototype.hasOwnProperty.call(actor, 'advancedResourceName'), false,
    config.name + ' Heal actor must not require advanced-resource identity under R189');
  assert.equal(Object.prototype.hasOwnProperty.call(actor, 'resource'), false,
    config.name + ' Heal actor must not require advanced-resource balance under R189');
  assert.equal(receipt.legalActions.filter(action => action.skill.name === SKILL).length, 0,
    config.name + ' must not emit an unsupported Heal target or envelope');
  const disposition = receipt.skillDispositionReport.find(row => row.skillName === SKILL);
  if (disposition) assert.notEqual(disposition.status, 'legal_candidates', config.name + ' remains unresolved');
  tested.push({ config, actor, roster, manifests, receipt });
}

// The complete-shaped case remains unresolved because a caller-provided
// multiplier and evidence string are not a rule-derived target-type/recipient
// policy. Inject one plausible-looking self target adversarially; R514 must
// quarantine rather than promote that unproven sibling.
const validShape = tested.find(row => row.config.name === 'synthetic_complete_multiplier_without_target_rule');
assert.ok(validShape);
assert.equal(validShape.actor.healMultiplier, 1.30);
assert.equal(validShape.actor.healMultiplierComplete, true);
assert.equal(validShape.actor.healMultiplierStage, 'pre_poison');
validShape.receipt.legalActions.push({
  actorId: validShape.actor.id,
  skill: { name: SKILL },
  targetId: validShape.actor.id,
  targetIds: [],
  targetCount: null,
  resourceTransition: null
});
const audit = auditFactory({
  receipt: validShape.receipt,
  roster: validShape.roster,
  mode: '5v5',
  offlineActorLoadoutManifests: validShape.manifests
});
assert.equal(audit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(audit.summary.independentlyCompleteSkillCount, 0);
assert.equal(audit.summary.quarantinedSkillCount, 1);
assert.deepEqual(audit.quarantinedSkills, [{
  skillName: SKILL,
  reason: 'independent_target_or_rider_domain_not_yet_implemented'
}]);
const healRow = audit.perSkill.find(row => row.skillName === SKILL);
assert.ok(healRow);
assert.equal(healRow.status, 'quarantined');
assert.equal(healRow.matched, null);
assert.equal(healRow.expected.length, 0);
assert.equal(healRow.actual.length, 1);
assert.equal(audit.summary.unverifiedCandidateCount, 1);
assert.equal(audit.summary.missingCandidateCount, 0);
assert.equal(audit.summary.extraCandidateCount, 0);
assert.equal(audit.summary.allLegalSiblingsProven, false);

console.log('R558 Heal boundary passed: nine actor-bound 5v5 roots across Cleric/Inquisitor/Saint preserve missing/null/zero/negative/string/incomplete/stage/evidence distinctions; R189 resource readiness remains not-applicable; even a complete-shaped caller multiplier cannot invent the target rule; R514 quarantines the adversarial self-target; Tier 1 only');
