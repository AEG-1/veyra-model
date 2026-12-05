'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book=require('../data/skill_book.json');
const SKILL='Blessed Recovery';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
const auditFactory=provider.legalSiblingAuditFactory;
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,8);
assert.ok(book.kits.Saint.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Grace']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,18);
assert.equal(R182.skills[SKILL].uniqueMatches,17);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});

const identity={scenarioId:'r540-blessed-recovery-r182-grace',initialStateCluster:'r540-explicit-event-time-outcome-contract'};
const ids=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Grace',resource:0,exact:true,hasOutcome:true},
 {actorId:'enemy-1',resourceName:'Grace',resource:0,exact:true,hasOutcome:true},
 {actorId:'ally-2',resourceName:'Grace',resource:0,exact:true,hasOutcome:true},
 {actorId:'ally-1',resourceName:'Zeal',resource:0,exact:false,hasOutcome:true},
 {actorId:'ally-4',resourceName:'Grace',resource:0,exact:false,hasOutcome:false}
];
function rosterFor(c,v){const actorSide=c.actorId.startsWith('ally-')?'ally':'enemy';return ids.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 const targetMetadata=(!actor&&side!==actorSide&&c.hasOutcome)?{blessedRecovery:{
  cleanse:null,evidence:'Tier 1 synthetic target-specific event-time Blessed Recovery outcome',
  recipientHeals:[{recipientId:actorSide+'-3',appliedAmount:250}]
 }}:undefined;
 return {id,side,class:actor?'Saint':'Paladin',position:Number(id.slice(-1))+(v%2),
  alive:true,hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:0,tokens:100,tokensMax:100,
  advancedResourceName:actor?c.resourceName:'Oath',resource:actor?c.resource:25,resourceMax:100,stunTurns:0,
  ...(targetMetadata?{targetMetadata}:{})};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R540 actor-bound inventory; reference class kit is not authenticated'
}));}
const specs=configs.map((c,i)=>{const roster=rosterFor(c,i),seed=54001+i;return {
 seed,actorId:c.actorId,phase:'action_decision',roster,
 sideOrder:i%2===0?['ally','enemy']:['enemy','ally'],
 initialCycleEligibleActorIds:roster.map(u=>u.id),
 offlineActorLoadoutManifests:manifests(roster,c,seed)
};});
const cluster=clusterFactory({scenarioId:identity.scenarioId,initialStateCluster:identity.initialStateCluster,mode:'5v5',rootSpecs:specs});
assert.equal(cluster.schema,'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.summary.rootCount,5);
assert.equal(cluster.summary.distinctSeedCount,5);
assert.equal(cluster.summary.distinctDecisionStateCount,5);
assert.equal(cluster.evidenceTier,'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible,false);
assert.equal(cluster.rootAdmissionEnabled,false);
assert.equal(cluster.tier0Eligible,false);
assert.equal(cluster.summary.allLegalSiblingsProven,false);
assert.equal(cluster.variationReport.actorIds.varied,true);
assert.equal(cluster.variationReport.actorSides.varied,true);
assert.equal(cluster.variationReport.skillInventories.varied,true);
assert.equal(cluster.variationReport.advancedResources.varied,true);
let exact=0,positiveEnvelope=null;
for(let i=0;i<cluster.roots.length;i++){
 const c=configs[i],spec=specs[i],receipt=cluster.roots[i].receipt;
 const actor=spec.roster.find(u=>u.id===c.actorId);
 const enemyIds=spec.roster.filter(u=>u.side!==actor.side&&u.alive&&u.hp>0).map(u=>String(u.id)).sort();
 const actions=receipt.legalActions.filter(a=>a.skill.name===SKILL);
 const disposition=receipt.skillDispositionReport.find(d=>d.skillName===SKILL);
 assert.ok(disposition);
 if(!c.exact){
  assert.equal(actions.length,0);
  assert.notEqual(disposition.status,'legal_candidates');
  assert.ok(typeof disposition.reasonCode==='string' && disposition.reasonCode.length>0);
  if(!c.hasOutcome)assert.equal(disposition.status,'unresolved');
  continue;
 }
 assert.equal(disposition.status,'legal_candidates');
 assert.equal(disposition.legalActionCount,5);
 assert.equal(disposition.targetCandidateCount,5);
 assert.equal(actions.length,5);
 const audit=auditFactory({receipt,roster:spec.roster,mode:'5v5',offlineActorLoadoutManifests:spec.offlineActorLoadoutManifests});
 assert.equal(audit.schema,'veyra.r514.independent_legal_sibling_audit.v1');
 assert.equal(audit.evidenceTier,'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
 assert.equal(audit.summary.allLegalSiblingsProven,false);
 assert.deepEqual(audit.independentlyCompleteSkills,[SKILL]);
 const row=audit.perSkill.find(x=>x.skillName===SKILL);
 assert.ok(row);assert.equal(row.status,'exact');assert.equal(row.envelopeReevaluatedIndependently,true);
 assert.equal(row.expected.length,5);assert.equal(row.actual.length,5);
 assert.deepEqual(row.expected.map(x=>String(x.targetId)).sort(),enemyIds);
 assert.deepEqual(actions.map(x=>String(x.targetId)).sort(),enemyIds);
 for(const action of actions){
  assert.equal(action.actorId,c.actorId);
  assert.deepEqual(action.targetIds,[]);
  assert.equal(action.tokenTransition.cost,8);
  assert.equal(action.turnBonus,1);
  assert.deepEqual(action.resourceTransition,{gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true});
  assert.equal(action.procCatalogComplete,true);
  assert.deepEqual(action.procConfig,[]);
  assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(),enemyIds);
  assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length,10);
  if(!positiveEnvelope)positiveEnvelope=action;
 }
 exact+=actions.length;
}
assert.equal(exact,15);

// R182's legal-pair fixture is Grace 0→25. The event-time outcomes below are
// explicit caller-supplied observations; this test never invents a heal formula,
// cleanse proc rate, recipient-selection policy, or an automatic target choice.
function fighter({id,side,className,resource=25,hp=80000,maxHP=100000,attackCore=500,attackEquipment=100,defenseCore=500,defenseEquipment=100,poisonTurns=0,evadeChance=0}){
 return api.effects.makeCombatant({id,side,maxHP,hp,shield:0,resource,resourceMax:100,
  advancedResourceName:side==='ally'?'Grace':'Oath',class:className,
  attackCore,attackEquipment,defenseCore,defenseEquipment,
  critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance,
  poisonTurns,tokens:100,tokensMax:100,chaosMarks:0});
}
function makeCombatants({evaded=false}={}){
 const allies=[
  fighter({id:'saint-caster',side:'ally',className:'Saint',resource:0,hp:80000,attackCore:1200,attackEquipment:240}),
  fighter({id:'ally-2',side:'ally',className:'Paladin',poisonTurns:2,hp:70000}),
  fighter({id:'ally-3',side:'ally',className:'Paladin',hp:75000}),
  fighter({id:'ally-4',side:'ally',className:'Paladin',hp:90000}),
  fighter({id:'ally-5',side:'ally',className:'Paladin',hp:88000})
 ];
 const enemies=[
  fighter({id:'enemy-1',side:'enemy',className:evaded?null:'Paladin',evadeChance:evaded?1:0,hp:90000,attackCore:100,attackEquipment:20}),
  fighter({id:'enemy-2',side:'enemy',className:'Paladin'}),
  fighter({id:'enemy-3',side:'enemy',className:'Paladin'}),
  fighter({id:'enemy-4',side:'enemy',className:'Paladin'}),
  fighter({id:'enemy-5',side:'enemy',className:'Paladin'})
 ];
 return [...allies,...enemies];
}
function resolve(roster,riderOutcomes,seed){
 const actor=roster.find(x=>x.id==='saint-caster');
 const target=roster.find(x=>x.id==='enemy-1');
 return api.engine.resolveAttack({attacker:actor,defender:target,skill:{name:SKILL},
  eventKey:'r540-blessed-recovery-'+seed,rng:new api.triggers.RandomStream(seed),
  resourceTransition:positiveEnvelope.resourceTransition,riderOutcomes,
  procConfig:positiveEnvelope.procConfig,combatants:roster});
}
const missingOutcomeRoster=makeCombatants();
assert.throws(()=>resolve(missingOutcomeRoster,{},54020),
 error=>error.code==='STRATEGY_BLESSED_RECOVERY_OUTCOME_UNRESOLVED');
assert.equal(missingOutcomeRoster.find(x=>x.id==='saint-caster').resource,0);
assert.equal(missingOutcomeRoster.find(x=>x.id==='ally-2').poisonTurns,2);

// A malformed event-time outcome must fail closed before any outcome mutation.
const malformedRoster=makeCombatants();
assert.throws(()=>resolve(malformedRoster,{blessedRecovery:{
 cleanse:null,evidence:'synthetic explicit outcome fixture',
 recipientHeals:[{recipientId:'missing-recipient',appliedAmount:500}]
}},54021),error=>error.code==='STRATEGY_BLESSED_RECOVERY_OUTCOME_INVALID');
assert.equal(malformedRoster.find(x=>x.id==='ally-2').poisonTurns,2);

// Valid, caller-specified heal rows and one explicit named cleanse are applied
// after the exchange; no formula or recipient selection is inferred here.
const connectedRoster=makeCombatants();
const saint=connectedRoster.find(x=>x.id==='saint-caster');
const ally2=connectedRoster.find(x=>x.id==='ally-2');
const ally3=connectedRoster.find(x=>x.id==='ally-3');
const saintHpBefore=saint.hp;
const ally3HpBefore=ally3.hp;
const outcome={
 cleanse:{effectName:'Poison',recipientId:'ally-2'},
 evidence:'synthetic test supplied explicit event-time applied outcomes',
 recipientHeals:[
  {recipientId:'saint-caster',appliedAmount:500},
  {recipientId:'ally-3',appliedAmount:1200}
 ]
};
const connected=resolve(connectedRoster,{blessedRecovery:outcome},54022);
assert.equal(connected.damage.evasion.triggered,false);
assert.ok(connected.damage.target.dealt>0);
assert.equal(saint.resource,25);
assert.equal(ally2.poisonTurns,0);
const cleanseEvent=connected.riderEvents.find(x=>x.effect==='blessed_recovery_cleanse');
assert.ok(cleanseEvent);
assert.equal(cleanseEvent.recipientId,'ally-2');
assert.equal(cleanseEvent.effectName,'Poison');
const healEvents=connected.riderEvents.filter(x=>x.effect==='blessed_recovery_heal');
assert.equal(healEvents.length,2);
assert.equal(healEvents.find(x=>x.recipientId==='saint-caster').healed,500);
assert.equal(healEvents.find(x=>x.recipientId==='ally-3').healed,1200);
assert.equal(saint.hp,saintHpBefore-connected.damage.retaliation.dealt+500);
assert.equal(ally3.hp,ally3HpBefore+1200);

// An event outcome that claims applied heals/cleanse cannot be committed for an
// evaded cast. Validation rejects before changing the selected recipient state.
const evadedRoster=makeCombatants({evaded:true});
const evadedSaint=evadedRoster.find(x=>x.id==='saint-caster');
const evadedAlly2=evadedRoster.find(x=>x.id==='ally-2');
const evadedAlly3=evadedRoster.find(x=>x.id==='ally-3');
const evadedSaintHp=evadedSaint.hp;
const evadedAlly3Hp=evadedAlly3.hp;
assert.throws(()=>resolve(evadedRoster,{blessedRecovery:outcome},54023),
 error=>error.code==='STRATEGY_BLESSED_RECOVERY_CLEANSE_EVADE_OR_HIT_UNRESOLVED');
assert.equal(evadedSaint.resource,0);
assert.equal(evadedSaint.hp,evadedSaintHp);
assert.equal(evadedAlly2.poisonTurns,2);
assert.equal(evadedAlly3.hp,evadedAlly3Hp);

console.log('R540 Blessed Recovery R182/R453 audit passed: 15 exact Grace 5v5 candidates; wrong Zeal and 1v1 quarantined; missing/malformed event-time outcomes fail closed; connected caller-supplied heal amounts and named Poison cleanse apply post-exchange; evaded applied-outcome claims rejected; no heal formula, proc rate or target-selection inference; Tier 1 only');
