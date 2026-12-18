'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const CaptureObservationAdapter = require('../research/capture/capture_observation_adapter.js');
const CaptureTickReconciler = require('../research/capture/capture_tick_reconciler.js');
const CaptureTurnCycleObserver = require('../research/capture/capture_turn_cycle_observer.js');

function manifest(matchId = '7001') {
  return {
    s: 'matches',
    d: {
      matchId,
      firstSeen: 100,
      logsComplete: true,
      roster: {
        'ally:1': { side: 'ally', slot: 1, name: 'Alpha', cls: 'Warrior', raw: {} },
        'ally:2': { side: 'ally', slot: 2, name: 'Bravo', cls: 'Mage', raw: {} },
        'enemy:1': { side: 'enemy', slot: 1, name: 'Enemy', cls: 'Rogue', raw: {} }
      }
    },
    _source: { archiveMember: 'fixture/matches.ndjson' }
  };
}

function rawSnapshot(kind, timestamp, lastLogId, tokens, matchId = '7001') {
  const allyPlayers = {
    '1': { key: 'ally:1', username: 'Alpha', hp: 100, tokens: tokens.alpha },
    '2': { key: 'ally:2', username: 'Bravo', hp: 100, tokens: tokens.bravo }
  };
  const enemyPlayers = {
    '1': { key: 'enemy:1', username: 'Enemy', hp: 100, tokens: 20 }
  };
  return {
    s: 'raw',
    d: {
      matchId,
      kind,
      t: timestamp,
      state: {
        match: { turn_no: kind === 'first' ? 1 : 2, ended: false },
        last_log_id: lastLogId,
        teams: {
          ally: { players_by_num: allyPlayers },
          enemy: { players_by_num: enemyPlayers }
        },
        new_logs: []
      }
    },
    _source: { archiveMember: 'fixture/raw.ndjson' }
  };
}

function turnSnapshot(turnNo, timestamp, tokens, matchId = '7001') {
  return {
    s: 'turns',
    d: {
      matchId,
      id: 'turn-' + turnNo,
      turnNo,
      t: timestamp,
      units: [
        { key: 'ally:1', side: 'ally', tok: tokens.alpha },
        { key: 'ally:2', side: 'ally', tok: tokens.bravo },
        { key: 'enemy:1', side: 'enemy', tok: 20 }
      ]
    },
    _source: { archiveMember: 'fixture/turns.ndjson' }
  };
}

function action(logId, actorKey, actorSide, skillName, cost, kind = 'attack') {
  const skill = { name: skillName };
  if (cost !== 'absent') skill.cost = cost;
  return {
    s: 'logs',
    d: {
      matchId: '7001',
      id: logId,
      t: 100 + logId * 50,
      kind,
      content: 'action observed',
      details: {
        kind,
        actor: { key: actorKey, side: actorSide },
        target: { key: 'enemy:1', side: 'enemy' },
        skill
      }
    },
    _source: { archiveMember: 'fixture/logs.ndjson' }
  };
}

function build(records) {
  const bundle = CaptureObservationAdapter.buildCaptureObservationBundleResearch247(records, {
    matchId: '7001'
  });
  return { bundle, ledger: CaptureTickReconciler.buildCaptureTickLedgerResearch430(bundle) };
}

// R247 preserves token source knownness without executing accessors.
// Numeric zero is an observed balance, not missing data.
{
  let getterCalls = 0;
  const accessorUnit = { key: 'ally:4', side: 'ally' };
  Object.defineProperty(accessorUnit, 'tok', {
    enumerable: true,
    get() { getterCalls += 1; return 9; }
  });
  const turn = CaptureObservationAdapter.normalizeCaptureTurnResearch247({
    s: 'turns',
    d: {
      matchId: 'token-knownness',
      id: 'turn-knownness',
      turnNo: 1,
      t: 10,
      units: [
        { key: 'ally:1', tok: 0 },
        { key: 'ally:2', tok: null },
        { key: 'ally:3' },
        accessorUnit,
        { key: 'ally:5', tok: '12' },
        { key: 'ally:6', tok: 'twelve' },
        { key: 'ally:7', tok: false }
      ]
    }
  });
  assert.deepEqual(turn.units.map(unit => unit.tokenBalanceObservation.status), [
    'numeric_zero',
    'explicit_null',
    'absent',
    'accessor',
    'numeric_string_positive',
    'malformed',
    'malformed'
  ]);
  assert.equal(turn.units[0].tokens, 0);
  assert.equal(turn.units[2].tokens, null);
  assert.equal(turn.units[4].tokenBalanceObservation.normalizedValue, 12);
  assert.equal(turn.units[6].tokenBalanceObservation.rawValue, false);
  assert.equal(getterCalls, 0, 'turn token accessors must never execute');
}

