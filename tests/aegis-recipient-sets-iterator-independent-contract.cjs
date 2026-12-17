'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const {
  aegisRecipientSetKey,
  listAegisRecipientSets
} = require('../src/actions/aegis_recipient_sets_shared.js');

const makeUnit = (id, side, aegisProtections = []) => ({
  id,
  side,
  alive: true,
  hp: 100,
  slotVacant: false,
  aegisProtections
});

const actor = makeUnit('ally-1', 'ally');
const roster = [
  actor,
  makeUnit('ally-2', 'ally'),
  makeUnit('ally-3', 'ally', [{
    protectorId: 'ally-4',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: null
  }]),
  makeUnit('ally-4', 'ally'),
  makeUnit('enemy-1', 'enemy')
];

const expected = [
  ['ally-2'],
  ['ally-4'],
  ['ally-2', 'ally-4']
];
assert.deepEqual(listAegisRecipientSets(roster, actor), expected,
  'the ordinary helper preserves eligible one- and two-recipient combinations');

const protectedSlots = [
  [Array.prototype, Symbol.iterator],
  [Array.prototype, 'map'],
  [Array.prototype, 'filter'],
  [Array.prototype, 'every'],
  [Array.prototype, 'sort'],
  [Array.prototype, 'join'],
  [Array.prototype, 'push'],
  [Array, 'isArray'],
  [String.prototype, 'trim'],
  [globalThis, 'String']
];
const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
const originals = protectedSlots.map(([target, key]) => ({
  target,
  key,
  descriptor: Object.getOwnPropertyDescriptor(target, key)
}));
let poisonInstalled = false;
let poisonedCalls = 0;
let descriptorTrapCalls = 0;
const hostileRoster = new Proxy(roster, {
  getOwnPropertyDescriptor(target, key) {
    descriptorTrapCalls += 1;
    if (!poisonInstalled && key === 'length') {
      poisonInstalled = true;
      for (let slotIndex = 0; slotIndex < protectedSlots.length; slotIndex += 1) {
        const slot = protectedSlots[slotIndex];
        const descriptor = originals[slotIndex].descriptor;
        Object.defineProperty(slot[0], slot[1], {
          configurable: descriptor ? descriptor.configurable : true,
          enumerable: descriptor ? descriptor.enumerable : false,
          writable: descriptor && 'writable' in descriptor ? descriptor.writable : true,
          value() {
            poisonedCalls += 1;
            throw new Error('Aegis recipient enumeration used a page-poisoned Array intrinsic');
          }
        });
      }
    }
    return originalGetOwnPropertyDescriptor(target, key);
  }
});

let observedSets;
let observedKey;
try {
  observedSets = listAegisRecipientSets(hostileRoster, actor);
  observedKey = aegisRecipientSetKey(['ally-4', 'ally-2']);
} finally {
  for (let index = 0; index < originals.length; index += 1) {
    const item = originals[index];
    Object.defineProperty(item.target, item.key, item.descriptor);
  }
}

assert.equal(poisonInstalled, true,
  'the roster descriptor trap must poison the page realm before candidate enumeration proceeds');
assert.ok(descriptorTrapCalls > 0,
  'the shared helper must read the caller roster through own descriptors');
assert.equal(poisonedCalls, 0,
  'Aegis recipient enumeration and key construction must not use live Array methods or iterators');
assert.deepEqual(observedSets, expected,
  'poisoned same-realm Array methods do not alter the exact Aegis recipient combinations');
assert.equal(observedKey, 'ally-2|ally-4',
  'recipient key canonicalization remains deterministic under the same poisoned realm');
for (const item of originals) {
  assert.deepEqual(Object.getOwnPropertyDescriptor(item.target, item.key), item.descriptor,
    'every exact Array intrinsic descriptor is restored');
}
// Aegis recipient pairs are capture-certified only for a 5v5 roster. Bound
// the input before quadratic candidate expansion and reject sparse source rows.
{
  const oversized = new Array(11);
  assert.throws(() => listAegisRecipientSets(oversized, actor), error =>
    error?.code === 'STRATEGY_AEGIS_STATE_INVALID'
      && error.field === 'Aegis roster'
      && error.reason === 'invalid_length',
  'Aegis enumeration rejects more than ten roster positions before traversal');
}

{
  const sparse = roster.slice();
  delete sparse[2];
  assert.throws(() => listAegisRecipientSets(sparse, actor), error =>
    error?.code === 'STRATEGY_AEGIS_STATE_INVALID'
      && error.field === 'roster[2]'
      && error.reason === 'missing_own_data',
  'a missing roster slot fails closed instead of changing the candidate set');
}

// An extensible Proxy cannot hide an inherited vacant-slot marker by
// reporting a forged null prototype. Enumeration requires an own boolean
// vacancy disposition and fails before it can admit this unit.
{
  const inheritedVacant = Object.assign(
    Object.create({ slotVacant: true }),
    makeUnit('ally-hidden-vacancy', 'ally')
  );
  delete inheritedVacant.slotVacant;
  const hiddenVacancy = new Proxy(inheritedVacant, {
    getPrototypeOf() { return null; }
  });
  const hostileRoster = [actor, hiddenVacancy];
  assert.throws(() => listAegisRecipientSets(hostileRoster, actor), error =>
    error?.code === 'STRATEGY_AEGIS_STATE_INVALID'
      && error.field === 'slotVacant'
      && error.reason === 'missing_own_data',
  'a Proxy-reported null prototype must not hide inherited slotVacant=true');
}

// Sparse recipient identity slots and inherited link sources are missing
// evidence, never empty strings/absent metadata inferred through a Proxy proto.
{
  const sparseIds = new Array(1);
  assert.throws(() => aegisRecipientSetKey(sparseIds), error =>
    error?.code === 'STRATEGY_AEGIS_STATE_INVALID'
      && error.field === 'recipientIds'
      && error.reason === 'missing_own_data',
  'recipient-key construction rejects sparse own-index evidence');
}

{
  const inheritedSource = Object.assign(Object.create({ source: 'Aegis Intervention' }), {
    protectorId: 'ally-4',
    actionsRemaining: 1,
    sacredOathExtended: false
  });
  let getPrototypeOfCalls = 0;
  const sourceProxy = new Proxy(inheritedSource, {
    getPrototypeOf() {
      getPrototypeOfCalls += 1;
      return null;
    }
  });
  const target = makeUnit('ally-hidden-link-source', 'ally', [sourceProxy]);
  assert.throws(() => listAegisRecipientSets([actor, target], actor), error =>
    error?.code === 'STRATEGY_AEGIS_STATE_INVALID'
      && error.field === 'source'
      && error.reason === 'untrusted_missing_own_data',
  'an untrusted link Proxy cannot make an inherited source field appear absent');
  assert.equal(getPrototypeOfCalls, 0,
    'untrusted link-source absence is rejected before prototype inspection');
}

// Canonical ordering must match code-unit Array#sort behavior, not the
// user's browser locale (for example, locale collation places ä before z).
const unicodeRoster = [
  makeUnit('actor', 'ally'),
  makeUnit('z', 'ally'),
  makeUnit('ä', 'ally')
];
assert.deepEqual(
  listAegisRecipientSets(unicodeRoster, unicodeRoster[0]),
  [['z'], ['ä'], ['z', 'ä']],
  'recipient-set ordering is deterministic and locale-independent'
);

console.log('Aegis recipient-set enumeration remains iterator/method independent.');
