const PANEL_SET = Set;
const PANEL_SET_ADD = PANEL_SET.prototype.add;
const PANEL_REFLECT_APPLY = Reflect.apply;

function panelSetFromArray(values) {
  const result = new PANEL_SET();
  for (let index = 0; index < values.length; index += 1) {
    PANEL_REFLECT_APPLY(PANEL_SET_ADD, result, [values[index]]);
  }
  return result;
}

export function mountVeyraStatusPanel({
  root,
  client,
  documentRef = globalThis.document,
  setIntervalImpl = globalThis.setInterval,
  clearIntervalImpl = globalThis.clearInterval,
  refreshIntervalMs = 1000
} = {}) {
  if (!root || !client || typeof client.getStatus !== 'function') {
    throw new TypeError('root and a Veyra client are required');
  }
  if (!Number.isSafeInteger(refreshIntervalMs) || refreshIntervalMs < 250 || refreshIntervalMs > 30000) {
    throw new TypeError('refreshIntervalMs must be an integer from 250 to 30000');
  }
  if ((typeof setIntervalImpl === 'function') !== (typeof clearIntervalImpl === 'function')) {
    throw new TypeError('setIntervalImpl and clearIntervalImpl must be supplied together');
  }
  let destroyed = false;
  let refreshTimer = null;
  let refreshScheduled = false;
  const doc = documentRef;
  const host = doc.createElement('section');
  host.setAttribute('aria-label', 'VEYRA controller status');
  const shadow = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
  const title = doc.createElement('strong');
  title.textContent = 'VEYRA';
  const status = doc.createElement('pre');
  status.setAttribute('aria-live', 'polite');

  // Explicit session identity is entered in the isolated panel, not through
  // native browser prompts. Values are held only in this panel instance and
  // cleared as soon as Start succeeds; the fresh same-response Engine checks
  // remain authoritative and reject any mismatch.
  const pinControls = doc.createElement('div');
  pinControls.setAttribute('aria-label', 'Session setup and decision preview');
  const accountLabel = doc.createElement('label');
  accountLabel.textContent = 'Your game account ID';
  const accountInput = doc.createElement('input');
  accountInput.type = 'text';
  accountInput.maxLength = 128;
  accountInput.setAttribute('autocomplete', 'off');
  accountInput.setAttribute('autocapitalize', 'off');
  accountInput.setAttribute('spellcheck', 'false');
  accountInput.setAttribute('aria-label', 'Your game account ID');
  accountInput.setAttribute('data-veyra-account-pin', 'true');
  accountLabel.appendChild(accountInput);
  const sideLabel = doc.createElement('label');
  sideLabel.textContent = 'Your battle side';
  const sideSelect = doc.createElement('select');
  sideSelect.setAttribute('aria-label', 'Your battle side');
  sideSelect.setAttribute('data-veyra-side-pin', 'true');
  const sideOptions = [['', 'Choose your side'], ['ally', 'Ally'], ['enemy', 'Enemy']];
  for (let optionIndex = 0; optionIndex < sideOptions.length; optionIndex += 1) {
    const optionSpec = sideOptions[optionIndex];
    const option = doc.createElement('option');
    option.value = optionSpec[0];
    option.textContent = optionSpec[1];
    sideSelect.appendChild(option);
  }
  sideLabel.appendChild(sideSelect);
  accountInput.addEventListener('input', render);
  sideSelect.addEventListener('change', render);
  const readOnlyNote = doc.createElement('p');
  readOnlyNote.textContent = 'Shadow mode is read-only for gameplay actions. A tab visibility change stops Shadow polling only; page navigation or global Stop also cancels unattended matchmaking. Select Start shadow again when you return. Unattended matchmaking stays unavailable without a supported target-page adapter. Remove from this page tears down this page instance; remove the userscript in its manager to uninstall it permanently.';
  const decisionPreview = doc.createElement('section');
  decisionPreview.setAttribute('aria-label', 'Latest decision preview');
  const decisionPreviewTitle = doc.createElement('strong');
  decisionPreviewTitle.textContent = 'Latest decision preview';
  const decisionPreviewText = doc.createElement('pre');
  decisionPreviewText.setAttribute('aria-live', 'polite');
  const decisionPreviewNote = doc.createElement('p');
  decisionPreviewNote.textContent = 'The returned candidate count does not prove a complete action set. Model qualification and permission to submit actions are separate.';
  decisionPreview.append(decisionPreviewTitle, decisionPreviewText, decisionPreviewNote);
  pinControls.append(accountLabel, sideLabel, readOnlyNote, decisionPreview);

  // A candidate's rank is local to one mechanics world's ranking. The
  // current-viewer provider caps each world's actions at 10,000; the union
  // across worlds can be larger, but it does not expand an individual rank.
  const MAX_DISPLAY_CANDIDATE_RANK = 10000;

  // Match only symbolic diagnostics that the maintained browser host itself
  // publishes from its fixed error-code allow-list. Never render arbitrary
  // error text from a page/client adapter.
  const PANEL_SAFE_RUNTIME_ERROR_CODES = Object.freeze([
    'VEYRA_BROWSER_RUNTIME_ERROR',
    'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED',
    'VEYRA_BROWSER_PAGE_MATCH_MISMATCH',
    'VEYRA_BROWSER_STATE_RESPONSE_UNVERIFIABLE',
    'GAME_CLIENT_ACTION_REQUEST_TIMEOUT',
    'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET',
    'GAME_CLIENT_ENGINE_NO_LEGAL_ACTIONS',
    'GAME_CLIENT_ENGINE_ROSTER_COVERAGE_INCOMPLETE',
    'GAME_CLIENT_ENGINE_ACTOR_STATE_MISMATCH',
    'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
  ]);

  function ownDataValue(record, key) {
    if (!record || typeof record !== 'object') return undefined;
    try {
      const descriptor = Object.getOwnPropertyDescriptor(record, key);
      return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
        ? descriptor.value : undefined;
    } catch (_) {
      return undefined;
    }
  }

  function boundedDisplayInteger(value, min = 0, max = 1000000) {
    return Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
  }

  function displayEnum(record, key, allowed) {
    const value = ownDataValue(record, key);
    return typeof value === 'string' && allowed.includes(value) ? value : null;
  }

  function displayBoolean(record, key) {
    const value = ownDataValue(record, key);
    return typeof value === 'boolean' ? value : null;
  }

  function displayArrayRows(value, maximum) {
    try {
      if (!Array.isArray(value)) return [];
      const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
      const length = lengthDescriptor
        && Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
        ? lengthDescriptor.value : -1;
      if (!Number.isSafeInteger(length) || length < 0) return [];
      const rows = [];
      for (let index = 0; index < Math.min(length, maximum); index += 1) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
          rows.push(descriptor.value);
        }
      }
      return rows;
    } catch (_) {
      return [];
    }
  }

  // Count only the bounded own-data length of a private diagnostic array.
  // The panel does not need to read or retain opaque candidate handles.
  function displayArrayCount(value, maximum = 10000) {
    try {
      if (!Array.isArray(value)) return 0;
      const lengthDescriptor = Object.getOwnPropertyDescriptor(value, 'length');
      const length = lengthDescriptor
        && Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
        ? lengthDescriptor.value : -1;
      if (!Number.isSafeInteger(length) || length < 0) return 0;
      return length < maximum ? length : maximum;
    } catch (_) {
      return 0;
    }
  }

  const DISPLAY_READINESS_GATES = [
    'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
    'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
  ];

  const DISPLAY_CURRENT_VIEWER_DESCRIPTOR_SOURCE_STATES = ["absent","inherited","multiple_aliases","null","undefined","empty_string","whitespace_string","non_enumerable","boolean_true","boolean_false","number_zero","number_positive","number_negative","number_nonfinite","numeric_string_zero","numeric_string_positive","numeric_string_negative","non_numeric_string","object","function","symbol","malformed_type"];

  function projectDiagnosticReadinessGates(value) {
    if (!isDisplayRecord(value)) return {};
    const gates = {};
    for (let gateIndex = 0; gateIndex < DISPLAY_READINESS_GATES.length; gateIndex += 1) {
      const name = DISPLAY_READINESS_GATES[gateIndex];
      const gateStatus = displayEnum(value, name, ['satisfied', 'blocked', 'not_applicable', 'unknown']);
      if (gateStatus !== null) gates[name] = gateStatus;
    }
    return gates;
  }

  function currentViewerDescriptorSourceState(value) {
    const rawState = ownDataValue(value, 'sourceState');
    if (typeof rawState !== 'string') return null;
    for (let index = 0; index < DISPLAY_CURRENT_VIEWER_DESCRIPTOR_SOURCE_STATES.length; index += 1) {
      if (DISPLAY_CURRENT_VIEWER_DESCRIPTOR_SOURCE_STATES[index] === rawState) return rawState;
    }
    return null;
  }

  function projectDiagnosticCurrentViewerDescriptorField(value, valueKind) {
    if (!isDisplayRecord(value)) return { status: 'unavailable', value: null };
    const rawStatus = ownDataValue(value, 'status');
    const status = rawStatus === 'observed' || rawStatus === 'absent'
        || rawStatus === 'present_without_value' || rawStatus === 'multiple_aliases'
        || rawStatus === 'invalid_value' || rawStatus === 'inherited'
        || rawStatus === 'invalid_source_state' || rawStatus === 'unavailable'
      ? rawStatus : null;
    const sourceState = currentViewerDescriptorSourceState(value);
    const rawValue = ownDataValue(value, 'value');
    const projected = (nextStatus, nextValue) => {
      const result = { status: nextStatus, value: nextValue };
      if (sourceState !== null) result.sourceState = sourceState;
      return result;
    };
    if (status === 'observed') {
      if (valueKind === 'boolean' && typeof rawValue === 'boolean') return projected(status, rawValue);
      if (valueKind === 'number' && Number.isFinite(rawValue)
          && rawValue >= 0 && rawValue <= 100000) return projected(status, rawValue);
      return projected('invalid_value', null);
    }
    return projected(status || 'unavailable', null);
  }

  function projectDiagnosticCurrentViewerDescriptorObservation(value) {
    if (!isDisplayRecord(value)
        || ownDataValue(value, 'source') !== 'same_response_current_viewer_me_skills'
        || ownDataValue(value, 'authority') !== 'observational_only_not_legality') return null;
    return {
      source: 'same_response_current_viewer_me_skills',
      authority: 'observational_only_not_legality',
      cooldownRemaining: projectDiagnosticCurrentViewerDescriptorField(
        ownDataValue(value, 'cooldownRemaining'), 'number'),
      chargesRemaining: projectDiagnosticCurrentViewerDescriptorField(
        ownDataValue(value, 'chargesRemaining'), 'number'),
      available: projectDiagnosticCurrentViewerDescriptorField(
        ownDataValue(value, 'available'), 'boolean')
    };
  }

  function describeCurrentViewerDescriptorField(label, value) {
    const status = ownDataValue(value, 'status');
    const rawValue = ownDataValue(value, 'value');
    const sourceState = currentViewerDescriptorSourceState(value);
    const wireSuffix = sourceState === null ? '' : ' (wire ' + sourceState + ')';
    if (status === 'observed' && (typeof rawValue === 'number' || typeof rawValue === 'boolean')) {
      return label + ' ' + String(rawValue) + wireSuffix;
    }
    if (status === 'absent') return label + ' not supplied' + wireSuffix;
    if (status === 'present_without_value') return label + ' present; value unavailable' + wireSuffix;
    if (status === 'multiple_aliases') return label + ' has multiple source aliases; value withheld' + wireSuffix;
    if (status === 'inherited') return label + ' inherited; value withheld' + wireSuffix;
    if (status === 'invalid_source_state') return label + ' has inconsistent source metadata; value withheld' + wireSuffix;
    if (status === 'invalid_value') return label + ' has invalid value; withheld' + wireSuffix;
    return label + ' unavailable' + wireSuffix;
  }


  const DISPLAY_CURRENT_VIEWER_COMBAT_PROFILE_FIELDS = [
    ['attackCore', 'attack_core_effective'],
    ['attackEquipment', 'equipment_attack'],
    ['petAttackContribution', 'pet_attack_contribution'],
    ['defenseCore', 'defense_core_effective'],
    ['defenseEquipment', 'equipment_defense'],
    ['petDefenseContribution', 'pet_defense_contribution'],
    ['petDefenseRaw', 'pet_defense_raw_total']
  ];
  const DISPLAY_CURRENT_VIEWER_COMBAT_PROFILE_STATUSES = [
    'complete', 'incomplete', 'not_observed', 'accessor', 'inherited',
    'non_enumerable', 'invalid', 'reflection_error', 'stale_or_mismatched',
    'actor_binding_mismatch'
  ];
  const DISPLAY_CURRENT_VIEWER_COMBAT_PROFILE_SOURCE_STATES = [
    'absent', 'number_zero', 'number_positive', 'number_negative', 'non_finite_number',
    'null', 'undefined', 'empty_string', 'nonempty_string',
    'boolean_true', 'boolean_false', 'malformed_type', 'inherited',
    'accessor', 'source_state_accessor', 'source_state_malformed',
    'source_state_mismatch', 'not_consumed', 'uninspectable',
    'empty_array', 'nonempty_array', 'empty_object', 'nonempty_object',
    'reflection_error'
  ];

  function projectDiagnosticActorCombatProfileObservation(value) {
    if (!isDisplayRecord(value)
        || ownDataValue(value, 'schema') !== 'veyra.current_viewer_combat_profile_preview.r244.v1'
        || ownDataValue(value, 'source') !== 'pvp_battle_state.php'
        || ownDataValue(value, 'authority') !== 'observational_only_not_legality') return null;
    const status = displayEnum(value, 'status', DISPLAY_CURRENT_VIEWER_COMBAT_PROFILE_STATUSES);
    const fieldCount = boundedDisplayInteger(ownDataValue(value, 'fieldCount'), 7, 7);
    const declaredKnownCount = boundedDisplayInteger(ownDataValue(value, 'knownFieldCount'), 0, 7);
    if (status === null || fieldCount !== 7 || declaredKnownCount === null) return null;
    const rows = displayArrayRows(ownDataValue(value, 'fields'), 7);
    if ((status === 'complete' || status === 'incomplete') && rows.length !== 7) return null;
    const fields = [];
    let knownCount = 0;
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      const expected = DISPLAY_CURRENT_VIEWER_COMBAT_PROFILE_FIELDS[index];
      if (!isDisplayRecord(row)
          || ownDataValue(row, 'engineField') !== expected[0]
          || ownDataValue(row, 'sourceField') !== expected[1]) return null;
      const sourceState = ownDataValue(row, 'sourceState');
      if (typeof sourceState !== 'string'
          || !DISPLAY_CURRENT_VIEWER_COMBAT_PROFILE_SOURCE_STATES.includes(sourceState)) return null;
      const field = { engineField: expected[0], sourceField: expected[1], sourceState };
      if (sourceState === 'number_zero' || sourceState === 'number_positive') {
        const numericValue = ownDataValue(row, 'value');
        if (typeof numericValue !== 'number' || !Number.isFinite(numericValue)
            || numericValue < 0 || numericValue > 100000000) return null;
        if ((sourceState === 'number_zero' && numericValue !== 0)
            || (sourceState === 'number_positive' && numericValue <= 0)) return null;
        field.value = numericValue;
        knownCount += 1;
      }
      fields.push(field);
    }
    if (knownCount !== declaredKnownCount
        || (status === 'complete' && knownCount !== 7)
        || (status === 'incomplete' && knownCount === 7)) return null;
    return {
      schema: 'veyra.current_viewer_combat_profile_preview.r244.v1',
      source: 'pvp_battle_state.php',
      authority: 'observational_only_not_legality',
      status,
      knownFieldCount: knownCount,
      fieldCount: 7,
      fields
    };
  }

  function projectDiagnosticCandidatePresentation(value) {
    if (!isDisplayRecord(value)) return null;
    return {
      actionType: displayEnum(value, 'actionType', ['skill', 'other', 'not_observed']),
      skillKind: displayEnum(value, 'skillKind', ['atk', 'heal', 'revive', 'support', 'unknown']),
      targetCount: boundedDisplayInteger(ownDataValue(value, 'targetCount'), 0, 512),
      targetBinding: displayEnum(value, 'targetBinding', [
        'single_target', 'multiple_targets', 'count_only', 'none', 'not_observed'
      ]),
      tokenCost: boundedDisplayInteger(ownDataValue(value, 'tokenCost'), 0, 100000),
      tokenCostEvidence: displayEnum(value, 'tokenCostEvidence', [
        'canonical_fixed_game_rule', 'not_observed'
      ]),
      readinessStatus: displayEnum(value, 'readinessStatus', [
        'ready', 'blocked', 'unknown', 'incomplete', 'not_observed'
      ]),
      readinessGates: projectDiagnosticReadinessGates(ownDataValue(value, 'readinessGates')),
      ...(projectDiagnosticActorCombatProfileObservation(
        ownDataValue(value, 'actorCombatProfileObservation'))
        ? { actorCombatProfileObservation: projectDiagnosticActorCombatProfileObservation(
          ownDataValue(value, 'actorCombatProfileObservation')) } : {}),
      ...(projectDiagnosticCurrentViewerDescriptorObservation(
        ownDataValue(value, 'currentViewerDescriptorObservation'))
        ? { currentViewerDescriptorObservation: projectDiagnosticCurrentViewerDescriptorObservation(
          ownDataValue(value, 'currentViewerDescriptorObservation')) } : {})
    };
  }

  function projectDiagnosticWorld(value) {
    if (!isDisplayRecord(value)) return null;
    const disposition = ownDataValue(value, 'candidateDisposition');
    const targetStatus = displayEnum(disposition, 'targetStatus', [
      'eligible', 'excluded', 'not_materialized', 'not_observed'
    ]);
    const presentation = projectDiagnosticCandidatePresentation(
      ownDataValue(value, 'candidatePresentation'));
    const rawAssumptions = displayArrayRows(
      ownDataValue(disposition, 'hypothesisAssumptions'), 3
    );
    const hypothesisAssumptions = [];
    for (let assumptionIndex = 0; assumptionIndex < rawAssumptions.length; assumptionIndex += 1) {
      const row = rawAssumptions[assumptionIndex];
      const assumption = ownDataValue(row, 'assumption');
      const evidenceClass = displayEnum(row, 'evidenceClass', [
        'observed_context', 'cross_source_inference', 'simulator_assumption', 'unavailable'
      ]);
      if (typeof assumption !== 'string' || assumption.length > 240
          || /(?:^|[^a-z0-9])(?:actor|target|match|user|request|battle)[_-][a-z0-9_-]{2,}|candidate:[0-9]+|[a-f0-9]{32,}/i.test(assumption)) continue;
      hypothesisAssumptions[hypothesisAssumptions.length] = { assumption, evidenceClass };
    }
    return {
      worldIndex: boundedDisplayInteger(ownDataValue(value, 'worldIndex'), 0, 255),
      status: displayEnum(value, 'status', ['available', 'not_available', 'outcome_unresolved', 'not_observed']),
      ...(presentation ? { candidatePresentation: presentation } : {}),
      candidateDisposition: {
        status: displayEnum(disposition, 'status', [
          'available', 'not_available', 'outcome_unresolved', 'unresolved_provider_disposition'
        ]),
        candidateOrigin: displayEnum(disposition, 'candidateOrigin', [
          'baseline_current_viewer_candidate', 'hypothesis_modified_candidate',
          'hypothesis_generated_candidate', 'unattributed_per_world_provider_candidate', 'not_observed'
        ]),
        candidateDerivedFromHypothesis: displayBoolean(disposition, 'candidateDerivedFromHypothesis'),
        legalityStatus: displayEnum(disposition, 'legalityStatus', [
          'verified_current_viewer_provider', 'conditional_inferred_hypothesis_candidate',
          'not_available_in_world', 'unattributed_per_world_provider_candidate', 'not_observed'
        ]),
        skillStatus: displayEnum(disposition, 'skillStatus', [
          'available', 'unavailable', 'excluded', 'unresolved', 'not_observed'
        ]),
        targetStatus,
        readinessGates: projectDiagnosticReadinessGates(ownDataValue(disposition, 'readinessGates')),
        hypothesisAssumptions
      }
    };
  }

  function projectDiagnosticCandidate(row) {
    if (!isDisplayRecord(row)) return null;
    const statusValue = displayEnum(row, 'status', [
      'ranked', 'conditionally_available_or_unscored', 'outcome_unresolved'
    ]);
    const availability = ownDataValue(row, 'availability');
    const presentWorldCount = boundedDisplayInteger(
      ownDataValue(availability, 'presentWorldCount'), 0, 512);
    const totalWorldCount = boundedDisplayInteger(
      ownDataValue(availability, 'totalWorldCount'), 0, 512);
    const result = {
      status: statusValue,
      availability: presentWorldCount !== null && totalWorldCount !== null
        && presentWorldCount <= totalWorldCount
        ? { presentWorldCount, totalWorldCount } : null
    };
    const rawWorlds = displayArrayRows(ownDataValue(row, 'availabilityByWorld'), 16);
    result.availabilityByWorldCount = boundedDisplayInteger(
      ownDataValue(row, 'availabilityByWorldCount'), 0, 256);
    const projectedWorlds = [];
    for (let worldIndex = 0; worldIndex < rawWorlds.length; worldIndex += 1) {
      const projectedWorld = projectDiagnosticWorld(rawWorlds[worldIndex]);
      if (projectedWorld !== null) projectedWorlds[projectedWorlds.length] = projectedWorld;
    }
    result.availabilityByWorld = projectedWorlds;
    if (statusValue === 'outcome_unresolved') {
      result.rankRange = null;
      result.scoreRange = null;
      return result;
    }
    const rankRange = ownDataValue(row, 'rankRange');
    const best = boundedDisplayInteger(ownDataValue(rankRange, 'best'), 1, MAX_DISPLAY_CANDIDATE_RANK);
    const worst = boundedDisplayInteger(ownDataValue(rankRange, 'worst'), 1, MAX_DISPLAY_CANDIDATE_RANK);
    result.rankRange = best !== null && worst !== null && best <= worst
      ? { best, worst } : null;
    const scoreRange = ownDataValue(row, 'scoreRange');
    const minimum = ownDataValue(scoreRange, 'min');
    const maximum = ownDataValue(scoreRange, 'max');
    result.scoreRange = Number.isFinite(minimum) && Number.isFinite(maximum)
      && Math.abs(minimum) <= 1000000000 && Math.abs(maximum) <= 1000000000
      && minimum <= maximum
      ? { min: minimum, max: maximum } : null;
    return result;
  }

  function projectDiagnosticCurrentViewerModeSensitivity(value) {
    if (!isDisplayRecord(value)
        || ownDataValue(value, 'schema')
          !== 'veyra.strategic_current_viewer_mode_hypothesis_rankings.r1.v1'
        || ownDataValue(value, 'source')
          !== 'same-response pvp_battle_state.php me.skills.allowed_modes'
        || ownDataValue(value, 'authority') !== 'observational_only_not_legality'
        || ownDataValue(value, 'interpretation') !== 'counterfactual_candidate_suppression_only'
        || ownDataValue(value, 'probabilitiesAssigned') !== false
        || ownDataValue(value, 'liveSubmissionAuthorized') !== false) return null;

    const coverage = ownDataValue(value, 'observationCoverage');
    const totalCandidateCount = boundedDisplayInteger(
      ownDataValue(coverage, 'totalCandidateCount'), 0, 1000000);
    const profileIds = [
      'descriptor_ignored', 'known_allowed_modes_exclude_other_mode'
    ];
    const profileStatuses = [
      'unique_best_under_interpretation',
      'unique_best_under_observed_mode_interpretation',
      'withheld_incomplete_candidate_coverage',
      'withheld_incomplete_allowed_modes_evidence',
      'withheld_all_candidates_excluded_by_observed_mode',
      'withheld_mode_sensitivity_tie',
      'withheld_no_robust_scored_candidates'
    ];
    const projectedProfiles = [];
    const profiles = displayArrayRows(ownDataValue(value, 'modeHypotheses'), 2);
    for (let profileIndex = 0; profileIndex < profiles.length; profileIndex += 1) {
      const profile = profiles[profileIndex];
      const id = displayEnum({ id: ownDataValue(profile, 'id') }, 'id', profileIds);
      if (id === null) continue;
      const candidateRows = displayArrayRows(
        ownDataValue(profile, 'candidateRankings'), 10);
      const candidateRankings = [];
      for (let rankIndex = 0; rankIndex < candidateRows.length; rankIndex += 1) {
        const row = candidateRows[rankIndex];
        const candidateIndex = boundedDisplayInteger(
          ownDataValue(row, 'candidateIndex'), 0, 999999);
        const rank = boundedDisplayInteger(
          ownDataValue(row, 'rank'), 1, MAX_DISPLAY_CANDIDATE_RANK);
        const worstCaseScore = ownDataValue(row, 'worstCaseScore');
        if (candidateIndex === null || totalCandidateCount === null
            || candidateIndex >= totalCandidateCount || rank === null
            || !Number.isFinite(worstCaseScore) || Math.abs(worstCaseScore) > 1000000000) continue;
        candidateRankings.push({ candidateIndex, rank, worstCaseScore });
      }
      projectedProfiles.push({
        id,
        status: profileStatuses.includes(ownDataValue(profile, 'status'))
          ? ownDataValue(profile, 'status') : 'not_observed',
        candidateCount: boundedDisplayInteger(
          ownDataValue(profile, 'candidateCount'), 0, 1000000),
        candidateRankings,
        blockedCandidateCount: displayArrayCount(
          ownDataValue(profile, 'blockedCandidateHandles'), 10000),
        unknownCandidateCount: displayArrayCount(
          ownDataValue(profile, 'unknownCandidateHandles'), 10000),
        unboundCandidateCount: displayArrayCount(
          ownDataValue(profile, 'unboundCandidateHandles'), 10000),
        unscoredCandidateCount: displayArrayCount(
          ownDataValue(profile, 'unscoredCandidateHandles'), 10000)
      });
    }
    const rootStatus = displayEnum(value, 'status', [
      'complete',
      'withheld_incomplete_allowed_modes_evidence',
      'withheld_current_mode_unclassified'
    ]);
    const currentModeValue = ownDataValue(value, 'currentMode');
    return {
      schema: 'veyra.strategic_current_viewer_mode_hypothesis_rankings.r1.v1',
      status: rootStatus || 'withheld_incomplete_allowed_modes_evidence',
      source: 'same-response pvp_battle_state.php me.skills.allowed_modes',
      authority: 'observational_only_not_legality',
      interpretation: 'counterfactual_candidate_suppression_only',
      currentMode: currentModeValue === 'solo' || currentModeValue === 'team'
        ? currentModeValue : null,
      observationCoverage: {
        totalCandidateCount,
        boundCandidateCount: boundedDisplayInteger(
          ownDataValue(coverage, 'boundCandidateCount'), 0, 1000000),
        knownCandidateCount: boundedDisplayInteger(
          ownDataValue(coverage, 'knownCandidateCount'), 0, 1000000),
        unknownCandidateCount: displayArrayCount(
          ownDataValue(coverage, 'unknownCandidateHandles'), 10000),
        unboundCandidateCount: displayArrayCount(
          ownDataValue(coverage, 'unboundCandidateHandles'), 10000),
        unscoredCandidateCount: displayArrayCount(
          ownDataValue(coverage, 'unscoredCandidateHandles'), 10000)
      },
      modeHypotheses: projectedProfiles,
      probabilitiesAssigned: false,
      liveSubmissionAuthorized: false
    };
  }

  function projectDiagnosticCurrentViewerReadinessRankings(value) {
    if (!isDisplayRecord(value)
        || ownDataValue(value, 'schema')
          !== 'veyra.strategic_current_viewer_readiness_hypothesis_rankings.v2'
        || ownDataValue(value, 'source')
          !== 'same-response pvp_battle_state.php me.skills; viewer-private current actor only'
        || ownDataValue(value, 'authority') !== 'observational_only_not_legality'
        || ownDataValue(value, 'rankingMetric')
          !== 'highest_worst_case_policy_score_across_mechanics_worlds'
        || ownDataValue(value, 'probabilitiesAssigned') !== false
        || ownDataValue(value, 'liveSubmissionAuthorized') !== false) return null;
    const status = displayEnum(value, 'status', [
      'stable_across_enumerated_readiness_interpretations',
      'withheld_incomplete_readiness_evidence',
      'withheld_incomplete_candidate_coverage',
      'withheld_readiness_interpretation_sensitivity',
      'withheld_unbound_source', 'not_observed'
    ]);
    const observationCoverage = ownDataValue(value, 'observationCoverage');
    const totalCandidateCount = boundedDisplayInteger(
      ownDataValue(observationCoverage, 'totalCandidateCount'), 0, 1000000);
    const projectedProfiles = [];
    const profileIds = [
      'descriptor_ignored', 'positive_cooldown_blocks', 'zero_charges_blocks',
      'explicit_unavailable_blocks', 'any_observed_block'
    ];
    const profileStatuses = [
      'unique_best_under_interpretation', 'withheld_incomplete_readiness_evidence',
      'withheld_incomplete_candidate_coverage', 'withheld_all_candidates_blocked',
      'withheld_no_robust_scored_candidates', 'withheld_readiness_tie', 'not_observed'
    ];
    const profiles = displayArrayRows(ownDataValue(value, 'readinessRankings'), 5);
    for (let profileIndex = 0; profileIndex < profiles.length; profileIndex += 1) {
      const profile = profiles[profileIndex];
      const id = displayEnum({ id: ownDataValue(profile, 'id') }, 'id', profileIds);
      if (id === null) continue;
      const rawStatus = ownDataValue(profile, 'status');
      const rankRows = displayArrayRows(ownDataValue(profile, 'candidateRankings'), 10);
      const candidateRankings = [];
      for (let rankIndex = 0; rankIndex < rankRows.length; rankIndex += 1) {
        const row = rankRows[rankIndex];
        const candidateIndex = boundedDisplayInteger(
          ownDataValue(row, 'candidateIndex'), 0, 999999);
        const rank = boundedDisplayInteger(ownDataValue(row, 'rank'), 1, MAX_DISPLAY_CANDIDATE_RANK);
        const worstCaseScore = ownDataValue(row, 'worstCaseScore');
        if (candidateIndex === null || totalCandidateCount === null
            || candidateIndex >= totalCandidateCount || rank === null
            || !Number.isFinite(worstCaseScore) || Math.abs(worstCaseScore) > 1000000000) continue;
        candidateRankings.push({ candidateIndex, rank, worstCaseScore });
      }
      projectedProfiles.push({
        id,
        status: profileStatuses.includes(rawStatus) ? rawStatus : 'not_observed',
        candidateCount: boundedDisplayInteger(ownDataValue(profile, 'candidateCount'), 0, 1000000),
        mechanicsExcludedCandidateCount: boundedDisplayInteger(
          ownDataValue(profile, 'mechanicsExcludedCandidateCount'), 0, 1000000),
        rankedCandidateCount: boundedDisplayInteger(ownDataValue(profile, 'rankedCandidateCount'), 0, 1000000),
        candidateRankings
      });
    }
    const recommendation = ownDataValue(value, 'recommendation');
    const currentViewerModeSensitivity = projectDiagnosticCurrentViewerModeSensitivity(
      ownDataValue(value, 'currentViewerModeSensitivity'));
    return {
      schema: 'veyra.strategic_current_viewer_readiness_hypothesis_rankings.v2',
      status: status || 'not_observed',
      source: 'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
      authority: 'observational_only_not_legality',
      rankingMetric: 'highest_worst_case_policy_score_across_mechanics_worlds',
      observationCoverage: {
        complete: displayBoolean(observationCoverage, 'complete') === true,
        totalCandidateCount: boundedDisplayInteger(
          ownDataValue(observationCoverage, 'totalCandidateCount'), 0, 1000000),
        boundCandidateCount: boundedDisplayInteger(
          ownDataValue(observationCoverage, 'boundCandidateCount'), 0, 1000000),
        fullyObservedCandidateCount: boundedDisplayInteger(
          ownDataValue(observationCoverage, 'fullyObservedCandidateCount'), 0, 1000000),
        candidateSetStableAcrossMechanicsWorlds:
          displayBoolean(observationCoverage, 'candidateSetStableAcrossMechanicsWorlds'),
        mechanicsExcludedCandidateCount: boundedDisplayInteger(
          ownDataValue(observationCoverage, 'mechanicsExcludedCandidateCount'), 0, 1000000),
        unknownFieldCount: boundedDisplayInteger(
          ownDataValue(observationCoverage, 'unknownFieldCount'), 0, 1000000)
      },
      readinessRankings: projectedProfiles,
      recommendation: {
        status: displayEnum(recommendation, 'status', [
          'stable_across_enumerated_readiness_interpretations',
          'withheld_incomplete_readiness_evidence',
          'withheld_incomplete_candidate_coverage',
          'withheld_readiness_interpretation_sensitivity',
          'withheld_unbound_source', 'not_observed'
        ]) || 'not_observed',
        candidateIndex: boundedDisplayInteger(
          ownDataValue(recommendation, 'candidateIndex'), 0, 999999),
        liveSubmissionAuthorized: false
      },
      currentViewerModeSensitivity,
      probabilitiesAssigned: false,
      liveSubmissionAuthorized: false
    };
  }

  function projectDiagnosticLastResult(value) {
    if (!isDisplayRecord(value)) return null;
    const result = {};
    const statusValue = displayEnum(value, 'status', [
      'shadow_only', 'selected', 'withheld', 'not_selected', 'unresolved', 'not_ready'
    ]);
    if (statusValue !== null) result.status = statusValue;
    const actorTurnStatus = displayEnum(value, 'actorTurnStatus', [
      'current_viewer_actor_verified', 'not_eligible', 'not_observed', 'unverified', 'unresolved'
    ]);
    if (actorTurnStatus !== null) result.actorTurnStatus = actorTurnStatus;
    const eligibilityReasons = displayArrayRows(
      ownDataValue(value, 'eligibilityReasons'), 16
    ).filter(item => typeof item === 'string' && /^[a-z0-9_]{1,64}$/.test(item));
    if (eligibilityReasons.length > 0) result.eligibilityReasons = eligibilityReasons;
    const terminalOutcome = ownDataValue(value, 'terminalOutcome');
    const terminalOutcomeStatus = displayEnum(terminalOutcome, 'status', [
      'ended_outcome_unmapped'
    ]);
    if (terminalOutcomeStatus === 'ended_outcome_unmapped') {
      result.terminalOutcome = {
        status: terminalOutcomeStatus,
        outcomeKnown: false,
        winnerSide: null,
        draw: null
      };
    }
    const partyLeadershipStatus = displayEnum(value, 'partyLeadershipStatus', [
      'not_required_1v1', 'verified_match_leader', 'not_match_leader',
      'match_leader_status_unavailable', 'not_observed'
    ]);
    if (partyLeadershipStatus !== null) result.partyLeadershipStatus = partyLeadershipStatus;
    const numericDisplayFields = [
      ['turnNo', 0, 1000000000],
      ['stateReadTurnNo', 0, 1000000000],
      ['localStateReadAgeMs', 0, 86400000],
      ['legalActionCount', 0, 100000]
    ];
    for (let fieldIndex = 0; fieldIndex < numericDisplayFields.length; fieldIndex += 1) {
      const fieldSpec = numericDisplayFields[fieldIndex];
      const key = fieldSpec[0];
      const number = boundedDisplayInteger(ownDataValue(value, key), fieldSpec[1], fieldSpec[2]);
      if (number !== null) result[key] = number;
    }
    const enumDisplayFields = [
      ['candidateAvailability', ['available', 'none', 'not_observed']],
      ['candidateSetStatus', [
        'complete_for_current_viewer_inventory',
        'complete_for_current_viewer_inventory_no_candidates',
        'completeness_unverified', 'not_observed'
      ]]
    ];
    for (let fieldIndex = 0; fieldIndex < enumDisplayFields.length; fieldIndex += 1) {
      const fieldSpec = enumDisplayFields[fieldIndex];
      const key = fieldSpec[0];
      const item = displayEnum(value, key, fieldSpec[1]);
      if (item !== null) result[key] = item;
    }

    const sourceWatermark = ownDataValue(value, 'sourceWatermark');
    if (isDisplayRecord(sourceWatermark)) {
      result.sourceWatermark = {
        status: displayEnum(sourceWatermark, 'status', [
          'same_response_bound', 'turn_mismatch', 'stale_response',
          'freshness_unavailable', 'unresolved'
        ]),
        source: displayEnum(sourceWatermark, 'source', ['same_origin_state_get']),
        pageMatchBound: displayBoolean(sourceWatermark, 'pageMatchBound'),
        actorSide: displayEnum(sourceWatermark, 'actorSide', ['ally', 'enemy']),
        responseTurnNo: boundedDisplayInteger(ownDataValue(sourceWatermark, 'responseTurnNo'), 0, 1000000000),
        decisionTurnNo: boundedDisplayInteger(ownDataValue(sourceWatermark, 'decisionTurnNo'), 0, 1000000000),
        localStateReadAgeMs: boundedDisplayInteger(ownDataValue(sourceWatermark, 'localStateReadAgeMs'), 0, 86400000),
        freshnessLimitMs: boundedDisplayInteger(ownDataValue(sourceWatermark, 'freshnessLimitMs'), 1, 60000)
      };
    }

    const selectedAction = ownDataValue(value, 'selectedAction');
    if (isDisplayRecord(selectedAction)) {
      result.selectedAction = {
        status: displayEnum(selectedAction, 'status', [
          'selected', 'withheld_unresolved_outcome', 'withheld_unbound_source', 'not_selected'
        ]),
        actionType: displayEnum(selectedAction, 'actionType', ['skill', 'other', 'not_observed']),
        selectionBasis: displayEnum(selectedAction, 'selectionBasis', [
          'configured_policy',
          'live_hypothesis_robust_min_score',
          'live_hypothesis_conditional_modeled_world_min_score',
          'live_hypothesis_world_union_robust_min_score',
          'live_hypothesis_conditional_world_union_min_score',
          'not_observed'
        ]),
        targetCount: boundedDisplayInteger(ownDataValue(selectedAction, 'targetCount'), 0, 512)
      };
    }

    const requestOutcome = ownDataValue(value, 'requestOutcome');
    if (isDisplayRecord(requestOutcome)) {
      result.requestOutcome = {
        status: displayEnum(requestOutcome, 'status', [
          'disabled', 'not_attempted', 'not_sent', 'pending', 'accepted', 'rejected', 'ambiguous'
        ]),
        requestSent: displayBoolean(requestOutcome, 'requestSent')
      };
    }
    const reconciliation = ownDataValue(value, 'reconciliation');
    if (isDisplayRecord(reconciliation)) {
      const reconciliationStatus = displayEnum(reconciliation, 'status', [
        'no_pending_submission', 'reconciled', 'pending', 'ambiguous', 'not_required',
        'not_observed', 'reconciliation_error'
      ]);
      if (reconciliationStatus !== null) result.reconciliation = { status: reconciliationStatus };
    }

    const hypothesis = ownDataValue(value, 'hypothesisAnalysis');
    if (isDisplayRecord(hypothesis)) {
      const projectedHypothesis = {
        status: displayEnum(hypothesis, 'status', [
          'conditional_live_analysis', 'complete_live_analysis', 'incomplete_coverage',
          'not_configured', 'no_actionable_hypothesis_worlds', 'unavailable',
          'not_observed', 'unresolved', 'not_available'
        ]),
        worldCount: boundedDisplayInteger(ownDataValue(hypothesis, 'worldCount'), 0, 256),
        hypothesisSetComplete: displayBoolean(hypothesis, 'hypothesisSetComplete'),
        probabilitiesAssigned: displayBoolean(hypothesis, 'probabilitiesAssigned')
      };
      const recommendation = ownDataValue(hypothesis, 'recommendation');
      if (isDisplayRecord(recommendation)) {
        projectedHypothesis.recommendation = {
          status: displayEnum(recommendation, 'status', [
            'conditional_live_candidate_in_incomplete_hypothesis_set',
            'withheld_unresolved_action_outcomes',
            'withheld_unbound_source',
            'no_recommendation',
            'not_observed',
            'selected'
          ]),
          liveSubmissionAuthorized: displayBoolean(recommendation, 'liveSubmissionAuthorized')
        };
      }
      const rankedCandidates = displayArrayRows(
        ownDataValue(hypothesis, 'rankedCandidates'), 5
      );
      projectedHypothesis.rankedCandidates = rankedCandidates
        .map(projectDiagnosticCandidate)
        .filter(Boolean);
      result.hypothesisAnalysis = projectedHypothesis;
    }
    const readinessRankings = projectDiagnosticCurrentViewerReadinessRankings(
      ownDataValue(value, 'currentViewerReadinessRankings'));
    if (readinessRankings) result.currentViewerReadinessRankings = readinessRankings;

    const readinessSelection = ownDataValue(value, 'currentViewerReadinessSelection');
    if (isDisplayRecord(readinessSelection)
        && ownDataValue(readinessSelection, 'schema')
          === 'veyra.strategic_current_viewer_readiness_hypothesis_selection.v2'
        && displayBoolean(readinessSelection, 'probabilitiesAssigned') === false
        && displayBoolean(readinessSelection, 'liveSubmissionAuthorized') === false) {
      const status = displayEnum(readinessSelection, 'status', [
        'selected_robust_candidate',
        'withheld_invalid_readiness_analysis',
        'withheld_incomplete_readiness_evidence',
        'withheld_incomplete_candidate_coverage',
        'withheld_no_candidate_common_to_all_mechanics_worlds',
        'withheld_no_candidate_common_to_all_interpretations',
        'withheld_robust_candidate_tie'
      ]);
      if (status !== null) {
        result.currentViewerReadinessSelection = {
          schema: 'veyra.strategic_current_viewer_readiness_hypothesis_selection.v2',
          status,
          reasonCode: displayEnum(readinessSelection, 'reasonCode', [
            'readiness_analysis_identity_or_authority_invalid',
            'same_response_readiness_or_native_candidate_coverage_incomplete',
            'duplicate_or_invalid_mechanics_excluded_candidate_identity',
            'mechanics_world_presence_exclusion_does_not_match_candidate_receipt',
            'native_candidate_identity_or_mechanics_coverage_unstable',
            'readiness_interpretation_set_incomplete',
            'readiness_profile_missing_or_unknown',
            'readiness_profile_mechanics_exclusion_count_mismatch',
            'readiness_profile_mechanics_exclusion_identity_mismatch',
            'readiness_profile_candidate_count_mismatch',
            'readiness_profile_references_noncommon_candidate',
            'readiness_profile_duplicate_block_disposition',
            'no_candidate_is_present_with_a_resolved_outcome_in_every_mechanics_world',
            'every_all_world_candidate_is_blocked_in_at_least_one_readiness_interpretation',
            'multiple_common_candidates_share_the_highest_mechanics_worst_case_score',
            'unique_highest_score_in_readiness_intersection'
          ]),
          candidateCount: boundedDisplayInteger(
            ownDataValue(readinessSelection, 'candidateCount'), 0, 1000000),
          commonCandidateCount: boundedDisplayInteger(
            ownDataValue(readinessSelection, 'commonCandidateCount'), 0, 1000000),
          excludedCandidateCount: boundedDisplayInteger(
            ownDataValue(readinessSelection, 'excludedCandidateCount'), 0, 1000000),
          mechanicsExcludedCandidateCount: boundedDisplayInteger(
            ownDataValue(readinessSelection, 'mechanicsExcludedCandidateCount'), 0, 1000000),
          candidateSelected: status === 'selected_robust_candidate',
          probabilitiesAssigned: false,
          liveSubmissionAuthorized: false
        };
      }
    }

    const multiWorld = ownDataValue(value, 'multiWorldAnalysis');
    if (isDisplayRecord(multiWorld)) {
      const projectedMultiWorld = {
        schema: displayEnum(multiWorld, 'schema', ['r558_v2', 'r558_v3']),
        aggregation: displayEnum(multiWorld, 'aggregation', ['maximin_over_enumerated_cells']),
        probabilitiesAssigned: displayBoolean(multiWorld, 'probabilitiesAssigned'),
        worldInventoryComplete: displayBoolean(multiWorld, 'worldInventoryComplete'),
        stateWorldCount: boundedDisplayInteger(ownDataValue(multiWorld, 'stateWorldCount'), 0, 256),
        knownnessDigestWorldCount: boundedDisplayInteger(
          ownDataValue(multiWorld, 'knownnessDigestWorldCount'), 0, 256),
        opponentPolicyCount: boundedDisplayInteger(ownDataValue(multiWorld, 'opponentPolicyCount'), 0, 256),
        completedCellCount: boundedDisplayInteger(ownDataValue(multiWorld, 'completedCellCount'), 0, 65536),
        expectedCellCount: boundedDisplayInteger(ownDataValue(multiWorld, 'expectedCellCount'), 0, 65536),
        candidateOutcomeCount: boundedDisplayInteger(ownDataValue(multiWorld, 'candidateOutcomeCount'), 0, 131072),
        gridComplete: displayBoolean(multiWorld, 'gridComplete'),
        missingCellCount: boundedDisplayInteger(ownDataValue(multiWorld, 'missingCellCount'), 0, 65536),
        horizonPlies: boundedDisplayInteger(ownDataValue(multiWorld, 'horizonPlies'), 0, 160),
        recommendationStatus: displayEnum(multiWorld, 'recommendationStatus', [
          'conditional_robust_candidate', 'withheld_robust_tie', 'not_observed',
          'robust_tie', 'withheld_unresolved_outcomes', 'withheld_incomplete_grid', 'not_available'
        ]),
        qualification: displayEnum(multiWorld, 'qualification', ['research_only_unqualified']),
        liveSubmissionAuthorized: displayBoolean(multiWorld, 'liveSubmissionAuthorized')
      };
      result.multiWorldAnalysis = projectedMultiWorld;
    }
    return result;
  }

  function isDisplayRecord(value) {
    if (!value || typeof value !== 'object') return false;
    try {
      return !Array.isArray(value);
    } catch (_) {
      return false;
    }
  }

  const SELECTION_BASIS_LABELS = Object.freeze({
    configured_policy: 'configured policy',
    live_hypothesis_robust_min_score: 'robust choice across modeled worlds',
    live_hypothesis_conditional_modeled_world_min_score: 'conditional choice across modeled worlds',
    live_hypothesis_world_union_robust_min_score: 'robust choice across candidate-union worlds',
    live_hypothesis_conditional_world_union_min_score: 'conditional choice across candidate-union worlds'
  });

  const TURN_CYCLE_DISPLAY_CLASSIFICATIONS = Object.freeze([
    ['owner_unresolved', 'owner identity unresolved'],
    ['owner_actor_mismatch', 'owner/actor mismatch'],
    ['owner_action_actor_unresolved', 'action actor unresolved'],
    ['timeout_ai_multiple_actions_observed', 'multiple actions associated with a timeout'],
    ['multiple_actions_observed', 'multiple actions observed'],
    ['timeout_ai_action_observed', 'timeout-associated AI action'],
    ['action_observed', 'action observed'],
    ['explicit_skip_observed', 'explicit skip'],
    ['timeout_no_action_observed', 'timeout with no observed action'],
    ['no_action_observed', 'no action observed']
  ]);

  const TURN_CYCLE_ERROR_PHASE_LABELS = Object.freeze({
    r248_frame: 'response-frame binding',
    r246_ledger: 'source log ledger',
    r439_turn_cycle: 'turn-cycle classification',
    observation_callback: 'observation callback',
    observation_callback_async: 'asynchronous observation callback'
  });

  const RESPONSE_EVENT_CURSOR_STATUS_LABELS = Object.freeze({
    contiguous_response_batch_only: 'contiguous response batch only',
    response_batch_has_cursor_gaps: 'response batch contains cursor gaps',
    unassessed_no_since_log_id: 'response cursor not assessed'
  });

  function projectDiagnosticResponseEventSequence(value) {
    if (!isDisplayRecord(value)
        || ownDataValue(value, 'status') !== 'observed'
        || ownDataValue(value, 'sameResponseBound') !== true
        || ownDataValue(value, 'observationOnly') !== true
        || boundedDisplayInteger(ownDataValue(value, 'extraNetworkRequests'), 0, 0) !== 0
        || ownDataValue(value, 'actionChronologyAuthenticated') !== false
        || ownDataValue(value, 'decisionPointReady') !== false
        || ownDataValue(value, 'wprReady') !== false
        || ownDataValue(value, 'likelihoodsAssigned') !== false
        || ownDataValue(value, 'strategicDecisionAuthorized') !== false
        || ownDataValue(value, 'fullMatchHistoryCertified') !== false
        || ownDataValue(value, 'trainingEligible') !== false
        || ownDataValue(value, 'realMatchQualified') !== false) return null;

    const eventCount = boundedDisplayInteger(ownDataValue(value, 'eventCount'), 0, 100000);
    const supportedEventKindCount = boundedDisplayInteger(
      ownDataValue(value, 'supportedEventKindCount'), 0, 100000);
    const unrecognizedEventKindCount = boundedDisplayInteger(
      ownDataValue(value, 'unrecognizedEventKindCount'), 0, 100000);
    const unresolvedEventKindCount = boundedDisplayInteger(
      ownDataValue(value, 'unresolvedEventKindCount'), 0, 100000);
    const actorRosterBoundCount = boundedDisplayInteger(
      ownDataValue(value, 'actorRosterBoundCount'), 0, 100000);
    const actorIdentityUnresolvedCount = boundedDisplayInteger(
      ownDataValue(value, 'actorIdentityUnresolvedCount'), 0, 100000);
    const targetRosterBoundCount = boundedDisplayInteger(
      ownDataValue(value, 'targetRosterBoundCount'), 0, 100000);
    const targetIdentityUnresolvedCount = boundedDisplayInteger(
      ownDataValue(value, 'targetIdentityUnresolvedCount'), 0, 100000);
    const cursorStatus = displayEnum(
      value, 'responseCursorStatus', Object.keys(RESPONSE_EVENT_CURSOR_STATUS_LABELS));
    if (eventCount === null || supportedEventKindCount === null
        || unrecognizedEventKindCount === null || unresolvedEventKindCount === null
        || actorRosterBoundCount === null || actorIdentityUnresolvedCount === null
        || targetRosterBoundCount === null || targetIdentityUnresolvedCount === null
        || cursorStatus === null
        || supportedEventKindCount + unrecognizedEventKindCount + unresolvedEventKindCount !== eventCount
        || actorRosterBoundCount + actorIdentityUnresolvedCount !== eventCount
        || targetRosterBoundCount + targetIdentityUnresolvedCount !== eventCount) return null;

    return {
      eventCount,
      supportedEventKindCount,
      unrecognizedEventKindCount,
      unresolvedEventKindCount,
      actorRosterBoundCount,
      actorIdentityUnresolvedCount,
      targetRosterBoundCount,
      targetIdentityUnresolvedCount,
      cursorStatus
    };
  }

  function appendResponseEventSequenceDiagnostics(lines, snapshot) {
    const sequence = projectDiagnosticResponseEventSequence(
      ownDataValue(snapshot, 'responseEventSequence'));
    if (!sequence) return;
    const pluralize = (count, singular, plural) =>
      String(count) + ' ' + (count === 1 ? singular : plural);
    lines.push('Response-event observations (R246/R248; same-response only): '
      + pluralize(sequence.eventCount, 'event', 'events') + '; '
      + pluralize(sequence.supportedEventKindCount, 'supported kind', 'supported kinds') + '; '
      + pluralize(sequence.unrecognizedEventKindCount, 'unrecognized kind', 'unrecognized kinds') + '; '
      + pluralize(sequence.unresolvedEventKindCount, 'kind unresolved', 'kinds unresolved') + '; '
      + 'actor roster joins ' + String(sequence.actorRosterBoundCount) + ' bound / '
      + String(sequence.actorIdentityUnresolvedCount) + ' unresolved; target roster joins '
      + String(sequence.targetRosterBoundCount) + ' bound / '
      + String(sequence.targetIdentityUnresolvedCount) + ' unresolved; cursor '
      + RESPONSE_EVENT_CURSOR_STATUS_LABELS[sequence.cursorStatus] + '.');
    lines.push('Response ordering boundary: new_logs array position is response-local only; authenticated action/gameplay order, decision-point readiness, WPR readiness and likelihoods are not established.');
  }

  function projectDiagnosticTurnCycleObservation(value) {
    if (!isDisplayRecord(value)) return null;
    const status = displayEnum(value, 'status', ['accepted', 'exact_replay_idempotent']);
    if (status === null
        || displayBoolean(value, 'accepted') !== true
        || displayBoolean(value, 'observationOnly') !== true
        || boundedDisplayInteger(ownDataValue(value, 'extraNetworkRequests'), 0, 0) !== 0
        || displayBoolean(value, 'fullMatchHistoryCertified') !== false
        || displayBoolean(value, 'strategicDecisionAuthorized') !== false
        || displayBoolean(value, 'schedulerOrderCertified') !== false
        || displayBoolean(value, 'blankRotationInferred') !== false
        || displayBoolean(value, 'rotationPredictionAuthorized') !== false
        || displayBoolean(value, 'futureOpponentActionPredictionAuthorized') !== false
        || displayBoolean(value, 'serverLegalActionsEstablished') !== false
        || displayBoolean(value, 'trainingEligible') !== false
        || displayBoolean(value, 'realMatchQualified') !== false) return null;

    const observedOwnerTurnCount = boundedDisplayInteger(
      ownDataValue(value, 'observedOwnerTurnCount'), 0, 1000000);
    const actionCount = boundedDisplayInteger(ownDataValue(value, 'actionCount'), 0, 1000000);
    const timeoutMarkerCount = boundedDisplayInteger(
      ownDataValue(value, 'timeoutMarkerCount'), 0, 1000000);
    const explicitSkipCount = boundedDisplayInteger(
      ownDataValue(value, 'explicitSkipCount'), 0, 1000000);
    const observedOrderCycleCount = boundedDisplayInteger(
      ownDataValue(value, 'observedOrderCycleCount'), 0, 1000000);
    const historyBeginsAtLogZero = displayBoolean(value, 'historyBeginsAtLogZero');
    const rawUnassignedCount = ownDataValue(value, 'unassignedEventCount');
    const unassignedEventCount = rawUnassignedCount === null
      ? null : boundedDisplayInteger(rawUnassignedCount, 0, 1000000);
    const sourceCounts = ownDataValue(value, 'classificationCounts');
    if (observedOwnerTurnCount === null || actionCount === null
        || timeoutMarkerCount === null || explicitSkipCount === null
        || observedOrderCycleCount === null || historyBeginsAtLogZero === null
        || (rawUnassignedCount !== null && unassignedEventCount === null)
        || !isDisplayRecord(sourceCounts)) return null;

    const classificationCounts = {};
    for (let index = 0; index < TURN_CYCLE_DISPLAY_CLASSIFICATIONS.length; index += 1) {
      const key = TURN_CYCLE_DISPLAY_CLASSIFICATIONS[index][0];
      const count = boundedDisplayInteger(ownDataValue(sourceCounts, key), 0, 1000000);
      if (count === null) return null;
      classificationCounts[key] = count;
    }
    return {
      status,
      observedOwnerTurnCount,
      actionCount,
      timeoutMarkerCount,
      explicitSkipCount,
      unassignedEventCount,
      observedOrderCycleCount,
      historyBeginsAtLogZero,
      classificationCounts
    };
  }

  function projectDiagnosticTurnCycleObservationError(value) {
    if (!isDisplayRecord(value)
        || ownDataValue(value, 'status') !== 'rejected_observation_only'
        || ownDataValue(value, 'requestSent') !== false) return null;
    const phase = displayEnum(value, 'phase', Object.keys(TURN_CYCLE_ERROR_PHASE_LABELS));
    return phase === null ? null : {
      phase: TURN_CYCLE_ERROR_PHASE_LABELS[phase]
    };
  }

  function appendTurnCycleDiagnostics(lines, snapshot) {
    const cycle = projectDiagnosticTurnCycleObservation(
      ownDataValue(snapshot, 'turnCycleObservation'));
    if (cycle) {
      const replay = cycle.status === 'exact_replay_idempotent';
      const unassigned = cycle.unassignedEventCount === null
        ? '' : '; ' + String(cycle.unassignedEventCount) + ' unassigned events';
      const pluralize = (count, singular, plural) =>
        String(count) + ' ' + (count === 1 ? singular : plural);
      lines.push('Turn-cycle observations (R439; log segments only): '
        + pluralize(cycle.observedOwnerTurnCount, 'owner-turn segment', 'owner-turn segments') + '; '
        + pluralize(cycle.actionCount, 'action', 'actions') + '; '
        + pluralize(cycle.timeoutMarkerCount, 'timeout marker', 'timeout markers') + '; '
        + pluralize(cycle.explicitSkipCount, 'explicit skip', 'explicit skips')
        + unassigned + (replay ? ' (exact replay).' : '.'));

      const observedClassifications = [];
      for (let index = 0; index < TURN_CYCLE_DISPLAY_CLASSIFICATIONS.length; index += 1) {
        const classification = TURN_CYCLE_DISPLAY_CLASSIFICATIONS[index];
        const key = classification[0];
        const label = classification[1];
        const count = cycle.classificationCounts[key];
        if (count > 0) observedClassifications.push(String(count) + ' ' + label);
      }
      if (observedClassifications.length) {
        lines.push('Observed turn classifications: ' + observedClassifications.join('; ') + '.');
      }
      lines.push('History coverage: '
        + (cycle.historyBeginsAtLogZero ? 'the observed batch begins at log zero' : 'the observed batch starts after log zero')
        + '; complete match history is not certified'
        + (cycle.observedOrderCycleCount > 0
          ? '; ' + String(cycle.observedOrderCycleCount) + ' repeated order pattern(s) remain observational only' : '')
        + '.');
      lines.push('Observation boundary: scheduler order, blank rotations, future opponent actions, server legality, training eligibility, and permission to submit are not established.');
    }

    const error = projectDiagnosticTurnCycleObservationError(
      ownDataValue(snapshot, 'turnCycleObservationError'));
    if (error) {
      lines.push('Latest turn-cycle batch was rejected during ' + error.phase
        + '; no gameplay request was sent.'
        + (cycle ? ' The last accepted aggregate remains visible.' : ''));
    }
  }

  function appendShadowRecoveryDiagnostics(lines, snapshot) {
    const attempts = boundedDisplayInteger(
      ownDataValue(snapshot, 'stateReadReconnectAttempts'), 0, 1000000
    );
    const retryDelayMs = boundedDisplayInteger(
      ownDataValue(snapshot, 'stateReadNextRetryDelayMs'), 1, 30000
    );
    const shadowRunning = ownDataValue(snapshot, 'shadowRunning') === true;
    const lastError = ownDataValue(snapshot, 'lastError');
    if (isDisplayRecord(lastError)) {
      const code = displayEnum(lastError, 'code', PANEL_SAFE_RUNTIME_ERROR_CODES);
      lines.push(code
        ? 'Latest Shadow error: ' + code + '.'
        : 'Latest Shadow error: details withheld from the preview.');
    }
    if (attempts !== null && attempts > 0) {
      if (shadowRunning) {
        lines.push('State refresh: ' + String(attempts)
          + ' reconnect attempt(s) recorded; '
          + (retryDelayMs === null
            ? 'next retry timing is not currently published.'
            : 'next state read retry in ' + String(retryDelayMs) + ' ms.'));
      } else {
        lines.push('State refresh: ' + String(attempts)
          + ' reconnect attempt(s) were recorded before the Shadow session stopped. '
          + 'Select Start shadow to retry.');
      }
    } else if (isDisplayRecord(lastError) && !shadowRunning) {
      lines.push('Shadow is stopped after a runtime error. Select Start shadow to resume.');
    }
  }

  function renderDecisionPreview(snapshot) {
    const lines = [];
    appendShadowRecoveryDiagnostics(lines, snapshot);
    appendResponseEventSequenceDiagnostics(lines, snapshot);
    appendTurnCycleDiagnostics(lines, snapshot);
    const result = ownDataValue(snapshot, 'lastResult');
    if (!isDisplayRecord(result)) {
      lines.push('No decision preview yet. Start Shadow to inspect a current response.');
      decisionPreviewText.textContent = lines.join('\n');
      return;
    }

    const actorTurnStatus = ownDataValue(result, 'actorTurnStatus');
    const turnNo = boundedDisplayInteger(ownDataValue(result, 'turnNo'));
    if (actorTurnStatus === 'current_viewer_actor_verified') {
      lines.push(turnNo === null
        ? 'Actor mapping: verified for this response.'
        : 'Actor mapping: verified for turn ' + String(turnNo) + '.');
    } else if (actorTurnStatus === 'not_eligible') {
      lines.push('Actor and turn: not eligible to act on this response.');
    } else {
      lines.push('Actor mapping and turn binding: not established.');
    }

    const terminalOutcome = ownDataValue(result, 'terminalOutcome');
    if (isDisplayRecord(terminalOutcome)
        && ownDataValue(terminalOutcome, 'status') === 'ended_outcome_unmapped') {
      lines.push('Match ended. Winner/draw attribution remains unknown; no action was evaluated.');
      const terminalRequestOutcome = ownDataValue(result, 'requestOutcome');
      if (ownDataValue(terminalRequestOutcome, 'requestSent') === false) {
        lines.push('Gameplay action request: not sent.');
      }
      decisionPreviewText.textContent = lines.join('\n');
      return;
    }

    const sourceWatermark = ownDataValue(result, 'sourceWatermark');
    const sourceStatus = ownDataValue(sourceWatermark, 'status');
    const responseTurn = boundedDisplayInteger(ownDataValue(sourceWatermark, 'responseTurnNo'), 0, 1000000000);
    const decisionTurn = boundedDisplayInteger(ownDataValue(sourceWatermark, 'decisionTurnNo'), 0, 1000000000);
    const localReadAgeMs = boundedDisplayInteger(ownDataValue(sourceWatermark, 'localStateReadAgeMs'), 0, 86400000);
    const freshnessLimitMs = boundedDisplayInteger(ownDataValue(sourceWatermark, 'freshnessLimitMs'), 1, 60000);
    const freshnessVerified = localReadAgeMs !== null && freshnessLimitMs !== null
      && localReadAgeMs <= freshnessLimitMs;
    const sourceBound = sourceStatus === 'same_response_bound' && freshnessVerified
      && ownDataValue(sourceWatermark, 'source') === 'same_origin_state_get'
      && ownDataValue(sourceWatermark, 'pageMatchBound') === true
      && (ownDataValue(sourceWatermark, 'actorSide') === 'ally'
        || ownDataValue(sourceWatermark, 'actorSide') === 'enemy')
      && responseTurn !== null && decisionTurn !== null && responseTurn === decisionTurn
      && actorTurnStatus === 'current_viewer_actor_verified';
    if (sourceBound) {
      lines.push('Source watermark: same-origin state GET; page match pinned; actor side '
        + String(ownDataValue(sourceWatermark, 'actorSide')) + '; response turn '
        + String(responseTurn) + ' = Engine turn ' + String(decisionTurn) + '.');
    } else {
      if (sourceStatus === 'stale_response'
          || (localReadAgeMs !== null && freshnessLimitMs !== null && localReadAgeMs > freshnessLimitMs)) {
        lines.push('Source watermark: cached state response is stale; ranked candidates and selection withheld.');
      } else if (sourceStatus === 'freshness_unavailable' || !freshnessVerified) {
        lines.push('Source watermark: local freshness cannot be verified; ranked candidates and selection withheld.');
      } else {
        lines.push('Source watermark: not verified for this exact response; ranked candidates and selection withheld.');
      }
      const unboundRequestOutcome = ownDataValue(result, 'requestOutcome');
      if (ownDataValue(unboundRequestOutcome, 'requestSent') === false) {
        lines.push('Gameplay action request: not sent.');
      }
      decisionPreviewText.textContent = lines.join('\n');
      return;
    }

    const candidateCount = boundedDisplayInteger(ownDataValue(result, 'legalActionCount'));
    const coverageStatus = ownDataValue(result, 'candidateSetStatus');
    const completeEmptyCandidateSet = candidateCount === 0
      && coverageStatus === 'complete_for_current_viewer_inventory_no_candidates';
    if (candidateCount !== null) {
      if (completeEmptyCandidateSet) {
        lines.push('Engine candidates: none; same-response inventory coverage verified; no eligible actions.');
      } else {
        const coverage = coverageStatus === 'complete_for_current_viewer_inventory'
          ? 'same-response inventory coverage verified'
          : 'candidate-set completeness unverified';
        lines.push('Engine candidates: ' + String(candidateCount) + ' returned; ' + coverage + '.');
      }
    } else {
      lines.push('Engine candidates: count not observed.');
    }

    const hypothesis = ownDataValue(result, 'hypothesisAnalysis');
    const hypothesisRecommendation = ownDataValue(hypothesis, 'recommendation');
    const hypothesisRecommendationStatus = ownDataValue(hypothesisRecommendation, 'status');
    const multiWorld = ownDataValue(result, 'multiWorldAnalysis');
    const plannerRecommendationStatus = ownDataValue(multiWorld, 'recommendationStatus');
    const selectedAction = ownDataValue(result, 'selectedAction');
    const selectedStatus = ownDataValue(selectedAction, 'status');
    if (completeEmptyCandidateSet) {
      lines.push('Engine selection: unavailable because the verified inventory contains no eligible actions.');
    } else if (selectedStatus === 'selected') {
      const actionType = ownDataValue(selectedAction, 'actionType');
      const actionLabel = actionType === 'skill' ? 'skill action'
        : actionType === 'other' ? 'other action' : 'action type not observed';
      const targetCount = boundedDisplayInteger(ownDataValue(selectedAction, 'targetCount'), 0, 512);
      const targetLabel = targetCount === null ? ''
        : targetCount === 1 ? ' to 1 target'
          : targetCount > 1 ? ' to ' + String(targetCount) + ' targets' : ' with no target';
      lines.push('Preview selection: ' + actionLabel + targetLabel + '.');
      const selectionBasis = ownDataValue(selectedAction, 'selectionBasis');
      const basisLabel = Object.prototype.hasOwnProperty.call(SELECTION_BASIS_LABELS, selectionBasis)
        ? SELECTION_BASIS_LABELS[selectionBasis] : null;
      lines.push('Selection basis: ' + (basisLabel || 'not established') + '.');
    } else if (selectedStatus === 'withheld_unresolved_outcome'
        || hypothesisRecommendationStatus === 'withheld_unresolved_action_outcomes') {
      lines.push('Engine abstained: action outcomes remain unresolved.');
    } else if (plannerRecommendationStatus === 'withheld_robust_tie') {
      lines.push('Engine abstained: robust multi-world comparison was tied.');
    } else {
      lines.push('Engine did not select an action for this response.');
    }
    if (hypothesis && typeof hypothesis === 'object') {
      const hypothesisWorldCount = boundedDisplayInteger(ownDataValue(hypothesis, 'worldCount'), 1, 256);
      if (hypothesisWorldCount !== null) {
        const hypothesisSetComplete = ownDataValue(hypothesis, 'hypothesisSetComplete');
        const setStatus = hypothesisSetComplete === true ? 'set marked complete'
          : hypothesisSetComplete === false ? 'set incomplete' : 'set completeness unknown';
        const probabilitiesAssigned = ownDataValue(hypothesis, 'probabilitiesAssigned');
        const probabilityStatus = probabilitiesAssigned === false ? 'no probabilities assigned'
          : probabilitiesAssigned === true ? 'probabilities assigned' : 'probability status unknown';
        lines.push('Mechanics hypotheses: ' + String(hypothesisWorldCount) + ' worlds; '
          + setStatus + '; ' + probabilityStatus + '.');
      }
      if (hypothesisRecommendationStatus === 'conditional_live_candidate_in_incomplete_hypothesis_set') {
        lines.push('Any hypothesis recommendation is conditional on an incomplete set of modeled mechanics.');
      } else if (hypothesisRecommendationStatus === 'withheld_unresolved_action_outcomes') {
        lines.push('No hypothesis recommendation: modeled action outcomes are unresolved.');
      } else if (hypothesisRecommendationStatus === 'withheld_unbound_source') {
        lines.push('No hypothesis recommendation: the source response is not bound to this Engine turn.');
      }
      if (hypothesisRecommendationStatus === 'conditional_live_candidate_in_incomplete_hypothesis_set') {
        lines.push('Recommendation scope: conditional only; gameplay submission is not authorized.');
      }

      const rankedCandidates = ownDataValue(hypothesis, 'rankedCandidates');
      const candidateLines = [];
      try {
        if (Array.isArray(rankedCandidates)) {
          const lengthDescriptor = Object.getOwnPropertyDescriptor(rankedCandidates, 'length');
          const length = lengthDescriptor
            && Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
            ? lengthDescriptor.value : -1;
          // The ranked list is a union across worlds, not one world's
          // provider list. Its total length can exceed the per-world cap;
          // this preview reads only the first five own-data rows.
          if (Number.isSafeInteger(length) && length >= 0) {
            for (let index = 0; index < Math.min(length, 5); index += 1) {
              const rowDescriptor = Object.getOwnPropertyDescriptor(rankedCandidates, String(index));
              if (!rowDescriptor || !Object.prototype.hasOwnProperty.call(rowDescriptor, 'value')) continue;
              const row = rowDescriptor.value;
              if (!isDisplayRecord(row)) continue;
              const candidateHandle = ownDataValue(row, 'candidateHandle');
              if (typeof candidateHandle !== 'string' || !/^candidate:[0-9]+$/.test(candidateHandle)) continue;

              const isPreviewSelection = selectedStatus === 'selected'
                && ownDataValue(selectedAction, 'candidateHandle') === candidateHandle;
              const candidateLabel = 'Candidate ' + String(index + 1);
              const label = candidateLabel + (isPreviewSelection ? ' (preview selection)' : '');
              const availability = ownDataValue(row, 'availability');
              const presentWorldCount = boundedDisplayInteger(
                ownDataValue(availability, 'presentWorldCount'), 0, 512);
              const totalWorldCount = boundedDisplayInteger(
                ownDataValue(availability, 'totalWorldCount'), 0, 512);
              const availabilityIsValid = presentWorldCount !== null
                && totalWorldCount !== null && presentWorldCount <= totalWorldCount;
              const availabilityLabel = availabilityIsValid
                ? 'availability ' + String(presentWorldCount) + '/' + String(totalWorldCount)
                  + ' modeled worlds'
                  + (presentWorldCount < totalWorldCount
                    ? '; ranges cover present worlds only' : '')
                : 'availability unavailable';
              const worlds = displayArrayRows(ownDataValue(row, 'availabilityByWorld'), 16);
              const declaredWorldCount = boundedDisplayInteger(
                ownDataValue(row, 'availabilityByWorldCount'), 0, 256);
              if (declaredWorldCount !== null && declaredWorldCount > worlds.length) {
                candidateLines.push(candidateLabel + ' world details: ' + String(worlds.length)
                  + ' of ' + String(declaredWorldCount) + ' modeled worlds shown; display is capped at 16.');
              }
              let assumptionsRendered = 0;
              for (let worldIndex = 0; worldIndex < worlds.length; worldIndex += 1) {
                const world = worlds[worldIndex];
                const disposition = ownDataValue(world, 'candidateDisposition');
                const worldStatus = ownDataValue(world, 'status');
                const sourceWorldIndex = boundedDisplayInteger(
                  ownDataValue(world, 'worldIndex'), 0, 255);
                const worldNumber = sourceWorldIndex === null ? worldIndex + 1 : sourceWorldIndex + 1;
                const worldLabel = candidateLabel + ' world ' + String(worldNumber);
                const origin = ownDataValue(disposition, 'candidateOrigin');
                const originLabel = origin === 'baseline_current_viewer_candidate' ? 'baseline candidate'
                  : origin === 'hypothesis_modified_candidate' ? 'hypothesis-modified candidate'
                    : origin === 'hypothesis_generated_candidate' ? 'hypothesis-generated candidate'
                      : origin === 'unattributed_per_world_provider_candidate' ? 'unattributed provider candidate'
                        : 'candidate origin not observed';
                const legality = ownDataValue(disposition, 'legalityStatus');
                const legalityLabel = legality === 'verified_current_viewer_provider'
                  ? 'legality verified by current-viewer provider'
                  : legality === 'conditional_inferred_hypothesis_candidate'
                    ? 'legality inferred conditionally in this hypothesis world'
                    : legality === 'not_available_in_world' ? 'not available in this world'
                      : 'legality not established';
                const targetStatus = ownDataValue(disposition, 'targetStatus');
                const targetLabel = targetStatus === 'eligible' ? 'target eligible'
                  : targetStatus === 'excluded' ? 'target excluded'
                    : targetStatus === 'not_materialized' ? 'target not materialized'
                      : 'target disposition unknown';
                candidateLines.push(candidateLabel + ' world ' + String(worldNumber) + ': '
                  + (worldStatus === 'available' ? 'available'
                    : worldStatus === 'not_available' ? 'not available'
                      : worldStatus === 'outcome_unresolved' ? 'outcome unresolved' : 'status unknown')
                  + '; ' + originLabel + '; ' + legalityLabel + '; ' + targetLabel + '.');
                const presentation = ownDataValue(world, 'candidatePresentation');
                if (isDisplayRecord(presentation)) {
                  const descriptorObservation = ownDataValue(presentation, 'currentViewerDescriptorObservation');
                  if (isDisplayRecord(descriptorObservation)) {
                    candidateLines.push(worldLabel + ' current-viewer descriptor (same-response; informational only): '
                      + describeCurrentViewerDescriptorField('cooldown remaining',
                        ownDataValue(descriptorObservation, 'cooldownRemaining')) + '; '
                      + describeCurrentViewerDescriptorField('charges remaining',
                        ownDataValue(descriptorObservation, 'chargesRemaining')) + '; '
                      + describeCurrentViewerDescriptorField('UI availability hint',
                        ownDataValue(descriptorObservation, 'available'))
                      + '; not used as a legality gate.');
                  }
                  const actorProfile = ownDataValue(presentation, 'actorCombatProfileObservation');
                  if (isDisplayRecord(actorProfile)) {
                    const profileFields = displayArrayRows(ownDataValue(actorProfile, 'fields'), 7);
                    const profileKnown = boundedDisplayInteger(
                      ownDataValue(actorProfile, 'knownFieldCount'), 0, 7);
                    const profileParts = [];
                    for (let profileIndex = 0; profileIndex < profileFields.length; profileIndex += 1) {
                      const profileField = profileFields[profileIndex];
                      const engineField = ownDataValue(profileField, 'engineField');
                      const sourceState = ownDataValue(profileField, 'sourceState');
                      const numericValue = ownDataValue(profileField, 'value');
                      if (typeof engineField !== 'string' || typeof sourceState !== 'string') continue;
                      profileParts.push(engineField + '='
                        + ((sourceState === 'number_zero' || sourceState === 'number_positive')
                          && typeof numericValue === 'number' && Number.isFinite(numericValue)
                          ? String(numericValue) : sourceState));
                    }
                    const profileStatus = ownDataValue(actorProfile, 'status');
                    candidateLines.push(worldLabel + ' current-actor combat profile (same-response; observational only): '
                      + String(profileKnown === null ? 0 : profileKnown) + '/7 channels known'
                      + (profileParts.length ? '; ' + profileParts.join(', ') : '')
                      + '; status ' + String(profileStatus || 'not observed')
                      + '; not used as a legality gate.');
                  }
                  const skillKind = ownDataValue(presentation, 'skillKind');
                  const kindLabel = skillKind === 'atk' ? 'attack'
                    : skillKind === 'heal' ? 'heal'
                      : skillKind === 'revive' ? 'revive'
                        : skillKind === 'support' ? 'support' : 'unclassified';
                  const actionLabel = ownDataValue(presentation, 'actionType') === 'skill'
                    ? kindLabel + ' skill' : 'other action';
                  const targetCount = boundedDisplayInteger(ownDataValue(presentation, 'targetCount'), 0, 512);
                  const targetBinding = ownDataValue(presentation, 'targetBinding');
                  const targetLabel = targetBinding === 'multiple_targets'
                      || targetBinding === 'single_target' || targetBinding === 'count_only'
                    ? (targetCount === null ? 'target count unavailable'
                      : String(targetCount) + (targetCount === 1 ? ' target' : ' targets')
                        + (targetBinding === 'count_only' ? ' (count only)' : ' (target IDs hidden)'))
                    : targetBinding === 'none' ? 'no target' : 'target binding unavailable';
                  const tokenCost = boundedDisplayInteger(ownDataValue(presentation, 'tokenCost'), 0, 100000);
                  const tokenEvidence = ownDataValue(presentation, 'tokenCostEvidence') === 'canonical_fixed_game_rule'
                    ? 'canonical fixed rule' : 'evidence unavailable';
                  const readinessStatus = ownDataValue(presentation, 'readinessStatus');
                  const readinessLabel = readinessStatus === 'ready' || readinessStatus === 'blocked'
                      || readinessStatus === 'unknown' || readinessStatus === 'incomplete'
                    ? readinessStatus : 'not observed';
                  candidateLines.push(worldLabel + ' action: ' + actionLabel + '; ' + targetLabel
                    + '; token cost ' + (tokenCost === null ? 'not observed' : String(tokenCost))
                    + ' (' + tokenEvidence + '); readiness ' + readinessLabel + '.');
                  const gates = ownDataValue(presentation, 'readinessGates');
                  const gateDetails = [];
                  for (let gateIndex = 0; gateIndex < DISPLAY_READINESS_GATES.length; gateIndex += 1) {
                    const gateName = DISPLAY_READINESS_GATES[gateIndex];
                    const gateStatus = ownDataValue(gates, gateName);
                    if (gateStatus === 'satisfied' || gateStatus === 'blocked'
                        || gateStatus === 'not_applicable' || gateStatus === 'unknown') {
                      gateDetails[gateDetails.length] = gateName + '=' + gateStatus;
                    }
                  }
                  if (gateDetails.length > 0) {
                    let gateSummary = '';
                    for (let gateIndex = 0; gateIndex < gateDetails.length; gateIndex += 1) {
                      gateSummary += (gateIndex === 0 ? '' : ', ') + gateDetails[gateIndex];
                    }
                    candidateLines.push(worldLabel + ' readiness gates: ' + gateSummary + '.');
                  }
                }
                const assumptions = displayArrayRows(
                  ownDataValue(disposition, 'hypothesisAssumptions'), 3);
                for (let assumptionIndex = 0; assumptionIndex < assumptions.length
                    && assumptionsRendered < 2; assumptionIndex += 1) {
                  const assumption = ownDataValue(assumptions[assumptionIndex], 'assumption');
                  const evidenceClass = ownDataValue(assumptions[assumptionIndex], 'evidenceClass');
                  if (typeof assumption !== 'string' || assumption.length > 240
                      || /(?:^|[^a-z0-9])(?:actor|target|match|user|request|battle)[_-][a-z0-9_-]{2,}|candidate:[0-9]+|[a-f0-9]{32,}/i.test(assumption)) continue;
                  const evidenceLabel = evidenceClass === 'simulator_assumption' ? 'simulator assumption'
                    : evidenceClass === 'cross_source_inference' ? 'cross-source inference'
                      : evidenceClass === 'observed_context' ? 'observed context' : 'evidence class unavailable';
                  candidateLines.push(candidateLabel + ' assumption (' + evidenceLabel + '): ' + assumption);
                  assumptionsRendered += 1;
                }
              }

              if (ownDataValue(row, 'status') === 'outcome_unresolved') {
                candidateLines.push(label + ': ' + availabilityLabel
                  + '; outcome unresolved; score and rank withheld.');
                continue;
              }

              const rankRange = ownDataValue(row, 'rankRange');
              const bestRank = boundedDisplayInteger(ownDataValue(rankRange, 'best'), 1, MAX_DISPLAY_CANDIDATE_RANK);
              const worstRank = boundedDisplayInteger(ownDataValue(rankRange, 'worst'), 1, MAX_DISPLAY_CANDIDATE_RANK);
              const rankLabel = bestRank !== null && worstRank !== null && bestRank <= worstRank
                ? 'rank ' + String(bestRank) + '–' + String(worstRank)
                : 'rank range unavailable';
              const scoreRange = ownDataValue(row, 'scoreRange');
              const minScore = ownDataValue(scoreRange, 'min');
              const maxScore = ownDataValue(scoreRange, 'max');
              const scoresValid = Number.isFinite(minScore) && Number.isFinite(maxScore)
                && Math.abs(minScore) <= 1000000000 && Math.abs(maxScore) <= 1000000000
                && minScore <= maxScore;
              const formatScore = value => {
                const rounded = Math.round(value * 1000) / 1000;
                return String(Object.is(rounded, -0) ? 0 : rounded);
              };
              const scoreLabel = scoresValid
                ? 'score ' + formatScore(minScore) + ' to ' + formatScore(maxScore)
                : 'score range unavailable';
              candidateLines.push(label + ': ' + rankLabel + '; ' + scoreLabel
                + '; ' + availabilityLabel + '.');
            }
          }
        }
      } catch (_) {
        // The panel is diagnostic-only: malformed or accessor-backed rows are omitted.
      }
      if (candidateLines.length > 0) {
        lines.push('Modeled candidate summaries (rank and score ranges across the analyzed set):');
        lines.push(...candidateLines);
      }
    }

    const readiness = ownDataValue(result, 'currentViewerReadinessRankings');
    if (isDisplayRecord(readiness)
        && ownDataValue(readiness, 'authority') === 'observational_only_not_legality'
        && ownDataValue(readiness, 'probabilitiesAssigned') === false
        && ownDataValue(readiness, 'liveSubmissionAuthorized') === false) {
      const coverage = ownDataValue(readiness, 'observationCoverage');
      const coverageComplete = ownDataValue(coverage, 'complete') === true;
      const totalCandidates = boundedDisplayInteger(
        ownDataValue(coverage, 'totalCandidateCount'), 0, 1000000);
      const boundCandidates = boundedDisplayInteger(
        ownDataValue(coverage, 'boundCandidateCount'), 0, 1000000);
      const fullyObservedCandidates = boundedDisplayInteger(
        ownDataValue(coverage, 'fullyObservedCandidateCount'), 0, 1000000);
      const unknownFieldCount = boundedDisplayInteger(
        ownDataValue(coverage, 'unknownFieldCount'), 0, 1000000);
      const readinessStatus = ownDataValue(readiness, 'status');
      lines.push('Current-viewer readiness sensitivity (same-response me.skills; observational only, not legality):');
      const readinessSelection = ownDataValue(result, 'currentViewerReadinessSelection');
      if (isDisplayRecord(readinessSelection)) {
        const selectionStatus = ownDataValue(readinessSelection, 'status');
        if (selectionStatus === 'selected_robust_candidate') {
          lines.push('Robust readiness selection: a candidate is common to every mechanics world and readiness interpretation.');
        } else if (selectionStatus === 'withheld_no_candidate_common_to_all_mechanics_worlds') {
          lines.push('Robust readiness selection withheld: no candidate is present in every mechanics world. A separately qualified conditional mechanics-world recommendation, when present, is reported independently.');
        } else if (selectionStatus === 'withheld_no_candidate_common_to_all_interpretations') {
          lines.push('Robust readiness selection withheld: every candidate common to all mechanics worlds is blocked in at least one readiness interpretation.');
        } else if (selectionStatus === 'withheld_robust_candidate_tie') {
          lines.push('Robust readiness selection withheld: multiple common candidates share the highest worst-case score.');
        } else {
          lines.push('Robust readiness selection withheld: readiness evidence or candidate coverage is incomplete or invalid.');
        }
      }
      if (readinessStatus === 'withheld_unbound_source') {
        lines.push('Readiness rankings withheld because the source response is no longer bound to this Engine turn.');
      } else {
        const mechanicsExcluded = boundedDisplayInteger(
          ownDataValue(coverage, 'mechanicsExcludedCandidateCount'), 0, 1000000);
        const candidateSetsStable = ownDataValue(coverage, 'candidateSetStableAcrossMechanicsWorlds');
        lines.push('Observation coverage: ' + (coverageComplete ? 'complete' : 'incomplete')
          + '; ' + String(boundCandidates === null ? 0 : boundCandidates) + '/'
          + String(totalCandidates === null ? 0 : totalCandidates)
          + ' candidates present in every mechanics world and readiness-bound; '
          + String(fullyObservedCandidates === null ? 0 : fullyObservedCandidates)
          + ' fully observed; ' + String(unknownFieldCount === null ? 0 : unknownFieldCount)
          + ' unknown readiness fields.');
        if (mechanicsExcluded !== null && mechanicsExcluded > 0
            && candidateSetsStable === false) {
          lines.push(String(mechanicsExcluded)
            + ' union candidate(s) appear only in a subset of mechanics worlds and are excluded from robust readiness rankings.');
        }
        const profileLabels = {
          descriptor_ignored: 'descriptor ignored',
          positive_cooldown_blocks: 'positive cooldown blocks',
          zero_charges_blocks: 'zero charges block',
          explicit_unavailable_blocks: 'explicit unavailable blocks',
          any_observed_block: 'any observed block'
        };
        const profileRows = displayArrayRows(ownDataValue(readiness, 'readinessRankings'), 5);
        for (let profileIndex = 0; profileIndex < profileRows.length; profileIndex += 1) {
          const profile = profileRows[profileIndex];
          const profileId = ownDataValue(profile, 'id');
          const profileLabel = Object.prototype.hasOwnProperty.call(profileLabels, profileId)
            ? profileLabels[profileId] : 'unrecognized interpretation';
          const profileStatus = ownDataValue(profile, 'status');
          const candidateCount = boundedDisplayInteger(
            ownDataValue(profile, 'candidateCount'), 0, 1000000);
          const profileStatusLabel = profileStatus === 'unique_best_under_interpretation'
            ? 'unique best under this interpretation'
            : profileStatus === 'withheld_all_candidates_blocked' ? 'all candidates blocked'
              : profileStatus === 'withheld_readiness_tie' ? 'top score tied'
                : profileStatus === 'withheld_incomplete_readiness_evidence' ? 'withheld: readiness evidence incomplete'
                  : profileStatus === 'withheld_incomplete_candidate_coverage' ? 'withheld: candidate coverage incomplete'
                    : profileStatus === 'withheld_no_robust_scored_candidates' ? 'no robust scored candidates'
                      : 'status not observed';
          lines.push('  ' + profileLabel + ': '
            + String(candidateCount === null ? 0 : candidateCount)
            + ' eligible; ' + profileStatusLabel + '.');
          const candidateRankings = displayArrayRows(
            ownDataValue(profile, 'candidateRankings'), 10);
          for (let rankIndex = 0; rankIndex < Math.min(candidateRankings.length, 5); rankIndex += 1) {
            const row = candidateRankings[rankIndex];
            const candidateIndex = boundedDisplayInteger(
              ownDataValue(row, 'candidateIndex'), 0, 999999);
            const rank = boundedDisplayInteger(ownDataValue(row, 'rank'), 1, MAX_DISPLAY_CANDIDATE_RANK);
            const score = ownDataValue(row, 'worstCaseScore');
            if (candidateIndex === null || totalCandidates === null
                || candidateIndex >= totalCandidates || rank === null || !Number.isFinite(score)
                || Math.abs(score) > 1000000000) continue;
            const roundedScore = Math.round(score * 1000) / 1000;
            const displayScore = Object.is(roundedScore, -0) ? 0 : roundedScore;
            lines.push('    Candidate ' + String(candidateIndex + 1)
              + ': readiness rank ' + String(rank)
              + '; worst-case policy score ' + String(displayScore) + '.');
          }
          const rankedCandidateCount = boundedDisplayInteger(
            ownDataValue(profile, 'rankedCandidateCount'), 0, 1000000);
          if (rankedCandidateCount !== null && rankedCandidateCount > Math.min(candidateRankings.length, 5)) {
            lines.push('    ' + String(Math.min(candidateRankings.length, 5))
              + ' of ' + String(rankedCandidateCount) + ' ranked candidates shown.');
          }
        }
        lines.push('These are unweighted readiness interpretations over Native candidates present in every modeled mechanics world. Partial-world union candidates remain in mechanics diagnostics and are excluded from the robust readiness intersection. They do not change legality, assign probabilities, or authorize action submission.');
      }
    }

      // The panel preview receives the raw status snapshot, not the separate
      // JSON status projection. Sanitize the mode subrecord once at this boundary.
      const modeSensitivity = projectDiagnosticCurrentViewerModeSensitivity(
        ownDataValue(readiness, 'currentViewerModeSensitivity'));
      if (isDisplayRecord(modeSensitivity)
          && ownDataValue(modeSensitivity, 'authority') === 'observational_only_not_legality'
          && ownDataValue(modeSensitivity, 'probabilitiesAssigned') === false
          && ownDataValue(modeSensitivity, 'liveSubmissionAuthorized') === false) {
        const currentMode = ownDataValue(modeSensitivity, 'currentMode');
        const modeCoverage = ownDataValue(modeSensitivity, 'observationCoverage');
        const modeTotal = boundedDisplayInteger(
          ownDataValue(modeCoverage, 'totalCandidateCount'), 0, 1000000);
        const modeBound = boundedDisplayInteger(
          ownDataValue(modeCoverage, 'boundCandidateCount'), 0, 1000000);
        const modeKnown = boundedDisplayInteger(
          ownDataValue(modeCoverage, 'knownCandidateCount'), 0, 1000000);
        const modeUnknownCount = boundedDisplayInteger(
          ownDataValue(modeCoverage, 'unknownCandidateCount'), 0, 1000000) || 0;
        const modeUnboundCount = boundedDisplayInteger(
          ownDataValue(modeCoverage, 'unboundCandidateCount'), 0, 1000000) || 0;
        const modeUnscoredCount = boundedDisplayInteger(
          ownDataValue(modeCoverage, 'unscoredCandidateCount'), 0, 1000000) || 0;
        lines.push('Current-viewer mode sensitivity (same-response me.skills.allowed_modes; observational only, not legality):');
        lines.push('Current mode: '
          + (currentMode === 'solo' || currentMode === 'team' ? currentMode : 'unclassified')
          + ' (derived from the complete same-response roster shape).');
        lines.push('Mode evidence coverage: '
          + String(modeBound === null ? 0 : modeBound) + '/'
          + String(modeTotal === null ? 0 : modeTotal) + ' candidates bound; '
          + String(modeKnown === null ? 0 : modeKnown) + ' known; '
          + String(modeUnknownCount) + ' unknown; '
          + String(modeUnboundCount) + ' unbound; '
          + String(modeUnscoredCount) + ' unscored.');
        const modeHypotheses = displayArrayRows(
          ownDataValue(modeSensitivity, 'modeHypotheses'), 2);
        const modeProfileLabels = {
          descriptor_ignored: 'descriptor ignored',
          known_allowed_modes_exclude_other_mode: 'known nonempty allowed_modes interpretation'
        };
        for (let profileIndex = 0; profileIndex < modeHypotheses.length; profileIndex += 1) {
          const profile = modeHypotheses[profileIndex];
          const profileId = ownDataValue(profile, 'id');
          const profileLabel = Object.prototype.hasOwnProperty.call(modeProfileLabels, profileId)
            ? modeProfileLabels[profileId] : 'unrecognized mode interpretation';
          const profileStatus = ownDataValue(profile, 'status');
          const candidateCount = boundedDisplayInteger(
            ownDataValue(profile, 'candidateCount'), 0, 1000000);
          const profileStatusLabel = profileStatus === 'unique_best_under_interpretation'
            ? 'unique best under this interpretation'
            : profileStatus === 'unique_best_under_observed_mode_interpretation'
              ? 'unique best under observed mode interpretation'
              : profileStatus === 'withheld_all_candidates_excluded_by_observed_mode'
                ? 'all candidates excluded by the observed mode'
                : profileStatus === 'withheld_incomplete_allowed_modes_evidence'
                  ? 'withheld: allowed-modes evidence incomplete'
                  : profileStatus === 'withheld_mode_sensitivity_tie'
                    ? 'top score tied'
                    : profileStatus === 'withheld_incomplete_candidate_coverage'
                      ? 'withheld: candidate coverage incomplete'
                      : profileStatus === 'withheld_no_robust_scored_candidates'
                        ? 'no robust scored candidates' : 'status not observed';
          lines.push('  ' + profileLabel + ': '
            + String(candidateCount === null ? 0 : candidateCount)
            + ' eligible; ' + profileStatusLabel + '.');
          const blockedCount = boundedDisplayInteger(
            ownDataValue(profile, 'blockedCandidateCount'), 0, 1000000) || 0;
          if (blockedCount > 0) {
            lines.push('    ' + String(blockedCount)
              + ' candidate(s) excluded only in this observational interpretation.');
          }
          const candidateRankings = displayArrayRows(
            ownDataValue(profile, 'candidateRankings'), 10);
          for (let rankIndex = 0; rankIndex < Math.min(candidateRankings.length, 5); rankIndex += 1) {
            const row = candidateRankings[rankIndex];
            const candidateIndex = boundedDisplayInteger(
              ownDataValue(row, 'candidateIndex'), 0, 999999);
            const rank = boundedDisplayInteger(
              ownDataValue(row, 'rank'), 1, MAX_DISPLAY_CANDIDATE_RANK);
            const score = ownDataValue(row, 'worstCaseScore');
            if (candidateIndex === null || modeTotal === null
                || candidateIndex >= modeTotal || rank === null || !Number.isFinite(score)
                || Math.abs(score) > 1000000000) continue;
            const roundedScore = Math.round(score * 1000) / 1000;
            const displayScore = Object.is(roundedScore, -0) ? 0 : roundedScore;
            lines.push('    Candidate ' + String(candidateIndex + 1)
              + ': mode rank ' + String(rank)
              + '; worst-case policy score ' + String(displayScore) + '.');
          }
        }
        lines.push('These unweighted mode interpretations do not change Native legal actions, assign probabilities, establish server legality, or authorize action submission.');
      }

    if (multiWorld && typeof multiWorld === 'object') {
      const stateWorldCount = boundedDisplayInteger(ownDataValue(multiWorld, 'stateWorldCount'), 1, 256);
      const opponentPolicyCount = boundedDisplayInteger(ownDataValue(multiWorld, 'opponentPolicyCount'), 1, 256);
      const completedCellCount = boundedDisplayInteger(ownDataValue(multiWorld, 'completedCellCount'), 0, 256);
      const expectedCellCount = boundedDisplayInteger(ownDataValue(multiWorld, 'expectedCellCount'), 1, 256);
      const missingCellCount = boundedDisplayInteger(ownDataValue(multiWorld, 'missingCellCount'), 0, 256);
      const gridComplete = ownDataValue(multiWorld, 'gridComplete') === true
        && completedCellCount !== null && expectedCellCount !== null
        && completedCellCount === expectedCellCount && missingCellCount === 0;
      if (stateWorldCount !== null && opponentPolicyCount !== null
          && completedCellCount !== null && expectedCellCount !== null) {
        let gridStatus = String(completedCellCount) + '/' + String(expectedCellCount) + ' cells completed';
        if (gridComplete) {
          gridStatus += ' (complete)';
        } else if (missingCellCount !== null && missingCellCount > 0) {
          gridStatus += '; ' + String(missingCellCount) + ' cell(s) missing';
        } else {
          gridStatus += '; grid completeness not established';
        }
        const candidateOutcomeCount = boundedDisplayInteger(ownDataValue(multiWorld, 'candidateOutcomeCount'), 0, 131072);
        const gridDetails = candidateOutcomeCount === null ? ''
          : '; ' + String(candidateOutcomeCount) + ' candidate outcomes';
        lines.push('Continuation grid: ' + String(stateWorldCount) + ' state worlds × '
          + String(opponentPolicyCount) + ' opponent policies; ' + gridStatus + gridDetails + '.');
      }
      const horizonPlies = boundedDisplayInteger(ownDataValue(multiWorld, 'horizonPlies'), 1, 160);
      if (horizonPlies !== null) lines.push('Continuation horizon: ' + String(horizonPlies) + ' plies.');
      if (ownDataValue(multiWorld, 'aggregation') === 'maximin_over_enumerated_cells') {
        lines.push('Cross-world comparison: maximin over enumerated cells.');
      }
      if (ownDataValue(multiWorld, 'probabilitiesAssigned') === false) {
        lines.push('Continuation scenarios are unweighted; no probabilities are assigned.');
      }
      if (ownDataValue(multiWorld, 'qualification') === 'research_only_unqualified') {
        lines.push('Planner status: research-only and unqualified.');
      }
    }

    const stateAge = boundedDisplayInteger(ownDataValue(snapshot, 'localStateReadAgeMs'), 0, 86400000);
    if (stateAge !== null) lines.push('Last decoded state response: ' + String(stateAge) + ' ms ago (local elapsed time).');

    const requestOutcome = ownDataValue(result, 'requestOutcome');
    const requestSent = ownDataValue(requestOutcome, 'requestSent');
    if (requestSent === false) {
      lines.push('Gameplay action request: not sent.');
    } else if (requestSent === true) {
      lines.push('Gameplay action request: sent; acknowledgement and reconciliation must be checked separately.');
    } else {
      lines.push('Gameplay action request: disposition not established.');
    }

    decisionPreviewText.textContent = lines.length
      ? lines.join('\n')
      : 'Decision details are not available for this response.';
  }

  const buttons = {};
  function readStatusSnapshot() {
    try {
      const current = client.getStatus();
      return current && typeof current === 'object' && !Array.isArray(current)
        ? current : null;
    } catch (_) {
      return null;
    }
  }

  const MATCHMAKING_STATUSES = panelSetFromArray([
    'adapter_unavailable', 'disabled', 'stopped_pending_reconciliation',
    'checking_queue', 'idle', 'joining_queue', 'queued', 'matched',
    'starting_match', 'in_match', 'reconciling',
    'ambiguous_reconciliation_required', 'rejected', 'adapter_error'
  ]);
  const MATCHMAKING_OUTCOMES = panelSetFromArray([
    'not_sent', 'pending', 'ambiguous', 'accepted', 'rejected',
    'not_applied', 'reconciled'
  ]);
  const MATCHMAKING_ERRORS = panelSetFromArray([
    'MATCHMAKING_SCHEDULER_UNAVAILABLE',
    'MATCHMAKING_ADAPTER_CALL_FAILED',
    'MATCHMAKING_ADAPTER_RESULT_INVALID',
    'MATCHMAKING_ADAPTER_TIMEOUT',
    'MATCHMAKING_REQUEST_TIMEOUT_UNAVAILABLE',
    'MATCHMAKING_REQUEST_ID_UNAVAILABLE',
    'MATCHMAKING_ABORT_CONTROLLER_UNAVAILABLE',
    'MATCHMAKING_RECONCILIATION_REJECTED'
  ]);

  function summarizeMatchmaking(value) {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    return Object.freeze({
      status: MATCHMAKING_STATUSES.has(source?.status) ? source.status : 'adapter_unavailable',
      adapterAvailable: source?.adapterAvailable === true,
      enabled: source?.enabled === true,
      queueState: typeof source?.queueState === 'string'
        && ['not_observed', 'idle', 'queued', 'matched', 'in_match', 'started',
          'ambiguous', 'not_applied', 'rejected', 'unavailable'].includes(source.queueState)
        ? source.queueState : 'not_observed',
      pendingOperation: ['join', 'start'].includes(source?.pendingOperation)
        ? source.pendingOperation : null,
      requestOutcome: MATCHMAKING_OUTCOMES.has(source?.requestOutcome)
        ? source.requestOutcome : 'not_sent',
      lastErrorCode: MATCHMAKING_ERRORS.has(source?.lastErrorCode)
        ? source.lastErrorCode : null
    });
  }

  const actions = [
    ['start', 'Start', 'start'],
    ['shadowStart', 'Start shadow', 'startShadow'],
    ['matchmakingStart', 'Enable unattended matchmaking', 'startUnattendedMatchmaking'],
    ['matchmakingStop', 'Disable unattended matchmaking', 'stopUnattendedMatchmaking'],
    ['stop', 'Stop', 'stop'],
    ['tick', 'Run one decision', 'tickNow']
  ];
  const controls = doc.createElement('div');
  for (let actionIndex = 0; actionIndex < actions.length; actionIndex += 1) {
    const actionSpec = actions[actionIndex];
    const key = actionSpec[0];
    const label = actionSpec[1];
    const method = actionSpec[2];
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => {
      if (destroyed) return;
      // Stop is the safety control: it must not depend on a successful
      // diagnostic read from the same host it is trying to stop.
      if (key === 'stop' || key === 'matchmakingStop') {
        // Stop remains available without a diagnostic read. This also lets a
        // user disable matchmaking while the state panel is temporarily unavailable.
        try {
          const stopMethod = key === 'stop' ? 'stop' : method;
          if (typeof client[stopMethod] === 'function') client[stopMethod]();
        } catch (_) {
          // The panel never forwards raw host exceptions into page-visible UI.
        }
        render();
        return;
      }
      const current = readStatusSnapshot();
      if (!current) {
        render();
        return;
      }
      const productionAuthorized = current.productionSubmissionEnabled === true
        && current.modelAccepted === true;
      const shadowAvailable = current.shadowAvailable === true
        && current.productionSubmissionEnabled === false;
      if (key === 'shadowStart') {
        const pageUserId = String(accountInput.value || '').trim();
        const myBattleSide = String(sideSelect.value || '').trim().toLowerCase();
        if (!shadowAvailable || !/^[A-Za-z0-9_-]{1,128}$/.test(pageUserId)
            || !['ally', 'enemy'].includes(myBattleSide)) return;
        const started = typeof client[method] === 'function'
          ? client[method]({ pageUserId, myBattleSide }) : false;
        if (started === true) {
          accountInput.value = '';
          sideSelect.value = '';
        }
      } else if (key === 'matchmakingStart') {
        const matchmaking = summarizeMatchmaking(current.matchmaking);
        if (!matchmaking.adapterAvailable || matchmaking.enabled
            || typeof client[method] !== 'function') return;
        client[method]();
      } else {
        if (!productionAuthorized) return;
        if (typeof client[method] === 'function') client[method]();
      }
      render();
    });
    buttons[key] = button;
    controls.appendChild(button);
  }
  const removeFromPageButton = doc.createElement('button');
  removeFromPageButton.type = 'button';
  removeFromPageButton.textContent = 'Remove from this page';
  removeFromPageButton.setAttribute('aria-label',
    'Stop and remove VEYRA from this page without uninstalling the userscript manager entry');
  removeFromPageButton.addEventListener('click', () => {
    if (destroyed || typeof client.removeFromPage !== 'function') return;
    try { client.removeFromPage(); } catch (_) {
      // Keep teardown failures private; the userscript manager remains the
      // authoritative way to disable or permanently uninstall the artifact.
    }
  });
  buttons.removeFromPage = removeFromPageButton;
  controls.appendChild(removeFromPageButton);
  const style = doc.createElement('style');
  style.textContent = ':host{font:13px system-ui,sans-serif;color:#111}section{padding:10px;border:1px solid #888;border-radius:8px;background:#fff}pre{white-space:pre-wrap}section[aria-label="Latest decision preview"]{margin-top:8px;background:#f7f8fa}section[aria-label="Latest decision preview"] pre{margin:6px 4px}label{display:block;margin:6px 4px}input,select{display:block;box-sizing:border-box;max-width:100%;padding:6px;margin-top:3px}p{margin:6px 4px;color:#444}button{margin:4px;padding:6px 10px}';
  shadow.append(style, title, pinControls, status, controls);
  function renderStatusUnavailable() {
    decisionPreviewText.textContent = 'Decision preview unavailable because current status could not be read.';
    buttons.start.disabled = true;
    buttons.tick.disabled = true;
    buttons.shadowStart.disabled = true;
    buttons.matchmakingStart.disabled = true;
    buttons.matchmakingStop.disabled = typeof client.stopUnattendedMatchmaking !== 'function';
    accountInput.disabled = true;
    sideSelect.disabled = true;
    buttons.stop.disabled = typeof client.stop !== 'function';
    buttons.removeFromPage.disabled = typeof client.removeFromPage !== 'function';
    status.textContent = JSON.stringify({
      status: 'panel_status_unavailable',
      diagnosticCode: 'VEYRA_PANEL_STATUS_UNAVAILABLE',
      productionSubmissionEnabled: false,
      modelAccepted: false,
      killSwitchEngaged: null,
      requestSent: false,
      stopAvailable: typeof client.stop === 'function'
    }, null, 2);
    return true;
  }

  function render() {
    if (destroyed) return false;
    const current = readStatusSnapshot();
    if (!current) return renderStatusUnavailable();
    let policy = null;
    try {
      policy = typeof client.getCompactPolicyInfo === 'function'
        ? client.getCompactPolicyInfo() : null;
    } catch (_) {
      // Policy metadata is informational and must not break the status panel.
    }
    renderDecisionPreview(current);
    const productionAuthorized = current.productionSubmissionEnabled === true
      && current.modelAccepted === true;
    const shadowAvailable = current.shadowAvailable === true
      && current.productionSubmissionEnabled === false;
    buttons.start.disabled = !productionAuthorized;
    buttons.tick.disabled = !productionAuthorized;
    const validAccountPin = /^[A-Za-z0-9_-]{1,128}$/.test(String(accountInput.value || '').trim());
    const validSidePin = ['ally', 'enemy'].includes(String(sideSelect.value || '').trim().toLowerCase());
    const shadowRunning = current.shadowRunning === true;
    buttons.shadowStart.disabled = !shadowAvailable || shadowRunning || !validAccountPin || !validSidePin;
    accountInput.disabled = !shadowAvailable || shadowRunning;
    sideSelect.disabled = !shadowAvailable || shadowRunning;
    const matchmaking = summarizeMatchmaking(current.matchmaking);
    buttons.matchmakingStart.disabled = !matchmaking.adapterAvailable || matchmaking.enabled
      || typeof client.startUnattendedMatchmaking !== 'function';
    buttons.matchmakingStop.disabled = !matchmaking.enabled
      || typeof client.stopUnattendedMatchmaking !== 'function';
    buttons.stop.disabled = typeof client.stop !== 'function';
    buttons.removeFromPage.disabled = typeof client.removeFromPage !== 'function';
    status.textContent = JSON.stringify({
      status: current.status || 'unknown',
      mode: current.mode || (shadowAvailable ? 'shadow_available' : 'production'),
      shadowRunning,
      productionSubmissionEnabled: current.productionSubmissionEnabled === true,
      modelAccepted: current.modelAccepted === true,
      killSwitchEngaged: typeof current.killSwitchEngaged === 'boolean' ? current.killSwitchEngaged : null,
      requestSent: current.requestSent === true,
      localStateReadAgeMs: Number.isFinite(current.localStateReadAgeMs) ? current.localStateReadAgeMs : null,
      stateReadAgeBasis: current.stateReadAgeBasis || 'not_observed',
      stateReadReconnectAttempts: Number.isSafeInteger(current.stateReadReconnectAttempts)
        ? current.stateReadReconnectAttempts : null,
      stateReadNextRetryDelayMs: Number.isSafeInteger(current.stateReadNextRetryDelayMs)
        ? current.stateReadNextRetryDelayMs : null,
      serverTimestampUsed: current.serverTimestampUsed === true,
      lastStateReadTurnNo: Number.isSafeInteger(current.lastStateReadTurnNo) ? current.lastStateReadTurnNo : null,
      lastReconciliation: current.lastReconciliation ?? null,
      turnCycleObservation: current.turnCycleObservation ?? null,
      turnCycleObservationError: current.turnCycleObservationError ?? null,
      matchmaking,
      lastResult: projectDiagnosticLastResult(current.lastResult),
      lastError: isDisplayRecord(ownDataValue(current, 'lastError'))
        ? displayEnum(ownDataValue(current, 'lastError'), 'code', PANEL_SAFE_RUNTIME_ERROR_CODES)
        : null,
      policy: policy?.id || null
    }, null, 2);
    return true;
  }
  function releaseRefreshTimer() {
    if (!refreshScheduled) return;
    const timer = refreshTimer;
    refreshScheduled = false;
    refreshTimer = null;
    // Teardown remains best-effort: a scheduler failure must not prevent the
    // panel node from being detached or leave the instance refreshable.
    try { clearIntervalImpl(timer); } catch (_) {}
  }

  function rollbackFailedMount() {
    destroyed = true;
    releaseRefreshTimer();
    try { host.remove(); } catch (_) {}
  }

  try {
    root.appendChild(host);
    render();
    if (typeof setIntervalImpl === 'function') {
      refreshTimer = setIntervalImpl(render, refreshIntervalMs);
      refreshScheduled = true;
    }
  } catch (error) {
    // Do not strand a partially initialized panel when the first diagnostic
    // render or refresh scheduler fails before a destroy handle can be returned.
    rollbackFailedMount();
    throw error;
  }

  return Object.freeze({
    element: host,
    refresh: render,
    destroy() {
      if (destroyed) return false;
      destroyed = true;
      releaseRefreshTimer();
      try { host.remove(); } catch (_) {}
      return true;
    }
  });
}
