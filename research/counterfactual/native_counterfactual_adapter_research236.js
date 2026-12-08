
'use strict';

/**
 * Conservative bridge from the per-skill native legal-action catalog into the
 * deliberately narrower Research.173 paired counterfactual runner.
 *
 * This adapter does not authenticate the native providers. It only binds the
 * runner input to one fresh Research.233 decision inventory and refuses any
 * per-skill target or candidate mismatch that cannot be represented by the
 * runner's shared attack-target cross product.
 */
const crypto = __nativeRequire("node:crypto");
const {
  validateActionSet,
  listCatalogAttackSkills,
  listCatalogNativeActionSkills
} = __require("src/strategy/strategic_counterfactual_runner_research173.js");
const { getSkill } = __require("src/core/skill_rules.js");
const { validateAegisProtectionState, resolveCombatClass } = __require("src/core/effects.js");
const { readAdvancedResource } = __require("src/core/advanced_resource.js");

const ADAPTER_VERSION = 'research236_native_runebound_counterfactual_adapter_v1';
const RUNNER_UNSUPPORTED_ATTACKS = new Set([
  'Divine Barrier', 'Radiant Guard'
]);
const RUNNER_SUPPORTED_NATIVE_ACTIONS = new Set(['Revive', 'Sanctified Breach']);

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function sha256(value) {
  return crypto.createHash('sha256').update(typeof value === 'string' ? value : stableJson(value)).digest('hex');
}

function skillNameOf(action) {
  return typeof action?.skill === 'string' ? action.skill : action?.skill?.name;
}

function evidenceText(prefix, value) {
  return `${prefix}: ${stableJson(value)}`;
}

const { aegisRecipientSetKey, listAegisRecipientSets } = __require('src/actions/aegis_recipient_sets_shared_r448.js');

function normalizeAegisAction(action, skillName, actor, expectedRecipientSets) {
  const outcomes = action.riderOutcomes;
  const aegis = outcomes && typeof outcomes === 'object' && !Array.isArray(outcomes)
    ? outcomes.aegisProtection : null;
  const recipientIds = aegis && Array.isArray(aegis.recipientIds)
    ? aegis.recipientIds.map(String).sort() : [];
  if (skillName !== 'Aegis Intervention' || actor.class !== 'Paladin'
      || !outcomes || typeof outcomes !== 'object' || Array.isArray(outcomes)
      || Object.keys(outcomes).some(key => !['aegisProtection', 'sacredOathShield'].includes(key))
      || !aegis || typeof aegis !== 'object' || Array.isArray(aegis)
      || Object.keys(aegis).sort().join('|') !== 'recipientIds'
      || recipientIds.length < 1 || recipientIds.length > 2
      || new Set(recipientIds).size !== recipientIds.length
      || !expectedRecipientSets.some(ids => aegisRecipientSetKey(ids) === aegisRecipientSetKey(recipientIds))) {
    fail('COUNTERFACTUAL_NATIVE_AEGIS_RECIPIENT_SET_INVALID',
      'Aegis action must carry one complete currently eligible recipient set');
  }
  if (outcomes.sacredOathShield != null) {
    const oath = outcomes.sacredOathShield;
    if (!oath || typeof oath !== 'object' || Array.isArray(oath)
        || Object.keys(oath).sort().join('|') !== 'recipientId'
        || String(oath.recipientId) !== String(actor.id)) {
      fail('COUNTERFACTUAL_NATIVE_AEGIS_OATH_CO_GRANT_INVALID',
        'Aegis Sacred Oath co-grant must identify the Paladin actor exactly');
    }
  }
  return recipientIds;
}