// A source-complete raw cursor interval links the exact action log rows to the
// same actor's before/after balances. Costs remain observed skill fields only.
{
  const records = [
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    action(1, 'ally:1', 'ally', 'Slash', 3),
    action(2, 'ally:2', 'ally', 'Fireball', 2, 'support'),
    rawSnapshot('final', 300, 2, { alpha: 37, bravo: 40 })
  ];
  const { bundle, ledger } = build(records);
  assert.equal(bundle.cursorAudit.strictEventHistoryCertified, true);
  const reconciliation = ledger.tokenBalanceReconciliation;
  assert.equal(reconciliation.schema, 'veyra.capture_token_balance_reconciliation.r430.v1');
  assert.equal(reconciliation.qualification.decisionEligible, false);
  const alpha = reconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:1');
  const bravo = reconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:2');
  assert.equal(reconciliation.counts.sourceSnapshotPairs, 1);
  assert.equal(reconciliation.counts.reconciledSnapshotPairs, 1,
    'one adjacent raw before/after pair is counted once, not once per actor');
  assert.equal(reconciliation.counts.actorTransitions, 3,
    'actor-level balance rows remain a separate count');
  assert.equal(ledger.counts.tokenSnapshotPairs, 1);
  assert.equal(alpha.beforeBalance.normalizedValue, 40);
  assert.equal(alpha.afterBalance.normalizedValue, 37);
  assert.equal(alpha.observedBalanceDelta, -3);
  assert.equal(alpha.costEvidence.coverage.status, 'cursor_interval_contiguous_and_source_certified');
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, 3);
  assert.equal(alpha.costEvidence.actorActionRows[0].logId, 1);
  assert.equal(alpha.netResidualAfterObservedCosts, 0);
  assert.equal(alpha.netResidualInterpretation,
    'unattributed_residual_not_yet_refund_proc_or_gain');
  assert.equal(bravo.observedBalanceDelta, 0);
  assert.equal(bravo.costEvidence.reportedSkillCostTotal, 2);
  assert.equal(bravo.netResidualAfterObservedCosts, 2);
  assert.equal(bravo.netResidualInterpretation,
    'unattributed_residual_not_yet_refund_proc_or_gain');
  assert.equal(alpha.costEvidence.actorActionRows[0].costSemantics,
    'observed_skill_cost_field_not_proven_token_debit');
  const turnCycleBundle = CaptureTurnCycleObserver.buildCaptureObservationTurnCycleBundleResearch439(records);
  const ledgerSet = CaptureTickReconciler.buildCaptureObservationTickLedgerSetResearch430([
    { matchId: '7001', records }
  ]);
  assert.equal(ledgerSet.counts.tokenSnapshotPairs, 1,
    'the multi-match aggregate counts adjacent snapshot pairs, not actor transitions');
  assert.equal(ledgerSet.counts.observedTokenBalanceDeltas, 3);
  assert.equal(ledgerSet.matches['7001'].tokenBalanceReconciliation.counts.actorTransitions, 3);
  assert.equal(turnCycleBundle.tickLedger.tokenBalanceReconciliation.transitions.length, 3,
    'R439 retains the R430 token reconciliation within its capture turn-cycle bundle');
  assert.equal(turnCycleBundle.tickLedger.counts.tokenSnapshotPairs, 1);
  assert.equal(turnCycleBundle.tickLedger.tokenBalanceReconciliation.qualification.decisionEligible, false);
}

// Turn snapshots support time-window balance deltas, but unlike raw
// cursor-certified snapshots they never establish a complete action-cost sum.
{
  const { ledger } = build([
    manifest(),
    turnSnapshot(1, 100, { alpha: 40, bravo: 40 }),
    action(1, 'ally:1', 'ally', 'Slash', 3),
    turnSnapshot(2, 200, { alpha: 37, bravo: 40 })
  ]);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'turns' && row.unitKey === 'ally:1');
  assert.equal(alpha.observedBalanceDelta, -3);
  assert.equal(alpha.costEvidence.status, 'timestamp_window_actions_observed_not_complete');
  assert.equal(alpha.costEvidence.actorActionRows.length, 1);
  assert.equal(alpha.costEvidence.actorActionRows[0].observedTokenCost, 3);
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, null);
  assert.equal(alpha.netResidualAfterObservedCosts, null);
  assert.equal(ledger.tokenBalanceReconciliation.counts.sourceSnapshotPairs, 1);
  assert.equal(ledger.tokenBalanceReconciliation.counts.reconciledSnapshotPairs, 1);
}

