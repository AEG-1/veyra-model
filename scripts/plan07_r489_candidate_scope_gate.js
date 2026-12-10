'use strict';

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function normalizeSupportedSkillNamesByClass(value) {
  const entries = Array.isArray(value)
    ? value.map((item) => [item && item.className, item && item.skillNames])
    : value && typeof value === 'object'
      ? Object.entries(value)
      : [];
  if (!entries.length) {
    fail('R489_SUPPORTED_SKILL_ALLOWLIST_EMPTY', 'receipt cell has no supported per-class skill allowlist');
  }

  const normalized = Object.create(null);
  for (const [rawClassName, rawSkillNames] of entries) {
    const className = typeof rawClassName === 'string' ? rawClassName.trim() : '';
    if (!className || Object.prototype.hasOwnProperty.call(normalized, className)) {
      fail('R489_SUPPORTED_SKILL_CLASS_INVALID', 'receipt has an empty or duplicate class identity');
    }
    if (!Array.isArray(rawSkillNames) || rawSkillNames.length === 0) {
      fail('R489_SUPPORTED_SKILL_CLASS_EMPTY', 'every configured class must have a non-empty supported skill set');
    }
    const skillNames = rawSkillNames.map((name) => typeof name === 'string' ? name.trim() : '');
    if (skillNames.some((name) => !name) || new Set(skillNames).size !== skillNames.length) {
      fail('R489_SUPPORTED_SKILL_IDENTITY_INVALID', 'receipt has an empty or duplicate skill identity within a class');
    }
    normalized[className] = Object.freeze([...skillNames].sort());
  }
  return Object.freeze(normalized);
}

function createCandidateCoverageCellScope(candidateCoverage, cellKey) {
  if (!candidateCoverage || !Array.isArray(candidateCoverage.cells)) {
    fail('R489_CANDIDATE_COVERAGE_SCOPE_MISSING', 'validated candidate coverage is required before preparing Stage 1 cells');
  }
  const matches = candidateCoverage.cells.filter((cell) => cell && cell.cellKey === cellKey);
  if (matches.length !== 1) {
    fail('R489_CANDIDATE_COVERAGE_CELL_BINDING_INVALID', 'candidate coverage must bind exactly one receipt cell to each configured cell');
  }
  const supportedSkillNamesByClass = normalizeSupportedSkillNamesByClass(matches[0].supportedSkillNamesByClass);
  const skillNames = [...new Set(Object.values(supportedSkillNamesByClass).flat())].sort();
  if (!skillNames.length) {
    fail('R489_SUPPORTED_SKILL_ALLOWLIST_EMPTY', 'candidate coverage cell has no supported skills');
  }
  return Object.freeze({
    cellKey,
    supportedSkillNamesByClass,
    skillNames: Object.freeze(skillNames)
  });
}

function candidateSkillName(action) {
  if (!action || typeof action !== 'object') return null;
  const candidates = [
    action.skillName,
    action.skill && action.skill.name,
    action.skill && action.skill.skillName,
    action.skill && action.skill.id,
    typeof action.skill === 'string' ? action.skill : null,
    action.skillId,
    action.candidate && action.candidate.skillName,
    action.candidate && action.candidate.skill && action.candidate.skill.name,
    action.action && action.action.skillName,
    action.action && action.action.skill && action.action.skill.name,
    action.payload && action.payload.skillName
  ];
  return candidates.find((value) => typeof value === 'string' && value.trim())?.trim() || null;
}

