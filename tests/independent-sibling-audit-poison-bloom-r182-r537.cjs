'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const riders=require('../data/skill_riders.json');
const book=require('../data/skill_book.json');
const SKILL='Poison Bloom';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
const auditFactory=provider.legalSiblingAuditFactory;
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,12);
assert.equal(book.skills[SKILL].mult,16);
assert.ok(book.kits.Archer.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Focus']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,16);
assert.equal(R182.skills[SKILL].uniqueMatches,16);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});
assert.deepEqual(riders.skills[SKILL],{poisonAllEnemiesTurns:3});

// Direct DOT helper boundary tests exercise the same exported effects module used by Engine.
// Poison and Bleed owner-turn durations must be
// positive integers, matching the native turn-preparation counter contract.
// Invalid calls must not partially mutate the recipient.
const effectApi=api.effects;
const poisonBoundary=effectApi.makeCombatant({id:'poison-duration-boundary',side:'enemy',maxHP:1000});
for(const invalidTurns of [0,-1,1.5,NaN,Infinity,'3',null,true,false]){
 assert.throws(
  ()=>effectApi.addPoison(poisonBoundary,invalidTurns),
  error=>error instanceof TypeError && /Poison duration/.test(error.message)
 );
 assert.equal(poisonBoundary.poisonTurns,0);
}
effectApi.addPoison(poisonBoundary);
assert.equal(poisonBoundary.poisonTurns,3);
effectApi.addPoison(poisonBoundary,1);
assert.equal(poisonBoundary.poisonTurns,3);
effectApi.addPoison(poisonBoundary,5);
assert.equal(poisonBoundary.poisonTurns,5);

const bleedBoundary=effectApi.makeCombatant({id:'bleed-duration-boundary',side:'enemy',maxHP:1000});
for(const invalidTurns of [0,-1,1.5,NaN,Infinity,'2',null,true,false]){
 assert.throws(
  ()=>effectApi.addBleed(bleedBoundary,1,invalidTurns),
  error=>error instanceof TypeError && /Bleed duration/.test(error.message)
 );
 assert.equal(bleedBoundary.bleedStacks,0);
 assert.equal(bleedBoundary.bleedTurns,0);
}
effectApi.addBleed(bleedBoundary);
assert.equal(bleedBoundary.bleedStacks,1);
assert.equal(bleedBoundary.bleedTurns,2);
effectApi.addBleed(bleedBoundary,2,1);
assert.equal(bleedBoundary.bleedStacks,3);
assert.equal(bleedBoundary.bleedTurns,2);
effectApi.addBleed(bleedBoundary,2,4);
assert.equal(bleedBoundary.bleedStacks,3);
assert.equal(bleedBoundary.bleedTurns,4);

