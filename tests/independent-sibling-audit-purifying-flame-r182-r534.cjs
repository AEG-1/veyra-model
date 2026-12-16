'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book=require('../data/skill_book.json');
const riders=require('../data/skill_riders.json');
const SKILL='Purifying Flame';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
const auditFactory=provider.legalSiblingAuditFactory;
assert.equal(typeof auditFactory,'function');
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,12);
assert.equal(book.skills[SKILL].mult,18);
assert.ok(book.kits.Inquisitor.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Zeal']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,9);
assert.equal(R182.skills[SKILL].uniqueMatches,9);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});
assert.equal(riders.skills[SKILL].damageVsBuffMultiplier,1.4);

const identity={scenarioId:'r534-purifying-flame-r182-buff-and-burn-boundaries',initialStateCluster:'r534-inquisitor-zeal-5v5-separated-buff-burn'};
const rosterIds=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Zeal',exact:true},
 {actorId:'enemy-2',resourceName:'Zeal',exact:true},
 {actorId:'ally-4',resourceName:'Zeal',exact:true},
 {actorId:'enemy-5',resourceName:'Grace',exact:false}
];
function makeRoster(c,v){return rosterIds.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?'Inquisitor':'Paladin',position:Number(id.slice(-1))+(v%2),
  alive:true,hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:0,
  tokens:100,tokensMax:100,advancedResourceName:actor?c.resourceName:'Oath',
  resource:actor?0:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R534 actor-bound inventory; resource/loadout state is not authenticated'
}));}
const specs=configs.map((c,i)=>{const seed=53401+i,roster=makeRoster(c,i);return {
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
assert.equal(cluster.variationReport.advancedResources.varied,true);

let exactCandidates=0;
for(let i=0;i<cluster.roots.length;i++){
 const c=configs[i],spec=specs[i],receipt=cluster.roots[i].receipt;
 const actor=spec.roster.find(u=>u.id===c.actorId);
 const enemyIds=spec.roster.filter(u=>u.side!==actor.side&&u.alive===true&&u.hp>0).map(u=>String(u.id)).sort();
 const actions=receipt.legalActions.filter(a=>a.skill.name===SKILL);
 const disposition=receipt.skillDispositionReport.find(d=>d.skillName===SKILL);
 assert.ok(disposition);
 if(!c.exact){
  assert.equal(actions.length,0);
  assert.notEqual(disposition.status,'legal_candidates');
  continue;
 }
 assert.equal(disposition.status,'legal_candidates');
 assert.equal(actions.length,5);
 const audit=auditFactory({receipt,roster:spec.roster,mode:'5v5',offlineActorLoadoutManifests:spec.offlineActorLoadoutManifests});
 assert.equal(audit.schema,'veyra.r514.independent_legal_sibling_audit.v1');
 assert.equal(audit.evidenceTier,'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
 assert.equal(audit.summary.allLegalSiblingsProven,false);
 assert.deepEqual(audit.independentlyCompleteSkills,[SKILL]);
 const row=audit.perSkill.find(item=>item.skillName===SKILL);
 assert.ok(row);assert.equal(row.status,'exact');assert.equal(row.envelopeReevaluatedIndependently,true);
 assert.equal(row.expected.length,5);assert.equal(row.actual.length,5);
 assert.deepEqual(row.expected.map(item=>String(item.targetId)).sort(),enemyIds);
 assert.deepEqual(actions.map(a=>String(a.targetId)).sort(),enemyIds);
 for(const action of actions){
  assert.equal(action.actorId,c.actorId);
  assert.deepEqual(action.targetIds,[]);
  assert.equal(action.tokenTransition.cost,12);
  assert.equal(action.turnBonus,1);
  assert.deepEqual(action.resourceTransition,{gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true});
  assert.equal(action.procCatalogComplete,true);
  assert.deepEqual(action.procConfig,[]);
  assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(),enemyIds);
  assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length,10);
 }
 exactCandidates+=actions.length;
}
assert.equal(exactCandidates,15);

// R182 row is 5v5-scoped; same skill/resource names do not widen it to solo.
const soloRoster=[
 {id:'solo-inquisitor',side:'ally',class:'Inquisitor',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Zeal',resource:0,resourceMax:100,stunTurns:0},
 {id:'solo-target',side:'enemy',class:'Paladin',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Oath',resource:25,resourceMax:100,stunTurns:0}
];
const soloManifests=soloRoster.map(u=>manifestFactory({actorId:u.id,className:u.class,side:u.side,mode:'1v1',...identity,seed:53409,
 skillNames:u.id==='solo-inquisitor'?[SKILL]:['Judgment Bash'],assumption:'Tier 1 synthetic R534 wrong-mode canary'}));
const solo=provider.decisionRootReceiptFactory({roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],actorId:'solo-inquisitor',
 phase:'action_decision',...identity,seed:53409,offlineActorLoadoutManifests:soloManifests,
 initialCycleEligibleActorIds:soloRoster.map(u=>u.id)});
assert.equal(solo.legalActions.filter(a=>a.skill.name===SKILL).length,0);
assert.notEqual(solo.skillDispositionReport.find(d=>d.skillName===SKILL).status,'legal_candidates');

function fighter({id,side,className='Inquisitor',attack=1000,hasBuff=false,burn=false}){
 const unit=api.effects.makeCombatant({id,side,maxHP:100000,hp:100000,shield:0,resource:0,resourceMax:100,
  advancedResourceName:'Zeal',class:className,attackCore:attack,attackEquipment:Math.round(attack*.2),
  defenseCore:600,defenseEquipment:120,critChance:0,critMultiplier:1,
  retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance:0,tokens:100,tokensMax:100,chaosMarks:0});
 unit.hasBuff=hasBuff;
 unit.burnTurns=burn?2:0;
 unit.burnDamagePenaltyActive=burn;
 unit.burnActionPending=burn;
 return unit;
}
const transition={gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true};
function cast(seed,{hasBuff=false,burn=false}={}){
 const actor=fighter({id:'inquisitor',side:'ally',attack:1000});
 const target=fighter({id:'target',side:'enemy',className:'Paladin',attack:100,hasBuff,burn});
 const result=api.engine.resolveAttack({attacker:actor,defender:target,skill:{name:SKILL},
  eventKey:'r534-'+seed,rng:new api.triggers.RandomStream(seed),resourceTransition:transition,
  riderOutcomes:{},procConfig:[],combatants:[actor,target]});
 return {actor,target,result};
}

// Buff state controls only the 1.40 damage multiplier; Burn state controls
// the separate outgoing-penalty cleanse. Test all four combinations.
const cleanBuffed=cast(53420,{hasBuff:true,burn:false});
assert.equal(cleanBuffed.result.skillRiders.skillRiderMultiplier,1.4);
assert.equal(cleanBuffed.actor.resource,25);
const cleanPlain=cast(53421,{hasBuff:false,burn:false});
assert.equal(cleanPlain.result.skillRiders.skillRiderMultiplier,1);
const burnBuffed=cast(53422,{hasBuff:true,burn:true});
assert.equal(burnBuffed.result.skillRiders.skillRiderMultiplier,1.4);
const burnPlain=cast(53423,{hasBuff:false,burn:true});
assert.equal(burnPlain.result.skillRiders.skillRiderMultiplier,1);

// Every living target has an explicit burnTurns counter. The post-hit rider
// clears only the Burn damage-penalty flags; it does not erase burn duration.
for(const outcome of [cleanBuffed,cleanPlain]){
 const event=outcome.result.riderEvents.find(e=>e.type==='cleanse'&&e.source===SKILL);
 assert.ok(event);
 assert.equal(event.removed,false);
 assert.equal(outcome.target.burnTurns,0);
 assert.equal(outcome.target.burnDamagePenaltyActive,false);
 assert.equal(outcome.target.burnActionPending,false);
}
for(const outcome of [burnBuffed,burnPlain]){
 const event=outcome.result.riderEvents.find(e=>e.type==='cleanse'&&e.source===SKILL);
 assert.ok(event);
 assert.equal(event.removed,true);
 assert.equal(event.burnTurnsRemaining,2);
 assert.equal(outcome.target.burnTurns,2);
 assert.equal(outcome.target.burnDamagePenaltyActive,false);
 assert.equal(outcome.target.burnActionPending,false);
}

console.log('R534 Purifying Flame R182 audit passed: 15 exact Zeal 5v5 target candidates; Grace and 1v1 quarantined; damage multiplier ×1.40 follows buff state independently of Burn; living-target cleanse removes Burn damage-penalty/action-pending flags but retains burn duration; Tier 1 only');
