'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book=require('../data/skill_book.json');
const riders=require('../data/skill_riders.json');
const SKILL='Spellbreaker Cut';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
assert.equal(typeof clusterFactory,'function');
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,8);
assert.ok(book.kits['Magic Knight'].includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Runic Energy']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,10);
assert.equal(R182.skills[SKILL].uniqueMatches,10);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});
assert.equal(riders.skills[SKILL].bonusWhenBuffRemoved,0.5);
assert.equal(riders.skills[SKILL].triggerStatus,'unknown_trigger_eligibility');

const identity={scenarioId:'r531-spellbreaker-cut-r182-outcome-boundary',initialStateCluster:'r531-explicit-event-time-spellbreaker-bonus'};
const rosterIds=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Runic Energy',resource:0,exactPair:true},
 {actorId:'enemy-2',resourceName:'Runic Energy',resource:0,exactPair:true},
 {actorId:'ally-3',resourceName:'Focus',resource:0,exactPair:false}
];
function makeRoster(c,v){return rosterIds.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?'Magic Knight':'Paladin',position:Number(id.slice(-1))+(v%2),
  alive:true,hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:v+i%3,
  tokens:100,tokensMax:100,advancedResourceName:actor?c.resourceName:'Oath',
  resource:actor?c.resource:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R531 actor-bound inventory; no authenticated loadout or trigger inference'
}));}
const specs=configs.map((c,i)=>{const seed=53101+i,roster=makeRoster(c,i);return {
 seed,actorId:c.actorId,phase:'action_decision',roster,
 sideOrder:i%2===0?['ally','enemy']:['enemy','ally'],
 initialCycleEligibleActorIds:roster.map(u=>u.id),
 offlineActorLoadoutManifests:manifests(roster,c,seed)
};});
const cluster=clusterFactory({scenarioId:identity.scenarioId,initialStateCluster:identity.initialStateCluster,mode:'5v5',rootSpecs:specs});
assert.equal(cluster.schema,'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.summary.rootCount,3);
assert.equal(cluster.summary.distinctSeedCount,3);
assert.equal(cluster.summary.distinctDecisionStateCount,3);
assert.equal(cluster.evidenceTier,'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible,false);
assert.equal(cluster.rootAdmissionEnabled,false);
assert.equal(cluster.tier0Eligible,false);
assert.equal(cluster.summary.allLegalSiblingsProven,false);
assert.equal(cluster.variationReport.actorIds.varied,true);
assert.equal(cluster.variationReport.actorSides.varied,true);
assert.equal(cluster.variationReport.advancedResources.varied,true);

for(let i=0;i<cluster.roots.length;i++){
 const c=configs[i],spec=specs[i],receipt=cluster.roots[i].receipt;
 const actions=receipt.legalActions.filter(a=>a.skill.name===SKILL);
 const disposition=receipt.skillDispositionReport.find(d=>d.skillName===SKILL);
 assert.ok(disposition);
 if(c.exactPair){
  // An unknown buff-removal bonus is an outcome gap, not a target-legality
  // gap. Keep every independently legal opposing target, but do not invent
  // the bonus outcome or qualify this synthetic root as a live candidate set.
  const actor=spec.roster.find(unit=>String(unit.id)===String(c.actorId));
  const expectedTargetIds=spec.roster.filter(unit=>String(unit.side)!==String(actor.side)
    && unit.slotVacant!==true && unit.alive===true && Number(unit.hp)>0)
    .map(unit=>String(unit.id)).sort();
  assert.equal(actions.length,5);
  assert.deepEqual(actions.map(action=>String(action.targetId)).sort(),expectedTargetIds);
  assert.equal(disposition.status,'legal_candidates_outcome_unresolved');
  assert.equal(disposition.reasonCode,'spellbreaker_cut_outcome_unresolved');
  assert.equal(disposition.legalActionCount,5);
  assert.equal(disposition.targetCandidateCount,5);
  assert.equal(disposition.outcomeStatus,'unresolved');
  assert.deepEqual(disposition.outcomeUnresolvedInputs,['eventTimeSpellbreakerCutBonusAppliedOutcome']);
  assert.equal(typeof disposition.outcomeEvidence,'string');
  assert.ok(disposition.outcomeEvidence.length>0);
  assert.equal(disposition.outcomeHypotheses.schema,'veyra.r445.conditional_attack_outcome_hypotheses.v1');
  assert.equal(disposition.outcomeHypotheses.hypothesisId,'spellbreaker_cut_buff_removal');
  assert.equal(disposition.outcomeHypotheses.probabilitiesAssigned,false);
  assert.equal(disposition.outcomeHypotheses.status,'bounded_symbolic_not_scored');
  assert.equal(disposition.outcomeHypotheses.options.length,2);
  assert.equal(disposition.outcomeHypotheses.options.some(option=>
    Object.prototype.hasOwnProperty.call(option,'probability')),false);
  assert.equal(actions.every(action=>action.outcomeStatus==='unresolved'
    && action.outcomeReasonCode==='spellbreaker_cut_outcome_unresolved'
    && action.riderOutcomes?.spellbreakerCut==null),true);
 }else{
  // The wrong resource pair remains excluded; outcome uncertainty never
  // bypasses canonical class/resource readiness.
  assert.equal(actions.length,0);
  assert.equal(disposition.status,'unresolved');
  assert.ok(['action_envelope_input_unknown','unknown_availability_gate'].includes(disposition.reasonCode));
 }
}
// The exact R182 pair is 5v5-only; solo mode remains unresolved/quarantined.
const soloRoster=[
 {id:'solo-mk',side:'ally',class:'Magic Knight',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Runic Energy',resource:0,resourceMax:100,stunTurns:0},
 {id:'solo-paladin',side:'enemy',class:'Paladin',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Oath',resource:25,resourceMax:100,stunTurns:0}
];
const soloManifests=soloRoster.map(u=>manifestFactory({actorId:u.id,className:u.class,side:u.side,mode:'1v1',...identity,seed:53109,
 skillNames:u.id==='solo-mk'?[SKILL]:['Judgment Bash'],assumption:'Tier 1 synthetic wrong-mode R531 canary'}));
const solo=provider.decisionRootReceiptFactory({roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],actorId:'solo-mk',
 phase:'action_decision',...identity,seed:53109,offlineActorLoadoutManifests:soloManifests,
 initialCycleEligibleActorIds:soloRoster.map(u=>u.id)});
assert.equal(solo.legalActions.filter(a=>a.skill.name===SKILL).length,0);
assert.notEqual(solo.skillDispositionReport.find(d=>d.skillName===SKILL).status,'legal_candidates');

function fighter({id,side,className='Magic Knight',resource=0,hasBuff=false}){
 return api.effects.makeCombatant({id,side,maxHP:100000,hp:100000,shield:0,resource,resourceMax:100,
  advancedResourceName:'Runic Energy',class:className,hasBuff,
  attackCore:1400,attackEquipment:280,defenseCore:500,defenseEquipment:100,
  critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,
  evadeChance:0,tokens:100,tokensMax:100,chaosMarks:0});
}
const commonTransition={gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true};
function execute({seed,bonusApplied,targetHasBuff,evidence='event-time combat log observation'}){
 const attacker=fighter({id:'magic-knight',side:'ally'});
 const defender=fighter({id:'defender',side:'enemy',className:'Paladin',hasBuff:targetHasBuff});
 const result=api.engine.resolveAttack({attacker,defender,skill:{name:SKILL},eventKey:'r531-'+seed,
  rng:new api.triggers.RandomStream(seed),resourceTransition:commonTransition,
  riderOutcomes:{spellbreakerCut:{bonusApplied,evidence}},procConfig:[],combatants:[attacker,defender]});
 return {attacker,defender,result};
}
// The explicit observation, not the target's current buff state, owns the bonus.
const explicitTrue=execute({seed:53120,bonusApplied:true,targetHasBuff:false});
assert.equal(explicitTrue.result.damage.evasion.triggered,false);
assert.ok(explicitTrue.result.damage.target.dealt>0);
assert.equal(explicitTrue.attacker.resource,25);
assert.equal(explicitTrue.result.skillRiders.skillRiderMultiplier,1.5);
assert.equal(explicitTrue.result.skillRiders.spellbreakerCutBonusApplied,true);
const explicitFalse=execute({seed:53120,bonusApplied:false,targetHasBuff:true});
assert.equal(explicitFalse.result.damage.evasion.triggered,false);
assert.equal(explicitFalse.result.skillRiders.skillRiderMultiplier,1);
assert.equal(explicitFalse.result.skillRiders.spellbreakerCutBonusApplied,false);
assert.equal(explicitFalse.attacker.resource,25);

function invalidOutcome({className='Magic Knight',outcome={},skillName=SKILL}={}){
 const attacker=fighter({id:'invalid-mk',side:'ally',className});
 const defender=fighter({id:'invalid-target',side:'enemy',className:'Paladin'});
 return ()=>api.engine.resolveAttack({attacker,defender,skill:{name:skillName},
  eventKey:'r531-invalid',rng:new api.triggers.RandomStream(53130),
  resourceTransition:commonTransition,riderOutcomes:outcome,procConfig:[],combatants:[attacker,defender]});
}
assert.throws(invalidOutcome({outcome:{}}),{code:'STRATEGY_SPELLBREAKER_CUT_OUTCOME_INVALID'});
assert.throws(invalidOutcome({outcome:{spellbreakerCut:{bonusApplied:true,evidence:'  '}}}),
 {code:'STRATEGY_SPELLBREAKER_CUT_OUTCOME_INVALID'});
assert.throws(invalidOutcome({className:'Paladin',outcome:{spellbreakerCut:{bonusApplied:true,evidence:'observed'}}}),
 {code:'STRATEGY_SPELLBREAKER_CUT_OUTCOME_INVALID'});
assert.throws(invalidOutcome({skillName:'Slash',outcome:{spellbreakerCut:{bonusApplied:true,evidence:'observed'}}}),
 {code:'STRATEGY_SPELLBREAKER_CUT_OUTCOME_INVALID'});

console.log('R531 Spellbreaker Cut R182 audit passed: exact Magic Knight/Runic Energy 5v5 pair remains quarantined absent explicit event-time evidence; 1v1 and wrong resource do not emit candidates; Engine accepts caller-supplied boolean/evidence, applies only the explicit +50% multiplier and rejects missing/malformed/wrong-class/wrong-skill outcomes; trigger eligibility remains unknown; Tier 1 only');
