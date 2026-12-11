'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

// R448 is a root-relative modular source helper rather than part of the public
// bundle API. Load the maintained helper; do not duplicate its target logic.
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const { listAegisRecipientSets } = require('../src/actions/aegis_recipient_sets_shared_r448.js');

const sourceContext = Object.freeze({
  currentClientReceipt: 'docs/evidence/current-client/manual-devtools-2026-12-08.json',
  sourceDisposition: 'generic effects[] shape only; no named Aegis protector/recipient/applier ledger or expiry relation',
  implementationBaseline: [
    'src/core/effects.js::applyAegisProtection',
    'src/core/effects.js::advanceAegisProtectionAction',
    'src/core/effects.js::applyAegisInterventionRedirect',
    'src/core/engine.js::advanceApplierAction before applyAegisProtection',
    'src/actions/aegis_recipient_sets_shared_r448.js::listAegisRecipientSets'
  ],
  existingCoverage: 'tests/independent-sibling-audit-aegis-intervention-r524.cjs covers candidate denominators and fail-closed ledgers, not lifecycle transitions or ranking sensitivity',
  evidenceAuthority: 'source code is the current implementation, not proof that the unknown client/server lifecycle is corroborated'
});

// Preserve the actual evidence gap as an unknown, unscored baseline. The
// synthetic fixture below is an explicit simulator input, not a replacement
// value written back into this record.
const unknownBaseline = Object.freeze({
  worldId: 'aegis_intervention_unknown_observed_baseline',
  disposition: 'unresolved',
  evidenceValue: null,
  recipientLedger: null,
  expiryOwner: null,
  duration: null,
  foreignProtectorPolicy: null,
  actionScores: null,
  ranking: null,
  hypothesisOnly: false,
  scoreStatus: 'not_scored_missing_source_owned_lifecycle'
});
assert.equal(unknownBaseline.evidenceValue, null);
assert.equal(unknownBaseline.actionScores, null);
assert.equal(unknownBaseline.ranking, null);

function makeInitialWorld() {
  const protector = api.effects.makeCombatant({
    id: 'protector-a', side: 'ally', class: 'Paladin',
    maxHP: 100, hp: 100, shield: 0, resource: 0, resourceMax: 100
  });
  const recipient = api.effects.makeCombatant({
    id: 'recipient-b', side: 'ally', class: 'Warrior',
    maxHP: 100, hp: 40, shield: 0, resource: 0, resourceMax: 100
  });
  const foreignProtector = api.effects.makeCombatant({
    id: 'protector-c', side: 'ally', class: 'Paladin',
    maxHP: 100, hp: 100, shield: 0, resource: 0, resourceMax: 100
  });
  const enemy = api.effects.makeCombatant({
    id: 'enemy-d', side: 'enemy', class: 'Warrior',
    maxHP: 100, hp: 100, shield: 0, resource: 0, resourceMax: 100
  });
  return { units: [protector, recipient, foreignProtector, enemy] };
}

const initialRoot = makeInitialWorld();
const initialRootSnapshot = structuredClone(initialRoot);
const initialRootJson = JSON.stringify(initialRoot);

function cloneWorld() {
  const units = structuredClone(initialRoot.units);
  const byId = new Map(units.map(unit => [unit.id, unit]));
  return {
    units,
    protector: byId.get('protector-a'),
    recipient: byId.get('recipient-b'),
    foreignProtector: byId.get('protector-c'),
    enemy: byId.get('enemy-d')
  };
}

function activeLink(recipient, protectorId) {
  return recipient.aegisProtections.find(link =>
    link.actionsRemaining > 0 && String(link.protectorId) === String(protectorId)) || null;
}

// Local alternative transform only. The maintained Engine has no recipient-
// owned clock; this function is never imported by production source.
function advanceRecipientOwnedAction(units, recipientId) {
  const recipient = units.find(unit => String(unit.id) === String(recipientId));
  const expired = [];
  for (const link of recipient.aegisProtections) {
    if (link.actionsRemaining > 0) {
      link.actionsRemaining -= 1;
      if (link.actionsRemaining === 0) {
        expired.push({ recipientId: String(recipient.id), protectorId: String(link.protectorId) });
      }
    }
  }
  recipient.aegisProtections = recipient.aegisProtections.filter(link => link.actionsRemaining > 0);
  return expired;
}

