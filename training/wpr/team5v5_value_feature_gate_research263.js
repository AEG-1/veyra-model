
'use strict';

// Research263 fail-closed applicability gate for the experimental R223/R224/R226
// exact-5v5 state-to-terminal evaluators. These models consume every field below;
// absence is not a numeric zero, an empty effect list, or a default resource cap.

const REQUIRED_NUMERIC_FIELDS = Object.freeze([
  'shield', 'tokens', 'resource', 'resourceMax', 'damageDealt'
]);
const REQUIRED_CATEGORICAL_FIELDS = Object.freeze(['class', 'role']);
const REQUIRED_ARRAY_FIELDS = Object.freeze(['effects']);
const REQUIRED_MODEL_FIELDS = Object.freeze([
  ...REQUIRED_NUMERIC_FIELDS,
  ...REQUIRED_CATEGORICAL_FIELDS,
  ...REQUIRED_ARRAY_FIELDS
]);

function fail(message, details = {}) {
  const error = new TypeError(message);
  error.code = 'TEAM5V5_VALUE_FEATURE_COVERAGE_INCOMPLETE';
  Object.assign(error, details);
  throw error;
}

function validateUnknownFieldMarkers(observation) {
  if (observation.unknownFields == null) return;
  if (!Array.isArray(observation.unknownFields)) {
    fail('observation.unknownFields must be an array when provided', {
      missingFields: ['unknownFields[]']
    });
  }
  const relevant = observation.unknownFields.filter(field => {
    if (typeof field !== 'string') return false;
    const normalized = field.replace(/^observation\./, '');
    return /^(?:units\.)?(?:self|opponent)\.\d+\.(?:hp|maxHP|alive|shield|tokens|resource|resourceMax|damageDealt|class|role|effects)$/.test(normalized);
  });
  if (relevant.length) {
    fail('observation explicitly marks model-consumed unit features as unknown', {
      unknownFields: relevant
    });
  }
}

function validateUnitFeatureCoverage(unit, label, metadata = {}) {
  if (!unit || typeof unit !== 'object' || Array.isArray(unit)) {
    fail(`${label} must be a unit object`, { unit: label });
  }
  const missingFields = REQUIRED_MODEL_FIELDS.filter(field =>
    !Object.prototype.hasOwnProperty.call(unit, field) || unit[field] == null
  );
  if (missingFields.length) {
    fail(`${label} is missing model-consumed features: ${missingFields.join(', ')}`, {
      unit: label,
      missingFields
    });
  }

  for (const field of REQUIRED_NUMERIC_FIELDS) {
    if (typeof unit[field] !== 'number' || !Number.isFinite(unit[field]) || unit[field] < 0) {
      fail(`${label}.${field} must be an explicit finite nonnegative number`, {
        unit: label,
        invalidField: field
      });
    }
  }
  if (unit.resourceMax <= 0 || unit.resource > unit.resourceMax) {
    fail(`${label} has invalid resource bounds`, {
      unit: label,
      invalidFields: ['resource', 'resourceMax']
    });
  }
  for (const field of REQUIRED_CATEGORICAL_FIELDS) {
    if (typeof unit[field] !== 'string' || !unit[field].trim()) {
      fail(`${label}.${field} must be an explicit category or the literal 'unknown'`, {
        unit: label,
        invalidField: field
      });
    }
  }
  if (!Array.isArray(unit.effects)) {
    fail(`${label}.effects must be an explicit array (use [] only when absence is known)`, {
      unit: label,
      invalidField: 'effects'
    });
  }

  const classes = new Set(metadata.classes || []);
  const roles = new Set(metadata.roles || []);
  for (const [field, allowed] of [['class', classes], ['role', roles]]) {
    const normalized = unit[field].trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (normalized !== 'unknown' && !allowed.has(normalized)) {
      fail(`${label}.${field} '${unit[field]}' is outside this model's training vocabulary`, {
        unit: label,
        invalidField: field,
        observedValue: unit[field],
        allowedValues: [...allowed]
      });
    }
  }
  return true;
}

function validateObservationFeatureCoverage(observation, metadata = {}) {
  validateUnknownFieldMarkers(observation);
  if (!Array.isArray(observation.units)) {
    fail('observation.units must be an array', { missingFields: ['units[]'] });
  }
  observation.units.forEach((unit, index) => validateUnitFeatureCoverage(
    unit,
    `units[${index}]`,
    metadata
  ));
  return true;
}

module.exports = {
  REQUIRED_MODEL_FIELDS,
  validateUnitFeatureCoverage,
  validateObservationFeatureCoverage
};

