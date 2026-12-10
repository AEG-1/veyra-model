'use strict';

const assert = require('node:assert/strict');
const {
  readAdvancedResource,
  applyAdvancedResourceAction
} = require('../src/core/advanced_resource.js');

const MAX_KEYS = [
  'resourceMax',
  'resource_max',
  'advancedResourceMax',
  'advanced_resource_max'
];

function expectConflict(action, expectedFields) {
  assert.throws(action, error => {
    assert.equal(error.code, 'RESOURCE_STATE_ALIAS_CONFLICT');
    assert.deepEqual(error.resourceMaxFields, expectedFields);
    return true;
  });
}

// A single explicit maximum, or several equivalent aliases, remains valid.
assert.deepEqual(
  readAdvancedResource({ resource: 40, advancedResource: 40, resourceMax: 100 }),
  { value: 40, max: 100, sourceKey: 'resource' }
);
const equivalentMaxima = Object.fromEntries(MAX_KEYS.map(key => [key, 100]));
assert.deepEqual(
  readAdvancedResource({ resource: 40, ...equivalentMaxima }),
  { value: 40, max: 100, sourceKey: 'resource' }
);

// Every pair of distinct populated maximum aliases must be checked. The
// canonical resource value remains otherwise valid in each fixture.
for (let left = 0; left < MAX_KEYS.length; left += 1) {
  for (let right = left + 1; right < MAX_KEYS.length; right += 1) {
    const unit = {
      resource: 75,
      [MAX_KEYS[left]]: 100,
      [MAX_KEYS[right]]: 80
    };
    const expected = {
      [MAX_KEYS[left]]: 100,
      [MAX_KEYS[right]]: 80
    };
    const before = structuredClone(unit);
    expectConflict(() => readAdvancedResource(unit), expected);
    assert.deepEqual(unit, before, 'read must not mutate conflicting state');

    expectConflict(() => applyAdvancedResourceAction(unit), expected);
    assert.deepEqual(unit, before, 'a rejected transition must not mutate conflicting state');
  }
}

// Invalid populated aliases are not silently ignored or coerced.
for (const invalid of [-1, Number.NaN, Number.POSITIVE_INFINITY, '100', true]) {
  const unit = { resource: 25, advanced_resource_max: invalid };
  assert.throws(() => readAdvancedResource(unit), TypeError);
}

// A supplied max override must agree with every populated stored alias.
assert.equal(
  readAdvancedResource({ resource: 25, resourceMax: 100, advancedResourceMax: 100 }, { max: 100 }).max,
  100
);
assert.throws(
  () => readAdvancedResource({ resource: 25, resourceMax: 100, advancedResourceMax: 100 }, { max: 80 }),
  error => error.code === 'RESOURCE_TRANSITION_MISMATCH'
);

// The legacy default remains unchanged when no maximum alias is present.
assert.deepEqual(readAdvancedResource({ resource: 25 }), {
  value: 25,
  max: 100,
  sourceKey: 'resource'
});


// Explicit null/undefined aliases represent unknown state, not zero or the
// default capacity. A valid sibling alias must not hide an explicitly unknown
// source field.
const RESOURCE_KEYS = ['resource', 'advancedResource', 'advanced_resource'];
const resourceBaseline = key => key === 'resource'
  ? { advancedResource: 25, resourceMax: 100 }
  : { resource: 25, resourceMax: 100 };
for (const key of RESOURCE_KEYS) {
  for (const unknown of [null, undefined]) {
    const unit = { ...resourceBaseline(key), [key]: unknown };
    const before = structuredClone(unit);
    assert.throws(
      () => readAdvancedResource(unit),
      error => error.code === 'RESOURCE_STATE_UNKNOWN'
        && error.unknownFields.includes(key)
        && error.unknownResourceFields.includes(key)
    );
    assert.deepEqual(unit, before, 'reading unknown resource state must not mutate it');
    assert.throws(
      () => applyAdvancedResourceAction(unit),
      error => error.code === 'RESOURCE_STATE_UNKNOWN'
        && error.unknownFields.includes(key)
    );
    assert.deepEqual(unit, before, 'unknown resource transitions must fail before mutation');
  }
}

for (const key of MAX_KEYS) {
  for (const unknown of [null, undefined]) {
    const siblingMax = MAX_KEYS.find(candidate => candidate !== key);
    const unit = { resource: 25, [siblingMax]: 100, [key]: unknown };
    const before = structuredClone(unit);
    assert.throws(
      () => readAdvancedResource(unit),
      error => error.code === 'RESOURCE_STATE_UNKNOWN'
        && error.unknownFields.includes(key)
        && error.unknownResourceMaxFields.includes(key)
    );
    assert.deepEqual(unit, before, 'reading unknown maximum state must not mutate it');
    assert.throws(
      () => applyAdvancedResourceAction(unit),
      error => error.code === 'RESOURCE_STATE_UNKNOWN'
        && error.unknownFields.includes(key)
    );
    assert.deepEqual(unit, before, 'unknown maximum transitions must fail before mutation');
  }
}

// Only genuinely absent fields retain the legacy synthetic-caller defaults
// when no browser source-state contract is present.
assert.deepEqual(readAdvancedResource({}), {
  value: 0, max: 100, sourceKey: 'resource'
});
assert.deepEqual(readAdvancedResource({ resource: 25 }), {
  value: 25, max: 100, sourceKey: 'resource'
});

// R244 current-viewer actors preserve the original JSON wire type separately
// from their Number()-normalized display projection. Resource consumption must
// not accept a Boolean/string/array merely because its projection is numeric.
assert.deepEqual(readAdvancedResource({
  resource: 25,
  resourceMax: 100,
  sourceFieldStates: {
    advanced_resource: 'number_positive',
    advanced_resource_max: 'number_positive'
  }
}), { value: 25, max: 100, sourceKey: 'resource' });
for (const state of ['absent', 'null', 'undefined', 'empty_string', 'nonempty_string',
  'boolean_true', 'boolean_false', 'empty_array', 'nonempty_array', 'empty_object', 'nonempty_object']) {
  assert.throws(
    () => readAdvancedResource({
      resource: 25,
      resourceMax: 100,
      sourceFieldStates: {
        advanced_resource: state,
        advanced_resource_max: 'number_positive'
      }
    }),
    error => error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceFields.includes('resource')
  );
}
for (const state of ['absent', 'null', 'undefined', 'empty_string', 'nonempty_string',
  'number_zero', 'boolean_true', 'boolean_false', 'empty_array', 'nonempty_array', 'empty_object', 'nonempty_object']) {
  assert.throws(
    () => readAdvancedResource({
      resource: 25,
      resourceMax: 100,
      sourceFieldStates: {
        advanced_resource: 'number_positive',
        advanced_resource_max: state
      }
    }),
    error => error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceMaxFields.includes('resourceMax')
  );
}

console.log('advanced-resource alias and source-wire-type consistency guard passed');
