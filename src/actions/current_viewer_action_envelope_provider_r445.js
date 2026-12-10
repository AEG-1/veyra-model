
'use strict';

/**
 * R445 expands the default action-envelope provider from two native support
 * actions to the deterministic canonical attack families and a bounded Heal
 * input contract. Captures do not define costs or combat mechanics here: the
 * skill book and explicit game-rule readiness tables do. Runtime state supplies
 * the actor's actual resource identity/balance and any complete Heal modifier.
 */
const R443 = __require('src/actions/current_viewer_action_envelope_provider_r443.js');
const Shared = __require('src/actions/current_viewer_action_envelope_shared_r445.js');
const { getSkill, classesForSkill, skillBook } = __require('src/core/skill_rules.js');
const R182 = __require('data/nonultimate_advanced_resource_readiness_rules_research182.json');
const R188 = __require('data/nonultimate_advanced_resource_readiness_rules_research188.json');
const R190 = __require('data/nonultimate_advanced_resource_readiness_rules_research190.json');
const { readAdvancedResource } = __require('src/core/advanced_resource.js');

const SCHEMA = 'veyra.current_viewer_native_action_envelope_provider.r447.v1';
const FULL_METER_ULTIMATES = new Set([
  'Astral Cataclysm', 'Eclipse Sever', 'Final Sentence', 'Final Wish',
  'Piercing Starshot', 'Ragnarok Cleave', 'Sanctified Verdict', 'Heaven Mercy'
]);
// All remaining conditional class-kit riders use explicit per-skill schemas
// below; this map is reserved for future genuinely unsupported outcomes.
const UNKNOWN_ATTACK_OUTCOMES = Object.freeze({});
const COMMON_TRANSITION = Object.freeze({ gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true });
const FULL_METER_TRANSITION = Object.freeze({ gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true });

function exactActorLedger(actor, context = {}) {
  const inputs = [];
  if (!actor || typeof actor !== 'object' || Array.isArray(actor)) return ['nativeActorState'];
  if (!Number.isSafeInteger(actor.tokens) || actor.tokens < 0) inputs.push('actor.tokens');
  if (!Number.isSafeInteger(actor.tokensMax) || actor.tokensMax <= 0
      || (Number.isSafeInteger(actor.tokens) && actor.tokens > actor.tokensMax)) inputs.push('actor.tokensMax');
  inputs.push(...Shared.exactNumericTokenLedgerSourceIssues(actor, context));
  return inputs;
}

