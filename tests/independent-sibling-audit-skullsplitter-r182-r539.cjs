'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const riders=require('../data/skill_riders.json');
const book=require('../data/skill_book.json');
const SKILL='Skullsplitter';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
const auditFactory=provider.legalSiblingAuditFactory;
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,8);
assert.equal(book.skills[SKILL].mult,13);
assert.ok(book.kits.Berserker.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Rage']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,129);
assert.equal(R182.skills[SKILL].uniqueMatches,86);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});
assert.deepEqual(riders.skills[SKILL],{fullBarMultiplier:1.4});
assert.equal(book.barBonus.Berserker,undefined);

// Exact R182 action-pair sibling reconstruction: before=0, +25 after, 5v5 only.
const identity={scenarioId:'r539-skullsplitter-r182-rage',initialStateCluster:'r539-skullsplitter-exact-rage-pair-and-fullbar-formula'};
const ids=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Rage',resource:0,exact:true},
 {actorId:'enemy-1',resourceName:'Rage',resource:0,exact:true},
 {actorId:'ally-2',resourceName:'Rage',resource:0,exact:true},
 {actorId:'ally-1',resourceName:'Oath',resource:0,exact:false}
];
function rosterFor(c,v){return ids.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?'Berserker':'Paladin',position:Number(id.slice(-1))+(v%2),
  alive:true,hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:0,tokens:100,tokensMax:100,
  advancedResourceName:actor?c.resourceName:'Oath',resource:actor?c.resource:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R539 actor-bound inventory; reference class kit is not authenticated'
}));}
const specs=configs.map((c,i)=>{const roster=rosterFor(c,i),seed=53901+i;return {
 seed,actorId:c.actorId,phase:'action_decision',roster,
 sideOrder:i%2===0?['ally','enemy']:['enemy','ally'],
 initialCycleEligibleActorIds:roster.map(u=>u.id),
 offlineActorLoadoutManifests:manifests(roster,c,seed)
};});
const cluster=clusterFactory({scenarioId:identity.scenarioId,initialStateCluster:identity.initialStateCluster,mode:'5v5',rootSpecs:specs});
assert.equal(cluster.schema,'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.summary.rootCount,4);
assert.equal(cluster.summary.distinctSeedCount,4);
assert.equal(cluster.summary.distinctDecisionStateCount,4);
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
  assert.ok(['unknown_availability_gate','action_envelope_input_unknown'].includes(disposition.reasonCode));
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

// R182 legal-pair fixture is Rage 0→25. The following direct Engine probes
// isolate the fullBarMultiplier rule only; nonzero/full meter values here are
// not claims of additional R182 action-readiness pairs.
function fighter({id,side,className,resource=0,hp=100000,attackCore=1800,attackEquipment=360,defenseCore=500,defenseEquipment=100}){
 return api.effects.makeCombatant({id,side,maxHP:100000,hp,shield:0,resource,resourceMax:100,
  advancedResourceName:side==='ally'?'Rage':'Oath',class:className,
  attackCore,attackEquipment,defenseCore,defenseEquipment,
  critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance:0,
  tokens:100,tokensMax:100,chaosMarks:0});
}
const directTransition={gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true};
function resolveAtRage(rage,seed){
 const actor=fighter({id:'r539-berserker',side:'ally',className:'Berserker',resource:rage,hp:100000});
 const target=fighter({id:'r539-target',side:'enemy',className:'Paladin',resource:25});
 const result=api.engine.resolveAttack({attacker:actor,defender:target,skill:{name:SKILL},
  eventKey:'r539-rage-'+rage+'-'+seed,rng:new api.triggers.RandomStream(seed),
  resourceTransition:directTransition,riderOutcomes:{},procConfig:[],combatants:[actor,target]});
 return {actor,target,result};
}
for(const row of [
 {rage:0,expectedBarFactor:1,after:25},
 {rage:75,expectedBarFactor:1,after:100},
 {rage:100,expectedBarFactor:1.4,after:100}
]){
 const {actor,result}=resolveAtRage(row.rage,53920+row.rage);
 assert.equal(result.damage.evasion.triggered,false);
 assert.ok(result.damage.stages.afterSkill>0);
 assert.equal(result.damage.stages.afterBar,result.damage.stages.afterSkill*row.expectedBarFactor);
 assert.equal(actor.resource,row.after);
 assert.equal(result.resourceEvent.beforeAction,row.rage);
 assert.equal(result.resourceEvent.after,row.after);
}
console.log('R539 Skullsplitter R182 audit passed: 15 exact Rage 5v5 candidates; wrong Oath and 1v1 quarantined; the R182 action pair is Rage 0→25; direct formula probes show no full-bar multiplier at 0/75 and ×1.4 at full 100; nonzero/full-meter probes are not readiness claims; Tier 1 only');
