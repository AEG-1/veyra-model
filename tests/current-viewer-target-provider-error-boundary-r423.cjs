'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const {
  createCurrentViewerR244TargetProviderR423
} = require('../src/actions/current_viewer_target_provider.js');

const NativeError = Error;
const nativeDefineProperty = Object.defineProperty;
const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
const originalErrorDescriptor = nativeGetOwnPropertyDescriptor(globalThis, 'Error');
const originalDefinePropertyDescriptor = nativeGetOwnPropertyDescriptor(Object, 'defineProperty');
const originalCodeDescriptor = nativeGetOwnPropertyDescriptor(NativeError.prototype, 'code');

let setterCalls = 0;
let descriptorTrapCalls = 0;
let failure = null;

const provider = createCurrentViewerR244TargetProviderR423({
  normalizeGameClientBattleState() {
    throw new NativeError('normalizer must not run before callback binding validation');
  },
  readNormalizedSourceFieldState() {
    throw new NativeError('source-state reader must not run before callback binding validation');
  },
  resolveCurrentViewerSkillDescriptorBinding() {
    throw new NativeError('skill resolver must not run before callback binding validation');
  }
});

const context = new Proxy({}, {
  get(_target, property) {
    if (property === 'runtimeProviderCallbackBinding') {
      descriptorTrapCalls += 1;
      nativeDefineProperty(NativeError.prototype, 'code', {
        configurable: true,
        set() {
          setterCalls += 1;
          throw new NativeError('hostile Error.prototype.code setter must not run');
        }
      });
      // Simulate a same-realm page that mutates these globals after a caller
      // Proxy has been inspected. R423 must use primitives captured at import.
      nativeDefineProperty(globalThis, 'Error', {
        ...originalErrorDescriptor,
        value: function PoisonedError() {
          return Object.create(NativeError.prototype);
        }
      });
      nativeDefineProperty(Object, 'defineProperty', {
        ...originalDefinePropertyDescriptor,
        value() {
          throw new NativeError('ambient Object.defineProperty must not run');
        }
      });
      return undefined;
    }
    return undefined;
  }
});

try {
  provider({
    roster: [],
    actor: { id: 'native-actor' },
    skill: { name: 'Slash' },
    context
  });
} catch (error) {
  failure = error;
} finally {
  // Restore the exact descriptors before the assertions or any other test runs.
  nativeDefineProperty(globalThis, 'Error', originalErrorDescriptor);
  nativeDefineProperty(Object, 'defineProperty', originalDefinePropertyDescriptor);
  if (originalCodeDescriptor) {
    nativeDefineProperty(NativeError.prototype, 'code', originalCodeDescriptor);
  } else {
    delete NativeError.prototype.code;
  }
}

assert.equal(descriptorTrapCalls, 1,
  'the caller-owned context trap must be exercised exactly once');
assert.ok(failure instanceof NativeError,
  'R423 rejection must retain the captured native Error constructor');
const codeDescriptor = nativeGetOwnPropertyDescriptor(failure, 'code');
assert.ok(codeDescriptor && Object.prototype.hasOwnProperty.call(codeDescriptor, 'value'),
  'R423 error code must be an own data property');
assert.equal(codeDescriptor.value, 'R423_TARGET_CALLBACK_BINDING_MISSING',
  'R423 callback-binding failure must preserve its stable typed code');
assert.equal(setterCalls, 0,
  'R423 must not invoke inherited Error.prototype.code setters');
assert.equal(Object.prototype.hasOwnProperty.call(failure, 'field'), false,
  'R423 callback-binding rejection does not fabricate unrelated metadata');

console.log('R423 target-provider error metadata boundary passed');