function tokenTransition(actor, cost) {
  return {
    cost,
    gain: 0,
    max: actor.tokensMax,
    costPhase: 'before_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  };
}

function skillCostIsCanonical(skill, canonical) {
  return Number.isSafeInteger(canonical.cost) && canonical.cost >= 0
    && skill.cost === canonical.cost;
}

function isResourceState(actor) {
  if (typeof actor.advancedResourceName !== 'string' || !actor.advancedResourceName.trim()
      || !Number.isSafeInteger(actor.resource) || actor.resource < 0 || actor.resource > 100
      || !Number.isSafeInteger(actor.resourceMax) || actor.resourceMax !== 100) return false;
  // R244 actors carry original wire states alongside their normalized numeric
  // projections. Reuse the Engine's canonical reader so an R182 envelope
  // cannot emit a resource transition from a coercible string/Boolean/array.
  // Simulator actors without browser resource provenance retain the existing
  // in-memory numeric contract enforced by readAdvancedResource().
  try {
    const state = readAdvancedResource(actor);
    return state.value === actor.resource && state.max === actor.resourceMax;
  } catch {
    return false;
  }
}

function judgmentBashScope(args) {
  const { actor, roster, context } = args;
  if (!isResourceState(actor) || actor.advancedResourceName !== 'Oath') return false;
  if (context.mode === 'solo' && Shared.isExactSolo(roster)) {
    return actor.resource === 0 && R188.skills?.['Judgment Bash']?.resourceNames?.includes('Oath') === true;
  }
  if (context.mode === 'team' && Shared.isExactFiveVFive(roster)) {
    const values = R190.scope?.fiveV5PreActionResourceValues || [];
    return values.includes(actor.resource)
      && R190.skills?.['Judgment Bash']?.resourceNames?.includes('Oath') === true;
  }
  return false;
}

function resolveAttackResourceTransition(args, canonical) {
  const { actor, skill, roster, context = {} } = args;
  if (!isResourceState(actor)) return { unresolved: ['actor.advancedResourceName', 'actor.resource', 'actor.resourceMax'] };
  if (FULL_METER_ULTIMATES.has(skill.name)) {
    if (canonical.ultimate !== true || actor.resource !== 100) {
      return { unresolved: ['fullMeterUltimateReadiness'] };
    }
    return { transition: { ...FULL_METER_TRANSITION }, evidence:
      'canonical full-meter ultimate rule: consume 100/100 before the action gain of 25; resulting meter 25' };
  }
  if (skill.name === 'Rampage Howl') {
    if (actor.advancedResourceName !== 'Rage') return { unresolved: ['RampageHowlRageResourceIdentity'] };
    return { transition: { ...FULL_METER_TRANSITION }, evidence:
      'R421 deterministic Rampage Howl rule: Rage is consumed before +25; only captured 0.80/1-action and 0.60/2-action variants are accepted' };
  }
  if (skill.name === 'Judgment Bash') {
    if (!judgmentBashScope(args)) return { unresolved: ['R188R190ExactJudgmentBashModeResourceScope'] };
    return { transition: null, evidence:
      'R188/R190 exact Judgment Bash/Oath readiness scope; no post-action resource transition is inferred' };
  }
  const row = R182.skills?.[skill.name];
  if (!row || !Array.isArray(row.resourceNames) || !row.resourceNames.includes(actor.advancedResourceName)) {
    return { unresolved: ['exactSkillAdvancedResourcePair'] };
  }
  // R182 rows are normalized from selected 5v5 captures. Keep the resource
  // transition in the same explicit mode/roster scope as R507's readiness
  // waiver; a matching skill/resource name alone cannot carry the +25 ledger
  // into solo 1v1 or a malformed/non-5v5 roster.
  if (!['team', '5v5'].includes(context.mode) || !Shared.isExactFiveVFive(roster)) {
    return { unresolved: ['R182ExactFiveVFiveResourceScope'] };
  }
  return { transition: { ...COMMON_TRANSITION }, evidence:
    `R182 exact 5v5 non-ultimate action/resource pair: ${skill.name}/${actor.advancedResourceName}; +25 meter transition with no full-meter consumption` };
}

function buildHealEnvelope(args, binding, canonical) {
  const { actor, skill, context = {} } = args;
  const inputs = exactActorLedger(actor, context);
  if (skill.kind !== 'heal' || canonical.kind !== 'heal') inputs.push('canonicalHealKind');
  if (!actor || !classesForSkill('Heal').includes(actor.class)) inputs.push('canonicalHealClassMembership');
  if (!skillCostIsCanonical(skill, canonical) || canonical.cost !== 5) inputs.push('canonicalHealTokenCost');
  if (!actor || typeof actor.healMultiplier !== 'number' || !Number.isFinite(actor.healMultiplier)
      || actor.healMultiplier <= 0) inputs.push('eventTimeHealMultiplier');
  if (!actor || actor.healMultiplierComplete !== true) inputs.push('healMultiplierCompleteness');
  if (!actor || actor.healMultiplierStage !== 'pre_poison') inputs.push('healMultiplierStagePrePoison');
  if (!actor || typeof actor.healMultiplierEvidence !== 'string' || !actor.healMultiplierEvidence.trim()) {
    inputs.push('healMultiplierSourceEvidence');
  }
  if (inputs.length) return Shared.unresolved(binding, inputs,
    `${SCHEMA}: Heal is emitted only when the native actor already contains a complete, source-backed event-time pre_poison multiplier; no neutral fallback is used`);
  return {
    decisionBinding: structuredClone(binding),
    turnBonus: 1,
    resourceTransition: null,
    tokenTransition: tokenTransition(actor, canonical.cost),
    healMultiplier: actor.healMultiplier,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison',
    evidence: {
      turnBonus: 'native Heal support-action cadence rule: turnBonus=1',
      resourceTransition: 'R189 Heal rule: no advanced-resource transition',
      tokenTransition: 'canonical skill_book.json: Heal costs 5 tokens; capture cost rows are diagnostics only',
      healMultiplier: actor.healMultiplierEvidence.trim()
    }
  };
}

function buildAttackEnvelope(args, binding, canonical) {
  const { actor, skill, roster, targetSpec, context = {} } = args;
  const inputs = exactActorLedger(actor, context);
  if (skill.kind !== 'atk' || canonical.kind !== 'atk') inputs.push('canonicalAttackKind');
  if (!actor || !classesForSkill(skill.name).includes(actor.class)) inputs.push('canonicalClassKitMembership');
  if (!skillCostIsCanonical(skill, canonical)) inputs.push('canonicalSkillTokenCost');
  const riderRow = canonical.riders || {};
  const skillRow = skillBook().skills?.[skill.name] || null;
  if (Shared.hasTokenGainRule(skillRow, riderRow)) inputs.push('unintegratedSkillTokenGainRule');

  if (UNKNOWN_ATTACK_OUTCOMES[skill.name]) inputs.push(...UNKNOWN_ATTACK_OUTCOMES[skill.name]);
  let riderOutcomes;
  if (skill.name === 'Spellbreaker Cut') {
    const outcome = targetSpec?.targetMetadata?.spellbreakerCut;
    const keys = outcome && typeof outcome === 'object' && !Array.isArray(outcome) ? Object.keys(outcome).sort() : [];
    if (keys.join('|') !== 'bonusApplied|evidence' || typeof outcome.bonusApplied !== 'boolean'
        || typeof outcome.evidence !== 'string' || !outcome.evidence.trim()) {
      inputs.push('eventTimeSpellbreakerCutBonusAppliedOutcome');
    } else {
      riderOutcomes = { spellbreakerCut: structuredClone(outcome) };
    }
  }
  if (skill.name === 'Blessed Recovery') {
    const outcome = targetSpec?.targetMetadata?.blessedRecovery;
    const keys = outcome && typeof outcome === 'object' && !Array.isArray(outcome) ? Object.keys(outcome).sort() : [];
    const healRows = Array.isArray(outcome?.recipientHeals) ? outcome.recipientHeals : null;
    const healRowsValid = !!healRows && healRows.length <= 5
      && new Set(healRows.map(row => String(row?.recipientId ?? ''))).size === healRows.length
      && healRows.every(row => row && typeof row === 'object' && !Array.isArray(row)
        && Object.keys(row).sort().join('|') === 'appliedAmount|recipientId'
        && typeof row.recipientId === 'string' && !!row.recipientId.trim()
        && Number.isFinite(row.appliedAmount) && row.appliedAmount > 0);
    const cleanse = outcome?.cleanse;
    const cleanseValid = cleanse === null || (cleanse && typeof cleanse === 'object' && !Array.isArray(cleanse)
      && Object.keys(cleanse).sort().join('|') === 'effectName|recipientId'
      && typeof cleanse.recipientId === 'string' && !!cleanse.recipientId.trim()
      && ['Poison', 'Frostfire', 'Elemental Dominion', 'Death Mark'].includes(cleanse.effectName));
    if (keys.join('|') !== 'cleanse|evidence|recipientHeals' || !cleanseValid || !healRowsValid
        || typeof outcome.evidence !== 'string' || !outcome.evidence.trim()) {
      inputs.push('eventTimeBlessedRecoveryCleanseAndAppliedHealOutcome');
    } else {
      riderOutcomes = { blessedRecovery: structuredClone(outcome) };
    }
  }
  if (skill.name === 'Heaven Mercy') {
    const outcome = targetSpec?.targetMetadata?.heavenMercy;
    const keys = outcome && typeof outcome === 'object' && !Array.isArray(outcome) ? Object.keys(outcome).sort() : [];
    if (keys.join('|') !== 'casterHealApplied|recipientHeals'
        || !Number.isFinite(outcome.casterHealApplied) || outcome.casterHealApplied <= 0
        || !Array.isArray(outcome.recipientHeals)) {
      inputs.push('completeRecipientHealAmounts', 'healMultiplierAndApplicationTiming');
    } else {
      riderOutcomes = { heavenMercy: structuredClone(outcome) };
    }
  }
  if (skill.name === 'Divine Barrier'
      && !((context.mode === 'solo' && Shared.isExactSolo(roster))
        || (context.mode === 'team' && Shared.isExactFiveVFive(roster)))) {
    inputs.push('exactDivineBarrierModeAndRosterShape');
  }
  // Resource readiness is scoped to the exact canonical skill/resource pair.
  // Class membership is checked separately above; do not add class-specific
  // exclusions that are absent from the game rule table.

  const resource = resolveAttackResourceTransition(args, canonical);
  if (resource.unresolved) inputs.push(...resource.unresolved);

  if (skill.name === 'Radiant Guard') {
    // The 30% reduction is a fixed skill rule attributed to the acting Paladin.
    // Optional shield/Sacred Oath grants remain separate explicit event outcomes.
    riderOutcomes = { radiantGuardReduction: { recipientId: String(actor.id), reductionPct: 30 } };
  }
  if (skill.name === 'Aegis Intervention') {
    const recipientIds = targetSpec?.targetMetadata?.aegisRecipientIds;
    if (!Array.isArray(recipientIds) || recipientIds.length < 1 || recipientIds.length > 2
        || recipientIds.some(id => id == null || String(id) === String(actor?.id))) {
      inputs.push('explicitAegisRecipientAlternative');
    } else {
      riderOutcomes = { aegisProtection: { recipientIds: recipientIds.map(String) } };
    }
  }
  if (skill.name === 'Divine Barrier' && context.mode === 'solo' && Shared.isExactSolo(roster)) {
    riderOutcomes = { divineBarrierShield: { recipientId: String(actor.id) } };
  } else if (skill.name === 'Divine Barrier' && context.mode === 'team' && Shared.isExactFiveVFive(roster)) {
    const recipientRows = roster.filter(unit => String(unit.side) === String(actor?.side)
      && unit.slotVacant !== true && unit.alive === true && Number(unit.hp) > 0);
    const recipientIds = recipientRows.map(unit => String(unit.id));
    if (recipientIds.length < 1 || recipientIds.length > 5
        || recipientRows.some(unit => unit.id == null || !String(unit.id).trim())
        || new Set(recipientIds).size !== recipientIds.length
        || !recipientIds.includes(String(actor?.id))) {
      inputs.push('livingSameSideDivineBarrierRecipientSet');
    } else {
      riderOutcomes = { divineBarrierShield: { recipientIds } };
    }
  }

  if (inputs.length) return Shared.unresolved(binding, inputs,
    `${SCHEMA}: the fixed attack base envelope is derived from skill_book and the exact skill/resource rule pair; unresolved conditional riders and mode-specific recipient outcomes remain quarantined`);

  const resourceEvidence = resource.evidence;
  const envelope = {
    decisionBinding: structuredClone(binding),
    turnBonus: 1,
    resourceTransition: resource.transition,
    tokenTransition: tokenTransition(actor, canonical.cost),
    procConfig: [],
    procCatalogComplete: true,
    evidence: {
      turnBonus: 'native owner-turn action cadence rule: attack turnBonus=1',
      resourceTransition: resourceEvidence,
      tokenTransition: `canonical skill_book.json: ${skill.name} costs ${canonical.cost} tokens; capture-cost cohorts are verification metadata only`
    }
  };
  if (riderOutcomes) envelope.riderOutcomes = riderOutcomes;
  return envelope;
}

function createCurrentViewerActionEnvelopeProviderR447() {
  const prior = R443.createCurrentViewerActionEnvelopeProviderR443();
  return function currentViewerActionEnvelopeProviderR447(args = {}) {
    const { actor, skill, context = {} } = args;
    const binding = context.runtimeProviderCallbackBinding;
    if (!binding || binding.callbackKind !== 'actionEnvelopeProvider') {
      throw Object.assign(new Error('R445 action-envelope provider requires the exact engine-created callback binding'), {
        code: 'R445_ACTION_ENVELOPE_CALLBACK_BINDING_MISSING'
      });
    }
    if (!skill) return Shared.unresolved(binding, ['skillDescriptor'], `${SCHEMA}: skill descriptor is required`);
    if (skill.name === 'Heal') return buildHealEnvelope(args, binding, getSkill('Heal'));
    if (skill.kind === 'atk') return buildAttackEnvelope(args, binding, getSkill(skill.name));
    return prior(args);
  };
}

function inspectRuleCoverage() {
  const book = skillBook();
  let totalMemberships = 0;
  let generatedMemberships = 0;
  const unresolved = [];
  for (const [className, names] of Object.entries(book.kits || {})) {
    for (const name of names) {
      const skill = getSkill(name);
      if (skill.kind !== 'atk') continue;
      totalMemberships += 1;
      const isConditional = (className === 'Magic Knight' && name === 'Spellbreaker Cut')
        || (className === 'Saint' && (name === 'Blessed Recovery' || name === 'Heaven Mercy'));
      if (isConditional) continue;
      if (UNKNOWN_ATTACK_OUTCOMES[name] && !(name === 'Divine Barrier' && className === 'Saint')) {
        unresolved.push({ className, skillName: name });
      } else {
        generatedMemberships += 1;
      }
    }
  }
  const conditionalEnvelopeMemberships = Object.freeze([
    Object.freeze({ className: 'Magic Knight', skillName: 'Spellbreaker Cut', requiredEventTimeInput: 'spellbreakerCut.bonusApplied and evidence' }),
    Object.freeze({ className: 'Saint', skillName: 'Blessed Recovery', requiredEventTimeInput: 'blessedRecovery.cleanse, recipientHeals and evidence' }),
    Object.freeze({ className: 'Saint', skillName: 'Heaven Mercy', requiredEventTimeInput: 'heavenMercy.casterHealApplied and recipientHeals' })
  ]);
  const covered = generatedMemberships + conditionalEnvelopeMemberships.length;
  return Object.freeze({ totalAttackClassKitMemberships: totalMemberships,
    generatedEnvelopeMemberships: covered,
    unconditionalEnvelopeMemberships: generatedMemberships,
    conditionalEnvelopeMemberships,
    unresolvedMemberships: Object.freeze(unresolved) });
}

module.exports = Object.freeze({ SCHEMA,
  createCurrentViewerActionEnvelopeProviderR447,
  createCurrentViewerActionEnvelopeProviderR453: createCurrentViewerActionEnvelopeProviderR447,
  inspectRuleCoverage,
  inspectRuleCoverageR453: inspectRuleCoverage
});

