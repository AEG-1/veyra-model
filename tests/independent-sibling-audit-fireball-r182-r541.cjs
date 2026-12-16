'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const riders=require('../data/skill_riders.json');
const book=require('../data/skill_book.json');
const SKILL='Fireball';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
const auditFactory=provider.legalSiblingAuditFactory;

assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,6);
assert.equal(book.skills[SKILL].mult,8);
assert.equal(book.skills[SKILL].extra,0.11);
for(const className of ['Grand Mage','Mage','Magic Knight'])assert.ok(book.kits[className].includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Arcane Charge','Runic Energy']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,20);
assert.equal(R182.skills[SKILL].uniqueMatches,20);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});
assert.deepEqual(riders.skills[SKILL],{splashRate:0.1});

const identity={
 scenarioId:'r541-fireball-r182-secondary-splash',
 initialStateCluster:'r541-fireball-two-resource-pairs-and-exact-splash-lane'
};
const ids=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',className:'Grand Mage',resourceName:'Arcane Charge',resource:0,exact:true},
 {actorId:'enemy-1',className:'Magic Knight',resourceName:'Runic Energy',resource:0,exact:true},
 {actorId:'ally-2',className:'Mage',resourceName:'Arcane Charge',resource:0,exact:true},
 {actorId:'ally-1',className:'Grand Mage',resourceName:'Focus',resource:0,exact:false}
];
function rosterFor(c,v){return ids.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?c.className:'Paladin',position:Number(id.slice(-1))+(v%2),
  alive:true,hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:0,
  tokens:100,tokensMax:100,advancedResourceName:actor?c.resourceName:'Oath',
  resource:actor?c.resource:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R541 actor-bound inventory; reference class kits are not authenticated loadouts'
}));}
const specs=configs.map((c,i)=>{const roster=rosterFor(c,i),seed=54101+i;return {
 seed,actorId:c.actorId,phase:'action_decision',roster,
 sideOrder:i%2===0?['ally','enemy']:['enemy','ally'],
 initialCycleEligibleActorIds:roster.map(u=>u.id),
 offlineActorLoadoutManifests:manifests(roster,c,seed)
};});
const cluster=clusterFactory({
 scenarioId:identity.scenarioId,initialStateCluster:identity.initialStateCluster,mode:'5v5',rootSpecs:specs
});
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
 const enemyIds=spec.roster.filter(u=>u.side!==actor.side&&u.slotVacant!==true&&u.alive===true&&u.hp>0).map(u=>String(u.id)).sort();
 const actions=receipt.legalActions.filter(a=>a.skill.name===SKILL);
 const disposition=receipt.skillDispositionReport.find(d=>d.skillName===SKILL);
 assert.ok(disposition);
 if(!c.exact){
  assert.equal(actions.length,0);
  assert.notEqual(disposition.status,'legal_candidates');
  assert.ok(['unknown_availability_gate','action_envelope_input_unknown'].includes(disposition.reasonCode));
  const audit=auditFactory({receipt,roster:spec.roster,mode:'5v5',offlineActorLoadoutManifests:spec.offlineActorLoadoutManifests});
  assert.deepEqual(audit.independentlyCompleteSkills,[]);
  const quarantined=audit.perSkill.find(row=>row.skillName===SKILL);
  assert.equal(quarantined.status,'quarantined');
  assert.equal(quarantined.reason,'exact_skill_resource_mode_pair_not_established');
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
 const row=audit.perSkill.find(item=>item.skillName===SKILL);
 assert.ok(row);assert.equal(row.status,'exact');assert.equal(row.envelopeReevaluatedIndependently,true);
 assert.equal(row.expected.length,5);assert.equal(row.actual.length,5);
 assert.deepEqual(row.expected.map(item=>String(item.targetId)).sort(),enemyIds);
 assert.deepEqual(actions.map(action=>String(action.targetId)).sort(),enemyIds);
 for(const action of actions){
  assert.equal(action.actorId,c.actorId);
  assert.deepEqual(action.targetIds,[]);
  assert.equal(action.tokenTransition.cost,6);
  assert.equal(action.turnBonus,1);
  assert.deepEqual(action.resourceTransition,{gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true});
  assert.equal(action.procCatalogComplete,true);
  assert.deepEqual(action.procConfig,[]);
  assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length,10);
  assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(),enemyIds);
 }
 exact+=actions.length;
}
assert.equal(exact,15);