function incomingHit(world) {
  const activeLinks = world.recipient.aegisProtections.filter(link => link.actionsRemaining > 0);
  if (activeLinks.length > 1) {
    return {
      kind: 'unresolved_multiple_active_protectors',
      activeProtectorIds: activeLinks.map(link => String(link.protectorId)).sort(),
      result: null
    };
  }
  if (activeLinks.length === 1) {
    const protector = world.units.find(unit => String(unit.id) === String(activeLinks[0].protectorId));
    if (!protector) {
      return {
        kind: 'unresolved_missing_protector_record',
        activeProtectorIds: [String(activeLinks[0].protectorId)],
        result: null
      };
    }
    const result = api.effects.applyAegisInterventionRedirect(
      world.recipient, protector, 60,
      { source: 'hypothesis_only_aegis_incoming_hit' }
    );
    return { kind: 'redirected', protectorId: String(protector.id), result };
  }
  return {
    kind: 'unprotected',
    result: api.effects.applyDamage(world.recipient, 60, {
      source: 'hypothesis_only_aegis_incoming_hit',
      tag: 'recipient_hit'
    })
  };
}

// This is an intentionally simple, non-calibrated local comparator to show
// sensitivity: 100 points for recipient survival, + enemy HP damage, minus
// 0.2 × protector HP loss. It is not a Veyra policy score or qualification metric.
function scoreOutcome(world, enemyDamage, impact) {
  if (impact.result == null) {
    return Object.freeze({
      recipientAlive: null,
      recipientHpAfter: world.recipient.hp,
      protectorHpAfter: null,
      protectorHpLossTotal: null,
      enemyHpDamage: enemyDamage,
      impact: impact.kind,
      score: null
    });
  }
  const protectorHpLossTotal = ['protector-a', 'protector-c'].reduce((sum, id) => {
    const initial = initialRoot.units.find(unit => unit.id === id);
    const current = world.units.find(unit => unit.id === id);
    return sum + (initial.hp - current.hp);
  }, 0);
  return Object.freeze({
    recipientAlive: world.recipient.alive,
    recipientHpAfter: world.recipient.hp,
    protectorHpAfter: world.protector.hp,
    protectorHpLossTotal,
    enemyHpDamage: enemyDamage,
    impact: impact.kind,
    score: (world.recipient.alive ? 100 : 0) + enemyDamage - protectorHpLossTotal * 0.2
  });
}

function evaluateAttackCandidate() {
  const world = cloneWorld();
  const attack = api.effects.applyDamage(world.enemy, 35, {
    source: 'hypothesis_only_attack_candidate',
    tag: 'attack_enemy'
  });
  // The same future incoming hit is evaluated in every world.
  const impact = incomingHit(world, null);
  return scoreOutcome(world, attack.dealt, impact);
}

function evaluateProtectionCandidate({ expiryClock, duration, nextActor }) {
  const world = cloneWorld();
  api.effects.applyAegisProtection(world.recipient, world.protector, {
    sacredOathExtended: duration === 2
  });

  // The Engine finalizes the casting action before it adds the new Aegis link.
  // Therefore this event is the following owner action, not the cast itself.
  if (nextActor === 'protector' && expiryClock === 'protector_action') {
    api.effects.advanceAegisProtectionAction(world.units, world.protector.id);
  } else if (nextActor === 'recipient' && expiryClock === 'recipient_action') {
    advanceRecipientOwnedAction(world.units, world.recipient.id);
  }

  const impact = incomingHit(world, world.protector.id);
  return scoreOutcome(world, 0, impact);
}

function rank(actions) {
  return actions.slice().sort((left, right) =>
    right.score - left.score || left.actionId.localeCompare(right.actionId));
}

function compareClockWorld(worldId, expiryClock) {
  const protect = evaluateProtectionCandidate({
    expiryClock, duration: 1, nextActor: 'recipient'
  });
  const attack = evaluateAttackCandidate();
  const scores = [
    { actionId: 'protect_recipient', ...protect },
    { actionId: 'attack_enemy', ...attack }
  ];
  return Object.freeze({
    worldId,
    hypothesisOnly: true,
    disposition: worldId === 'implementation_protector_clock'
      ? 'simulator_assumption_current_code_baseline'
      : 'inferred_hypothesis',
    expiryClock,
    duration: 1,
    interveningActor: 'recipient',
    actionScores: scores,
    ranking: rank(scores).map(row => row.actionId),
    sourceContext
  });
}

function compareDurationWorld(worldId, duration) {
  const protect = evaluateProtectionCandidate({
    expiryClock: 'protector_action', duration, nextActor: 'protector'
  });
  const attack = evaluateAttackCandidate();
  const scores = [
    { actionId: 'protect_recipient', ...protect },
    { actionId: 'attack_enemy', ...attack }
  ];
  return Object.freeze({
    worldId,
    hypothesisOnly: true,
    disposition: 'inferred_hypothesis',
    expiryClock: 'protector_action',
    duration,
    interveningActor: 'protector_next_action',
    actionScores: scores,
    ranking: rank(scores).map(row => row.actionId),
    sourceContext
  });
}

