'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const identity = {
  scenarioId: 'r517-revive-sibling-audit',
  initialStateCluster: 'r517-revive-target-domain'
};
const actorId = 'ally-1';
const OMIT_REVIVE_SHIELD_CLOCK = Symbol('omit-revive-shield-clock');

function makeRoster({
  seed = 51701,
  shieldOverlap = false,
  reviveShieldClock = OMIT_REVIVE_SHIELD_CLOCK
} = {}) {
  const makeUnit = (side, index) => {
    const id = `${side}-${index + 1}`;
    const isActor = id === actorId;
    const deadReviveTarget = side === 'ally' && (index === 1 || index === 2);
    const unit = {
      id,
      side,
      class: isActor ? 'Cleric' : 'Paladin',
      position: index + 1,
      alive: !deadReviveTarget,
      hp: deadReviveTarget ? 0 : (side === 'enemy' ? 100 - index : 100),
      maxHP: 100,
      shield: deadReviveTarget && shieldOverlap && index === 1 ? 5 : 0,
      reviveShieldAmount: 0,
      tokens: 100,
      tokensMax: 100,
      sourceFieldStates: { tokens: 'number_positive', tokens_max: 'number_positive' },
      stunTurns: 0,
      advancedResourceName: 'Oath',
      resource: 0,
      resourceMax: 100
    };
    if (deadReviveTarget && index === 1
        && reviveShieldClock !== OMIT_REVIVE_SHIELD_CLOCK) {
      // Test-only native Engine state. The current R244 page projection does
      // not supply reviveShieldTurns and this fixture does not infer it.
      unit.reviveShieldTurns = reviveShieldClock;
    }
    if (isActor) {
      unit.skillMarker = 'synthetic_revive_actor';
      delete unit.advancedResourceName;
      delete unit.resource;
      delete unit.resourceMax;
    }
    return unit;
  };
  return [
    ...Array.from({ length: 5 }, (_, i) => makeUnit('ally', i)),
    ...Array.from({ length: 5 }, (_, i) => makeUnit('enemy', i))
  ];
}

function makeRoot({
  seed = 51701,
  shieldOverlap = false,
  reviveShieldClock = OMIT_REVIVE_SHIELD_CLOCK,
  actorSkillNames = ['Revive']
} = {}) {
  const roster = makeRoster({ seed, shieldOverlap, reviveShieldClock });
  const manifests = roster.map(unit => provider.actorLoadoutManifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...identity,
    seed,
    skillNames: unit.id === actorId ? actorSkillNames : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R517 roster/loadout assumption; not an authenticated current game loadout or live state'
  }));
  const livingActorIds = roster.filter(unit => unit.alive === true && unit.hp > 0).map(unit => unit.id);
  const receipt = provider.decisionRootReceiptFactory({
    roster,
    mode: '5v5',
    sideOrder: ['ally', 'enemy'],
    actorId,
    phase: 'action_decision',
    ...identity,
    seed,
    offlineActorLoadoutManifests: manifests,
    initialCycleEligibleActorIds: livingActorIds
  });
  return { roster, manifests, receipt };
}

const exactRoot = makeRoot();
const reviveCandidates = exactRoot.receipt.legalActions.filter(action => action.skill.name === 'Revive');
assert.deepEqual(reviveCandidates.map(action => action.targetId).sort(), ['ally-2', 'ally-3']);
assert.equal(exactRoot.receipt.legalActions.length, 2);

