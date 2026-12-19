'use strict';

/**
 * Shared R244 current-viewer legality-provider composition.
 *
 * This is the same strict inventory + R385 seven-gate + R423 target +
 * R447 action-envelope composition used by the headless current-viewer path.
 * Keeping it in one source module lets the browser decision kernel own the
 * legal-action provider rather than trusting a page adapter to inject one.
 */
const NativeActionCatalogR508 = __require('src/actions/native_action_catalog.js');
const AvailabilityR385 = __require('src/actions/native_availability_evidence_adapter.js');
const gameClientState = __require('runtime/adapters/game_client_state_adapter.js');
const DescriptorMetadataR422 = __require('src/actions/current_viewer_skill_descriptor_metadata.js');
const TargetProviderR423 = __require('src/actions/current_viewer_target_provider.js');
const ActionEnvelope = __require('src/actions/current_viewer_action_envelope_provider.js');

const CURRENT_VIEWER_SET_CONSTRUCTOR = Set;
const CURRENT_VIEWER_SET_ADD = Set.prototype.add;
const CURRENT_VIEWER_SET_HAS = Set.prototype.has;
const CURRENT_VIEWER_REFLECT_APPLY = Reflect.apply;
const CURRENT_VIEWER_REFLECT_OWN_KEYS = Reflect.ownKeys;
const CURRENT_VIEWER_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const CURRENT_VIEWER_OBJECT_CREATE = Object.create;
const CURRENT_VIEWER_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const CURRENT_VIEWER_OBJECT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const CURRENT_VIEWER_STRING_TRIM = String.prototype.trim;
const CURRENT_VIEWER_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const CURRENT_VIEWER_ARRAY_IS_ARRAY = Array.isArray;
const CURRENT_VIEWER_ERROR_CONSTRUCTOR = Error;
const CURRENT_VIEWER_TYPE_ERROR_CONSTRUCTOR = TypeError;

function currentViewerSetAdd(set, value) {
  CURRENT_VIEWER_REFLECT_APPLY(CURRENT_VIEWER_SET_ADD, set, [value]);
}

function currentViewerSetHas(set, value) {
  return CURRENT_VIEWER_REFLECT_APPLY(CURRENT_VIEWER_SET_HAS, set, [value]);
}

function currentViewerHasOwn(object, key) {
  return CURRENT_VIEWER_REFLECT_APPLY(CURRENT_VIEWER_OBJECT_HAS_OWN_PROPERTY, object, [key]);
}

function currentViewerTrim(value) {
  return CURRENT_VIEWER_REFLECT_APPLY(CURRENT_VIEWER_STRING_TRIM, value, []);
}

function currentViewerArrayAppend(values, value) {
  CURRENT_VIEWER_REFLECT_APPLY(CURRENT_VIEWER_OBJECT_DEFINE_PROPERTY, undefined, [
    values,
    values.length,
    { value, enumerable: true, writable: true, configurable: true }
  ]);
}

function currentViewerSetFromArray(values) {
  const result = new CURRENT_VIEWER_SET_CONSTRUCTOR();
  for (let index = 0; index < values.length; index += 1) {
    currentViewerSetAdd(result, values[index]);
  }
  return result;
}

const CURRENT_VIEWER_SKILL_PROVIDER_ID = 'veyra-r244-current-viewer-me-skills-v1';
const CURRENT_VIEWER_SKILL_PROVIDER_CONFIG_SHA256 = 'cabb181d70c98c2e27b86e413993cfa324b2aaa2edf5beb53bbfbd34ded9c961';