function normalizeCoverage(coverage, skillName) {
  if (!coverage || typeof coverage !== 'object'
      || !Array.isArray(coverage.evaluatedUnitIds)
      || !Array.isArray(coverage.eligibleUnitIds)
      || !Array.isArray(coverage.excludedUnits)) {
    fail('COUNTERFACTUAL_NATIVE_TARGET_COVERAGE_MISSING',
      `${skillName} has no complete native per-skill target coverage`);
  }
  const evaluated = coverage.evaluatedUnitIds.map(String).sort();
  const eligible = coverage.eligibleUnitIds.map(String).sort();
  const excluded = coverage.excludedUnits.map(row => ({
    unitId: String(row?.unitId ?? ''),
    reason: String(row?.reason ?? ''),
    evidence: String(row?.evidence ?? '')
  })).sort((a, b) => a.unitId.localeCompare(b.unitId));
  if (new Set(evaluated).size !== evaluated.length || new Set(eligible).size !== eligible.length
      || new Set(excluded.map(row => row.unitId)).size !== excluded.length
      || eligible.some(id => !evaluated.includes(id))
      || excluded.some(row => !row.unitId || !row.reason || !row.evidence)) {
    fail('COUNTERFACTUAL_NATIVE_TARGET_COVERAGE_INVALID',
      `${skillName} native target coverage contains duplicates, unknown IDs or empty exclusion evidence`);
  }
  const partition = [...eligible, ...excluded.map(row => row.unitId)].sort();
  if (partition.join('|') !== evaluated.join('|')) {
    fail('COUNTERFACTUAL_NATIVE_TARGET_COVERAGE_PARTITION_INVALID',
      `${skillName} native target coverage does not partition its evaluated roster`);
  }
  return { evaluatedUnitIds: evaluated, eligibleUnitIds: eligible, excludedUnits: excluded };
}

function toRunnerAction(decisionBinding, action, explicitSkillName = null) {
  const skillName = explicitSkillName || skillNameOf(action);
  const skill = getSkill(skillName);
  const normalized = {
    ...structuredClone(action),
    actionId: canonicalActionId(decisionBinding, action),
    skill: skillName
  };
  if (skill.cost === 0) {
    // R173's canonical token contract is intentionally strict: zero-cost
    // actions carry no token ledger at all, even though the native envelope
    // retains an explicit zero-cost readiness record for its own validation.
    delete normalized.tokenTransition;
    delete normalized.tokenTransitionEvidence;
  } else {
    const tokenEvidence = action.tokenTransitionEvidence
      || action.legalityEvidence?.tokenTransition
      || action.evidence?.tokenTransition;
    if (typeof tokenEvidence !== 'string' || !tokenEvidence.trim()) {
      fail('COUNTERFACTUAL_NATIVE_TOKEN_EVIDENCE_MISSING',
        `${skillName} positive-cost native action has no transferable token-ledger evidence`);
    }
    normalized.tokenTransitionEvidence = tokenEvidence;
  }
  return normalized;
}

function coveragePartitionSignature(coverage) {
  return {
    evaluatedUnitIds: coverage.evaluatedUnitIds,
    eligibleUnitIds: coverage.eligibleUnitIds,
    excludedUnits: coverage.excludedUnits.map(row => ({ unitId: row.unitId, reason: row.reason }))
  };
}

function canonicalActionId(decisionBinding, action) {
  const material = structuredClone(action);
  delete material.actionId;
  material.skill = skillNameOf(action);
  return `r236:${sha256({
    adapterVersion: ADAPTER_VERSION,
    decisionKey: decisionBinding.decisionKey,
    decisionStateSha256: decisionBinding.decisionStateSha256,
    action: material
  }).slice(0, 40)}`;
}