const exactAudit = provider.legalSiblingAuditFactory({
  receipt: exactRoot.receipt,
  roster: exactRoot.roster,
  mode: '5v5',
  offlineActorLoadoutManifests: exactRoot.manifests
});
assert.equal(exactAudit.schema, 'veyra.r514.independent_legal_sibling_audit.v1');
assert.equal(exactAudit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(exactAudit.summary.inventorySkillCount, 1);
assert.equal(exactAudit.summary.independentlyCompleteSkillCount, 1);
assert.equal(exactAudit.summary.quarantinedSkillCount, 0);
assert.deepEqual(exactAudit.independentlyCompleteSkills, ['Revive']);
assert.equal(exactAudit.summary.expectedCandidateCount, 2);
assert.equal(exactAudit.summary.returnedCandidateCount, 2);
assert.equal(exactAudit.summary.missingCandidateCount, 0);
assert.equal(exactAudit.summary.extraCandidateCount, 0);
assert.equal(exactAudit.summary.duplicateCandidateCount, 0);
assert.equal(exactAudit.summary.unverifiedCandidateCount, 0);
const reviveRow = exactAudit.perSkill.find(row => row.skillName === 'Revive');
assert.equal(reviveRow.status, 'exact');
assert.equal(reviveRow.targetDomain, 'explicit_defeated_same_side_nonvacant_allies');
assert.equal(reviveRow.envelopeReevaluatedIndependently, true);
assert.deepEqual(reviveRow.expected.map(row => row.targetId).sort(), ['ally-2', 'ally-3']);
assert.equal(exactAudit.summary.allLegalSiblingsProven, false);

const missingReceipt = structuredClone(exactRoot.receipt);
missingReceipt.legalActions.pop();
const missingAudit = provider.legalSiblingAuditFactory({
  receipt: missingReceipt,
  roster: exactRoot.roster,
  mode: '5v5',
  offlineActorLoadoutManifests: exactRoot.manifests
});
assert.equal(missingAudit.summary.missingCandidateCount, 1);
assert.equal(missingAudit.summary.extraCandidateCount, 0);
assert.equal(missingAudit.candidateComparison.status, 'mismatch');

const shieldRoot = makeRoot({ seed: 51702, shieldOverlap: true });
assert.equal(shieldRoot.receipt.legalActions.filter(action => action.skill.name === 'Revive').length, 0);
const shieldAudit = provider.legalSiblingAuditFactory({
  receipt: shieldRoot.receipt,
  roster: shieldRoot.roster,
  mode: '5v5',
  offlineActorLoadoutManifests: shieldRoot.manifests
});
assert.equal(shieldAudit.summary.independentlyCompleteSkillCount, 0);
assert.equal(shieldAudit.summary.quarantinedSkillCount, 1);
assert.equal(shieldAudit.quarantinedSkills[0].reason, 'revive_target_existing_shield_unresolved');
assert.equal(shieldAudit.summary.missingCandidateCount, 0);
assert.equal(shieldAudit.summary.unverifiedCandidateCount, 0);
assert.equal(shieldAudit.summary.allLegalSiblingsProven, false);

// A depleted prior Revive shield still owns its recipient-turn clock. The
// aggregate shield and Revive shield amount are both zero, but an explicitly
// positive clock must quarantine the entire Revive candidate set.
const depletedClockRoot = makeRoot({ seed: 51703, reviveShieldClock: 1 });
assert.equal(depletedClockRoot.roster[1].shield, 0);
assert.equal(depletedClockRoot.roster[1].reviveShieldAmount, 0);
assert.equal(depletedClockRoot.roster[1].reviveShieldTurns, 1);
assert.equal(depletedClockRoot.receipt.legalActions.filter(action => action.skill.name === 'Revive').length, 0);
const depletedClockAudit = provider.legalSiblingAuditFactory({
  receipt: depletedClockRoot.receipt,
  roster: depletedClockRoot.roster,
  mode: '5v5',
  offlineActorLoadoutManifests: depletedClockRoot.manifests
});
assert.equal(depletedClockAudit.summary.independentlyCompleteSkillCount, 0);
assert.equal(depletedClockAudit.summary.quarantinedSkillCount, 1);
assert.equal(depletedClockAudit.quarantinedSkills[0].reason, 'revive_target_existing_shield_unresolved');
assert.equal(depletedClockAudit.summary.missingCandidateCount, 0);
assert.equal(depletedClockAudit.summary.unverifiedCandidateCount, 0);

// An explicit zero clock is not confused with absence or an active clock.
const zeroClockRoot = makeRoot({ seed: 51704, reviveShieldClock: 0 });
assert.deepEqual(
  zeroClockRoot.receipt.legalActions.filter(action => action.skill.name === 'Revive')
    .map(action => action.targetId).sort(),
  ['ally-2', 'ally-3']
);

// Malformed explicit clocks are unknown, never coerced to zero.
for (const [index, reviveShieldClock] of [
  [0, null],
  [1, -1],
  [2, 1.5],
  [3, '1']
]) {
  const malformedClockRoot = makeRoot({
    seed: 51710 + index,
    reviveShieldClock
  });
  assert.equal(
    malformedClockRoot.receipt.legalActions.filter(action => action.skill.name === 'Revive').length,
    0,
    'invalid explicit reviveShieldTurns must quarantine Revive: ' + String(reviveShieldClock)
  );
  const malformedClockAudit = provider.legalSiblingAuditFactory({
    receipt: malformedClockRoot.receipt,
    roster: malformedClockRoot.roster,
    mode: '5v5',
    offlineActorLoadoutManifests: malformedClockRoot.manifests
  });
  assert.equal(malformedClockAudit.summary.quarantinedSkillCount, 1);
  assert.equal(malformedClockAudit.summary.missingCandidateCount, 0);
  assert.equal(malformedClockAudit.summary.unverifiedCandidateCount, 0);
}

// Revive quarantine remains skill-local: an independently supported attack
// sibling from the same current actor is still published.
const depletedClockWithSibling = makeRoot({
  seed: 51720,
  reviveShieldClock: 1,
  actorSkillNames: ['Revive', 'Slash']
});
assert.equal(
  depletedClockWithSibling.receipt.legalActions.filter(action => action.skill.name === 'Revive').length,
  0
);
assert.ok(
  depletedClockWithSibling.receipt.legalActions.some(action => action.skill.name === 'Slash'),
  'an active depleted Revive clock must not suppress the unrelated supported Slash sibling'
);

console.log('R517 Revive sibling audit passed: R189 no-resource/10-token envelope, explicit depleted-clock quarantine, malformed/zero clock boundaries, independent Slash sibling, missing-sibling and shield-overlap canaries passed; Tier 1 only');