// A missing cost on a different, fully actor-resolved action must not
// suppress this actor's complete cost total. Each transition qualifies only
// its own actor's action costs, while an unresolved actor still blocks all
// actor attribution.
{
  const { ledger } = build([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    action(1, 'ally:1', 'ally', 'Slash', 3),
    action(2, 'ally:2', 'ally', 'Fireball', 'absent'),
    rawSnapshot('final', 300, 2, { alpha: 37, bravo: 40 })
  ]);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:1');
  const bravo = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:2');
  assert.equal(alpha.costEvidence.coverage.allActionActorsResolved, true);
  assert.equal(alpha.costEvidence.coverage.allActionCostsObserved, false);
  assert.equal(alpha.costEvidence.coverage.actorActionCostsObserved, true);
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, 3,
    'another actor missing a cost cannot invalidate the known own-actor action total');
  assert.equal(alpha.netResidualAfterObservedCosts, 0);
  assert.equal(bravo.costEvidence.coverage.actorActionCostsObserved, false);
  assert.equal(bravo.costEvidence.reportedSkillCostTotal, null,
    'the actor with the missing cost remains unqualified');
}

// Typed non-value snapshot states remain distinct after R430 reconciliation,
// not just in the R247 adapter projection.
{
  let getterCalls = 0;
  const first = rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 });
  const firstAlpha = first.d.state.teams.ally.players_by_num['1'];
  const firstBravo = first.d.state.teams.ally.players_by_num['2'];
  delete firstAlpha.tokens;
  delete firstBravo.tokens;
  Object.defineProperty(firstBravo, 'tokens', {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return 40; }
  });
  const final = rawSnapshot('final', 200, 0, { alpha: null, bravo: 'not-a-number' });
  const { ledger } = build([manifest(), first, final]);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:1');
  const bravo = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:2');
  assert.equal(alpha.beforeBalance.status, 'absent');
  assert.equal(alpha.afterBalance.status, 'explicit_null');
  assert.equal(alpha.observedBalanceDelta, null);
  assert.equal(bravo.beforeBalance.status, 'accessor');
  assert.equal(bravo.afterBalance.status, 'malformed');
  assert.equal(bravo.beforeBalance.rawType, 'accessor');
  assert.equal(bravo.afterBalance.rawType, 'string');
  assert.equal(bravo.observedBalanceDelta, null);
  assert.equal(getterCalls, 0, 'raw token accessors remain unexecuted end to end');
}

// A missing cost on an action prevents a total; it is not silently treated as
// free. The observed balance delta remains independently reportable.
{
  const { ledger } = build([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    action(1, 'ally:1', 'ally', 'Slash', 'absent'),
    rawSnapshot('final', 300, 1, { alpha: 39, bravo: 40 })
  ]);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:1');
  assert.equal(alpha.observedBalanceDelta, -1);
  assert.equal(alpha.costEvidence.actorActionRows[0].observedTokenCostStatus, 'absent');
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, null);
  assert.equal(alpha.netResidualAfterObservedCosts, null);
}

// A matching unit key with a contradictory event-side identity does not
// contribute a cost total to that actor's reconciliation.
{
  const { ledger } = build([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    action(1, 'ally:1', 'enemy', 'Slash', 3),
    rawSnapshot('final', 300, 1, { alpha: 37, bravo: 40 })
  ]);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:1');
  assert.equal(alpha.observedBalanceDelta, -3);
  assert.equal(alpha.costEvidence.coverage.actorSideIdentityMatches, false);
  assert.equal(alpha.costEvidence.coverage.actorSideMismatchCount, 1);
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, null);
  assert.equal(alpha.netResidualAfterObservedCosts, null);
}

// A nonempty but foreign event actor key is not an identity. It must resolve
// uniquely in both snapshots or it blocks every actor's interval attribution.
{
  const { ledger } = build([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    action(1, 'ally:foreign', 'ally', 'Slash', 3),
    rawSnapshot('final', 300, 1, { alpha: 37, bravo: 40 })
  ]);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:1');
  assert.equal(alpha.costEvidence.coverage.allActionActorsResolved, false);
  assert.equal(alpha.costEvidence.coverage.unresolvedActorActionCount, 1);
  assert.equal(alpha.costEvidence.actionRows[0].actorIdentityStatus,
    'actor_identity_not_unique_in_snapshot_pair');
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, null);
  assert.equal(alpha.netResidualAfterObservedCosts, null);
}

