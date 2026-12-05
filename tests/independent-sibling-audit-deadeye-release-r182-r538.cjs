'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const riders=require('../data/skill_riders.json');
const book=require('../data/skill_book.json');
const SKILL='Deadeye Release';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
const auditFactory=provider.legalSiblingAuditFactory;
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,8);
assert.equal(book.skills[SKILL].mult,12);
assert.ok(book.kits.Archer.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Focus']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,51);
assert.equal(R182.skills[SKILL].uniqueMatches,29);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});
assert.deepEqual(riders.skills[SKILL],{focusScaling:true});

const identity={scenarioId:'r538-deadeye-release-r182-focus',initialStateCluster:'r538-focus-scaling-critical-multiplier'};
const ids=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Focus',resource:0,exact:true},
 {actorId:'enemy-1',resourceName:'Focus',resource:0,exact:true},
 {actorId:'ally-2',resourceName:'Focus',resource:0,exact:true},
 {actorId:'ally-1',resourceName:'Oath',resource:0,exact:false}
];
function rosterFor(c,v){return ids.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?'Archer':'Paladin',position:Number(id.slice(-1))+(v%2),
  alive:true,hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:0,tokens:100,tokensMax:100,
  advancedResourceName:actor?c.resourceName:'Oath',resource:actor?c.resource:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R538 actor-bound inventory; reference class kit is not authenticated'
}));}
const specs=configs.map((c,i)=>{const roster=rosterFor(c,i),seed=53801+i;return {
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

// R182 is a selected 5v5 action-pair source; solo mode remains unsupported.
const soloRoster=[
 {id:'solo-archer',side:'ally',class:'Archer',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Focus',resource:0,resourceMax:100,stunTurns:0},
 {id:'solo-target',side:'enemy',class:'Paladin',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Oath',resource:25,resourceMax:100,stunTurns:0}
];
const soloManifests=soloRoster.map(u=>manifestFactory({actorId:u.id,className:u.class,side:u.side,mode:'1v1',...identity,seed:53809,
 skillNames:u.id==='solo-archer'?[SKILL]:['Judgment Bash'],assumption:'Tier 1 synthetic R538 wrong-mode canary'}));
const solo=provider.decisionRootReceiptFactory({roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],
 actorId:'solo-archer',phase:'action_decision',...identity,seed:53809,
 offlineActorLoadoutManifests:soloManifests,initialCycleEligibleActorIds:soloRoster.map(u=>u.id)});
assert.equal(solo.legalActions.filter(a=>a.skill.name===SKILL).length,0);
assert.notEqual(solo.skillDispositionReport.find(d=>d.skillName===SKILL).status,'legal_candidates');

function fighter({id,side,className,resource=0,critChance=1,critMultiplier=1,attackCore=1800,attackEquipment=360,defenseCore=500,defenseEquipment=100}){
 return api.effects.makeCombatant({id,side,maxHP:100000000,hp:100000000,shield:0,resource,resourceMax:100,
  advancedResourceName:side==='ally'?'Focus':'Oath',class:className,
  attackCore,attackEquipment,defenseCore,defenseEquipment,
  critChance,critMultiplier,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance:0,
  tokens:100,tokensMax:100,chaosMarks:0});
}
const transition={gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true};
function resolveAtFocus(focus,seed){
 const actor=fighter({id:'deadeye-archer',side:'ally',className:'Archer',resource:focus,critChance:1,critMultiplier:1});
 const target=fighter({id:'deadeye-target',side:'enemy',className:'Paladin',resource:25,critChance:0});
 const result=api.engine.resolveAttack({attacker:actor,defender:target,skill:{name:SKILL},
  eventKey:'r538-focus-'+focus+'-'+seed,rng:new api.triggers.RandomStream(seed),
  resourceTransition:transition,riderOutcomes:{},procConfig:[],combatants:[actor,target]});
 return {actor,target,result};
}
// The R182 legal-pair fixture above starts at Focus 0. These additional direct
// Engine probes isolate the source-implemented focusScaling formula only;
// they are not claims that R182 establishes legal readiness at nonzero Focus.
for(const row of [
 {focus:0,expectedMultiplier:1,after:25},
 {focus:25,expectedMultiplier:1.25,after:50},
 {focus:50,expectedMultiplier:1.50,after:75},
 {focus:75,expectedMultiplier:1.75,after:100},
 {focus:100,expectedMultiplier:2.00,after:100}
]){
 const {actor,target,result}=resolveAtFocus(row.focus,53820+row.focus);
 assert.equal(result.damage.targetCrit.triggered,true);
 assert.equal(result.damage.evasion.triggered,false);
 assert.ok(result.damage.targetPreCrit>0);
 assert.equal(result.damage.targetPostCrit,Math.floor(result.damage.targetPreCrit*row.expectedMultiplier+0.5));
 assert.equal(actor.resource,row.after);
 assert.equal(result.resourceEvent.beforeAction,row.focus);
 assert.equal(result.resourceEvent.after,row.after);
}
console.log('R538 Deadeye Release R182 audit passed: 15 exact Focus 5v5 candidates; wrong Oath and 1v1 quarantined; the source-defined focusScaling adds current Focus/100 to critical damage multiplier (direct formula-only probes 0/25/50/75/100); crit chance remains separate; Tier 1 only');
