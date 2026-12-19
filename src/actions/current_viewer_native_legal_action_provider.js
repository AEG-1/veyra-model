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

function currentViewerSetAdd(set, value) {
  CURRENT_VIEWER_REFLECT_APPLY(CURRENT_VIEWER_SET_ADD, set, [value]);
}

function currentViewerSetHas(set, value) {
  return CURRENT_VIEWER_REFLECT_APPLY(CURRENT_VIEWER_SET_HAS, set, [value]);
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
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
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
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('current-viewer provider options must be an object');
  }

  let keys;
  try {
    keys = Reflect.ownKeys(options);
  } catch (_) {
    fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID',
      'current-viewer provider options could not be inspected');
  }

  // Reject unsupported keys before reading any value. In particular, a
  // caller-supplied provider getter is never invoked while we enforce the
  // source-bound composition owned by this factory.
  const unsupported = keys.filter(key => typeof key !== 'string'
    || !currentViewerSetHas(CURRENT_VIEWER_PROVIDER_CONFIGURATION_FIELD_SET, key));
  if (unsupported.length) {
    fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_OWNED',
      'the shared current-viewer factory owns its availability, target, action-envelope, resolver, catalog, inventory and decision-binding composition',
      {
        suppliedFields: unsupported.map(key => typeof key === 'string' ? key : '<symbol>').sort()
      });
  }

  const configuration = Object.create(null);
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(options, key);
    } catch (_) {
      fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID',
        'current-viewer provider options could not be inspected', { field: key });
    }
    if (!descriptor) {
      fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID',
        'current-viewer provider option descriptor is unavailable', { field: key });
    }
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_ACCESSOR',
        'current-viewer provider options must use own data properties', { field: key });
    }
    configuration[key] = descriptor.value;
  }

  if (Object.prototype.hasOwnProperty.call(configuration, 'rulesetId')
      && (typeof configuration.rulesetId !== 'string' || !configuration.rulesetId.trim())) {
    fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_INVALID',
      'rulesetId must be a nonempty string', { field: 'rulesetId' });
  }
  if (Object.prototype.hasOwnProperty.call(configuration, 'maxActions')
      && (!Number.isSafeInteger(configuration.maxActions)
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
