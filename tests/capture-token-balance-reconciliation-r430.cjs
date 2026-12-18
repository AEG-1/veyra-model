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
  const slash = action(1, 'ally:1', 'ally', 'Slash', 3);
  Object.assign(slash.d.details.skill, {
    cost_base: 2,
    cost_scaled: null,
    cost_multiplier: 1.5,
    free_token_chance: 0,
    free_token_chance_mode: 'observed_mode'
  });
  const records = [
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    slash,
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
  const bravoDescriptorObservations = bravo.costEvidence.actorActionRows[0].tokenDescriptorObservations;
  const bravoFreeChance = bravoDescriptorObservations.fields.find(row => row.field === 'free_token_chance');
  assert.deepEqual(bravoFreeChance, {
    field: 'free_token_chance',
    readStatus: 'absent',
    propertyPresent: false,
    dataPresent: false,
    valueType: 'absent',
    value: null
  }, 'a missing event-detail field remains absent, not an explicit zero');
  assert.equal(bravo.netResidualInterpretation,
    'unattributed_residual_not_yet_refund_proc_or_gain');
  assert.equal(alpha.costEvidence.actorActionRows[0].costSemantics,
    'observed_skill_cost_field_not_proven_token_debit');
  const descriptorObservations = alpha.costEvidence.actorActionRows[0].tokenDescriptorObservations;
  assert.equal(descriptorObservations.schema, 'veyra.capture_token_descriptor_observations.r430.v1');
  assert.equal(descriptorObservations.source, 'capture_log.details.skill');
  assert.equal(descriptorObservations.scope,
    'historical_event_skill_payload_only_not_live_skill_descriptor_or_debit_proof');
  const observedField = name => descriptorObservations.fields.find(row => row.field === name);
  assert.deepEqual({
    readStatus: observedField('cost_base').readStatus,
    propertyPresent: observedField('cost_base').propertyPresent,
    dataPresent: observedField('cost_base').dataPresent,
    valueType: observedField('cost_base').valueType,
    value: observedField('cost_base').value
  }, { readStatus: 'present', propertyPresent: true, dataPresent: true, valueType: 'number', value: 2 });
  assert.deepEqual({
    readStatus: observedField('cost_scaled').readStatus,
    propertyPresent: observedField('cost_scaled').propertyPresent,
    dataPresent: observedField('cost_scaled').dataPresent,
    valueType: observedField('cost_scaled').valueType,
    value: observedField('cost_scaled').value
  }, { readStatus: 'present', propertyPresent: true, dataPresent: true, valueType: 'null', value: null });
  assert.equal(observedField('free_token_chance').valueType, 'number');
  assert.equal(observedField('free_token_chance').value, 0,
    'explicit zero chance remains a source observation, not a no-proc rule');
  assert.equal(observedField('free_token_chance_mode').valueType, 'string');
  assert.equal(observedField('free_token_chance_mode').value, 'observed_mode');
  assert.equal(observedField('tokenGain'), undefined,
    'the R430 event observation schema remains a fixed six-field allowlist');
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, 3,
    'non-cost descriptor observations do not change the established skill-cost sum');
  assert.equal(alpha.netResidualAfterObservedCosts, 0,
    'descriptor observation does not reinterpret the unattributed residual');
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

// Historical token descriptor observation uses own descriptors only.
// An accessor is retained as present-but-unreadable; it is never invoked.
{
  const row = action(1, 'ally:1', 'ally', 'Slash', 3);
  const bundle = CaptureObservationAdapter.buildCaptureObservationBundleResearch247([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    row,
    rawSnapshot('final', 300, 1, { alpha: 37, bravo: 40 })
  ], { matchId: '7001' });
  const normalizedRow = bundle.logRows.find(item => item.logId === 1);
  assert.ok(normalizedRow && normalizedRow.details && normalizedRow.details.skill);
  let getterCalls = 0;
  Object.defineProperty(normalizedRow.details.skill, 'free_token_chance', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      throw new Error('free-token chance getter must not execute');
    }
  });
  const ledger = CaptureTickReconciler.buildCaptureTickLedgerResearch430(bundle);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(item =>
    item.sourceFamily === 'raw' && item.unitKey === 'ally:1');
  const observed = alpha.costEvidence.actorActionRows[0].tokenDescriptorObservations.fields
    .find(item => item.field === 'free_token_chance');
  assert.deepEqual(observed, {
    field: 'free_token_chance',
    readStatus: 'accessor',
    propertyPresent: true,
    dataPresent: false,
    valueType: 'accessor',
    value: null
  });
  assert.equal(getterCalls, 0);
  const tick = ledger.eventTicks.find(item => item.logId === 1);
  assert.deepEqual(tick.skill, { name: 'Slash', cost: 3 },
    'event-tick diagnostics retain only own-data skill scalars and omit accessor values');
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, 3);
  assert.equal(alpha.netResidualAfterObservedCosts, 0);
}

