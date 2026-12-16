'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../ui/src/panel.mjs'), 'utf8');
const context = vm.createContext({});
vm.runInContext(source.replace('export function mountVeyraStatusPanel', 'function mountVeyraStatusPanel')
  + '\n globalThis.mountVeyraStatusPanel = mountVeyraStatusPanel;', context);
class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.listeners = {}; this.disabled = false; this.textContent = ''; this.attrs = {}; this.value = ''; }
  setAttribute(k,v) { this.attrs[k]=v; }
  append(...items) { this.children.push(...items); }
  appendChild(item) { this.children.push(item); return item; }
  addEventListener(k,fn) { this.listeners[k]=fn; }
  attachShadow() { return this; }
  remove() { this.removed=true; }
  click() { if (!this.disabled) this.listeners.click?.(); }
}
const doc = { createElement(tag) { return new Element(tag); } };
const root = new Element('root');
let calls = { start:0, startShadow:0, stop:0, tickNow:0 };
let lastStartContext = null;
let statusReads = 0;
let scheduledRefresh = null;
let scheduledDelay = null;
let clearIntervalCalls = 0;
const refreshHandle = { id: 1 };
const setIntervalImpl = (callback, delay) => {
  scheduledRefresh = callback;
  scheduledDelay = delay;
  return refreshHandle;
};
const clearIntervalImpl = handle => {
  assert.equal(handle, refreshHandle);
  clearIntervalCalls++;
};
let status = { status:'locked', productionSubmissionEnabled:false, modelAccepted:false, killSwitchEngaged:true, shadowAvailable:true };
const client = {
  getStatus:()=>{ statusReads++; return status; },
  getCompactPolicyInfo:()=>({id:'R455'}),
  start:()=>calls.start++,
  startShadow:context=>{ calls.startShadow++; lastStartContext = context; status = { ...status, shadowRunning:true }; return true; },
  stop:()=>calls.stop++,
  tickNow:()=>calls.tickNow++
};
const panel = context.mountVeyraStatusPanel({
  root, client, documentRef:doc, setIntervalImpl, clearIntervalImpl
});
assert.equal(scheduledDelay, 1000, 'live status refresh uses a bounded one-second interval');
assert.equal(typeof scheduledRefresh, 'function');

