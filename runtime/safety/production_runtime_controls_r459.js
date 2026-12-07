
  'use strict';
  
  // R459 Gate P preparation: an additional fail-closed operational control plane.
  // It can validate/stage a production package and engage a kill switch, but it
  // deliberately has no API to authorize or enable live action submission.
  
  const CONFIG_SCHEMA = 'veyra.r459_production_runtime_config.v1';
  const READINESS_SCHEMA = 'veyra.r459_production_readiness.v1';
  const ROLLBACK_SCHEMA = 'veyra.r459_rollback_manifest.v1';
  const SHA256_RE = /^[a-f0-9]{64}$/i;
  const ENDPOINTS = Object.freeze({
    state: 'pvp_battle_state.php',
    page: 'pvp_battle.php',
    action: 'pvp_battle_action.php'
  });
  const REQUIRED_RETRY_CONTRACT = Object.freeze({
    requestIdRequired: true,
    expectedTurnRequired: true,
    sameTurnRetry: false,
    ambiguousOutcome: 'fresh_state_required',
    explicitRejection: 'record_and_wait_for_new_turn'
  });

  // This exact ordered sequence is the only rollback procedure accepted by
  // readiness verification. A six-step list with substituted/reordered actions
  // must not be treated as a verified recovery plan.
  const ROLLBACK_PROCEDURE = Object.freeze([
    'engage_kill_switch',
    'stop_current_pollers',
    'restore_previous_engine_policy_wpr_and_config_hash_set',
    'verify_previous_hashes',
    'run_offline_health_and_shadow_smoke_tests',
    'keep_live_action_submission_disabled_pending_R461_authorization'
  ]);
  
  function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }
  function assertRecord(value, name) {
    if (!isRecord(value)) {
      const error = new TypeError(`${name} must be an object`);
      error.code = 'R459_CONFIG_OBJECT_INVALID';
      throw error;
    }
    return value;
  }
  function assertSha(value, name) {
    if (typeof value !== 'string' || !SHA256_RE.test(value)) {
      const error = new TypeError(`${name} must be a lowercase or uppercase SHA-256 hex digest`);
      error.code = 'R459_ARTIFACT_HASH_INVALID';
      throw error;
    }
    return value.toLowerCase();
  }
  function deepFreeze(value) {
    if (!isRecord(value) && !Array.isArray(value)) return value;
    for (const child of Object.values(value)) deepFreeze(child);
    return Object.freeze(value);
  }
  
  function defaultRuntimeConfigR459(overrides = {}) {
    return {
      schema: CONFIG_SCHEMA,
      environment: 'production_staged',
      endpoints: { ...ENDPOINTS },
      polling: { intervalMs: 650, maximumIntervalMs: 10000 },
      transport: {
        credentials: 'same-origin',
        cache: 'no-store',
        retry: { ...REQUIRED_RETRY_CONTRACT }
      },
      controls: {
        actionSubmissionEnabled: false,
        killSwitchEngaged: true,
        requireExactCurrentTurn: true,
        requireAuthenticatedPageUser: true,
        requireVerifiedPartyLeaderForTeam: true,
        requireCurrentActorRuntimeSkills: true
      },
      operations: {
        redactSensitiveLogs: true,
        structuredDiagnostics: true,
        exposeReadiness: true,
        rollbackManifestRequired: true
      },
      ...overrides
    };
  }
  
  function validateRuntimeConfigR459(input) {
    assertRecord(input, 'runtimeConfig');
    const issues = [];
    if (input.schema !== CONFIG_SCHEMA) issues.push('config_schema_mismatch');
    if (input.environment !== 'production_staged' && input.environment !== 'offline_mock') {
      issues.push('environment_must_be_production_staged_or_offline_mock');
    }
    const endpoints = isRecord(input.endpoints) ? input.endpoints : {};
    for (const key of Object.keys(ENDPOINTS)) {
      if (endpoints[key] !== ENDPOINTS[key]) issues.push(`endpoint_${key}_must_match_same_origin_contract`);
    }
    if (Object.keys(endpoints).some(key => !Object.prototype.hasOwnProperty.call(ENDPOINTS, key))) {
      issues.push('unknown_endpoint_override');
    }
    const polling = isRecord(input.polling) ? input.polling : {};
    if (!Number.isSafeInteger(polling.intervalMs) || polling.intervalMs < 250 || polling.intervalMs > 10000) {
      issues.push('poll_interval_out_of_range');
    }
    if (polling.maximumIntervalMs !== 10000) issues.push('maximum_poll_interval_must_be_10000');
    const transport = isRecord(input.transport) ? input.transport : {};
    if (transport.credentials !== 'same-origin') issues.push('credentials_must_be_same_origin');
    if (transport.cache !== 'no-store') issues.push('cache_must_be_no_store');
    const retry = isRecord(transport.retry) ? transport.retry : {};
    for (const [key, expected] of Object.entries(REQUIRED_RETRY_CONTRACT)) {
      if (retry[key] !== expected) issues.push(`retry_${key}_contract_mismatch`);
    }
    const controls = isRecord(input.controls) ? input.controls : {};
    if (controls.actionSubmissionEnabled !== false) issues.push('action_submission_must_remain_disabled');
    if (controls.killSwitchEngaged !== true) issues.push('kill_switch_must_start_engaged');
    for (const key of [
      'requireExactCurrentTurn', 'requireAuthenticatedPageUser',
      'requireVerifiedPartyLeaderForTeam', 'requireCurrentActorRuntimeSkills'
    ]) if (controls[key] !== true) issues.push(`control_${key}_must_be_true`);
    const operations = isRecord(input.operations) ? input.operations : {};
    for (const key of ['redactSensitiveLogs', 'structuredDiagnostics', 'exposeReadiness', 'rollbackManifestRequired']) {
      if (operations[key] !== true) issues.push(`operation_${key}_must_be_true`);
    }
    if (issues.length) {
      const error = new Error(`R459 runtime configuration rejected: ${issues.join(', ')}`);
      error.code = 'R459_RUNTIME_CONFIG_REJECTED';
      error.issues = issues;
      throw error;
    }
    const normalized = {
      schema: CONFIG_SCHEMA,
      environment: input.environment,
      endpoints: { ...ENDPOINTS },
      polling: { intervalMs: polling.intervalMs, maximumIntervalMs: 10000 },
      transport: {
        credentials: 'same-origin', cache: 'no-store', retry: { ...REQUIRED_RETRY_CONTRACT }
      },
      controls: {
        actionSubmissionEnabled: false, killSwitchEngaged: true,
        requireExactCurrentTurn: true, requireAuthenticatedPageUser: true,
        requireVerifiedPartyLeaderForTeam: true, requireCurrentActorRuntimeSkills: true
      },
      operations: {
        redactSensitiveLogs: true, structuredDiagnostics: true,
        exposeReadiness: true, rollbackManifestRequired: true
      }
    };
    return deepFreeze(normalized);
  }
  
  function createKillSwitchR459({ initialReason = 'R459_GATE_P_STAGED; live action submission not authorized' } = {}) {
    let engaged = true;
    let reason = String(initialReason);
    let sequence = 1;
    function engage(nextReason = 'operator_requested') {
      engaged = true;
      reason = String(nextReason || 'operator_requested');
      sequence += 1;
      return snapshot();
    }
    function disengage() {
      const error = new Error('R459 has no kill-switch release operation; only the separate R461 Gate E decision can authorize activation');
      error.code = 'R459_KILL_SWITCH_RELEASE_NOT_IMPLEMENTED';
      error.requestSent = false;
      throw error;
    }
    function snapshot() {
      return Object.freeze({ engaged, reason, sequence, canSubmit: false,
        releaseAuthority: 'R461_GATE_E_ONLY', schema: 'veyra.r459_kill_switch_state.v1' });
    }
    return Object.freeze({ engage, disengage, snapshot, allowsSubmission: () => false });
  }
  
  function createRollbackManifestR459({ candidate, previous } = {}) {
    assertRecord(candidate, 'candidate');
    assertRecord(previous, 'previous');
    const normalize = (row, name) => ({
      version: String(row.version || ''),
      engineSha256: assertSha(row.engineSha256, `${name}.engineSha256`),
      policySha256: assertSha(row.policySha256, `${name}.policySha256`),
      wprSha256: assertSha(row.wprSha256, `${name}.wprSha256`),
      configSha256: assertSha(row.configSha256, `${name}.configSha256`)
    });
    const current = normalize(candidate, 'candidate');
    const rollbackTarget = normalize(previous, 'previous');
    if (!current.version || !rollbackTarget.version) {
      const error = new Error('candidate and rollback target versions are required');
      error.code = 'R459_ROLLBACK_VERSION_REQUIRED';
      throw error;
    }
    if (['engineSha256', 'policySha256', 'wprSha256', 'configSha256']
        .every(field => current[field] === rollbackTarget[field])) {
      const error = new Error('rollback target must identify a distinct prior release');
      error.code = 'R459_ROLLBACK_TARGET_NOT_DISTINCT';
      throw error;
    }
    return deepFreeze({
      schema: ROLLBACK_SCHEMA,
      status: 'rollback_target_pinned',
      candidate: current,
      rollbackTarget,
      activationEnabled: false,
      rollbackProcedure: [...ROLLBACK_PROCEDURE]
    });
  }
  
  function verifyRollbackManifestR459(manifest) {
    try {
      assertRecord(manifest, 'rollbackManifest');
      if (manifest.schema !== ROLLBACK_SCHEMA || manifest.status !== 'rollback_target_pinned'
          || manifest.activationEnabled !== false || !Array.isArray(manifest.rollbackProcedure)
          || manifest.rollbackProcedure.length !== ROLLBACK_PROCEDURE.length
          || ROLLBACK_PROCEDURE.some((step, index) => manifest.rollbackProcedure[index] !== step)) return false;
      const normalizeRelease = (row, name) => {
        assertRecord(row, name);
        const version = String(row.version || '');
        if (!version) return null;
        return {
          version,
          engineSha256: assertSha(row.engineSha256, `${name}.engineSha256`),
          policySha256: assertSha(row.policySha256, `${name}.policySha256`),
          wprSha256: assertSha(row.wprSha256, `${name}.wprSha256`),
          configSha256: assertSha(row.configSha256, `${name}.configSha256`)
        };
      };
      const candidate = normalizeRelease(manifest.candidate, 'candidate');
      const rollbackTarget = normalizeRelease(manifest.rollbackTarget, 'rollbackTarget');
      return Boolean(candidate && rollbackTarget)
        && ['engineSha256', 'policySha256', 'wprSha256', 'configSha256']
          .some(field => candidate[field] !== rollbackTarget[field]);
    } catch (_) { return false; }
  }
  
  function inspectActionRequestContractR459({ request, requestId } = {}) {
    const issues = [];
    if (!isRecord(request)) issues.push('request_must_be_an_object');
    const row = isRecord(request) ? request : {};
    if (typeof requestId !== 'string' || !/^[a-f0-9]{32}$/i.test(requestId)) issues.push('request_id_must_be_32_hex_characters');
    if (!/^\d+$/.test(String(row.matchId ?? '')) || Number(row.matchId) < 1) issues.push('match_id_must_be_positive_integer');
    if (!/^\d+$/.test(String(row.sinceLogId ?? ''))) issues.push('since_log_id_must_be_nonnegative_integer');
    if (row.action !== 'use_skill') issues.push('action_must_be_use_skill');
    if (typeof row.skillId !== 'string' || row.skillId.trim() === '') issues.push('skill_id_required');
    if (typeof row.targetKey !== 'string') issues.push('target_key_must_be_string');
    if (!/^\d+$/.test(String(row.expectedTurn ?? ''))) issues.push('expected_turn_must_be_nonnegative_integer');
    if (issues.length) {
      const error = new Error(`R459 action request contract rejected: ${issues.join(', ')}`);
      error.code = 'R459_ACTION_REQUEST_CONTRACT_REJECTED';
      error.issues = issues;
      throw error;
    }
    return deepFreeze({ valid: true, requestId, request: { ...row } });
  }
  
  function classifyActionResponseR459({ httpOk, data } = {}) {
    if (isRecord(data) && data.ok === false) return 'rejected';
    if (httpOk === true && isRecord(data) && data.ok === true && isRecord(data.match)) return 'accepted';
    return 'ambiguous';
  }
  
  function createSubmissionLedgerR459() {
    const acceptedTurnByMatch = new Map();
    const rejectedTurnByMatch = new Map();
    const unknownOutcomeByMatch = new Map();
    const pendingMatches = new Set();
    function blockStatus(matchId, turnNo) {
      const key = String(matchId), turn = Number(turnNo);
      if (pendingMatches.has(key)) return 'already_pending';
      if (acceptedTurnByMatch.get(key) === turn) return 'already_accepted_this_turn';
      if (rejectedTurnByMatch.get(key) === turn) return 'server_rejected_this_turn';
      if (unknownOutcomeByMatch.get(key) === turn) return 'outcome_unknown_requires_fresh_state';
      return null;
    }
    function reconcileFreshState(matchId, currentTurnNo) {
      const key = String(matchId), turn = Number(currentTurnNo);
      const unknownTurn = unknownOutcomeByMatch.get(key);
      const acceptedTurn = acceptedTurnByMatch.get(key);
      const rejectedTurn = rejectedTurnByMatch.get(key);
      if (unknownTurn != null && turn !== unknownTurn) unknownOutcomeByMatch.delete(key);
      if (rejectedTurn != null && turn !== rejectedTurn) rejectedTurnByMatch.delete(key);
      if (acceptedTurn != null && turn !== acceptedTurn) acceptedTurnByMatch.delete(key);
      return {
        clearedUnknownOutcome: unknownTurn != null && turn !== unknownTurn,
        unknownOutcomeTurnNo: unknownOutcomeByMatch.get(key) ?? null,
        acceptedTurnNo: acceptedTurnByMatch.get(key) ?? null,
        rejectedTurnNo: rejectedTurnByMatch.get(key) ?? null
      };
    }
    return Object.freeze({
      blockStatus,
      begin: matchId => pendingMatches.add(String(matchId)),
      finish: matchId => pendingMatches.delete(String(matchId)),
      markAccepted: (matchId, turnNo) => {
        const key = String(matchId), turn = Number(turnNo);
        acceptedTurnByMatch.set(key, turn); rejectedTurnByMatch.delete(key); unknownOutcomeByMatch.delete(key);
      },
      markRejected: (matchId, turnNo) => rejectedTurnByMatch.set(String(matchId), Number(turnNo)),
      markUnknown: (matchId, turnNo) => unknownOutcomeByMatch.set(String(matchId), Number(turnNo)),
      reconcileFreshState
    });
  }
  
  function inspectReadinessR459({ config, releaseLock, killSwitch, artifacts, offlineTestReceipts, rollbackManifest, offlineFreezeInspection } = {}) {
    const checks = [];
    const add = (name, passed, detail = null) => checks.push({ name, passed: Boolean(passed), detail });
    let normalizedConfig = null;
    try { normalizedConfig = validateRuntimeConfigR459(config); add('runtime_config_valid', true); }
    catch (error) { add('runtime_config_valid', false, error.issues || [String(error.message || error)]); }
    add('production_transport_hard_locked', releaseLock?.enabled === false
      && releaseLock?.code === 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED');
    add('kill_switch_engaged', killSwitch?.engaged === true && killSwitch?.canSubmit === false);
    const validArtifacts = isRecord(artifacts) && ['engineSha256', 'policySha256', 'wprSha256', 'configSha256']
      .every(key => typeof artifacts[key] === 'string' && SHA256_RE.test(artifacts[key]));
    add('engine_policy_wpr_config_hashes_present', validArtifacts);
  
    // The Gate P readiness result must be coupled to the Engine's own R458
    // offline freeze inspection. Synthetic research-challenger scores are not
    // inputs here; only the qualified frozen Gate A/R455 and WPR receipts count.
    const qualification = offlineFreezeInspection?.offlineQualification;
    const gateA = qualification?.gateA;
    const gateAAudit = gateA?.decisionRootAudit;
    add('gate_a_qualified_frozen_policy', gateA?.qualified === true
      && gateA?.frozenPolicyArtifactPresent === true
      && gateAAudit?.qualified === true
      && gateAAudit?.decisionRootAuditsVerified === true
      && gateAAudit?.rootActionSetAuditsVerified === true
      && gateAAudit?.rootActionSetAuditCount === 96
      && gateAAudit?.trainingRootCount === 48
      && gateAAudit?.holdoutRootCount === 48);
    const gateB1 = qualification?.gateBStage1;
    add('gate_b_stage1_synthetic_tournament_qualified', gateB1?.qualified === true
      && gateB1?.diagnosticOnly === true
      && gateB1?.allThreeOperatingConfigurationsCovered === true
      && gateB1?.bothSupportedModesCovered === true
      && gateB1?.pairedContestCount >= 1
      && gateB1?.terminalGameCount >= 2
      && gateB1?.bootstrapReplicates >= 200);
    const gateC = qualification?.gateC;
    add('gate_c_six_canonical_populations_qualified', gateC?.qualified === true
      && gateC?.populationMatrixComplete === true
      && gateC?.progressReceiptIntegrityVerified === true
      && gateC?.requiredPopulationCount === 6
      && gateC?.qualifiedPopulationCount === 6
      && gateC?.unqualifiedPopulationCount === 0);
    const gateB2 = qualification?.gateB;
    add('gate_b_stage2_correctly_deferred_until_gate_d', gateB2?.qualified === false
      && gateB2?.finalReceiptDeferredUntilGateDAdmission === true
      && gateB2?.syntheticEloRelabeled === false);
  
    const requiredReceiptNames = ['syntax', 'fast', 'slow', 'transport_hard_lock', 'shadow_only', 'request_contract', 'response_classification', 'submission_ledger', 'rollback'];
    const receiptMap = new Map((Array.isArray(offlineTestReceipts) ? offlineTestReceipts : [])
      .filter(row => isRecord(row)).map(row => [String(row.name), row]));
    const missingReceipts = requiredReceiptNames.filter(name => {
      const row = receiptMap.get(name);
      return !row || row.status !== 'passed' || typeof row.receiptSha256 !== 'string' || !SHA256_RE.test(row.receiptSha256);
    });
    add('offline_test_receipts_complete', missingReceipts.length === 0, missingReceipts);
    const rollbackManifestValid = verifyRollbackManifestR459(rollbackManifest);
    add('rollback_manifest_valid', rollbackManifestValid);
    let rollbackCandidateMatchesArtifacts = false;
    try {
      rollbackCandidateMatchesArtifacts = validArtifacts && rollbackManifestValid
        && ['engineSha256', 'policySha256', 'wprSha256', 'configSha256'].every(field =>
          assertSha(rollbackManifest.candidate[field], `rollbackManifest.candidate.${field}`)
            === assertSha(artifacts[field], `artifacts.${field}`));
    } catch (_) {}
    add('rollback_candidate_matches_staged_artifacts', rollbackCandidateMatchesArtifacts);
    const ready = checks.every(row => row.passed);
    return deepFreeze({
      schema: READINESS_SCHEMA,
      status: ready ? 'production_package_staged_inactive' : 'production_readiness_incomplete',
      checks,
      normalizedConfig,
      productionReady: ready,
      liveActionSubmissionEnabled: false,
      activationAuthorized: false,
      activationGate: 'R461_GATE_E_ONLY',
      datasetOpened: false,
      note: 'Gate P readiness requires the qualified frozen Gate A, synthetic Stage 1, and six-population Gate C receipts. Gate B Stage 2 remains deferred until Gate D admission. This control plane can never authorize live action submission.'
    });
  }
  
  function inspectOperationalHealthR459({ config, releaseLock, killSwitch, transportStatus } = {}) {
    const checks = [];
    const add = (name, passed, detail = null) => checks.push({ name, passed: Boolean(passed), detail });
    try { validateRuntimeConfigR459(config); add('runtime_config_valid', true); }
    catch (error) { add('runtime_config_valid', false, error.issues || [String(error.message || error)]); }
    add('production_release_lock_engaged', releaseLock?.enabled === false
      && releaseLock?.code === 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED');
    add('runtime_kill_switch_engaged', killSwitch?.engaged === true && killSwitch?.canSubmit === false);
    add('transport_adapter_is_r459', transportStatus?.runtimeControlVersion === 'R459_GATE_P');
    add('transport_submission_disabled', transportStatus?.productionSubmissionEnabled === false
      && transportStatus?.actionSubmissionAllowed === false);
    const healthy = checks.every(row => row.passed);
    return deepFreeze({
      schema: 'veyra.r459_operational_health.v1',
      status: healthy ? 'healthy_locked' : 'degraded_fail_closed',
      healthy,
      checks,
      liveActionSubmissionEnabled: false,
      networkRequestsMade: false,
      datasetOpened: false,
      activationAuthorized: false
    });
  }
  
  function runControlSelfTestsR459() {
    const checks = [];
    const run = (name, fn) => {
      try { fn(); checks.push({ name, passed: true }); }
      catch (error) { checks.push({ name, passed: false, error: String(error.message || error), code: error.code || null }); }
    };
    const assert = (condition, message) => { if (!condition) throw new Error(message); };
    const valid = defaultRuntimeConfigR459();
    run('default production-staged config validates with action submission disabled', () => {
      const config = validateRuntimeConfigR459(valid);
      assert(config.controls.actionSubmissionEnabled === false && config.controls.killSwitchEngaged === true,
        'safe defaults must remain disabled and kill-switched');
    });
    run('config cannot enable action submission', () => {
      const bad = defaultRuntimeConfigR459({ controls: { ...valid.controls, actionSubmissionEnabled: true } });
      let caught = null; try { validateRuntimeConfigR459(bad); } catch (error) { caught = error; }
      assert(caught?.code === 'R459_RUNTIME_CONFIG_REJECTED', 'submission-enabled config must be rejected');
    });
    run('config cannot start with kill switch released', () => {
      const bad = defaultRuntimeConfigR459({ controls: { ...valid.controls, killSwitchEngaged: false } });
      let caught = null; try { validateRuntimeConfigR459(bad); } catch (error) { caught = error; }
      assert(caught?.code === 'R459_RUNTIME_CONFIG_REJECTED', 'released kill switch config must be rejected');
    });
    run('config rejects external endpoints', () => {
      const bad = defaultRuntimeConfigR459({ endpoints: { ...ENDPOINTS, action: 'https://example.invalid/action' } });
      let caught = null; try { validateRuntimeConfigR459(bad); } catch (error) { caught = error; }
      assert(caught?.issues?.includes('endpoint_action_must_match_same_origin_contract'),
        'external endpoint override must be rejected');
    });
    run('kill switch can engage and cannot be released before R461', () => {
      const control = createKillSwitchR459();
      assert(control.allowsSubmission() === false && control.snapshot().engaged === true, 'kill switch starts engaged');
      control.engage('test_emergency_stop');
      let caught = null; try { control.disengage(); } catch (error) { caught = error; }
      assert(caught?.code === 'R459_KILL_SWITCH_RELEASE_NOT_IMPLEMENTED', 'R459 must have no release path');
    });
    run('action request contract requires idempotency identity and expected turn', () => {
      const request = { matchId: '123', sinceLogId: '4', action: 'use_skill', skillId: '11', targetKey: 'enemy-1', expectedTurn: '9' };
      assert(inspectActionRequestContractR459({ request, requestId: 'a'.repeat(32) }).valid, 'valid idempotent request contract should pass');
      let caught = null; try { inspectActionRequestContractR459({ request, requestId: '' }); } catch (error) { caught = error; }
      assert(caught?.code === 'R459_ACTION_REQUEST_CONTRACT_REJECTED', 'missing request ID must fail closed');
    });
    run('server response classifier distinguishes acceptance, rejection and ambiguity', () => {
      assert(classifyActionResponseR459({ httpOk: true, data: { ok: true, match: { turn_no: 9 } } }) === 'accepted', 'accepted response requires ok true and match');
      assert(classifyActionResponseR459({ httpOk: false, data: { ok: false, error: 'rejected' } }) === 'rejected', 'explicit server rejection wins over HTTP status');
      assert(classifyActionResponseR459({ httpOk: true, data: { ok: true } }) === 'ambiguous', 'incomplete success response is ambiguous');
      assert(classifyActionResponseR459({ httpOk: false, data: null }) === 'ambiguous', 'missing response is ambiguous');
    });
    run('submission ledger blocks duplicates until a fresh turn is observed', () => {
      const ledger = createSubmissionLedgerR459();
      ledger.begin('123');
      assert(ledger.blockStatus('123', 9) === 'already_pending', 'pending request must block same match');
      ledger.finish('123');
      ledger.markUnknown('123', 9);
      assert(ledger.blockStatus('123', 9) === 'outcome_unknown_requires_fresh_state', 'ambiguous outcome must block same-turn retry');
      assert(ledger.reconcileFreshState('123', 9).clearedUnknownOutcome === false, 'same turn does not clear ambiguity');
      assert(ledger.blockStatus('123', 9) === 'outcome_unknown_requires_fresh_state', 'same-turn reconciliation cannot unlock retry');
      assert(ledger.reconcileFreshState('123', 10).clearedUnknownOutcome === true, 'new turn clears ambiguous outcome');
      assert(ledger.blockStatus('123', 10) === null, 'new turn becomes eligible after reconciliation');
      ledger.markRejected('123', 10);
      assert(ledger.blockStatus('123', 10) === 'server_rejected_this_turn', 'explicit rejection blocks same-turn retry');
      ledger.reconcileFreshState('123', 11);
      assert(ledger.blockStatus('123', 11) === null, 'new turn clears explicit rejection guard');
      ledger.markAccepted('123', 11);
      assert(ledger.blockStatus('123', 11) === 'already_accepted_this_turn', 'accepted action cannot be duplicated in the same turn');
    });
    run('rollback manifest pins previous engine, policy, WPR and config hashes', () => {
      const hash = char => char.repeat(64);
      const manifest = createRollbackManifestR459({
        candidate: { version: 'R459', engineSha256: hash('a'), policySha256: hash('b'), wprSha256: hash('c'), configSha256: hash('d') },
        previous: { version: 'R458', engineSha256: hash('e'), policySha256: hash('f'), wprSha256: hash('1'), configSha256: hash('2') }
      });
      assert(verifyRollbackManifestR459(manifest), 'valid rollback manifest should verify');
      assert(JSON.stringify(manifest.rollbackProcedure) === JSON.stringify(ROLLBACK_PROCEDURE),
        'created rollback manifest must contain the canonical ordered procedure');
      const skippedKillSwitch = structuredClone(manifest);
      skippedKillSwitch.rollbackProcedure[0] = 'restore_previous_engine_policy_wpr_and_config_hash_set';
      assert(!verifyRollbackManifestR459(skippedKillSwitch),
        'rollback verification must reject a substituted step even when the list still has six entries');
      const reorderedProcedure = structuredClone(manifest);
      [reorderedProcedure.rollbackProcedure[0], reorderedProcedure.rollbackProcedure[1]] =
        [reorderedProcedure.rollbackProcedure[1], reorderedProcedure.rollbackProcedure[0]];
      assert(!verifyRollbackManifestR459(reorderedProcedure),
        'rollback verification must reject reordered recovery steps');
      const sparseProcedure = structuredClone(manifest);
      sparseProcedure.rollbackProcedure = new Array(ROLLBACK_PROCEDURE.length);
      assert(!verifyRollbackManifestR459(sparseProcedure),
        'rollback verification must reject sparse procedures with missing steps');
      const semanticallyDuplicateTarget = structuredClone(manifest);
      semanticallyDuplicateTarget.rollbackTarget = Object.fromEntries(
        Object.entries(manifest.candidate).reverse()
      );
      semanticallyDuplicateTarget.rollbackTarget.engineSha256 =
        semanticallyDuplicateTarget.rollbackTarget.engineSha256.toUpperCase();
      semanticallyDuplicateTarget.rollbackTarget.auditNote = 'different serialization is not a distinct release';
      assert(!verifyRollbackManifestR459(semanticallyDuplicateTarget),
        'rollback verification must reject semantically identical release identities despite key order, hash case, or extra metadata');
      const forged = structuredClone(manifest); forged.rollbackTarget.engineSha256 = 'not-a-sha256';
      assert(!verifyRollbackManifestR459(forged), 'malformed rollback target hash must be rejected');
    });
    run('readiness can stage a package but never authorize activation', () => {
      const hash = char => char.repeat(64);
      const manifest = createRollbackManifestR459({
        candidate: { version: 'R459', engineSha256: hash('a'), policySha256: hash('b'), wprSha256: hash('c'), configSha256: hash('d') },
        previous: { version: 'R458', engineSha256: hash('e'), policySha256: hash('f'), wprSha256: hash('1'), configSha256: hash('2') }
      });
      const releaseLock = { enabled: false, code: 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED' };
      const killSwitch = createKillSwitchR459().snapshot();
      const receipts = ['syntax', 'fast', 'slow', 'transport_hard_lock', 'shadow_only', 'request_contract', 'response_classification', 'submission_ledger', 'rollback']
        .map((name, index) => ({ name, status: 'passed', receiptSha256: hash(String(index + 1)) }));
      const offlineFreezeInspection = { offlineQualification: {
        gateA: { qualified: true, frozenPolicyArtifactPresent: true, decisionRootAudit: {
          qualified: true, decisionRootAuditsVerified: true, rootActionSetAuditsVerified: true,
          rootActionSetAuditCount: 96, trainingRootCount: 48, holdoutRootCount: 48
        } },
        gateBStage1: { qualified: true, diagnosticOnly: true, allThreeOperatingConfigurationsCovered: true,
          bothSupportedModesCovered: true, pairedContestCount: 20, terminalGameCount: 40, bootstrapReplicates: 1000 },
        gateC: { qualified: true, populationMatrixComplete: true, progressReceiptIntegrityVerified: true,
          requiredPopulationCount: 6, qualifiedPopulationCount: 6, unqualifiedPopulationCount: 0 },
        gateB: { qualified: false, finalReceiptDeferredUntilGateDAdmission: true, syntheticEloRelabeled: false }
      } };
      const artifacts = { engineSha256: hash('a'), policySha256: hash('b'), wprSha256: hash('c'), configSha256: hash('d') };
      const ready = inspectReadinessR459({ config: valid, releaseLock, killSwitch,
        artifacts, offlineTestReceipts: receipts, rollbackManifest: manifest, offlineFreezeInspection });
      assert(ready.productionReady && ready.status === 'production_package_staged_inactive', 'qualified offline package checks should reach staged-inactive state');
      assert(ready.liveActionSubmissionEnabled === false && ready.activationAuthorized === false,
        'Gate P must never authorize live action submission');
      for (const field of ['engineSha256', 'policySha256', 'wprSha256', 'configSha256']) {
        const mismatchedArtifacts = { ...artifacts, [field]: hash('e') };
        const mismatchedReady = inspectReadinessR459({ config: valid, releaseLock, killSwitch,
          artifacts: mismatchedArtifacts, offlineTestReceipts: receipts,
          rollbackManifest: manifest, offlineFreezeInspection });
        assert(mismatchedReady.productionReady === false,
          `readiness must fail when rollback candidate ${field} does not match the staged artifact`);
        assert(mismatchedReady.checks.find(row => row.name === 'rollback_candidate_matches_staged_artifacts')?.passed === false,
          `readiness must report mismatched rollback candidate ${field}`);
      }
      const forgedRollback = structuredClone(manifest);
      forgedRollback.rollbackProcedure[0] = 'skip_kill_switch';
      const rollbackBlocked = inspectReadinessR459({ config: valid, releaseLock, killSwitch,
        artifacts, offlineTestReceipts: receipts, rollbackManifest: forgedRollback, offlineFreezeInspection });
      assert(rollbackBlocked.productionReady === false,
        'readiness must fail closed when any rollback step is substituted');
      assert(rollbackBlocked.checks.find(row => row.name === 'rollback_manifest_valid')?.passed === false,
        'the readiness result must report the malformed rollback procedure');
      assert(rollbackBlocked.liveActionSubmissionEnabled === false);
      assert(rollbackBlocked.activationAuthorized === false);
      const missingGateC = structuredClone(offlineFreezeInspection);
      missingGateC.offlineQualification.gateC.qualifiedPopulationCount = 5;
      const blocked = inspectReadinessR459({ config: valid, releaseLock, killSwitch,
        artifacts, offlineTestReceipts: receipts, rollbackManifest: manifest, offlineFreezeInspection: missingGateC });
      assert(blocked.productionReady === false, 'readiness must fail when any Gate C population is missing');
    });
    run('operational health reports a locked healthy adapter without network access', () => {
      const health = inspectOperationalHealthR459({ config: valid,
        releaseLock: { enabled: false, code: 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED' },
        killSwitch: createKillSwitchR459().snapshot(),
        transportStatus: { runtimeControlVersion: 'R459_GATE_P', productionSubmissionEnabled: false, actionSubmissionAllowed: false }
      });
      assert(health.healthy && health.status === 'healthy_locked' && health.networkRequestsMade === false,
        'health must verify safe staged state without making requests');
    });
    return Object.freeze({ schema: 'veyra.r459_control_self_test.v1', passed: checks.length > 0 && checks.every(row => row.passed),
      checks, checkCount: checks.length, passedCount: checks.filter(row => row.passed).length,
      productionSubmissionEnabled: false, activationAuthorized: false });
  }
  
  module.exports = {
    CONFIG_SCHEMA, READINESS_SCHEMA, ROLLBACK_SCHEMA, ENDPOINTS,
    defaultRuntimeConfigR459, validateRuntimeConfigR459, createKillSwitchR459,
    createRollbackManifestR459, verifyRollbackManifestR459,
    inspectActionRequestContractR459, classifyActionResponseR459, createSubmissionLedgerR459,
    inspectReadinessR459, inspectOperationalHealthR459, runControlSelfTestsR459
  };

