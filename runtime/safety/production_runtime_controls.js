
  'use strict';
  
  // R459 Gate P preparation: an additional fail-closed operational control plane.
  // It can validate/stage a production package and engage a kill switch, but it
  // deliberately has no API to authorize or enable live action submission.
  
  const CONFIG_SCHEMA = 'veyra.r459_production_runtime_config.v1';
  const READINESS_SCHEMA = 'veyra.r459_production_readiness.v1';
  const ROLLBACK_SCHEMA = 'veyra.r459_rollback_manifest.v1';
  const REQUIRED_ROLLBACK_PROCEDURE = Object.freeze([
    'engage_kill_switch',
    'stop_current_pollers',
    'restore_previous_engine_policy_wpr_and_config_hash_set',
    'verify_previous_hashes',
    'run_offline_health_and_shadow_smoke_tests',
    'keep_live_action_submission_disabled_until_final_model_acceptance_and_runtime_checks'
  ]);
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
  const R459_OBJECT = Object;
  const R459_ARRAY = Array;
  const R459_REGEXP = RegExp;
  const R459_STRING = String;
  const R459_REFLECT = Reflect;
  const R459_ERROR = Error;
  const R459_ERROR_PROTOTYPE = Error.prototype;
  const R459_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = R459_OBJECT.getOwnPropertyDescriptor;
  const R459_OBJECT_GET_PROTOTYPE_OF = R459_OBJECT.getPrototypeOf;
  const R459_OBJECT_CREATE = R459_OBJECT.create;
  const R459_OBJECT_FREEZE = R459_OBJECT.freeze;
  const R459_OBJECT_DEFINE_PROPERTY = R459_OBJECT.defineProperty;
  const R459_OBJECT_PROTOTYPE = R459_OBJECT.prototype;
  const R459_OBJECT_HAS_OWN_PROPERTY = R459_OBJECT_PROTOTYPE.hasOwnProperty;
  const R459_ARRAY_IS_ARRAY = R459_ARRAY.isArray;
  const R459_ARRAY_PROTOTYPE = R459_ARRAY.prototype;
  const R459_ARRAY_PUSH = R459_ARRAY_PROTOTYPE.push;
  const R459_ARRAY_JOIN = R459_ARRAY_PROTOTYPE.join;
  const R459_NUMBER = Number;
  const R459_NUMBER_IS_SAFE_INTEGER = R459_NUMBER.isSafeInteger;
  const R459_REGEXP_TEST = R459_REGEXP.prototype.test;
  const R459_STRING_TRIM = R459_STRING.prototype.trim;
  const R459_REFLECT_APPLY = R459_REFLECT.apply;
  const R459_MATCH_ID_RE = /^[1-9][0-9]*$/;
  const R459_UNSIGNED_INTEGER_RE = /^(?:0|[1-9][0-9]*)$/;
  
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
  
  function createKillSwitchR459({ initialReason = 'R459_GATE_P_STAGED; production submission remains disabled' } = {}) {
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
      const error = new Error('R459 has no kill-switch release operation; this module cannot enable production submission');
      error.code = 'R459_KILL_SWITCH_RELEASE_NOT_IMPLEMENTED';
      error.requestSent = false;
      throw error;
    }
    function snapshot() {
      return Object.freeze({ engaged, reason, sequence, canSubmit: false,
        modelAcceptanceRequired: true, schema: 'veyra.r459_kill_switch_state.v1' });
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
    if (JSON.stringify(current) === JSON.stringify(rollbackTarget)) {
      const error = new Error('rollback target must identify a distinct prior release');
      error.code = 'R459_ROLLBACK_TARGET_NOT_DISTINCT';
      throw error;
    }
    return deepFreeze({
      schema: ROLLBACK_SCHEMA,
      status: 'rollback_target_pinned',
      candidate: current,
      rollbackTarget,
      productionSubmissionEnabled: false,
      rollbackProcedure: [...REQUIRED_ROLLBACK_PROCEDURE]
    });
  }
  
  function verifyRollbackManifestR459(manifest) {
    try {
      assertRecord(manifest, 'rollbackManifest');
      if (manifest.schema !== ROLLBACK_SCHEMA || manifest.status !== 'rollback_target_pinned'
          || manifest.productionSubmissionEnabled !== false || !Array.isArray(manifest.rollbackProcedure)
          || manifest.rollbackProcedure.length !== REQUIRED_ROLLBACK_PROCEDURE.length
          || !manifest.rollbackProcedure.every((step, index) => step === REQUIRED_ROLLBACK_PROCEDURE[index])) {
        return false;
      }
      const normalizeIdentity = (row, name) => {
        assertRecord(row, name);
        const version = typeof row.version === 'string' ? row.version : '';
        if (!version.trim()) throw new TypeError(`${name}.version is required`);
        return {
          version,
          engineSha256: assertSha(row.engineSha256, `${name}.engineSha256`),
          policySha256: assertSha(row.policySha256, `${name}.policySha256`),
          wprSha256: assertSha(row.wprSha256, `${name}.wprSha256`),
          configSha256: assertSha(row.configSha256, `${name}.configSha256`)
        };
      };
      const candidate = normalizeIdentity(manifest.candidate, 'candidate');
      const rollbackTarget = normalizeIdentity(manifest.rollbackTarget, 'rollbackTarget');
      // Compare canonical fields rather than serialized object layout. Key
      // insertion order must never turn an identical release into a rollback.
      return !['version', 'engineSha256', 'policySha256', 'wprSha256', 'configSha256']
        .every(field => candidate[field] === rollbackTarget[field]);
    } catch (_) { return false; }
  }
  
  function r459IntrinsicIntegrityIntact() {
    return Object === R459_OBJECT
      && R459_OBJECT.getOwnPropertyDescriptor === R459_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR
      && R459_OBJECT.getPrototypeOf === R459_OBJECT_GET_PROTOTYPE_OF
      && R459_OBJECT.create === R459_OBJECT_CREATE
      && R459_OBJECT.freeze === R459_OBJECT_FREEZE
      && R459_OBJECT.defineProperty === R459_OBJECT_DEFINE_PROPERTY
      && R459_OBJECT.prototype === R459_OBJECT_PROTOTYPE
      && R459_OBJECT_PROTOTYPE.hasOwnProperty === R459_OBJECT_HAS_OWN_PROPERTY
      && Array === R459_ARRAY
      && R459_ARRAY.isArray === R459_ARRAY_IS_ARRAY
      && R459_ARRAY.prototype === R459_ARRAY_PROTOTYPE
      && R459_ARRAY_PROTOTYPE.push === R459_ARRAY_PUSH
      && R459_ARRAY_PROTOTYPE.join === R459_ARRAY_JOIN
      && Number === R459_NUMBER
      && R459_NUMBER.isSafeInteger === R459_NUMBER_IS_SAFE_INTEGER
      && RegExp === R459_REGEXP
      && R459_REGEXP.prototype.test === R459_REGEXP_TEST
      && String === R459_STRING
      && R459_STRING.prototype.trim === R459_STRING_TRIM
      && Reflect === R459_REFLECT
      && R459_REFLECT.apply === R459_REFLECT_APPLY
      && Error === R459_ERROR
      && R459_ERROR.prototype === R459_ERROR_PROTOTYPE;
  }

  function r459EnsureIntrinsicIntegrity() {
    if (r459IntrinsicIntegrityIntact()) return;
    const error = new R459_ERROR('R459 request validation detected same-realm intrinsic mutation');
    R459_OBJECT_DEFINE_PROPERTY(error, 'code', {
      value: 'R459_INTRINSIC_MUTATION_DETECTED',
      writable: true,
      enumerable: true,
      configurable: true
    });
    throw error;
  }

  function r459AddIssue(issues, issue) {
    r459EnsureIntrinsicIntegrity();
    // Define the local array slot directly so a newly installed inherited
    // numeric setter cannot observe or redirect validator bookkeeping.
    R459_OBJECT_DEFINE_PROPERTY(issues, R459_STRING(issues.length), {
      value: issue,
      writable: true,
      enumerable: true,
      configurable: true
    });
  }

  function r459Apply(fn, receiver, args) {
    return R459_REFLECT_APPLY(fn, receiver, args);
  }

  function r459RegexTest(pattern, value) {
    return r459Apply(R459_REGEXP_TEST, pattern, [value]);
  }

  function r459OwnDataField(record, field) {
    let descriptor;
    try {
      descriptor = R459_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(record, field);
    } catch (_) {
      // Proxy traps can run even when reflection throws. Revalidate before
      // returning to any code that may use captured/ambient shared intrinsics.
      r459EnsureIntrinsicIntegrity();
      return { status: 'uninspectable' };
    }
    // This check is required after both successful and throwing Proxy traps.
    r459EnsureIntrinsicIntegrity();
    if (!descriptor) return { status: 'missing' };
    if (!r459Apply(R459_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      return { status: 'accessor' };
    }
    return { status: 'data', value: descriptor.value };
  }

  function r459IsPlainRecord(value) {
    if (value === null || typeof value !== 'object') return false;

    let isArray;
    try {
      isArray = R459_ARRAY_IS_ARRAY(value);
    } catch (_) {
      r459EnsureIntrinsicIntegrity();
      return false;
    }
    r459EnsureIntrinsicIntegrity();
    if (isArray) return false;

    let prototype;
    try {
      prototype = R459_OBJECT_GET_PROTOTYPE_OF(value);
    } catch (_) {
      r459EnsureIntrinsicIntegrity();
      return false;
    }
    r459EnsureIntrinsicIntegrity();
    return prototype === R459_OBJECT_PROTOTYPE || prototype === null;
  }

  function r459IsCanonicalSafeDecimal(value, allowZero) {
    if (typeof value !== 'string' || value.length === 0 || value.length > 16) return false;
    const pattern = allowZero ? R459_UNSIGNED_INTEGER_RE : R459_MATCH_ID_RE;
    if (!r459RegexTest(pattern, value)) return false;
    const numeric = R459_NUMBER(value);
    return R459_NUMBER_IS_SAFE_INTEGER(numeric) && (allowZero || numeric > 0);
  }

  function inspectActionRequestContractR459(options = {}) {
    r459EnsureIntrinsicIntegrity();
    const issues = [];
    let request = null;
    let requestId = null;

    if (!r459IsPlainRecord(options)) {
      r459AddIssue(issues, 'options_must_be_a_plain_object');
    } else {
      const requestOption = r459OwnDataField(options, 'request');
      const requestIdOption = r459OwnDataField(options, 'requestId');
      if (requestOption.status !== 'data') r459AddIssue(issues, 'request_option_must_be_own_data');
      else request = requestOption.value;
      if (requestIdOption.status !== 'data') r459AddIssue(issues, 'request_id_option_must_be_own_data');
      else requestId = requestIdOption.value;
    }

    if (typeof requestId !== 'string'
        || !r459RegexTest(/^[a-f0-9]{32}$/i, requestId)) {
      r459AddIssue(issues, 'request_id_must_be_32_hex_characters');
    }

    const rowIsPlain = r459IsPlainRecord(request);
    if (!rowIsPlain) r459AddIssue(issues, 'request_must_be_a_plain_object');
    const fields = R459_OBJECT_CREATE(null);
    if (rowIsPlain) {
      const requiredFields = [
        'matchId', 'sinceLogId', 'action', 'skillId', 'targetKey', 'expectedTurn'
      ];
      for (let index = 0; index < requiredFields.length; index += 1) {
        const field = requiredFields[index];
        const read = r459OwnDataField(request, field);
        if (read.status !== 'data') {
          r459AddIssue(issues, 'request_' + field + '_must_be_own_data');
        } else {
          fields[field] = read.value;
        }
      }
    }

    if (r459IsCanonicalSafeDecimal(fields.matchId, false) !== true) {
      r459AddIssue(issues, 'match_id_must_be_canonical_positive_safe_integer');
    }
    if (r459IsCanonicalSafeDecimal(fields.sinceLogId, true) !== true) {
      r459AddIssue(issues, 'since_log_id_must_be_canonical_nonnegative_safe_integer');
    }
    if (fields.action !== 'use_skill') r459AddIssue(issues, 'action_must_be_use_skill');
    if (typeof fields.skillId !== 'string'
        || r459Apply(R459_STRING_TRIM, fields.skillId, []).length === 0) {
      r459AddIssue(issues, 'skill_id_required');
    }
    if (typeof fields.targetKey !== 'string') r459AddIssue(issues, 'target_key_must_be_string');
    if (r459IsCanonicalSafeDecimal(fields.expectedTurn, true) !== true) {
      r459AddIssue(issues, 'expected_turn_must_be_canonical_nonnegative_safe_integer');
    }

    if (issues.length) {
      r459EnsureIntrinsicIntegrity();
      const issueText = r459Apply(R459_ARRAY_JOIN, issues, [', ']);
      const error = new R459_ERROR(`R459 action request contract rejected: ${issueText}`);
      R459_OBJECT_DEFINE_PROPERTY(error, 'code', {
        value: 'R459_ACTION_REQUEST_CONTRACT_REJECTED',
        writable: true,
        enumerable: true,
        configurable: true
      });
      R459_OBJECT_DEFINE_PROPERTY(error, 'issues', {
        value: issues,
        writable: true,
        enumerable: true,
        configurable: true
      });
      throw error;
    }

    // Return only the validated wire fields. Do not spread the caller's record
    // or retain unvalidated nested evidence objects.
    r459EnsureIntrinsicIntegrity();
    const validatedRequest = R459_OBJECT_FREEZE({
      matchId: fields.matchId,
      sinceLogId: fields.sinceLogId,
      action: fields.action,
      skillId: fields.skillId,
      targetKey: fields.targetKey,
      expectedTurn: fields.expectedTurn
    });
    return R459_OBJECT_FREEZE({ valid: true, requestId, request: validatedRequest });
  }

  function classifyActionResponseR459({ httpOk, data } = {}) {
    if (isRecord(data) && data.ok === false) return 'rejected';
    if (httpOk === true && isRecord(data) && data.ok === true && isRecord(data.match)) return 'accepted';
    return 'ambiguous';
  }
  
  function exactReconciliationTurnR459(value, name) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
      const error = new TypeError(`${name} must be a nonnegative JSON-number safe integer`);
      error.code = 'R459_RECONCILIATION_INPUT_INVALID';
      throw error;
    }
    return value;
  }

  function createSubmissionLedgerR459() {
    const acceptedTurnByMatch = new Map();
    const rejectedTurnByMatch = new Map();
    const unknownOutcomeByMatch = new Map();
    const outcomeCursorByMatch = new Map();
    const pendingMatches = new Set();
    function recordOutcomeCursor(matchId, sinceLogId) {
      const key = String(matchId);
      let cursor = null;
      if (typeof sinceLogId === 'number' && Number.isSafeInteger(sinceLogId) && sinceLogId >= 0) {
        cursor = sinceLogId;
      } else if (typeof sinceLogId === 'string' && /^(0|[1-9][0-9]*)$/.test(sinceLogId)) {
        const parsed = Number(sinceLogId);
        if (Number.isSafeInteger(parsed)) cursor = parsed;
      }
      // R245 requests serialize the validated numeric cursor as canonical
      // decimal text. Preserve that exact representation only; never let
      // null, booleans, blanks, arrays or objects become cursor zero.
      outcomeCursorByMatch.set(key, cursor);
    }
    function blockStatus(matchId, turnNo, reconciliationEvidence = null) {
      const key = String(matchId), turn = exactReconciliationTurnR459(turnNo, 'turnNo');
      if (pendingMatches.has(key)) return 'already_pending';

      // Enforce reconciliation at the ledger boundary, not only in the
      // polling shell. Direct callers of the one-turn runner must not submit
      // on a later turn while an earlier outcome lacks matching cursor proof.
      const reconciliation = reconcileFreshState(key, turn, reconciliationEvidence);
      if (reconciliation.reconciliationBlocked) return 'reconciliation_blocked';
      if (acceptedTurnByMatch.get(key) === turn) return 'already_accepted_this_turn';
      if (rejectedTurnByMatch.get(key) === turn) return 'server_rejected_this_turn';
      if (unknownOutcomeByMatch.get(key) === turn) return 'outcome_unknown_requires_fresh_state';
      if (acceptedTurnByMatch.has(key) || rejectedTurnByMatch.has(key) || unknownOutcomeByMatch.has(key)) {
        return 'reconciliation_blocked';
      }
      return null;
    }
    function reconcileFreshState(matchId, currentTurnNo, evidence = null) {
      const key = String(matchId), turn = exactReconciliationTurnR459(currentTurnNo, 'currentTurnNo');
      const unknownTurn = unknownOutcomeByMatch.get(key);
      const acceptedTurn = acceptedTurnByMatch.get(key);
      const rejectedTurn = rejectedTurnByMatch.get(key);
      const outcomeTurns = [unknownTurn, acceptedTurn, rejectedTurn].filter(value => value != null);
      const hasPendingOutcome = outcomeTurns.length > 0;
      const expectedCursor = outcomeCursorByMatch.get(key);
      const evidenceCursor = evidence?.cursor?.sinceLogId;
      const evidenceTurn = evidence?.turnNo;
      const evidenceValid = isRecord(evidence)
        && evidence.matchId === key
        && Number.isSafeInteger(evidenceTurn) && evidenceTurn >= 0 && evidenceTurn === turn
        && evidence.cursor?.assessed === true
        && evidence.cursor?.status === 'contiguous_response_batch_only'
        && expectedCursor != null
        && Number.isSafeInteger(evidenceCursor) && evidenceCursor >= 0
        && evidenceCursor === expectedCursor;
      // A state from an older turn is not advancement. Reconciliation requires
      // every still-recorded outcome turn to be strictly behind this snapshot.
      const sameOutcomeTurn = outcomeTurns.some(outcomeTurn => turn === outcomeTurn);
      const turnAdvanced = hasPendingOutcome && outcomeTurns.every(outcomeTurn => turn > outcomeTurn);
      const cleared = hasPendingOutcome && turnAdvanced && evidenceValid;
      if (cleared) {
        unknownOutcomeByMatch.delete(key);
        rejectedTurnByMatch.delete(key);
        acceptedTurnByMatch.delete(key);
        outcomeCursorByMatch.delete(key);
      }
      return {
        clearedUnknownOutcome: cleared && unknownTurn != null && turn !== unknownTurn,
        reconciliationBlocked: hasPendingOutcome && !sameOutcomeTurn && !cleared,
        reconciliationBlockReason: hasPendingOutcome && !sameOutcomeTurn && !cleared
          ? (turnAdvanced
            ? 'fresh_contiguous_match_bound_cursor_evidence_required'
            : 'outcome_turn_not_proven_advanced') : null,
        expectedSinceLogId: expectedCursor ?? null,
        unknownOutcomeTurnNo: unknownOutcomeByMatch.get(key) ?? null,
        acceptedTurnNo: acceptedTurnByMatch.get(key) ?? null,
        rejectedTurnNo: rejectedTurnByMatch.get(key) ?? null
      };
    }
    return Object.freeze({
      blockStatus,
      begin: matchId => pendingMatches.add(String(matchId)),
      finish: matchId => pendingMatches.delete(String(matchId)),
      markAccepted: (matchId, turnNo, sinceLogId = null) => {
        const key = String(matchId), turn = exactReconciliationTurnR459(turnNo, 'turnNo');
        acceptedTurnByMatch.set(key, turn); rejectedTurnByMatch.delete(key); unknownOutcomeByMatch.delete(key);
        recordOutcomeCursor(key, sinceLogId);
      },
      markRejected: (matchId, turnNo, sinceLogId = null) => {
        const key = String(matchId);
        acceptedTurnByMatch.delete(key);
        unknownOutcomeByMatch.delete(key);
        rejectedTurnByMatch.set(key, exactReconciliationTurnR459(turnNo, 'turnNo'));
        recordOutcomeCursor(key, sinceLogId);
      },
      markUnknown: (matchId, turnNo, sinceLogId = null) => {
        const key = String(matchId);
        acceptedTurnByMatch.delete(key);
        rejectedTurnByMatch.delete(key);
        unknownOutcomeByMatch.set(key, exactReconciliationTurnR459(turnNo, 'turnNo'));
        recordOutcomeCursor(key, sinceLogId);
      },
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
    add('rollback_manifest_valid', verifyRollbackManifestR459(rollbackManifest));
    const ready = checks.every(row => row.passed);
    return deepFreeze({
      schema: READINESS_SCHEMA,
      status: ready ? 'production_package_staged_inactive' : 'production_readiness_incomplete',
      checks,
      normalizedConfig,
      productionReady: ready,
      liveActionSubmissionEnabled: false,
      modelAccepted: false,
      modelAcceptanceRequired: true,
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
      modelAccepted: false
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
    run('action request contract rejects noncanonical and unsafe decimal identities', () => {
      const request = { matchId: '123', sinceLogId: '4', action: 'use_skill', skillId: '11', targetKey: '', expectedTurn: '9' };
      const requestId = 'a'.repeat(32);
      const expectRejected = (candidate, label) => {
        let caught = null;
        try { inspectActionRequestContractR459({ request: candidate, requestId }); }
        catch (error) { caught = error; }
        assert(caught?.code === 'R459_ACTION_REQUEST_CONTRACT_REJECTED',
          label + ' must fail the action request contract');
      };

      expectRejected({ ...request, matchId: '000123' }, 'leading-zero match ID');
      expectRejected({ ...request, matchId: '9007199254740992' }, 'unsafe match ID');
      expectRejected({ ...request, sinceLogId: '00' }, 'leading-zero response cursor');
      expectRejected({ ...request, sinceLogId: '9007199254740992' }, 'unsafe response cursor');
      expectRejected({ ...request, expectedTurn: '09' }, 'leading-zero expected turn');
      expectRejected({ ...request, expectedTurn: '9007199254740992' }, 'unsafe expected turn');

      const maximumSafe = '9007199254740991';
      const boundary = {
        ...request, matchId: maximumSafe, sinceLogId: maximumSafe, expectedTurn: maximumSafe
      };
      assert(inspectActionRequestContractR459({ request: boundary, requestId }).valid,
        'the canonical maximum safe integer is accepted for each decimal field');
    });
    run('action request contract reads own data only and never coerces hostile values', () => {
      const request = { matchId: '123', sinceLogId: '4', action: 'use_skill', skillId: '11', targetKey: '', expectedTurn: '9' };
      const requestId = 'b'.repeat(32);
      let getterCalls = 0;
      const accessorRequest = { ...request };
      Object.defineProperty(accessorRequest, 'matchId', {
        enumerable: true,
        get() { getterCalls += 1; return '123'; }
      });
      let caught = null;
      try { inspectActionRequestContractR459({ request: accessorRequest, requestId }); }
      catch (error) { caught = error; }
      assert(caught?.code === 'R459_ACTION_REQUEST_CONTRACT_REJECTED',
        'an accessor-backed request field must fail closed');
      assert(getterCalls === 0, 'request validation must not invoke an accessor');

      let coercionCalls = 0;
      const coercibleRequest = {
        ...request,
        matchId: { toString() { coercionCalls += 1; return '123'; } }
      };
      caught = null;
      try { inspectActionRequestContractR459({ request: coercibleRequest, requestId }); }
      catch (error) { caught = error; }
      assert(caught?.code === 'R459_ACTION_REQUEST_CONTRACT_REJECTED',
        'object-valued identifiers must fail closed');
      assert(coercionCalls === 0, 'request validation must not coerce object-valued identifiers');

      let optionsGetterCalls = 0;
      const accessorOptions = {};
      Object.defineProperty(accessorOptions, 'request', {
        get() { optionsGetterCalls += 1; return request; }
      });
      caught = null;
      try { inspectActionRequestContractR459(accessorOptions); }
      catch (error) { caught = error; }
      assert(caught?.code === 'R459_ACTION_REQUEST_CONTRACT_REJECTED',
        'an accessor-backed options field must fail closed');
      assert(optionsGetterCalls === 0, 'request options must be read through own data descriptors');
    });
    run('action request contract rejects Proxy traps that mutate captured intrinsics', () => {
      const originalCreate = Object.create;
      const originalFreeze = Object.freeze;
      const originalDefineProperty = Object.defineProperty;
      const originalPush = Array.prototype.push;
      const request = { matchId: '123', sinceLogId: '4', action: 'use_skill', skillId: '11', targetKey: '', expectedTurn: '9' };
      const requestId = 'c'.repeat(32);
      let poisonedMethodCalls = 0;
      const poisonIntrinsics = () => {
        Object.create = function () { poisonedMethodCalls += 1; return {}; };
        Object.freeze = function (value) { poisonedMethodCalls += 1; return value; };
        Object.defineProperty = function () { poisonedMethodCalls += 1; throw new Error('poisoned defineProperty'); };
        Array.prototype.push = function () { poisonedMethodCalls += 1; return 0; };
      };
      const restoreIntrinsics = () => {
        Object.create = originalCreate;
        Object.freeze = originalFreeze;
        Object.defineProperty = originalDefineProperty;
        Array.prototype.push = originalPush;
      };

      let caught = null;
      try {
        const optionsProxy = new Proxy({}, {
          getPrototypeOf() {
            poisonIntrinsics();
            return Object.prototype;
          }
        });
        inspectActionRequestContractR459(optionsProxy);
      } catch (error) {
        caught = error;
      } finally {
        restoreIntrinsics();
      }
      assert(caught?.code === 'R459_INTRINSIC_MUTATION_DETECTED',
        'successful options getPrototypeOf trap mutation must abort validation');
      assert(poisonedMethodCalls === 0,
        'validation must not call Object.create/freeze/defineProperty or Array.push after trap mutation');

      caught = null;
      try {
        const requestProxy = new Proxy(request, {
          getOwnPropertyDescriptor(target, field) {
            if (field === 'matchId') {
              poisonIntrinsics();
              throw new Error('descriptor trap failed after intrinsic mutation');
            }
            return Reflect.getOwnPropertyDescriptor(target, field);
          }
        });
        inspectActionRequestContractR459({ request: requestProxy, requestId });
      } catch (error) {
        caught = error;
      } finally {
        restoreIntrinsics();
      }
      assert(caught?.code === 'R459_INTRINSIC_MUTATION_DETECTED',
        'throwing request descriptor trap mutation must abort validation');
      assert(poisonedMethodCalls === 0,
        'throwing proxy traps must not reach ambient projection or bookkeeping methods');
    });
    run('server response classifier distinguishes acceptance, rejection and ambiguity', () => {
      assert(classifyActionResponseR459({ httpOk: true, data: { ok: true, match: { turn_no: 9 } } }) === 'accepted', 'accepted response requires ok true and match');
      assert(classifyActionResponseR459({ httpOk: false, data: { ok: false, error: 'rejected' } }) === 'rejected', 'explicit server rejection wins over HTTP status');
      assert(classifyActionResponseR459({ httpOk: true, data: { ok: true } }) === 'ambiguous', 'incomplete success response is ambiguous');
      assert(classifyActionResponseR459({ httpOk: false, data: null }) === 'ambiguous', 'missing response is ambiguous');
    });
    run('submission ledger requires exact cursor reconciliation before advancing turns', () => {
      const ledger = createSubmissionLedgerR459();
      ledger.begin('123');
      assert(ledger.blockStatus('123', 9) === 'already_pending', 'pending request must block same match');
      ledger.finish('123');
      ledger.markUnknown('123', 9, 4);
      assert(ledger.blockStatus('123', 9) === 'outcome_unknown_requires_fresh_state', 'ambiguous outcome must block same-turn retry');
      assert(ledger.reconcileFreshState('123', 9).clearedUnknownOutcome === false, 'same turn does not clear ambiguity');
      assert(ledger.blockStatus('123', 9) === 'outcome_unknown_requires_fresh_state', 'same-turn reconciliation cannot unlock retry');

      const wrongCursor = { matchId: '123', turnNo: 10, cursor: { assessed: true, status: 'contiguous_response_batch_only', sinceLogId: 3 } };
      assert(ledger.blockStatus('123', 10, wrongCursor) === 'reconciliation_blocked', 'wrong cursor cannot authorize a later-turn submission');
      assert(ledger.blockStatus('123', 10) === 'reconciliation_blocked', 'missing evidence cannot authorize a later-turn submission');
      const matchingCursor = { matchId: '123', turnNo: 10, cursor: { assessed: true, status: 'contiguous_response_batch_only', sinceLogId: 4 } };
      assert(ledger.blockStatus('123', 10, matchingCursor) === null, 'later turn plus exact contiguous cursor evidence clears ambiguity');

      ledger.markRejected('123', 10, 5);
      assert(ledger.blockStatus('123', 10) === 'server_rejected_this_turn', 'explicit rejection blocks same-turn retry');
      assert(ledger.blockStatus('123', 11) === 'reconciliation_blocked', 'later turn still requires exact cursor evidence');
      const rejectionEvidence = { matchId: '123', turnNo: 11, cursor: { assessed: true, status: 'contiguous_response_batch_only', sinceLogId: 5 } };
      assert(ledger.blockStatus('123', 11, rejectionEvidence) === null, 'exact later-turn cursor evidence clears rejection guard');

      ledger.markAccepted('123', 11, 6);
      assert(ledger.blockStatus('123', 11) === 'already_accepted_this_turn', 'accepted action cannot be duplicated in the same turn');
      assert(ledger.blockStatus('123', 12) === 'reconciliation_blocked', 'accepted prior turn cannot be skipped without reconciliation');
      const acceptedEvidence = { matchId: '123', turnNo: 12, cursor: { assessed: true, status: 'contiguous_response_batch_only', sinceLogId: 6 } };
      assert(ledger.blockStatus('123', 12, acceptedEvidence) === null, 'exact later-turn cursor evidence clears accepted guard');

      ledger.markUnknown('123', 12);
      const missingCursorEvidence = { matchId: '123', turnNo: 13, cursor: { assessed: true, status: 'contiguous_response_batch_only', sinceLogId: 0 } };
      assert(ledger.blockStatus('123', 13, missingCursorEvidence) === 'reconciliation_blocked',
        'an outcome recorded without its original cursor cannot be reconciled using an arbitrary cursor');
    });
    run('rollback manifest pins previous engine, policy, WPR and config hashes', () => {
      const hash = char => char.repeat(64);
      const manifest = createRollbackManifestR459({
        candidate: { version: 'R459', engineSha256: hash('a'), policySha256: hash('b'), wprSha256: hash('c'), configSha256: hash('d') },
        previous: { version: 'R458', engineSha256: hash('e'), policySha256: hash('f'), wprSha256: hash('1'), configSha256: hash('2') }
      });
      assert(verifyRollbackManifestR459(manifest), 'valid rollback manifest should verify');
      const forged = structuredClone(manifest); forged.rollbackTarget.engineSha256 = 'not-a-sha256';
      assert(!verifyRollbackManifestR459(forged), 'malformed rollback target hash must be rejected');
      const missingKillSwitch = structuredClone(manifest);
      missingKillSwitch.rollbackProcedure[0] = 'skip_kill_switch';
      assert(!verifyRollbackManifestR459(missingKillSwitch), 'rollback must reject a procedure that omits kill-switch engagement');
      const reorderedProcedure = structuredClone(manifest);
      [reorderedProcedure.rollbackProcedure[0], reorderedProcedure.rollbackProcedure[1]] =
        [reorderedProcedure.rollbackProcedure[1], reorderedProcedure.rollbackProcedure[0]];
      assert(!verifyRollbackManifestR459(reorderedProcedure), 'rollback must preserve the exact safe step order');
      const sameReleaseDifferentKeyOrder = structuredClone(manifest);
      sameReleaseDifferentKeyOrder.rollbackTarget =
        Object.fromEntries(Object.entries(manifest.candidate).reverse());
      assert(!verifyRollbackManifestR459(sameReleaseDifferentKeyOrder),
        'identical release identities must remain identical regardless of object key insertion order');
    });
    run('readiness can stage a package but cannot substitute for final model acceptance', () => {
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
      assert(ready.liveActionSubmissionEnabled === false && ready.modelAccepted === false,
        'Gate P must never authorize live action submission');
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
      productionSubmissionEnabled: false, modelAccepted: false });
  }
  
  module.exports = {
    CONFIG_SCHEMA, READINESS_SCHEMA, ROLLBACK_SCHEMA, ENDPOINTS,
    defaultRuntimeConfigR459, validateRuntimeConfigR459, createKillSwitchR459,
    createRollbackManifestR459, verifyRollbackManifestR459,
    inspectActionRequestContractR459, classifyActionResponseR459, createSubmissionLedgerR459,
    inspectReadinessR459, inspectOperationalHealthR459, runControlSelfTestsR459
  };

