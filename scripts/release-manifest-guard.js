'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { validateCompletionClaims, verifyCompletionClaimReceipts } = require('./validate-completion-claims');

const REQUIRED_GATES = Object.freeze(['gateQ', 'gateP', 'gateD', 'gateE']);

const GATE_DEPENDENCIES = Object.freeze({
  // Gate Q consumes A, B Stage 1 and C evidence plus its own independently
  // receipted final-engine outcome claim.
  gateQ: Object.freeze({
    gates: Object.freeze([]),
    claims: Object.freeze([
      'policy_qualified',
      'synthetic_strength_qualified',
      'wpr_qualified',
      'final_engine_qualified'
    ])
  }),
  // production_ready is the independently receipted outcome of Gate P itself.
  gateP: Object.freeze({
    gates: Object.freeze(['gateQ']),
    claims: Object.freeze(['production_ready'])
  }),
  // Gate D is not closed at source admission alone: Stage 2 Elo must also finish.
  gateDAdmission: Object.freeze({
    gates: Object.freeze(['gateP']),
    claims: Object.freeze(['source_verified'])
  }),
  gateD: Object.freeze({
    gates: Object.freeze(['gateP', 'gateDAdmission']),
    claims: Object.freeze(['source_verified', 'strategic_move_elo_qualified'])
  }),
  // production_activated is Gate E's own independently receipted outcome claim.
  gateE: Object.freeze({
    gates: Object.freeze(['gateQ', 'gateP', 'gateD']),
    claims: Object.freeze(['production_activated'])
  })
});

const CLAIM_DEPENDENCIES = Object.freeze({
  // Q's own final-engine claim is valid only after each direct A/B Stage 1/C result.
  final_engine_qualified: Object.freeze({
    gates: Object.freeze([]),
    claims: Object.freeze([
      'policy_qualified',
      'synthetic_strength_qualified',
      'wpr_qualified'
    ])
  }),
  // P and E outcome claims cannot report PASS before their upstream gates.
  production_ready: Object.freeze({
    gates: Object.freeze(['gateQ']),
    claims: Object.freeze([])
  }),
  source_verified: Object.freeze({
    gates: Object.freeze(['gateP']),
    claims: Object.freeze([])
  }),
  strategic_move_elo_qualified: Object.freeze({
    gates: Object.freeze(['gateP', 'gateDAdmission']),
    claims: Object.freeze(['source_verified'])
  }),
  production_activated: Object.freeze({
    gates: Object.freeze(['gateQ', 'gateP', 'gateD']),
    claims: Object.freeze([])
  })
});

function planIdentityMatches({ manifest, registry, engineManifest, actualPlanSha256 }) {
  return manifest?.planSha256 === actualPlanSha256
    && registry?.planSha256 === actualPlanSha256
    && engineManifest?.plan?.sha256 === actualPlanSha256;
}

function hasAdmittedTier0Roots(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function collectGateDependencyBlockers(qualification = {}, completionClaims = {}) {
  const blockers = [];
  for (const [gate, dependencies] of Object.entries(GATE_DEPENDENCIES)) {
    if (qualification[gate] !== true) continue;

    for (const prerequisiteGate of dependencies.gates) {
      if (qualification[prerequisiteGate] !== true) {
        blockers.push(`gateDependencyMissing:${gate}:${prerequisiteGate}`);
      }
    }

    for (const claimName of dependencies.claims) {
      const claim = completionClaims?.[claimName];
      if (claim?.value !== true || claim?.status !== 'PASS') {
        blockers.push(`gateDependencyMissing:${gate}:${claimName}`);
      }
    }
  }

  for (const [claimName, dependencies] of Object.entries(CLAIM_DEPENDENCIES)) {
    const claim = completionClaims?.[claimName];
    if (claim?.value !== true || claim?.status !== 'PASS') continue;

    for (const prerequisiteGate of dependencies.gates) {
      if (qualification[prerequisiteGate] !== true) {
        blockers.push(`claimDependencyMissing:${claimName}:${prerequisiteGate}`);
      }
    }

    for (const prerequisiteClaim of dependencies.claims) {
      const prerequisite = completionClaims?.[prerequisiteClaim];
      if (prerequisite?.value !== true || prerequisite?.status !== 'PASS') {
        blockers.push(`claimDependencyMissing:${claimName}:${prerequisiteClaim}`);
      }
    }
  }
  return blockers;
}

function collectReleaseBlockers({
  manifest,
  registry,
  engineManifest,
  actualPlanSha256,
  rootDir
}) {
  const qualification = manifest?.qualification || {};
  const release = manifest?.release || {};
  const blockers = REQUIRED_GATES.filter(key => qualification[key] !== true);

  blockers.push(...validateCompletionClaims(manifest?.completionClaims, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest?.engine?.sha256
  }));
  blockers.push(...verifyCompletionClaimReceipts(manifest?.completionClaims, rootDir));
  blockers.push(...collectGateDependencyBlockers(qualification, manifest?.completionClaims));

  if (!planIdentityMatches({ manifest, registry, engineManifest, actualPlanSha256 })) {
    blockers.push('planIdentityMismatch');
  }
  if (!hasAdmittedTier0Roots(qualification.tier0RootsAdmitted)) {
    blockers.push('tier0RootsAdmitted');
  }
  if (release.userscriptBuildAuthorized !== true
      || release.activationAuthorized !== true
      || release.productionSubmissionEnabled !== true) {
    blockers.push('releaseAuthorization');
  }
  if (!fs.existsSync(path.join(rootDir, 'runtime/browser/host_adapter.js'))) {
    blockers.push('browserHostAdapter');
  }
  if (!fs.existsSync(path.join(rootDir, 'ui/src/panel.mjs'))) {
    blockers.push('uiModule');
  }

  return [...new Set(blockers)];
}

module.exports = {
  REQUIRED_GATES,
  GATE_DEPENDENCIES,
  CLAIM_DEPENDENCIES,
  planIdentityMatches,
  hasAdmittedTier0Roots,
  collectGateDependencyBlockers,
  collectReleaseBlockers
};