// R182 selected pairs are five-v-five only. A complete 1v1 roster with an
// explicit Arcane Charge/Fireball inventory remains quarantined.
const soloRoster=[
 {id:'solo-mage',side:'ally',class:'Grand Mage',position:1,alive:true,hp:100,maxHP:100,shield:0,
  tokens:100,tokensMax:100,advancedResourceName:'Arcane Charge',resource:0,resourceMax:100,stunTurns:0},
 {id:'solo-target',side:'enemy',class:'Paladin',position:1,alive:true,hp:100,maxHP:100,shield:0,
  tokens:100,tokensMax:100,advancedResourceName:'Oath',resource:25,resourceMax:100,stunTurns:0}
];
const soloManifests=soloRoster.map(unit=>manifestFactory({
 actorId:unit.id,className:unit.class,side:unit.side,mode:'1v1',
 scenarioId:'r541-fireball-r182-solo-canary',initialStateCluster:'r541-fireball-r182-solo-canary',seed:54110,
 skillNames:unit.id==='solo-mage'?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic unsupported-mode canary; not authenticated'
}));
const solo=provider.decisionRootReceiptFactory({
 roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],actorId:'solo-mage',
 phase:'action_decision',scenarioId:'r541-fireball-r182-solo-canary',
 initialStateCluster:'r541-fireball-r182-solo-canary',seed:54110,
 offlineActorLoadoutManifests:soloManifests,
 initialCycleEligibleActorIds:soloRoster.map(unit=>unit.id)
});
assert.equal(solo.legalActions.filter(action=>action.skill.name===SKILL).length,0);
assert.notEqual(solo.skillDispositionReport.find(row=>row.skillName===SKILL).status,'legal_candidates');

function fighter({id,side,className='Paladin',resource=25,hp=100000,maxHP=100000,
 attackCore=5000,attackEquipment=1000,defenseCore=500,defenseEquipment=100,evadeChance=0}){
 return api.effects.makeCombatant({
  id,side,maxHP,hp,shield:0,resource,resourceMax:100,
  advancedResourceName:side==='ally'?'Arcane Charge':'Oath',class:className,
  attackCore,attackEquipment,defenseCore,defenseEquipment,
  critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance,
  tokens:100,tokensMax:100,chaosMarks:0
 });
}
const transition={gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true};

