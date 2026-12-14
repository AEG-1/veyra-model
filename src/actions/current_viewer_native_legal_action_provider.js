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
function createCurrentViewerNativeLegalActionProvider(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('current-viewer provider options must be an object');
  }
  const owned = [
    'runtimeSkillInventoryProvider', 'runtimeSkillInventoryProviderId',
    'runtimeSkillInventoryProviderConfigHash', 'requireRuntimeSkillInventory',
    'requireDecisionBindingEcho'
  ];
  const supplied = owned.filter(key => Object.prototype.hasOwnProperty.call(options, key));
  if (supplied.length) {
    fail('VEYRA_CURRENT_VIEWER_PROVIDER_CONFIGURATION_OWNED',
      'the shared current-viewer factory owns its R244 inventory reader and strict decision-binding settings',
      { suppliedFields: supplied });
  }

  const configured = { ...options };
  if (!Object.prototype.hasOwnProperty.call(configured, 'availabilityProvider')) {
    configured.availabilityProvider = AvailabilityR385.createCurrentViewerAvailabilityEvidenceProviderR385();
  }
  if (!Object.prototype.hasOwnProperty.call(configured, 'targetProvider')) {
    configured.targetProvider = TargetProviderR423.createCurrentViewerR244TargetProviderR423({
      normalizeGameClientBattleState: gameClientState.normalizeGameClientBattleState,
      readNormalizedSourceFieldState: gameClientState.readNormalizedR244SourceFieldState,
      resolveCurrentViewerSkillDescriptorBinding: DescriptorMetadataR422.resolveCurrentViewerSkillDescriptorBinding
    });
  }
  if (!Object.prototype.hasOwnProperty.call(configured, 'actionEnvelopeProvider')) {
    configured.actionEnvelopeProvider = ActionEnvelope.createCurrentViewerActionEnvelopeProvider();
  }

  return NativeActionCatalogR508.createNativeLegalActionProvider({
    ...configured,
    runtimeSkillInventoryProvider: gameClientState.createGameClientRuntimeSkillInventoryProvider(),
    runtimeSkillInventoryProviderId: CURRENT_VIEWER_SKILL_PROVIDER_ID,
    runtimeSkillInventoryProviderConfigHash: CURRENT_VIEWER_SKILL_PROVIDER_CONFIG_SHA256,
    requireRuntimeSkillInventory: true,
    requireDecisionBindingEcho: true
  });
}

module.exports = Object.freeze({
  createCurrentViewerNativeLegalActionProvider,
  providerId: CURRENT_VIEWER_SKILL_PROVIDER_ID,
  providerConfigSha256: CURRENT_VIEWER_SKILL_PROVIDER_CONFIG_SHA256
});
