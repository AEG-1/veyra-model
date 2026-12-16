'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const currentViewerProvider = require('../src/actions/current_viewer_native_legal_action_provider.js');

function assertOwnedConfigurationFailure(options, field) {
  assert.throws(
    () => currentViewerProvider.createCurrentViewerNativeLegalActionProvider(options),
    error => error?.code === 'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_OWNED'
      && Array.isArray(error.suppliedFields)
      && error.suppliedFields.includes(field),
    field + ' must remain owned by the current-viewer provider factory'
  );
}

const unsupportedFields = [
  'availabilityProvider',
  'targetProvider',
  'actionEnvelopeProvider',
  'actionResolvers',
  'catalog',
  'runtimeSkillInventoryProvider',
  'runtimeSkillInventoryProviderId',
  'runtimeSkillInventoryProviderConfigHash',
  'requireRuntimeSkillInventory',
  'requireDecisionBindingEcho',
  'unresolvedAvailabilityPolicy'
];

for (const field of unsupportedFields) {
  let providerCalls = 0;
  const replacement = () => {
    providerCalls += 1;
    return {};
  };
  assertOwnedConfigurationFailure({ [field]: replacement }, field);
  assert.equal(providerCalls, 0, field + ' replacement must not be invoked');
}

// Reject a getter-backed override by field name before inspecting or reading
// its value. The getter is hostile caller code, not a provider contract.
{
  let getterCalls = 0;
  const options = {};
  Object.defineProperty(options, 'targetProvider', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return () => ({ complete: false });
    }
  });
  assertOwnedConfigurationFailure(options, 'targetProvider');
  assert.equal(getterCalls, 0, 'a disallowed provider getter must never execute');
}

// The narrow supported configuration itself must also be own-data-only.
{
  let getterCalls = 0;
  const options = {};
  Object.defineProperty(options, 'maxActions', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      return 128;
    }
  });
  assert.throws(
    () => currentViewerProvider.createCurrentViewerNativeLegalActionProvider(options),
    error => error?.code === 'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_ACCESSOR'
      && error.field === 'maxActions',
    'allowed configuration fields must be own data properties'
  );
  assert.equal(getterCalls, 0, 'an allowed option getter must never execute');
}

for (const [options, field] of [
  [{ rulesetId: '' }, 'rulesetId'],
  [{ rulesetId: 7 }, 'rulesetId'],
  [{ maxActions: 0 }, 'maxActions'],
  [{ maxActions: 10001 }, 'maxActions'],
  [{ maxActions: 1.5 }, 'maxActions'],
  [{ maxActions: Number.MAX_SAFE_INTEGER + 1 }, 'maxActions']
]) {
  assert.throws(
    () => currentViewerProvider.createCurrentViewerNativeLegalActionProvider(options),
    error => error?.code === 'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID'
      && error.field === field,
    field + ' must reject invalid values before constructing the native provider'
  );
}

// Valid construction remains available with defaults and with the two
// deliberately supported deterministic bounds. This checks factory
// composition without claiming that any live source candidate was accepted.
assert.equal(
  typeof currentViewerProvider.createCurrentViewerNativeLegalActionProvider(),
  'function'
);
assert.equal(
  typeof currentViewerProvider.createCurrentViewerNativeLegalActionProvider({
    rulesetId: 'r489-provider-composition-regression',
    maxActions: 128
  }),
  'function'
);

{
  let ownKeysCalls = 0;
  let getCalls = 0;
  const hostile = new Proxy({}, {
    ownKeys() { ownKeysCalls += 1; throw new Error('untrusted ownKeys failure'); },
    get() { getCalls += 1; throw new Error('ordinary reads must not run'); }
  });
  assert.throws(
    () => currentViewerProvider.createCurrentViewerNativeLegalActionProvider(hostile),
    error => error?.code === 'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID',
    'uninspectable provider configuration must fail with a fixed error'
  );
  assert.equal(ownKeysCalls, 1);
  assert.equal(getCalls, 0);
}
{
  const symbol = Symbol('providerOverride');
  const options = { [symbol]: () => ({ status: 'available' }) };
  assert.throws(
    () => currentViewerProvider.createCurrentViewerNativeLegalActionProvider(options),
    error => error?.code === 'VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_OWNED'
      && error.suppliedFields.includes('<symbol>'),
    'symbol-backed provider configuration must be rejected'
  );
}

console.log('PASS current-viewer provider composition boundary');
