
'use strict';

/**
 * Veyra Headless PvP Automator.
 *
 * This is the single-product entry point. It composes the existing deterministic
 * combat engine, turn/effect/scheduler modules, native action catalog, strategic
 * action selector, R244 decision-bound inventory bridge and R245 live action
 * transport into one tick-driven agent. It does not substitute guessed state or
 * infer missing availability gates. The caller must supply exact native state
 * and evidence-bearing legal actions for each live decision.
 */

const core = Object.freeze({
  combat: __require("src/core/combat_math.js"),
  engine: __require("src/core/engine.js"),
  advancedResource: __require("src/core/advanced_resource.js"),
  effects: __require("src/core/effects.js"),
  shieldLedger: __require("src/core/shield_ledger.js"),
  triggers: __require("src/core/random_triggers.js"),
  deterministicForecast: __require("src/strategy/deterministic_forecast.js"),
  strategicPolicy: __require("src/strategy/strategic_policy.js"),
  strategicObservation: __require("src/strategy/strategic_observation.js"),
  strategicValueObservation: __require("src/strategy/strategic_value_observation.js"),
  strategicValueFeatures: __require("src/strategy/strategic_value_features.js"),
  strategicPublicHistoryBranch: __require("src/strategy/strategic_public_history_branch.js"),
  strategicMoveElo: __require("training/evaluation/strategic_move_elo.js"),
  strategicDecisionBenchmark: __require("training/evaluation/strategic_decision_benchmark.js"),
  strategicCounterfactualRunnerResearch173: __require("src/strategy/strategic_counterfactual_runner.js"),
  strategicObservableCounterfactualResearch267: __require("src/strategy/strategic_observable_counterfactual.js"),
  turnScheduler: __require("src/core/turn_scheduler.js"),
  rosterSlots: __require("src/core/roster_slots.js"),
  nativeTransition: __require("src/core/native_transition.js"),
  nativeActionCatalog: __require("src/actions/native_action_catalog.js"),
  nativeAvailabilityAdapterR385: __require("src/actions/native_availability_evidence_adapter.js"),
  nativeAvailabilityInstrumentationR386: __require("src/actions/native_availability_evidence_instrumentation.js"),
  nativeCounterfactualAdapterResearch236: __require("research/counterfactual/native_counterfactual_adapter.js"),
  gameClientStateAdapter: __require("runtime/adapters/game_client_state_adapter.js"),
  gameClientActionTransport: __require("runtime/adapters/game_client_action_transport.js"),
  gameClientLogObservationResearch246: __require("runtime/adapters/game_client_log_observation.js"),
  liveCombatStatObservationResearch246: __require("runtime/adapters/live_combat_stat_observation.js"),
  captureObservationAdapterResearch247: __require("research/capture/capture_observation_adapter.js"),
  captureTickReconcilerResearch430: __require("research/capture/capture_tick_reconciler.js"),
  turnCycleObservationResearch439: __require("research/capture/capture_turn_cycle_observer.js"),
  liveDecisionObservationResearch248: __require("runtime/adapters/live_decision_observation.js"),
  gameClientObservationTransportResearch249: __require("runtime/adapters/game_client_observation_transport.js"),
  nativeTurnPreparation: __require("src/core/native_turn_preparation.js"),
  policyWinFeatures: __require("training/wpr/policy_win_features.js"),
  terminalState: __require("src/core/terminal_state.js")
});
const gameClientActionTransport = __require("runtime/adapters/game_client_action_transport.js");
const gameClientState = __require("runtime/adapters/game_client_state_adapter.js");
const currentViewerDescriptorMetadataR422 = __require("src/actions/current_viewer_skill_descriptor_metadata.js");
const currentViewerTargetProviderR423 = __require("src/actions/current_viewer_target_provider.js");
const currentViewerActionEnvelope = __require("src/actions/current_viewer_action_envelope_provider.js");
const currentViewerNativeLegalActionProvider = __require("src/actions/current_viewer_native_legal_action_provider.js");

// R501 offline self-play candidate provider. This remains an action-domain
// provider only: it deliberately does not manufacture root clusters, native
// scheduler receipts, authentic role/resource identities, terminal outcomes,
// or Tier-0 root admission.
const offlineSelfPlayCryptoR500 = __nativeRequire('node:crypto');
const offlineSelfPlaySkillRulesR500 = __require('src/core/skill_rules.js');
const offlineSelfPlayAegisR500 = __require('src/actions/aegis_recipient_sets_shared.js');
const offlineSelfPlaySkillBookR500 = offlineSelfPlaySkillRulesR500.skillBook();
const OFFLINE_SELFPLAY_PROVIDER_ID_R500 = 'veyra-r504-offline-selfplay-native-inventory-provider-v1';
const OFFLINE_SELFPLAY_CAPTURE_AUDITED_KIT_MEMBERSHIPS_R500 = Object.freeze([
  Object.freeze({ className: 'Cleric', skillName: 'Revive' }),
  Object.freeze({ className: 'Saint', skillName: 'Revive' }),
  Object.freeze({ className: 'Inquisitor', skillName: 'Revive' })
]);
const OFFLINE_SELFPLAY_CLASS_KIT_MEMBERSHIPS_R500 = Object.entries(offlineSelfPlaySkillBookR500.kits)
  .flatMap(([className, skillNames]) => skillNames.map(skillName => ({ className, skillName })));
const OFFLINE_SELFPLAY_INVENTORY_EVIDENCE_SCOPE_R500 = Object.freeze({
  schema: 'veyra.r508.offline_inventory_evidence_scope.v1',
  source: 'data/skill_book.json',
  classification: 'reference_only_mixed_capture_scope',
  classCount: Object.keys(offlineSelfPlaySkillBookR500.kits).length,
  classSkillMembershipCount: OFFLINE_SELFPLAY_CLASS_KIT_MEMBERSHIPS_R500.length,
  captureAuditedMembershipCount: OFFLINE_SELFPLAY_CAPTURE_AUDITED_KIT_MEMBERSHIPS_R500.length,
  referenceOnlyMembershipCount: OFFLINE_SELFPLAY_CLASS_KIT_MEMBERSHIPS_R500.length
    - OFFLINE_SELFPLAY_CAPTURE_AUDITED_KIT_MEMBERSHIPS_R500.length,
  captureAuditedMemberships: OFFLINE_SELFPLAY_CAPTURE_AUDITED_KIT_MEMBERSHIPS_R500,
  actorLoadoutAuthenticated: false,
  tier0Eligible: false,
  note: 'The skill_book.json source note identifies only Cleric/Saint/Inquisitor Revive memberships as capture-audited; all other class/skill membership cells remain reference data unless separately audited.'
});
const OFFLINE_SELFPLAY_RESOURCE_RULE_SETS_R509 = Object.freeze([
  {
    rules: __require('data/nonultimate_advanced_resource_readiness_rules_research182.json'),
    sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research182.json'
  },
  {
    rules: __require('data/nonultimate_advanced_resource_readiness_rules_research187.json'),
    sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research187.json'
  },
  {
    rules: __require('data/nonultimate_advanced_resource_readiness_rules_research188.json'),
    sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research188.json'
  },
  {
    rules: __require('data/nonultimate_advanced_resource_readiness_rules_research190.json'),
    sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research190.json'
  }
]);
const OFFLINE_SELFPLAY_NO_RESOURCE_RULES_R509 =
  __require('data/nonultimate_no_advanced_resource_readiness_rules_research189.json');
const OFFLINE_SELFPLAY_AUDITED_MEMBERSHIP_KEYS_R509 = new Set(
  OFFLINE_SELFPLAY_CAPTURE_AUDITED_KIT_MEMBERSHIPS_R500
    .map(row => `${row.className}::${row.skillName}`)
);
const OFFLINE_SELFPLAY_ROW_CLASSIFICATIONS_R509 = Object.freeze([
  'complete', 'conditional', 'synthetic-assumption-only', 'unresolved'
]);

function offlineSelfPlayResourceModeR509(rawMode) {
  if (rawMode === 'solo' || rawMode === '1v1') return '1v1';
  if (rawMode === 'team' || rawMode === '5v5') return '5v5';
  return null;
}

function offlineSelfPlayResourceScopesR509() {
  const bySkill = new Map();
  for (const { rules: ruleSet, sourcePath } of OFFLINE_SELFPLAY_RESOURCE_RULE_SETS_R509) {
    for (const [skillName, rule] of Object.entries(ruleSet.skills || {})) {
      const defaultModes = [
        'NONULTIMATE-ZERO-ADVANCED-RESOURCE-ACTION-PAIRING-R182',
        'SANCTIFIED-BREACH-POST-ACTION-ZERO-METER-READINESS-R187'
      ].includes(ruleSet.researchId) ? ['5v5'] : [];
      const rawModes = Array.isArray(rule.modes) ? rule.modes
        : (rule.mode ? [rule.mode] : defaultModes);
      const modes = [...new Set(rawModes.map(offlineSelfPlayResourceModeR509).filter(Boolean))];
      for (const resourceName of rule.resourceNames || []) {
        for (const mode of modes) {
          const scope = {
            resourceName,
            mode,
            researchId: ruleSet.researchId,
            sourcePath,
            evidence: ruleSet.evidence,
            rosterCombatantsPerSide: rule.rosterCombatantsPerSide
              || (mode === '1v1' ? 1 : 5),
            explicitCurrentResourceRequired: rule.explicitCurrentResourceRequired === true,
            explicitResourceMaxRequired: rule.explicitResourceMaxRequired === true,
            ...(rule.resourceMax == null ? {} : { resourceMax: rule.resourceMax }),
            ...(Array.isArray(rule.supportedCurrentResourceValues)
              ? { supportedCurrentResourceValues: rule.supportedCurrentResourceValues.slice() } : {}),
            pairRequirements: structuredClone(ruleSet.scope?.pairRequirements || {})
          };
          if (!bySkill.has(skillName)) bySkill.set(skillName, []);
          bySkill.get(skillName).push(scope);
        }
      }
    }
  }
  for (const scopes of bySkill.values()) {
    scopes.sort((a, b) => a.mode.localeCompare(b.mode)
      || a.resourceName.localeCompare(b.resourceName)
      || a.researchId.localeCompare(b.researchId));
  }
  return bySkill;
}

/**
 * Inspect the exhaustive class-kit x mode action/availability matrix from the
 * checked-in rule/evidence inputs. This is a diagnostic inventory of the
 * embedded class reference kits, not an authenticated actor loadout and not
 * root admission. Every exact resource pair retains its source and mode scope;
 * no class-to-resource identity is inferred.
 */
function inspectVeyraOfflineSelfPlayActionDomainMatrixR509() {
  const skillBook = offlineSelfPlaySkillBookR500;
  const resourceScopesBySkill = offlineSelfPlayResourceScopesR509();
  const noResourceSkills = OFFLINE_SELFPLAY_NO_RESOURCE_RULES_R509.skills || {};
  const modes = ['1v1', '5v5'];
  const rows = [];

  for (const [className, skillNames] of Object.entries(skillBook.kits || {})) {
    for (const skillName of skillNames) {
      const skill = skillBook.skills?.[skillName];
      if (!skill) throw new Error(`Phase 1 matrix class kit references missing skill definition: ${className}::${skillName}`);
      const membershipKey = `${className}::${skillName}`;
      const membershipCaptureAudited = OFFLINE_SELFPLAY_AUDITED_MEMBERSHIP_KEYS_R509.has(membershipKey);
      const noResourceRule = noResourceSkills[skillName];
      const noAdvancedResourceGate = Boolean(noResourceRule
        && noResourceRule.kind === skill.kind
        && noResourceRule.tokenCost === skill.cost);
      const allResourceScopes = resourceScopesBySkill.get(skillName) || [];

      for (const mode of modes) {
        const resourceScopes = allResourceScopes.filter(scope => scope.mode === mode)
          .map(scope => structuredClone(scope));
        let resourceReadiness;
        if (skill.ult === true) {
          resourceReadiness = {
            status: 'not_applicable',
            evidence: 'Ultimate resource readiness is evaluated by the separate native 100/100 ultimateReadiness gate'
          };
        } else if (noAdvancedResourceGate) {
          resourceReadiness = {
            status: 'not_applicable',
            evidence: `${OFFLINE_SELFPLAY_NO_RESOURCE_RULES_R509.evidence}#skills/${skillName}`,
            sourcePath: 'data/nonultimate_no_advanced_resource_readiness_rules_research189.json',
            resourceIdentityRequired: false
          };
        } else if (resourceScopes.length) {
          resourceReadiness = {
            status: 'conditional',
            evidence: 'Native catalog permits only an exact skill + explicit advancedResourceName pair within the listed mode/roster scope',
            resourceIdentityRequired: true,
            classResourceInference: false,
            scopes: resourceScopes
          };
        } else {
          resourceReadiness = {
            status: 'unresolved',
            evidence: 'No exact skill/resource readiness pair is established for this mode; a different mode scope is not generalized',
            resourceIdentityRequired: true,
            classResourceInference: false,
            knownOtherModeScopes: allResourceScopes.map(scope => ({
              resourceName: scope.resourceName, mode: scope.mode,
              researchId: scope.researchId, sourcePath: scope.sourcePath
            }))
          };
        }

        let targetDomain;
        if (skill.kind === 'atk') {
          targetDomain = {
            status: 'conditional',
            targetType: 'enemy',
            rule: skillName === 'Aegis Intervention'
              ? 'Canonical living-enemy target plus enumerated one-or-two living ally recipient sets'
              : 'Canonical living enemy target from the complete native roster',
            sourcePath: skillName === 'Aegis Intervention'
              ? 'src/actions/aegis_recipient_sets_shared.js + src/actions/current_viewer_action_envelope_provider.js'
              : 'src/actions/current_viewer_target_provider.js'
          };
        } else if (skill.kind === 'heal') {
          targetDomain = {
            status: 'conditional',
            targetType: 'descriptor_bound_self_or_ally_alive',
            rule: 'The exact same-response R422 current-viewer descriptor binds me.skills.target; R423 accepts self or ally_alive and validates source-typed living HP/alive state on the acting unit or complete same-side roster. The recipient set remains response-bound; reference class-kit membership is not actor-loadout evidence.',
            sourcePath: 'src/actions/current_viewer_target_provider.js + src/actions/current_viewer_skill_descriptor_metadata.js'
          };
        } else if (skill.kind === 'revive') {
          targetDomain = {
            status: 'conditional',
            targetType: 'ally_dead',
            rule: 'Defeated same-side recipient; complete HP/maxHP/shield state and canonical Revive expiry/recipient-turn handling are required',
            sourcePath: 'src/actions/current_viewer_target_provider.js + src/core/native_turn_preparation.js'
          };
        } else if (skill.kind === 'support' && skillName === 'Sanctified Breach' && mode === '5v5') {
          targetDomain = {
            status: 'conditional',
            targetType: 'support_recipient_set',
            targetCount: 5,
            rule: 'Native support envelope requires the exact five-recipient 5v5 scope',
            sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research187.json + src/actions/current_viewer_action_envelope_provider.js'
          };
        } else {
          targetDomain = {
            status: 'unresolved',
            targetType: null,
            rule: `${skill.kind} target semantics are not established for ${mode}`
          };
        }

        let modeRestriction;
        if (skillName === 'Judgment Bash' && mode === '1v1') {
          modeRestriction = {
            status: 'conditional',
            evidence: 'R188 Judgment Bash/Oath readiness exception is solo-only and still requires exact 1v1 roster shape',
            sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research188.json',
            rosterCombatantsPerSide: 1
          };
        } else if (skillName === 'Judgment Bash' && mode === '5v5') {
          modeRestriction = {
            status: 'conditional',
            evidence: 'R190 Judgment Bash/Oath readiness exception is explicit 5v5 only with max 100 and current resource in {25,50,75,100}',
            sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research190.json',
            rosterCombatantsPerSide: 5,
            resourceMax: 100,
            supportedCurrentResourceValues: [25, 50, 75, 100]
          };
        } else if (skillName === 'Sanctified Breach' && mode === '1v1') {
          modeRestriction = {
            status: 'unresolved',
            evidence: 'The imported support envelope/resource evidence is 5v5-scoped; no 1v1 support target-count rule is inferred'
          };
        } else {
          modeRestriction = {
            status: 'not_applicable',
            evidence: 'No additional generic mode restriction is defined for this skill in the current offline provider'
          };
        }

        const unresolvedDomain = targetDomain.status === 'unresolved'
          || resourceReadiness.status === 'unresolved'
          || modeRestriction.status === 'unresolved';
        const classification = unresolvedDomain ? 'unresolved'
          : membershipCaptureAudited ? 'conditional' : 'synthetic-assumption-only';
        rows.push({
          className, skillName, mode, kind: skill.kind,
          tokenCost: skill.cost, ultimate: skill.ult === true,
          classification,
          inventoryMembership: {
            status: membershipCaptureAudited ? 'capture_audited_membership' : 'reference_only',
            sourcePath: 'data/skill_book.json',
            actorLoadoutAuthenticated: false,
            evidence: membershipCaptureAudited
              ? 'The data source note identifies only this Revive membership as capture-audited; this does not authenticate a current actor loadout'
              : 'The data source note labels this class/skill membership as reference data unless separately audited'
          },
          targetDomain,
          availability: {
            cooldown: { status: 'not_applicable', sourcePath: 'data/skill_riders.json' },
            charges: { status: 'not_applicable', sourcePath: 'data/skill_riders.json' },
            ultimateReadiness: skill.ult === true
              ? { status: 'conditional', rule: 'Native full-meter check requires explicit current/max advanced resource at 100/100' }
              : { status: 'not_applicable' },
            resourceReadiness,
            statusRestrictions: {
              status: 'conditional',
              rule: 'Requires explicit integer actor.stunTurns; zero satisfies, positive blocks, missing remains unknown',
              sourcePaths: ['research/owner_start_dot_stun_cohort_research63.json', 'research/revive_stun_skip_research117.json']
            },
            modeRestrictions: modeRestriction,
            skillSpecificRestrictions: { status: 'not_applicable', sourcePath: 'data/skill_riders.json' }
          },
          classResourceInference: false,
          provenance: {
            skillDefinition: 'data/skill_book.json',
            classKit: 'data/skill_book.json',
            riderRules: 'data/skill_riders.json',
            resourceEvidence: noAdvancedResourceGate
              ? 'data/nonultimate_no_advanced_resource_readiness_rules_research189.json'
              : resourceScopes.map(scope => scope.sourcePath),
            rowScope: 'embedded class kit x explicit 1v1/5v5 mode; not an authenticated actor loadout'
          }
        });
      }
    }
  }

  const classificationCounts = Object.fromEntries(
    OFFLINE_SELFPLAY_ROW_CLASSIFICATIONS_R509.map(value => [
      value, rows.filter(row => row.classification === value).length
    ])
  );
  const payload = {
    schema: 'veyra.phase1.class_mode_action_availability_matrix.r509.v1',
    phase: 'PLAN_06_PHASE_1',
    evidenceTier: 'TIER1_DIAGNOSTIC_ONLY',
    qualificationEligible: false,
    actorLoadoutAuthenticated: false,
    classResourceMappingComplete: false,
    modes,
    summary: {
      classCount: Object.keys(skillBook.kits || {}).length,
      classSkillMembershipCount: OFFLINE_SELFPLAY_CLASS_KIT_MEMBERSHIPS_R500.length,
      rowCount: rows.length,
      classificationCounts
    },
    sourceInputs: [
      'data/skill_book.json', 'data/skill_riders.json',
      ...OFFLINE_SELFPLAY_RESOURCE_RULE_SETS_R509.map(row => row.sourcePath),
      'data/nonultimate_no_advanced_resource_readiness_rules_research189.json'
    ],
    rows
  };
  return Object.freeze({
    ...payload,
    sha256: hashOfflineSelfPlayValueR500(payload)
  });
}

