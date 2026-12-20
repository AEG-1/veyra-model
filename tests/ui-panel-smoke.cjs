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
let removeFromPageCalls = 0;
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
  tickNow:()=>calls.tickNow++,
  removeFromPage:()=>{ removeFromPageCalls++; return true; }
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
assert.equal(buttons['Remove from this page'].disabled,false,
  'the installed controller exposes a separate page-scoped teardown');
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
const responseEventSequenceSummary = {
  status:'observed',
  sameResponseBound:true,
  responseCursorStatus:'contiguous_response_batch_only',
  eventCount:3,
  supportedEventKindCount:1,
  unrecognizedEventKindCount:0,
  unresolvedEventKindCount:2,
  actorRosterBoundCount:1,
  actorIdentityUnresolvedCount:2,
  targetRosterBoundCount:1,
  targetIdentityUnresolvedCount:2,
  actionChronologyAuthenticated:false,
  decisionPointReady:false,
  wprReady:false,
  likelihoodsAssigned:false,
  observationOnly:true,
  extraNetworkRequests:0,
  strategicDecisionAuthorized:false,
  fullMatchHistoryCertified:false,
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
  responseEventSequence:responseEventSequenceSummary,
  // These are the already-sanitized host diagnostics. The panel should make
  // their important distinctions visible without inventing server evidence.
  lastResult:{
    status:'shadow_only',
    actorTurnStatus:'current_viewer_actor_verified',
    eligibilityReasons:['own_turn'],
    partyLeadershipStatus:'not_required_1v1',
    turnNo:4,
    stateReadTurnNo:4,
    localStateReadAgeMs:175,
    sourceWatermark:{
      status:'same_response_bound',source:'same_origin_state_get',pageMatchBound:true,
      actorSide:'ally',responseTurnNo:4,decisionTurnNo:4,localStateReadAgeMs:175,
      freshnessLimitMs:1300
    },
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
          status:'ranked',
          scoreRange:{min:-0.25,max:0.75},
          rankRange:{best:1,worst:2},
          availability:{presentWorldCount:3,totalWorldCount:3},
          availabilityByWorld:[{
            worldIndex:0,status:'available',
            candidatePresentation:{
              actionType:'skill',skillKind:'atk',targetCount:2,targetBinding:'multiple_targets',
              tokenCost:4,tokenCostEvidence:'canonical_fixed_game_rule',readinessStatus:'ready',
              readinessGates:{
                cooldown:'satisfied',charges:'satisfied',ultimateReadiness:'not_applicable',
                resourceReadiness:'satisfied',statusRestrictions:'satisfied',
                modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
              }
            ,
              actorCombatProfileObservation:{
                schema:'veyra.current_viewer_combat_profile_preview.r244.v1',
                source:'pvp_battle_state.php',authority:'observational_only_not_legality',
                status:'incomplete',knownFieldCount:6,fieldCount:7,
                fields:[
                  {engineField:'attackCore',sourceField:'attack_core_effective',sourceState:'number_zero',value:0},
                  {engineField:'attackEquipment',sourceField:'equipment_attack',sourceState:'number_positive',value:12},
                  {engineField:'petAttackContribution',sourceField:'pet_attack_contribution',sourceState:'number_positive',value:3},
                  {engineField:'defenseCore',sourceField:'defense_core_effective',sourceState:'number_positive',value:25},
                  {engineField:'defenseEquipment',sourceField:'equipment_defense',sourceState:'number_zero',value:0},
                  {engineField:'petDefenseContribution',sourceField:'pet_defense_contribution',sourceState:'number_positive',value:8},
                  {engineField:'petDefenseRaw',sourceField:'pet_defense_raw_total',sourceState:'absent'}
                ]
              },
              currentViewerDescriptorObservation:{
                source:'same_response_current_viewer_me_skills',
                authority:'observational_only_not_legality',
                cooldownRemaining:{status:'observed',value:0,sourceState:'number_zero'},
                chargesRemaining:{status:'observed',value:2,sourceState:'numeric_string_positive'},
                available:{status:'observed',value:false,sourceState:'boolean_false'},
                privateSourceWireState:'private-raw-wire-value'
              }},
            candidateDisposition:{
              status:'available',candidateOrigin:'baseline_current_viewer_candidate',
              candidateDerivedFromHypothesis:false,legalityStatus:'verified_current_viewer_provider',
              skillStatus:'available',targetStatus:'eligible',
              readinessGates:{
                cooldown:'satisfied',charges:'satisfied',ultimateReadiness:'not_applicable',
                resourceReadiness:'satisfied',statusRestrictions:'satisfied',
                modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
              },
              hypothesisAssumptions:[{
                assumption:'Poison may be active in this mechanics world.',
                evidenceClass:'simulator_assumption'
              }]
            }
          }, {
            worldIndex:1,status:'available',
            candidatePresentation:{
              actionType:'skill',skillKind:'atk',targetCount:1,targetBinding:'single_target',
              tokenCost:0,tokenCostEvidence:'canonical_fixed_game_rule',readinessStatus:'unknown',
              readinessGates:{
                cooldown:'unknown',charges:'satisfied',ultimateReadiness:'not_applicable',
                resourceReadiness:'satisfied',statusRestrictions:'satisfied',
                modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
              },
              actorCombatProfileObservation:{
                schema:'veyra.current_viewer_combat_profile_preview.r244.v1',
                source:'pvp_battle_state.php',authority:'observational_only_not_legality',
                status:'incomplete',knownFieldCount:6,fieldCount:7,
                fields:[
                  {engineField:'attackCore',sourceField:'attack_core_effective',sourceState:'number_zero',value:0},
                  {engineField:'attackEquipment',sourceField:'equipment_attack',sourceState:'number_positive',value:12},
                  {engineField:'petAttackContribution',sourceField:'pet_attack_contribution',sourceState:'number_positive',value:3},
                  {engineField:'defenseCore',sourceField:'defense_core_effective',sourceState:'number_positive',value:25},
                  {engineField:'defenseEquipment',sourceField:'equipment_defense',sourceState:'number_zero',value:0},
                  {engineField:'petDefenseContribution',sourceField:'pet_defense_contribution',sourceState:'number_positive',value:8},
                  {engineField:'petDefenseRaw',sourceField:'pet_defense_raw_total',sourceState:'absent'}
                ]
              },
              currentViewerDescriptorObservation:{
                source:'same_response_current_viewer_me_skills',
                authority:'observational_only_not_legality',
                cooldownRemaining:{status:'inherited',value:null,sourceState:'inherited'},
                chargesRemaining:{status:'present_without_value',value:null,sourceState:'null'},
                available:{status:'invalid_source_state',value:null,sourceState:'private-raw-wire-value'}
              }
            },
            candidateDisposition:{
              status:'available',candidateOrigin:'hypothesis_modified_candidate',
              candidateDerivedFromHypothesis:true,legalityStatus:'conditional_inferred_hypothesis_candidate',
              skillStatus:'available',targetStatus:'eligible',
              readinessGates:{
                cooldown:'unknown',charges:'satisfied',ultimateReadiness:'not_applicable',
                resourceReadiness:'satisfied',statusRestrictions:'satisfied',
                modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
              },
              hypothesisAssumptions:[{
                assumption:'A second mechanics world modifies target and readiness conditions.',
                evidenceClass:'simulator_assumption'
              }]
            }
          }]
        },
        ...Array.from({length:4},(_,index)=>({
          candidateHandle:'candidate:' + String(index + 1),
          status:'conditionally_available_or_unscored',
          scoreRange:{min:-0.2 + index * 0.01,max:0.3 + index * 0.01},
          rankRange:{best:2,worst:4},
          availability:{presentWorldCount:2,totalWorldCount:3}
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
status.lastResult.currentViewerReadinessRankings = {
  schema:'veyra.strategic_current_viewer_readiness_hypothesis_rankings.v2',
  status:'withheld_readiness_interpretation_sensitivity',
  source:'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
  authority:'observational_only_not_legality',
  rankingMetric:'highest_worst_case_policy_score_across_mechanics_worlds',
  observationCoverage:{
    complete:true,totalCandidateCount:3,boundCandidateCount:2,
    fullyObservedCandidateCount:2,candidateSetStableAcrossMechanicsWorlds:false,
    mechanicsExcludedCandidateCount:1,unknownFieldCount:0
  },
  readinessRankings:[
    {id:'descriptor_ignored',status:'unique_best_under_interpretation',candidateCount:2,
      mechanicsExcludedCandidateCount:1,rankedCandidateCount:2,candidateRankings:[
        {candidateIndex:0,rank:1,worstCaseScore:0.75},
        {candidateIndex:1,rank:2,worstCaseScore:0.25}
      ]},
    {id:'positive_cooldown_blocks',status:'unique_best_under_interpretation',candidateCount:1,
      mechanicsExcludedCandidateCount:1,rankedCandidateCount:1,candidateRankings:[
        {candidateIndex:1,rank:1,worstCaseScore:0.25}
      ]},
    {id:'zero_charges_blocks',status:'unique_best_under_interpretation',candidateCount:2,
      mechanicsExcludedCandidateCount:1,rankedCandidateCount:2,candidateRankings:[
        {candidateIndex:0,rank:1,worstCaseScore:0.75},
        {candidateIndex:1,rank:2,worstCaseScore:0.25}
      ]},
    {id:'explicit_unavailable_blocks',status:'withheld_incomplete_readiness_evidence',candidateCount:1,
      mechanicsExcludedCandidateCount:1,rankedCandidateCount:1,candidateRankings:[
        {candidateIndex:0,rank:1,worstCaseScore:0.75}
      ]},
    {id:'any_observed_block',status:'withheld_incomplete_readiness_evidence',candidateCount:0,
      mechanicsExcludedCandidateCount:1,rankedCandidateCount:0,candidateRankings:[]}
  ],
  recommendation:{
    status:'withheld_readiness_interpretation_sensitivity',
    candidateIndex:null,liveSubmissionAuthorized:false
  },
  probabilitiesAssigned:false,liveSubmissionAuthorized:false
};
status.lastResult.currentViewerReadinessSelection = {
  schema:'veyra.strategic_current_viewer_readiness_hypothesis_selection.v2',
  status:'withheld_no_candidate_common_to_all_mechanics_worlds',
  reasonCode:'no_candidate_is_present_with_a_resolved_outcome_in_every_mechanics_world',
  candidateCount:3,commonCandidateCount:0,excludedCandidateCount:3,
  mechanicsExcludedCandidateCount:1,candidateSelected:false,
  probabilitiesAssigned:false,liveSubmissionAuthorized:false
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
assert.equal(host.children[3].textContent.includes('"sourceWatermark"'),true,
  'the diagnostic JSON exposes a minimized same-response source watermark');
assert.equal(host.children[3].textContent.includes('"tokenCost": 4'),true,
  'the diagnostic JSON retains fixed-rule token cost without exposing action names');
assert.equal(host.children[3].textContent.includes('"Slash"'),false,
  'the panel does not display a private skill identity');
assert.equal(decisionPreviewText.textContent.includes('candidate:0'),false,
  'opaque candidate handles stay out of the visible evidence preview');
assert.equal(host.children[3].textContent.includes('candidate:0'),false,
  'opaque candidate handles stay out of the host diagnostic status projection');
assert.equal(decisionPreviewText.textContent.includes('private-target-id'),false,
  'private target identities stay out of the visible evidence preview');
assert.equal(host.children[3].textContent.includes('"no_pending_submission"'),true,
  'the panel shows reconciliation status');
assert.equal(decisionPreviewText.textContent.includes('private-raw-wire-value'),false,
  'unrecognized source-wire labels and unrelated descriptor fields are withheld');
// The view layer independently bounds an ordinal against the same source
// candidate-union count. A malformed or stale upstream projection must not
// display a candidate that does not exist in the current response.
{
  const readiness = status.lastResult.currentViewerReadinessRankings;
  const originalCoverage = readiness.observationCoverage;
  const originalProfiles = readiness.readinessRankings;
  readiness.observationCoverage = {
    ...originalCoverage,
    complete: true,
    totalCandidateCount: 1
  };
  readiness.readinessRankings = [{
    id: 'descriptor_ignored',
    status: 'unique_best_under_interpretation',
    candidateCount: 1,
    rankedCandidateCount: 1,
    candidateRankings: [{ candidateIndex: 1, rank: 1, worstCaseScore: 0.9 }]
  }];
  panel.refresh();
  assert.doesNotMatch(decisionPreviewText.textContent, /Candidate 2: readiness rank 1/,
    'the panel must suppress ordinals outside the source candidate union');
  readiness.observationCoverage = originalCoverage;
  readiness.readinessRankings = originalProfiles;
  panel.refresh();
}

const readablePreview = decisionPreviewText.textContent;
assert.ok(readablePreview.includes(
  'Latest Shadow error: GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET.'
), 'the readable preview exposes only a fixed symbolic host error code');
assert.ok(readablePreview.includes(
  'State refresh: 3 reconnect attempt(s) recorded; next state read retry in 30000 ms.'
), 'the preview explains the bounded reconnect count and scheduled retry delay');
for (const expected of [
  'Turn-cycle observations (R439; log segments only): 1 owner-turn segment; 1 action; 1 timeout marker; 0 explicit skips; 0 unassigned events.',
  'Observed turn classifications: 1 timeout-associated AI action.',
  'History coverage: the observed batch begins at log zero; complete match history is not certified.',
  'Observation boundary: scheduler order, blank rotations, future opponent actions, server legality, training eligibility, and permission to submit are not established.',
  'Response-event observations (R246/R248; same-response only): 3 events; 1 supported kind; 0 unrecognized kinds; 2 kinds unresolved; actor roster joins 1 bound / 2 unresolved; target roster joins 1 bound / 2 unresolved; cursor contiguous response batch only.',
  'Response ordering boundary: new_logs array position is response-local only; authenticated action/gameplay order, decision-point readiness, WPR readiness and likelihoods are not established.'
]) {
  assert.ok(readablePreview.includes(expected), 'human preview surfaces only bounded R439 aggregate evidence: ' + expected);
}

// A response-event summary claiming chronology or readiness must be withheld.
const acceptedResponseEventSummary = status.responseEventSequence;
status = {
  ...status,
  responseEventSequence: { ...responseEventSequenceSummary, actionChronologyAuthenticated: true }
};
panel.refresh();
assert.doesNotMatch(decisionPreviewText.textContent, /Response-event observations \(R246\/R248/,
  'the panel must not render a sequence that claims authenticated action chronology');
status = { ...status, responseEventSequence: acceptedResponseEventSummary };
panel.refresh();

// Turn-cycle evidence is independent from a decision result: an observation can
// be useful even when the current response has no actor-bound decision preview.
const savedLastResult = status.lastResult;
status = { ...status, lastResult: null };
panel.refresh();
assert.match(decisionPreviewText.textContent, /Turn-cycle observations \(R439; log segments only\): 1 owner-turn segment;/);
assert.match(decisionPreviewText.textContent, /No decision preview yet/);
assert.match(decisionPreviewText.textContent,
  /Response-event observations \(R246\/R248; same-response only\): 3 events;/,
  'response-event evidence remains visible without a decision result');

// A summary that claims scheduler authority is not a valid observation-only
// projection and must not be rendered as if it came from the R439 host contract.
status = {
  ...status,
  lastResult: savedLastResult,
  turnCycleObservation: { ...turnCycleSummary, schedulerOrderCertified: true }
};
panel.refresh();
assert.doesNotMatch(decisionPreviewText.textContent, /Turn-cycle observations \(R439/);
status = {
  ...status,
  turnCycleObservation: { ...turnCycleSummary, accepted: false }
};
panel.refresh();
assert.doesNotMatch(decisionPreviewText.textContent, /Turn-cycle observations \(R439/,
  'an internally rejected batch cannot be displayed as accepted observations');
status = { ...status, turnCycleObservation: turnCycleSummary };
panel.refresh();
for (const expected of [
  'Actor mapping: verified for turn 4.',
  'Source watermark: same-origin state GET; page match pinned; actor side ally; response turn 4 = Engine turn 4.',
  'Engine candidates: 2 returned; candidate-set completeness unverified.',
  'Preview selection: skill action to 1 target.',
  'Selection basis: conditional choice across modeled worlds.',
  'Mechanics hypotheses: 3 worlds; set incomplete; no probabilities assigned.',
  'Any hypothesis recommendation is conditional on an incomplete set of modeled mechanics.',
  'Modeled candidate summaries (rank and score ranges across the analyzed set):',
  'Candidate 1 (preview selection): rank 1–2; score -0.25 to 0.75; availability 3/3 modeled worlds.',
  'Candidate 1 world 1 current-viewer descriptor (same-response; informational only): cooldown remaining 0 (wire number_zero); charges remaining 2 (wire numeric_string_positive); UI availability hint false (wire boolean_false); not used as a legality gate.',
  'Candidate 1 world 2 current-viewer descriptor (same-response; informational only): cooldown remaining inherited; value withheld (wire inherited); charges remaining present; value unavailable (wire null); UI availability hint has inconsistent source metadata; value withheld; not used as a legality gate.',
  'Candidate 1 world 1 action: attack skill; 2 targets (target IDs hidden); token cost 4 (canonical fixed rule); readiness ready.',
  'Candidate 1 world 1 readiness gates: cooldown=satisfied, charges=satisfied, ultimateReadiness=not_applicable, resourceReadiness=satisfied, statusRestrictions=satisfied, modeRestrictions=satisfied, skillSpecificRestrictions=satisfied.',
  'Candidate 1 world 1: available; baseline candidate; legality verified by current-viewer provider; target eligible.',
  'Candidate 1 world 2: available; hypothesis-modified candidate; legality inferred conditionally in this hypothesis world; target eligible.',
  'Candidate 1 world 2 action: attack skill; 1 target (target IDs hidden); token cost 0 (canonical fixed rule); readiness unknown.',
  'Candidate 1 world 2 readiness gates: cooldown=unknown, charges=satisfied, ultimateReadiness=not_applicable, resourceReadiness=satisfied, statusRestrictions=satisfied, modeRestrictions=satisfied, skillSpecificRestrictions=satisfied.',
  'Candidate 1 assumption (simulator assumption): Poison may be active in this mechanics world.',
  'Candidate 2: rank 2–4; score -0.2 to 0.3; availability 2/3 modeled worlds; ranges cover present worlds only.',
  'Continuation grid: 2 state worlds × 3 opponent policies; 6/6 cells completed (complete); 12 candidate outcomes.',
  'Continuation horizon: 4 plies.',
  'Cross-world comparison: maximin over enumerated cells.',
  'Continuation scenarios are unweighted; no probabilities are assigned.',
  'Planner status: research-only and unqualified.',
  'Current-viewer readiness sensitivity (same-response me.skills; observational only, not legality):',
  'Robust readiness selection withheld: no candidate is present in every mechanics world. A separately qualified conditional mechanics-world recommendation, when present, is reported independently.',
  'Observation coverage: complete; 2/3 candidates present in every mechanics world and readiness-bound; 2 fully observed; 0 unknown readiness fields.',
  '1 union candidate(s) appear only in a subset of mechanics worlds and are excluded from robust readiness rankings.',
  '  descriptor ignored: 2 eligible; unique best under this interpretation.',
  '    Candidate 1: readiness rank 1; worst-case policy score 0.75.',
  '  positive cooldown blocks: 1 eligible; unique best under this interpretation.',
  '    Candidate 2: readiness rank 1; worst-case policy score 0.25.',
  '  explicit unavailable blocks: 1 eligible; withheld: readiness evidence incomplete.',
  'These are unweighted readiness interpretations over Native candidates present in every modeled mechanics world. Partial-world union candidates remain in mechanics diagnostics and are excluded from the robust readiness intersection. They do not change legality, assign probabilities, or authorize action submission.',
  'Last decoded state response: 175 ms ago (local elapsed time).',
  'Gameplay action request: not sent.'
]) {
  assert.ok(readablePreview.includes(expected),
    'decision preview should explain: ' + expected + '\nActual preview:\n' + readablePreview);
}
  assert.ok(readablePreview.includes('Candidate 2: rank 2–4; score -0.2 to 0.3; availability 2/3 modeled worlds; ranges cover present worlds only.'),
  'the preview includes the next candidate and qualifies its partial-world range');
  assert.equal((readablePreview.match(/^Candidate [1-5](?: \(preview selection\))?:/gm) || []).length, 5,
    'the preview renders all five available host-bounded candidates');
  assert.ok(readablePreview.includes('Candidate 5: rank 2–4; score -0.17 to 0.33; availability 2/3 modeled worlds; ranges cover present worlds only.'),
    'the fifth summary remains visible at the end of the five-row display bound');

// The R1387 mode overlay is an adjacent product consumer of the exact
// source-bound allowed_modes projection. Render both a known nonempty
// interpretation and an incomplete one without promoting either to legality.
{
  const readiness = status.lastResult.currentViewerReadinessRankings;
  const originalModeSensitivity = readiness.currentViewerModeSensitivity;
  readiness.currentViewerModeSensitivity = {
    schema: 'veyra.strategic_current_viewer_mode_hypothesis_rankings.r1.v1',
    status: 'complete',
    source: 'same-response pvp_battle_state.php me.skills.allowed_modes',
    authority: 'observational_only_not_legality',
    interpretation: 'counterfactual_candidate_suppression_only',
    currentMode: 'solo',
    observationCoverage: {
      totalCandidateCount: 2,
      boundCandidateCount: 2,
      knownCandidateCount: 2,
      unknownCandidateHandles: [],
      unboundCandidateHandles: [],
      unscoredCandidateHandles: []
    },
    modeHypotheses: [
      {
        id: 'descriptor_ignored',
        status: 'unique_best_under_interpretation',
        candidateCount: 2,
        candidateRankings: [
          { candidateHandle: 'opaque-mode-candidate-one', candidateIndex: 0, rank: 1, worstCaseScore: 0.75 },
          { candidateHandle: 'opaque-mode-candidate-two', candidateIndex: 1, rank: 2, worstCaseScore: 0.25 }
        ]
      },
      {
        id: 'known_allowed_modes_exclude_other_mode',
        status: 'unique_best_under_observed_mode_interpretation',
        candidateCount: 1,
        candidateRankings: [
          { candidateHandle: 'opaque-mode-candidate-two', candidateIndex: 1, rank: 1, worstCaseScore: 0.25 }
        ],
        blockedCandidateHandles: ['opaque-mode-candidate-one'],
        unknownCandidateHandles: [],
        unboundCandidateHandles: [],
        unscoredCandidateHandles: []
      }
    ],
    probabilitiesAssigned: false,
    liveSubmissionAuthorized: false
  };
  panel.refresh();
  const modePreview = decisionPreviewText.textContent;
  for (const expected of [
    'Current-viewer mode sensitivity (same-response me.skills.allowed_modes; observational only, not legality):',
    'Current mode: solo (derived from the complete same-response roster shape).',
    'Mode evidence coverage: 2/2 candidates bound; 2 known; 0 unknown; 0 unbound; 0 unscored.',
    '  descriptor ignored: 2 eligible; unique best under this interpretation.',
    '    Candidate 1: mode rank 1; worst-case policy score 0.75.',
    '  known nonempty allowed_modes interpretation: 1 eligible; unique best under observed mode interpretation.',
    '    1 candidate(s) excluded only in this observational interpretation.',
    '    Candidate 2: mode rank 1; worst-case policy score 0.25.',
    'These unweighted mode interpretations do not change Native legal actions, assign probabilities, establish server legality, or authorize action submission.'
  ]) {
    assert.ok(modePreview.includes(expected),
      'the mode preview should explain: ' + expected + '\\nActual preview:\\n' + modePreview);
  }
  assert.equal(modePreview.includes('opaque-mode-candidate'), false,
    'opaque candidate handles are never displayed by the mode projection');

  readiness.currentViewerModeSensitivity = {
    schema: 'veyra.strategic_current_viewer_mode_hypothesis_rankings.r1.v1',
    status: 'withheld_incomplete_allowed_modes_evidence',
    source: 'same-response pvp_battle_state.php me.skills.allowed_modes',
    authority: 'observational_only_not_legality',
    interpretation: 'counterfactual_candidate_suppression_only',
    currentMode: 'team',
    observationCoverage: {
      totalCandidateCount: 2,
      boundCandidateCount: 1,
      knownCandidateCount: 1,
      unknownCandidateHandles: ['opaque-unknown-mode-candidate'],
      unboundCandidateHandles: [],
      unscoredCandidateHandles: []
    },
    modeHypotheses: [
      {
        id: 'descriptor_ignored',
        status: 'unique_best_under_interpretation',
        candidateCount: 2,
        candidateRankings: [
          { candidateHandle: 'opaque-mode-candidate-one', candidateIndex: 0, rank: 1, worstCaseScore: 0.75 },
          { candidateHandle: 'opaque-mode-candidate-two', candidateIndex: 1, rank: 2, worstCaseScore: 0.25 }
        ]
      },
      {
        id: 'known_allowed_modes_exclude_other_mode',
        status: 'withheld_incomplete_allowed_modes_evidence',
        candidateCount: 1,
        candidateRankings: [],
        blockedCandidateHandles: [],
        unknownCandidateHandles: ['opaque-unknown-mode-candidate'],
        unboundCandidateHandles: [],
        unscoredCandidateHandles: []
      }
    ],
    probabilitiesAssigned: false,
    liveSubmissionAuthorized: false
  };
  panel.refresh();
  const incompleteModePreview = decisionPreviewText.textContent;
  assert.ok(incompleteModePreview.includes(
    'Mode evidence coverage: 1/2 candidates bound; 1 known; 1 unknown; 0 unbound; 0 unscored.'),
  'unknown descriptor rows remain explicitly counted');
  assert.ok(incompleteModePreview.includes(
    'known nonempty allowed_modes interpretation: 1 eligible; withheld: allowed-modes evidence incomplete.'),
  'incomplete mode evidence withholds only that interpretation');
  assert.ok(incompleteModePreview.includes(
    'descriptor ignored: 2 eligible; unique best under this interpretation.'),
  'the descriptor-ignored baseline remains visible when mode evidence is unknown');
  assert.equal(incompleteModePreview.includes('opaque-unknown-mode-candidate'), false,
    'unknown candidate handles remain private in the UI');
  readiness.currentViewerModeSensitivity = originalModeSensitivity;
  panel.refresh();
}

// Mechanics attached to a candidate union may differ by hypothesis world.
// Render every retained row and preserve the world-specific targets, costs,
// readiness gates and evidence disposition.
{
  const baseStatus = status;
  const baseCandidate = baseStatus.lastResult.hypothesisAnalysis.rankedCandidates[0];
  const world0 = baseCandidate.availabilityByWorld[0];
  const world1 = {
    ...world0,
    worldIndex:1,
    candidatePresentation:{
      ...world0.candidatePresentation,
      targetCount:1,
      targetBinding:'single_target',
      tokenCost:6,
      readinessStatus:'unknown',
      readinessGates:{
        ...world0.candidatePresentation.readinessGates,
        charges:'unknown'
      }
    ,
      currentViewerDescriptorObservation:{
        source:'same_response_current_viewer_me_skills',
        authority:'observational_only_not_legality',
        cooldownRemaining:{status:'observed',value:0,sourceState:'number_zero'},
        chargesRemaining:{status:'observed',value:2,sourceState:'numeric_string_positive'},
        available:{status:'observed',value:false,sourceState:'boolean_false'}
      }},
    candidateDisposition:{
      ...world0.candidateDisposition,
      candidateOrigin:'hypothesis_modified_candidate',
      candidateDerivedFromHypothesis:true,
      legalityStatus:'conditional_inferred_hypothesis_candidate',
      hypothesisAssumptions:[{
        assumption:'Token cost and target availability may differ in this mechanics world.',
        evidenceClass:'cross_source_inference'
      }]
    }
  };
  const world2 = { ...world0, worldIndex:2 };
  status = {
    ...baseStatus,
    lastResult:{
      ...baseStatus.lastResult,
      hypothesisAnalysis:{
        ...baseStatus.lastResult.hypothesisAnalysis,
        rankedCandidates:[
          {
            ...baseCandidate,
            availability:{presentWorldCount:3,totalWorldCount:3},
            availabilityByWorldCount:3,
            availabilityByWorld:[world0,world1,world2]
          },
          ...baseStatus.lastResult.hypothesisAnalysis.rankedCandidates.slice(1)
        ]
      }
    }
  };
  panel.refresh();
  assert.match(decisionPreviewText.textContent,
    /Candidate 1 world 2 action: attack skill; 1 target \(target IDs hidden\); token cost 6 \(canonical fixed rule\); readiness unknown\./,
    'the preview shows the modified world’s own target/cost/readiness');
  assert.match(decisionPreviewText.textContent,
    /Candidate 1 world 2 readiness gates: .*charges=unknown/,
    'the preview shows that world’s distinct readiness gate');
  assert.match(decisionPreviewText.textContent,
    /Candidate 1 world 3: available;/,
    'the preview does not truncate the candidate union after two worlds');
  status = baseStatus;
  panel.refresh();
}

// The host bounds candidate world detail at 16 rows. The panel renders the
// entire retained prefix and tells the user when more modeled worlds exist.
{
  const baseStatus = status;
  const baseCandidate = baseStatus.lastResult.hypothesisAnalysis.rankedCandidates[0];
  const firstWorld = baseCandidate.availabilityByWorld[0];
  const eighteenWorlds = Array.from({length:18},(_,index)=>({ ...firstWorld, worldIndex:index }));
  status = {
    ...baseStatus,
    lastResult:{
      ...baseStatus.lastResult,
      hypothesisAnalysis:{
        ...baseStatus.lastResult.hypothesisAnalysis,
        rankedCandidates:[{
          ...baseCandidate,
          availability:{presentWorldCount:18,totalWorldCount:18},
          availabilityByWorldCount:18,
          availabilityByWorld:eighteenWorlds
        },...baseStatus.lastResult.hypothesisAnalysis.rankedCandidates.slice(1)]
      }
    }
  };
  panel.refresh();
  assert.match(decisionPreviewText.textContent,/Candidate 1 world 16: available;/,
    'the final host-retained world row is rendered');
  assert.match(decisionPreviewText.textContent,
    /Candidate 1 world details: 16 of 18 modeled worlds shown; display is capped at 16\./,
    'the panel discloses the omitted detail tail');
  assert.doesNotMatch(decisionPreviewText.textContent,/Candidate 1 world 17:/,
    'the panel does not exceed the 16-world host bound');
  status = baseStatus;
  panel.refresh();
}


// A stale or unbound source watermark makes the panel withhold all ranked
// candidates even when a caller supplies candidate rows alongside it.
{
  const boundSnapshot = status;
  status = {
    ...boundSnapshot,
    lastResult: {
      ...boundSnapshot.lastResult,
      sourceWatermark: {
        ...boundSnapshot.lastResult.sourceWatermark,
        status:'turn_mismatch',responseTurnNo:4,decisionTurnNo:5
      }
    }
  };
  panel.refresh();
  assert.ok(decisionPreviewText.textContent.includes(
    'Source watermark: not verified for this exact response; ranked candidates and selection withheld.'));
  assert.equal(decisionPreviewText.textContent.includes('Candidate 1 ('),false,
    'a stale source never renders an actionable-looking candidate ranking');
  assert.equal(decisionPreviewText.textContent.includes('Current-viewer readiness sensitivity'),false,
    'readiness sensitivity is withheld with the stale source watermark');
  assert.equal(decisionPreviewText.textContent.includes('Gameplay action request: not sent.'),true);
  // Defense in depth: even if a producer leaves the status marked bound,
  // the panel independently checks the explicit local-age limit.
  status = {
    ...boundSnapshot,
    lastResult: {
      ...boundSnapshot.lastResult,
      sourceWatermark: {
        ...boundSnapshot.lastResult.sourceWatermark,
        status:'same_response_bound',
        localStateReadAgeMs:1301,
        freshnessLimitMs:1300
      }
    }
  };
  panel.refresh();
  assert.ok(decisionPreviewText.textContent.includes(
    'Source watermark: cached state response is stale; ranked candidates and selection withheld.'));
  assert.equal(decisionPreviewText.textContent.includes('Candidate 1 ('),false,
    'the panel does not render candidates when a nominally bound source has aged out');
  status = boundSnapshot;
  panel.refresh();
}

let largeUnionStatusProjection;

// The producer ranks the union of candidates across worlds. That union can
// exceed the per-world 10,000-candidate limit, so the display cap must apply
// to rows read/rendered, not to the total rankedCandidates array length.
{
  const rankedRows = status.lastResult.hypothesisAnalysis.rankedCandidates;
  const largeRankedUnion = new Array(256 * 10000);
  for (let index = 0; index < 5; index += 1) {
    Object.defineProperty(largeRankedUnion, String(index), {
      configurable: true,
      enumerable: true,
      writable: true,
      value: rankedRows[index]
    });
  }
  let beyondDisplayBoundGetterCalls = 0;
  Object.defineProperty(largeRankedUnion, '5', {
    configurable: true,
    enumerable: true,
    get() {
      beyondDisplayBoundGetterCalls += 1;
      throw new Error('preview read beyond its five-row bound');
    }
  });
  const largeUnionBaseResult = status.lastResult;
  const largeUnionResult = {
    ...largeUnionBaseResult,
    hypothesisAnalysis: {
      ...largeUnionBaseResult.hypothesisAnalysis,
      rankedCandidates: largeRankedUnion
    }
  };
  // The status JSON projection stays bounded and preserves the rest of the
  // verified actor/turn diagnostics; the UI preview still reads the original
  // large union and must inspect only its first five rows.
  largeUnionStatusProjection = {
    ...largeUnionBaseResult,
    hypothesisAnalysis: {
      ...largeUnionBaseResult.hypothesisAnalysis,
      rankedCandidates: rankedRows
    }
  };
  status = { ...status, lastResult: largeUnionResult };
  panel.refresh();
  assert.match(decisionPreviewText.textContent,
    /Candidate 1 \(preview selection\): rank 1–2; score -0\.25 to 0\.75; availability 3\/3 modeled worlds\./);
  assert.match(decisionPreviewText.textContent,
    /Candidate 5: rank 2–4; score -0\.17 to 0\.33; availability 2\/3 modeled worlds; ranges cover present worlds only\./);
  assert.equal((decisionPreviewText.textContent.match(/^Candidate [1-5](?: \(preview selection\))?:/gm) || []).length, 5);
  assert.equal(beyondDisplayBoundGetterCalls, 0,
    'large candidate unions still read at most the first five own-data rows');
  assert.equal(decisionPreviewText.textContent.includes('candidate:0'), false,
    'large-union handles remain private');
  const largeUnionDiagnostic = JSON.parse(host.children[3].textContent).lastResult;
  assert.equal(largeUnionDiagnostic.hypothesisAnalysis.rankedCandidates.length, 5,
    'the JSON diagnostic also projects only the first five candidate rows');
  assert.equal(largeUnionDiagnostic.hypothesisAnalysis.rankedCandidates[0].candidateHandle, undefined,
    'opaque candidate handles are omitted from diagnostic JSON as well as readable preview text');
  assert.equal(largeUnionDiagnostic.multiWorldAnalysis.gridComplete, true,
    'bounded diagnostic projection retains useful continuation-grid state');
  assert.equal(beyondDisplayBoundGetterCalls, 0,
    'neither human preview nor JSON diagnostics may invoke the sixth candidate accessor');
  // Subsequent tests mutate the status object with ordinary object spreads;
  // restore its bounded serializable snapshot so the sentinel array cannot
  // leak into those unrelated refresh cases.
  status = { ...status, lastResult: largeUnionStatusProjection };
}

// Per-world ranks may exceed 512: the native current-viewer provider permits
// up to 10,000 actions in one world. Preserve that rank domain in both the
// readable preview and bounded diagnostic JSON without widening row reads.
{
  const rankBaseResult = status.lastResult;
  const rankedRows = rankBaseResult.hypothesisAnalysis.rankedCandidates;
  const highRankRows = rankedRows.map((row, index) => index === 0 ? {
    ...row,
    status: 'ranked',
    rankRange: { best: 513, worst: 10000 },
    scoreRange: { min: -0.25, max: 0.75 },
    availability: { presentWorldCount: 3, totalWorldCount: 3 }
  } : row);
  status = {
    ...status,
    lastResult: {
      ...rankBaseResult,
      hypothesisAnalysis: {
        ...rankBaseResult.hypothesisAnalysis,
        rankedCandidates: highRankRows
      }
    }
  };
  panel.refresh();
  assert.ok(decisionPreviewText.textContent.includes(
    'Candidate 1 (preview selection): rank 513–10000; score -0.25 to 0.75; availability 3/3 modeled worlds.'),
    'the preview preserves per-world ranks above 512 up to the provider cap');
  const highRankDiagnostic = JSON.parse(host.children[3].textContent).lastResult;
  assert.deepEqual(highRankDiagnostic.hypothesisAnalysis.rankedCandidates[0].rankRange,
    { best: 513, worst: 10000 },
    'bounded JSON diagnostics preserve the full per-world rank range');
  status = { ...status, lastResult: rankBaseResult };
  panel.refresh();
}

// Revoked proxies are host-controlled malformed arrays too. Both the ordinary
// preview and the diagnostic JSON projection must fail closed without allowing
// Array.isArray() itself to escape the serializer's catch boundary.
{
  const revokedEligibility = Proxy.revocable([], {});
  const revokedRankedCandidates = Proxy.revocable([], {});
  revokedEligibility.revoke();
  revokedRankedCandidates.revoke();
  status = {
    ...status,
    lastResult: {
      ...largeUnionStatusProjection,
      eligibilityReasons: revokedEligibility.proxy,
      hypothesisAnalysis: {
        ...largeUnionStatusProjection.hypothesisAnalysis,
        rankedCandidates: revokedRankedCandidates.proxy
      }
    }
  };
  assert.doesNotThrow(() => panel.refresh(),
    'revoked optional arrays must not abort the Shadow status render');
  const revokedDiagnostic = JSON.parse(host.children[3].textContent).lastResult;
  assert.equal(Object.hasOwn(revokedDiagnostic, 'eligibilityReasons'), false,
    'revoked eligibility diagnostics are omitted rather than invoking proxy traps');
  assert.deepEqual(revokedDiagnostic.hypothesisAnalysis.rankedCandidates, [],
    'revoked ranked-candidate arrays produce an empty bounded diagnostic projection');
  status = { ...status, lastResult: largeUnionStatusProjection };
  panel.refresh();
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
assert.equal(renderedStatus.lastResult.partyLeadershipStatus,'not_required_1v1');
assert.equal(renderedStatus.lastResult.turnNo,4);
assert.equal(renderedStatus.lastResult.stateReadTurnNo,4);
assert.equal(renderedStatus.lastResult.localStateReadAgeMs,175);
assert.equal(renderedStatus.lastResult.candidateAvailability,'available');
assert.equal(renderedStatus.lastResult.candidateSetStatus,'completeness_unverified',
  'the UI must not turn an observed candidate count into a completeness claim');
assert.equal(renderedStatus.lastResult.legalActionCount,2);
assert.deepEqual(renderedStatus.lastResult.selectedAction,{
  status:'selected',actionType:'skill',
  selectionBasis:'live_hypothesis_conditional_modeled_world_min_score',targetCount:1
},'diagnostic JSON preserves decision status and basis without exposing the opaque handle');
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
    liveSubmissionAuthorized:false
  },
  rankedCandidates:[
    {
      status:'ranked',
      scoreRange:{min:-0.25,max:0.75},
      rankRange:{best:1,worst:2},
      availability:{presentWorldCount:3,totalWorldCount:3},
      availabilityByWorldCount:null,
      availabilityByWorld:[{
        worldIndex:0,status:'available',
        candidatePresentation:{
          actionType:'skill',skillKind:'atk',targetCount:2,targetBinding:'multiple_targets',
          tokenCost:4,tokenCostEvidence:'canonical_fixed_game_rule',readinessStatus:'ready',
          readinessGates:{
            cooldown:'satisfied',charges:'satisfied',ultimateReadiness:'not_applicable',
            resourceReadiness:'satisfied',statusRestrictions:'satisfied',
            modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
          },
          actorCombatProfileObservation:{
            schema:'veyra.current_viewer_combat_profile_preview.r244.v1',
            source:'pvp_battle_state.php',authority:'observational_only_not_legality',
            status:'incomplete',knownFieldCount:6,fieldCount:7,
            fields:[
              {engineField:'attackCore',sourceField:'attack_core_effective',sourceState:'number_zero',value:0},
              {engineField:'attackEquipment',sourceField:'equipment_attack',sourceState:'number_positive',value:12},
              {engineField:'petAttackContribution',sourceField:'pet_attack_contribution',sourceState:'number_positive',value:3},
              {engineField:'defenseCore',sourceField:'defense_core_effective',sourceState:'number_positive',value:25},
              {engineField:'defenseEquipment',sourceField:'equipment_defense',sourceState:'number_zero',value:0},
              {engineField:'petDefenseContribution',sourceField:'pet_defense_contribution',sourceState:'number_positive',value:8},
              {engineField:'petDefenseRaw',sourceField:'pet_defense_raw_total',sourceState:'absent'}
            ]
          },
          currentViewerDescriptorObservation:{
            source:'same_response_current_viewer_me_skills',
            authority:'observational_only_not_legality',
            cooldownRemaining:{status:'observed',value:0,sourceState:'number_zero'},
            chargesRemaining:{status:'observed',value:2,sourceState:'numeric_string_positive'},
            available:{status:'observed',value:false,sourceState:'boolean_false'}
          }
            },
        candidateDisposition:{
          status:'available',candidateOrigin:'baseline_current_viewer_candidate',
          candidateDerivedFromHypothesis:false,legalityStatus:'verified_current_viewer_provider',
          skillStatus:'available',targetStatus:'eligible',
          readinessGates:{
            cooldown:'satisfied',charges:'satisfied',ultimateReadiness:'not_applicable',
            resourceReadiness:'satisfied',statusRestrictions:'satisfied',
            modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
          },
          hypothesisAssumptions:[{
            assumption:'Poison may be active in this mechanics world.',
            evidenceClass:'simulator_assumption'
          }]
        }
      }, {
        worldIndex:1,status:'available',
        candidatePresentation:{
          actionType:'skill',skillKind:'atk',targetCount:1,targetBinding:'single_target',
          tokenCost:0,tokenCostEvidence:'canonical_fixed_game_rule',readinessStatus:'unknown',
          readinessGates:{
            cooldown:'unknown',charges:'satisfied',ultimateReadiness:'not_applicable',
            resourceReadiness:'satisfied',statusRestrictions:'satisfied',
            modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
          },
          actorCombatProfileObservation:{
            schema:'veyra.current_viewer_combat_profile_preview.r244.v1',
            source:'pvp_battle_state.php',authority:'observational_only_not_legality',
            status:'incomplete',knownFieldCount:6,fieldCount:7,
            fields:[
              {engineField:'attackCore',sourceField:'attack_core_effective',sourceState:'number_zero',value:0},
              {engineField:'attackEquipment',sourceField:'equipment_attack',sourceState:'number_positive',value:12},
              {engineField:'petAttackContribution',sourceField:'pet_attack_contribution',sourceState:'number_positive',value:3},
              {engineField:'defenseCore',sourceField:'defense_core_effective',sourceState:'number_positive',value:25},
              {engineField:'defenseEquipment',sourceField:'equipment_defense',sourceState:'number_zero',value:0},
              {engineField:'petDefenseContribution',sourceField:'pet_defense_contribution',sourceState:'number_positive',value:8},
              {engineField:'petDefenseRaw',sourceField:'pet_defense_raw_total',sourceState:'absent'}
            ]
          },
          currentViewerDescriptorObservation:{
            source:'same_response_current_viewer_me_skills',
            authority:'observational_only_not_legality',
            cooldownRemaining:{status:'inherited',value:null,sourceState:'inherited'},
            chargesRemaining:{status:'present_without_value',value:null,sourceState:'null'},
            available:{status:'invalid_source_state',value:null}
          }
        },
        candidateDisposition:{
          status:'available',candidateOrigin:'hypothesis_modified_candidate',
          candidateDerivedFromHypothesis:true,legalityStatus:'conditional_inferred_hypothesis_candidate',
          skillStatus:'available',targetStatus:'eligible',
          readinessGates:{
            cooldown:'unknown',charges:'satisfied',ultimateReadiness:'not_applicable',
            resourceReadiness:'satisfied',statusRestrictions:'satisfied',
            modeRestrictions:'satisfied',skillSpecificRestrictions:'satisfied'
          },
          hypothesisAssumptions:[{
            assumption:'A second mechanics world modifies target and readiness conditions.',
            evidenceClass:'simulator_assumption'
          }]
        }
      }]
    },
    ...Array.from({length:4},(_,index)=>({
      status:'conditionally_available_or_unscored',
      scoreRange:{min:-0.2 + index * 0.01,max:0.3 + index * 0.01},
      rankRange:{best:2,worst:4},
      availability:{presentWorldCount:2,totalWorldCount:3},
      availabilityByWorldCount:null,
      availabilityByWorld:[]
    }))
  ]
}, 'diagnostic JSON retains bounded candidate ranges and availability without handles or unbounded assumptions');
assert.match(decisionPreviewText.textContent,
  /current-actor combat profile \(same-response; observational only\): 6\/7 channels known; attackCore=0,.*petDefenseRaw=absent; status incomplete; not used as a legality gate\./,
  'the operator preview distinguishes an observed zero from an absent same-response combat channel');
assert.equal(renderedStatus.lastResult.hypothesisAnalysis.rankedCandidates.length,5,
  'diagnostic JSON projects at most five candidate summaries');
assert.equal(Object.hasOwn(renderedStatus.lastResult.hypothesisAnalysis, 'assumptions'), false,
  'unbounded free-text assumptions are not copied into diagnostic JSON');
assert.equal(Object.hasOwn(renderedStatus.lastResult.hypothesisAnalysis.rankedCandidates[4], 'candidateHandle'), false,
  'opaque candidate handles are omitted from all rendered diagnostic output');
assert.equal(JSON.stringify(renderedStatus.lastResult).includes('candidate:0'), false,
  'diagnostic JSON does not expose preview handles');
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
      rankRange:null,
      availability:{presentWorldCount:1,totalWorldCount:2}
    }]
  }
}};
panel.refresh();
const renderedUnresolvedOutcome=JSON.parse(host.children[3].textContent);
assert.deepEqual(renderedUnresolvedOutcome.lastResult.selectedAction,{
  status:'withheld_unresolved_outcome',
  actionType:'not_observed',
  selectionBasis:'not_observed',
  targetCount:0
});
assert.deepEqual(renderedUnresolvedOutcome.lastResult.hypothesisAnalysis.rankedCandidates,[{
  status:'outcome_unresolved',
  scoreRange:null,
  rankRange:null,
  availability:{presentWorldCount:1,totalWorldCount:2},
  availabilityByWorldCount:null,
  availabilityByWorld:[]
}]);
assert.equal(renderedUnresolvedOutcome.lastResult.hypothesisAnalysis.recommendation.status,
  'withheld_unresolved_action_outcomes');
assert.equal(renderedUnresolvedOutcome.lastResult.requestOutcome.requestSent,false);
assert.match(decisionPreviewText.textContent,
  /Candidate 1: availability 1\/2 modeled worlds; ranges cover present worlds only; outcome unresolved; score and rank withheld\./,
  'unresolved candidates retain their known availability while rank and score stay withheld');
assert.match(decisionPreviewText.textContent, /Engine abstained: action outcomes remain unresolved\./,
  'an unresolved outcome is presented as an abstention, not a failed or selected action');
assert.match(decisionPreviewText.textContent, /No hypothesis recommendation: modeled action outcomes are unresolved\./);
assert.doesNotMatch(decisionPreviewText.textContent, /Preview selection:/);

// Diagnostic array slots and candidate fields must be own data values. A
// page-controlled accessor must not run while the panel renders the ranking.
{
  let getterCalls = 0;
  const accessorRows = [];
  Object.defineProperty(accessorRows, '0', {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; throw new Error('private candidate accessor'); }
  });
  accessorRows.length = 1;
  const accessorFixture = {
    ...status.lastResult,
    // Isolate this assertion to the hypothesis candidate collection; the
    // independent readiness summary is tested above.
    currentViewerReadinessRankings:null,
    hypothesisAnalysis:{
      ...status.lastResult.hypothesisAnalysis,
      rankedCandidates:accessorRows
    }
  };
  // The host's status contract is already sanitized. Keep the panel's
  // diagnostic JSON projection safe while exercising its defensive preview
  // reader against a malformed candidate collection.
  Object.defineProperty(accessorFixture, 'toJSON', {
    value() { return { status: 'shadow_only' }; }
  });
  status = {...status,lastResult:accessorFixture};
  panel.refresh();
  assert.equal(getterCalls, 0, 'ranked candidate accessors are never invoked');
  assert.doesNotMatch(decisionPreviewText.textContent, /Candidate 1:/);
  assert.doesNotMatch(decisionPreviewText.textContent, /private candidate accessor/);
  delete accessorRows[0];
  accessorRows.length = 0;
}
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
assert.match(decisionPreviewText.textContent,
  /Latest turn-cycle batch was rejected during turn-cycle classification; no gameplay request was sent\. The last accepted aggregate remains visible\./,
  'the preview distinguishes a rejected incremental batch from the retained accepted aggregate');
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
buttons['Remove from this page'].click();
assert.equal(removeFromPageCalls,1,
  'the page-removal control delegates to the installed controller teardown');