// A reflection failure and a missing skill container are not collapsed into
// an absent field; their scope remains explicitly unknown.
{
  const row = action(1, 'ally:1', 'ally', 'Slash', 3);
  const originalSkill = row.d.details.skill;
  row.d.details.skill = new Proxy(originalSkill, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'free_token_chance') throw new Error('descriptor unavailable');
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const { ledger } = build([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    row,
    rawSnapshot('final', 300, 1, { alpha: 37, bravo: 40 })
  ]);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(item =>
    item.sourceFamily === 'raw' && item.unitKey === 'ally:1');
  const observed = alpha.costEvidence.actorActionRows[0].tokenDescriptorObservations.fields
    .find(item => item.field === 'free_token_chance');
  assert.deepEqual(observed, {
    field: 'free_token_chance',
    readStatus: 'reflection_failure',
    propertyPresent: null,
    dataPresent: false,
    valueType: 'reflection_failure',
    value: null
  });
}

{
  const row = action(1, 'ally:1', 'ally', 'Slash', 3);
  delete row.d.details.skill;
  const { ledger } = build([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    row,
    rawSnapshot('final', 300, 1, { alpha: 37, bravo: 40 })
  ]);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(item =>
    item.sourceFamily === 'raw' && item.unitKey === 'ally:1');
  const observation = alpha.costEvidence.actorActionRows[0].tokenDescriptorObservations;
  assert.equal(observation.scope,
    'historical_event_skill_payload_only_not_live_skill_descriptor_or_debit_proof');
  assert.deepEqual(observation.skillContainer, {
    readStatus: 'absent',
    propertyPresent: false,
    dataPresent: false,
    valueType: 'absent'
  }, 'an absent details.skill container remains distinguishable from an unreadable container');
  assert.ok(observation.fields.every(item => item.readStatus === 'missing_container'
    && item.propertyPresent === null && item.dataPresent === false),
  'missing event skill payload must not be described as six absent fields');
}

// Accessor/reflection failure on the details.skill container itself must not be
// collapsed into an absent skill object or cause the getter to execute. The
// canonical R247 producer materializes its own safe observation first; inject
// the hostile own-data descriptor only at the R430 consumer boundary.
{
  const bundle = CaptureObservationAdapter.buildCaptureObservationBundleResearch247([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    action(1, 'ally:1', 'ally', 'Slash', 3),
    rawSnapshot('final', 300, 1, { alpha: 37, bravo: 40 })
  ], { matchId: '7001' });
  const actionRow = bundle.logRows.find(item => item.logId === 1);
  assert.ok(actionRow && actionRow.details && actionRow.details.skill);
  let getterCalls = 0;
  const hostileDetails = { ...actionRow.details };
  Object.defineProperty(hostileDetails, 'skill', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      throw new Error('skill container getter must not execute');
    }
  });
  const protectedActionRow = { ...actionRow, details: hostileDetails };
  const poisonedBundle = {
    ...bundle,
    logRows: bundle.logRows.map(item => item === actionRow ? protectedActionRow : item)
  };
  const ledger = CaptureTickReconciler.buildCaptureTickLedgerResearch430(poisonedBundle);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(item =>
    item.sourceFamily === 'raw' && item.unitKey === 'ally:1');
  const observation = alpha.costEvidence.actorActionRows[0].tokenDescriptorObservations;
  assert.deepEqual(observation.skillContainer, {
    readStatus: 'accessor',
    propertyPresent: true,
    dataPresent: false,
    valueType: 'accessor'
  });
  assert.ok(observation.fields.every(item => item.readStatus === 'missing_container'));
  assert.equal(getterCalls, 0);
}