// Side consistency is checked for every interval action actor, not just the
// actor whose token balance transition is being reconciled.
{
  const { ledger } = build([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    action(1, 'ally:2', 'enemy', 'Fireball', 2),
    rawSnapshot('final', 300, 1, { alpha: 40, bravo: 38 })
  ]);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:1');
  assert.equal(alpha.costEvidence.coverage.allActionActorsResolved, false);
  assert.equal(alpha.costEvidence.coverage.unresolvedActorActionCount, 1);
  assert.equal(alpha.costEvidence.actionRows[0].actorIdentityStatus,
    'actor_side_identity_mismatch');
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, null);
  assert.equal(alpha.netResidualAfterObservedCosts, null);
}

// An action actor whose key occurs more than once in either snapshot is
// ambiguous even if the key is nonempty and the event-side label looks valid.
{
  const first = rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 });
  const final = rawSnapshot('final', 300, 1, { alpha: 40, bravo: 38 });
  final.d.state.teams.ally.players_by_num['3'] = {
    key: 'ally:2', username: 'Duplicate Bravo', hp: 100, tokens: 38
  };
  const { ledger } = build([
    manifest(),
    first,
    action(1, 'ally:2', 'ally', 'Fireball', 2),
    final
  ]);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:1');
  assert.equal(alpha.costEvidence.coverage.allActionActorsResolved, false);
  assert.equal(alpha.costEvidence.actionRows[0].actorIdentityStatus,
    'actor_identity_ambiguous_in_snapshot_pair');
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, null);
  assert.equal(alpha.netResidualAfterObservedCosts, null);
}

// A nonempty actor key that is absent from either snapshot is unresolved,
// not a successful empty actor-action set. It blocks every actor total for
// this cursor interval rather than allowing vacuous per-actor attribution.
{
  const { ledger } = build([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    action(1, 'ally:999', 'ally', 'Slash', 3),
    rawSnapshot('final', 300, 1, { alpha: 39, bravo: 40 })
  ]);
  const reconciliation = ledger.tokenBalanceReconciliation;
  const alpha = reconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:1');
  const bravo = reconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:2');
  assert.equal(alpha.costEvidence.coverage.allActionActorsResolved, false);
  assert.equal(alpha.costEvidence.coverage.unresolvedActorActionCount, 1);
  assert.equal(alpha.costEvidence.actionRows[0].actorKey, 'ally:999');
  assert.equal(alpha.costEvidence.actionRows[0].actorIdentityStatus,
    'actor_identity_not_unique_in_snapshot_pair');
  assert.equal(alpha.costEvidence.actorActionRows.length, 0);
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, null,
    'an unmatched foreign actor key cannot be omitted from a supposedly complete zero-action total');
  assert.equal(alpha.netResidualAfterObservedCosts, null);
  assert.equal(bravo.costEvidence.reportedSkillCostTotal, null,
    'an unresolved interval action also blocks sibling actor attribution');
}

// A cursor gap keeps visible observations but withholds complete action-cost
// attribution and any net residual.
{
  const { bundle, ledger } = build([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    action(1, 'ally:1', 'ally', 'Slash', 3),
    action(3, 'ally:1', 'ally', 'Power Slash', 4),
    rawSnapshot('final', 300, 3, { alpha: 33, bravo: 40 })
  ]);
  assert.equal(bundle.cursorAudit.strictEventHistoryCertified, false);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:1');
  assert.equal(alpha.observedBalanceDelta, -7);
  assert.equal(alpha.costEvidence.coverage.status, 'cursor_interval_not_certified_complete');
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, null);
  assert.equal(alpha.netResidualAfterObservedCosts, null);
}

// Raw snapshot token accessors are captured as unknown without invoking them.
{
  let getterCalls = 0;
  const unit = { key: 'ally:1', username: 'Alpha', hp: 100 };
  Object.defineProperty(unit, 'tokens', {
    enumerable: true,
    get() { getterCalls += 1; return 40; }
  });
  const raw = {
    s: 'raw',
    d: {
      matchId: 'raw-knownness',
      kind: 'first',
      t: 10,
      state: {
        match: { turn_no: 1 },
        last_log_id: 0,
        teams: {
          ally: { players_by_num: { '1': unit } },
          enemy: { players_by_num: {} }
        },
        new_logs: []
      }
    }
  };
  const snapshot = CaptureObservationAdapter.normalizeRawSnapshotResearch247(raw);
  assert.equal(snapshot.units[0].tokenBalanceObservation.status, 'accessor');
  assert.equal(snapshot.units[0].tokens, null);
  assert.equal(getterCalls, 0, 'raw snapshot token accessors must never execute');
}

