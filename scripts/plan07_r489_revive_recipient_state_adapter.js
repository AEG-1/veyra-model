'use strict';

const { sha256Hex } = require('../src/core/sha256.js');

const PROJECTION_SCHEMA = 'veyra.current_viewer_r244_revive_recipient_projection.r423.v1';
const COVERAGE_SCHEMA = 'veyra.r489.revive_recipient_state_coverage.v2';
const HASH = /^[a-f0-9]{64}$/;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

/**
 * Convert only a complete R423 same-response recipient projection into the
 * R489 v2 recipientStateCoverage envelope. This helper does not create
 * candidate rows, accept a receipt, or authorize Stage D.
 *
 * expectedSkillDescriptorSha256 must be the exact canonical
 * data/skill_book.json skills[skillName] digest from the locked R489 domain.
 */
function buildR489ReviveRecipientStateCoverage(projection, {
  expectedSkillDescriptorSha256
} = {}) {
  const invalid = message => fail(
    'R489_REVIVE_RECIPIENT_PROJECTION_INVALID',
    message || 'R489 Revive recipient coverage requires an exact, complete R423 projection'
  );
  if (!projection || typeof projection !== 'object' || Array.isArray(projection)
      || projection.schema !== PROJECTION_SCHEMA) {
    invalid('R489 Revive coverage requires the maintained R423 recipient projection schema');
  }
  if (projection.completeness !== 'complete'
      || !Array.isArray(projection.unresolvedFields)
      || projection.unresolvedFields.length !== 0) {
    invalid('R489 Revive coverage cannot promote absent, null, malformed or incomplete recipient source fields');
  }
  if (!HASH.test(expectedSkillDescriptorSha256 || '')
      || projection.descriptorBindingSha256 !== expectedSkillDescriptorSha256) {
    invalid('R489 Revive coverage must match the exact canonical class-skill descriptor digest');
  }
  if (!HASH.test(projection.responseIdentitySha256 || '')
      || !HASH.test(projection.turnIdentitySha256 || '')
      || !HASH.test(projection.actorIdentitySha256 || '')
      || !['ally', 'enemy'].includes(projection.actorSide)
      || projection.actorSideSourcePath !== 'turn.side'
      || projection.targetSide !== projection.actorSide
      || projection.targetSideSourcePath !== 'teams.' + projection.targetSide + '.players_by_num') {
    invalid('R489 Revive coverage must bind the same response, turn, actor and same-side roster partition');
  }
  if (!Array.isArray(projection.recipients) || projection.recipients.length === 0
      || projection.targetCount !== projection.recipients.length) {
    invalid('R489 Revive coverage requires the complete nonempty same-side recipient set');
  }

  const keys = new Set();
  const rows = [];
  const allowedStates = {
    hpSourceState: new Set(['number_zero', 'number_positive']),
    aliveSourceState: new Set(['boolean_true', 'boolean_false']),
    maxHpSourceState: new Set(['number_positive']),
    shieldSourceState: new Set(['number_zero', 'number_positive'])
  };
  for (const recipient of projection.recipients) {
    if (!recipient || typeof recipient !== 'object' || Array.isArray(recipient)
        || !HASH.test(recipient.targetKey || '')
        || keys.has(recipient.targetKey)
        || recipient.targetSide !== projection.actorSide
        || recipient.targetSideSourcePath !== projection.targetSideSourcePath
        || recipient.sameSideAsActor !== true) {
      invalid('R489 Revive coverage rejects duplicate or cross-side recipient identities');
    }
    keys.add(recipient.targetKey);
    for (const [field, allowed] of Object.entries(allowedStates)) {
      if (typeof recipient[field] !== 'string' || !allowed.has(recipient[field])) {
        invalid('R489 Revive coverage rejects unsupported ' + field + ' source state');
      }
    }
    rows.push({
      targetKey: recipient.targetKey,
      hpSourceState: recipient.hpSourceState,
      aliveSourceState: recipient.aliveSourceState,
      maxHpSourceState: recipient.maxHpSourceState,
      shieldSourceState: recipient.shieldSourceState,
      descriptorBindingSha256: expectedSkillDescriptorSha256,
      responseIdentitySha256: projection.responseIdentitySha256,
      turnIdentitySha256: projection.turnIdentitySha256,
      actorIdentitySha256: projection.actorIdentitySha256,
      actorSide: projection.actorSide,
      actorSideSourcePath: projection.actorSideSourcePath,
      targetSide: recipient.targetSide,
      targetSideSourcePath: recipient.targetSideSourcePath,
      sameSideAsActor: recipient.sameSideAsActor
    });
  }

  rows.sort((a, b) => a.targetKey.localeCompare(b.targetKey));
  const recipientSetSha256 = sha256Hex(rows);
  return {
    schema: COVERAGE_SCHEMA,
    completeness: 'complete',
    descriptorBindingSha256: expectedSkillDescriptorSha256,
    responseIdentitySha256: projection.responseIdentitySha256,
    turnIdentitySha256: projection.turnIdentitySha256,
    actorIdentitySha256: projection.actorIdentitySha256,
    actorSide: projection.actorSide,
    actorSideSourcePath: projection.actorSideSourcePath,
    targetCount: rows.length,
    recipientSetSha256,
    targets: rows.map(row => ({
      ...row,
      recipientBindingSha256: recipientSetSha256
    }))
  };
}

module.exports = Object.freeze({
  PROJECTION_SCHEMA,
  COVERAGE_SCHEMA,
  buildR489ReviveRecipientStateCoverage
});
