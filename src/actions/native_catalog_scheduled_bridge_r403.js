
  /**
   * R383 adapter between the native seven-gate catalog provider and the R351
   * scheduled-match provider contract.
   *
   * This adapter only projects decisions already emitted by the native
   * provider. It never adds a skill, target, recipient, availability result,
   * or action envelope. The caller remains responsible for every underlying
   * provider's evidence and authority. An explicitly synthetic fixture may
   * exercise this adapter, but that does not qualify live/server legality.
   */
  
  const SharedBridgeR447 = __require('src/actions/native_catalog_scheduled_bridge_shared_r447.js');
  const { AVAILABILITY_GATES, isRecord, sha256, stableJson, evidenceText, unique, sameSet, targetCoverageFromDisposition, validateClientCandidateIntersection, actionsCountForSkill, emittedTargetIdsForSkill, isR350SubtractivePartial, isIsolatedUnknownDisposition, isIsolatedActionEnvelopeDisposition, isIsolatedReviveShieldDisposition, createCurrentViewerNativeCatalogScheduledActionProviderShared } = SharedBridgeR447;

  function isIsolatedTargetEnumerationDisposition(disposition, emittedCount) {
    if (emittedCount !== 0 || disposition?.status !== 'unresolved'
        || disposition.reasonCode !== 'target_set_input_unknown'
        || disposition.targetSetProbe !== true || disposition.targetCandidateCount !== 0
        || disposition.targetCandidateCountKnown !== false || disposition.legalActionCount !== 0
        || !['atk', 'heal', 'revive', 'support'].includes(disposition.kind)
        || !Array.isArray(disposition.unresolvedInputs) || disposition.unresolvedInputs.length === 0
        || new Set(disposition.unresolvedInputs).size !== disposition.unresolvedInputs.length
        || disposition.unresolvedInputs.some(value => typeof value !== 'string' || !value.trim())
        || !isRecord(disposition.evidence)
        || typeof disposition.evidence.targetSetEvidence !== 'string' || !disposition.evidence.targetSetEvidence.trim()
        || disposition.evidence.policy !== 'quarantine_this_skill_keep_other_independently_validated_sibling_actions'
        || disposition.evidence.backendLegalityAuthenticated !== false
        || !isRecord(disposition.providerCallbackBindings)) return false;
    const availability = disposition.providerCallbackBindings.availability;
    const target = disposition.providerCallbackBindings.target;
    const shared = ['decisionKey', 'decisionStateSha256', 'invocation', 'providerId', 'providerConfigSha256'];
    if (!isRecord(availability) || !isRecord(target)
        || availability.callbackKind !== 'availabilityProvider'
        || target.callbackKind !== 'targetProvider'
        || !Number.isSafeInteger(availability.callbackInvocation)
        || !Number.isSafeInteger(target.callbackInvocation)
        || availability.callbackInvocation >= target.callbackInvocation
        || !/^[a-f0-9]{64}$/i.test(availability.requestSha256 || '')
        || !/^[a-f0-9]{64}$/i.test(target.requestSha256 || '')
        || shared.some(key => availability[key] !== target[key])) return false;
    return typeof availability.decisionKey === 'string' && availability.decisionKey.trim().length > 0
      && /^[a-f0-9]{64}$/i.test(availability.decisionStateSha256 || '')
      && Number.isSafeInteger(availability.invocation) && availability.invocation > 0
      && typeof availability.providerId === 'string' && availability.providerId.trim().length > 0
      && /^[a-f0-9]{64}$/i.test(availability.providerConfigSha256 || '');
  }

  function createNativeCatalogScheduledActionProvider({
    nativeLegalActionProvider,
    runner,
    providerId,
    configSha256,
    evidenceScope = 'native_catalog_scheduler_bridge',
    requireDecisionBoundInventory = true
  } = {}) {
    if (typeof nativeLegalActionProvider !== 'function') throw new TypeError('nativeLegalActionProvider must be a function');
    if (!runner || typeof runner.validateActionSet !== 'function'
        || typeof runner.listCatalogAttackSkills !== 'function'
        || typeof runner.listCatalogNativeActionSkills !== 'function') {
      throw new TypeError('runner must expose R173 validateActionSet and catalog inventory functions');
    }
    if (typeof providerId !== 'string' || !providerId.trim()) throw new TypeError('providerId is required');
    if (typeof configSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(configSha256)) {
      throw new TypeError('configSha256 must be a SHA-256 digest');
    }
    if (typeof evidenceScope !== 'string' || !evidenceScope.trim()) throw new TypeError('evidenceScope is required');
  
    const scheduledProvider = function nativeCatalogScheduledActionProvider(roster, actorId, context = {}) {
      if (!Array.isArray(roster)) throw new TypeError('roster must be an array');
      const actor = roster.find(unit => String(unit?.id) === String(actorId));
      if (!actor) throw new RangeError(`actor ${actorId} is not in the roster`);
      if (actor.alive !== true || !(Number(actor.hp) > 0) || actor.slotVacant === true) {
        throw new Error(`scheduled actor ${actorId} is not a living occupied roster unit`);
      }
  
      // R188/R190 scope decisions require an explicit solo/team mode. The
      // scheduled simulator supplies the complete roster but may omit mode;
      // derive it only from an exact two-side 1v1 or 5v5 roster. Never infer a
      // mode for partial, uneven, or otherwise unsupported rosters.
      let nativeContext = context;
      const sideCounts = new Map();
      for (const unit of roster) {
        if (!unit || unit.side == null) continue;
        const side = String(unit.side);
        sideCounts.set(side, (sideCounts.get(side) || 0) + 1);
      }
      const rosterCounts = [...sideCounts.values()].sort((a, b) => a - b);
      const exactRosterMode = sideCounts.size === 2 && rosterCounts[0] === 1 && rosterCounts[1] === 1
        ? 'solo' : sideCounts.size === 2 && rosterCounts[0] === 5 && rosterCounts[1] === 5
          ? 'team' : null;
      const suppliedMode = context?.mode;
      const suppliedModeMatchesRoster = suppliedMode == null
        || (suppliedMode === 'solo' && exactRosterMode === 'solo')
        || (suppliedMode === 'team' && exactRosterMode === 'team')
        || (suppliedMode === '1v1' && exactRosterMode === 'solo')
        || (suppliedMode === '5v5' && exactRosterMode === 'team');
      if (exactRosterMode && suppliedModeMatchesRoster && suppliedMode !== exactRosterMode) {
        nativeContext = { ...context, mode: exactRosterMode,
          modeEvidence: `exact ${exactRosterMode === 'solo' ? '1v1' : '5v5'} mode derived from complete roster side counts` };
      }
      const nativeActions = nativeLegalActionProvider(roster, actorId, nativeContext);
      if (!Array.isArray(nativeActions)) throw new TypeError('native provider must return an action array');
      const metadata = nativeActions._nativeDecisionMetadata;
      if (!isRecord(metadata) || String(metadata.actorId) !== String(actorId)
          || !isRecord(metadata.runtimeInventory) || !Array.isArray(metadata.skillDispositionReport)) {
        const error = new Error('native provider omitted its actor-bound decision metadata');
        error.code = 'R383_NATIVE_DECISION_METADATA_MISSING';
        throw error;
      }
      if (requireDecisionBoundInventory && metadata.runtimeInventory.mode !== 'decision_bound_runtime_inventory') {
        const error = new Error('native provider inventory is not decision-bound');
        error.code = 'R383_RUNTIME_INVENTORY_NOT_DECISION_BOUND';
        throw error;
      }
      const clientCandidateIntersection = validateClientCandidateIntersection(metadata, nativeActions, actorId);
  
      const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
      const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
      const dispositionByName = new Map();
      for (const row of metadata.skillDispositionReport) {
        if (!isRecord(row) || typeof row.skillName !== 'string' || dispositionByName.has(row.skillName)) {
          throw new Error('native provider skill disposition report is malformed or duplicated');
        }
        dispositionByName.set(row.skillName, row);
      }
      const kitNames = [...declaredSkillNames, ...declaredNativeActionNames];
      if (kitNames.some(name => !dispositionByName.has(name))) {
        throw new Error('native provider decision metadata does not account for every canonical class-kit entry');
      }
  
      const emittedAttackNames = [...new Set(nativeActions
        .filter(action => action?.skill?.kind === 'atk').map(action => String(action.skill.name)))].sort();
      const emittedNativeNames = [...new Set(nativeActions
        .filter(action => action?.skill?.kind !== 'atk').map(action => String(action.skill?.name || '')))].sort();
  
      const skillNames = [];
      const excludedSkills = [];
      const partiallyRestrictedSkills = [];
      const unresolvedSkills = [];
      const unresolvedNativeActions = [];
      for (const name of declaredSkillNames) {
        const disposition = dispositionByName.get(name);
        const emitted = emittedAttackNames.includes(name);
        const emittedCount = actionsCountForSkill(nativeActions, name);
        const emittedTargets = emittedTargetIdsForSkill(nativeActions, name, actorId);
        const acceptedClientPartial = isR350SubtractivePartial(disposition, clientCandidateIntersection, emittedCount, emittedTargets);
        if (emitted && disposition.status !== 'legal_candidates' && !acceptedClientPartial) {
          const error = new Error(`${name} was emitted but its native disposition is ${disposition.status}`);
          error.code = 'R383_NATIVE_SKILL_DISPOSITION_INCOMPLETE';
          error.disposition = disposition;
          throw error;
        }
        if (!emitted && disposition.status === 'legal_candidates') {
          throw new Error(`${name} is marked legal_candidates but no native action was emitted`);
        }
        const isolatedUnknown = isIsolatedUnknownDisposition(disposition, emittedCount);
        const isolatedActionEnvelope = isIsolatedActionEnvelopeDisposition(disposition, emittedCount, roster);
        const isolatedTargetEnumeration = isIsolatedTargetEnumerationDisposition(disposition, emittedCount);
        if ((disposition.status === 'partial_candidates' && !acceptedClientPartial)
            || disposition.status === 'partial_action_candidates'
            || (disposition.status === 'unresolved' && !isolatedUnknown && !isolatedActionEnvelope && !isolatedTargetEnumeration)
            || disposition.status === 'native_disposition_missing') {
          const error = new Error(`${name} has an incomplete or unauthenticated native candidate disposition: ${disposition.status}`);
          error.code = 'R384_NATIVE_SKILL_DISPOSITION_INCOMPLETE';
          error.disposition = disposition;
          throw error;
        }
        if (emitted) {
          skillNames.push(name);
          if (acceptedClientPartial) partiallyRestrictedSkills.push({
            skillName: name, retainedActionCount: emittedCount,
            removedClientCandidates: structuredClone(disposition.clientCandidateFilter),
            targetCoverage: structuredClone(disposition.targetCoverage)
          });
        }
        else if (isolatedUnknown) {
          const unresolved = {
            skillName: name, status: 'unresolved', reasonCode: 'unknown_availability_gate',
            unresolvedGates: disposition.unresolvedGates.slice(),
            reason: String(disposition.reason),
            evidence: evidenceText(disposition.evidence, `${name} isolated unknown availability`)
          };
          unresolvedSkills.push(unresolved);
          excludedSkills.push(unresolved);
        } else if (isolatedTargetEnumeration) {
          const unresolved = {
            skillName: name, kind: disposition.kind, status: 'unresolved', reasonCode: 'target_set_input_unknown',
            unresolvedInputs: disposition.unresolvedInputs.slice(), targetSetProbe: true,
            targetCandidateCount: 0, targetCandidateCountKnown: false,
            reason: String(disposition.reason),
            evidence: evidenceText(disposition.evidence, `${name} isolated target-enumeration uncertainty`)
          };
          unresolvedSkills.push(unresolved);
          excludedSkills.push(unresolved);
        } else if (isolatedActionEnvelope) {
          const unresolved = {
            skillName: name, kind: disposition.kind, status: 'unresolved', reasonCode: 'action_envelope_input_unknown',
            unresolvedInputs: disposition.unresolvedInputs.slice(), targetCandidateCount: disposition.targetCandidateCount,
            envelopeRejections: structuredClone(disposition.envelopeRejections),
            targetCoverage: targetCoverageFromDisposition(disposition, name),
            reason: String(disposition.reason),
            evidence: evidenceText(disposition.evidence, `${name} isolated incomplete action envelope`)
          };
          unresolvedSkills.push(unresolved);
          excludedSkills.push(unresolved);
        } else excludedSkills.push({
          skillName: name, status: disposition.status, reasonCode: String(disposition.reasonCode || disposition.status),
          reason: `${String(disposition.reasonCode || disposition.status)}: ${String(disposition.reason || 'not emitted')}`,
          evidence: evidenceText(disposition.evidence, `${name} native disposition`)
        });
      }
  
      const nativeActionNames = [];
      const excludedNativeActions = [];
      const nativeActionTargetCoverage = [];
      for (const name of declaredNativeActionNames) {
        const disposition = dispositionByName.get(name);
        const emitted = emittedNativeNames.includes(name);
        const emittedCount = actionsCountForSkill(nativeActions, name);
        const emittedTargets = emittedTargetIdsForSkill(nativeActions, name, actorId);
        const acceptedClientPartial = isR350SubtractivePartial(disposition, clientCandidateIntersection, emittedCount, emittedTargets);
        if (emitted && disposition.status !== 'legal_candidates' && !acceptedClientPartial) {
          const error = new Error(`${name} native action was emitted but its disposition is ${disposition.status}`);
          error.code = 'R383_NATIVE_ACTION_DISPOSITION_INCOMPLETE';
          error.disposition = disposition;
          throw error;
        }
        if (!emitted && disposition.status === 'legal_candidates') {
          throw new Error(`${name} native action is marked legal_candidates but no action was emitted`);
        }
        const isolatedUnknown = isIsolatedUnknownDisposition(disposition, emittedCount);
        const isolatedActionEnvelope = isIsolatedActionEnvelopeDisposition(disposition, emittedCount, roster);
        const isolatedReviveShield = isIsolatedReviveShieldDisposition(disposition, emittedCount, roster, actor);
        if ((disposition.status === 'partial_candidates' && !acceptedClientPartial)
            || disposition.status === 'partial_action_candidates'
            || (disposition.status === 'unresolved' && !isolatedUnknown && !isolatedActionEnvelope && !isolatedReviveShield)
            || disposition.status === 'native_disposition_missing') {
          const error = new Error(`${name} has an incomplete or unauthenticated native-action disposition: ${disposition.status}`);
          error.code = 'R390_NATIVE_ACTION_DISPOSITION_INCOMPLETE';
          error.disposition = disposition;
          throw error;
        }
        if (emitted) {
          nativeActionNames.push(name);
          if (acceptedClientPartial) partiallyRestrictedSkills.push({
            skillName: name, retainedActionCount: emittedCount,
            removedClientCandidates: structuredClone(disposition.clientCandidateFilter),
            targetCoverage: structuredClone(disposition.targetCoverage)
          });
          if (name === 'Heal') nativeActionTargetCoverage.push({ skillName: 'Heal', ...targetCoverageFromDisposition(disposition, 'Heal') });
        } else if (isolatedUnknown || isolatedActionEnvelope || isolatedReviveShield) {
          const unresolved = isolatedUnknown ? {
            skillName: name, status: 'unresolved', reasonCode: 'unknown_availability_gate',
            unresolvedGates: disposition.unresolvedGates.slice(),
            reason: String(disposition.reason),
            evidence: evidenceText(disposition.evidence, `${name} isolated unknown availability`)
          } : isolatedActionEnvelope ? {
            skillName: name, kind: disposition.kind, status: 'unresolved', reasonCode: 'action_envelope_input_unknown',
            unresolvedInputs: disposition.unresolvedInputs.slice(),
            targetCandidateCount: disposition.targetCandidateCount,
            envelopeRejections: structuredClone(disposition.envelopeRejections),
            targetCoverage: targetCoverageFromDisposition(disposition, 'Heal'),
            reason: String(disposition.reason),
            evidence: evidenceText(disposition.evidence, `${name} isolated incomplete action envelope`)
          } : {
            skillName: name, status: 'unresolved', reasonCode: 'revive_target_shield_state_unknown',
            unresolvedTargetIds: disposition.unresolvedTargetIds.slice(),
            targetCandidateCount: disposition.targetCandidateCount,
            shieldRejections: structuredClone(disposition.shieldRejections),
            targetCoverage: targetCoverageFromDisposition(disposition, 'Revive'),
            reason: String(disposition.reason),
            evidence: evidenceText(disposition.evidence, `${name} unresolved existing-shield target state`)
          };
          unresolvedNativeActions.push(unresolved);
          excludedNativeActions.push({
            ...unresolved,
            reason: `${unresolved.reasonCode}: ${unresolved.reason}`
          });
        } else {
          excludedNativeActions.push({
            skillName: name,
            status: disposition.status,
            reasonCode: String(disposition.reasonCode || disposition.status),
            reason: `${String(disposition.reasonCode || disposition.status)}: ${String(disposition.reason || 'not emitted')}`,
            evidence: evidenceText(disposition.evidence, `${name} native-action disposition`)
          });
        }
      }
  
      const attackCoverageRows = skillNames.map(name => targetCoverageFromDisposition(dispositionByName.get(name), name));
      let rosterCoverage;
      if (attackCoverageRows.length) {
        rosterCoverage = attackCoverageRows[0];
        for (let i = 1; i < attackCoverageRows.length; i++) {
          if (!sameSet(attackCoverageRows[i].evaluatedUnitIds, rosterCoverage.evaluatedUnitIds)
              || !sameSet(attackCoverageRows[i].eligibleUnitIds, rosterCoverage.eligibleUnitIds)
              || !sameSet(attackCoverageRows[i].excludedUnits.map(row => row.unitId), rosterCoverage.excludedUnits.map(row => row.unitId))) {
            const error = new Error('native attack skills returned different target partitions; R351 requires a common exhaustive opposing-target partition');
            error.code = 'R383_ATTACK_TARGET_PARTITION_MISMATCH';
            throw error;
          }
        }
      } else {
        const eligibleUnitIds = roster.filter(unit => unit.slotVacant !== true
          && String(unit.side) !== String(actor.side) && unit.alive === true && Number(unit.hp) > 0)
          .map(unit => String(unit.id));
        const eligibleSet = new Set(eligibleUnitIds);
        rosterCoverage = {
          evaluatedUnitIds: roster.map(unit => String(unit.id)),
          eligibleUnitIds,
          excludedUnits: roster.filter(unit => !eligibleSet.has(String(unit.id))).map(unit => ({
            unitId: String(unit.id),
            reason: unit.slotVacant === true ? 'vacant_slot'
              : String(unit.side) === String(actor.side) ? 'same_side' : 'defeated',
            evidence: `${evidenceScope}: no attack candidate skill in native decision set; this partition is structural runner coverage only`
          }))
        };
      }
  
      const decisionHash = sha256(stableJson({
        actorId: String(actorId), roster,
        actions: nativeActions.map(action => ({
          skill: action.skill?.name, targetId: action.targetId ?? null,
          targetIds: action.targetIds ?? null, riderOutcomes: action.riderOutcomes ?? null
        }))
      })).slice(0, 20);
  
      const actions = nativeActions.map((nativeAction, index) => {
        if (!isRecord(nativeAction) || !isRecord(nativeAction.skill) || typeof nativeAction.skill.name !== 'string') {
          throw new TypeError(`native action ${index} has no canonical skill descriptor`);
        }
        const skillName = nativeAction.skill.name;
        const action = {
          ...structuredClone(nativeAction),
          actionId: `R383:${String(actorId)}:${decisionHash}:${index}:${skillName}`,
          actorId: String(actorId)
        };
        const cost = Number(nativeAction.skill.cost);
        if (!Number.isFinite(cost) || cost < 0) throw new TypeError(`${skillName} has invalid canonical token cost`);
        if (cost === 0) {
          delete action.tokenTransition;
          delete action.tokenTransitionEvidence;
        } else {
          if (!isRecord(action.tokenTransition)) throw new Error(`${skillName} positive-cost action lacks native token transition`);
          action.tokenTransitionEvidence = evidenceText(nativeAction.evidence?.tokenTransition,
            `${evidenceScope}: native token transition for ${skillName}`);
        }
        if (nativeAction.resourceTransition != null) {
          // Native support actions such as Sanctified Breach carry the same
          // explicit resource-transition contract as attacks. Preserve its
          // rule evidence through the scheduled bridge before R173 validates it.
          action.resourceTransitionEvidence = evidenceText(nativeAction.evidence?.resourceTransition,
            `${evidenceScope}: native resource transition for ${skillName}`);
        } else {
          delete action.resourceTransitionEvidence;
        }
        return action;
      });
  
      const actionSetCompleteness = unresolvedSkills.length && unresolvedNativeActions.length
        ? 'known_candidates_with_unresolved_skill_and_native_action_exclusions'
        : unresolvedSkills.length ? 'known_candidates_with_unresolved_skill_exclusions'
          : unresolvedNativeActions.length ? 'known_candidates_with_unresolved_native_action_exclusions' : 'complete';
      // A decision root is eligible to enter Engine-generated counterfactual
      // training only when the actor inventory is complete and decision-bound,
      // every canonical kit entry has a disposition, every gate/envelope is
      // resolved, and the UI has not subtracted any native candidates. This is
      // root/action-domain eligibility only; terminal branch completion and
      // deterministic simulator qualification are checked by the trainer.
      const fullyAccountedDecisionDomain = metadata.runtimeInventory.mode === 'decision_bound_runtime_inventory'
        && metadata.runtimeInventory.evidence?.complete === true
        && typeof metadata.runtimeInventory.evidence?.source === 'string'
        && metadata.runtimeInventory.evidence.source.trim().length > 0
        && Array.isArray(metadata.runtimeInventory.skillNames)
        && metadata.runtimeInventory.skillNames.length > 0
        && skillNames.length + excludedSkills.length === declaredSkillNames.length
        && nativeActionNames.length + excludedNativeActions.length === declaredNativeActionNames.length
        && unresolvedSkills.length === 0 && unresolvedNativeActions.length === 0
        && partiallyRestrictedSkills.length === 0 && clientCandidateIntersection == null
        && actionSetCompleteness === 'complete' && actions.length > 0;
  
      const provided = {
        complete: true,
        evidence: `${evidenceScope}; projected without adding candidates from native seven-gate decision output`,
        actions,
        coverage: {
          evaluatedUnitIds: rosterCoverage.evaluatedUnitIds,
          eligibleTargetIds: rosterCoverage.eligibleUnitIds,
          excludedUnits: rosterCoverage.excludedUnits,
          declaredSkillNames,
          skillNames,
          excludedSkills,
          partiallyRestrictedSkills,
          unresolvedSkills,
          unresolvedNativeActions,
          unresolvedAvailabilityGateCount: [...unresolvedSkills, ...unresolvedNativeActions]
            .reduce((sum, row) => sum + (Array.isArray(row.unresolvedGates) ? row.unresolvedGates.length : 0), 0),
          unresolvedActionEnvelopeCount: unresolvedNativeActions.filter(row => row.reasonCode === 'action_envelope_input_unknown').length,
          unresolvedActionEnvelopeInputCount: unresolvedNativeActions
            .filter(row => row.reasonCode === 'action_envelope_input_unknown')
            .reduce((sum, row) => sum + row.unresolvedInputs.length, 0),
          unresolvedTargetEnumerationCount: [...unresolvedSkills, ...unresolvedNativeActions]
            .filter(row => row.reasonCode === 'target_set_input_unknown').length,
          actionSetCompleteness,
          trainingEligible: fullyAccountedDecisionDomain,
          // Preserve the exact decision-bound runtime inventory and skill
          // disposition report in the R454 root probe. R458 Gate A verifies
          // this evidence independently; dropping it here made every otherwise
          // complete native root unverifiable after scheduler projection.
          runtimeInventoryAudit: {
            schema: 'veyra.r454_decision_bound_runtime_inventory_audit.v1',
            actorId: String(metadata.actorId),
            decisionKey: metadata.decisionKey ?? null,
            decisionBinding: metadata.decisionBinding ? structuredClone(metadata.decisionBinding) : null,
            mode: metadata.runtimeInventory.mode,
            skillNames: metadata.runtimeInventory.skillNames.slice(),
            evidence: metadata.runtimeInventory.evidence ? structuredClone(metadata.runtimeInventory.evidence) : null,
            providerCallbackBindingEchoRequired: metadata.providerCallbackBindingEchoRequired === true,
            skillDispositionReport: structuredClone(metadata.skillDispositionReport)
          },
          winProbabilityEligible: false,
          counterfactualTrainingAdmission: {
            eligible: fullyAccountedDecisionDomain,
            scope: 'complete_decision_root_action_domain_only',
            terminalBranchCompletionRequired: true,
            simulatorQualificationRequired: true,
            reasons: [
              ...(metadata.runtimeInventory.evidence?.complete !== true ? ['runtime_inventory_incomplete'] : []),
              ...(metadata.runtimeInventory.mode !== 'decision_bound_runtime_inventory' ? ['runtime_inventory_not_decision_bound'] : []),
              ...(unresolvedSkills.length ? ['unresolved_skill_availability'] : []),
              ...(unresolvedNativeActions.length ? ['unresolved_native_action_or_envelope'] : []),
              ...([...unresolvedSkills, ...unresolvedNativeActions].some(row => row.reasonCode === 'target_set_input_unknown') ? ['unresolved_target_enumeration'] : []),
              ...(partiallyRestrictedSkills.length ? ['partial_skill_candidate_sets'] : []),
              ...(clientCandidateIntersection != null ? ['client_intersection_subtracted_native_candidates'] : []),
              ...(actionSetCompleteness !== 'complete' ? ['action_set_not_complete'] : []),
              ...(!actions.length ? ['empty_action_set'] : [])
            ]
          },
          nativeActionNames,
          declaredNativeActionNames,
          excludedNativeActions,
          nativeActionTargetCoverage,
          ...(clientCandidateIntersection ? { clientCandidateIntersection: structuredClone(clientCandidateIntersection) } : {})
        }
      };
  
      // Validate the bridge now; R351 will independently revalidate at its own
      // scheduler boundary. This catches any adapter/schema drift before return.
      runner.validateActionSet(roster, String(actorId), provided);
      return provided;
    };
  
    Object.defineProperties(scheduledProvider, {
      id: { value: providerId, enumerable: true },
      configSha256: { value: configSha256.toLowerCase(), enumerable: true },
      describe: { value: () => ({
        id: providerId,
        configSha256: configSha256.toLowerCase(),
        source: 'native_catalog_provider_to_r351_scheduled_provider_adapter',
        qualification: 'integration_contract_only',
        evidenceScope,
        requireDecisionBoundInventory
      }) }
    });
    return scheduledProvider;
  }
  
  function createCurrentViewerNativeCatalogScheduledActionProvider({
  automator,
  currentViewerProviderOptions,
  runner,
  providerId,
  configSha256,
  evidenceScope = 'current_viewer_native_catalog_scheduler_bridge'
} = {}) {
  return createCurrentViewerNativeCatalogScheduledActionProviderShared({
    automator,
    currentViewerProviderOptions,
    runner,
    providerId,
    configSha256,
    evidenceScope,
    createNativeCatalogScheduledActionProvider
  });
}
  
  module.exports = {
    createNativeCatalogScheduledActionProvider,
    createCurrentViewerNativeCatalogScheduledActionProvider
  };