assert.equal(panel.destroy(), true);
assert.equal(clearIntervalCalls, 1, 'destroy cancels the status refresh timer');
const readsAtDestroy = statusReads;
assert.equal(panel.destroy(), false, 'destroy is idempotent');
assert.equal(panel.refresh(), false, 'manual refresh after destroy is a no-op');
scheduledRefresh();
assert.equal(statusReads, readsAtDestroy,
  'a queued timer callback after destroy cannot read client state or rerender');
assert.equal(clearIntervalCalls, 1, 'the timer is cancelled exactly once');

// Exercise the exact state vocabulary emitted by the browser host. A valid
// zero-candidate receipt is a complete inventory, not an unknown candidate
// set, and all explicit unknown/empty states must survive panel projection.
const evidenceRoot = new Element('root');
let evidenceStatus = {
  status:'shadow_stopped',
  mode:'shadow_only',
  shadowAvailable:true,
  shadowRunning:false,
  productionSubmissionEnabled:false,
  modelAccepted:false,
  killSwitchEngaged:true,
  requestSent:false,
  lastResult:{
    status:'shadow_only',
    actorTurnStatus:'current_viewer_actor_verified',
    partyLeadershipStatus:'not_required_1v1',
    turnNo:8,
    stateReadTurnNo:8,
    localStateReadAgeMs:25,
    sourceWatermark:{
      status:'same_response_bound',
      source:'same_origin_state_get',
      pageMatchBound:true,
      actorSide:'ally',
      responseTurnNo:8,
      decisionTurnNo:8,
      localStateReadAgeMs:25,
      freshnessLimitMs:1300
    },
    candidateAvailability:'none',
    candidateSetStatus:'complete_for_current_viewer_inventory_no_candidates',
    legalActionCount:0,
    selectedAction:{
      status:'not_selected',
      actionType:'not_observed',
      selectionBasis:'not_observed',
      targetCount:0
    },
    requestOutcome:{status:'disabled',requestSent:false},
    reconciliation:{status:'not_observed'},
    hypothesisAnalysis:{
      status:'no_actionable_hypothesis_worlds',
      worldCount:null,
      hypothesisSetComplete:false,
      probabilitiesAssigned:false,
      recommendation:{status:'not_observed',liveSubmissionAuthorized:false},
      rankedCandidates:[]
    },
    multiWorldAnalysis:{recommendationStatus:'withheld_robust_tie'}
  }
};
const evidencePanel = context.mountVeyraStatusPanel({
  root:evidenceRoot,
  client:{getStatus:()=>evidenceStatus},
  documentRef:doc,
  setIntervalImpl:null,
  clearIntervalImpl:null
});
const evidenceHost = evidenceRoot.children[0];
const evidencePreviewText = evidenceHost.children[2].children[3].children[1];
let evidenceDiagnostic = JSON.parse(evidenceHost.children[3].textContent).lastResult;
assert.equal(evidenceDiagnostic.actorTurnStatus,'current_viewer_actor_verified');
assert.equal(evidenceDiagnostic.partyLeadershipStatus,'not_required_1v1');
assert.equal(evidenceDiagnostic.candidateAvailability,'none');
assert.equal(evidenceDiagnostic.candidateSetStatus,
  'complete_for_current_viewer_inventory_no_candidates');