const host=root.children[0];
const injectedStyle=host.children[0];
assert.equal(injectedStyle.tag,'style','panel styles remain inside the Shadow DOM');
assert.match(injectedStyle.textContent, /:host\{font:13px system-ui,sans-serif;color:#111\}/);
assert.match(injectedStyle.textContent, /button\{margin:4px;padding:6px 10px\}/);
assert.equal(fs.existsSync(path.join(__dirname,'../ui/src/panel.css')),false,
  'the unused panel stylesheet sidecar remains removed');
const pinControls = host.children[2];
const decisionPreview = pinControls.children[3];
assert.equal(decisionPreview.attrs['aria-label'], 'Latest decision preview');
const decisionPreviewText = decisionPreview.children[1];
assert.match(decisionPreviewText.textContent, /No decision preview yet/,
  'the panel clearly distinguishes an idle preview from a decision');
const accountInput = pinControls.children[0].children[0];
const sideSelect = pinControls.children[1].children[0];
const controls=host.children[4].children;
const buttons=Object.fromEntries(controls.map(b=>[b.textContent,b]));
assert.equal(buttons.Start.disabled,true);
assert.equal(buttons['Run one decision'].disabled,true);
assert.equal(buttons['Start shadow'].disabled,true,
  'shadow Start requires both explicit identity pins');
assert.equal(buttons.Stop.disabled,false);
buttons.Start.click();
buttons['Run one decision'].click();
assert.deepEqual(calls,{start:0,startShadow:0,stop:0,tickNow:0},
  'production controls remain blocked by the release lock');
buttons['Start shadow'].click();
assert.equal(calls.startShadow,0,'shadow Start cannot proceed without pinned account and side');
sideSelect.value = 'ally';
sideSelect.listeners.change?.();
accountInput.value = 'not a valid ID';
accountInput.listeners.input?.();
assert.equal(buttons['Start shadow'].disabled,true,
  'invalid account characters keep shadow Start disabled as the user types');
buttons['Start shadow'].click();
assert.equal(calls.startShadow,0,'an invalid account pin cannot start shadow mode');

accountInput.value = 'u-1';
accountInput.listeners.input?.();
assert.equal(buttons['Start shadow'].disabled,false,
  'a valid account pin plus an allowed side enables shadow Start');
sideSelect.value = 'spectator';
sideSelect.listeners.change?.();
assert.equal(buttons['Start shadow'].disabled,true,
  'a side outside ally/enemy keeps shadow Start disabled');
sideSelect.value = 'ally';
sideSelect.listeners.change?.();
assert.equal(buttons['Start shadow'].disabled,false);
buttons['Start shadow'].click();
assert.equal(calls.startShadow,1,'the explicit shadow start is independently available');
assert.deepEqual({
  pageUserId: lastStartContext?.pageUserId,
  myBattleSide: lastStartContext?.myBattleSide
},{pageUserId:'u-1',myBattleSide:'ally'},
  'only the explicit panel pin values are passed to the host');
assert.equal(accountInput.value,'','successful Start clears the account pin from the panel');
assert.equal(sideSelect.value,'','successful Start clears the side pin from the panel');
buttons.Stop.click();
assert.equal(calls.stop,1,'Stop remains operable while production is locked');

const turnCycleSummary = {
  status:'accepted',
  accepted:true,
  observedOwnerTurnCount:1,
  actionCount:1,
  timeoutMarkerCount:1,
  explicitSkipCount:0,
  unassignedEventCount:0,
  observedOrderCycleCount:0,
  classificationCounts:{
    owner_unresolved:0,
    owner_actor_mismatch:0,
    owner_action_actor_unresolved:0,
    timeout_ai_multiple_actions_observed:0,
    multiple_actions_observed:0,
    timeout_ai_action_observed:1,
    action_observed:0,
    explicit_skip_observed:0,
    timeout_no_action_observed:0,
    no_action_observed:0
  },
  historyBeginsAtLogZero:true,
  fullMatchHistoryCertified:false,
  observationOnly:true,
  extraNetworkRequests:0,
  strategicDecisionAuthorized:false,
  schedulerOrderCertified:false,
  blankRotationInferred:false,
  rotationPredictionAuthorized:false,
  futureOpponentActionPredictionAuthorized:false,
  serverLegalActionsEstablished:false,
  trainingEligible:false,
  realMatchQualified:false
};
status={status:'shadow_running',mode:'shadow_only',shadowAvailable:true,shadowRunning:true,
  productionSubmissionEnabled:false,modelAccepted:false,killSwitchEngaged:true,requestSent:false,
  localStateReadAgeMs:175,
  stateReadAgeBasis:'local_elapsed_since_successfully_decoded_state_response',
  stateReadReconnectAttempts:3,
  stateReadNextRetryDelayMs:30000,
  serverTimestampUsed:false,
  lastStateReadTurnNo:4,
  lastReconciliation:{status:'no_pending_submission'},
  turnCycleObservation:turnCycleSummary,
  turnCycleObservationError:null,
  // These are the already-sanitized host diagnostics. The panel should make
  // their important distinctions visible without inventing server evidence.
  lastResult:{
    status:'shadow_only',
    actorTurnStatus:'current_viewer_actor_verified',
    eligibilityReasons:['own_turn'],
    partyLeadershipStatus:'not_required',
    turnNo:4,
    stateReadTurnNo:4,
    localStateReadAgeMs:175,
    candidateAvailability:'available',
    candidateSetStatus:'completeness_unverified',
    legalActionCount:2,
    selectedAction:{
      status:'selected',actionType:'skill',candidateHandle:'candidate:0',
      selectionBasis:'live_hypothesis_conditional_modeled_world_min_score',targetCount:1
    },
    requestOutcome:{status:'disabled',requestSent:false},
    reconciliation:{status:'no_pending_submission'},
    hypothesisAnalysis:{
      status:'conditional_live_analysis',
      worldCount:3,
      hypothesisSetComplete:false,
      probabilitiesAssigned:false,
      recommendation:{
        status:'conditional_live_candidate_in_incomplete_hypothesis_set',
        candidateHandle:'candidate:0',
        liveSubmissionAuthorized:false
      },
      rankedCandidates:[
        {
          candidateHandle:'candidate:0',
          scoreRange:{min:-0.25,max:0.75},
          rankRange:{best:1,worst:2}
        },
        ...Array.from({length:4},(_,index)=>({
          candidateHandle:'candidate:' + String(index + 1),
          scoreRange:{min:-0.2 + index * 0.01,max:0.3 + index * 0.01},
          rankRange:{best:2,worst:4}
        }))
      ],
      assumptions:[
        {
          assumption:'Poison may be absent, expired, or active at this response cursor.',
          evidenceClass:'simulator_assumption'
        },
        ...Array.from({length:7},(_,index)=>({
          assumption:'Bounded hypothesis assumption ' + String(index + 2),
          evidenceClass:'cross_source_inference'
        }))
      ]
    },
    multiWorldAnalysis:{
      schema:'r558_v2',
      aggregation:'maximin_over_enumerated_cells',
      probabilitiesAssigned:false,
      worldInventoryComplete:true,
      stateWorldCount:2,
      knownnessDigestWorldCount:2,
      opponentPolicyCount:3,
      completedCellCount:6,
      expectedCellCount:6,
      candidateOutcomeCount:12,
      gridComplete:true,
      missingCellCount:0,
      horizonPlies:4,
      recommendationStatus:'conditional_robust_candidate',
      qualification:'research_only_unqualified',
      liveSubmissionAuthorized:false
    }
  },
  lastError:{code:'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET',message:'PRIVATE_ACCOUNT_DETAIL'},
  pinnedMatchId:'private-match-id',
  pinnedActorId:'private-actor-id'
};
const readsBeforePeriodicRefresh = statusReads;
scheduledRefresh();
assert.ok(statusReads > readsBeforePeriodicRefresh,
  'the scheduled refresh reads asynchronous host status without a button click');
assert.equal(host.children[3].textContent.includes('"status": "shadow_running"'),true,
  'the scheduled refresh updates the displayed shadow state');
assert.equal(host.children[3].textContent.includes('"localStateReadAgeMs": 175'),true,
  'the panel exposes local state-read age');
assert.equal(host.children[3].textContent.includes('"killSwitchEngaged": true'),true,
  'the panel exposes the transport kill-switch state');
assert.equal(host.children[3].textContent.includes('"stateReadReconnectAttempts": 3'),true,
  'the panel exposes the bounded consecutive state-read failure count');
assert.equal(host.children[3].textContent.includes('"stateReadNextRetryDelayMs": 30000'),true,
  'the panel exposes the capped next reconnect delay');
assert.equal(host.children[3].textContent.includes('"serverTimestampUsed": false'),true,
  'the panel does not imply a server timestamp was used');
assert.equal(host.children[3].textContent.includes('"candidateAvailability": "available"'),true,
  'the panel shows candidate availability');
assert.equal(host.children[3].textContent.includes('"requestOutcome"'),true,
  'the panel shows request outcome');
assert.equal(host.children[3].textContent.includes('"actionType": "skill"'),true,
  'the panel shows only the fixed action category');
assert.equal(host.children[3].textContent.includes('"Slash"'),false,
  'the panel does not display a private skill identity');
assert.equal(host.children[3].textContent.includes('"no_pending_submission"'),true,
  'the panel shows reconciliation status');
const readablePreview = decisionPreviewText.textContent;
for (const expected of [
  'Actor mapping: verified for turn 4.',
  'Engine candidates: 2 returned; candidate-set completeness unverified.',
  'Preview selection: skill action to 1 target.',
  'Selection basis: conditional choice across modeled worlds.',
  'Mechanics hypotheses: 3 worlds; set incomplete; no probabilities assigned.',
  'Any hypothesis recommendation is conditional on an incomplete set of modeled mechanics.',
  'Top modeled rank range: 1–2.',
  'Continuation grid: 2 state worlds × 3 opponent policies; 6/6 cells completed (complete); 12 candidate outcomes.',
  'Continuation horizon: 4 plies.',
  'Cross-world comparison: maximin over enumerated cells.',
  'Continuation scenarios are unweighted; no probabilities are assigned.',
  'Planner status: research-only and unqualified.',
  'Last decoded state response: 175 ms ago (local elapsed time).',
  'Gameplay action request: not sent.'
]) {
  assert.ok(readablePreview.includes(expected), 'decision preview should explain: ' + expected);
}
for (const privateValue of [
  'candidate:0', 'private-world-id-1', 'private-provider-id',
  'private-simulator-id', 'private-evaluator-id', 'Poison may be absent',
  'PRIVATE_ACCOUNT_DETAIL'
]) {
  assert.equal(readablePreview.includes(privateValue), false,
    'the readable preview must not expose candidate/world identities, assumptions or private details');
}

// Check the complete rendered diagnostic contract rather than only searching
// the JSON text for a few labels. This protects the operator-facing distinctions
// that matter when a read is stale, the candidate set is partial, or writes
// remain unavailable.
const renderedStatus = JSON.parse(host.children[3].textContent);
assert.equal(renderedStatus.mode,'shadow_only');
assert.equal(renderedStatus.stateReadAgeBasis,
  'local_elapsed_since_successfully_decoded_state_response');
assert.equal(renderedStatus.lastStateReadTurnNo,4);
assert.equal(renderedStatus.lastResult.status,'shadow_only');
assert.equal(renderedStatus.lastResult.actorTurnStatus,'current_viewer_actor_verified');
assert.deepEqual(renderedStatus.lastResult.eligibilityReasons,['own_turn']);
assert.equal(renderedStatus.lastResult.partyLeadershipStatus,'not_required');
assert.equal(renderedStatus.lastResult.turnNo,4);
assert.equal(renderedStatus.lastResult.stateReadTurnNo,4);
assert.equal(renderedStatus.lastResult.localStateReadAgeMs,175);
assert.equal(renderedStatus.lastResult.candidateAvailability,'available');
assert.equal(renderedStatus.lastResult.candidateSetStatus,'completeness_unverified',
  'the UI must not turn an observed candidate count into a completeness claim');
assert.equal(renderedStatus.lastResult.legalActionCount,2);
assert.deepEqual(renderedStatus.lastResult.selectedAction,{
  status:'selected',actionType:'skill',candidateHandle:'candidate:0',
  selectionBasis:'live_hypothesis_conditional_modeled_world_min_score',targetCount:1
},'the panel preserves the sanitized per-decision candidate handle and selection basis');
assert.deepEqual(renderedStatus.lastResult.requestOutcome,
  {status:'disabled',requestSent:false});
assert.deepEqual(renderedStatus.lastResult.reconciliation,{status:'no_pending_submission'});
assert.deepEqual(renderedStatus.lastResult.multiWorldAnalysis,{
  schema:'r558_v2',
  aggregation:'maximin_over_enumerated_cells',
  probabilitiesAssigned:false,
  worldInventoryComplete:true,
  stateWorldCount:2,
  knownnessDigestWorldCount:2,
  opponentPolicyCount:3,
  completedCellCount:6,
  expectedCellCount:6,
  candidateOutcomeCount:12,
  gridComplete:true,
  missingCellCount:0,
  horizonPlies:4,
  recommendationStatus:'conditional_robust_candidate',
  qualification:'research_only_unqualified',
  liveSubmissionAuthorized:false
},'the installed panel renders the pre-sanitized bounded R558 planner summary');
assert.deepEqual(renderedStatus.lastResult.hypothesisAnalysis,{
  status:'conditional_live_analysis',
  worldCount:3,
  hypothesisSetComplete:false,
  probabilitiesAssigned:false,
  recommendation:{
    status:'conditional_live_candidate_in_incomplete_hypothesis_set',
    candidateHandle:'candidate:0',
    liveSubmissionAuthorized:false
  },
  rankedCandidates:[
    {
      candidateHandle:'candidate:0',
      scoreRange:{min:-0.25,max:0.75},
      rankRange:{best:1,worst:2}
    },
    ...Array.from({length:4},(_,index)=>({
      candidateHandle:'candidate:' + String(index + 1),
      scoreRange:{min:-0.2 + index * 0.01,max:0.3 + index * 0.01},
      rankRange:{best:2,worst:4}
    }))
  ],
  assumptions:[
    {
      assumption:'Poison may be absent, expired, or active at this response cursor.',
      evidenceClass:'simulator_assumption'
    },
    ...Array.from({length:7},(_,index)=>({
      assumption:'Bounded hypothesis assumption ' + String(index + 2),
      evidenceClass:'cross_source_inference'
    }))
  ]
}, 'the installed panel visibly preserves the full bounded conditional rank and assumption collections without inventing probabilities or submission permission');
assert.equal(renderedStatus.lastResult.hypothesisAnalysis.rankedCandidates.length,5,
  'the panel renders all five host-approved candidate summaries');
assert.equal(renderedStatus.lastResult.hypothesisAnalysis.assumptions.length,8,
  'the panel renders all eight host-approved assumption summaries');
assert.equal(renderedStatus.lastResult.hypothesisAnalysis.rankedCandidates[4].candidateHandle,'candidate:4',
  'the panel preserves the final candidate in the host bounded collection');
assert.equal(renderedStatus.lastError,'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET',
  'the rendered panel exposes the fixed diagnostic code, not the underlying exception');
assert.equal(renderedStatus.policy,'R455');
status={...status,lastResult:{
  ...status.lastResult,
  multiWorldAnalysis:{
    ...status.lastResult.multiWorldAnalysis,
    completedCellCount:5,
    gridComplete:false,
    missingCellCount:1
  }
}};
panel.refresh();
assert.match(decisionPreviewText.textContent,
  /Continuation grid: 2 state worlds × 3 opponent policies; 5\/6 cells completed; 1 cell\(s\) missing; 12 candidate outcomes\./,
  'the preview reports an incomplete continuation grid without implying coverage');
assert.doesNotMatch(decisionPreviewText.textContent, /6\/6 cells completed \(complete\)/);
status={...status,lastResult:{
  ...status.lastResult,
  selectedAction:{
    status:'withheld_unresolved_outcome',
    actionType:'not_observed',
    candidateHandle:null,
    selectionBasis:'not_observed',
    targetCount:0
  },
  hypothesisAnalysis:{
    ...status.lastResult.hypothesisAnalysis,
    recommendation:{
      status:'withheld_unresolved_action_outcomes',
      candidateHandle:null,
      liveSubmissionAuthorized:false
    },
    rankedCandidates:[{
      candidateHandle:'candidate:0',
      status:'outcome_unresolved',
      scoreRange:null,
      rankRange:null
    }]
  }
}};
panel.refresh();
const renderedUnresolvedOutcome=JSON.parse(host.children[3].textContent);
assert.deepEqual(renderedUnresolvedOutcome.lastResult.selectedAction,{
  status:'withheld_unresolved_outcome',
  actionType:'not_observed',
  candidateHandle:null,
  selectionBasis:'not_observed',
  targetCount:0
});
assert.deepEqual(renderedUnresolvedOutcome.lastResult.hypothesisAnalysis.rankedCandidates,[{
  candidateHandle:'candidate:0',
  status:'outcome_unresolved',
  scoreRange:null,
  rankRange:null
}]);
assert.equal(renderedUnresolvedOutcome.lastResult.hypothesisAnalysis.recommendation.status,
  'withheld_unresolved_action_outcomes');
assert.equal(renderedUnresolvedOutcome.lastResult.requestOutcome.requestSent,false);
assert.match(decisionPreviewText.textContent, /Engine abstained: action outcomes remain unresolved\./,
  'an unresolved outcome is presented as an abstention, not a failed or selected action');
assert.match(decisionPreviewText.textContent, /No hypothesis recommendation: modeled action outcomes are unresolved\./);
assert.doesNotMatch(decisionPreviewText.textContent, /Preview selection:/);
status={...status,lastResult:{
  ...status.lastResult,
  selectedAction:{
    status:'not_selected',
    actionType:'not_observed',
    candidateHandle:null,
    selectionBasis:'not_observed',
    targetCount:0
  },
  hypothesisAnalysis:{
    ...status.lastResult.hypothesisAnalysis,
    recommendation:{
      status:'not_observed',
      candidateHandle:null,
      liveSubmissionAuthorized:false
    }
  },
  multiWorldAnalysis:{
    ...status.lastResult.multiWorldAnalysis,
    recommendationStatus:'withheld_robust_tie'
  }
}};
panel.refresh();
assert.match(decisionPreviewText.textContent,
  /Engine abstained: robust multi-world comparison was tied\./,
  'a robust tie is presented as an abstention rather than an arbitrary choice');
assert.doesNotMatch(decisionPreviewText.textContent, /Preview selection:/);

assert.deepEqual(renderedStatus.turnCycleObservation,turnCycleSummary,
  'the mounted panel renders only the bounded, pre-sanitized R439 turn-cycle summary');
assert.equal(renderedStatus.turnCycleObservation.classificationCounts.timeout_ai_action_observed,1);
assert.equal(renderedStatus.turnCycleObservation.schedulerOrderCertified,false,
  'the panel does not promote an observed turn-cycle order to scheduler authority');
assert.equal(renderedStatus.turnCycleObservationError,null);

const completedGridPreview = readablePreview;
assert.ok(completedGridPreview.includes('6/6 cells completed (complete)'));
assert.ok(completedGridPreview.includes('candidate-set completeness unverified'));
status={...status,turnCycleObservationError:{
  status:'rejected_observation_only',
  phase:'r439_turn_cycle',
  requestSent:false
}};
const readsBeforeTurnCycleErrorRefresh=statusReads;
scheduledRefresh();
assert.ok(statusReads>readsBeforeTurnCycleErrorRefresh,
  'the panel refreshes a later R439 observation error without user interaction');
const renderedTurnCycleError=JSON.parse(host.children[3].textContent);
assert.deepEqual(renderedTurnCycleError.turnCycleObservation,turnCycleSummary,
  'an observation error does not discard the last accepted aggregate summary');
assert.deepEqual(renderedTurnCycleError.turnCycleObservationError,{
  status:'rejected_observation_only',
  phase:'r439_turn_cycle',
  requestSent:false
},'the panel projects only the fixed phase/status error contract');
const renderedText = JSON.stringify(renderedStatus);
for (const privateValue of ['PRIVATE_ACCOUNT_DETAIL','private-match-id','private-actor-id']) {
  assert.equal(renderedText.includes(privateValue),false,
    'rendered operational diagnostics must not expose private inputs or raw errors');
}
assert.equal(buttons['Start shadow'].disabled,true,'a running shadow session cannot start twice');
assert.equal(buttons.Start.disabled,true);
assert.equal(buttons['Run one decision'].disabled,true);
status={status:'authorized fixture',productionSubmissionEnabled:true,modelAccepted:true};
panel.refresh();
assert.equal(buttons.Start.disabled,false);
assert.equal(buttons['Run one decision'].disabled,false);
buttons.Start.click(); buttons['Run one decision'].click();
assert.deepEqual(calls,{start:1,startShadow:1,stop:1,tickNow:1});
assert.equal(panel.destroy(), true);
assert.equal(clearIntervalCalls, 1, 'destroy cancels the status refresh timer');
const readsAtDestroy = statusReads;
assert.equal(panel.destroy(), false, 'destroy is idempotent');
assert.equal(panel.refresh(), false, 'manual refresh after destroy is a no-op');
scheduledRefresh();
assert.equal(statusReads, readsAtDestroy,
  'a queued timer callback after destroy cannot read client state or rerender');
assert.equal(clearIntervalCalls, 1, 'the timer is cancelled exactly once');

const recoveryRoot = new Element('root');
let statusUnavailable = true;
let recoveryStopCalls = 0;
let recoveryStartCalls = 0;
let recoveryTickCalls = 0;
let recoveryShadowStartCalls = 0;
let recoveryRefresh = null;
const privateStatusFailure = 'PRIVATE_ACCOUNT_TOKEN_FROM_STATUS';
const privatePolicyFailure = 'PRIVATE_POLICY_TOKEN_FROM_POLICY';
const recoveryClient = {
  getStatus() {
    if (statusUnavailable) throw new Error(privateStatusFailure);
    return {
      status: 'shadow_running',
      shadowAvailable: true,
      shadowRunning: true,
      productionSubmissionEnabled: false,
      modelAccepted: false,
      killSwitchEngaged: true,
      requestSent: false
    };
  },
  getCompactPolicyInfo() {
    throw new Error(privatePolicyFailure);
  },
  start() { recoveryStartCalls++; },
  startShadow() { recoveryShadowStartCalls++; return true; },
  stop() { recoveryStopCalls++; return true; },
  tickNow() { recoveryTickCalls++; }
};
const recoveryPanel = context.mountVeyraStatusPanel({
  root: recoveryRoot,
  client: recoveryClient,
  documentRef: doc,
  setIntervalImpl(callback) { recoveryRefresh = callback; return { id: 2 }; },
  clearIntervalImpl() {}
});
const recoveryHost = recoveryRoot.children[0];
const recoveryStatus = recoveryHost.children[3];
const recoveryButtons = Object.fromEntries(
  recoveryHost.children[4].children.map(button => [button.textContent, button])
);
assert.match(recoveryHost.children[2].children[3].children[1].textContent,
  /Decision preview unavailable because current status could not be read/,
  'the decision preview degrades safely with the operational status panel');
assert.match(recoveryStatus.textContent, /VEYRA_PANEL_STATUS_UNAVAILABLE/,
  'a status accessor failure becomes a fixed symbolic panel diagnostic');
assert.equal(recoveryButtons.Start.disabled, true);
assert.equal(recoveryButtons['Start shadow'].disabled, true);
assert.equal(recoveryButtons['Run one decision'].disabled, true,
  'status uncertainty fails closed for every Start/decision control');
assert.equal(recoveryButtons.Stop.disabled, false,
  'Stop remains available while the host status accessor is unavailable');
assert.equal(recoveryStatus.textContent.includes(privateStatusFailure), false,
  'raw status accessor exceptions are never rendered');
assert.equal(recoveryStatus.textContent.includes(privatePolicyFailure), false);
recoveryButtons.Start.click();
recoveryButtons['Start shadow'].click();
recoveryButtons['Run one decision'].click();
assert.deepEqual({
  start: recoveryStartCalls,
  shadowStart: recoveryShadowStartCalls,
  tick: recoveryTickCalls
}, { start: 0, shadowStart: 0, tick: 0 },
'no start or decision operation is allowed while status cannot be read');
recoveryButtons.Stop.click();
assert.equal(recoveryStopCalls, 1,
  'Stop invokes the host directly without first requiring getStatus() to succeed');
assert.match(recoveryStatus.textContent, /VEYRA_PANEL_STATUS_UNAVAILABLE/);
statusUnavailable = false;
recoveryRefresh();
assert.match(recoveryStatus.textContent, /"status": "shadow_running"/,
  'the panel recovers automatically when the status accessor becomes available again');
assert.equal(recoveryStatus.textContent.includes(privatePolicyFailure), false,
  'informational policy lookup failures are isolated from the rendered status');
assert.equal(recoveryButtons.Stop.disabled, false);
assert.equal(recoveryPanel.destroy(), true);
assert.equal(recoveryPanel.destroy(), false);

// A failed first diagnostic render must not strand an attached panel or
// return a handle that the caller never had the chance to receive.
{
  const failedRenderRoot = new Element('root');
  const failedRenderClient = {
    getStatus: () => ({
      status: 'shadow_running',
      shadowAvailable: true,
      productionSubmissionEnabled: false,
      modelAccepted: false,
      lastResult: 1n
    }),
    stop() {}
  };
  assert.throws(() => context.mountVeyraStatusPanel({
    root: failedRenderRoot,
    client: failedRenderClient,
    documentRef: doc,
    setIntervalImpl() { throw new Error('the timer should not be reached'); },
    clearIntervalImpl() {}
  }), /BigInt/,
  'a failed initial status serialization is propagated to the mounting caller');
  assert.equal(failedRenderRoot.children.length, 1);
  assert.equal(failedRenderRoot.children[0].removed, true,
    'a failed initial render detaches the partial panel mount');
}

// Timer registration is part of mounting. A scheduler error must roll back
// the already-rendered host instead of leaving an inert panel with no handle.
{
  const failedTimerRoot = new Element('root');
  let timerRegistrationCalls = 0;
  const failedTimerClient = {
    getStatus: () => ({
      status: 'shadow_stopped',
      shadowAvailable: true,
      productionSubmissionEnabled: false,
      modelAccepted: false,
      killSwitchEngaged: true,
      requestSent: false
    })
  };
  assert.throws(() => context.mountVeyraStatusPanel({
    root: failedTimerRoot,
    client: failedTimerClient,
    documentRef: doc,
    setIntervalImpl() {
      timerRegistrationCalls += 1;
      throw new Error('synthetic refresh scheduler failure');
    },
    clearIntervalImpl() {}
  }), /synthetic refresh scheduler failure/,
  'refresh scheduler failures remain visible to the bootstrap owner');
  assert.equal(timerRegistrationCalls, 1);
  assert.equal(failedTimerRoot.children.length, 1);
  assert.equal(failedTimerRoot.children[0].removed, true,
    'a scheduler failure removes the rendered host before mount throws');
}

// Teardown must still remove the DOM host and become inert when the supplied
// timer-clearing function itself fails.
{
  const teardownRoot = new Element('root');
  let clearFailureCalls = 0;
  const teardownPanel = context.mountVeyraStatusPanel({
    root: teardownRoot,
    client: {
      getStatus: () => ({
        status: 'shadow_stopped',
        shadowAvailable: true,
        productionSubmissionEnabled: false,
        modelAccepted: false
      })
    },
    documentRef: doc,
    setIntervalImpl: () => ({ id: 'teardown-failure' }),
    clearIntervalImpl() {
      clearFailureCalls += 1;
      throw new Error('synthetic timer clear failure');
    }
  });
  const teardownHost = teardownRoot.children[0];
  assert.equal(teardownPanel.destroy(), true,
    'best-effort timer cleanup does not make panel teardown fail');
  assert.equal(clearFailureCalls, 1);
  assert.equal(teardownHost.removed, true,
    'the host is detached even when clearing its timer throws');
  assert.equal(teardownPanel.refresh(), false,
    'a panel remains inert after teardown cleanup failures');
  assert.equal(teardownPanel.destroy(), false,
    'teardown remains idempotent after a cleanup failure');
}

// The unattended matchmaking controls are independent of gameplay-write
// qualification, but remain disabled without a typed page adapter. A supported
// adapter can be enabled once and then managed from the same embedded panel.
{
  const matchmakingRoot = new Element('root');
  let matchmakingEnabled = false;
  let matchmakingStarts = 0;
  let matchmakingStops = 0;
  const matchmakingClient = {
    getStatus() {
      return {
        status: 'shadow_stopped',
        shadowAvailable: true,
        productionSubmissionEnabled: false,
        modelAccepted: false,
        matchmaking: {
          status: matchmakingEnabled ? 'checking_queue' : 'disabled',
          adapterAvailable: true,
          enabled: matchmakingEnabled,
          queueState: 'not_observed',
          pendingOperation: null,
          requestOutcome: 'not_sent',
          lastErrorCode: null
        }
      };
    },
    startUnattendedMatchmaking() {
      matchmakingStarts += 1;
      matchmakingEnabled = true;
      return true;
    },
    stopUnattendedMatchmaking() {
      matchmakingStops += 1;
      matchmakingEnabled = false;
      return true;
    }
  };
  const matchmakingPanel = context.mountVeyraStatusPanel({
    root: matchmakingRoot,
    client: matchmakingClient,
    documentRef: doc,
    setIntervalImpl: null,
    clearIntervalImpl: null
  });
  const matchmakingHost = matchmakingRoot.children[0];
  const matchmakingStatus = JSON.parse(matchmakingHost.children[3].textContent);
  const matchmakingButtons = Object.fromEntries(
    matchmakingHost.children[4].children.map(button => [button.textContent, button])
  );
  assert.deepEqual(matchmakingStatus.matchmaking, {
    status: 'disabled',
    adapterAvailable: true,
    enabled: false,
    queueState: 'not_observed',
    pendingOperation: null,
    requestOutcome: 'not_sent',
    lastErrorCode: null
  });
  assert.equal(matchmakingButtons['Enable unattended matchmaking'].disabled, false);
  assert.equal(matchmakingButtons['Disable unattended matchmaking'].disabled, true);
  matchmakingButtons['Enable unattended matchmaking'].click();
  assert.equal(matchmakingStarts, 1);
  assert.equal(matchmakingButtons['Enable unattended matchmaking'].disabled, true);
  assert.equal(matchmakingButtons['Disable unattended matchmaking'].disabled, false);
  matchmakingButtons['Disable unattended matchmaking'].click();
  assert.equal(matchmakingStops, 1);
  assert.equal(matchmakingButtons['Enable unattended matchmaking'].disabled, false);
  assert.equal(matchmakingButtons['Disable unattended matchmaking'].disabled, true);
  assert.equal(matchmakingPanel.destroy(), true);

  const unavailableRoot = new Element('root');
  const unavailablePanel = context.mountVeyraStatusPanel({
    root: unavailableRoot,
    client: {
      getStatus: () => ({
        status: 'shadow_stopped',
        shadowAvailable: true,
        productionSubmissionEnabled: false,
        modelAccepted: false,
        matchmaking: {
          status: 'adapter_unavailable',
          adapterAvailable: false,
          enabled: false,
          queueState: 'not_observed',
          pendingOperation: null,
          requestOutcome: 'not_sent',
          lastErrorCode: null
        }
      })
    },
    documentRef: doc,
    setIntervalImpl: null,
    clearIntervalImpl: null
  });
  const unavailableButtons = Object.fromEntries(
    unavailableRoot.children[0].children[4].children.map(button => [button.textContent, button])
  );
  assert.equal(unavailableButtons['Enable unattended matchmaking'].disabled, true,
    'the installed shadow page cannot initiate matchmaking without an approved adapter');
  assert.equal(unavailableButtons['Disable unattended matchmaking'].disabled, true);
  unavailablePanel.destroy();
}

console.log('UI panel smoke passed; live status refresh cleans up on destroy; production remains locked');