function fail(code, message, details = {}) {
  const error = new CURRENT_VIEWER_ERROR_CONSTRUCTOR(message);
  CURRENT_VIEWER_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: code,
    enumerable: true,
    configurable: true,
    writable: true
  });
  // Error construction and detail publication happen after caller-owned Proxy
  // traps. Do not read the mutable global Error or Object.assign at this point.
  const detailKeys = CURRENT_VIEWER_REFLECT_OWN_KEYS(details);
  for (let index = 0; index < detailKeys.length; index += 1) {
    const key = detailKeys[index];
    const descriptor = CURRENT_VIEWER_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(details, key);
    if (!descriptor || descriptor.enumerable !== true || !currentViewerHasOwn(descriptor, 'value')) {
      continue;
    }
    CURRENT_VIEWER_OBJECT_DEFINE_PROPERTY(error, key, {
      value: descriptor.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  throw error;
}

/**
 * Compose the exact same-response R244 own-inventory reader with the current
 * R385/R423/R447 evidence providers and seven-gate native catalog. The factory
 * owns the skill reader identity and strict decision-binding settings.
 */
const CURRENT_VIEWER_PROVIDER_CONFIGURATION_FIELDS = Object.freeze(['rulesetId', 'maxActions']);
const CURRENT_VIEWER_PROVIDER_CONFIGURATION_FIELD_SET = currentViewerSetFromArray(CURRENT_VIEWER_PROVIDER_CONFIGURATION_FIELDS);

function readCurrentViewerProviderConfiguration(options) {
  if (!options || typeof options !== 'object' || CURRENT_VIEWER_ARRAY_IS_ARRAY(options)) {
    throw new CURRENT_VIEWER_TYPE_ERROR_CONSTRUCTOR('current-viewer provider options must be an object');
  }

  let keys;
  try {
    // Capture-backed own-key enumeration is followed only by bounded indexed
    // loops. The Proxy trap is caller code and may mutate page-owned Array
    // methods before control returns to this function.
    keys = CURRENT_VIEWER_REFLECT_OWN_KEYS(options);
  } catch (_) {
    fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID',
      'current-viewer provider options could not be inspected');
  }

  // Do not dispatch through Array.prototype after the caller-controlled
  // ownKeys trap. Every unknown key is rejected before any option descriptor
  // is read, so catalog/resolver/provider replacements cannot enter the
  // configured object even when the trap poisons filter/map/sort.
  const unsupportedFields = [];
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    if (typeof key !== 'string'
        || !currentViewerSetHas(CURRENT_VIEWER_PROVIDER_CONFIGURATION_FIELD_SET, key)) {
      currentViewerArrayAppend(unsupportedFields, typeof key === 'string' ? key : '<symbol>');
    }
  }
  if (unsupportedFields.length > 0) {
    fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_OWNED',
      'the shared current-viewer factory owns its availability, target, action-envelope, resolver, catalog, inventory and decision-binding composition',
      { suppliedFields: unsupportedFields });
  }

  const configuration = CURRENT_VIEWER_OBJECT_CREATE(null);
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    let descriptor;
    try {
      descriptor = CURRENT_VIEWER_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(options, key);
    } catch (_) {
      fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID',
        'current-viewer provider options could not be inspected', { field: key });
    }
    if (!descriptor) {
      fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID',
        'current-viewer provider option descriptor is unavailable', { field: key });
    }
    if (!currentViewerHasOwn(descriptor, 'value')) {
      fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_ACCESSOR',
        'current-viewer provider options must use own data properties', { field: key });
    }
    configuration[key] = descriptor.value;
  }

  if (currentViewerHasOwn(configuration, 'rulesetId')
      && (typeof configuration.rulesetId !== 'string' || !currentViewerTrim(configuration.rulesetId))) {
    fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID',
      'rulesetId must be a nonempty string', { field: 'rulesetId' });
  }
  if (currentViewerHasOwn(configuration, 'maxActions')
      && (!CURRENT_VIEWER_NUMBER_IS_SAFE_INTEGER(configuration.maxActions)
        || configuration.maxActions < 1 || configuration.maxActions > 10000)) {
    fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID',
      'maxActions must be a safe integer in [1,10000]', { field: 'maxActions' });
  }
  return configuration;
}

/**
 * Compose the exact same-response R244 own-inventory reader with the current
 * R385/R423/R447 evidence providers and seven-gate native catalog. The factory
 * owns every provider, catalog, resolver and strict decision-binding setting.
 * Only the deterministic ruleset label and action-count safety bound are
 * caller-configurable; arbitrary option spreading would let callers replace
 * the source-bound providers while retaining this factory's identity.
 */
function createCurrentViewerNativeLegalActionProvider(options = {}) {
  const configured = readCurrentViewerProviderConfiguration(options);
  return NativeActionCatalogR508.createNativeLegalActionProvider({
    ...configured,
    availabilityProvider: AvailabilityR385.createCurrentViewerAvailabilityEvidenceProviderR385(),
    targetProvider: TargetProviderR423.createCurrentViewerR244TargetProviderR423({
      normalizeGameClientBattleState: gameClientState.normalizeGameClientBattleState,
      readNormalizedSourceFieldState: gameClientState.readNormalizedR244SourceFieldState,
      resolveCurrentViewerSkillDescriptorBinding: DescriptorMetadataR422.resolveCurrentViewerSkillDescriptorBinding
    }),
    actionEnvelopeProvider: ActionEnvelope.createCurrentViewerActionEnvelopeProvider(),
    runtimeSkillInventoryProvider: gameClientState.createGameClientRuntimeSkillInventoryProvider(),
    runtimeSkillInventoryProviderId: CURRENT_VIEWER_SKILL_PROVIDER_ID,
    runtimeSkillInventoryProviderConfigHash: CURRENT_VIEWER_SKILL_PROVIDER_CONFIG_SHA256,
    requireRuntimeSkillInventory: true,
    requireDecisionBindingEcho: true,
    unresolvedAvailabilityPolicy: 'exclude_skill',
    // Preserve complete non-token candidate validation for bounded simulator
    // hypotheses, but keep these candidates outside the ordinary legal array.
    collectHypothesisOnlyTokenCandidates: true
  });
}

module.exports = Object.freeze({
  createCurrentViewerNativeLegalActionProvider,
  providerId: CURRENT_VIEWER_SKILL_PROVIDER_ID,
  providerConfigSha256: CURRENT_VIEWER_SKILL_PROVIDER_CONFIG_SHA256
});