// R430 verifies the R247 balance sidecar against the independently
// normalized token field and the original source-family path. A changed
// sidecar cannot replace the historical balance or point it at another team.
{
  const bundle = CaptureObservationAdapter.buildCaptureObservationBundleResearch247([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    rawSnapshot('final', 300, 0, { alpha: 37, bravo: 38 })
  ], { matchId: '7001' });
  const firstAlpha = bundle.rawSnapshots[0].units.find(unit => unit.unitKey === 'ally:1');
  const firstBravo = bundle.rawSnapshots[0].units.find(unit => unit.unitKey === 'ally:2');
  firstAlpha.tokenBalanceObservation = {
    ...firstAlpha.tokenBalanceObservation,
    rawValue: 500,
    normalizedValue: 500
  };
  firstBravo.tokenBalanceObservation = {
    ...firstBravo.tokenBalanceObservation,
    sourcePath: 'raw.d.state.teams.enemy.players_by_num.1.tokens'
  };
  const ledger = CaptureTickReconciler.buildCaptureTickLedgerResearch430(bundle);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:1');
  const bravo = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:2');
  assert.equal(firstAlpha.tokens, 40);
  assert.equal(alpha.beforeBalance.status, 'malformed_observation_metadata');
  assert.equal(alpha.beforeBalance.normalizedValue, null);
  assert.equal(alpha.observedBalanceDelta, null,
    'the sidecar cannot override the raw value normalized by R247');
  assert.equal(bravo.beforeBalance.status, 'malformed_observation_metadata');
  assert.equal(bravo.beforeBalance.normalizedValue, null);
  assert.equal(bravo.observedBalanceDelta, null,
    'a sidecar path for a different team cannot be attributed to this actor');
  assert.equal(alpha.netResidualAfterObservedCosts, null);
  assert.equal(bravo.netResidualAfterObservedCosts, null);
}

// A duplicate actor key in either raw snapshot makes that actor's balance
// attribution ambiguous. The affected actor is withheld, but unrelated unique
// roster keys in the same source pair remain usable.
{
  const first = rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 });
  first.d.state.teams.ally.players_by_num['3'] = {
    key: 'ally:1', username: 'Duplicate Alpha', hp: 100, tokens: 40
  };
  const records = [
    manifest(),
    first,
    rawSnapshot('final', 300, 0, { alpha: 37, bravo: 40 })
  ];
  const { ledger } = build(records);
  const reconciliation = ledger.tokenBalanceReconciliation;
  assert.equal(reconciliation.transitions.some(row => row.unitKey === 'ally:1'), false,
    'a duplicate actor key cannot silently select the first raw roster slot');
  assert.equal(reconciliation.transitions.some(row => row.unitKey === 'ally:2'), true,
    'other actors with unique identities remain reconcilable');
  assert.equal(reconciliation.transitions.some(row => row.unitKey === 'enemy:1'), true);
  assert.equal(reconciliation.counts.actorIdentityAmbiguityCount, 1);
  assert.equal(reconciliation.actorIdentityAmbiguities.length, 1);
  assert.deepEqual(reconciliation.actorIdentityAmbiguities[0], {
    pairId: reconciliation.actorIdentityAmbiguities[0].pairId,
    sourceFamily: 'raw',
    unitKey: 'ally:1',
    status: 'duplicate_actor_key_within_snapshot',
    before: {
      occurrenceCount: 2,
      sourceRows: [
        { unitIndex: 0, side: 'ally', sourcePlayerMapKey: '1' },
        { unitIndex: 2, side: 'ally', sourcePlayerMapKey: '3' }
      ]
    },
    after: { occurrenceCount: 0, sourceRows: [] },
    balanceDeltaReported: false,
    costAttributionReported: false
  });
  assert.equal(ledger.counts.ambiguousTokenActorIdentities, 1);
  const aggregate = CaptureTickReconciler.buildCaptureObservationTickLedgerSetResearch430([
    { matchId: '7001', records }
  ]);
  assert.equal(aggregate.counts.ambiguousTokenActorIdentities, 1);
}