const clockWorlds = [
  compareClockWorld('implementation_protector_clock', 'protector_action'),
  compareClockWorld('recipient_clock_alternative', 'recipient_action')
];
assert.deepEqual(clockWorlds[0].ranking, ['protect_recipient', 'attack_enemy']);
assert.deepEqual(clockWorlds[1].ranking, ['attack_enemy', 'protect_recipient']);
assert.equal(clockWorlds[0].actionScores[0].recipientAlive, true);
assert.equal(clockWorlds[1].actionScores[0].recipientAlive, false);

const durationWorlds = [
  compareDurationWorld('single_action_duration', 1),
  compareDurationWorld('extended_two_action_duration', 2)
];
assert.deepEqual(durationWorlds[0].ranking, ['attack_enemy', 'protect_recipient']);
assert.deepEqual(durationWorlds[1].ranking, ['protect_recipient', 'attack_enemy']);
assert.equal(durationWorlds[0].actionScores[0].recipientAlive, false);
assert.equal(durationWorlds[1].actionScores[0].recipientAlive, true);

// A current foreign active protector blocks a new different protector in the
// maintained helper. Alternative replace/coexist transforms are local research
// operations, never a call path from the live provider or combat Engine.
function makeForeignLinkWorld() {
  const world = cloneWorld();
  api.effects.applyAegisProtection(world.recipient, world.foreignProtector, {
    sacredOathExtended: false
  });
  return world;
}

function recipientEligibleFor(world, actor) {
  return listAegisRecipientSets(world.units, actor)
    .some(recipientSet => recipientSet.includes(world.recipient.id));
}

function linkFor(protectorId) {
  return {
    protectorId: String(protectorId),
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  };
}

function evaluateForeignAttack() {
  const world = makeForeignLinkWorld();
  const attack = api.effects.applyDamage(world.enemy, 35, {
    source: 'hypothesis_only_attack_candidate',
    tag: 'attack_enemy'
  });
  // This is protector A's action. The existing B-owned link does not tick;
  // only an action by its own protector advances that link's clock.
  const impact = incomingHit(world);
  return scoreOutcome(world, attack.dealt, impact);
}

function evaluateForeignReplacementProtection() {
  const world = makeForeignLinkWorld();
  // Local replacement hypothesis: an A cast replaces the active B link.
  // As in the production ordering, the cast's new link is added after A's
  // action-end finalizer, so it is not consumed by the cast itself.
  world.recipient.aegisProtections = [linkFor(world.protector.id)];
  api.effects.validateAegisProtectionState(world.recipient);
  const impact = incomingHit(world);
  return scoreOutcome(world, 0, impact);
}

function foreignPolicyWorld(policy) {
  const world = makeForeignLinkWorld();
  let sourceDisposition = null;
  if (policy === 'reject') {
    const prior = structuredClone(world.recipient.aegisProtections);
    assert.throws(
      () => api.effects.applyAegisProtection(world.recipient, world.protector, {
        sacredOathExtended: false
      }),
      error => error?.code === 'STRATEGY_AEGIS_MULTIPLE_PROTECTORS_UNRESOLVED'
    );
    assert.deepEqual(world.recipient.aegisProtections, prior,
      'the current source baseline rejects replacement without mutating the foreign link');
    sourceDisposition = 'current_helper_rejects_active_foreign_protector';
  } else if (policy === 'replace') {
    world.recipient.aegisProtections = [linkFor(world.protector.id)];
    api.effects.validateAegisProtectionState(world.recipient);
    sourceDisposition = 'local_hypothesis_replaces_foreign_link';
  } else if (policy === 'coexist') {
    world.recipient.aegisProtections.push(linkFor(world.protector.id));
    api.effects.validateAegisProtectionState(world.recipient);
    sourceDisposition = 'local_hypothesis_appends_distinct_protector_link';
  } else {
    throw new TypeError('Unknown foreign-protector hypothesis');
  }

  const protectorATargetable = recipientEligibleFor(world, world.protector);
  const protectorBTargetable = recipientEligibleFor(world, world.foreignProtector);
  const availableActionIds = ['attack_enemy'];
  const actionScores = policy === 'coexist' ? null
    : [{ actionId: 'attack_enemy', ...evaluateForeignAttack() }];
  if (protectorATargetable && policy === 'replace') {
    availableActionIds.push('protect_recipient');
    actionScores.push({
      actionId: 'protect_recipient',
      ...evaluateForeignReplacementProtection()
    });
  }
  // Coexistence is structurally valid but leaves two active protectors. The
  // R448 target set rejects the recipient for both actors, and this local
  // experiment has no corroborated rule to choose which protector receives
  // redirected damage; do not manufacture a ranking for that world.
  const ranked = actionScores ? rank(actionScores) : null;
  return Object.freeze({
    worldId: 'foreign_protector_' + policy,
    hypothesisOnly: true,
    disposition: policy === 'reject' ? 'simulator_assumption_current_code_baseline' : 'inferred_hypothesis',
    sourceDisposition,
    recipientLinks: world.recipient.aegisProtections.map(link => ({
      protectorId: link.protectorId,
      actionsRemaining: link.actionsRemaining
    })),
    protectorATargetable,
    protectorBTargetable,
    availableActionIds,
    actionScores,
    ranking: ranked ? ranked.map(row => row.actionId) : null,
    scoreStatus: policy === 'coexist'
      ? 'not_scored_ambiguous_redirect_owner_and_no_r448_recipient'
      : 'scored_local_comparator',
    unresolvedIncomingImpact: policy === 'coexist' ? incomingHit(world).kind : null,
    sourceContext
  });
}