{
  const row = action(1, 'ally:1', 'ally', 'Slash', 3);
  row.d.details = new Proxy(row.d.details, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'skill') throw new Error('skill container descriptor unavailable');
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const { ledger } = build([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    row,
    rawSnapshot('final', 300, 1, { alpha: 37, bravo: 40 })
  ]);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(item =>
    item.sourceFamily === 'raw' && item.unitKey === 'ally:1');
  const observation = alpha.costEvidence.actorActionRows[0].tokenDescriptorObservations;
  assert.deepEqual(observation.skillContainer, {
    readStatus: 'reflection_failure',
    propertyPresent: null,
    dataPresent: false,
    valueType: 'reflection_failure'
  });
  assert.ok(observation.fields.every(item => item.readStatus === 'missing_container'));
}

// An unrecognized event kind can still be an action from its text, but the
// fallback must preserve an own details.skill accessor without invoking it.
{
  const row = action(1, 'ally:1', 'ally', 'Slash', 3);
  row.d.kind = 'unrecognized_action';
  row.d.details.kind = 'unrecognized_action';
  row.d.content = 'Alpha used Slash';
  let getterCalls = 0;
  Object.defineProperty(row.d.details, 'skill', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      throw new Error('unrecognized action skill getter must not execute');
    }
  });
  const { ledger } = build([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    row,
    rawSnapshot('final', 300, 1, { alpha: 37, bravo: 40 })
  ]);
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(item =>
    item.sourceFamily === 'raw' && item.unitKey === 'ally:1');
  const observation = alpha.costEvidence.actorActionRows[0].tokenDescriptorObservations;
  assert.deepEqual(observation.skillContainer, {
    readStatus: 'accessor',
    propertyPresent: true,
    dataPresent: false,
    valueType: 'accessor'
  });
  assert.ok(observation.fields.every(item => item.readStatus === 'missing_container'));
  assert.equal(getterCalls, 0,
    'unrecognized action-kind fallback must not invoke details.skill accessors');
}