const identity={scenarioId:'r537-poison-bloom-r182-focus',initialStateCluster:'r537-three-turn-all-living-enemy-poison'};
const ids=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Focus',resource:0,exact:true},
 {actorId:'enemy-2',resourceName:'Focus',resource:0,exact:true},
 {actorId:'ally-3',resourceName:'Focus',resource:0,exact:true},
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
 assumption:'Tier 1 synthetic R537 actor-bound inventory; reference class kit is not authenticated'
}));}
const specs=configs.map((c,i)=>{const roster=rosterFor(c,i),seed=53701+i;return {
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
  assert.equal(action.tokenTransition.cost,12);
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
const soloManifests=soloRoster.map(u=>manifestFactory({actorId:u.id,className:u.class,side:u.side,mode:'1v1',...identity,seed:53709,
 skillNames:u.id==='solo-archer'?[SKILL]:['Judgment Bash'],assumption:'Tier 1 synthetic R537 wrong-mode canary'}));
const solo=provider.decisionRootReceiptFactory({roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],
 actorId:'solo-archer',phase:'action_decision',...identity,seed:53709,
 offlineActorLoadoutManifests:soloManifests,initialCycleEligibleActorIds:soloRoster.map(u=>u.id)});
assert.equal(solo.legalActions.filter(a=>a.skill.name===SKILL).length,0);
assert.notEqual(solo.skillDispositionReport.find(d=>d.skillName===SKILL).status,'legal_candidates');

function fighter({id,side,className,resource=0,hp=100000000,poisonTurns=0,attackCore=1600,attackEquipment=320,defenseCore=500,defenseEquipment=100}){
 return api.effects.makeCombatant({id,side,maxHP:100000000,hp,shield:0,resource,resourceMax:100,
  advancedResourceName:side==='ally'?'Focus':'Oath',class:className,
  attackCore,attackEquipment,defenseCore,defenseEquipment,
  critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance:0,
  poisonTurns,tokens:100,tokensMax:100,chaosMarks:0});
}
const caster=fighter({id:'r537-archer',side:'ally',className:'Archer',resource:0});
const allies=[
 caster,
 fighter({id:'ally-2',side:'ally',className:'Paladin',resource:25,poisonTurns:1}),
 fighter({id:'ally-3',side:'ally',className:'Paladin',resource:25,poisonTurns:2}),
 fighter({id:'ally-4',side:'ally',className:'Paladin',resource:25}),
 fighter({id:'ally-5',side:'ally',className:'Paladin',resource:25})
];
const enemies=[
 fighter({id:'enemy-1',side:'enemy',className:'Paladin',resource:25,poisonTurns:1}),
 fighter({id:'enemy-2',side:'enemy',className:'Paladin',resource:25,poisonTurns:4}),
 fighter({id:'enemy-3',side:'enemy',className:'Paladin',resource:25}),
 fighter({id:'enemy-4',side:'enemy',className:'Paladin',resource:25}),
 fighter({id:'enemy-5',side:'enemy',className:'Paladin',resource:25})
];
const deadEnemy=fighter({id:'enemy-dead',side:'enemy',className:'Paladin',resource:25,hp:0,poisonTurns:7});
const combatants=[...allies,...enemies,deadEnemy];
const result=api.engine.resolveAttack({attacker:caster,defender:enemies[0],skill:{name:SKILL},
 eventKey:'r537-poison-bloom-connected',rng:new api.triggers.RandomStream(53720),
 resourceTransition:positiveEnvelope.resourceTransition,riderOutcomes:{},
 procConfig:positiveEnvelope.procConfig,combatants});
assert.equal(result.damage.evasion.triggered,false);
assert.ok(result.damage.target.dealt>0);
assert.equal(caster.resource,25);
const poisonEvents=result.riderEvents.filter(event=>event.effect==='poison_bloom');
assert.equal(poisonEvents.length,5);
assert.deepEqual(poisonEvents.map(event=>String(event.targetId)).sort(),enemies.map(unit=>unit.id).sort());
for(const enemy of enemies){
 const before=enemy.id==='enemy-1'?1:enemy.id==='enemy-2'?4:0;
 const expected=Math.max(before,3);
 assert.equal(enemy.poisonTurns,expected);
 const event=poisonEvents.find(x=>String(x.targetId)===String(enemy.id));
 assert.ok(event);assert.equal(event.turns,expected);
}
assert.equal(deadEnemy.poisonTurns,7);
assert.equal(allies[1].poisonTurns,1);
assert.equal(allies[2].poisonTurns,2);

// Reapplication refreshes shorter Poison counters to three but preserves any
// longer pre-existing duration; it does not stack or add turns.
enemies[0].poisonTurns=2;
enemies[1].poisonTurns=4;
enemies[2].poisonTurns=6;
const second=api.engine.resolveAttack({attacker:caster,defender:enemies[0],skill:{name:SKILL},
 eventKey:'r537-poison-bloom-reapply',rng:new api.triggers.RandomStream(53721),
 resourceTransition:positiveEnvelope.resourceTransition,riderOutcomes:{},
 procConfig:positiveEnvelope.procConfig,combatants});
assert.equal(caster.resource,50);
const secondPoisonEvents=second.riderEvents.filter(event=>event.effect==='poison_bloom');
assert.equal(secondPoisonEvents.length,5);
for(const enemy of enemies){
 const expected=Math.max(enemy.id==='enemy-1'?2:enemy.id==='enemy-2'?4:enemy.id==='enemy-3'?6:0,3);
 assert.equal(enemy.poisonTurns,expected);
 assert.equal(secondPoisonEvents.find(x=>String(x.targetId)===String(enemy.id)).turns,expected);
}
assert.equal(deadEnemy.poisonTurns,7);
assert.equal(allies[1].poisonTurns,1);
assert.equal(allies[2].poisonTurns,2);


// Caller-supplied status procs are snapshotted and helper-preflighted before
// the primary exchange. A malformed late payload must not commit damage,
// retaliation, resource gain, or status to either participant.
function rejectsProcWithoutPartialExchange(proc, expectedField, expectedCode = 'STRATEGY_STATUS_PROC_INPUT_INVALID') {
 const attacker=fighter({id:'r537-proc-preflight-attacker',side:'ally',className:'Archer',resource:0});
 const defender=fighter({id:'r537-proc-preflight-defender',side:'enemy',className:'Paladin',resource:25});
 const before=structuredClone({attacker,defender});
 assert.throws(()=>api.engine.resolveAttack({
  attacker,defender,skill:{name:'Slash'},eventKey:'r537-proc-preflight',
  rng:new api.triggers.RandomStream(53740),
  resourceTransition:{gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true},
  riderOutcomes:{},procConfig:[proc],combatants:[attacker,defender]
 }),error=>{
  assert.equal(error.code,expectedCode);
  assert.equal(error.field,expectedField);
  return true;
 });
 assert.deepEqual({attacker,defender},before);
}

rejectsProcWithoutPartialExchange({
 name:'r537-invalid-poison-duration',chance:1,effect:'poison',duration:1.5
 },'duration');
rejectsProcWithoutPartialExchange({
 name:'r537-invalid-bleed-stacks',chance:1,effect:'bleed',stacks:1.5,duration:2
 },'stacks');
rejectsProcWithoutPartialExchange({
 name:'r537-invalid-frostfire-total',chance:1,effect:'frostfire',totalDamage:10.5,duration:2
 },'totalDamage');
rejectsProcWithoutPartialExchange({
 name:'r537-invalid-critical-curse',chance:1,effect:'crit_curse',chancePenalty:1.5
 },'chancePenalty');
rejectsProcWithoutPartialExchange({
 name:'r537-invalid-varkhoryn-duration',chance:1,effect:'varkhoryn_curse',curse:'burn',duration:0
 },'duration');

let statusGetterCalls=0;
const accessorPoisonProc={name:'r537-accessor-poison-duration',chance:1,effect:'poison'};
Object.defineProperty(accessorPoisonProc,'duration',{
 enumerable:true,configurable:true,
 get(){statusGetterCalls+=1;return 3;}
});
rejectsProcWithoutPartialExchange(accessorPoisonProc,'duration');
assert.equal(statusGetterCalls,0,'status proc snapshot must not invoke payload getters');

const inheritedPoisonProc=Object.assign(Object.create({duration:3}),{
 name:'r537-inherited-poison-duration',chance:1,effect:'poison'
});
rejectsProcWithoutPartialExchange(inheritedPoisonProc,'duration');

let headerGetterCalls=0;
const accessorHeaderProc={name:'r537-accessor-proc-chance',effect:'poison',duration:3};
Object.defineProperty(accessorHeaderProc,'chance',{
 enumerable:true,configurable:true,
 get(){headerGetterCalls+=1;return 1;}
});
rejectsProcWithoutPartialExchange(accessorHeaderProc,'chance','STRATEGY_PROC_HEADER_INPUT_INVALID');
assert.equal(headerGetterCalls,0,'proc header snapshot must not invoke accessors');
rejectsProcWithoutPartialExchange({
 name:'r537-out-of-range-proc-chance',chance:1.2,effect:'poison',duration:3
 },'chance','STRATEGY_PROC_CHANCE_INVALID');

// Preserve the live consumer's exact historical fallback operators:
// Poison duration || 3; Bleed stacks || 1 / duration || 2;
// Crit Curse nullish penalties plus duration || 1; Varkhoryn duration ?? 1.
const defaultProcAttacker=fighter({id:'r537-default-proc-attacker',side:'ally',className:'Archer',resource:0});
const defaultProcDefender=fighter({id:'r537-default-proc-defender',side:'enemy',className:'Paladin',resource:25});
const defaultProcResult=api.engine.resolveAttack({
 attacker:defaultProcAttacker,defender:defaultProcDefender,skill:{name:'Slash'},
 eventKey:'r537-status-proc-defaults',rng:new api.triggers.RandomStream(53741),
 resourceTransition:{gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true},
 riderOutcomes:{},combatants:[defaultProcAttacker,defaultProcDefender],
 procConfig:[
  {name:'r537-default-poison',chance:1,effect:'poison',duration:0},
  {name:'r537-default-bleed',chance:1,effect:'bleed',stacks:0,duration:0},
  {name:'r537-default-critical-curse',chance:1,effect:'crit_curse',
   chancePenalty:null,damagePenalty:null,duration:0,source:''},
  {name:'r537-default-varkhoryn',chance:1,effect:'varkhoryn_curse',
   curse:'burn',duration:null,source:''}
 ]
});
const defaultProcByEffect=effect=>defaultProcResult.procs.find(proc=>proc.effect===effect);
assert.equal(defaultProcByEffect('poison').applied.turns,3);
assert.equal(defaultProcByEffect('bleed').applied.stacks,1);
assert.equal(defaultProcByEffect('bleed').applied.turns,2);
assert.deepEqual(defaultProcByEffect('crit_curse').applied,{
 applied:true,chancePenalty:0.30,damagePenalty:0.60,turns:1,source:'critical curse'
});
assert.equal(defaultProcByEffect('varkhoryn_curse').applied.turns,1);
assert.equal(defaultProcDefender.poisonTurns,3);
assert.equal(defaultProcDefender.bleedStacks,1);
assert.equal(defaultProcDefender.bleedTurns,2);
assert.equal(defaultProcDefender.burnTurns,1);

console.log('R537 Poison Bloom R182 audit passed: 15 exact Focus 5v5 candidates; wrong Oath and 1v1 quarantined; connected casts poison all five living enemies for at least three turns, preserve longer counters, do not affect allies or dead enemies, and reapply without stacking; Tier 1 only');