const foreignWorlds = [
  foreignPolicyWorld('reject'),
  foreignPolicyWorld('replace'),
  foreignPolicyWorld('coexist')
];
const foreignByPolicy = Object.fromEntries(foreignWorlds.map(world => [
  world.worldId.slice('foreign_protector_'.length), world
]));
assert.equal(foreignByPolicy.reject.protectorATargetable, false);
assert.equal(foreignByPolicy.reject.protectorBTargetable, true);
assert.deepEqual(foreignByPolicy.reject.ranking, ['attack_enemy']);
assert.equal(foreignByPolicy.replace.protectorATargetable, true);
assert.equal(foreignByPolicy.replace.protectorBTargetable, false);
assert.deepEqual(foreignByPolicy.replace.availableActionIds, ['attack_enemy', 'protect_recipient']);
assert.deepEqual(foreignByPolicy.replace.ranking, ['attack_enemy', 'protect_recipient']);
assert.equal(foreignByPolicy.replace.actionScores[0].impact, 'redirected');
assert.equal(foreignByPolicy.coexist.protectorATargetable, false);
assert.equal(foreignByPolicy.coexist.protectorBTargetable, false);
assert.equal(foreignByPolicy.coexist.recipientLinks.length, 2);
assert.equal(foreignByPolicy.coexist.actionScores, null);
assert.equal(foreignByPolicy.coexist.ranking, null);
assert.equal(foreignByPolicy.coexist.unresolvedIncomingImpact, 'unresolved_multiple_active_protectors');
assert.equal(foreignByPolicy.coexist.scoreStatus, 'not_scored_ambiguous_redirect_owner_and_no_r448_recipient');

// Every alternative starts from a fresh clone of the same synthetic root;
// none writes a simulated ledger back into the root or the unknown baseline.
assert.equal(JSON.stringify(initialRoot), initialRootJson);
assert.deepEqual(initialRoot, initialRootSnapshot);
assert.equal(unknownBaseline.recipientLedger, null);
assert.equal(unknownBaseline.expiryOwner, null);
assert.equal(unknownBaseline.duration, null);
assert.equal(unknownBaseline.foreignProtectorPolicy, null);
assert.equal(unknownBaseline.actionScores, null);
assert.equal(unknownBaseline.ranking, null);
for (const world of [...clockWorlds, ...durationWorlds, ...foreignWorlds]) {
  assert.equal(world.hypothesisOnly, true);
  assert.equal(world.probability, undefined,
    'scenario counts are never converted into hypothesis probabilities');
  assert.equal(world.liveEligible, undefined);
  assert.equal(world.trainingEligible, undefined);
}

// The source-backed R423 disposition remains fail-closed: this experiment does
// not change a live current-viewer target or transport provider.
const report = {
  schema: 'veyra.aegis_intervention.lifecycle_hypothesis_sensitivity.v1',
  scenarioId: 'aegis-protector-recipient-clocks-duration-foreign-protector',
  baseline: unknownBaseline,
  expiryClockWorlds: clockWorlds,
  durationWorlds,
  foreignProtectorWorlds: foreignWorlds,
  comparator: 'synthetic survival-priority score: 100 per surviving protected recipient + enemy HP damage - 0.2 × protector HP loss; illustrative only, not calibrated',
  invariant: 'each alternative begins from a fresh clone; unknown evidence baseline and initial synthetic root remain unchanged',
  qualification: 'hypothesis_only_not_eligible_for_live_candidates_R509_training_WPR_or_qualification',
  probabilities: null,
  sourceContext,
  unmodeledAlternatives: [
    'actual server target-selection and recipient-identity binding',
    'same-turn multiple Aegis casts and cast/action ordering beyond the maintained Engine path',
    'the full client/server meaning of Sacred Oath extension',
    'death/Revive cleanup and whether links survive across match or summon transitions',
    'redirect interaction with simultaneous lethal, shields, piercing and other modifiers'
  ]
};

console.log('Aegis Intervention lifecycle hypothesis sensitivity passed:');
console.log(JSON.stringify(report, null, 2));