// The Engine helper consumes the configured rider value; it does not carry an
// independent hardcoded 10% formula. A non-default rate proves that plumbing.
{
 const target=fighter({id:'configurable-splash-target',side:'enemy',hp:500,maxHP:500});
 const [event]=api.effects.fireballSplash(100,[target],0.25);
 assert.equal(event.input,25);
 assert.equal(event.targetId,'configurable-splash-target');
 assert.equal(target.hp,475);

 const zeroTarget=fighter({id:'zero-splash-target',side:'enemy',hp:500,maxHP:500});
 assert.deepEqual(api.effects.fireballSplash(100,[zeroTarget],0),[]);
 assert.equal(zeroTarget.hp,500);

 for(const [index,rate] of [
  [0,undefined],[1,null],[2,'0.1'],[3,NaN],[4,Infinity],[5,-0.1]
 ]) {
  const invalidTarget=fighter({id:'invalid-splash-target-'+index,side:'enemy',hp:500,maxHP:500});
  const before=structuredClone(invalidTarget);
  assert.throws(
   ()=>api.effects.fireballSplash(100,[invalidTarget],rate),
   error=>error.code===(rate===undefined
     ?'STRATEGY_FIREBALL_SPLASH_RATE_REQUIRED'
     :'STRATEGY_FIREBALL_SPLASH_RATE_INVALID')
  );
  assert.deepEqual(invalidTarget,before,
   'invalid configured splash rate must be rejected before recipient mutation');
 }
}
function combatRoster({evaded=false,deadSecondary=false}={}){
 const actor=fighter({id:'fireball-caster',side:'ally',className:'Grand Mage',resource:0,attackCore:2200,attackEquipment:440});
 const allies=[
  actor,
  fighter({id:'ally-2',side:'ally'}),
  fighter({id:'ally-3',side:'ally'}),
  fighter({id:'ally-4',side:'ally'}),
  fighter({id:'ally-5',side:'ally'})
 ];
 const enemies=[
  fighter({id:'primary-target',side:'enemy',className:evaded?null:'Paladin',evadeChance:evaded?1:0,hp:100000,attackCore:100,attackEquipment:20}),
  fighter({id:'secondary-1',side:'enemy',hp:90000}),
  fighter({id:'secondary-2',side:'enemy',hp:85000}),
  fighter({id:'secondary-3',side:'enemy',hp:80000}),
  fighter({id:'secondary-dead',side:'enemy',hp:0})
 ];
 if(deadSecondary){enemies[4].alive=false;}
 return {actor,allies,enemies,roster:[...allies,...enemies]};
}
function fire({evaded=false,deadSecondary=false,seed=54120,riderOverride}={}){
 const fixture=combatRoster({evaded,deadSecondary});
 const skill={name:SKILL};
 if(riderOverride!==undefined)skill.riders=riderOverride;
 const result=api.engine.resolveAttack({
  attacker:fixture.actor,defender:fixture.enemies[0],skill,
  eventKey:'r541-fireball-'+seed,rng:new api.triggers.RandomStream(seed),
  resourceTransition:transition,riderOutcomes:{},procConfig:[],combatants:fixture.roster
 });
 return {...fixture,result};
}
const hit=fire({deadSecondary:true,seed:54120});
assert.equal(hit.result.damage.evasion.triggered,false);
assert.ok(hit.result.damage.target.dealt>0);
assert.equal(hit.actor.resource,25);
assert.equal(hit.result.resourceEvent.consumedBeforeGain,false);
const mainDamage=hit.result.damage.targetPostCrit;
assert.ok(mainDamage>0);
const splash=hit.result.riderEvents.filter(event=>event.source==='Fireball'&&event.tag==='splash');
assert.equal(splash.length,3);
for(const event of splash){
 assert.equal(event.input,mainDamage*riders.skills[SKILL].splashRate);
 assert.ok(event.dealt>0);
}
const secondaryLiving=hit.enemies.slice(1,4);
assert.deepEqual(
 splash.map(event=>event.targetId),
 secondaryLiving.map(unit=>String(unit.id)),
 'each splash outcome must identify the exact living secondary recipient'
);
for(let i=0;i<secondaryLiving.length;i++){
 assert.equal(secondaryLiving[i].hp, [90000,85000,80000][i]-splash[i].dealt);
}
assert.equal(hit.enemies[4].hp,0);
assert.equal(hit.enemies[0].hp,100000-hit.result.damage.target.dealt);
assert.equal(hit.allies[1].hp,100000);
assert.equal(hit.allies[2].hp,100000);
assert.equal(hit.allies[3].hp,100000);
assert.equal(hit.allies[4].hp,100000);

// The direct splash lane does not run when the primary Fireball is evaded,
// even though the opponent roster contains other living enemies.
// The configured rider value must survive getSkill() and the real
// resolveAttack() consumer, not only the standalone effects helper.
const customRate=0.25;
const customRateHit=fire({riderOverride:{splashRate:customRate},seed:54122});
const customMainDamage=customRateHit.result.damage.targetPostCrit;
assert.ok(customMainDamage>0);
const customSplash=customRateHit.result.riderEvents.filter(event=>event.source==='Fireball'&&event.tag==='splash');
assert.equal(customSplash.length,3);
for(const event of customSplash)assert.equal(event.input,customMainDamage*customRate);