// A skill-field descriptor trap can poison Array.prototype.push after
// the current event has already crossed the details container boundary.
// The bounded field accumulator must use its captured own-index writer.
{
  const slash = action(1, 'ally:1', 'ally', 'Slash', 3);
  Object.assign(slash.d.details.skill, {
    cost_base: 2,
    free_token_chance: 0,
    free_token_chance_mode: 'observed_mode'
  });
  const bundle = CaptureObservationAdapter.buildCaptureObservationBundleResearch247([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    slash,
    rawSnapshot('final', 300, 1, { alpha: 37, bravo: 40 })
  ], { matchId: '7001' });
  const actionRow = bundle.logRows.find(item => item.logId === 1);
  assert.ok(actionRow && actionRow.details && actionRow.details.skill);
  let descriptorTrapCalls = 0;
  let poisonedPushCalls = 0;
  let poisonedStringCalls = 0;
  let poisonedDescriptorCalls = 0;
  let poisonedHasOwnCalls = 0;
  let poisonedNumberFiniteCalls = 0;
  let poisonedNumberSafeIntegerCalls = 0;
  let poisonedNumberConstructorCalls = 0;
  let poisonedStructuredCloneCalls = 0;
  const originalStructuredCloneDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'structuredClone');
  const originalPushDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'push');
  const originalStringDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'String');
  const originalGetOwnPropertyDescriptorDescriptor =
    Object.getOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor');
  const originalHasOwnPropertyDescriptor =
    Object.getOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty');
  const originalNumberBindingDescriptor =
    Object.getOwnPropertyDescriptor(globalThis, 'Number');
  const numberConstructor = Number;
  const originalNumberIsFiniteDescriptor =
    Object.getOwnPropertyDescriptor(numberConstructor, 'isFinite');
  const originalNumberIsSafeIntegerDescriptor =
    Object.getOwnPropertyDescriptor(numberConstructor, 'isSafeInteger');
  const hostileSkillTarget = { ...actionRow.details.skill, cost: '3' };
  const hostileSkill = new Proxy(hostileSkillTarget, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'cost') {
        descriptorTrapCalls += 1;
        Object.defineProperty(Array.prototype, 'push', {
          ...originalPushDescriptor,
          value() {
            poisonedPushCalls += 1;
            throw new Error('ambient Array.prototype.push must not append token observations');
          }
        });
        Object.defineProperty(globalThis, 'String', {
          ...originalStringDescriptor,
          value() {
            poisonedStringCalls += 1;
            throw new Error('mutable global String must not append token observations');
          }
        });
        Object.defineProperty(Object, 'getOwnPropertyDescriptor', {
          ...originalGetOwnPropertyDescriptorDescriptor,
          value() {
            poisonedDescriptorCalls += 1;
            throw new Error('mutable Object.getOwnPropertyDescriptor must not read token observations');
          }
        });
        Object.defineProperty(Object.prototype, 'hasOwnProperty', {
          ...originalHasOwnPropertyDescriptor,
          value() {
            poisonedHasOwnCalls += 1;
            throw new Error('mutable hasOwnProperty must not classify token descriptors');
          }
        });
        Object.defineProperty(globalThis, 'Number', {
          ...originalNumberBindingDescriptor,
          value: function poisonedNumberConstructor() {
            poisonedNumberConstructorCalls += 1;
            throw new Error('mutable Number constructor must not normalize observations');
          }
        });
        Object.defineProperty(numberConstructor, 'isFinite', {
          ...originalNumberIsFiniteDescriptor,
          value() {
            poisonedNumberFiniteCalls += 1;
            throw new Error('mutable Number.isFinite must not classify token observations');
          }
        });
        Object.defineProperty(numberConstructor, 'isSafeInteger', {
          ...originalNumberIsSafeIntegerDescriptor,
          value() {
            poisonedNumberSafeIntegerCalls += 1;
            throw new Error('mutable Number.isSafeInteger must not normalize token cost');
          }
        });
        Object.defineProperty(globalThis, 'structuredClone', {
          ...originalStructuredCloneDescriptor,
          value() {
            poisonedStructuredCloneCalls += 1;
            throw new Error('mutable global structuredClone must not clone token observations');
          }
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const protectedActionRow = {
    ...actionRow,
    details: { ...actionRow.details, skill: hostileSkill }
  };
  const poisonedBundle = {
    ...bundle,
    logRows: bundle.logRows.map(item => item === actionRow ? protectedActionRow : item)
  };
  let ledger;
  try {
    ledger = CaptureTickReconciler.buildCaptureTickLedgerResearch430(poisonedBundle);
  } finally {
    Object.defineProperty(Array.prototype, 'push', originalPushDescriptor);
    Object.defineProperty(globalThis, 'String', originalStringDescriptor);
    Object.defineProperty(Object, 'getOwnPropertyDescriptor',
      originalGetOwnPropertyDescriptorDescriptor);
    Object.defineProperty(Object.prototype, 'hasOwnProperty',
      originalHasOwnPropertyDescriptor);
    Object.defineProperty(globalThis, 'Number', originalNumberBindingDescriptor);
    Object.defineProperty(numberConstructor, 'isFinite', originalNumberIsFiniteDescriptor);
    Object.defineProperty(Number, 'isSafeInteger', originalNumberIsSafeIntegerDescriptor);
    Object.defineProperty(globalThis, 'structuredClone', originalStructuredCloneDescriptor);
  }
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(item =>
    item.sourceFamily === 'raw' && item.unitKey === 'ally:1');
  const observation = alpha.costEvidence.actorActionRows[0].tokenDescriptorObservations;
  assert.ok(descriptorTrapCalls > 0, 'the hostile skill-field descriptor trap was exercised');
  assert.equal(poisonedPushCalls, 0,
    'R430 must not append token descriptor rows through the poisoned page push method');
  assert.equal(poisonedStringCalls, 0,
    'R430 must not append token descriptor rows through mutable global String');
  assert.equal(poisonedDescriptorCalls, 0,
    'R430 must not read own-data token fields through mutable Object.getOwnPropertyDescriptor');
  assert.equal(poisonedHasOwnCalls, 0,
    'R430 must not classify own descriptors through mutable hasOwnProperty');
  assert.equal(poisonedNumberFiniteCalls, 0,
    'R430 must not classify numeric observations through mutable Number.isFinite');
  assert.equal(poisonedNumberConstructorCalls, 0,
    'R430 must not convert observed numeric strings through mutable global Number');
  assert.equal(poisonedNumberSafeIntegerCalls, 0,
    'R430 must not normalize observed costs through mutable Number.isSafeInteger');
  assert.equal(poisonedStructuredCloneCalls, 0,
    'R430 must not clone token observation data through mutable global structuredClone');
  assert.equal(observation.fields.find(item => item.field === 'cost').value, '3',
    'numeric-string cost remains a source observation under poisoned Number');
  assert.equal(observation.fields.length, 6,
    'the six-field observation contract remains complete');
  assert.deepEqual(observation.fields.map(item => item.field), [
    'cost', 'cost_base', 'cost_scaled', 'cost_multiplier',
    'free_token_chance', 'free_token_chance_mode'
  ]);
  assert.equal(observation.fields.find(item => item.field === 'free_token_chance').value, 0,
    'zero remains an observation, not a rule');
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, 3);
  assert.equal(alpha.netResidualAfterObservedCosts, 0);
  assert.equal(alpha.netResidualInterpretation,
    'unattributed_residual_not_yet_refund_proc_or_gain');
}

// A descriptor trap can mutate the page realm after the event row is read.
// R430 record and field classification must use its module-captured predicate.
{
  const slash = action(1, 'ally:1', 'ally', 'Slash', 3);
  Object.assign(slash.d.details.skill, {
    cost_base: 2,
    free_token_chance: 0,
    free_token_chance_mode: 'observed_mode'
  });
  const bundle = CaptureObservationAdapter.buildCaptureObservationBundleResearch247([
    manifest(),
    rawSnapshot('first', 100, 0, { alpha: 40, bravo: 40 }),
    slash,
    rawSnapshot('final', 300, 1, { alpha: 37, bravo: 40 })
  ], { matchId: '7001' });
  const actionRow = bundle.logRows.find(item => item.logId === 1);
  assert.ok(actionRow && actionRow.details, 'the normalized source event row is available');
  let descriptorTrapCalls = 0;
  let poisonedArrayCalls = 0;
  const originalArrayIsArray = Object.getOwnPropertyDescriptor(Array, 'isArray');
  const poisonedDetails = new Proxy(actionRow.details, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'skill') {
        descriptorTrapCalls += 1;
        Object.defineProperty(Array, 'isArray', {
          configurable: true,
          enumerable: false,
          writable: true,
          value() {
            poisonedArrayCalls += 1;
            throw new Error('ambient Array.isArray must not classify capture event payloads');
          }
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const protectedActionRow = { ...actionRow, details: poisonedDetails };
  const poisonedBundle = {
    ...bundle,
    logRows: bundle.logRows.map(item => item === actionRow ? protectedActionRow : item)
  };
  let ledger;
  try {
    ledger = CaptureTickReconciler.buildCaptureTickLedgerResearch430(poisonedBundle);
  } finally {
    Object.defineProperty(Array, 'isArray', originalArrayIsArray);
  }
  const alpha = ledger.tokenBalanceReconciliation.transitions.find(item =>
    item.sourceFamily === 'raw' && item.unitKey === 'ally:1');
  const observations = alpha.costEvidence.actorActionRows[0].tokenDescriptorObservations;
  const fields = name => observations.fields.find(item => item.field === name);
  assert.ok(descriptorTrapCalls > 0, 'the hostile details descriptor trap was exercised');
  assert.equal(poisonedArrayCalls, 0,
    'R430 must not dispatch to Array.isArray after observing caller-owned descriptors');
  assert.deepEqual(observations.skillContainer, {
    readStatus: 'present',
    propertyPresent: true,
    dataPresent: true,
    valueType: 'object'
  });
  assert.deepEqual({
    readStatus: fields('cost_base').readStatus,
    valueType: fields('cost_base').valueType,
    value: fields('cost_base').value
  }, { readStatus: 'present', valueType: 'number', value: 2 });
  assert.deepEqual({
    readStatus: fields('free_token_chance').readStatus,
    valueType: fields('free_token_chance').valueType,
    value: fields('free_token_chance').value
  }, { readStatus: 'present', valueType: 'number', value: 0 });
  assert.equal(alpha.costEvidence.reportedSkillCostTotal, 3,
    'captured classification must preserve the existing observed-cost total');
  assert.equal(alpha.netResidualInterpretation,
    'unattributed_residual_not_yet_refund_proc_or_gain');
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
