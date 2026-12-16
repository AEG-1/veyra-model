'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book=require('../data/skill_book.json');
const SKILL='Rampage Howl';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,12);
assert.ok(book.kits.Berserker.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Rage']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,54);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});
const identity={scenarioId:'r528-rampage-howl-r182-full-rage',initialStateCluster:'r528-rage-meter-consumption-variants'};
const ids=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Rage',resource:0,exact:true},
 {actorId:'ally-2',resourceName:'Rage',resource:75,exact:true},
 {actorId:'enemy-1',resourceName:'Rage',resource:100,exact:true},
 {actorId:'ally-1',resourceName:'Oath',resource:100,exact:false}
];
function rosterFor(c,v){return ids.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?'Berserker':'Paladin',position:Number(id.slice(-1))+(v%2),alive:true,
  hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:0,tokens:100,tokensMax:100,
  advancedResourceName:actor?c.resourceName:'Oath',resource:actor?c.resource:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R528 actor-bound inventory; reference kit is not authenticated'
}));}
const specs=configs.map((c,i)=>{const roster=rosterFor(c,i),seed=52801+i;return {
 seed,actorId:c.actorId,phase:'action_decision',roster,
 sideOrder:i%2===0?['ally','enemy']:['enemy','ally'],
 initialCycleEligibleActorIds:roster.map(u=>u.id),offlineActorLoadoutManifests:manifests(roster,c,seed)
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
let exact=0;
for(let i=0;i<cluster.roots.length;i++){
 const c=configs[i],spec=specs[i],receipt=cluster.roots[i].receipt;
 const actor=spec.roster.find(u=>u.id===c.actorId);
 const enemyIds=spec.roster.filter(u=>u.side!==actor.side&&u.alive&&u.hp>0).map(u=>String(u.id)).sort();
 const actions=receipt.legalActions.filter(a=>a.skill.name===SKILL);
 const disposition=receipt.skillDispositionReport.find(d=>d.skillName===SKILL);
 if(!c.exact){
  assert.equal(actions.length,0);assert.ok(disposition);assert.notEqual(disposition.status,'legal_candidates');
  assert.ok(['unknown_availability_gate','action_envelope_input_unknown'].includes(disposition.reasonCode));continue;
 }
 assert.ok(disposition);assert.equal(disposition.status,'legal_candidates');
 assert.equal(disposition.legalActionCount,5);assert.equal(disposition.targetCandidateCount,5);assert.equal(actions.length,5);
 assert.deepEqual(actions.map(a=>String(a.targetId)).sort(),enemyIds);
 for(const action of actions){
  assert.deepEqual(action.targetIds,[]);
  assert.equal(action.tokenTransition.cost,12);
  assert.equal(action.turnBonus,1);
  assert.deepEqual(action.resourceTransition,{gain:25,max:100,consumeAtMax:true,gainOnlyIfAlive:true});
  assert.equal(action.procCatalogComplete,true);assert.deepEqual(action.procConfig,[]);
  assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(),enemyIds);
  assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length,10);
 }
 exact+=actions.length;
}
assert.equal(exact,15);
// Solo remains outside the R182 5v5 evidence scope.
const soloRoster=[
 {id:'solo-berserker',side:'ally',class:'Berserker',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Rage',resource:0,resourceMax:100,stunTurns:0},
 {id:'solo-enemy',side:'enemy',class:'Paladin',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Oath',resource:25,resourceMax:100,stunTurns:0}
];
const soloManifests=soloRoster.map(u=>manifestFactory({actorId:u.id,className:u.class,side:u.side,mode:'1v1',...identity,seed:52809,skillNames:u.id==='solo-berserker'?[SKILL]:['Judgment Bash'],assumption:'Tier 1 synthetic wrong-mode canary'}));
const solo=provider.decisionRootReceiptFactory({roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],actorId:'solo-berserker',phase:'action_decision',...identity,seed:52809,offlineActorLoadoutManifests:soloManifests,initialCycleEligibleActorIds:soloRoster.map(u=>u.id)});
assert.equal(solo.legalActions.filter(a=>a.skill.name===SKILL).length,0);
assert.notEqual(solo.skillDispositionReport.find(d=>d.skillName===SKILL).status,'legal_candidates');
function fighter({id,side,className,hp=100000,attack=1500,resource=0,evadeChance=0}){
 return api.effects.makeCombatant({id,side,maxHP:100000,hp,shield:0,resource,resourceMax:100,advancedResourceName:'Rage',class:className,
  attackCore:attack,attackEquipment:Math.round(attack*.2),defenseCore:500,defenseEquipment:100,
  critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance,
  tokens:100,tokensMax:100,chaosMarks:0});
}
const rng=seed=>new api.triggers.RandomStream(seed);
const fullTransition={gain:25,max:100,consumeAtMax:true,gainOnlyIfAlive:true};
function execute(resource,seed,evaded=false){
 const actor=fighter({id:'berserker',side:'ally',className:'Berserker',resource});
 const target=fighter({id:'defender',side:'enemy',className:evaded?null:'Paladin',attack:100,evadeChance:evaded?1:0});
 const result=api.engine.resolveAttack({attacker:actor,defender:target,skill:{name:SKILL},eventKey:'r528-'+resource+'-'+seed,rng:rng(seed),
  resourceTransition:fullTransition,riderOutcomes:{},procConfig:[],combatants:[actor,target]});
 return {actor,target,result};
}
for(const row of [
 {before:0,seed:52820,consumed:false,after:25,reductionPct:20,ownerActions:1},
 {before:75,seed:52821,consumed:false,after:100,reductionPct:20,ownerActions:1},
 {before:100,seed:52822,consumed:true,after:25,reductionPct:40,ownerActions:2}
]){
 const {actor,target,result}=execute(row.before,row.seed);
 assert.equal(result.damage.evasion.triggered,false);
 assert.ok(result.damage.target.dealt>0);
 assert.equal(actor.resource,row.after);
 const reduction=result.riderEvents.find(e=>e.effect==='rampage_howl_incoming_reduction');
 const taunt=result.riderEvents.find(e=>e.effect==='taunt_aura_applied');
 assert.ok(reduction);assert.ok(taunt);
 assert.equal(reduction.reductionPct,row.reductionPct);
 assert.equal(reduction.ownerActions,row.ownerActions);
 assert.equal(reduction.consumedFullRageBeforeGain,row.consumed);
 assert.equal(taunt.source,'Rampage Howl');
 assert.equal(taunt.turns,row.ownerActions);
 assert.equal(taunt.consumedFullRageBeforeGain,row.consumed);
 assert.equal(actor.tauntTurnsRemaining,row.ownerActions);
 assert.equal(actor.tauntSkipNextOwnerEnd,true);
 assert.equal(actor.tauntSource,'Rampage Howl');
 assert.equal(api.effects.activeModifier(actor,'damage_taken'),1-row.reductionPct/100);
}
// Taunt aura lifecycle and incoming damage modifier duration are two separate
// owner-action clocks. Check fresh cast, opposing owner turn and caster expiry.
for(const row of [
 {resource:0,seed:52830,turns:1,modifier:.8},
 {resource:100,seed:52831,turns:2,modifier:.6}
]){
 const {actor,target:defender}=execute(row.resource,row.seed);
 api.effects.advanceOwnerTurn(actor);
 assert.equal(actor.tauntSkipNextOwnerEnd,false);
 assert.equal(actor.tauntTurnsRemaining,row.turns);
 api.effects.advanceOwnerTurn(defender);
 assert.equal(actor.tauntTurnsRemaining,row.turns);
 for(let left=row.turns-1;left>=0;left--){
  api.effects.advanceOwnerTurn(actor);
  assert.equal(actor.tauntTurnsRemaining,left);
  if(left===0)assert.equal(actor.tauntSource,null);
  else {api.effects.advanceOwnerTurn(defender);assert.equal(actor.tauntTurnsRemaining,left);}
 }
 assert.equal(api.effects.activeModifier(actor,'damage_taken'),row.modifier);
 for(let n=row.ownerActions??row.turns;n>0;n--){
  api.effects.advanceApplierAction([actor],actor.id);
  if(n===1)assert.equal(api.effects.activeModifier(actor,'damage_taken'),1);
  else assert.equal(api.effects.activeModifier(actor,'damage_taken'),row.modifier);
 }
}
// Full Rage is consumed even when the action is evaded, but neither aura rider
// is applied/announced.
const evaded=execute(100,52840,true);
assert.equal(evaded.result.damage.evasion.triggered,true);
assert.equal(evaded.actor.resource,25);
assert.equal(evaded.actor.tauntTurnsRemaining,0);
assert.equal(evaded.actor.tauntSource,null);
assert.equal(evaded.result.riderEvents.some(e=>e.effect==='rampage_howl_incoming_reduction'),false);
assert.equal(evaded.result.riderEvents.some(e=>e.effect==='taunt_aura_applied'),false);

console.log('R528 Rampage Howl R182/R421 audit passed: 15 exact Rage 5v5 candidates; wrong resource and 1v1 quarantined; 0/75 Rage stays base 20% one-action form; full 100 Rage consumed before +25 selects 40% two-action form; fresh-cast/owner-turn clocks and evasion pass; no forced redirection or HP-cost claim; Tier 1 only');
