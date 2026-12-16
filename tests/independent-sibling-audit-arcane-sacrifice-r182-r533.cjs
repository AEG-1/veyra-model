'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book=require('../data/skill_book.json');
const SKILL='Arcane Sacrifice';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
const auditFactory=provider.legalSiblingAuditFactory;
assert.equal(typeof auditFactory,'function');
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,3);
assert.equal(book.skills[SKILL].mult,2);
for(const className of ['Grand Mage','Mage','Magic Knight'])assert.ok(book.kits[className].includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Arcane Charge']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,1);
assert.equal(R182.skills[SKILL].uniqueMatches,1);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});

const identity={scenarioId:'r533-arcane-sacrifice-r182-owner-action-self-buffs',initialStateCluster:'r533-arcane-charge-five-v-five-and-self-effect-clock'};
const rosterIds=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Arcane Charge',exact:true},
 {actorId:'enemy-2',resourceName:'Arcane Charge',exact:true},
 {actorId:'ally-4',resourceName:'Arcane Charge',exact:true},
 {actorId:'enemy-5',resourceName:'Focus',exact:false}
];
function makeRoster(c,v){return rosterIds.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?'Grand Mage':'Paladin',position:Number(id.slice(-1))+(v%2),
  alive:true,hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:0,
  tokens:100,tokensMax:100,advancedResourceName:actor?c.resourceName:'Oath',
  resource:actor?0:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R533 actor-bound inventory; class kits and resource state are assumptions, not authenticated loadouts'
}));}
const specs=configs.map((c,i)=>{const seed=53301+i,roster=makeRoster(c,i);return {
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
  assert.equal(action.tokenTransition.cost,3);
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

// R182 records the pair in 5v5. Do not extend it to the solo queue.
const soloRoster=[
 {id:'solo-mage',side:'ally',class:'Grand Mage',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Arcane Charge',resource:0,resourceMax:100,stunTurns:0},
 {id:'solo-target',side:'enemy',class:'Paladin',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Oath',resource:25,resourceMax:100,stunTurns:0}
];
const soloManifests=soloRoster.map(u=>manifestFactory({actorId:u.id,className:u.class,side:u.side,mode:'1v1',...identity,seed:53309,
 skillNames:u.id==='solo-mage'?[SKILL]:['Judgment Bash'],assumption:'Tier 1 synthetic R533 wrong-mode canary'}));
const solo=provider.decisionRootReceiptFactory({roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],actorId:'solo-mage',
 phase:'action_decision',...identity,seed:53309,offlineActorLoadoutManifests:soloManifests,
 initialCycleEligibleActorIds:soloRoster.map(u=>u.id)});
assert.equal(solo.legalActions.filter(a=>a.skill.name===SKILL).length,0);
assert.notEqual(solo.skillDispositionReport.find(d=>d.skillName===SKILL).status,'legal_candidates');

function fighter({id,side,className='Grand Mage',attack=1400,burn=false}){
 const unit=api.effects.makeCombatant({id,side,maxHP:100000,hp:100000,shield:0,resource:0,resourceMax:100,
  advancedResourceName:'Arcane Charge',class:className,attackCore:attack,attackEquipment:Math.round(attack*.2),
  defenseCore:600,defenseEquipment:120,critChance:0,critMultiplier:1,
  retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance:0,tokens:100,tokensMax:100,chaosMarks:0});
 if(burn){unit.burnTurns=1;unit.burnDamagePenaltyActive=true;}
 return unit;
}
const transition={gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true};
function cast(seed,{burn=false}={}){
 const actor=fighter({id:'grand-mage',side:'ally',burn});
 const target=fighter({id:'target',side:'enemy',className:'Paladin',attack:100});
 const result=api.engine.resolveAttack({attacker:actor,defender:target,skill:{name:SKILL},
  eventKey:'r533-'+seed,rng:new api.triggers.RandomStream(seed),resourceTransition:transition,
  riderOutcomes:{},procConfig:[],combatants:[actor,target]});
 return {actor,target,result};
}

// Connected cast applies the two caster-owned effects for exactly one caster
// action, without consuming the effect on the opposing actor's action.
const connected=cast(53320);
assert.equal(connected.actor.resource,25);
assert.deepEqual(connected.actor.effects.filter(e=>e.source===SKILL).map(e=>({
 key:e.key,multiplier:e.multiplier,turns:e.turns,source:e.source,applierId:e.applierId
})).sort((a,b)=>a.key.localeCompare(b.key)),[
 {key:'defense_core',multiplier:0.5,turns:1,source:SKILL,applierId:connected.actor.id},
 {key:'outgoing_damage',multiplier:1.16,turns:1,source:SKILL,applierId:connected.actor.id}
].sort((a,b)=>a.key.localeCompare(b.key)));
assert.equal(api.effects.activeOutgoingDamageModifier(connected.actor),1.16);
assert.equal(api.effects.activeModifier(connected.actor,'defense_core'),0.5);
api.effects.advanceApplierAction([connected.actor,connected.target],connected.target.id);
assert.equal(connected.actor.effects.filter(e=>e.source===SKILL).length,2);
assert.equal(api.effects.activeOutgoingDamageModifier(connected.actor),1.16);
assert.equal(api.effects.activeModifier(connected.actor,'defense_core'),0.5);
const expired=api.effects.advanceApplierAction([connected.actor,connected.target],connected.actor.id);
assert.equal(connected.actor.effects.filter(e=>e.source===SKILL).length,0);
assert.equal(api.effects.activeOutgoingDamageModifier(connected.actor),1);
assert.equal(api.effects.activeModifier(connected.actor,'defense_core'),1);
assert.equal(expired.filter(e=>e.source===SKILL).length,2);

// A live Burn penalty wins over the +16% outgoing boost, while the separate
// defense-core reduction remains active; do not multiply the two outgoing lanes.
const burned=cast(53321,{burn:true});
assert.ok(burned.actor.effects.some(e=>e.key==='outgoing_damage'&&e.source===SKILL&&e.multiplier===1.16));
assert.equal(api.effects.activeOutgoingDamageModifier(burned.actor),0.90);
assert.equal(api.effects.activeModifier(burned.actor,'defense_core'),0.5);

console.log('R533 Arcane Sacrifice R182 audit passed: 15 exact Arcane Charge 5v5 target candidates; Focus and 1v1 quarantined; connected cast applies caster-owned outgoing_damage ×1.16 and defense_core ×0.5 for one applier action; opposing actor action preserves both, caster action expires both; Burn penalty suppresses boost while defense reduction remains; Tier 1 only');
