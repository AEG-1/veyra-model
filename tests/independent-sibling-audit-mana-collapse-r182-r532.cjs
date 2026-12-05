'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book=require('../data/skill_book.json');
const skillRiders=require('../data/skill_riders.json');
const SKILL='Mana Collapse';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
const auditFactory=provider.legalSiblingAuditFactory;
assert.equal(typeof auditFactory,'function');
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,12);
assert.ok(book.kits['Grand Mage'].includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Arcane Charge']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,92);
assert.equal(R182.skills[SKILL].uniqueMatches,78);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});
assert.equal(skillRiders.skills[SKILL].shieldStripRate,0.5);
assert.equal(skillRiders.skills[SKILL].damageVsShieldMultiplier,1.35);

const identity={scenarioId:'r532-mana-collapse-r182-shield-strip',initialStateCluster:'r532-exact-arcane-charge-5v5-and-prehit-shield-strip'};
const rosterIds=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Arcane Charge',resource:0,exact:true},
 {actorId:'ally-3',resourceName:'Arcane Charge',resource:0,exact:true},
 {actorId:'enemy-2',resourceName:'Arcane Charge',resource:0,exact:true},
 {actorId:'ally-2',resourceName:'Focus',resource:0,exact:false}
];
function makeRoster(c,v){return rosterIds.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?'Grand Mage':'Paladin',position:Number(id.slice(-1))+(v%2),
  alive:true,hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:(v+i)%4,
  tokens:100,tokensMax:100,advancedResourceName:actor?c.resourceName:'Oath',
  resource:actor?c.resource:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R532 actor-bound skill subset; not an authenticated loadout'
}));}
const specs=configs.map((c,i)=>{const seed=53201+i,roster=makeRoster(c,i);return {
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

// The R182 pair is exact only in team 5v5. Do not extend it to solo.
const soloRoster=[
 {id:'solo-mage',side:'ally',class:'Grand Mage',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Arcane Charge',resource:0,resourceMax:100,stunTurns:0},
 {id:'solo-paladin',side:'enemy',class:'Paladin',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Oath',resource:25,resourceMax:100,stunTurns:0}
];
const soloManifests=soloRoster.map(u=>manifestFactory({actorId:u.id,className:u.class,side:u.side,mode:'1v1',...identity,seed:53209,
 skillNames:u.id==='solo-mage'?[SKILL]:['Judgment Bash'],assumption:'Tier 1 synthetic R532 wrong-mode canary'}));
const solo=provider.decisionRootReceiptFactory({roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],actorId:'solo-mage',
 phase:'action_decision',...identity,seed:53209,offlineActorLoadoutManifests:soloManifests,
 initialCycleEligibleActorIds:soloRoster.map(u=>u.id)});
assert.equal(solo.legalActions.filter(a=>a.skill.name===SKILL).length,0);
assert.notEqual(solo.skillDispositionReport.find(d=>d.skillName===SKILL).status,'legal_candidates');

function fighter({id,side,className='Grand Mage',attack=900,shield=0,evadeChance=0}){
 return api.effects.makeCombatant({id,side,maxHP:100000,hp:100000,shield,resource:0,resourceMax:100,
  advancedResourceName:'Arcane Charge',class:className,attackCore:attack,attackEquipment:Math.round(attack*.2),
  defenseCore:500,defenseEquipment:100,critChance:0,critMultiplier:1,
  retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance,tokens:100,tokensMax:100,chaosMarks:0});
}
const transition={gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true};
function resolve({seed,shield=0,evaded=false,pierce=false}={}){
 const attacker=fighter({id:'grand-mage',side:'ally',attack:900});
 const defender=fighter({id:'target',side:'enemy',className:evaded?null:'Paladin',attack:100,
  shield,evadeChance:evaded?1:0});
 const result=api.engine.resolveAttack({attacker,defender,skill:{name:SKILL,...(pierce?{pierce:true}:{})},
  eventKey:'r532-'+seed,rng:new api.triggers.RandomStream(seed),resourceTransition:transition,
  riderOutcomes:{},procConfig:[],combatants:[attacker,defender]});
 return {attacker,defender,result};
}
// Connected hit with shield: strip exactly 50% before the primary hit and
// apply the documented 1.35 shield-target damage multiplier.
const connected=resolve({seed:53220,shield:200000});
assert.equal(connected.result.damage.evasion.triggered,false);
assert.equal(connected.attacker.resource,25);
assert.equal(connected.result.skillRiders.skillRiderMultiplier,1.35);
const strip=connected.result.riderEvents.find(event=>event.effect==='shield_strip');
assert.ok(strip);
assert.equal(strip.removed,100000);
assert.equal(strip.remaining,100000);
assert.equal(strip.timing,'before_primary_hit');
// The remaining shield can absorb the entire primary hit; verify the shield
// was reduced again after the 50% pre-hit strip instead of assuming HP loss.
assert.ok(connected.defender.shield<100000);

// No shield means no strip event and no shield-specific multiplier.
const noShield=resolve({seed:53221,shield:0});
assert.equal(noShield.result.skillRiders.skillRiderMultiplier,1);
assert.equal(noShield.result.riderEvents.some(event=>event.effect==='shield_strip'),false);
assert.equal(noShield.attacker.resource,25);

// Evaded + shield and shield-piercing + shield are unresolved orderings. Both
// must throw before mutating resource or shield.
function invalidResolution({seed,evaded=false,pierce=false}={}){
 const attacker=fighter({id:'invalid-mage',side:'ally',attack:900});
 const defender=fighter({id:'invalid-target',side:'enemy',className:evaded?null:'Paladin',
  shield:200000,evadeChance:evaded?1:0});
 return {attacker,defender,run:()=>api.engine.resolveAttack({attacker,defender,
  skill:{name:SKILL,...(pierce?{pierce:true}:{})},eventKey:'r532-invalid-'+seed,
  rng:new api.triggers.RandomStream(seed),resourceTransition:transition,riderOutcomes:{},
  procConfig:[],combatants:[attacker,defender]})};
}
const evadedShield=invalidResolution({seed:53230,evaded:true});
assert.throws(evadedShield.run,{code:'STRATEGY_MANA_COLLAPSE_EVADE_STRIP_UNRESOLVED'});
assert.equal(evadedShield.attacker.resource,0);assert.equal(evadedShield.defender.shield,200000);
const piercedShield=invalidResolution({seed:53231,pierce:true});
assert.throws(piercedShield.run,{code:'STRATEGY_MANA_COLLAPSE_PIERCE_STRIP_UNRESOLVED'});
assert.equal(piercedShield.attacker.resource,0);assert.equal(piercedShield.defender.shield,200000);

console.log('R532 Mana Collapse R182 audit passed: 15 exact Arcane Charge 5v5 target candidates; Focus and 1v1 quarantined; connected shielded target has floor-removed 50% pre-hit strip and 1.35 damage multiplier; no-shield control has neither; evaded and shield-piercing shield-strip orderings fail closed atomically; Tier 1 only');
