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

console.log('advanced-resource maximum alias consistency guard passed');