function classifyDisposition(report, classKitNames, actualActions, decisionBinding) {
  if (!Array.isArray(report)) {
    fail('COUNTERFACTUAL_NATIVE_SKILL_DISPOSITION_MISSING',
      'native action provider did not expose its complete skill disposition report');
  }
  const byName = new Map();
  for (const row of report) {
    if (!row || typeof row.skillName !== 'string' || byName.has(row.skillName)) {
      fail('COUNTERFACTUAL_NATIVE_SKILL_DISPOSITION_INVALID',
        'native skill disposition report contains a malformed or duplicate skill entry');
    }
    byName.set(row.skillName, row);
  }
  if (byName.size !== classKitNames.length || classKitNames.some(name => !byName.has(name))) {
    fail('COUNTERFACTUAL_NATIVE_SKILL_DISPOSITION_INCOMPLETE',
      'native skill disposition report must account for every class-kit skill exactly once', {
        expectedSkillNames: classKitNames.slice().sort(),
        reportedSkillNames: [...byName.keys()].sort()
      });
  }
  const actionsBySkill = new Map();
  for (const action of actualActions) {
    const name = skillNameOf(action);
    if (!byName.has(name)) {
      fail('COUNTERFACTUAL_NATIVE_ACTION_OUTSIDE_CLASS_KIT',
        `native action ${String(name)} is outside the decision's reported class kit`);
    }
    if (!actionsBySkill.has(name)) actionsBySkill.set(name, []);
    actionsBySkill.get(name).push(action);
  }
  for (const [name, row] of byName) {
    if (!['excluded', 'legal_candidates', 'partial_candidates'].includes(row.status)) {
      fail('COUNTERFACTUAL_NATIVE_SKILL_DISPOSITION_UNRESOLVED',
        `native disposition for ${name} is ${String(row.status)}`);
    }
    const count = (actionsBySkill.get(name) || []).length;
    if (row.status === 'excluded' && count !== 0) {
      fail('COUNTERFACTUAL_NATIVE_SKILL_DISPOSITION_ACTION_MISMATCH',
        `${name} is reported excluded but native actions were emitted`, { skillName: name, actualActionCount: count });
    }
    if (row.status === 'partial_candidates') {
      fail('COUNTERFACTUAL_NATIVE_PARTIAL_CANDIDATE_SET',
        `${name} produced only a partial native candidate set; refusing counterfactual adaptation`, {
          skillName: name, disposition: row
        });
    }
    if (row.status === 'legal_candidates' && count !== row.legalActionCount) {
      fail('COUNTERFACTUAL_NATIVE_SKILL_DISPOSITION_ACTION_MISMATCH',
        `${name} disposition count does not match the emitted native action count`, {
          skillName: name, expectedActionCount: row.legalActionCount, actualActionCount: count
        });
    }
  }
  if (decisionBinding && byName.size !== classKitNames.length) {
    fail('COUNTERFACTUAL_NATIVE_DECISION_DISPOSITION_MISMATCH', 'decision binding does not cover the full class kit');
  }
  return { byName, actionsBySkill };
}