function createSkillScopedLegalActionsProvider(baseProvider, supportedSkillNamesByClass) {
  if (typeof baseProvider !== 'function') {
    fail('R489_CANDIDATE_PROVIDER_INVALID', 'a base legal-actions provider is required');
  }
  const allowlist = normalizeSupportedSkillNamesByClass(supportedSkillNamesByClass);

  return function r489SkillScopedLegalActionsProvider(roster, actorId, context) {
    if (!Array.isArray(roster)) {
      fail('R489_CANDIDATE_ROSTER_INVALID', 'candidate provider requires an explicit roster array');
    }
    const actor = roster.find((unit) => unit && [unit.id, unit.actorId, unit.unitId].some((id) => id != null && String(id) === String(actorId)));
    const className = actor && (typeof actor.class === 'string' ? actor.class : actor.className);
    if (typeof className !== 'string' || !Object.prototype.hasOwnProperty.call(allowlist, className)) {
      fail('R489_CANDIDATE_ACTOR_CLASS_UNBOUND', 'candidate actor class is not bound by the accepted receipt');
    }

    const envelope = baseProvider(roster, actorId, context);
    if (envelope == null) return envelope;
    if (envelope.status === 'unresolved' || envelope.complete === false && !Array.isArray(envelope.actions) && !Array.isArray(envelope.candidates)) {
      return envelope;
    }

    const arrayKey = Array.isArray(envelope.actions) ? 'actions'
      : Array.isArray(envelope.candidates) ? 'candidates' : null;
    if (!arrayKey) {
      fail('R489_CANDIDATE_PROVIDER_ENVELOPE_INVALID', 'base legal-actions provider did not return an actions or candidates array');
    }

    const permitted = new Set(allowlist[className]);
    const sourceActions = envelope[arrayKey];
    const scopedActions = [];
    for (const action of sourceActions) {
      const name = candidateSkillName(action);
      if (!name) {
        fail('R489_CANDIDATE_SKILL_IDENTITY_UNKNOWN', 'candidate action lacks an exact skill identity; refusing to pass it through');
      }
      if (permitted.has(name)) scopedActions.push(action);
    }

    return Object.freeze({
      ...envelope,
      [arrayKey]: Object.freeze(scopedActions),
      candidateCoverageScope: Object.freeze({
        schema: 'veyra.r489_candidate_action_scope.v1',
        disposition: 'supported_complete_subset',
        cellClass: className,
        supportedSkillNames: allowlist[className],
        inputCandidateCount: sourceActions.length,
        includedCandidateCount: scopedActions.length,
        excludedCandidateCount: sourceActions.length - scopedActions.length
      })
    });
  };
}

function applyCandidateCoverageToPreparedCells(prepared, candidateCoverage, createFeatureSchema) {
  if (!prepared || !Array.isArray(prepared.cells) || typeof createFeatureSchema !== 'function') {
    fail('R489_PREPARED_CELLS_INVALID', 'prepared Stage 1 cells and feature-schema builder are required');
  }
  const cells = prepared.cells.map((cell) => {
    if (!cell || typeof cell.cellKey !== 'string' || typeof cell.legalActionsProvider !== 'function') {
      fail('R489_PREPARED_CELL_INVALID', 'prepared cell lacks its identity or legal-actions provider');
    }
    const scope = createCandidateCoverageCellScope(candidateCoverage, cell.cellKey);
    return Object.freeze({
      ...cell,
      candidateCoverageScope: scope,
      candidateSkillNames: scope.skillNames,
      candidateFeatureNames: Object.freeze(createFeatureSchema(scope.skillNames)),
      candidateLegalActionsProvider: createSkillScopedLegalActionsProvider(
        cell.legalActionsProvider,
        scope.supportedSkillNamesByClass
      )
    });
  });
  return Object.freeze({
    ...prepared,
    cells: Object.freeze(cells),
    candidateCoverageScope: Object.freeze({
      schema: 'veyra.r489_candidate_training_scope.v1',
      disposition: 'supported_complete_subset',
      cells: Object.freeze(cells.map((cell) => Object.freeze({
        cellKey: cell.cellKey,
        supportedSkillNamesByClass: cell.candidateCoverageScope.supportedSkillNamesByClass,
        skillNames: cell.candidateSkillNames,
        featureNames: cell.candidateFeatureNames
      })))
    })
  });
}

module.exports = Object.freeze({
  normalizeSupportedSkillNamesByClass,
  createCandidateCoverageCellScope,
  candidateSkillName,
  createSkillScopedLegalActionsProvider,
  applyCandidateCoverageToPreparedCells
});