assert.equal(evidenceDiagnostic.hypothesisAnalysis.status,'no_actionable_hypothesis_worlds');
assert.equal(evidenceDiagnostic.hypothesisAnalysis.recommendation.status,'not_observed');
assert.equal(evidenceDiagnostic.multiWorldAnalysis.recommendationStatus,'withheld_robust_tie');
assert.match(evidencePreviewText.textContent,
  /Engine candidates: none; same-response inventory coverage verified; no eligible actions\./,
  'the readable decision preview distinguishes a proven empty inventory from incomplete coverage');
assert.match(evidencePreviewText.textContent,
  /Engine selection: unavailable because the verified inventory contains no eligible actions\./);
assert.doesNotMatch(evidencePreviewText.textContent,
  /robust multi-world comparison was tied|action outcomes remain unresolved/,
  'a verified empty candidate inventory is not misreported as a tie or unresolved candidate comparison');

evidenceStatus = {
  ...evidenceStatus,
  lastResult:{
    ...evidenceStatus.lastResult,
    actorTurnStatus:'not_observed',
    partyLeadershipStatus:'match_leader_status_unavailable',
    sourceWatermark:{
      ...evidenceStatus.lastResult.sourceWatermark,
      status:'unresolved',
      pageMatchBound:false,
      actorSide:null,
      responseTurnNo:null,
      decisionTurnNo:null,
      localStateReadAgeMs:null
    },
    candidateAvailability:'not_observed',
    candidateSetStatus:'not_observed',
    requestOutcome:{status:'not_attempted',requestSent:false},
    reconciliation:{status:'reconciliation_error'},
    hypothesisAnalysis:{
      ...evidenceStatus.lastResult.hypothesisAnalysis,
      status:'incomplete_coverage',
      recommendation:{status:'not_observed',liveSubmissionAuthorized:false}
    },
    multiWorldAnalysis:{recommendationStatus:'not_observed'}
  }
};
evidencePanel.refresh();
evidenceDiagnostic = JSON.parse(evidenceHost.children[3].textContent).lastResult;
assert.equal(evidenceDiagnostic.actorTurnStatus,'not_observed');
assert.equal(evidenceDiagnostic.partyLeadershipStatus,'match_leader_status_unavailable');
assert.equal(evidenceDiagnostic.candidateAvailability,'not_observed');
assert.equal(evidenceDiagnostic.candidateSetStatus,'not_observed');
assert.equal(evidenceDiagnostic.requestOutcome.status,'not_attempted');
assert.equal(evidenceDiagnostic.reconciliation.status,'reconciliation_error');
assert.equal(evidenceDiagnostic.hypothesisAnalysis.status,'incomplete_coverage');
assert.equal(evidenceDiagnostic.multiWorldAnalysis.recommendationStatus,'not_observed');
assert.equal(evidencePanel.destroy(),true);