function buildCounterfactualActionSet(nativeActions) {
  if (typeof nativeActions !== 'function') throw new TypeError('nativeLegalActionsProvider must be a function');
  return function nativeCounterfactualLegalActionsProvider(currentRoster, currentActorId, context = {}) {
    const generated = nativeActions(currentRoster, currentActorId, context);
    if (!Array.isArray(generated)) {
      fail('COUNTERFACTUAL_NATIVE_PROVIDER_RESULT_INVALID', 'native legal action provider must return an array');
    }
    const metadata = generated._nativeDecisionMetadata;
    if (!metadata || String(metadata.actorId) !== String(currentActorId)) {
      fail('COUNTERFACTUAL_NATIVE_DECISION_METADATA_MISSING',
        'native legal action array is missing metadata for the current actor');
    }
    const binding = metadata.decisionBinding;
    if (!binding || typeof binding.decisionKey !== 'string' || !binding.decisionKey
        || !/^[a-f0-9]{64}$/i.test(binding.decisionStateSha256 || '')
        || typeof binding.providerId !== 'string' || !binding.providerId
        || !/^[a-f0-9]{64}$/i.test(binding.providerConfigSha256 || '')
        || metadata.runtimeInventory?.mode !== 'decision_bound_runtime_inventory') {
      fail('COUNTERFACTUAL_NATIVE_DECISION_NOT_REFRESHED',
        'counterfactual adaptation requires the R233 decision-refreshed runtime inventory binding');
    }
    if (String(metadata.decisionKey) !== binding.decisionKey) {
      fail('COUNTERFACTUAL_NATIVE_DECISION_KEY_MISMATCH',
        'native action metadata and decision binding carry different decision keys');
    }
    const actor = currentRoster.find(unit => unit && String(unit.id) === String(currentActorId));
    if (!actor) fail('COUNTERFACTUAL_NATIVE_ACTOR_MISSING', `actor ${currentActorId} is missing from roster`);

    const declaredAttacks = listCatalogAttackSkills(actor.class);
    const declaredNative = listCatalogNativeActionSkills(actor.class);
    const fullKit = [...declaredAttacks, ...declaredNative].sort();
    const { byName, actionsBySkill } = classifyDisposition(
      metadata.skillDispositionReport, fullKit, generated, binding
    );

    const selectedAttackNames = [];
    const excludedSkills = [];
    const selectedNativeNames = [];
    const excludedNativeActions = [];
    const attackCoverage = [];
    const actions = [];

    for (const skillName of declaredAttacks) {
      const row = byName.get(skillName);
      const nativeForSkill = actionsBySkill.get(skillName) || [];
      if (skillName === 'Runebound Slash' && row.status === 'legal_candidates'
          && resolveCombatClass(actor) === 'Magic Knight'
          && (actor.advanced_resource_name ?? actor.advancedResourceName) === 'Runic Energy') {
        const resource = readAdvancedResource(actor);
        if (resource.value >= resource.max) {
          fail('COUNTERFACTUAL_NATIVE_RUNEBOUND_RUNIC_COGRANT_UNSUPPORTED',
            'Runebound Slash at full Runic Energy activates the composite Runic/skill shield co-grant, which is outside the isolated R236 resolver; refusing to silently rank the isolated action instead', {
              skillName, actorId: String(actor.id), resourceValue: resource.value, resourceMax: resource.max,
              disposition: row
            });
        }
      }
      if (RUNNER_UNSUPPORTED_ATTACKS.has(skillName)) {
        if (row.status === 'legal_candidates') {
          fail('COUNTERFACTUAL_NATIVE_ACTION_OUTSIDE_RUNNER_SCOPE',
            `${skillName} is currently native-legal but has no R173 outcome/layer resolver; refusing to omit it from the action set`, {
              skillName, disposition: row
            });
        }
        excludedSkills.push({
          skillName,
          reason: row.reason || row.reasonCode || 'native_provider_excluded_outside_runner_scope',
          evidence: evidenceText('native skill disposition; not currently legal', row)
        });
        continue;
      }
      if (row.status === 'excluded') {
        excludedSkills.push({
          skillName,
          reason: row.reason || row.reasonCode || 'native_provider_excluded_skill',
          evidence: evidenceText('native skill disposition', row)
        });
        continue;
      }
      const coverage = normalizeCoverage(row.targetCoverage, skillName);
      if (skillName === 'Aegis Intervention') {
        const recipientSets = listAegisRecipientSets(currentRoster, actor);
        if (!recipientSets.length) {
          fail('COUNTERFACTUAL_NATIVE_AEGIS_NO_RECIPIENTS',
            'Aegis is marked legal but no currently eligible recipient set exists');
        }
        const expectedCount = coverage.eligibleUnitIds.length * recipientSets.length;
        if (nativeForSkill.length !== expectedCount || nativeForSkill.length !== row.legalActionCount) {
          fail('COUNTERFACTUAL_NATIVE_AEGIS_CANDIDATE_COUNT_MISMATCH',
            'Aegis candidates must cover every eligible opponent and every legal one/two-recipient set exactly once', {
              nativeActionCount: nativeForSkill.length, expectedActionCount: expectedCount,
              legalActionCount: row.legalActionCount, eligibleTargetCount: coverage.eligibleUnitIds.length,
              recipientSetCount: recipientSets.length
            });
        }
        const expectedRecipientKeys = new Set(recipientSets.map(aegisRecipientSetKey));
        const seenPairs = new Set();
        const seenTargets = [];
        for (const action of nativeForSkill) {
          if (action.targetId == null || (Array.isArray(action.targetIds) && action.targetIds.length)
              || (action.targetCount != null && action.targetCount !== 1)) {
            fail('COUNTERFACTUAL_NATIVE_AEGIS_TARGET_SHAPE_UNSUPPORTED',
              'Aegis activation must remain one opponent target per counterfactual action');
          }
          const targetId = String(action.targetId);
          if (!coverage.eligibleUnitIds.includes(targetId)) {
            fail('COUNTERFACTUAL_NATIVE_AEGIS_TARGET_OUTSIDE_COVERAGE',
              `Aegis action target ${targetId} is outside its native eligible-target coverage`);
          }
          const recipientIds = normalizeAegisAction(action, skillName, actor, recipientSets);
          const recipientKey = aegisRecipientSetKey(recipientIds);
          if (!expectedRecipientKeys.has(recipientKey)) {
            fail('COUNTERFACTUAL_NATIVE_AEGIS_RECIPIENT_SET_OUTSIDE_COVERAGE',
              'Aegis action contains a recipient set outside the exhaustive recipient partition');
          }
          const pairKey = `${targetId}\u0000${recipientKey}`;
          if (seenPairs.has(pairKey)) {
            fail('COUNTERFACTUAL_NATIVE_AEGIS_DUPLICATE_PAIR',
              'Aegis emitted a duplicate opponent-target/recipient-set alternative');
          }
          seenPairs.add(pairKey);
          seenTargets.push(targetId);
          actions.push({
            ...toRunnerAction(binding, action, skillName),
            targetId,
            targetIds: []
          });
        }
        const expectedPairs = new Set();
        for (const targetId of coverage.eligibleUnitIds) {
          for (const recipientSet of recipientSets) {
            expectedPairs.add(`${targetId}\u0000${aegisRecipientSetKey(recipientSet)}`);
          }
        }
        if (seenPairs.size !== expectedPairs.size
            || [...expectedPairs].some(key => !seenPairs.has(key))) {
          fail('COUNTERFACTUAL_NATIVE_AEGIS_COVERAGE_INCOMPLETE',
            'Aegis action set is missing one or more opponent-target/recipient-set alternatives');
        }
        const distinctTargets = [...new Set(seenTargets)].sort();
        if (distinctTargets.join('|') !== coverage.eligibleUnitIds.join('|')) {
          fail('COUNTERFACTUAL_NATIVE_AEGIS_TARGET_SET_MISMATCH',
            'Aegis alternatives do not cover the exact native eligible-target set');
        }
      } else {
        if (nativeForSkill.length !== coverage.eligibleUnitIds.length) {
          fail('COUNTERFACTUAL_NATIVE_SKILL_TARGET_COUNT_MISMATCH',
            `${skillName} did not generate exactly one native action per eligible target`, {
              skillName, nativeActionCount: nativeForSkill.length, eligibleTargetCount: coverage.eligibleUnitIds.length
            });
        }
        const nativeTargets = [];
        for (const action of nativeForSkill) {
          if (action.targetId == null || (Array.isArray(action.targetIds) && action.targetIds.length)
              || (action.targetCount != null && action.targetCount !== 1)) {
            fail('COUNTERFACTUAL_NATIVE_ACTION_SHAPE_UNSUPPORTED',
              `${skillName} action cannot be represented as one action per shared R173 target`, {
                skillName, targetId: action.targetId ?? null, targetIds: action.targetIds ?? null, targetCount: action.targetCount ?? null
              });
          }
          nativeTargets.push(String(action.targetId));
          actions.push({
            ...toRunnerAction(binding, action, skillName),
            targetId: String(action.targetId),
            targetIds: []
          });
        }
        nativeTargets.sort();
        if (nativeTargets.join('|') !== coverage.eligibleUnitIds.join('|')) {
          fail('COUNTERFACTUAL_NATIVE_SKILL_TARGET_SET_MISMATCH',
            `${skillName} emitted targets that differ from its native eligible target coverage`, {
              skillName, emittedTargetIds: nativeTargets, eligibleTargetIds: coverage.eligibleUnitIds
            });
        }
      }
      selectedAttackNames.push(skillName);
      attackCoverage.push({ skillName, coverage });
    }

    for (const skillName of declaredNative) {
      const row = byName.get(skillName);
      const nativeForSkill = actionsBySkill.get(skillName) || [];
      if (row.status === 'excluded') {
        excludedNativeActions.push({
          skillName,
          reason: row.reason || row.reasonCode || 'native_provider_excluded_action',
          evidence: evidenceText('native action disposition', row)
        });
        continue;
      }
      if (!RUNNER_SUPPORTED_NATIVE_ACTIONS.has(skillName)) {
        if (row.status === 'legal_candidates') {
          fail('COUNTERFACTUAL_NATIVE_ACTION_OUTSIDE_RUNNER_SCOPE',
            `${skillName} is currently native-legal but has no R173 native transition resolver; refusing to omit it from the action set`, {
              skillName, disposition: row
            });
        }
        excludedNativeActions.push({
          skillName,
          reason: row.reason || row.reasonCode || 'native_provider_excluded_outside_runner_scope',
          evidence: evidenceText('native action disposition; not currently legal', row)
        });
        continue;
      }
      if (!nativeForSkill.length) {
        fail('COUNTERFACTUAL_NATIVE_SUPPORTED_ACTION_MISSING',
          `${skillName} is reported legal but has no corresponding native action`);
      }
      for (const action of nativeForSkill) {
        actions.push(toRunnerAction(binding, action, skillName));
      }
      selectedNativeNames.push(skillName);
    }

    let coverage;
    if (attackCoverage.length) {
      const first = attackCoverage[0].coverage;
      const signature = sha256(coveragePartitionSignature(first));
      for (const row of attackCoverage.slice(1)) {
        if (sha256(coveragePartitionSignature(row.coverage)) !== signature) {
          fail('COUNTERFACTUAL_NATIVE_TARGET_COVERAGE_MISMATCH',
            'active attack skills do not share the same complete eligible-target partition', {
              referenceSkill: attackCoverage[0].skillName,
              mismatchedSkill: row.skillName,
              referenceCoverage: first,
              mismatchedCoverage: row.coverage
            });
        }
      }
      coverage = {
        evaluatedUnitIds: first.evaluatedUnitIds,
        eligibleTargetIds: first.eligibleUnitIds,
        excludedUnits: first.excludedUnits
      };
    } else {
      const rosterIds = currentRoster.map(unit => String(unit.id)).sort();
      coverage = {
        evaluatedUnitIds: rosterIds,
        eligibleTargetIds: [],
        excludedUnits: currentRoster.map(unit => ({
          unitId: String(unit.id),
          reason: unit.slotVacant === true ? 'vacant_slot' : 'no_attack_candidate_in_r173_scope',
          evidence: unit.slotVacant === true
            ? 'fixed five-slot vacancy is not targetable'
            : 'this action set contains only bounded native support actions; no attack target partition is declared'
        })).sort((a, b) => a.unitId.localeCompare(b.unitId))
      };
    }

    if (!actions.length) {
      fail('COUNTERFACTUAL_NATIVE_NO_SUPPORTED_ACTIONS',
        'native decision has no currently legal action inside the bounded R173 runner scope', {
          actorId: String(currentActorId),
          decisionKey: binding.decisionKey,
          excludedAttackNames: excludedSkills.map(row => row.skillName),
          excludedNativeNames: excludedNativeActions.map(row => row.skillName)
        });
    }

    const provided = {
      complete: true,
      nativeDecisionBinding: structuredClone(binding),
      evidence: evidenceText('R236 bounded native-to-counterfactual bridge; not authenticated live legality', {
        adapterVersion: ADAPTER_VERSION,
        decisionKey: binding.decisionKey,
        decisionStateSha256: binding.decisionStateSha256,
        providerId: binding.providerId,
        providerConfigSha256: binding.providerConfigSha256,
        selectedAttackNames: selectedAttackNames.slice().sort(),
        excludedSkillNames: excludedSkills.map(row => row.skillName).sort(),
        selectedNativeNames: selectedNativeNames.slice().sort(),
        excludedNativeNames: excludedNativeActions.map(row => row.skillName).sort()
      }),
      actions,
      coverage: {
        ...coverage,
        declaredSkillNames: declaredAttacks,
        skillNames: selectedAttackNames,
        excludedSkills,
        declaredNativeActionNames: declaredNative,
        nativeActionNames: selectedNativeNames,
        excludedNativeActions
      }
    };

    try {
      validateActionSet(currentRoster, currentActorId, provided);
    } catch (cause) {
      fail('COUNTERFACTUAL_NATIVE_ACTION_ADAPTER_VALIDATION_FAILED',
        `R236 adapter output failed the native R173 action-set validator: ${cause.message}`, {
          causeCode: cause.code || null,
          causeMessage: cause.message
        });
    }
    return provided;
  };
}

function createNativeCounterfactualLegalActionsProvider(options = {}) {
  const nativeLegalActionsProvider = options.nativeLegalActionsProvider;
  if (typeof nativeLegalActionsProvider !== 'function') {
    throw new TypeError('nativeLegalActionsProvider must be a function');
  }
  return buildCounterfactualActionSet(nativeLegalActionsProvider);
}

module.exports = {
  ADAPTER_VERSION,
  RUNNER_UNSUPPORTED_ATTACKS,
  RUNNER_SUPPORTED_NATIVE_ACTIONS,
  createNativeCounterfactualLegalActionsProvider
};