// A raw sidecar naming another player in the same team is also invalid, even
// when both players currently have the same balance and the projected numeric
// value therefore cannot reveal the wrong slot by itself.
{
  const bundle = CaptureObservationAdapter.buildCaptureObservationBundleResearch247([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    rawSnapshot('final', 300, 0, { alpha: 37, bravo: 38 })
  ], { matchId: '7001' });
  const firstAlpha = bundle.rawSnapshots[0].units.find(unit => unit.unitKey === 'ally:1');
  assert.equal(firstAlpha.sourcePlayerMapKey, '1');
  firstAlpha.tokenBalanceObservation = {
    ...firstAlpha.tokenBalanceObservation,
    sourcePath: 'raw.d.state.teams.ally.players_by_num.2.tokens'
  };
  const ledger = CaptureTickReconciler.buildCaptureTickLedgerResearch430(bundle);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(row =>
    row.sourceFamily === 'raw' && row.unitKey === 'ally:1');
  assert.equal(alpha.beforeBalance.status, 'malformed_observation_metadata');
  assert.equal(alpha.beforeBalance.normalizedValue, null);
  assert.equal(alpha.observedBalanceDelta, null,
    'same-team, same-value slot substitution cannot forge the actor provenance');
  assert.equal(alpha.netResidualAfterObservedCosts, null);
}

// Missing/equal/non-monotonic capture timestamps do not create a balance delta.
{
  const { ledger } = build([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    rawSnapshot('final', 100, 0, { alpha: 39, bravo: 40 })
  ]);
  assert.equal(ledger.tokenBalanceReconciliation.transitions.length, 0);
  assert.equal(ledger.tokenBalanceReconciliation.counts.sourceSnapshotPairs, 1);
  assert.equal(ledger.tokenBalanceReconciliation.counts.reconciledSnapshotPairs, 0);
  assert.equal(ledger.tokenBalanceReconciliation.counts.rejectedSnapshotPairs, 1);
  assert.equal(ledger.tokenBalanceReconciliation.counts.actorTransitions, 0);
  assert.equal(ledger.tokenBalanceReconciliation.pairGaps.length, 1);
  assert.equal(ledger.tokenBalanceReconciliation.pairGaps[0].status,
    'snapshot_chronology_not_established');
}

// R430 can run from a same-realm page after its Array iterator is poisoned.
// Exercise formula-tick profile materialization and raw snapshot-pair indexing
// together so Object.entries tuple reads and Map-entry tuple reads cannot
// dispatch through Array.prototype[Symbol.iterator].
{
  const records = [
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    action(1, 'ally:1', 'ally', 'Slash', 3),
    rawSnapshot('final', 300, 1, { alpha: 37, bravo: 40 })
  ];
  const bundle = CaptureObservationAdapter.buildCaptureObservationBundleResearch247(
    records, { matchId: '7001' });
  const originalIteratorDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
  let iteratorCalls = 0;
  let result = null;
  let failure = null;
  Object.defineProperty(Array.prototype, Symbol.iterator, {
    configurable: true,
    enumerable: false,
    writable: true,
    value() {
      iteratorCalls += 1;
      throw new Error('R430 capture reconciliation invoked the page Array iterator');
    }
  });
  try {
    result = CaptureTickReconciler.buildCaptureTickLedgerResearch430(bundle);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Array.prototype, Symbol.iterator, originalIteratorDescriptor);
  }
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
    originalIteratorDescriptor,
    'R430 restores the exact original Array iterator descriptor'
  );
  assert.equal(failure, null,
    'R430 profile and snapshot reconciliation completes with the page Array iterator poisoned');
  assert.equal(iteratorCalls, 0,
    'R430 does not dispatch through the page Array iterator after bundle construction');
  assert.equal(result.eventTicks.length, 1,
    'the prepared action event remains present after hostile-realm reconciliation');
  assert.equal(result.unitProfiles['ally:1'].unitKey, 'ally:1',
    'profile map entries are materialized without tuple destructuring');
  assert.equal(result.tokenBalanceReconciliation.counts.reconciledSnapshotPairs, 1,
    'raw snapshot-pair reconciliation remains active under iterator poisoning');
  assert.equal(result.tokenBalanceReconciliation.transitions.length, 3,
    'all uniquely bound actors remain represented in the reconciled snapshot pair');
}

console.log('R430 token-balance reconciliation passed: typed balances, actor-linked costs, cursor gaps and unattributed residuals');