const zeroRateHit=fire({riderOverride:{splashRate:0},seed:54123});
assert.ok(zeroRateHit.result.damage.target.dealt>0,
 'zero splash rate must not suppress the primary Fireball hit');
assert.equal(zeroRateHit.result.riderEvents.filter(event=>event.source==='Fireball'&&event.tag==='splash').length,0);
for(const unit of zeroRateHit.enemies.slice(1,4))assert.equal(unit.hp,[90000,85000,80000][zeroRateHit.enemies.indexOf(unit)-1]);

// Malformed Fireball rider input is rejected during Engine preflight, before
// the primary hit can partially mutate the roster. Inherited/accessor values
// are not source observations and accessors are never invoked.
const invalidEngineRates=[
 {splashRate:undefined},
 {splashRate:true},
 {splashRate:'0.1'},
 {splashRate:-0.1},
 {splashRate:NaN},
 {splashRate:Infinity}
];
for(const [index,riderOverride] of invalidEngineRates.entries()){
 const fixture=combatRoster();
 const before=structuredClone(fixture.roster);
 assert.throws(
  ()=>api.engine.resolveAttack({
   attacker:fixture.actor,defender:fixture.enemies[0],skill:{name:SKILL,riders:riderOverride},
   eventKey:'r541-invalid-fireball-rate-'+index,rng:new api.triggers.RandomStream(54130+index),
   resourceTransition:transition,riderOutcomes:{},procConfig:[],combatants:fixture.roster
  }),
  error=>error.code==='STRATEGY_FIREBALL_SPLASH_RATE_INVALID'
 );
 assert.deepEqual(fixture.roster,before,
  'invalid Engine splash configuration must reject before any combatant is mutated');
}
const inheritedRiders=Object.assign(Object.create({splashRate:0.1}),{});
{
 const fixture=combatRoster(),before=structuredClone(fixture.roster);
 assert.throws(
  ()=>api.engine.resolveAttack({
   attacker:fixture.actor,defender:fixture.enemies[0],skill:{name:SKILL,riders:inheritedRiders},
   eventKey:'r541-inherited-fireball-rate',rng:new api.triggers.RandomStream(54140),
   resourceTransition:transition,riderOutcomes:{},procConfig:[],combatants:fixture.roster
  }),
  error=>error.code==='STRATEGY_FIREBALL_SPLASH_RATE_INVALID'
 );
 assert.deepEqual(fixture.roster,before);
}
{
 const fixture=combatRoster(),before=structuredClone(fixture.roster);
 let getterReads=0;
 const accessorRiders={};
 Object.defineProperty(accessorRiders,'splashRate',{enumerable:true,get(){getterReads++;return 0.1;}});
 assert.throws(
  ()=>api.engine.resolveAttack({
   attacker:fixture.actor,defender:fixture.enemies[0],skill:{name:SKILL,riders:accessorRiders},
   eventKey:'r541-accessor-fireball-rate',rng:new api.triggers.RandomStream(54141),
   resourceTransition:transition,riderOutcomes:{},procConfig:[],combatants:fixture.roster
  }),
  error=>error.code==='STRATEGY_FIREBALL_SPLASH_RATE_INVALID'
 );
 assert.equal(getterReads,0);
 assert.deepEqual(fixture.roster,before);
}

const evaded=fire({evaded:true,seed:54121});
assert.equal(evaded.result.damage.evasion.triggered,true);
assert.equal(evaded.result.riderEvents.filter(event=>event.source==='Fireball'&&event.tag==='splash').length,0);
for(const unit of evaded.enemies.slice(1,4))assert.ok(unit.hp===90000||unit.hp===85000||unit.hp===80000);
assert.equal(evaded.actor.resource,25);

console.log('R541 Fireball R182 audit passed: 15 exact 5v5 target siblings across Arcane Charge and Runic Energy pairs; wrong Focus and 1v1 quarantined; connected cast uses the configured splashRate on primary post-crit damage to each other living enemy only; primary target, allies and dead enemies are excluded; evasion suppresses all splash; Tier 1 only');