const recoveryRoot = new Element('root');
let statusUnavailable = true;
let recoveryStopCalls = 0;
let recoveryStartCalls = 0;
let recoveryTickCalls = 0;
let recoveryShadowStartCalls = 0;
let recoveryRefresh = null;
const privateStatusFailure = 'PRIVATE_ACCOUNT_TOKEN_FROM_STATUS';
const privatePolicyFailure = 'PRIVATE_POLICY_TOKEN_FROM_POLICY';
let recoveryStatusSnapshot = {
  status: 'shadow_running',
  shadowAvailable: true,
  shadowRunning: true,
  productionSubmissionEnabled: false,
  modelAccepted: false,
  killSwitchEngaged: true,
  requestSent: false,
  stateReadReconnectAttempts: 2,
  stateReadNextRetryDelayMs: 12000,
  lastError: { code: privateStatusFailure, message: privateStatusFailure }
};
const recoveryClient = {
  getStatus() {
    if (statusUnavailable) throw new Error(privateStatusFailure);
    return recoveryStatusSnapshot;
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
const recoveryPreviewText = recoveryHost.children[2].children[3].children[1];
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
assert.match(recoveryPreviewText.textContent,
  /Latest Shadow error: details withheld from the preview\./,
  'unrecognized page/client error codes are withheld from readable diagnostics');
assert.match(recoveryPreviewText.textContent,
  /State refresh: 2 reconnect attempt\(s\) recorded; next state read retry in 12000 ms\./,
  'the preview distinguishes a live reconnect schedule from a stopped session');
assert.equal(recoveryStatus.textContent.includes(privateStatusFailure), false,
  'arbitrary status error text never enters the diagnostic JSON');
assert.equal(JSON.parse(recoveryStatus.textContent).lastError, null,
  'only a recognized symbolic host error code reaches diagnostic JSON');
assert.equal(recoveryButtons.Stop.disabled, false);
recoveryStatusSnapshot = {
  ...recoveryStatusSnapshot,
  status: 'shadow_stopped_error',
  shadowRunning: false,
  stateReadReconnectAttempts: 2,
  stateReadNextRetryDelayMs: null,
  lastError: { code: 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT' }
};
recoveryRefresh();
assert.match(recoveryPreviewText.textContent,
  /State refresh: 2 reconnect attempt\(s\) were recorded before the Shadow session stopped\. Select Start shadow to retry\./,
  'a stopped Shadow session is not presented as having a scheduled retry');
assert.match(recoveryPreviewText.textContent,
  /Latest Shadow error: GAME_CLIENT_ACTION_REQUEST_TIMEOUT\./,
  'a recognized transport timeout remains available as a bounded diagnostic');

let lastErrorGetterCalls = 0;
const accessorBackedLastError = {};
Object.defineProperty(accessorBackedLastError, 'code', {
  enumerable: true,
  get() {
    lastErrorGetterCalls += 1;
    return privateStatusFailure;
  }
});
recoveryStatusSnapshot = {
  ...recoveryStatusSnapshot,
  status: 'shadow_running',
  shadowRunning: true,
  stateReadReconnectAttempts: 4,
  stateReadNextRetryDelayMs: 6000,
  lastError: accessorBackedLastError
};
recoveryRefresh();
assert.equal(lastErrorGetterCalls, 0,
  'the readable preview and diagnostic JSON inspect error codes as own data only');
assert.equal(JSON.parse(recoveryStatus.textContent).lastError, null,
  'accessor-backed error codes are omitted rather than invoked or displayed');
assert.match(recoveryPreviewText.textContent,
  /Latest Shadow error: details withheld from the preview\./);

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
      // lastResult is now projected through an explicit safe allow-list;
      // keep this rollback fixture on a diagnostic field that is serialized
      // as supplied so the initial JSON failure path remains exercised.
      turnCycleObservation: 1n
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
          lastErrorCode: 'MATCHMAKING_RECONCILIATION_REJECTED'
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
    lastErrorCode: 'MATCHMAKING_RECONCILIATION_REJECTED'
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

// A source-backed match-ended flag is not a win/loss/draw attribution.
// Mount a fresh panel so this contract tests the terminal projection itself,
// independent of earlier teardown and malformed-status recovery fixtures.
const terminalResult = {
  status: 'not_ready',
  actorTurnStatus: 'not_eligible',
  eligibilityReasons: ['match_ended'],
  turnNo: 5,
  terminalOutcome: {
    status: 'ended_outcome_unmapped',
    outcomeKnown: false,
    winnerSide: null,
    draw: null
  },
  selectedAction: {
    status: 'not_selected',
    actionType: 'not_observed',
    selectionBasis: 'not_observed',
    targetCount: 0
  },
  requestOutcome: { status: 'not_attempted', requestSent: false }
};
const terminalPanelRoot = new Element('root');
const terminalPanel = context.mountVeyraStatusPanel({
  root: terminalPanelRoot,
  client: {
    getStatus: () => ({
      status: 'shadow_stopped',
      mode: 'shadow_only',
      shadowAvailable: true,
      shadowRunning: false,
      productionSubmissionEnabled: false,
      modelAccepted: false,
      killSwitchEngaged: true,
      requestSent: false,
      matchmaking: {
        status: 'disabled',
        adapterAvailable: true,
        enabled: false,
        queueState: 'not_observed',
        pendingOperation: null,
        requestOutcome: 'not_sent',
        lastErrorCode: null
      },
      lastResult: terminalResult
    })
  },
  documentRef: doc,
  setIntervalImpl: null,
  clearIntervalImpl: null
});
const terminalHost = terminalPanelRoot.children[0];
const terminalPreviewText = terminalHost.children[2].children[3].children[1];
const terminalDiagnostic = JSON.parse(terminalHost.children[3].textContent).lastResult;
assert.equal(terminalDiagnostic.status, 'not_ready');
assert.deepEqual(terminalDiagnostic.eligibilityReasons, ['match_ended']);
assert.deepEqual(terminalDiagnostic.terminalOutcome, {
  status: 'ended_outcome_unmapped',
  outcomeKnown: false,
  winnerSide: null,
  draw: null
});
assert.equal(terminalDiagnostic.requestOutcome.requestSent, false);
assert.match(terminalPreviewText.textContent,
  /Match ended\. Winner\/draw attribution remains unknown; no action was evaluated\./,
  'the human preview reports the terminal fact without inventing a match result');
assert.match(terminalPreviewText.textContent, /Gameplay action request: not sent\./);
assert.doesNotMatch(terminalPreviewText.textContent, /Engine candidates:|Preview selection:/,
  'terminal responses do not retain a stale candidate preview');
assert.equal(JSON.stringify(terminalDiagnostic).includes('PRIVATE_UNMAPPED_WINNER_VALUE'), false);
assert.equal(terminalPanel.destroy(), true);

console.log('UI panel smoke passed; live status refresh cleans up on destroy; terminal outcome remains explicitly unmapped; production remains locked');