const OFFLINE_SELFPLAY_CONFIG_R500 = Object.freeze({
  schema: 'veyra.r510.offline_selfplay_native_inventory_provider_config.v1',
  providerId: OFFLINE_SELFPLAY_PROVIDER_ID_R500,
  engineLineage: 'R500 cumulative Engine plus R501 offline inventory, R502 canonical attack/Revive targets, R503 canonical Aegis recipient sets, R504 R187/R443 Sanctified Breach support-envelope regression validation, and R510 actor-bound synthetic loadout manifests',
  activePlanId: 'VEYRA-OPERATING-PLAN-06',
  inventoryRule: 'default complete enumeration of embedded skill_book.json reference class kits remains unauthenticated and Tier 1 only; explicit context.offlineActorLoadoutManifests may instead bind one synthetic skill subset per roster actor to class, side, 1v1/5v5 mode, scenario, cluster, seed and the full Engine decision digest; not an authenticated actor loadout and not Tier 0 eligible; explicit synthetic manifests are still unauthenticated and Tier 1 only',
  inventoryEvidenceScope: OFFLINE_SELFPLAY_INVENTORY_EVIDENCE_SCOPE_R500,
  resourceRule: 'no class-to-resource inference; exact native R182/R187/R188/R189/R190 pairs only; missing identity is unknown',
  targetingRule: 'canonical atk maps to enemy; revive maps to ally_dead; Aegis uses exact R448 recipient sets; Sanctified Breach count-only targetCount and five-recipient set are enforced by native R443 envelope under exact R187 5v5 Grace/Zeal resource-zero scope; Heal self-versus-ally remains descriptor-dependent and manifest-gated; no browser layout/button-derived targets',
  actionEnvelopeRule: 'R447/R453 native actor/roster/event-time envelope implementation; no viewer inventory or page identity input',
  callbackRule: 'native decision binding and strict availability/target/action-envelope callback echoes required',
  modes: ['1v1', '5v5'],
  rootAdmission: false,
  productionSubmission: false
});
function stableOfflineSelfPlayValueR500(value) {
  if (Array.isArray(value)) return `[${value.map(stableOfflineSelfPlayValueR500).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableOfflineSelfPlayValueR500(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
function hashOfflineSelfPlayValueR500(value) {
  return offlineSelfPlayCryptoR500.createHash('sha256')
    .update(stableOfflineSelfPlayValueR500(value), 'utf8').digest('hex');
}
const OFFLINE_SELFPLAY_CONFIG_SHA256_R500 = hashOfflineSelfPlayValueR500(OFFLINE_SELFPLAY_CONFIG_R500);
function offlineSelfPlayUnresolvedR500(binding, inputs, evidence) {
  return {
    status: 'unresolved',
    reasonCode: 'target_set_input_unknown',
    unresolvedInputs: [...new Set(inputs)].sort(),
    evidence,
    decisionBinding: structuredClone(binding)
  };
}
function offlineSelfPlaySideCountsR500(roster) {
  const counts = new Map();
  for (const unit of roster) {
    if (!unit || !['ally', 'enemy'].includes(String(unit.side))) return null;
    counts.set(String(unit.side), (counts.get(String(unit.side)) || 0) + 1);
  }
  if (counts.size !== 2) return null;
  return { ally: counts.get('ally') || 0, enemy: counts.get('enemy') || 0 };
}
function offlineSelfPlayModeR500(mode) {
  if (mode === 'solo' || mode === '1v1') return 'solo';
  if (mode === 'team' || mode === '5v5') return 'team';
  throw new TypeError('offline self-play provider requires explicit mode 1v1 or 5v5');
}
function offlineSelfPlayValidRosterModeR500(roster, mode) {
  const counts = offlineSelfPlaySideCountsR500(roster);
  if (!counts) return false;
  return mode === 'solo' ? counts.ally === 1 && counts.enemy === 1
    : mode === 'team' ? counts.ally === 5 && counts.enemy === 5 : false;
}
function createVeyraOfflineSelfPlayTargetTypeManifestR501({ evidenceTier, skills } = {}) {
  if (!['TIER1_SYNTHETIC_ASSUMPTION', 'TIER2_ALTERNATIVE_MECHANICS'].includes(evidenceTier)) {
    throw new TypeError('external target-type manifests are Tier 1 or Tier 2 only; Tier 0 requires imported canonical per-skill target rules');
  }
  if (!skills || typeof skills !== 'object' || Array.isArray(skills)) {
    throw new TypeError('target-type manifest skills must be an object keyed by canonical skill name');
  }
  const payload = { schema: 'veyra.r501.offline_target_type_manifest.v1', evidenceTier, skills: structuredClone(skills) };
  return Object.freeze({ ...payload, sha256: hashOfflineSelfPlayValueR500(payload) });
}
function validateOfflineSelfPlayTargetTypeManifestR500(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)
      || manifest.schema !== 'veyra.r501.offline_target_type_manifest.v1'
      || !['TIER1_SYNTHETIC_ASSUMPTION', 'TIER2_ALTERNATIVE_MECHANICS'].includes(manifest.evidenceTier)
      || !manifest.skills || typeof manifest.skills !== 'object' || Array.isArray(manifest.skills)
      || !/^[a-f0-9]{64}$/i.test(manifest.sha256 || '')) return false;
  const payload = { schema: manifest.schema, evidenceTier: manifest.evidenceTier, skills: manifest.skills };
  return hashOfflineSelfPlayValueR500(payload) === manifest.sha256;
}
const OFFLINE_SELFPLAY_ACTOR_LOADOUT_MANIFEST_SCHEMA_R510 =
  'veyra.r510.offline_actor_loadout_manifest.v1';
const OFFLINE_SELFPLAY_ACTOR_LOADOUT_MANIFEST_FIELDS_R510 = Object.freeze([
  'schema', 'evidenceTier', 'actorId', 'className', 'side', 'mode',
  'scenarioId', 'initialStateCluster', 'seed', 'skillNames', 'assumption',
  'actorLoadoutAuthenticated', 'tier0Eligible', 'classKitSha256', 'sha256'
]);

function offlineSelfPlayModeLabelR510(rawMode) {
  const normalized = offlineSelfPlayModeR500(rawMode);
  return normalized === 'solo' ? '1v1' : '5v5';
}

function createVeyraOfflineSelfPlayActorLoadoutManifestR510({
  actorId, className, side, mode, scenarioId, initialStateCluster, seed,
  skillNames, assumption
} = {}) {
  const normalizedActorId = String(actorId ?? '').trim();
  const normalizedMode = offlineSelfPlayModeLabelR510(mode);
  if (!normalizedActorId) throw new TypeError('synthetic actor loadout manifest requires actorId');
  if (typeof className !== 'string' || !offlineSelfPlaySkillBookR500.kits?.[className]) {
    throw new TypeError('synthetic actor loadout manifest requires an exact canonical class kit');
  }
  if (!['ally', 'enemy'].includes(String(side))) {
    throw new TypeError('synthetic actor loadout manifest side must be ally or enemy');
  }
  if (typeof scenarioId !== 'string' || !scenarioId.trim()
      || typeof initialStateCluster !== 'string' || !initialStateCluster.trim()) {
    throw new TypeError('synthetic actor loadout manifest requires scenarioId and initialStateCluster');
  }
  if (!['string', 'number'].includes(typeof seed)
      || (typeof seed === 'number' && !Number.isFinite(seed))
      || (typeof seed === 'string' && !seed.trim())) {
    throw new TypeError('synthetic actor loadout manifest requires a finite numeric or nonempty string seed');
  }
  if (!Array.isArray(skillNames) || skillNames.length === 0
      || skillNames.some(name => typeof name !== 'string' || !name.trim())
      || new Set(skillNames).size !== skillNames.length) {
    throw new TypeError('synthetic actor loadout manifest skillNames must be a nonempty unique skill-name array');
  }
  const canonicalKit = offlineSelfPlaySkillBookR500.kits[className];
  const outsideKit = skillNames.filter(name => !canonicalKit.includes(name));
  if (outsideKit.length) {
    throw new TypeError(`synthetic actor loadout manifest includes skills outside ${className} canonical kit: ${outsideKit.join(', ')}`);
  }
  if (typeof assumption !== 'string' || !assumption.trim()) {
    throw new TypeError('synthetic actor loadout manifest requires an explicit assumption statement');
  }
  const payload = {
    schema: OFFLINE_SELFPLAY_ACTOR_LOADOUT_MANIFEST_SCHEMA_R510,
    evidenceTier: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY',
    actorId: normalizedActorId,
    className,
    side: String(side),
    mode: normalizedMode,
    scenarioId: scenarioId.trim(),
    initialStateCluster: initialStateCluster.trim(),
    seed,
    skillNames: skillNames.slice(),
    assumption: assumption.trim(),
    actorLoadoutAuthenticated: false,
    tier0Eligible: false,
    classKitSha256: hashOfflineSelfPlayValueR500({
      className, canonicalSkillNames: canonicalKit.slice()
    })
  };
  return Object.freeze({ ...payload, sha256: hashOfflineSelfPlayValueR500(payload) });
}

function validateVeyraOfflineSelfPlayActorLoadoutManifestR510(manifest, {
  actor, mode
} = {}) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)
      || !actor || typeof actor !== 'object' || Array.isArray(actor)) return false;
  const fields = Object.keys(manifest).sort();
  const expectedFields = OFFLINE_SELFPLAY_ACTOR_LOADOUT_MANIFEST_FIELDS_R510.slice().sort();
  if (JSON.stringify(fields) !== JSON.stringify(expectedFields)) return false;
  if (manifest.schema !== OFFLINE_SELFPLAY_ACTOR_LOADOUT_MANIFEST_SCHEMA_R510
      || manifest.evidenceTier !== 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'
      || manifest.actorLoadoutAuthenticated !== false || manifest.tier0Eligible !== false
      || manifest.actorId !== String(actor.id)
      || manifest.className !== actor.class || manifest.side !== String(actor.side)
      || manifest.mode !== offlineSelfPlayModeLabelR510(mode)
      || typeof manifest.scenarioId !== 'string' || !manifest.scenarioId.trim()
      || typeof manifest.initialStateCluster !== 'string' || !manifest.initialStateCluster.trim()
      || !['string', 'number'].includes(typeof manifest.seed)
      || (typeof manifest.seed === 'number' && !Number.isFinite(manifest.seed))
      || (typeof manifest.seed === 'string' && !manifest.seed.trim())
      || typeof manifest.assumption !== 'string' || !manifest.assumption.trim()
      || !Array.isArray(manifest.skillNames) || manifest.skillNames.length === 0
      || manifest.skillNames.some(name => typeof name !== 'string' || !name.trim())
      || new Set(manifest.skillNames).size !== manifest.skillNames.length
      || !/^[a-f0-9]{64}$/i.test(manifest.classKitSha256 || '')
      || !/^[a-f0-9]{64}$/i.test(manifest.sha256 || '')) return false;
  const kit = offlineSelfPlaySkillBookR500.kits?.[actor.class];
  if (!Array.isArray(kit) || manifest.skillNames.some(name => !kit.includes(name))) return false;
  const classKitSha256 = hashOfflineSelfPlayValueR500({
    className: actor.class, canonicalSkillNames: kit.slice()
  });
  if (classKitSha256 !== manifest.classKitSha256) return false;
  const payload = {};
  for (const key of OFFLINE_SELFPLAY_ACTOR_LOADOUT_MANIFEST_FIELDS_R510) {
    if (key !== 'sha256') payload[key] = manifest[key];
  }
  return hashOfflineSelfPlayValueR500(payload) === manifest.sha256;
}

/**
 * If an explicit synthetic manifest set is supplied, it must provide exactly
 * one valid, actor/class/side/mode-bound manifest for every roster member.
 * Every manifest must share one scenario, root cluster and seed. This entire
 * collection is inside the Engine's decision context and is therefore covered
 * by decisionStateSha256. Omission retains the older reference-kit diagnostic
 * path, which is also Tier 1 and unauthenticated.
 */
function resolveVeyraOfflineSelfPlayActorLoadoutManifestsR510(context, roster, mode) {
  if (!Object.prototype.hasOwnProperty.call(context, 'offlineActorLoadoutManifests')) return null;
  const manifests = context.offlineActorLoadoutManifests;
  if (!Array.isArray(manifests) || manifests.length !== roster.length) {
    throw new TypeError('offlineActorLoadoutManifests must contain exactly one manifest for every roster actor');
  }
  const rosterById = new Map(roster.map(unit => [String(unit?.id), unit]));
  const manifestsByActorId = new Map();
  let sharedRoot = null;
  for (const manifest of manifests) {
    const actorId = String(manifest?.actorId ?? '');
    const actor = rosterById.get(actorId);
    if (!actor || manifestsByActorId.has(actorId)) {
      throw new TypeError('offlineActorLoadoutManifests contains a missing, duplicate or non-roster actor identity');
    }
    if (!validateVeyraOfflineSelfPlayActorLoadoutManifestR510(manifest, { actor, mode })) {
      throw new TypeError(`offline actor loadout manifest is invalid or out of scope for actor ${actorId}`);
    }
    const rootIdentity = {
      scenarioId: manifest.scenarioId,
      initialStateCluster: manifest.initialStateCluster,
      seed: manifest.seed
    };
    if (sharedRoot == null) sharedRoot = rootIdentity;
    else if (JSON.stringify(sharedRoot) !== JSON.stringify(rootIdentity)) {
      throw new TypeError('offlineActorLoadoutManifests must share one scenarioId, initialStateCluster and seed');
    }
    manifestsByActorId.set(actorId, manifest);
  }
  if (manifestsByActorId.size !== roster.length
      || roster.some(unit => !manifestsByActorId.has(String(unit.id)))) {
    throw new TypeError('offlineActorLoadoutManifests does not cover every unique roster actor exactly once');
  }
  return manifestsByActorId;
}

function createVeyraOfflineSelfPlayNativeLegalActionProviderR501({ unresolvedAvailabilityPolicy = 'exclude_skill' } = {}) {
  const skillBook = offlineSelfPlaySkillBookR500;
  const inventoryProvider = ({ roster, actor, actorId, context = {}, decisionKey, decisionStateSha256 }) => {
    if (!Array.isArray(roster) || !actor || String(actor.id) !== String(actorId)) {
      throw new TypeError('offline inventory requires the exact actor from a complete native roster');
    }
    if (typeof decisionKey !== 'string' || !decisionKey.trim()
        || !/^[a-f0-9]{64}$/i.test(decisionStateSha256 || '')) {
      throw new TypeError('Engine-generated decision key and state digest are required');
    }
    const matches = roster.filter(unit => String(unit?.id) === String(actorId));
    if (matches.length !== 1 || matches[0].class !== actor.class) {
      throw new TypeError('offline inventory actor/class must occur exactly once in the decision roster');
    }
    // The catalog complete flag means this entire embedded reference list is enumerated.
    // It does not authenticate the actor's actual known/equipped skills. The source note
    // capture-audits only three membership cells; the other 84 remain reference-only.
    const kit = skillBook.kits[actor.class];
    if (!Array.isArray(kit) || kit.length === 0 || new Set(kit).size !== kit.length
        || kit.some(name => offlineSelfPlaySkillRulesR500.getSkill(name)?.name !== name)) {
      throw new TypeError(`embedded reference class kit is incomplete or invalid for ${String(actor.class)}`);
    }
    const manifestsByActorId = resolveVeyraOfflineSelfPlayActorLoadoutManifestsR510(
      context, roster, offlineSelfPlayModeLabelR510(context.mode)
    );
    const actorManifest = manifestsByActorId?.get(String(actorId)) || null;
    const selectedSkillNames = actorManifest ? actorManifest.skillNames.slice() : kit.slice();
    const inventoryEvidence = actorManifest
      ? `R510 explicit actor-bound synthetic loadout manifest; evidenceTier=TIER1_SYNTHETIC_ASSUMPTION_ONLY; actorId=${actorManifest.actorId}; class=${actorManifest.className}; side=${actorManifest.side}; mode=${actorManifest.mode}; scenarioId=${actorManifest.scenarioId}; initialStateCluster=${actorManifest.initialStateCluster}; seed=${actorManifest.seed}; manifestSha256=${actorManifest.sha256}; classKitSha256=${actorManifest.classKitSha256}; assumption=${actorManifest.assumption}; actorLoadoutAuthenticated=false; tier0Eligible=false`
      : `R500 data/skill_book.json reference class kit ${actor.class}; complete=true means complete enumeration of this embedded reference list only, not an authenticated actor loadout; capture-audited memberships=3/87 (Cleric/Saint/Inquisitor Revive), reference-only memberships=84/87; tier0Eligible=false`;
    return {
      complete: true,
      evidence: `${inventoryEvidence}; decisionKey=${decisionKey}; decisionStateSha256=${decisionStateSha256}; providerConfigSha256=${OFFLINE_SELFPLAY_CONFIG_SHA256_R500}`,
      skillNames: selectedSkillNames
    };
  };
  const availabilityProvider = ({ roster, actor, skill, context = {} }) => {
    const binding = context.runtimeProviderCallbackBinding;
    if (!binding || binding.callbackKind !== 'availabilityProvider') {
      throw new TypeError('offline availability provider requires the Engine-created callback binding');
    }
    const mode = offlineSelfPlayModeR500(context.mode);
    const counts = offlineSelfPlaySideCountsR500(roster);
    const NA = evidence => ({ status: 'not_applicable', evidence });
    const SAT = evidence => ({ status: 'satisfied', evidence });
    const UNKNOWN = (evidence, reason) => ({ status: 'unknown', evidence, reason });
    const BLOCKED = (evidence, reason) => ({ status: 'blocked', evidence, reason });
    const skillEvidence = {
      cooldown: 'R441 canonical skill/rider catalog: no active-skill cooldown predicate is present',
      charges: 'R441 canonical skill/rider catalog: no per-skill charge system is present',
      ultimateReadiness: 'Native action catalog owns the exact 100/100 ultimate readiness derivation',
      resourceReadiness: 'Native action catalog may override only exact embedded skill/advancedResourceName pairs; no class-to-resource inference is permitted',
      statusRestrictions: 'R63/R117 owner-start Stun boundary; exact decision-time actor.stunTurns is required',
      modeRestrictions: 'R188/R190 Judgment Bash scope uses exact 1v1/5v5 roster counts and Oath pair',
      skillSpecificRestrictions: 'R441 canonical skill/rider catalog has no additional generic activation predicate'
    };
    const gates = {
      cooldown: NA(skillEvidence.cooldown),
      charges: NA(skillEvidence.charges),
      ultimateReadiness: NA(skillEvidence.ultimateReadiness),
      resourceReadiness: skill.ultimate
        ? NA('Native action catalog enforces full-meter ultimate readiness; provider does not duplicate it')
        : UNKNOWN(skillEvidence.resourceReadiness, `resource readiness for ${skill.name} requires an exact native skill/resource pair; missing identity is unknown`),
      statusRestrictions: Number.isSafeInteger(actor?.stunTurns) && actor.stunTurns === 0
        ? SAT(skillEvidence.statusRestrictions)
        : Number.isSafeInteger(actor?.stunTurns) && actor.stunTurns > 0
          ? BLOCKED(skillEvidence.statusRestrictions, `actor has ${actor.stunTurns} pending Stun charge(s)`)
          : UNKNOWN(skillEvidence.statusRestrictions, 'actor.stunTurns must be an explicit integer; missing is not zero'),
      modeRestrictions: skill.name !== 'Judgment Bash'
        ? NA(skillEvidence.modeRestrictions)
        : offlineSelfPlayValidRosterModeR500(roster, mode) && counts
          ? SAT(`${skillEvidence.modeRestrictions}; mode=${mode}; ally=${counts.ally}; enemy=${counts.enemy}`)
          : BLOCKED(skillEvidence.modeRestrictions, `Judgment Bash exact 1v1/5v5 scope is not satisfied; mode=${mode}`),
      skillSpecificRestrictions: NA(skillEvidence.skillSpecificRestrictions)
    };
    const providerGates = Object.entries(gates).filter(([name]) => name !== 'ultimateReadiness').map(([, gate]) => gate);
    const status = providerGates.some(gate => gate.status === 'blocked') ? 'unavailable'
      : providerGates.some(gate => gate.status === 'unknown') ? 'unknown' : 'available';
    return {
      status,
      evidence: `R501 Engine-owned offline availability projection; provider=${OFFLINE_SELFPLAY_PROVIDER_ID_R500}; exact resource pairs remain native-catalog-owned`,
      gates,
      decisionBinding: structuredClone(binding)
    };
  };
  const targetProvider = ({ roster, actor, skill, context = {} }) => {
    const binding = context.runtimeProviderCallbackBinding;
    if (!binding || binding.callbackKind !== 'targetProvider') {
      throw new TypeError('offline target provider requires the Engine-created callback binding');
    }
    const mode = offlineSelfPlayModeR500(context.mode);
    const evidence = `R504 offline target enumeration; complete native roster; R448 Aegis recipient-set helper; native R187/R443 Sanctified Breach support envelope; page layout/button metadata is not read; manifest hash is part of the Engine decision digest`;
    if (!Array.isArray(roster) || !actor || !skill || !offlineSelfPlayValidRosterModeR500(roster, mode)) {
      return offlineSelfPlayUnresolvedR500(binding, ['completeActorRoster', 'exact1v1Or5v5Mode'], evidence);
    }
    const actorRows = roster.filter(unit => String(unit?.id) === String(actor.id));
    const ids = roster.map(unit => String(unit?.id ?? ''));
    if (actorRows.length !== 1 || ids.some(id => !id) || new Set(ids).size !== ids.length) {
      return offlineSelfPlayUnresolvedR500(binding, ['uniqueActorAndRosterIdentity'], evidence);
    }
    // R423 already contains the rule-derived target contract used by the
    // canonical current-viewer provider: ordinary attacks target living
    // enemies, and Revive targets defeated same-side allies. Reuse those
    // Engine-owned semantics for offline actors; do not make those rules
    // depend on an externally supplied Tier 1/2 manifest. Heal deliberately
    // remains manifest-gated because R423 distinguishes ally healing from
    // self-healing using the exact same-response skill descriptor. The
    // multi-recipient Aegis transport remains separately scoped.
    const canonicalTargetType = skill.kind === 'atk' ? 'enemy'
      : skill.kind === 'revive' ? 'ally_dead' : null;
    let row = null;
    let targetType = canonicalTargetType;
    if (targetType == null) {
      const manifest = context.offlineTargetTypeManifest;
      if (!validateOfflineSelfPlayTargetTypeManifestR500(manifest)) {
        return offlineSelfPlayUnresolvedR500(binding, ['validHashedOfflineTargetTypeManifest'], evidence);
      }
      row = manifest.skills[skill.name];
      if (!row || typeof row !== 'object' || Array.isArray(row)
          || typeof row.targetType !== 'string' || typeof row.evidence !== 'string' || !row.evidence.trim()
          || typeof row.sourceRef !== 'string' || !row.sourceRef.trim()) {
        return offlineSelfPlayUnresolvedR500(binding, [`targetTypeEvidence:${skill.name}`], evidence);
      }
      if (row.className != null && row.className !== actor.class) {
        return offlineSelfPlayUnresolvedR500(binding, [`targetTypeClassScope:${skill.name}`], evidence);
      }
      if (row.modes != null && (!Array.isArray(row.modes)
          || !row.modes.includes(offlineSelfPlayModeLabelR510(mode)))) {
        return offlineSelfPlayUnresolvedR500(binding, [`targetTypeModeScope:${skill.name}`], evidence);
      }
      targetType = row.targetType;
    }
    const targetProvenance = canonicalTargetType != null
      ? (skill.name === 'Aegis Intervention'
        ? `R448 canonical Aegis recipient-set enumeration plus R445/R447 native Aegis envelope: ${skill.kind} -> ${canonicalTargetType}; complete native roster; one-or-two valid recipient sets are enumerated independently for each enemy target`
        : `R423 canonical rule-derived target semantics: ${skill.kind} -> ${canonicalTargetType}; complete native roster; living/dead-state checks are enforced below`)
      : `${row.sourceRef}: ${row.evidence}; external manifest tier=${context.offlineTargetTypeManifest.evidenceTier}`;
    const compatible = skill.kind === 'atk' ? targetType === 'enemy'
      : skill.kind === 'heal' ? ['self', 'ally_alive'].includes(targetType)
        : skill.kind === 'revive' ? targetType === 'ally_dead'
          : false;
    if (!compatible) {
      return offlineSelfPlayUnresolvedR500(binding, [`targetTypeNotSupportedForKind:${skill.kind}:${targetType}`], evidence);
    }
    const side = String(actor.side);
    const targetSide = targetType === 'enemy' ? (side === 'ally' ? 'enemy' : 'ally') : side;
    const living = unit => unit && unit.slotVacant !== true && unit.alive === true
      && typeof unit.hp === 'number' && Number.isFinite(unit.hp) && unit.hp > 0;
    const dead = unit => unit && unit.slotVacant !== true && unit.alive === false
      && typeof unit.hp === 'number' && Number.isFinite(unit.hp) && unit.hp === 0;
    let eligible = [];
    if (targetType === 'self') eligible = [actor];
    else if (targetType === 'enemy' || targetType === 'ally_alive') {
      eligible = roster.filter(unit => String(unit.side) === targetSide && living(unit));
    } else if (targetType === 'ally_dead') {
      eligible = roster.filter(unit => String(unit.side) === targetSide && dead(unit));
    }
    if (targetType === 'self' && (!living(actor) || String(actor.id) !== String(actorRows[0].id))) {
      return offlineSelfPlayUnresolvedR500(binding, ['exactLivingSelfTarget'], evidence);
    }
    if (targetType === 'ally_dead' && eligible.some(unit => typeof unit.maxHP !== 'number'
        || !Number.isFinite(unit.maxHP) || unit.maxHP <= 0 || typeof unit.shield !== 'number'
        || !Number.isFinite(unit.shield) || unit.shield < 0)) {
      return offlineSelfPlayUnresolvedR500(binding, ['completeReviveTargetShieldAndMaxHpState'], evidence);
    }
    const targets = [];
    if (skill.name === 'Aegis Intervention' && targetType === 'enemy') {
      const recipientSets = offlineSelfPlayAegisR500.listAegisRecipientSets(roster, actor);
      for (const enemy of eligible) for (const recipientIds of recipientSets) {
        targets.push({ targetId: String(enemy.id), metadata: { aegisRecipientIds: recipientIds.map(String) } });
      }
    } else {
      for (const unit of eligible) targets.push({ targetId: String(unit.id) });
    }
    const eligibleIds = eligible.map(unit => String(unit.id));
    const eligibleSet = new Set(eligibleIds);
    const excludedUnits = roster.filter(unit => !eligibleSet.has(String(unit.id))).map(unit => ({
      unitId: String(unit.id),
      reason: unit.slotVacant === true ? 'vacant_slot'
        : String(unit.side) !== targetSide ? 'wrong_side'
          : targetType === 'ally_dead' ? 'not_defeated_same_side'
            : targetType === 'self' ? 'not_controlled_actor'
              : 'not_living_eligible_target',
      evidence: targetProvenance
    }));
    return {
      complete: true,
      evidence: `${evidence}; targetType=${targetType}; targetProvenance=${targetProvenance}`,
      targets,
      coverage: { evaluatedUnitIds: ids.slice(), eligibleUnitIds: eligibleIds, excludedUnits },
      decisionBinding: structuredClone(binding)
    };
  };
  const actionEnvelopeProvider = currentViewerActionEnvelope.createCurrentViewerActionEnvelopeProvider();
  const rulesetId = 'r504-offline-selfplay-native-action-catalog-v1';
  const native = core.nativeActionCatalog.createNativeLegalActionProvider({
    availabilityProvider,
    targetProvider,
    actionEnvelopeProvider,
    rulesetId,
    requireRuntimeSkillInventory: true,
    runtimeSkillInventoryProvider: inventoryProvider,
    runtimeSkillInventoryProviderId: OFFLINE_SELFPLAY_PROVIDER_ID_R500,
    runtimeSkillInventoryProviderConfigHash: OFFLINE_SELFPLAY_CONFIG_SHA256_R500,
    requireDecisionBindingEcho: true,
    unresolvedAvailabilityPolicy
  });
  const provider = function offlineSelfPlayNativeLegalActionProviderR501(roster, actorId, context = {}) {
    if (!context || typeof context !== 'object' || Array.isArray(context)) {
      throw new TypeError('offline self-play provider context must be an object');
    }
    const mode = offlineSelfPlayModeR500(context.mode ?? context.gameMode);
    return native(roster, actorId, { ...context, mode });
  };
  Object.defineProperties(provider, {
    providerId: { value: OFFLINE_SELFPLAY_PROVIDER_ID_R500, enumerable: true },
    providerConfigSha256: { value: OFFLINE_SELFPLAY_CONFIG_SHA256_R500, enumerable: true },
    providerConfig: { value: OFFLINE_SELFPLAY_CONFIG_R500, enumerable: true },
    inventoryEvidenceScope: { value: OFFLINE_SELFPLAY_INVENTORY_EVIDENCE_SCOPE_R500, enumerable: true },
    targetTypeManifestFactory: { value: createVeyraOfflineSelfPlayTargetTypeManifestR501, enumerable: true },
    actorLoadoutManifestFactory: { value: createVeyraOfflineSelfPlayActorLoadoutManifestR510, enumerable: true },
    actorLoadoutManifestValidator: { value: validateVeyraOfflineSelfPlayActorLoadoutManifestR510, enumerable: true },
    decisionRootReceiptFactory: {
      value: args => createVeyraOfflineSelfPlayDecisionRootReceiptR511({
        ...args, legalActionsProvider: provider
      }),
      enumerable: true
    },
    rootClusterReceiptFactory: {
      value: args => createVeyraOfflineSelfPlaySyntheticRootClusterReceiptR512({
        ...args,
        decisionRootReceiptFactory: rootArgs =>
          createVeyraOfflineSelfPlayDecisionRootReceiptR511({
            ...rootArgs, legalActionsProvider: provider
          })
      }),
      enumerable: true
    },
    legalSiblingAuditFactory: {
      value: args => auditVeyraOfflineSelfPlayLegalActionSiblingsR514({
        ...args,
        actionEnvelopeProvider: currentViewerActionEnvelope.createCurrentViewerActionEnvelopeProvider()
      }),
      enumerable: true
    },
    nativeProvider: { value: native, enumerable: false },
    rootAdmission: { value: Object.freeze({ tier0RootsAdmitted: 0, rootAdmissionEnabled: false,
      status: 'PROVIDER_ONLY_ROOT_RECEIPTS_AND_TERMINAL_OUTCOMES_NOT_ESTABLISHED' }), enumerable: true }
  });
  return provider;
}
Object.defineProperties(createVeyraOfflineSelfPlayNativeLegalActionProviderR501, {
  providerId: { value: OFFLINE_SELFPLAY_PROVIDER_ID_R500, enumerable: true },
  providerConfigSha256: { value: OFFLINE_SELFPLAY_CONFIG_SHA256_R500, enumerable: true }
});

/**
 * Construct a scheduler-bound Phase 1 synthetic decision-root receipt.
 *
 * This is a candidate/diagnostic receipt, not root admission, not a complete
 * turn simulation and not a claim that every legal sibling is authenticated.
 * The native cycle-frozen scheduler owns initiative/cursor/snapshot semantics;
 * an explicit phase and explicit initial cycle-eligibility snapshot are
 * required because neither can be safely inferred from roster appearance.
 */
function createVeyraOfflineSelfPlayDecisionRootReceiptR511({
  legalActionsProvider,
  roster,
  mode,
  sideOrder,
  actorId,
  phase,
  scenarioId,
  initialStateCluster,
  seed,
  offlineActorLoadoutManifests,
  offlineTargetTypeManifest = null,
  initialCycleEligibleActorIds,
  positionField = 'position'
} = {}) {
  if (typeof legalActionsProvider !== 'function') {
    throw new TypeError('scheduler-bound root receipt requires the Engine-owned offline legal-action provider');
  }
  if (!Array.isArray(roster) || !offlineSelfPlayValidRosterModeR500(roster, offlineSelfPlayModeR500(mode))) {
    throw new TypeError('scheduler-bound root receipt requires a complete 1v1 or 5v5 ally/enemy roster');
  }
  const modeLabel = offlineSelfPlayModeLabelR510(mode);
  if (offlineTargetTypeManifest != null) {
    const targetManifestKeys = Object.keys(offlineTargetTypeManifest).sort();
    if (JSON.stringify(targetManifestKeys) !== JSON.stringify(['evidenceTier', 'schema', 'sha256', 'skills'])
        || !validateOfflineSelfPlayTargetTypeManifestR500(offlineTargetTypeManifest)) {
      throw new TypeError('scheduler-bound root target-type manifest must be an exact, valid hashed R501 Tier-1/2 manifest');
    }
  }
  const boundOfflineTargetTypeManifest = offlineTargetTypeManifest == null
    ? null : structuredClone(offlineTargetTypeManifest);
  const normalizedActorId = String(actorId ?? '').trim();
  if (!normalizedActorId) throw new TypeError('scheduler-bound root receipt requires explicit actorId');
  const actorRows = roster.filter(unit => String(unit?.id ?? '') === normalizedActorId);
  if (actorRows.length !== 1) throw new TypeError('scheduler-bound root actor must occur exactly once in the complete roster');
  const actor = actorRows[0];
  if (actor.slotVacant === true || actor.alive !== true || !(Number(actor.hp) > 0)) {
    throw new TypeError('scheduler-bound root actor must be a living, non-vacant combatant');
  }
  if (typeof phase !== 'string' || !phase.trim()) {
    throw new TypeError('scheduler-bound root receipt requires an explicit decision phase');
  }
  if (typeof scenarioId !== 'string' || !scenarioId.trim()
      || typeof initialStateCluster !== 'string' || !initialStateCluster.trim()) {
    throw new TypeError('scheduler-bound root receipt requires scenarioId and initialStateCluster');
  }
  if (!['string', 'number'].includes(typeof seed)
      || (typeof seed === 'number' && !Number.isFinite(seed))
      || (typeof seed === 'string' && !seed.trim())) {
    throw new TypeError('scheduler-bound root receipt requires an explicit finite seed');
  }
  if (!Array.isArray(sideOrder) || sideOrder.length !== 2
      || new Set(sideOrder.map(String)).size !== 2
      || !sideOrder.map(String).includes('ally') || !sideOrder.map(String).includes('enemy')) {
    throw new TypeError('scheduler-bound root receipt requires an explicit order containing ally and enemy exactly once');
  }
  if (!Array.isArray(initialCycleEligibleActorIds)) {
    throw new TypeError('scheduler-bound root receipt requires explicit initialCycleEligibleActorIds; no cycle-start inference is permitted');
  }
  if (!Array.isArray(offlineActorLoadoutManifests)) {
    throw new TypeError('scheduler-bound synthetic root receipt requires a manifest for every roster actor');
  }

  const manifestsByActorId = resolveVeyraOfflineSelfPlayActorLoadoutManifestsR510(
    { offlineActorLoadoutManifests }, roster, modeLabel
  );
  const orderedManifests = roster.map(unit => structuredClone(manifestsByActorId.get(String(unit.id))));
  const sharedManifest = orderedManifests[0];
  if (sharedManifest.scenarioId !== scenarioId
      || sharedManifest.initialStateCluster !== initialStateCluster
      || sharedManifest.seed !== seed) {
    throw new TypeError('root identity scenario/cluster/seed must exactly match every actor-bound loadout manifest');
  }

  const initiativeOrder = core.turnScheduler.buildInterleavedTurnOrder(roster, {
    sideOrder: sideOrder.map(String),
    positionField
  });
  const schedulerProvider = core.turnScheduler.createInterleavedTurnProvider({
    order: initiativeOrder,
    legalActionsProvider,
    initialActorId: normalizedActorId,
    cycleEligibility: 'cycle_frozen',
    initialCycleEligibleActorIds: initialCycleEligibleActorIds.map(String)
  });
  const schedulerState = schedulerProvider.initializeState(roster, {
    rootActorId: normalizedActorId,
    initialActorId: normalizedActorId,
    declaredPhase: phase.trim()
  });
  if (!schedulerState || schedulerState.schema !== 'veyra.turn-cycle.v1'
      || schedulerState.currentActorId !== normalizedActorId
      || schedulerState.order.length !== initiativeOrder.length
      || schedulerState.order.some((id, index) => id !== String(initiativeOrder[index]))) {
    throw new Error('native scheduler did not return the expected cycle-frozen decision-root state');
  }

  const decisionContext = {
    mode: modeLabel,
    gameMode: modeLabel,
    rootActorId: normalizedActorId,
    currentTurnActorId: normalizedActorId,
    declaredPhase: phase.trim(),
    scenarioId: scenarioId.trim(),
    initialStateCluster: initialStateCluster.trim(),
    seed,
    sideOrder: sideOrder.map(String),
    initiativeOrder: initiativeOrder.map(String),
    scheduler: {
      provider: 'src/core/turn_scheduler.js:createInterleavedTurnProvider',
      cycleEligibility: schedulerProvider.cycleEligibility,
      positionField,
      initialCycleEligibleActorIds: initialCycleEligibleActorIds.map(String),
      state: structuredClone(schedulerState)
    },
    offlineActorLoadoutManifests: orderedManifests,
    offlineTargetTypeManifest: boundOfflineTargetTypeManifest
  };

  const legalActions = legalActionsProvider(roster, normalizedActorId, decisionContext);
  if (!Array.isArray(legalActions)) {
    throw new TypeError('Engine legal-action provider did not return an action array for the scheduler-bound root');
  }
  const nativeMetadata = legalActions._nativeDecisionMetadata;
  if (!nativeMetadata || nativeMetadata.actorId !== normalizedActorId
      || !nativeMetadata.decisionBinding
      || typeof nativeMetadata.decisionBinding.decisionStateSha256 !== 'string') {
    throw new Error('scheduler-bound legal-action result is missing the Engine decision binding');
  }

  const inventoryEvidence = nativeMetadata.runtimeInventory.evidence
    ? structuredClone(nativeMetadata.runtimeInventory.evidence) : null;
  const dispositions = nativeMetadata.skillDispositionReport
    ? structuredClone(nativeMetadata.skillDispositionReport) : [];
  const unresolvedDispositions = dispositions.filter(row =>
    ['unresolved', 'partial_candidates', 'partial_action_candidates'].includes(row.status)
  );
  const payload = {
    schema: 'veyra.r511.offline_scheduler_bound_decision_root_receipt.v1',
    evidenceTier: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY',
    qualificationEligible: false,
    rootAdmissionEnabled: false,
    tier0Eligible: false,
    rootIdentity: {
      scenarioId: scenarioId.trim(),
      initialStateCluster: initialStateCluster.trim(),
      seed,
      mode: modeLabel,
      actorId: normalizedActorId,
      actorSide: String(actor.side),
      decisionPhase: phase.trim(),
      decisionKey: nativeMetadata.decisionBinding.decisionKey,
      decisionStateSha256: nativeMetadata.decisionBinding.decisionStateSha256
    },
    fullRosterStateSha256: hashOfflineSelfPlayValueR500(roster),
    initiative: {
      source: 'src/core/turn_scheduler.js:buildInterleavedTurnOrder',
      sideOrder: sideOrder.map(String),
      positionField,
      order: initiativeOrder.map(String)
    },
    scheduler: {
      source: 'src/core/turn_scheduler.js:createInterleavedTurnProvider.initializeState',
      cycleEligibility: schedulerProvider.cycleEligibility,
      state: structuredClone(schedulerState),
      initialCycleEligibleActorIds: initialCycleEligibleActorIds.map(String)
    },
    inventory: {
      source: 'Engine-owned runtimeSkillInventoryProvider',
      evidence: inventoryEvidence,
      actorLoadoutAuthenticated: false,
      tier0Eligible: false
    },
    decisionBinding: structuredClone(nativeMetadata.decisionBinding),
    skillDispositionReport: dispositions,
    legalActions: structuredClone(legalActions),
    siblingEnumeration: {
      candidateActionCount: legalActions.length,
      unresolvedSkillCount: unresolvedDispositions.length,
      allLegalSiblingsProven: false,
      independentAuditRequired: true,
      note: 'Native candidates are returned with per-skill dispositions; this receipt does not prove backend legality or exhaustive sibling completeness.'
    },
    provenance: {
      loadoutManifestSetSha256: hashOfflineSelfPlayValueR500(orderedManifests),
      offlineTargetTypeManifestSha256: boundOfflineTargetTypeManifest?.sha256 ?? null,
      decisionContextIncludes: [
        'actorId', 'actorSide', 'decisionKey', 'fullRosterState', 'inventory',
        'availabilityGates', 'declaredPhase', 'initiativeOrder', 'schedulerState',
        'scenarioId', 'initialStateCluster', 'seed', 'allActorLoadoutManifests',
        'offlineTargetTypeManifest'
      ],
      decisionPhaseEvidence: 'explicit caller-declared synthetic phase; included in the Engine decision digest and not inferred by the interleaved initiative scheduler',
      decisionDigestAuthority: 'src/actions/native_action_catalog.js:hashRuntimeDecisionState'
    }
  };
  return Object.freeze({
    ...payload,
    receiptSha256: hashOfflineSelfPlayValueR500(payload)
  });
}

/**
 * Assemble and audit an explicit synthetic root cluster from complete root
 * specifications. Root states and loadouts are caller-declared Tier 1 inputs;
 * this function does not invent class roles/resources or mutate state with
 * undocumented defaults. It rejects seed-only pseudo-diversity: each root
 * must differ on actor, phase, scheduler, roster state or inventory composition.
 */
function deepFreezeOfflineSelfPlayRootClusterEvidenceR512(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return value;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    deepFreezeOfflineSelfPlayRootClusterEvidenceR512(value[key], seen);
  }
  return Object.freeze(value);
}

function createVeyraOfflineSelfPlaySyntheticRootClusterReceiptR512({
  decisionRootReceiptFactory,
  scenarioId,
  initialStateCluster,
  mode,
  rootSpecs
} = {}) {
  if (typeof decisionRootReceiptFactory !== 'function') {
    throw new TypeError('root cluster requires the Engine-owned decision-root receipt factory');
  }
  if (typeof scenarioId !== 'string' || !scenarioId.trim()
      || typeof initialStateCluster !== 'string' || !initialStateCluster.trim()) {
    throw new TypeError('root cluster requires one explicit scenarioId and initialStateCluster');
  }
  const modeLabel = offlineSelfPlayModeLabelR510(mode);
  if (!Array.isArray(rootSpecs) || rootSpecs.length < 2) {
    throw new TypeError('root cluster requires at least two explicit decision-root specifications');
  }

  const seeds = new Set();
  const stateSignatures = new Set();
  const rootRows = [];
  const axisValues = {
    actorIds: new Set(),
    actorSides: new Set(),
    phases: new Set(),
    initiativeOrders: new Set(),
    positions: new Set(),
    hitPoints: new Set(),
    shields: new Set(),
    tokens: new Set(),
    advancedResources: new Set(),
    stunTurns: new Set(),
    skillInventories: new Set(),
    candidateActions: new Set(),
    targetSets: new Set()
  };

  for (let index = 0; index < rootSpecs.length; index += 1) {
    const spec = rootSpecs[index];
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
      throw new TypeError(`root cluster specification ${index} must be an object`);
    }
    if (!['string', 'number'].includes(typeof spec.seed)
        || (typeof spec.seed === 'number' && !Number.isFinite(spec.seed))
        || (typeof spec.seed === 'string' && !spec.seed.trim())) {
      throw new TypeError(`root cluster specification ${index} requires a finite unique seed`);
    }
    const seedKey = `${typeof spec.seed}:${String(spec.seed)}`;
    if (seeds.has(seedKey)) throw new TypeError('root cluster seeds must be unique');
    seeds.add(seedKey);
    if (!Array.isArray(spec.roster) || !Array.isArray(spec.offlineActorLoadoutManifests)) {
      throw new TypeError(`root cluster specification ${index} requires a complete roster and every actor loadout manifest`);
    }

    const rootArgs = {
      ...spec,
      scenarioId: scenarioId.trim(),
      initialStateCluster: initialStateCluster.trim(),
      mode: modeLabel
    };
    const receipt = decisionRootReceiptFactory(rootArgs);
    if (receipt.rootIdentity.scenarioId !== scenarioId.trim()
        || receipt.rootIdentity.initialStateCluster !== initialStateCluster.trim()
        || receipt.rootIdentity.mode !== modeLabel
        || receipt.rootIdentity.seed !== spec.seed) {
      throw new Error(`root cluster specification ${index} returned a mismatched root identity`);
    }

    const signaturePayload = {
      mode: modeLabel,
      roster: structuredClone(spec.roster),
      actorId: String(spec.actorId),
      phase: String(spec.phase),
      sideOrder: Array.isArray(spec.sideOrder) ? spec.sideOrder.map(String) : null,
      initialCycleEligibleActorIds: Array.isArray(spec.initialCycleEligibleActorIds)
        ? spec.initialCycleEligibleActorIds.map(String) : null,
      actorLoadouts: spec.offlineActorLoadoutManifests.map(manifest => ({
        actorId: String(manifest.actorId),
        className: manifest.className,
        side: manifest.side,
        skillNames: Array.isArray(manifest.skillNames) ? manifest.skillNames.slice() : null,
        assumption: manifest.assumption
      }))
    };
    const stateSignature = hashOfflineSelfPlayValueR500(signaturePayload);
    if (stateSignatures.has(stateSignature)) {
      throw new TypeError('root cluster contains seed-only or duplicate decision states; vary actor, phase, scheduler, roster or inventory');
    }
    stateSignatures.add(stateSignature);

    const roster = spec.roster;
    const manifestByActor = new Map(spec.offlineActorLoadoutManifests.map(manifest =>
      [String(manifest.actorId), manifest]
    ));
    const actionComposition = receipt.legalActions.map(action => ({
      skill: action.skill?.name || action.skill?.skillName || null,
      targetId: action.targetId == null ? null : String(action.targetId),
      targetIds: Array.isArray(action.targetIds) ? action.targetIds.map(String) : []
    }));
    const targetSet = actionComposition.map(action => ({
      targetId: action.targetId, targetIds: action.targetIds
    }));
    const axis = {
      actorIds: receipt.rootIdentity.actorId,
      actorSides: receipt.rootIdentity.actorSide,
      phases: receipt.rootIdentity.decisionPhase,
      initiativeOrders: receipt.initiative.order,
      positions: roster.map(unit => ({ id: String(unit.id), side: String(unit.side), position: unit.position ?? null })),
      hitPoints: roster.map(unit => ({ id: String(unit.id), hp: unit.hp ?? null, maxHP: unit.maxHP ?? null })),
      shields: roster.map(unit => ({ id: String(unit.id), shield: unit.shield ?? null })),
      tokens: roster.map(unit => ({ id: String(unit.id), tokens: unit.tokens ?? null, tokensMax: unit.tokensMax ?? null })),
      advancedResources: roster.map(unit => ({
        id: String(unit.id), name: unit.advancedResourceName ?? null,
        current: unit.resource ?? null, max: unit.resourceMax ?? null
      })),
      stunTurns: roster.map(unit => ({ id: String(unit.id), stunTurns: unit.stunTurns ?? null })),
      skillInventories: roster.map(unit => {
        const manifest = manifestByActor.get(String(unit.id));
        return { actorId: String(unit.id), skillNames: manifest?.skillNames || [] };
      }),
      candidateActions: actionComposition,
      targetSets: targetSet
    };
    for (const [key, value] of Object.entries(axis)) {
      axisValues[key].add(hashOfflineSelfPlayValueR500(value));
    }

    rootRows.push({
      index,
      seed: spec.seed,
      stateSignatureSha256: stateSignature,
      rosterStateSha256: receipt.fullRosterStateSha256,
      decisionStateSha256: receipt.decisionBinding.decisionStateSha256,
      receiptSha256: receipt.receiptSha256,
      actorId: receipt.rootIdentity.actorId,
      actorSide: receipt.rootIdentity.actorSide,
      actionCount: receipt.legalActions.length,
      unresolvedSkillCount: receipt.siblingEnumeration.unresolvedSkillCount,
      allLegalSiblingsProven: false,
      receipt
    });
  }

  if (stateSignatures.size !== rootSpecs.length || seeds.size !== rootSpecs.length) {
    throw new Error('root cluster distinctness audit failed');
  }
  const variationReport = Object.fromEntries(Object.entries(axisValues).map(([key, values]) => [
    key, { distinctValues: values.size, varied: values.size > 1 }
  ]));
  const variedAxes = Object.entries(variationReport).filter(([, row]) => row.varied).map(([key]) => key);
  if (!variedAxes.length) {
    throw new TypeError('root cluster has no observed non-seed decision-state variation');
  }

  const payload = {
    schema: 'veyra.r512.offline_synthetic_root_cluster_receipt.v1',
    evidenceTier: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY',
    qualificationEligible: false,
    rootAdmissionEnabled: false,
    tier0Eligible: false,
    scenarioId: scenarioId.trim(),
    initialStateCluster: initialStateCluster.trim(),
    mode: modeLabel,
    summary: {
      rootCount: rootRows.length,
      distinctSeedCount: seeds.size,
      distinctDecisionStateCount: stateSignatures.size,
      variedAxes,
      actionCandidateCount: rootRows.reduce((sum, row) => sum + row.actionCount, 0),
      unresolvedSkillDispositionCount: rootRows.reduce((sum, row) => sum + row.unresolvedSkillCount, 0),
      allLegalSiblingsProven: false
    },
    independence: {
      status: 'distinct_seed_and_decision_state_signatures_verified',
      seedOnlyDuplicatesRejected: true,
      statisticalIndependenceClaimed: false,
      note: 'Synthetic root states are distinct under the recorded actor, phase, scheduler, roster and inventory signature; this is not a statistical-independence proof or Tier 0 qualification.'
    },
    variationReport,
    roots: rootRows
  };
  const clusterReceipt = {
    ...payload,
    clusterReceiptSha256: hashOfflineSelfPlayValueR500(payload)
  };
  // Evidence receipts are content-addressed. Freeze the complete nested tree
  // so callers cannot mutate a root/action/binding while retaining a stale
  // clusterReceiptSha256. This is an integrity guarantee, not a Tier upgrade.
  return deepFreezeOfflineSelfPlayRootClusterEvidenceR512(clusterReceipt);
}

/**
 * Independently audit a scheduler-bound root's candidate siblings for the
 * exact native attack domains this audit currently supports. It does not call
 * the native legal-action provider or its target/availability callbacks.
 * Expected living-enemy IDs are reconstructed directly from the supplied
 * roster, resource readiness from exact skill/resource/mode evidence and
 * actor ledger, and envelopes are re-evaluated through a fresh canonical
 * action-envelope instance. Unsupported domains are explicitly quarantined.
 */
function auditVeyraOfflineSelfPlayLegalActionSiblingsR514({
  receipt,
  roster,
  mode,
  offlineActorLoadoutManifests,
  offlineTargetTypeManifest = null,
  actionEnvelopeProvider
} = {}) {
  if (!receipt || receipt.schema !== 'veyra.r511.offline_scheduler_bound_decision_root_receipt.v1'
      || receipt.evidenceTier !== 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'
      || receipt.rootAdmissionEnabled !== false || receipt.tier0Eligible !== false) {
    throw new TypeError('independent sibling audit requires a non-admitted R511 synthetic root receipt');
  }
  if (!Array.isArray(roster) || !offlineSelfPlayValidRosterModeR500(roster, offlineSelfPlayModeR500(mode))) {
    throw new TypeError('independent sibling audit requires the complete roster and exact 1v1/5v5 mode');
  }
  if (typeof actionEnvelopeProvider !== 'function') {
    throw new TypeError('independent sibling audit requires a fresh canonical action-envelope provider');
  }
  if (!Array.isArray(offlineActorLoadoutManifests)) {
    throw new TypeError('independent sibling audit requires the explicit complete-roster actor manifest set');
  }
  const modeLabel = offlineSelfPlayModeLabelR510(mode);
  if (offlineTargetTypeManifest != null) {
    const targetManifestKeys = Object.keys(offlineTargetTypeManifest).sort();
    if (JSON.stringify(targetManifestKeys) !== JSON.stringify(['evidenceTier', 'schema', 'sha256', 'skills'])
        || !validateOfflineSelfPlayTargetTypeManifestR500(offlineTargetTypeManifest)) {
      throw new TypeError('independent sibling audit target-type manifest must be an exact, valid hashed R501 Tier-1/2 manifest');
    }
  }
  const targetManifestSha256 = offlineTargetTypeManifest?.sha256 ?? null;
  if ((receipt.provenance?.offlineTargetTypeManifestSha256 ?? null) !== targetManifestSha256) {
    throw new Error('independent sibling audit target-type manifest does not match the root-bound target manifest digest');
  }
  const manifestsByActor = resolveVeyraOfflineSelfPlayActorLoadoutManifestsR510(
    { offlineActorLoadoutManifests }, roster, modeLabel
  );
  const rosterHash = hashOfflineSelfPlayValueR500(roster);
  if (rosterHash !== receipt.fullRosterStateSha256) {
    throw new Error('independent sibling audit roster does not match the scheduler-bound root state digest');
  }
  const orderedManifests = roster.map(unit => structuredClone(manifestsByActor.get(String(unit.id))));
  const manifestHash = hashOfflineSelfPlayValueR500(orderedManifests);
  if (manifestHash !== receipt.provenance?.loadoutManifestSetSha256) {
    throw new Error('independent sibling audit manifests do not match the root-bound inventory manifest digest');
  }
  if (receipt.rootIdentity.mode !== modeLabel
      || receipt.rootIdentity.actorId !== receipt.scheduler.state.currentActorId
      || receipt.rootIdentity.decisionKey !== receipt.decisionBinding.decisionKey
      || receipt.rootIdentity.decisionStateSha256 !== receipt.decisionBinding.decisionStateSha256) {
    throw new Error('independent sibling audit root identity and Engine decision binding are inconsistent');
  }

  const actorId = String(receipt.rootIdentity.actorId);
  const actorRows = roster.filter(unit => String(unit.id) === actorId);
  if (actorRows.length !== 1) throw new TypeError('independent sibling audit root actor must occur exactly once');
  const actor = actorRows[0];
  const manifest = manifestsByActor.get(actorId);
  const skillNames = manifest.skillNames.slice();
  const skillBook = offlineSelfPlaySkillBookR500;
  const dispositions = Array.isArray(receipt.skillDispositionReport) ? receipt.skillDispositionReport : [];
  const dispositionBySkill = new Map(dispositions.map(row => [row.skillName, row]));
  if (dispositionBySkill.size !== dispositions.length
      || skillNames.some(name => !dispositionBySkill.has(name))) {
    throw new Error('root disposition report does not cover each declared actor inventory skill exactly once');
  }
  if (!Array.isArray(receipt.legalActions)) throw new TypeError('root receipt legalActions must be an array');

  const sideCounts = offlineSelfPlaySideCountsR500(roster);
  const exactRosterShape = modeLabel === '1v1'
    ? roster.length === 2 && sideCounts?.ally === 1 && sideCounts?.enemy === 1
    : roster.length === 10 && sideCounts?.ally === 5 && sideCounts?.enemy === 5;
  const resourceScopes = offlineSelfPlayResourceScopesR509();
  const perSkill = [];
  const missingCandidates = [];
  const extraCandidates = [];
  const duplicateCandidates = [];
  const unverifiedCandidates = [];
  const quarantinedSkills = [];
  const completeSkills = [];

  const actionSignature = action => ({
    actorId: String(action.actorId),
    skillName: String(action.skill?.name ?? ''),
    targetId: action.targetId == null ? null : String(action.targetId),
    targetIds: Array.isArray(action.targetIds) ? action.targetIds.map(String).sort() : [],
    targetCount: action.targetCount == null ? null : action.targetCount
  });
  const signatureKey = row => JSON.stringify(row);

  for (const skillName of skillNames) {
    // skill_book.json rows are raw rule data keyed by exact skill name;
    // the canonical adapter returns the normalized descriptor expected by
    // the independent action-envelope provider.
    const rawSkillRule = skillBook.skills?.[skillName];
    const skill = rawSkillRule ? offlineSelfPlaySkillRulesR500.getSkill(skillName) : null;
    const disposition = dispositionBySkill.get(skillName);
    if (!skill || skill.name !== skillName || skill.cost !== rawSkillRule.cost
        || skill.kind !== rawSkillRule.kind || skill.ultimate !== rawSkillRule.ult) {
      quarantinedSkills.push({ skillName, reason: 'canonical_skill_definition_missing' });
      perSkill.push({ skillName, status: 'quarantined', reason: 'canonical_skill_definition_missing', expected: [], actual: [] });
      continue;
    }
    const actualActions = receipt.legalActions.filter(action => String(action.skill?.name ?? '') === skillName);
    const actual = actualActions.map(actionSignature);
    let expected = [];
    let quarantineReason = null;

    const isRevive = skillName === 'Revive' && skill.kind === 'revive';
    const isHeal = skillName === 'Heal' && skill.kind === 'heal';
    const healTargetTypeRow = isHeal ? offlineTargetTypeManifest?.skills?.[skillName] : null;
    // R514 independently reconstructs ordinary attacks, bounded R189 Revive,
    // and manifest-bound Heal self/ally_alive target sets. Generic support and
    // multi-recipient Aegis remain quarantined.
    if ((skill.kind !== 'atk' && !isRevive && !isHeal) || skillName === 'Aegis Intervention') {
      quarantineReason = 'independent_target_or_rider_domain_not_yet_implemented';
    } else if (isHeal && (!healTargetTypeRow || typeof healTargetTypeRow !== 'object'
        || Array.isArray(healTargetTypeRow)
        || !['self', 'ally_alive'].includes(healTargetTypeRow.targetType)
        || typeof healTargetTypeRow.evidence !== 'string' || !healTargetTypeRow.evidence.trim()
        || typeof healTargetTypeRow.sourceRef !== 'string' || !healTargetTypeRow.sourceRef.trim())) {
      quarantineReason = 'heal_target_type_manifest_missing_or_invalid';
    } else if (isHeal && healTargetTypeRow.className != null
        && healTargetTypeRow.className !== actor.class) {
      quarantineReason = 'heal_target_type_manifest_class_scope_mismatch';
    } else if (isHeal && healTargetTypeRow.modes != null
        && (!Array.isArray(healTargetTypeRow.modes) || !healTargetTypeRow.modes.includes(modeLabel))) {
      quarantineReason = 'heal_target_type_manifest_mode_scope_mismatch';
    } else if (!Number.isSafeInteger(actor.tokens) || !Number.isSafeInteger(actor.tokensMax)
        || actor.tokens < 0 || actor.tokens > actor.tokensMax) {
      quarantineReason = 'actor_token_ledger_incomplete';
    } else if (!Number.isSafeInteger(actor.stunTurns)) {
      quarantineReason = 'actor_stun_turn_state_unknown';
    } else if (actor.stunTurns > 0) {
      quarantineReason = 'actor_stun_blocks_action';
    } else if (actor.tokens < skill.cost) {
      quarantineReason = 'fixed_token_cost_unaffordable';
    } else if (!exactRosterShape) {
      quarantineReason = 'mode_roster_shape_not_exact';
    } else {
      let resourceReady = false;
      if (isRevive) {
        const reviveRule = OFFLINE_SELFPLAY_NO_RESOURCE_RULES_R509?.skills?.Revive;
        const captureAuditedMembership = OFFLINE_SELFPLAY_CAPTURE_AUDITED_KIT_MEMBERSHIPS_R500.some(row =>
          row.className === actor.class && row.skillName === 'Revive');
        resourceReady = OFFLINE_SELFPLAY_NO_RESOURCE_RULES_R509?.researchId
            === 'HEAL-REVIVE-NON-ADVANCED-RESOURCE-ACTION-CONTRACT-R189'
          && OFFLINE_SELFPLAY_NO_RESOURCE_RULES_R509?.runtimeContract?.resourceReadiness === 'not_applicable'
          && OFFLINE_SELFPLAY_NO_RESOURCE_RULES_R509?.runtimeContract?.resourceTransition === 'must be explicitly null'
          && reviveRule?.kind === 'revive' && reviveRule?.tokenCost === 10
          && rawSkillRule?.kind === 'revive' && rawSkillRule?.cost === 10 && rawSkillRule?.ult === false
          && skill.kind === 'revive' && skill.cost === 10
          && captureAuditedMembership;
        if (!resourceReady) quarantineReason = 'R189_exact_Revive_no_resource_contract_or_audited_membership_not_satisfied';
      } else if (isHeal) {
        const healRule = OFFLINE_SELFPLAY_NO_RESOURCE_RULES_R509?.skills?.Heal;
        resourceReady = OFFLINE_SELFPLAY_NO_RESOURCE_RULES_R509?.researchId
            === 'HEAL-REVIVE-NON-ADVANCED-RESOURCE-ACTION-CONTRACT-R189'
          && OFFLINE_SELFPLAY_NO_RESOURCE_RULES_R509?.runtimeContract?.resourceReadiness === 'not_applicable'
          && OFFLINE_SELFPLAY_NO_RESOURCE_RULES_R509?.runtimeContract?.resourceTransition === 'must be explicitly null'
          && healRule?.kind === 'heal' && healRule?.tokenCost === 5
          && rawSkillRule?.kind === 'heal' && rawSkillRule?.cost === 5 && rawSkillRule?.ult === false
          && skill.kind === 'heal' && skill.cost === 5 && skill.ultimate === false;
        if (!resourceReady) quarantineReason = 'R189_exact_Heal_no_resource_contract_or_canonical_cost_not_satisfied';
      } else if (skill.ult === true) {
        resourceReady = typeof actor.advancedResourceName === 'string'
          && !!actor.advancedResourceName.trim()
          && Number.isSafeInteger(actor.resource) && actor.resource === 100
          && Number.isSafeInteger(actor.resourceMax) && actor.resourceMax === 100;
        if (!resourceReady) quarantineReason = 'native_full_meter_ultimate_readiness_not_established';
      } else if (skillName === 'Judgment Bash') {
        resourceReady = actor.advancedResourceName === 'Oath'
          && Number.isSafeInteger(actor.resource) && Number.isSafeInteger(actor.resourceMax)
          && actor.resourceMax === 100
          && (modeLabel === '1v1' ? actor.resource === 0
            : [25, 50, 75, 100].includes(actor.resource));
        if (!resourceReady) quarantineReason = 'exact_R188_R190_Judgment_Bash_Oath_scope_not_satisfied';
      } else {
        const scopes = (resourceScopes.get(skillName) || []).filter(scope =>
          scope.mode === modeLabel && scope.resourceName === actor.advancedResourceName
          && scope.rosterCombatantsPerSide === (modeLabel === '1v1' ? 1 : 5));
        const scope = scopes.find(row =>
          Number.isSafeInteger(actor.resource) && actor.resource >= 0 && actor.resource <= 100
          && Number.isSafeInteger(actor.resourceMax) && actor.resourceMax === 100
          && (row.resourceMax == null || row.resourceMax === actor.resourceMax)
          && (!row.supportedCurrentResourceValues
            || row.supportedCurrentResourceValues.includes(actor.resource)));
        resourceReady = !!scope;
        if (!resourceReady) quarantineReason = 'exact_skill_resource_mode_pair_not_established';
      }
    }

    let targetDomain = isRevive
      ? 'explicit_defeated_same_side_nonvacant_allies'
      : isHeal ? 'explicit_manifest_self_or_same_side_living_allies'
        : 'ordinary_living_enemy_targets';
    let healOutcomeAudit = null;
    if (!quarantineReason) {
      let targets = [];
      if (isRevive) {
        const sameSideNonVacant = roster.filter(unit => unit && unit.slotVacant !== true
          && String(unit.side) === String(actor.side));
        const invalidLifeState = sameSideNonVacant.filter(unit =>
          typeof unit.alive !== 'boolean'
          || typeof unit.hp !== 'number' || !Number.isFinite(unit.hp) || unit.hp < 0
          || unit.alive !== (unit.hp > 0));
        if (invalidLifeState.length) {
          quarantineReason = 'revive_same_side_life_state_incomplete';
        } else {
          targets = sameSideNonVacant.filter(unit => unit.alive === false && unit.hp === 0);
          const invalidDeadTargetState = targets.some(unit =>
            typeof unit.maxHP !== 'number' || !Number.isFinite(unit.maxHP) || unit.maxHP <= 0
            || typeof unit.shield !== 'number' || !Number.isFinite(unit.shield) || unit.shield < 0
            || (unit.reviveShieldAmount != null
              && (typeof unit.reviveShieldAmount !== 'number'
                || !Number.isFinite(unit.reviveShieldAmount) || unit.reviveShieldAmount < 0)));
          if (invalidDeadTargetState) {
            quarantineReason = 'revive_defeated_target_max_hp_or_shield_state_incomplete';
          } else if (targets.some(unit => Number(unit.shield) > 0 || Number(unit.reviveShieldAmount || 0) > 0)) {
            quarantineReason = 'revive_target_existing_shield_unresolved';
          }
        }
      } else if (isHeal) {
        const sameSideNonVacant = roster.filter(unit => unit && unit.slotVacant !== true
          && String(unit.side) === String(actor.side));
        const invalidLifeState = sameSideNonVacant.filter(unit =>
          typeof unit.alive !== 'boolean'
          || typeof unit.hp !== 'number' || !Number.isFinite(unit.hp) || unit.hp < 0
          || unit.alive !== (unit.hp > 0));
        if (invalidLifeState.length) {
          quarantineReason = 'heal_same_side_life_state_incomplete';
        } else if (healTargetTypeRow.targetType === 'self') {
          if (actor.slotVacant === true || actor.alive !== true
              || typeof actor.hp !== 'number' || !Number.isFinite(actor.hp) || actor.hp <= 0) {
            quarantineReason = 'heal_self_target_not_living';
          } else {
            targets = [actor];
          }
        } else if (healTargetTypeRow.targetType === 'ally_alive') {
          targets = sameSideNonVacant.filter(unit => unit.alive === true && unit.hp > 0);
        } else {
          quarantineReason = 'heal_target_type_not_supported';
        }
      } else {
        targets = roster.filter(unit => unit && unit.slotVacant !== true
          && String(unit.side) !== String(actor.side)
          && unit.alive === true && typeof unit.hp === 'number'
          && Number.isFinite(unit.hp) && unit.hp > 0);
      }
      if (!quarantineReason && (targets.some(unit => unit.id == null || !String(unit.id).trim())
          || new Set(targets.map(unit => String(unit.id))).size !== targets.length)) {
        quarantineReason = isRevive ? 'revive_target_identity_not_unique'
          : isHeal ? 'heal_target_identity_not_unique' : 'enemy_target_identity_not_unique';
      }
      if (!quarantineReason) {
        const targetSpecs = targets.map(unit => ({ targetId: String(unit.id) }));
        const envelopes = [];
        let callbackInvocation = 0;
        const expectedBindingFields = [
          'decisionKey', 'decisionStateSha256', 'invocation', 'providerId',
          'providerConfigSha256', 'callbackKind', 'callbackInvocation', 'requestSha256'
        ].sort();
        const normalizeCallbackHashValue = (value, active = new WeakSet()) => {
          if (value === undefined) return { $veyraType: 'undefined' };
          if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
          if (typeof value === 'number') {
            if (!Number.isFinite(value)) throw new TypeError('independent envelope request contains a non-finite number');
            return value;
          }
          if (typeof value !== 'object') throw new TypeError('independent envelope request contains an unsupported value');
          if (active.has(value)) throw new TypeError('independent envelope request contains a circular reference');
          const prototype = Object.getPrototypeOf(value);
          if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) {
            throw new TypeError('independent envelope request contains a non-plain object');
          }
          active.add(value);
          const normalized = Array.isArray(value)
            ? value.map(item => normalizeCallbackHashValue(item, active))
            : Object.fromEntries(Object.keys(value).sort().map(key => [
              key, normalizeCallbackHashValue(value[key], active)
            ]));
          active.delete(value);
          return normalized;
        };
        for (let index = 0; index < targetSpecs.length; index += 1) {
          const target = targets[index];
          const targetSpec = {
            targetId: targetSpecs[index].targetId,
            targetIds: [],
            targetCount: undefined,
            targetEvidence: isRevive
              ? 'R517 independent reconstruction: every non-vacant same-side unit with alive=false/hp=0 is a Revive target; complete life, maxHP, aggregate shield and Revive-shield state are required'
              : isHeal
                ? 'R514 independent reconstruction: exact hashed Tier-1/2 target-type manifest row ' + healTargetTypeRow.sourceRef + '; ' + healTargetTypeRow.evidence
                : 'R514 independent reconstruction: every living, non-vacant opponent in the complete roster is enumerated exactly once',
            targetMetadata: undefined
          };
          const envelopeRequest = {
            roster: structuredClone(roster),
            actor: structuredClone(actor),
            skill: structuredClone(skill),
            target: structuredClone(target),
            targetSpec: structuredClone(targetSpec),
            currentViewerSkillDescriptor: null
          };
          const callbackKind = 'actionEnvelopeProvider';
          const canonicalRequest = normalizeCallbackHashValue({ callbackKind, request: envelopeRequest });
          const binding = {
            ...structuredClone(receipt.decisionBinding),
            callbackKind,
            callbackInvocation: callbackInvocation++,
            requestSha256: hashOfflineSelfPlayValueR500(canonicalRequest)
          };
          const envelopeResult = actionEnvelopeProvider({
            ...envelopeRequest,
            context: {
              mode: modeLabel === '1v1' ? 'solo' : 'team',
              // The audit is explicitly reconstructing the same R501
              // Engine-bound offline simulator decision. Carry the root
              // decision binding as well as this per-target callback binding
              // so source-provenance gates can distinguish simulator-owned
              // numeric state from browser wire observations.
              runtimeDecisionBinding: structuredClone(receipt.decisionBinding),
              runtimeProviderCallbackBinding: structuredClone(binding)
            }
          });
          const echoedBinding = envelopeResult?.decisionBinding;
          const echoedKeys = echoedBinding && typeof echoedBinding === 'object' && !Array.isArray(echoedBinding)
            ? Object.keys(echoedBinding).sort() : [];
          const bindingMismatch = !echoedBinding
            || JSON.stringify(echoedKeys) !== JSON.stringify(expectedBindingFields)
            || expectedBindingFields.some(field => echoedBinding[field] !== binding[field]);
          if (bindingMismatch) {
            quarantineReason = 'canonical_action_envelope_decision_binding_echo_mismatch';
            break;
          }
          const { decisionBinding: ignoredDecisionBinding, ...envelope } = envelopeResult;
          envelopes.push(envelope);
        }
        const unresolvedEnvelope = envelopes.find(envelope => envelope?.status === 'unresolved'
          || !envelope || typeof envelope !== 'object'
          || !Object.hasOwn(envelope, 'resourceTransition')
          || !Object.hasOwn(envelope, 'tokenTransition')
          || !Number.isFinite(envelope.turnBonus));
        if (unresolvedEnvelope) {
          quarantineReason = 'canonical_action_envelope_has_unresolved_inputs';
        } else if (isRevive && envelopes.some(envelope => {
          const ledger = envelope.tokenTransition;
          const evidence = envelope.evidence;
          return envelope.turnBonus !== 1
            || envelope.resourceTransition !== null
            || !ledger || typeof ledger !== 'object' || Array.isArray(ledger)
            || ledger.cost !== 10 || ledger.gain !== 0 || ledger.max !== actor.tokensMax
            || ledger.costPhase !== 'before_action' || ledger.gainPhase !== 'after_action'
            || ledger.gainOnlyIfActorAlive !== true
            || envelope.expiryClock !== 'recipient_owner_turn'
            || envelope.hpRate !== 0.10 || envelope.shieldRate !== 0.10
            || envelope.durationFullTurns !== 1
            || !evidence || ['turnBonus','resourceTransition','tokenTransition','expiryClock']
              .some(key => typeof evidence[key] !== 'string' || !evidence[key].trim());
        })) {
          quarantineReason = 'R189_revive_action_envelope_contract_mismatch';
        } else if (isHeal && envelopes.some(envelope => {
          const ledger = envelope.tokenTransition;
          const envelopeEvidence = envelope.evidence;
          const allowedOutcomeInputs = [
            'eventTimeHealMultiplier', 'healMultiplierCompleteness',
            'healMultiplierStagePrePoison', 'healMultiplierSourceEvidence'
          ];
          const unresolvedOutcome = envelope.outcomeStatus === 'unresolved'
            && envelope.outcomeReasonCode === 'heal_multiplier_incomplete'
            && Array.isArray(envelope.outcomeUnresolvedInputs)
            && envelope.outcomeUnresolvedInputs.length > 0
            && new Set(envelope.outcomeUnresolvedInputs).size === envelope.outcomeUnresolvedInputs.length
            && envelope.outcomeUnresolvedInputs.every(input => allowedOutcomeInputs.includes(input))
            && typeof envelope.outcomeEvidence === 'string' && envelope.outcomeEvidence.trim();
          const completeOutcome = envelope.outcomeStatus == null
            && typeof envelope.healMultiplier === 'number' && Number.isFinite(envelope.healMultiplier)
            && envelope.healMultiplier > 0 && envelope.healMultiplierComplete === true
            && envelope.healMultiplierStage === 'pre_poison'
            && typeof envelopeEvidence?.healMultiplier === 'string' && envelopeEvidence.healMultiplier.trim();
          return envelope.turnBonus !== 1
            || envelope.resourceTransition !== null
            || !ledger || typeof ledger !== 'object' || Array.isArray(ledger)
            || ledger.cost !== 5 || ledger.gain !== 0 || ledger.max !== actor.tokensMax
            || ledger.costPhase !== 'before_action' || ledger.gainPhase !== 'after_action'
            || ledger.gainOnlyIfActorAlive !== true
            || !envelopeEvidence || ['turnBonus','resourceTransition','tokenTransition']
              .some(key => typeof envelopeEvidence[key] !== 'string' || !envelopeEvidence[key].trim())
            || (!unresolvedOutcome && !completeOutcome);
        })) {
          quarantineReason = 'R189_heal_candidate_envelope_or_outcome_contract_mismatch';
        } else {
          if (isHeal) {
            const firstHealEnvelope = envelopes[0];
            const outcomeSignature = envelope => JSON.stringify({
              outcomeStatus: envelope.outcomeStatus ?? null,
              outcomeReasonCode: envelope.outcomeReasonCode ?? null,
              outcomeUnresolvedInputs: envelope.outcomeUnresolvedInputs ?? [],
              healMultiplier: envelope.healMultiplier ?? null,
              healMultiplierComplete: envelope.healMultiplierComplete ?? null,
              healMultiplierStage: envelope.healMultiplierStage ?? null,
              outcomeEvidence: envelope.outcomeEvidence ?? envelope.evidence?.healMultiplier ?? null
            });
            const baselineOutcomeSignature = outcomeSignature(firstHealEnvelope);
            if (envelopes.some(envelope => outcomeSignature(envelope) !== baselineOutcomeSignature)) {
              quarantineReason = 'heal_target_outcomes_disagree_across_candidate_envelopes';
            } else {
              healOutcomeAudit = {
                outcomeStatus: firstHealEnvelope.outcomeStatus === 'unresolved' ? 'unresolved' : 'resolved',
                outcomeReasonCode: firstHealEnvelope.outcomeReasonCode ?? null,
                outcomeUnresolvedInputs: firstHealEnvelope.outcomeUnresolvedInputs
                  ? firstHealEnvelope.outcomeUnresolvedInputs.slice() : [],
                outcomeEvidence: firstHealEnvelope.outcomeEvidence
                  ?? firstHealEnvelope.evidence?.healMultiplier ?? null
              };
            }
          }
          expected = targetSpecs.map((targetSpec, index) => ({
            actorId,
            skillName,
            targetId: targetSpec.targetId,
            targetIds: [],
            targetCount: null
          }));
          const requiredGateKeys = [
            'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
            'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
          ];
          for (const action of actualActions) {
            const gates = action.legalityEvidence?.availabilityGates;
            if (!gates || requiredGateKeys.some(key => !gates[key])
                || requiredGateKeys.some(key => !['satisfied', 'not_applicable'].includes(gates[key].status))) {
              quarantineReason = 'returned_candidate_has_unresolved_or_missing_availability_gate';
              expected = [];
              break;
            }
            if ((isRevive || isHeal) && gates.resourceReadiness.status !== 'not_applicable') {
              quarantineReason = isRevive
                ? 'R189_revive_resource_readiness_gate_not_not_applicable'
                : 'R189_heal_resource_readiness_gate_not_not_applicable';
              expected = [];
              break;
            }
          }
        }
      }
    }

    let matched = null;
    if (quarantineReason) {
      for (const signature of actual) unverifiedCandidates.push({ skillName, signature });
      quarantinedSkills.push({ skillName, reason: quarantineReason });
      perSkill.push({
        skillName, status: 'quarantined', reason: quarantineReason,
        expected: [], actual, matched: null
      });
    } else {
      const expectedKeys = expected.map(signatureKey);
      const actualKeys = actual.map(signatureKey);
      const expectedCounts = new Map();
      const actualCounts = new Map();
      for (const key of expectedKeys) expectedCounts.set(key, (expectedCounts.get(key) || 0) + 1);
      for (const key of actualKeys) actualCounts.set(key, (actualCounts.get(key) || 0) + 1);
      for (const [key, count] of expectedCounts) {
        const found = actualCounts.get(key) || 0;
        for (let i = found; i < count; i += 1) missingCandidates.push({ skillName, signature: JSON.parse(key) });
      }
      for (const [key, count] of actualCounts) {
        const wanted = expectedCounts.get(key) || 0;
        if (count > wanted) {
          const extraCount = count - wanted;
          for (let i = 0; i < extraCount; i += 1) {
            extraCandidates.push({ skillName, signature: JSON.parse(key) });
          }
        }
        const duplicateCount = Math.max(0, count - Math.max(1, wanted));
        for (let i = 0; i < duplicateCount; i += 1) {
          duplicateCandidates.push({ skillName, signature: JSON.parse(key) });
        }
      }

      const signatureKeys = new Set([...expectedCounts.keys(), ...actualCounts.keys()]);
      matched = expected.length === actual.length
        && [...signatureKeys].every(key =>
          (expectedCounts.get(key) || 0) === (actualCounts.get(key) || 0));
    }
    if (quarantineReason) {
      // Quarantined domains are explicitly unverified, never counted as
      // missing or extra against an incomplete expected set.
    } else {
      completeSkills.push(skillName);
      perSkill.push({
        skillName, status: matched ? 'exact' : 'mismatch',
        expected, actual, matched,
        targetDomain,
        ...(isHeal ? healOutcomeAudit : {}),
        envelopeReevaluatedIndependently: true
      });
    }
  }

  const unexpectedSkillActions = receipt.legalActions.filter(action => !skillNames.includes(String(action.skill?.name ?? '')))
    .map(actionSignature);
  const unexpectedActionCounts = new Map();
  for (const action of unexpectedSkillActions) {
    const key = signatureKey(action);
    unexpectedActionCounts.set(key, (unexpectedActionCounts.get(key) || 0) + 1);
    extraCandidates.push({ skillName: action.skillName, signature: action });
  }
  for (const [key, count] of unexpectedActionCounts) {
    for (let duplicate = 1; duplicate < count; duplicate += 1) {
      duplicateCandidates.push({ skillName: JSON.parse(key).skillName, signature: JSON.parse(key) });
    }
  }
  const payload = {
    schema: 'veyra.r514.independent_legal_sibling_audit.v1',
    evidenceTier: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY',
    rootIdentity: structuredClone(receipt.rootIdentity),
    rootDecisionStateSha256: receipt.decisionBinding.decisionStateSha256,
    fullRosterStateSha256: rosterHash,
    actorManifestSetSha256: manifestHash,
    summary: {
      inventorySkillCount: skillNames.length,
      independentlyCompleteSkillCount: completeSkills.length,
      quarantinedSkillCount: quarantinedSkills.length,
      expectedCandidateCount: perSkill.reduce((sum, row) => sum + row.expected.length, 0),
      returnedCandidateCount: receipt.legalActions.length,
      unverifiedCandidateCount: unverifiedCandidates.length,
      missingCandidateCount: missingCandidates.length,
      extraCandidateCount: extraCandidates.length,
      duplicateCandidateCount: duplicateCandidates.length,
      exactSkillCount: completeSkills.filter(name => perSkill.find(row => row.skillName === name)?.status === 'exact').length,
      allLegalSiblingsProven: false
    },
    candidateComparison: {
      status: missingCandidates.length || extraCandidates.length ? 'mismatch' : 'exact_with_quarantined_domains',
      missingCandidates, extraCandidates, duplicateCandidates, unverifiedCandidates
    },
    independentlyCompleteSkills: completeSkills,
    quarantinedSkills,
    perSkill,
    auditLimit: 'R514/R517 independently reconstruct ordinary attacks, explicit-manifest Tier-1/2 Heal self/ally_alive target domains and the bounded R189 Revive target/resource/envelope domain; generic support, Aegis recipient combinations, full 5v5 cohort matrix, and backend transition simulation remain outside this audit slice'
  };
  return Object.freeze({ ...payload, auditSha256: hashOfflineSelfPlayValueR500(payload) });
}

const VERSION = '4.3.0-headless-automator';
const DEFAULT_JOURNAL_LIMIT = 2000;

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function requireFunction(value, name) {
  if (typeof value !== 'function') fail('VEYRA_AUTOMATOR_CONFIG_INVALID', `${name} must be a function`, { field: name });
}

function safeCall(callback, value) {
  if (typeof callback !== 'function') return null;
  try { callback(value); return null; }
  catch (error) { return String(error && (error.message || error)); }
}

function actionSummary(action) {
  if (!action || typeof action !== 'object') return null;
  const skillName = typeof action.skill === 'string' ? action.skill : action.skill && action.skill.name;
  return {
    actorId: action.actorId == null ? null : String(action.actorId),
    skillName: typeof skillName === 'string' ? skillName : null,
    targetId: action.targetId == null ? null : String(action.targetId),
    targetIds: Array.isArray(action.targetIds) ? action.targetIds.map(String) : [],
    mode: action.mode == null ? null : String(action.mode),
    variant: action.variant == null ? null : String(action.variant)
  };
}

/**
 * Create the always-on poll/decide/submit loop. start() is explicit: merely
 * constructing the agent never submits a game action.
 *
 * Required host bindings:
 * - engineInputProvider({payload,...}) -> exact native roster/context/ID map
 * - legalActionsProvider(roster, actorId, context) -> complete seven-gate set
 * - pageUserId, myBattleSide, matchId; pageLayout/isSoloBattle are optional diagnostics
 *
 * `fetchImpl` may be wrapped by a Node cookie/session client when running
 * outside the game page. endpoints may be absolute URLs. Never journal cookies,
 * CSRF tokens, request bodies or full private state payloads.
 *
 * Minimal use (all providers must be real/evidence-bearing):
 *   const Veyra = load the Veyra_Headless_Automator module from Node.js;
 *   const agent = Veyra.createVeyraHeadlessAutomator({ ...exactHostBindings });
 *   agent.start(); // starts the live tick -> state -> decision -> action loop
 *
 * The module also exports the deterministic engine, turnScheduler, native
 * transitions/catalog, strategicPolicy, R244 inventory adapter and R245
 * action transport so the same file is the full runtime, not a loader for a
 * separate research-module directory.
 */
function createVeyraHeadlessAutomator(options = {}) {
  const {
    matchId,
    pageUserId,
    myBattleSide,
    pageLayout,
    isSoloBattle,
    engineInputProvider,
    legalActionsProvider,
    actionResolvers = {},
    strategyOptions = {},
    chooseMove,
    transport: suppliedTransport = null,
    fetchImpl = globalThis.fetch,
    cryptoImpl = globalThis.crypto,
    URLSearchParamsCtor = globalThis.URLSearchParams,
    endpoints = {},
    csrfProvider = null,
    pollIntervalMs = 650,
    initialSinceLogId = 0,
    journalLimit = DEFAULT_JOURNAL_LIMIT,
    onTick = () => {},
    onAction = () => {},
    onError = () => {},
    onResult = () => {},
    setTimeoutImpl = globalThis.setTimeout,
    clearTimeoutImpl = globalThis.clearTimeout
  } = options;

  if (!Number.isSafeInteger(Number(matchId)) || Number(matchId) < 1) {
    fail('VEYRA_AUTOMATOR_MATCH_ID_INVALID', 'matchId must be a positive safe integer');
  }
  if (pageUserId === undefined || pageUserId === null) {
    fail('VEYRA_AUTOMATOR_PAGE_USER_REQUIRED', 'pageUserId must preserve the page USER_ID type for strict turn identity');
  }
  if (!['ally', 'enemy'].includes(myBattleSide)) {
    fail('VEYRA_AUTOMATOR_SIDE_INVALID', 'myBattleSide must be ally or enemy');
  }
  // No page formation or spectator/manual mode flag is required to construct
  // the Engine. The exact live roster determines rules-mode where needed.
  requireFunction(engineInputProvider, 'engineInputProvider');
  requireFunction(legalActionsProvider, 'legalActionsProvider');
  for (const [name, value] of Object.entries({ onTick, onAction, onError, onResult })) {
    requireFunction(value, name);
  }
  if (!Number.isInteger(journalLimit) || journalLimit < 10 || journalLimit > 100000) {
    fail('VEYRA_AUTOMATOR_JOURNAL_LIMIT_INVALID', 'journalLimit must be an integer from 10 through 100000');
  }

  const matchKey = String(Number(matchId));
  const baseTransport = suppliedTransport || gameClientActionTransport.createGameClientActionTransport({
    fetchImpl,
    cryptoImpl,
    URLSearchParamsCtor,
    endpoints,
    csrfProvider
  });
  if (!baseTransport || typeof baseTransport.readBattleState !== 'function'
      || typeof baseTransport.submit !== 'function') {
    fail('VEYRA_AUTOMATOR_TRANSPORT_INVALID', 'transport must expose readBattleState() and submit()');
  }

  let pollTick = 0;
  let submitAttemptCount = 0;
  let acceptedCount = 0;
  let rejectedCount = 0;
  let ambiguousCount = 0;
  let lastObserved = null;
  let lastSubmission = null;
  let lastDecision = null;
  let lastError = null;
  const journal = [];

  function record(event) {
    const item = Object.freeze({ at: new Date().toISOString(), version: VERSION, ...event });
    journal.push(item);
    if (journal.length > journalLimit) journal.splice(0, journal.length - journalLimit);
    safeCall(onTick, item);
    return item;
  }

  // Instrument the established R245 transport without changing its request,
  // acceptance, idempotency or ambiguous-outcome semantics.
  const instrumentedTransport = Object.freeze({
    async readBattleState(id, sinceLogId) {
      const currentTick = ++pollTick;
      record({ type: 'tick.begin', pollTick: currentTick, matchId: String(id), sinceLogId: Number(sinceLogId || 0) });
      try {
        const payload = await baseTransport.readBattleState(id, sinceLogId);
        const state = {
          type: 'tick.observed', pollTick: currentTick,
          matchId: String(id),
          turnNo: Number(payload && payload.match && payload.match.turn_no),
          lastLogId: Number(payload && payload.last_log_id || 0),
          matchEnded: Boolean(payload && payload.match && payload.match.ended),
          autoPlay: Boolean(payload && payload.match && payload.match.auto_play),
          turnSide: payload && payload.turn ? payload.turn.side ?? null : null,
          turnKey: payload && payload.turn ? payload.turn.key ?? null : null,
          viewerCanAct: payload && payload.viewer ? payload.viewer.can_act ?? null : null
        };
        lastObserved = state;
        record(state);
        return payload;
      } catch (error) {
        record({ type: 'tick.read_error', pollTick: currentTick, matchId: String(id),
          code: error && error.code ? String(error.code) : null,
          error: String(error && (error.message || error)) });
        throw error;
      }
    },
    reconcileFreshState(...args) {
      return typeof baseTransport.reconcileFreshState === 'function'
        ? baseTransport.reconcileFreshState(...args) : null;
    },
    async submit(args = {}) {
      submitAttemptCount += 1;
      const summary = actionSummary(args.action);
      record({ type: 'action.submit_begin', pollTick, matchId: String(args.matchId ?? matchKey),
        turnNo: args.expectedTurnNo ?? null, action: summary });
      try {
        const result = await baseTransport.submit(args);
        if (result && result.status === 'accepted') acceptedCount += 1;
        else if (result && (result.status === 'rejected' || result.status === 'server_rejected_this_turn')) rejectedCount += 1;
        else if (result && (result.status === 'ambiguous' || result.status === 'outcome_unknown_requires_fresh_state')) ambiguousCount += 1;
        const item = {
          type: 'action.submit_result', pollTick, matchId: String(args.matchId ?? matchKey),
          turnNo: result && result.turnNo != null ? result.turnNo : (args.expectedTurnNo ?? null),
          action: summary, status: result && result.status ? String(result.status) : 'unknown',
          requestWasSent: !['not_ready', 'already_pending', 'already_accepted_this_turn',
            'server_rejected_this_turn', 'outcome_unknown_requires_fresh_state'].includes(result && result.status)
        };
        lastSubmission = item;
        record(item);
        return result;
      } catch (error) {
        record({ type: 'action.submit_error', pollTick, matchId: String(args.matchId ?? matchKey),
          turnNo: args.expectedTurnNo ?? null, action: summary,
          code: error && error.code ? String(error.code) : null,
          error: String(error && (error.message || error)) });
        throw error;
      }
    }
  });

  const player = gameClientActionTransport.createGameClientAutoPlayer({
    matchId: Number(matchKey),
    pageUserId,
    myBattleSide,
    pageLayout,
    isSoloBattle,
    engineInputProvider,
    legalActionsProvider,
    actionResolvers,
    strategyOptions,
    ...(typeof chooseMove === 'function' ? { chooseMove } : {}),
    transport: instrumentedTransport,
    fetchImpl,
    pollIntervalMs,
    initialSinceLogId,
    onResult(result) {
      lastError = null;
      const event = {
        type: 'decision.cycle_complete', pollTick,
        matchId: matchKey,
        turnNo: result && result.turnNo != null ? result.turnNo : null,
        actorId: result && result.actorId != null ? String(result.actorId) : null,
        legalActionCount: result && result.legalActionCount != null ? result.legalActionCount : null,
        chosenAction: actionSummary(result && result.chosenAction),
        submissionStatus: result && result.submission && result.submission.status
          ? String(result.submission.status) : (result && result.status ? String(result.status) : null),
        decisionBasis: result && result.decision ? result.decision.chosenDecisionBasis ?? null : null
      };
      lastDecision = event;
      record(event);
      safeCall(onAction, result);
      safeCall(onResult, result);
    },
    onError(error) {
      lastError = String(error && (error.message || error));
      record({ type: 'tick.error', pollTick, matchId: matchKey,
        code: error && error.code ? String(error.code) : null, error: lastError });
      safeCall(onError, error);
    },
    setTimeoutImpl,
    clearTimeoutImpl
  });

  return Object.freeze({
    version: VERSION,
    product: 'headless_pvp_automator',
    mode: 'live_action_transport',
    start() {
      const started = player.start();
      if (started) record({ type: 'automator.started', pollTick, matchId: matchKey, pollIntervalMs });
      return started;
    },
    stop() {
      const stopped = player.stop();
      if (stopped) record({ type: 'automator.stopped', pollTick, matchId: matchKey });
      return stopped;
    },
    tickNow: () => player.tickNow(),
    retryCurrentTurn: () => player.retryCurrentTurn(),
    resetLogCursor: sinceLogId => player.resetLogCursor(sinceLogId),
    getStatus() {
      return Object.freeze({
        version: VERSION,
        product: 'headless_pvp_automator',
        mode: 'live_action_transport',
        player: player.getStatus(),
        counters: Object.freeze({ pollTicks: pollTick, acceptedActions: acceptedCount,
          actionAttempts: submitAttemptCount,
          rejectedActions: rejectedCount, ambiguousActions: ambiguousCount }),
        lastObserved,
        lastSubmission,
        lastDecision,
        lastError,
        journalEntries: journal.length
      });
    },
    getJournal() { return journal.map(row => ({ ...row })); },
    clearJournal() { journal.length = 0; return true; }
  });
}

function createVeyraNativeLegalActionProvider(options = {}) {
  if (options.requireRuntimeSkillInventory === false || options.requireDecisionBindingEcho === false) {
    fail('VEYRA_AUTOMATOR_LEGALITY_GATE_WEAKENED', 'the headless live automator does not permit disabling decision-bound inventory or strict provider callback echoes');
  }
  return core.nativeActionCatalog.createNativeLegalActionProvider({
    ...options,
    requireRuntimeSkillInventory: true,
    requireDecisionBindingEcho: true
  });
}

/**
 * Preserve the headless entry API while delegating provider composition to
 * the shared browser/headless factory. No duplicate seven-gate provider is
 * maintained in this entry point.
 */
function createVeyraCurrentViewerNativeLegalActionProvider(options = {}) {
  if (options.requireRuntimeSkillInventory === false || options.requireDecisionBindingEcho === false) {
    fail('VEYRA_AUTOMATOR_LEGALITY_GATE_WEAKENED',
      'the headless live automator does not permit disabling decision-bound inventory or strict provider callback echoes');
  }
  return currentViewerNativeLegalActionProvider.createCurrentViewerNativeLegalActionProvider(options);
}

function createVeyraRuntimeSkillInventoryProvider(options = {}) {
  return gameClientState.createGameClientRuntimeSkillInventoryProvider(options);
}

/**
 * Bind the current viewer's explicit R244 Stun effect row to the native
 * combatant stunTurns clock before legal-action generation. The bridge is
 * intentionally limited to the current viewer; it does not infer opponent
 * private status. Missing/malformed effect state and disagreement with an
 * already populated native counter fail closed. It never consumes Stun: the
 * native owner-start scheduler remains responsible for the skip boundary.
 */
function createVeyraCurrentViewerStatusNativeLegalActionProvider(options = {}) {
  const nativeProvider = createVeyraCurrentViewerNativeLegalActionProvider(options);

  function bindViewerStunClock(roster, actorId, context = {}) {
    if (!Array.isArray(roster)) {
      fail('VEYRA_CURRENT_VIEWER_STUN_ROSTER_INVALID', 'native roster must be an array before current-viewer status binding');
    }
    const mappedActorId = context.gameClientActorId;
    if (String(mappedActorId ?? '') !== String(actorId)) {
      fail('GAME_CLIENT_ACTOR_MAPPING_MISMATCH', 'explicit client actor ID mapping does not match native actorId during Stun binding', {
        nativeActorId: String(actorId), mappedActorId: mappedActorId == null ? null : String(mappedActorId)
      });
    }
    const side = context.gameClientBattleSide;
    const normalized = gameClientState.normalizeGameClientBattleState(context.gameClientState, {
      myBattleSide: side,
      pageUserId: context.gameClientPageUserId,
      allyLayout: context.gameClientAllyLayout,
      enemyLayout: context.gameClientEnemyLayout,
      isSoloBattle: context.gameClientIsSoloBattle
    });
    if (normalized.decision.isViewerTurn !== true || normalized.me.alive !== true) {
      fail('GAME_CLIENT_VIEWER_NOT_CURRENT_ALIVE_ACTOR', 'viewer status can only be bound on the current living viewer turn');
    }
    const battleKey = context.gameClientActorBattleKey;
    if (String(battleKey ?? '') !== normalized.turn.key) {
      fail('GAME_CLIENT_BATTLE_KEY_MAPPING_MISMATCH', 'explicit battle-key mapping does not match the same-response turn.key during Stun binding', {
        mappedBattleKey: battleKey == null ? null : String(battleKey), turnKey: normalized.turn.key
      });
    }
    const viewerUnit = normalized.teams[side].find(unit => unit.key === normalized.turn.key);
    if (!viewerUnit) {
      fail('GAME_CLIENT_TURN_KEY_NOT_IN_TEAM_ROSTER', 'current viewer battle key is absent from its normalized team roster during Stun binding');
    }
    if (!Array.isArray(viewerUnit.effects)) {
      fail('VEYRA_CURRENT_VIEWER_STUN_STATE_UNAVAILABLE', 'current viewer effects must be an explicit array; absent effects are not treated as no Stun');
    }
    const stunRows = viewerUnit.effects.filter(effect => effect.key === 'stun');
    if (stunRows.length > 1) {
      fail('VEYRA_CURRENT_VIEWER_STUN_STATE_AMBIGUOUS', 'current viewer state contains multiple Stun effect rows', { count: stunRows.length });
    }
    let observedStunTurns = 0;
    if (stunRows.length === 1) {
      const effect = stunRows[0];
      if (effect.kind !== 'debuff' || typeof effect.turns !== 'number'
          || !Number.isFinite(effect.turns) || !Number.isInteger(effect.turns) || effect.turns < 0) {
        fail('VEYRA_CURRENT_VIEWER_STUN_STATE_MALFORMED', 'the exact Stun effect row must be a debuff with a finite nonnegative integer turns value', {
          kind: effect.kind, turns: effect.turns
        });
      }
      observedStunTurns = effect.turns;
    }
    const actorMatches = roster.filter(unit => String(unit && unit.id) === String(actorId));
    if (actorMatches.length !== 1) {
      fail('VEYRA_CURRENT_VIEWER_STUN_ACTOR_NOT_UNIQUE', 'native roster must contain exactly one actor matching the explicit viewer actor ID', {
        actorId: String(actorId), matches: actorMatches.length
      });
    }
    const actor = actorMatches[0];
    if (String(actor.side) !== String(side)) {
      fail('VEYRA_CURRENT_VIEWER_STUN_SIDE_MISMATCH', 'native actor side does not match the page-mapped viewer side', {
        actorSide: actor.side, viewerSide: side
      });
    }
    if (Object.prototype.hasOwnProperty.call(actor, 'stunTurns')
        && actor.stunTurns !== observedStunTurns) {
      fail('VEYRA_CURRENT_VIEWER_STUN_SNAPSHOT_MISMATCH', 'native stunTurns disagrees with the exact current-viewer Stun effect row; refusing to overwrite either state', {
        nativeStunTurns: actor.stunTurns, observedStunTurns
      });
    }
    const boundRoster = roster.slice();
    boundRoster[roster.indexOf(actor)] = { ...actor, stunTurns: observedStunTurns };
    return boundRoster;
  }

  function provider(roster, actorId, context = {}) {
    return nativeProvider(bindViewerStunClock(roster, actorId, context), actorId, context);
  }
  provider.forValueObservation = function forValueObservation(roster, actorId, side, context = {}, skillNames = []) {
    return nativeProvider.forValueObservation(
      bindViewerStunClock(roster, actorId, context), actorId, side, context, skillNames
    );
  };
  Object.defineProperties(provider, {
    providerId: { value: 'veyra-r343-current-viewer-me-skills-and-stun-v1', enumerable: true },
    statusEvidence: { value: 'same-response R244 current-viewer effects[].key=stun/kind=debuff/turns mapped to native stunTurns; owner-start consumption remains scheduler-owned', enumerable: true }
  });
  return provider;
}

/**
 * Extend the R244 current-viewer bridge only for three exact scalar clocks:
 * `stun` -> stunTurns, `poison` -> poisonTurns, and
 * `oathshield_cooldown` -> oathShieldCooldown. The latter is the passive
 * owner-turn cooldown, not an active-skill cooldown. No effect `value` text,
 * source-owned shield layer, Bleed stack, Burn penalty or Frostfire amount is
 * inferred. The same-response display row is authoritative for these counters;
 * a conflicting nonzero native value fails closed, while makeCombatant's
 * default zero may be replaced by the observed counter.
 */
function createVeyraCurrentViewerStateClockNativeLegalActionProvider(options = {}) {
  const nativeProvider = createVeyraCurrentViewerNativeLegalActionProvider(options);
  const mappings = Object.freeze([
    { key: 'stun', kind: 'debuff', field: 'stunTurns', name: 'Stun' },
    { key: 'poison', kind: 'debuff', field: 'poisonTurns', name: 'Poison' },
    { key: 'oathshield_cooldown', kind: 'cooldown', field: 'oathShieldCooldown', name: 'Oathshield passive cooldown' },
    { key: 'taunt', kind: 'buff', field: 'tauntTurnsRemaining', name: 'Taunt aura' }
  ]);

  function bindViewerClocks(roster, actorId, context = {}) {
    if (!Array.isArray(roster)) fail('VEYRA_CURRENT_VIEWER_CLOCK_ROSTER_INVALID', 'native roster must be an array before current-viewer clock binding');
    if (String(context.gameClientActorId ?? '') !== String(actorId)) {
      fail('GAME_CLIENT_ACTOR_MAPPING_MISMATCH', 'explicit client actor ID mapping does not match native actorId during current-viewer clock binding');
    }
    const side = context.gameClientBattleSide;
    const normalized = gameClientState.normalizeGameClientBattleState(context.gameClientState, {
      myBattleSide: side,
      pageUserId: context.gameClientPageUserId,
      allyLayout: context.gameClientAllyLayout,
      enemyLayout: context.gameClientEnemyLayout,
      isSoloBattle: context.gameClientIsSoloBattle
    });
    if (normalized.decision.isViewerTurn !== true || normalized.me.alive !== true) {
      fail('GAME_CLIENT_VIEWER_NOT_CURRENT_ALIVE_ACTOR', 'state clocks can only bind to the current living viewer turn');
    }
    if (String(context.gameClientActorBattleKey ?? '') !== normalized.turn.key) {
      fail('GAME_CLIENT_BATTLE_KEY_MAPPING_MISMATCH', 'explicit current-viewer battle-key mapping does not match same-response turn.key');
    }
    const viewerUnit = normalized.teams[side].find(unit => unit.key === normalized.turn.key);
    if (!viewerUnit) fail('GAME_CLIENT_TURN_KEY_NOT_IN_TEAM_ROSTER', 'current viewer battle key is absent from normalized same-side roster');
    if (!Array.isArray(viewerUnit.effects)) {
      fail('VEYRA_CURRENT_VIEWER_CLOCK_STATE_UNAVAILABLE', 'current viewer effects must be an explicit array; missing status rows cannot be treated as zero');
    }
    const desired = {};
    for (const mapping of mappings) {
      const rows = viewerUnit.effects.filter(effect => effect.key === mapping.key);
      if (rows.length > 1) fail('VEYRA_CURRENT_VIEWER_CLOCK_STATE_AMBIGUOUS', `multiple ${mapping.name} rows cannot map to one native counter`, { key: mapping.key, count: rows.length });
      let turns = 0;
      if (rows.length === 1) {
        const row = rows[0];
        if (row.kind !== mapping.kind || typeof row.turns !== 'number' || !Number.isFinite(row.turns)
            || !Number.isInteger(row.turns) || row.turns < 0) {
          fail('VEYRA_CURRENT_VIEWER_CLOCK_STATE_MALFORMED', `${mapping.name} requires kind=${mapping.kind} and a finite nonnegative integer turns value`, {
            key: mapping.key, kind: row.kind, turns: row.turns
          });
        }
        turns = row.turns;
      }
      desired[mapping.field] = turns;
    }
    const matches = roster.map((unit, index) => ({ unit, index })).filter(row => String(row.unit?.id) === String(actorId));
    if (matches.length !== 1) fail('VEYRA_CURRENT_VIEWER_CLOCK_ACTOR_NOT_UNIQUE', 'native roster must contain exactly one actor matching the explicit current-viewer actor ID', { actorId: String(actorId), matches: matches.length });
    const { unit: actor, index } = matches[0];
    if (String(actor.side) !== String(side)) fail('VEYRA_CURRENT_VIEWER_CLOCK_SIDE_MISMATCH', 'native actor side does not match page-mapped viewer side', { actorSide: actor.side, viewerSide: side });
    for (const [field, value] of Object.entries(desired)) {
      if (Object.prototype.hasOwnProperty.call(actor, field)
          && actor[field] !== value && actor[field] !== 0) {
        fail('VEYRA_CURRENT_VIEWER_CLOCK_SNAPSHOT_MISMATCH', `nonzero native ${field} conflicts with the exact current response`, {
          field, nativeValue: actor[field], observedValue: value
        });
      }
    }
    const boundRoster = roster.slice();
    // The current UI exposes the Taunt aura duration but not its producing skill
    // or its just-applied/fresh marker. At a decision boundary the observed
    // duration is already active, so it expires at the next caster owner-end.
    if (Object.hasOwn(desired, 'tauntTurnsRemaining')) {
      desired.tauntSkipNextOwnerEnd = false;
      desired.tauntSource = desired.tauntTurnsRemaining > 0 ? 'Observed' : null;
    }
    // Only canonical native counters enter the combatant state. Keep provenance
    // on the provider descriptor, not in the state object (which is hashed).
    boundRoster[index] = { ...actor, ...desired };
    return boundRoster;
  }

  function provider(roster, actorId, context = {}) {
    return nativeProvider(bindViewerClocks(roster, actorId, context), actorId, context);
  }
  provider.forValueObservation = function forValueObservation(roster, actorId, side, context = {}, skillNames = []) {
    return nativeProvider.forValueObservation(bindViewerClocks(roster, actorId, context), actorId, side, context, skillNames);
  };
  Object.defineProperties(provider, {
    providerId: { value: 'veyra-r384-current-viewer-four-clock-bridge-v1', enumerable: true },
    stateClockFields: { value: Object.freeze(['stunTurns', 'poisonTurns', 'oathShieldCooldown', 'tauntTurnsRemaining']), enumerable: true },
    stateClockEvidence: { value: 'same-response R244 current-viewer effects rows only; Poison turns is a partial timer; Oathshield cooldown is a passive owner-turn cooldown; Taunt is a caster-owned buff clock; no active-skill cooldown/charge authority', enumerable: true }
  });
  return provider;
}

/**
 * Add only current-viewer decision-state fields that R244 reads from the same
 * pvp_battle_state response. This is an integrity bridge, not a root generator:
 * the caller's native combatant must already agree with the observed snapshot.
 * The source's aggregate shield is deliberately excluded because it is not a
 * source-owned shield ledger. Attack/defense/equipment/pet/crit stats are also
 * excluded unless a separate exact runtime contract supplies them.
 */
function createVeyraCurrentViewerRuntimeStateNativeLegalActionProvider(options = {}) {
  const statusClockProvider = createVeyraCurrentViewerStateClockNativeLegalActionProvider(options);

  // R350 binds the current server-returned skill inventory to the full live
  // roster. It must not use page-visible-card layout or button-enabled state
  // as action legality; canonical Engine rules determine eligible targets.
  // R350 now binds current server-returned me.skills to the complete live roster.
  // Browser layout and button-disabled fields are preserved as diagnostics only.
  function resolveR350ClientCandidates(roster, actorId, context = {}) {
    if (!Array.isArray(roster)) fail('VEYRA_R350_ROSTER_INVALID', 'native roster must be an array before runtime skill/roster binding');
    if (!context.gameClientState || !context.gameClientBattleSide
        || context.gameClientPageUserId == null) {
      fail('VEYRA_R350_CLIENT_CONTEXT_MISSING', 'the exact live state, account and side context are required; page layout is diagnostic only');
    }
    const normalized = gameClientState.normalizeGameClientBattleState(context.gameClientState, {
      myBattleSide: context.gameClientBattleSide,
      pageUserId: context.gameClientPageUserId,
      allyLayout: context.gameClientAllyLayout,
      enemyLayout: context.gameClientEnemyLayout,
      isSoloBattle: context.gameClientIsSoloBattle
    });
    if (normalized.decision.canSubmitServerRequest !== true
        || String(normalized.turn.key) !== String(actorId)
        || String(context.gameClientActorBattleKey ?? '') !== normalized.turn.key
        || String(context.gameClientActorId ?? '') !== String(actorId)) {
      fail('VEYRA_R350_RUNTIME_DECISION_BINDING_MISMATCH', 'runtime skill inventory must belong to the exact current living account actor and native actor');
    }

    const skillsByName = new Map();
    const skillsById = new Map();
    for (const skill of normalized.me.skills) {
      if (skillsByName.has(skill.name) || skillsById.has(skill.id)) {
        fail('VEYRA_R350_RUNTIME_SKILL_IDENTITY_AMBIGUOUS', 'server-returned me.skills must have unique skill names and IDs for the current actor', {
          skillName: skill.name, skillId: skill.id
        });
      }
      skillsByName.set(skill.name, skill);
      skillsById.set(skill.id, skill);
    }

    const liveRows = [...normalized.teams.ally, ...normalized.teams.enemy];
    const liveByKey = new Map(liveRows.map(row => [String(row.key), row]));
    if (liveByKey.size !== liveRows.length) {
      fail('VEYRA_R350_RUNTIME_ROSTER_DUPLICATE', 'server-returned battle roster contains duplicate battle keys');
    }
    const rosterById = new Map();
    for (const unit of roster) {
      const id = String(unit?.id ?? '');
      const live = liveByKey.get(id);
      if (!id || rosterById.has(id) || !live || String(unit.side) !== String(live.side)
          || unit.alive !== live.alive || Number(unit.hp) !== Number(live.hp)) {
        fail('VEYRA_R350_RUNTIME_ROSTER_MISMATCH', 'native roster is not the same-response server state roster', { unitId: id });
      }
      rosterById.set(id, unit);
    }
    if (rosterById.size !== liveByKey.size || [...liveByKey.keys()].some(id => !rosterById.has(id))) {
      fail('VEYRA_R350_RUNTIME_ROSTER_INCOMPLETE', 'native roster must account for every server-returned combatant exactly once');
    }

    const actor = rosterById.get(String(actorId));
    if (!actor || String(actor.side) !== normalized.turn.side || actor.alive !== true || !(Number(actor.hp) > 0)) {
      fail('VEYRA_R350_NATIVE_ACTOR_INVALID', 'native actor must equal the current living server-returned turn owner');
    }

    const candidatesBySkill = new Map();
    for (const skill of normalized.me.skills) {
      let eligible = [];
      if (skill.targetType === 'self') {
        eligible = [actor];
      } else if (skill.targetType === 'enemy') {
        eligible = roster.filter(unit => String(unit.side) !== String(actor.side)
          && unit.slotVacant !== true && unit.alive === true && Number(unit.hp) > 0);
      } else if (skill.targetType === 'ally_alive') {
        eligible = roster.filter(unit => String(unit.side) === String(actor.side)
          && unit.slotVacant !== true && unit.alive === true && Number(unit.hp) > 0);
      } else if (skill.targetType === 'ally_dead') {
        eligible = roster.filter(unit => String(unit.side) === String(actor.side)
          && unit.slotVacant !== true && unit.alive === false && Number(unit.hp) === 0);
      } else {
        continue;
      }
      for (const target of eligible) {
        const targetKey = skill.targetType === 'self' ? '' : String(target.id);
        const key = `${String(skill.id)}\u0000${targetKey}`;
        if (candidatesBySkill.has(key)) {
          fail('VEYRA_R350_RUNTIME_CANDIDATE_DUPLICATE', 'runtime inventory/roster derivation produced a duplicate skill/target candidate', {
            skillId: skill.id, targetKey
          });
        }
        candidatesBySkill.set(key, {
          skillId: String(skill.id), skillName: skill.name,
          targetType: skill.targetType, targetKey,
          enabled: true, disableReasons: [],
          targetSelectionPath: skill.targetType === 'self' ? 'self-rule' : 'complete-server-roster-rule'
        });
      }
    }
    return { normalized, skillsByName, skillsById, candidatesBySkill, actorId: String(actorId), rosterById };
  }

  function resolveR350ActionTarget(action, skill, actorId) {
    const targetIds = action.targetIds == null ? [] : action.targetIds;
    if (!Array.isArray(targetIds)) return { ok: false, reason: 'malformed_target_ids' };
    if (targetIds.length > 1) return { ok: false, reason: 'multi_target_not_representable_by_target_key' };
    if (action.targetId != null && targetIds.length) return { ok: false, reason: 'ambiguous_target_id_and_target_ids' };
    if (Number(action.targetCount ?? (action.targetId != null || targetIds.length ? 1 : 0)) > 1) {
      return { ok: false, reason: 'multi_recipient_action_not_representable_by_target_key' };
    }
    // Aegis carries a protection-recipient set in addition to its ordinary
    // target. The known page transport has only one target_key, so do not
    // pretend the complete action can be serialized by selecting one ID.
    if (skill.name === 'Aegis Intervention') {
      return { ok: false, reason: 'aegis_recipient_envelope_not_representable_by_target_key' };
    }
    const targetId = action.targetId != null ? String(action.targetId) : (targetIds.length ? String(targetIds[0]) : null);
    if (skill.targetType === 'self') {
      if (targetId != null && targetId !== String(actorId)) {
        return { ok: false, reason: 'self_action_has_non_actor_target' };
      }
      return { ok: true, targetKey: '' };
    }
    if (targetId == null || !targetId.trim()) return { ok: false, reason: 'target_required_but_absent' };
    return { ok: true, targetKey: targetId };
  }

  function updateR350Coverage(coverage, allowedTargetKeys, actorId) {
    if (!coverage || !Array.isArray(coverage.evaluatedUnitIds)
        || !Array.isArray(coverage.eligibleUnitIds) || !Array.isArray(coverage.excludedUnits)) {
      fail('VEYRA_R350_TARGET_COVERAGE_MISSING', 'native target coverage must be explicit before applying the client target subset');
    }
    const allowed = new Set(allowedTargetKeys.map(String));
    const eligibleUnitIds = coverage.eligibleUnitIds.map(String).filter(id => allowed.has(id));
    const eligibleSet = new Set(eligibleUnitIds);
    const excludedUnits = structuredClone(coverage.excludedUnits);
    const priorExcluded = new Set(excludedUnits.map(row => String(row?.unitId ?? '')));
    for (const id of coverage.eligibleUnitIds.map(String)) {
      if (!eligibleSet.has(id) && !priorExcluded.has(id)) {
        excludedUnits.push({
          unitId: id,
          reason: 'not_eligible_under_runtime_skill_target_rule_and_full_roster_state',
          evidence: 'same-response server me.skills descriptor plus complete combatant roster'
        });
      }
    }
    return { ...structuredClone(coverage), eligibleUnitIds, excludedUnits };
  }

  function applyR350ClientIntersection(actions, roster, actorId, context, metadata, projection = false) {
    const binding = resolveR350ClientCandidates(roster, actorId, context);
    const original = Array.isArray(actions) ? actions : [];
    const originalCounts = new Map();
    const retainedCounts = new Map();
    const retainedTargetKeys = new Map();
    const removedReasons = new Map();
    const filtered = [];
    for (const action of original) {
      const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
      const skill = binding.skillsByName.get(String(skillName ?? ''));
      if (!skill) {
        fail('VEYRA_R350_NATIVE_SKILL_NOT_IN_R244_INVENTORY', 'native candidate skill is not present exactly once in the current viewer me.skills inventory', {
          skillName: skillName ?? null
        });
      }
      originalCounts.set(skill.name, (originalCounts.get(skill.name) || 0) + 1);
      const target = resolveR350ActionTarget(action, skill, actorId);
      const candidate = target.ok
        ? binding.candidatesBySkill.get(`${skill.id}\u0000${target.targetKey}`)
        : null;
      const retain = Boolean(candidate && candidate.enabled && candidate.targetType === skill.targetType);
      if (!retain) {
        const reason = !target.ok ? target.reason
          : !candidate ? 'target_not_in_server_skill_inventory_and_rule_derived_roster_domain'
            : 'runtime_skill_roster_candidate_identity_mismatch';
        if (!removedReasons.has(skill.name)) removedReasons.set(skill.name, []);
        removedReasons.get(skill.name).push({ targetKey: target.ok ? target.targetKey : null, reason });
        continue;
      }
      filtered.push(action);
      retainedCounts.set(skill.name, (retainedCounts.get(skill.name) || 0) + 1);
      if (!retainedTargetKeys.has(skill.name)) retainedTargetKeys.set(skill.name, new Set());
      if (skill.targetType === 'self') retainedTargetKeys.get(skill.name).add(String(actorId));
      else retainedTargetKeys.get(skill.name).add(String(target.targetKey));
    }
    const report = Array.isArray(metadata?.skillDispositionReport)
      ? structuredClone(metadata.skillDispositionReport) : null;
    if (!report) fail('VEYRA_R350_NATIVE_DISPOSITION_MISSING', 'native provider must expose its complete per-skill disposition report');
    const revisedReport = report.map(row => {
      const name = String(row.skillName);
      const before = originalCounts.get(name) || 0;
      const after = retainedCounts.get(name) || 0;
      if (!before) return row;
      if (!after) {
        return {
          ...row,
          status: 'excluded',
          reasonCode: 'runtime_skill_roster_binding_removed_all_native_candidates',
          reason: 'no native candidate matched the current server-returned skill inventory and rule-derived roster target domain',
          legalActionCount: 0,
          clientCandidateFilter: removedReasons.get(name) || []
        };
      }
      const targetCoverage = updateR350Coverage(
        row.targetCoverage,
        [...(retainedTargetKeys.get(name) || new Set())],
        actorId
      );
      return {
        ...row,
        status: after === before && row.status === 'legal_candidates' ? 'legal_candidates' : 'partial_candidates',
        reasonCode: after === before ? row.reasonCode : 'runtime_skill_roster_binding_pruned_native_candidates',
        reason: after === before ? row.reason : 'native candidates were checked against the current server-returned skill inventory and full roster target domain',
        legalActionCount: after,
        targetCoverage,
        clientCandidateFilter: removedReasons.get(name) || []
      };
    });
    const intersection = Object.freeze({
      schema: 'veyra.runtime_skill_roster_binding.r350.v1',
      source: 'same-response server pvp_battle_state.php me.skills plus complete teams roster',
      direction: 'rule_derived_roster_validation',
      runtimeSkillInventoryAuthenticated: true,
      actionAcceptanceAuthority: 'pvp_battle_action.php data.ok===true plus data.match',
      candidateCount: binding.candidatesBySkill.size,
      enabledCandidateCount: [...binding.candidatesBySkill.values()].filter(row => row.enabled).length,
      nativeActionCount: original.length,
      retainedActionCount: filtered.length,
      removedActionCount: original.length - filtered.length,
      multiTargetTransport: 'unsupported_actions_fail_closed',
      currentTurnKey: binding.normalized.turn.key,
      pageLayoutTargetsOnly: false,
      browserButtonStateUsedForLegality: false,
      completeServerRosterUsedForTargets: true
    });
    if (projection) {
      const evidence = Object.freeze({
        ...metadata,
        skillDispositionReport: Object.freeze(revisedReport.map(row => Object.freeze(row))),
        clientCandidateIntersection: intersection,
        actionCount: filtered.length,
        targetContract: 'native rules checked against server-returned current-actor me.skills and the complete same-response combatant roster; endpoint response confirms acceptance'
      });
      return Object.freeze({
        actorId: String(actorId),
        complete: metadata.completeActionSet === true,
        evidence,
        legalActions: Object.freeze(filtered.map(row => Object.freeze(row))),
        actorKnownSkills: structuredClone(metadata.actorKnownSkills || [])
      });
    }
    const result = filtered;
    Object.defineProperty(result, '_nativeDecisionMetadata', {
      enumerable: false, configurable: false, writable: false,
      value: Object.freeze({
        ...metadata,
        skillDispositionReport: Object.freeze(revisedReport.map(row => Object.freeze(row))),
        clientCandidateIntersection: intersection
      })
    });
    return result;
  }

  function bindViewerDecisionState(roster, actorId, context = {}) {
    if (!Array.isArray(roster)) fail('VEYRA_CURRENT_VIEWER_STATE_ROSTER_INVALID', 'native roster must be an array before current-viewer decision-state binding');
    if (String(context.gameClientActorId ?? '') !== String(actorId)) {
      fail('GAME_CLIENT_ACTOR_MAPPING_MISMATCH', 'explicit client actor mapping does not match native actorId during decision-state binding');
    }
    const side = context.gameClientBattleSide;
    const normalized = gameClientState.normalizeGameClientBattleState(context.gameClientState, {
      myBattleSide: side,
      pageUserId: context.gameClientPageUserId,
      allyLayout: context.gameClientAllyLayout,
      enemyLayout: context.gameClientEnemyLayout,
      isSoloBattle: context.gameClientIsSoloBattle
    });
    if (normalized.decision.isViewerTurn !== true || normalized.me.alive !== true) {
      fail('GAME_CLIENT_VIEWER_NOT_CURRENT_ALIVE_ACTOR', 'runtime decision state can only bind to the current living viewer turn');
    }
    if (String(context.gameClientActorUserId ?? '') !== normalized.me.userId
        || String(context.gameClientActorBattleKey ?? '') !== normalized.turn.key) {
      fail('GAME_CLIENT_DECISION_STATE_IDENTITY_MISMATCH', 'explicit user and battle-key mappings must match the same-response current viewer');
    }
    const viewerUnit = normalized.teams[side].find(unit => unit.key === normalized.turn.key);
    if (!viewerUnit) fail('GAME_CLIENT_TURN_KEY_NOT_IN_TEAM_ROSTER', 'same-response turn.key is not present in the viewer-side roster');
    if (viewerUnit.hp == null || viewerUnit.hpMax == null || typeof viewerUnit.alive !== 'boolean'
        || !viewerUnit.role || viewerUnit.tokens == null && normalized.me.tokens == null) {
      fail('VEYRA_CURRENT_VIEWER_RUNTIME_STATE_INCOMPLETE', 'current viewer HP, max HP, alive, role and token balance must be explicitly available');
    }
    if (viewerUnit.hp > viewerUnit.hpMax) {
      fail('VEYRA_CURRENT_VIEWER_RUNTIME_STATE_INVALID', 'current HP cannot exceed max HP', { hp: viewerUnit.hp, maxHP: viewerUnit.hpMax });
    }
    const tokenSources = [viewerUnit.tokens, normalized.me.tokens].filter(value => value != null);
    if (tokenSources.some(value => value !== tokenSources[0])) {
      fail('VEYRA_CURRENT_VIEWER_RUNTIME_STATE_CONFLICT', 'team-row tokens and me.tokens disagree within the same response', { values: tokenSources });
    }
    const tokens = tokenSources[0];
    const resourceSources = [
      { resource: viewerUnit.advancedResource, max: viewerUnit.advancedResourceMax, name: viewerUnit.advancedResourceName, source: 'team' },
      { resource: normalized.me.advancedResource, max: normalized.me.advancedResourceMax, name: normalized.me.advancedResourceName, source: 'me' }
    ].filter(row => row.resource != null || row.max != null || row.name != null);
    let resourceFields = {};
    if (resourceSources.length) {
      for (const row of resourceSources) {
        if (row.resource == null || row.max == null || !row.name) {
          fail('VEYRA_CURRENT_VIEWER_RESOURCE_STATE_INCOMPLETE', 'advanced resource current/max/name must be supplied as a complete tuple', { source: row.source, row });
        }
      }
      const first = resourceSources[0];
      if (resourceSources.some(row => row.resource !== first.resource || row.max !== first.max || row.name !== first.name)) {
        fail('VEYRA_CURRENT_VIEWER_RESOURCE_STATE_CONFLICT', 'team-row and me advanced-resource tuples disagree within the same response');
      }
      resourceFields = { resource: first.resource, resourceMax: first.max, advancedResourceName: first.name };
    }
    const observed = {
      hp: viewerUnit.hp,
      maxHP: viewerUnit.hpMax,
      alive: viewerUnit.alive,
      role: viewerUnit.role,
      tokens,
      ...resourceFields,
      ...(viewerUnit.advancedClassName != null ? { advancedClassName: viewerUnit.advancedClassName } : {})
    };
    const matches = roster.map((unit, index) => ({ unit, index })).filter(row => String(row.unit?.id) === String(actorId));
    if (matches.length !== 1) fail('VEYRA_CURRENT_VIEWER_STATE_ACTOR_NOT_UNIQUE', 'native roster must contain exactly one actor matching the current viewer actor ID', { actorId: String(actorId), matches: matches.length });
    const { unit: actor, index } = matches[0];
    if (String(actor.side) !== String(side)) fail('VEYRA_CURRENT_VIEWER_STATE_SIDE_MISMATCH', 'native actor side does not match current viewer side');
    for (const [field, value] of Object.entries(observed)) {
      if (Object.prototype.hasOwnProperty.call(actor, field) && actor[field] !== value) {
        fail('VEYRA_CURRENT_VIEWER_STATE_SNAPSHOT_MISMATCH', `native ${field} conflicts with the exact current response; refusing to overwrite either state`, {
          field, nativeValue: actor[field], observedValue: value
        });
      }
    }
    const boundRoster = roster.slice();
    boundRoster[index] = { ...actor, ...observed };
    return boundRoster;
  }

  function provider(roster, actorId, context = {}) {
    const boundRoster = bindViewerDecisionState(roster, actorId, context);
    const nativeActions = statusClockProvider(boundRoster, actorId, context);
    return applyR350ClientIntersection(nativeActions, boundRoster, actorId, context,
      nativeActions._nativeDecisionMetadata, false);
  }
  provider.forValueObservation = function forValueObservation(roster, actorId, side, context = {}, skillNames = []) {
    const boundRoster = bindViewerDecisionState(roster, actorId, context);
    const observation = statusClockProvider.forValueObservation(boundRoster, actorId, side, context, skillNames);
    return applyR350ClientIntersection(observation.legalActions, boundRoster, actorId, context, {
      ...observation.evidence,
      completeActionSet: observation.complete,
      actorKnownSkills: observation.actorKnownSkills
    }, true);
  };
  Object.defineProperties(provider, {
    providerId: { value: 'veyra-r345-current-viewer-runtime-decision-state-v1', enumerable: true },
    runtimeStateFields: { value: Object.freeze(['hp', 'maxHP', 'alive', 'role', 'advancedClassName', 'tokens', 'resource', 'resourceMax', 'advancedResourceName']), enumerable: true },
    excludedFields: { value: Object.freeze(['aggregateShield', 'attackCore', 'attackEquipment', 'petAttackContribution', 'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'critChance', 'retaliationCritChance', 'evadeChance']), enumerable: true },
    runtimeStateEvidence: { value: 'same-response R244 current viewer teams roster + me fields; strict equality against supplied native actor; aggregate shield excluded; attack/defense/equipment/pet/crit inputs remain unknown; client fields do not authenticate server legal-action gates', enumerable: true }
  });
  return provider;
}

/**
 * Construct the real polling/submission agent with the R345 current-viewer
 * runtime-state + status-clock + R244 own-skill legal-action provider already
 * wired. The caller still supplies the complete native roster/ID bridge and
 * evidence-bearing availability, target and action-envelope callbacks. This
 * factory does not certify those callbacks as server authority and does not
 * synthesize missing combat stats or opponent-private skill inventories.
 */
function createVeyraCurrentViewerRuntimeHeadlessAutomator(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('options must be an object');
  }
  if (Object.prototype.hasOwnProperty.call(options, 'legalActionsProvider')) {
    fail('VEYRA_CURRENT_VIEWER_AUTOMATOR_PROVIDER_OVERRIDE',
      'the current-viewer automator owns its legalActionsProvider; configure nativeLegalActionOptions instead');
  }
  const { nativeLegalActionOptions, ...agentOptions } = options;
  if (!nativeLegalActionOptions || typeof nativeLegalActionOptions !== 'object' || Array.isArray(nativeLegalActionOptions)) {
    throw new TypeError('nativeLegalActionOptions must provide the evidence-bearing seven-gate, target and action-envelope callbacks');
  }
  const legalActionsProvider = createVeyraCurrentViewerRuntimeStateNativeLegalActionProvider(nativeLegalActionOptions);
  const agent = createVeyraHeadlessAutomator({ ...agentOptions, legalActionsProvider });
  return Object.freeze({
    product: 'headless_pvp_automator',
    mode: 'r244_current_viewer_native_provider',
    provider: Object.freeze({
      id: legalActionsProvider.providerId,
      runtimeStateFields: legalActionsProvider.runtimeStateFields,
      excludedFields: legalActionsProvider.excludedFields,
      runtimeStateEvidence: legalActionsProvider.runtimeStateEvidence,
      stateClockFields: Object.freeze(['stunTurns', 'poisonTurns', 'oathShieldCooldown', 'tauntTurnsRemaining']),
      stateClockEvidence: 'R384 same-response current-viewer effects rows; Poison turns is partial; Oathshield cooldown is passive, not active-skill cooldown; Taunt is caster-owned buff state'
    }),
    qualification: Object.freeze({
      status: 'research_candidate_only',
      currentViewerStateBinding: 'same_response_client_fields_strictly_checked',
      ownSkillInventory: 'current_viewer_me_skills_only',
      backendLegalActionParity: 'not_authenticated',
      opponentPrivateSkillInventory: 'not_available',
      combatStats: 'partial_unknown_fields_fail_closed',
      automaticRootConstruction: false,
      productionQualified: false
    }),
    agent,
    start: () => agent.start(),
    stop: () => agent.stop(),
    tickNow: () => agent.tickNow(),
    retryCurrentTurn: () => agent.retryCurrentTurn(),
    getStatus: () => agent.getStatus()
  });
}

module.exports = Object.freeze({
  ...core,
  version: VERSION,
  product: 'headless_pvp_automator',
  createVeyraHeadlessAutomator,
  createVeyraNativeLegalActionProvider,
  createVeyraCurrentViewerNativeLegalActionProvider,
  createVeyraOfflineSelfPlayNativeLegalActionProviderR501,
  inspectVeyraOfflineSelfPlayActionDomainMatrixR509,
  createVeyraOfflineSelfPlayDecisionRootReceiptR511,
  createVeyraOfflineSelfPlaySyntheticRootClusterReceiptR512,
  auditVeyraOfflineSelfPlayLegalActionSiblingsR514,
  createVeyraOfflineSelfPlayNativeLegalActionProviderR503: createVeyraOfflineSelfPlayNativeLegalActionProviderR501,
  createVeyraOfflineSelfPlayNativeLegalActionProviderR504: createVeyraOfflineSelfPlayNativeLegalActionProviderR501,
  createVeyraOfflineSelfPlayTargetTypeManifestR501,
  createVeyraReviveOnlyActionEnvelopeProvider: currentViewerActionEnvelope.createReviveOnlyActionEnvelopeProvider,
  createVeyraSupportActionEnvelopeProvider: currentViewerActionEnvelope.createSupportActionEnvelopeProvider,
  createVeyraCurrentViewerActionEnvelopeProvider: currentViewerActionEnvelope.createCurrentViewerActionEnvelopeProvider,
  inspectCurrentViewerActionEnvelopeCoverage: currentViewerActionEnvelope.inspectActionEnvelopeCoverage,
  createVeyraCurrentViewerStatusNativeLegalActionProvider,
  createVeyraCurrentViewerStateClockNativeLegalActionProvider,
  createVeyraCurrentViewerRuntimeStateNativeLegalActionProvider,
  createVeyraCurrentViewerRuntimeHeadlessAutomator,
  createVeyraRuntimeSkillInventoryProvider,
  createGameClientActionTransport: gameClientActionTransport.createGameClientActionTransport,
  createGameClientAutoPlayer: gameClientActionTransport.createGameClientAutoPlayer,
  runGameClientEngineTurn: gameClientActionTransport.runGameClientEngineTurn,
  productionSubmissionStatus: gameClientActionTransport.PRODUCTION_SUBMISSION_RELEASE_LOCK,
  createGameClientRuntimeSkillInventoryProvider: gameClientState.createGameClientRuntimeSkillInventoryProvider,
  normalizeGameClientBattleState: gameClientState.normalizeGameClientBattleState,
  createVeyraCurrentViewerAvailabilityEvidenceProviderR385: core.nativeAvailabilityAdapterR385.createCurrentViewerAvailabilityEvidenceProviderR385,
  defaults: Object.freeze({ pollIntervalMs: 650, journalLimit: DEFAULT_JOURNAL_LIMIT })
});

