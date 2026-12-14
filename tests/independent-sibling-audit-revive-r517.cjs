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
let reviveShieldClockGetterCalls = 0;
let reviveShieldClockDescriptorTrapCalls = 0;
let reviveShieldClockHasTrapCalls = 0;
let reviveShieldClockPrototypeTrapCalls = 0;

function makeRoster({
  seed = 51701,
  shieldOverlap = false,
  reviveShieldClock = OMIT_REVIVE_SHIELD_CLOCK,
  reviveShieldClockMode = 'data'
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
    if (deadReviveTarget && index === 1) {
      // Test-only native Engine state. The current R244 page projection does
      // not supply reviveShieldTurns and this fixture does not infer it.
      if (reviveShieldClockMode === 'own_accessor') {
        Object.defineProperty(unit, 'reviveShieldTurns', {
          configurable: true,
          enumerable: false,
          get() {
            reviveShieldClockGetterCalls += 1;
            throw new Error('Revive clock getter must never execute');
          }
        });
      } else if (reviveShieldClockMode === 'inherited_accessor') {
        const prototype = Object.create(Object.getPrototypeOf(unit));
        Object.defineProperty(prototype, 'reviveShieldTurns', {
          configurable: true,
          get() {
            reviveShieldClockGetterCalls += 1;
            throw new Error('Inherited Revive clock getter must never execute');
          }
        });
        Object.setPrototypeOf(unit, prototype);
      } else if (reviveShieldClockMode === 'inherited_data') {
        const prototype = Object.create(Object.getPrototypeOf(unit));
        Object.defineProperty(prototype, 'reviveShieldTurns', {
          configurable: true,
          enumerable: true,
          value: 1,
          writable: true
        });
        Object.setPrototypeOf(unit, prototype);
      } else if (reviveShieldClockMode === 'proxy_descriptor_trap') {
        return new Proxy(unit, {
          getOwnPropertyDescriptor(target, key) {
            if (key === 'reviveShieldTurns') {
              reviveShieldClockDescriptorTrapCalls += 1;
              throw new Error('Revive clock descriptor reflection must be isolated');
            }
            return Reflect.getOwnPropertyDescriptor(target, key);
          }
        });
      } else if (reviveShieldClockMode === 'proxy_has_trap') {
        const prototype = Object.create(Object.getPrototypeOf(unit));
        Object.defineProperty(prototype, 'reviveShieldTurns', {
          configurable: true,
          get() {
            reviveShieldClockGetterCalls += 1;
            throw new Error('Inherited Revive clock getter must never execute');
          }
        });
        Object.setPrototypeOf(unit, prototype);
        return new Proxy(unit, {
          has(target, key) {
            if (key === 'reviveShieldTurns') {
              reviveShieldClockHasTrapCalls += 1;
              // A hostile Proxy can claim that the inherited clock is absent.
              // The native guard must follow actual descriptors, not this trap.
              return false;
            }
            return Reflect.has(target, key);
          }
        });
      } else if (reviveShieldClockMode === 'proxy_prototype_trap') {
        return new Proxy(unit, {
          getPrototypeOf() {
            reviveShieldClockPrototypeTrapCalls += 1;
            throw new Error('Revive prototype reflection must fail closed');
          }
        });
      } else if (reviveShieldClockMode === 'proxy_prototype_cycle') {
        const cyclicPrototype = new Proxy({}, {
          getPrototypeOf() {
            reviveShieldClockPrototypeTrapCalls += 1;
            return cyclicPrototype;
          }
        });
        return new Proxy(unit, {
          getPrototypeOf() {
            reviveShieldClockPrototypeTrapCalls += 1;
            return cyclicPrototype;
          }
        });
      } else if (reviveShieldClockMode === 'proxy_prototype_depth') {
        let prototype = Object.create(null);
        for (let index = 0; index < 33; index += 1) {
          prototype = Object.create(prototype);
        }
        return new Proxy(unit, {
          getPrototypeOf() {
            reviveShieldClockPrototypeTrapCalls += 1;
            return prototype;
          }
        });
      } else if (reviveShieldClock !== OMIT_REVIVE_SHIELD_CLOCK) {
        unit.reviveShieldTurns = reviveShieldClock;
      }
    }
    if (isActor) {
      unit.skillMarker = 'synthetic_revive_actor';
      // Oath 0/100 supplies the exact R182 5v5 Slash resource scope for
      // the independent sibling canary; Revive itself is R189 no-resource.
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
  reviveShieldClockMode = 'data',
  includeSlash = false
} = {}) {
  const roster = makeRoster({ seed, shieldOverlap, reviveShieldClock, reviveShieldClockMode });
  const manifests = roster.map(unit => provider.actorLoadoutManifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...identity,
    seed,
    skillNames: unit.id === actorId
      ? (includeSlash ? ['Revive', 'Slash'] : ['Revive'])
      : ['Judgment Bash'],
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

function makeDirectNativeResult({
  seed = 51730,
  reviveShieldClock = OMIT_REVIVE_SHIELD_CLOCK,
  reviveShieldClockMode = 'data',
  includeSlash = true
} = {}) {
  const roster = makeRoster({ seed, reviveShieldClock, reviveShieldClockMode });
  const manifests = roster.map(unit => provider.actorLoadoutManifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...identity,
    seed,
    skillNames: unit.id === actorId
      ? (includeSlash ? ['Revive', 'Slash'] : ['Revive'])
      : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R517 roster/loadout assumption; not an authenticated current game loadout or live state'
  }));
  // Bypass the turn-scheduler root factory only for reflection-boundary cases:
  // its initial-state clone necessarily rejects Proxies before the native
  // legal-action provider can snapshot the optional Revive clock.
  const legalActions = provider(roster, actorId, {
    mode: '5v5',
    offlineActorLoadoutManifests: manifests
  });
  return { roster, manifests, legalActions };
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

// A depleted prior Revive shield still owns its recipient-turn clock. Its
// aggregate shield and Revive shield amount are both zero, but the maintained
// reviveUnit() rejects the regrant until that clock expires.
const baselineClockRoot = makeRoot({ seed: 51703, includeSlash: true });
const depletedClockRoot = makeRoot({
  seed: 51703,
  reviveShieldClock: 1,
  includeSlash: true
});
const depletedClockTarget = depletedClockRoot.roster.find(unit => unit.id === 'ally-2');
assert.equal(depletedClockTarget.shield, 0);
assert.equal(depletedClockTarget.reviveShieldAmount, 0);
assert.equal(depletedClockTarget.reviveShieldTurns, 1);
assert.equal(baselineClockRoot.receipt.legalActions.filter(action => action.skill.name === 'Revive').length, 2);
assert.equal(depletedClockRoot.receipt.legalActions.some(action => action.skill.name === 'Revive'), false,
  'an active depleted Revive clock must quarantine the native Revive candidate set');

const nonReviveDispositions = value => (value.skillDispositionReport || value)
  .filter(row => row.skillName !== 'Revive')
  .map(row => ({
    skillName: row.skillName,
    status: row.status,
    reasonCode: row.reasonCode || null,
    unresolvedGates: row.unresolvedGates || []
  }));
assert.deepEqual(
  nonReviveDispositions(depletedClockRoot.receipt),
  nonReviveDispositions(baselineClockRoot.receipt),
  'a Revive-only clock conflict must not change other skills’ independent dispositions'
);
assert.equal(
  depletedClockRoot.receipt.legalActions.some(action => action.skill.name === 'Slash'),
  true,
  'the independent supported Slash sibling remains legal while Revive is quarantined'
);

// A malformed supplied clock cannot silently become an inactive/zero clock.
const malformedClockRoot = makeRoot({
  seed: 51704,
  reviveShieldClock: '1',
  includeSlash: true
});
assert.equal(malformedClockRoot.receipt.legalActions.some(action => action.skill.name === 'Revive'), false,
  'a malformed prior Revive clock must fail closed');
assert.deepEqual(
  nonReviveDispositions(malformedClockRoot.receipt),
  nonReviveDispositions(makeRoot({ seed: 51704, includeSlash: true }).receipt),
  'malformed Revive clock state leaves every non-Revive skill disposition unchanged'
);
assert.equal(malformedClockRoot.receipt.legalActions.some(action => action.skill.name === 'Slash'), true);

// Own and inherited accessors are rejected from descriptor metadata before the
// R517 provider clones/normalizes the roster. Neither getter may execute.
for (const [index, reviveShieldClockMode] of [
  [0, 'own_accessor'],
  [1, 'inherited_accessor']
]) {
  const seed = 51720 + index;
  const baselineAccessorRoot = makeRoot({ seed, includeSlash: true });
  reviveShieldClockGetterCalls = 0;
  const accessorRoot = makeRoot({
    seed,
    reviveShieldClockMode,
    includeSlash: true
  });
  assert.equal(reviveShieldClockGetterCalls, 0,
    reviveShieldClockMode + ': no caller-supplied getter executes');
  assert.equal(accessorRoot.receipt.legalActions.some(action => action.skill.name === 'Revive'), false,
    reviveShieldClockMode + ': Revive is quarantined');
  assert.deepEqual(
    nonReviveDispositions(accessorRoot.receipt),
    nonReviveDispositions(baselineAccessorRoot.receipt),
    reviveShieldClockMode + ': other skill dispositions remain unchanged'
  );
  assert.equal(accessorRoot.receipt.legalActions.some(action => action.skill.name === 'Slash'), true,
    reviveShieldClockMode + ': independently supported Slash remains legal');
}

// An inherited data clock is invalid even when no getter or Proxy has trap
// is involved. It must not be normalized to omission by the roster clone.
{
  const seed = 51722;
  const baseline = makeDirectNativeResult({ seed, includeSlash:true });
  const inheritedData = makeDirectNativeResult({
    seed, reviveShieldClockMode:'inherited_data', includeSlash:true
  });
  const target = inheritedData.roster.find(unit => unit.id === 'ally-2');
  assert.equal(Object.prototype.hasOwnProperty.call(target,'reviveShieldTurns'),false,
    'the invalid clock fixture remains inherited on the source recipient');
  assert.equal(Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(target),'reviveShieldTurns'
  )?.value,1,'the inherited data clock remains present on the source prototype');
  assert.equal(inheritedData.legalActions.some(action => action.skill.name === 'Revive'),false,
    'an inherited data clock quarantines Revive');
  assert.deepEqual(
    nonReviveDispositions(inheritedData.legalActions._nativeDecisionMetadata),
    nonReviveDispositions(baseline.legalActions._nativeDecisionMetadata),
    'an inherited data clock leaves every independent non-Revive disposition unchanged'
  );
  assert.equal(inheritedData.legalActions.some(action => action.skill.name === 'Slash'),true,
    'the independent Slash sibling remains legal with an inherited data clock');
}

// A Proxy descriptor trap that fails only for the optional clock must be
// observed once. The pre-clone snapshot must exclude that key before asking
// for any remaining descriptors, preserving the independent legal sibling.
const proxySeed = 51730;
const proxyBaseline = makeDirectNativeResult({ seed: proxySeed, includeSlash: true });
reviveShieldClockDescriptorTrapCalls = 0;
const proxyClock = makeDirectNativeResult({
  seed: proxySeed,
  reviveShieldClockMode: 'proxy_descriptor_trap',
  includeSlash: true
});
assert.equal(reviveShieldClockDescriptorTrapCalls, 1,
  'a failed clock descriptor is not queried a second time during the safe snapshot');
assert.equal(proxyClock.legalActions.some(action => action.skill.name === 'Revive'), false,
  'a reflection-failing clock descriptor quarantines Revive');
assert.deepEqual(
  nonReviveDispositions(proxyClock.legalActions._nativeDecisionMetadata),
  nonReviveDispositions(proxyBaseline.legalActions._nativeDecisionMetadata),
  'a reflection-failing clock descriptor leaves all non-Revive skill dispositions unchanged'
);
assert.equal(proxyClock.legalActions.some(action => action.skill.name === 'Slash'), true,
  'the independent Slash sibling remains legal when the optional clock descriptor fails');

// A Proxy has trap cannot hide a real inherited clock. The provider walks the
// prototype chain with descriptors only, without invoking the has trap.
const proxyHasSeed = 51731;
const proxyHasBaseline = makeDirectNativeResult({ seed: proxyHasSeed, includeSlash: true });
reviveShieldClockGetterCalls = 0;
reviveShieldClockHasTrapCalls = 0;
const proxyHasClock = makeDirectNativeResult({
  seed: proxyHasSeed,
  reviveShieldClockMode: 'proxy_has_trap',
  includeSlash: true
});
assert.equal(reviveShieldClockHasTrapCalls, 0,
  'Revive clock ancestry inspection must not invoke Proxy has traps');
assert.equal(reviveShieldClockGetterCalls, 0,
  'Revive clock ancestry inspection must not invoke inherited getters');
assert.equal(proxyHasClock.legalActions.some(action => action.skill.name === 'Revive'), false,
  'an inherited clock remains quarantined when a Proxy has trap claims it is absent');
assert.deepEqual(
  nonReviveDispositions(proxyHasClock.legalActions._nativeDecisionMetadata),
  nonReviveDispositions(proxyHasBaseline.legalActions._nativeDecisionMetadata),
  'the hidden inherited clock leaves independent non-Revive skill dispositions unchanged'
);
assert.equal(proxyHasClock.legalActions.some(action => action.skill.name === 'Slash'), true,
  'the independently supported Slash sibling remains legal after the Proxy has trap case');

// Prototype reflection failures, cycles and over-depth chains are all
// invalid optional-clock observations. None may become an omitted/zero clock.
for (const [mode, expectedPrototypeCalls] of [
  ['proxy_prototype_trap', 1],
  ['proxy_prototype_cycle', 2],
  ['proxy_prototype_depth', 1]
]) {
  const seed = 51732;
  const baseline = makeDirectNativeResult({ seed, includeSlash: true });
  reviveShieldClockGetterCalls = 0;
  reviveShieldClockHasTrapCalls = 0;
  reviveShieldClockPrototypeTrapCalls = 0;
  const result = makeDirectNativeResult({
    seed,
    reviveShieldClockMode: mode,
    includeSlash: true
  });
  assert.equal(reviveShieldClockPrototypeTrapCalls, expectedPrototypeCalls,
    mode + ': prototype reflection stops at the expected bounded point');
  assert.equal(reviveShieldClockHasTrapCalls, 0,
    mode + ': no Proxy has trap is needed for inherited-clock inspection');
  assert.equal(reviveShieldClockGetterCalls, 0,
    mode + ': no caller-supplied getter executes');
  assert.equal(result.legalActions.some(action => action.skill.name === 'Revive'), false,
    mode + ': reflection failure, cycle or excessive depth quarantines Revive');
  assert.deepEqual(
    nonReviveDispositions(result.legalActions._nativeDecisionMetadata),
    nonReviveDispositions(baseline.legalActions._nativeDecisionMetadata),
    mode + ': independent non-Revive dispositions remain unchanged'
  );
  assert.equal(result.legalActions.some(action => action.skill.name === 'Slash'), true,
    mode + ': independently supported Slash remains legal'
  );
}

// Explicit zero is distinct from an omitted clock and is accepted by the
// current native contract because it proves there is no active prior clock.
const zeroClockRoot = makeRoot({ seed: 51705, reviveShieldClock: 0 });
assert.deepEqual(
  zeroClockRoot.receipt.legalActions.filter(action => action.skill.name === 'Revive')
    .map(action => action.targetId).sort(),
  ['ally-2', 'ally-3']
);

// Null, negative and fractional clock values are
// malformed; never coerce them into an inactive clock.
for (const [index, reviveShieldClock] of [
  [0, null],
  [1, -1],
  [2, 1.5]
]) {
  const invalidClockRoot = makeRoot({
    seed: 51710 + index,
    reviveShieldClock,
    includeSlash: true
  });
  assert.equal(invalidClockRoot.receipt.legalActions.some(action => action.skill.name === 'Revive'), false);
  assert.equal(invalidClockRoot.receipt.legalActions.some(action => action.skill.name === 'Slash'), true);
}

console.log('R517 Revive sibling audit passed: defeated-target enumeration, missing-sibling, positive-shield-overlap, active-depleted-clock, malformed-clock, explicit-zero, own/inherited accessor, Proxy descriptor-failure and skill-local sibling canaries; Tier 1 only');
