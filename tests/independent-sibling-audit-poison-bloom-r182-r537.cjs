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

function makeStatusProcExchange() {
 const attacker=fighter({id:'status-proc-attacker',side:'ally',className:'Archer'});
 const defender=fighter({id:'status-proc-defender',side:'enemy',className:'Paladin'});
 const before=JSON.stringify({attacker,defender});
 return {
  attacker,defender,before,
  run(procConfig) {
   return api.engine.resolveAttack({attacker,defender,skill:{name:'__status_proc_contract__'},
    eventKey:'status-proc-preflight',rng:new api.triggers.RandomStream(54801),procConfig});
  },
  assertUnchanged() {
   assert.equal(JSON.stringify({attacker,defender}),before,
    'invalid proc payloads must reject before any exchange state mutates');
  }
 };
}

for(const procConfig of [
 [{effect:'poison',name:'poison-negative-duration',chance:1,recipient:'defender',duration:-1}],
 [{effect:'bleed',name:'bleed-invalid-stacks',chance:1,recipient:'defender',stacks:-1}],
 [{effect:'bleed',name:'bleed-invalid-duration',chance:1,recipient:'defender',duration:1.5}],
 [{effect:'crit_curse',name:'crit-invalid-penalty',chance:1,recipient:'defender',chancePenalty:1.1}],
 [{effect:'crit_curse',name:'crit-invalid-duration',chance:1,recipient:'defender',duration:-1}],
 [{effect:'varkhoryn_curse',name:'varkhoryn-invalid-duration',chance:1,recipient:'defender',duration:0}],
 [{effect:'poison',name:'poison-invalid-chance',chance:1.1,recipient:'defender',duration:2}]
]) {
 const exchange=makeStatusProcExchange();
 assert.throws(()=>exchange.run(procConfig),
  error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID');
 exchange.assertUnchanged();
}

let durationGetterCalls=0;
const accessorDuration={effect:'poison',name:'accessor-duration',chance:1,recipient:'defender'};
Object.defineProperty(accessorDuration,'duration',{enumerable:true,get(){durationGetterCalls+=1;return 2;}});
const accessorExchange=makeStatusProcExchange();
assert.throws(()=>accessorExchange.run([accessorDuration]),
 error=>error.code==='STRATEGY_PROC_CONFIG_INVALID' && error.field==='duration');
assert.equal(durationGetterCalls,0,'proc payload accessors must never execute');
accessorExchange.assertUnchanged();

let headerGetterCalls=0;
const accessorHeader={name:'accessor-header',chance:1,recipient:'defender',duration:2};
Object.defineProperty(accessorHeader,'effect',{enumerable:true,get(){headerGetterCalls+=1;return 'poison';}});
const headerExchange=makeStatusProcExchange();
assert.throws(()=>headerExchange.run([accessorHeader]),
 error=>error.code==='STRATEGY_PROC_CONFIG_INVALID' && error.field==='effect');
assert.equal(headerGetterCalls,0,'proc discriminator accessors must never execute');
headerExchange.assertUnchanged();

// Unknown primitive effect names retain the explicit unsupported disposition.
const unknownEffectExchange=makeStatusProcExchange();
const unknownEffectResult=unknownEffectExchange.run([{
 effect:'future_unmodelled_proc',name:'unknown-primitive-effect',
 chance:1,recipient:'defender'
}]);
assert.equal(unknownEffectResult.procs[0].applied.status,'unsupported_proc_effect');
assert.equal(unknownEffectResult.procs[0].applied.effect,'future_unmodelled_proc');
assert.equal(unknownEffectResult.procs[0].effect,'future_unmodelled_proc');

for (const invalidRecipient of ['defedner', '']) {
 const exchange=makeStatusProcExchange();
 assert.throws(()=>exchange.run([{
  effect:'poison',name:'invalid-recipient-string',chance:1,
  recipient:invalidRecipient,duration:2
 }]),error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID' && error.field==='recipient');
 exchange.assertUnchanged();
}

let recipientGetterCalls=0;
let recipientCoercionCalls=0;
const hostileRecipient={};
Object.defineProperty(hostileRecipient,'nested',{
 enumerable:true,get(){recipientGetterCalls+=1;return 'not-read';}
});
Object.defineProperty(hostileRecipient,Symbol.toPrimitive,{
 get(){
  recipientGetterCalls+=1;
  return ()=>{recipientCoercionCalls+=1;throw new Error('recipient coercion must not execute');};
 }
});
const objectRecipientExchange=makeStatusProcExchange();
assert.throws(()=>objectRecipientExchange.run([{
 effect:'poison',name:'invalid-object-recipient',chance:1,
 recipient:hostileRecipient,duration:2
}]),error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID' && error.field==='recipient');
assert.equal(recipientGetterCalls,0,'object-valued recipient selectors must not be inspected');
assert.equal(recipientCoercionCalls,0,'recipient selectors must never coerce caller objects');
objectRecipientExchange.assertUnchanged();

function assertRecipientRoute(recipientProperty, expectedRecipient) {
 const exchange=makeStatusProcExchange();
 const proc={effect:'poison',name:'recipient-route',chance:1,duration:2,...recipientProperty};
 const result=exchange.run([proc]);
 assert.equal(result.procs[0].recipientId,expectedRecipient==='attacker'
  ?exchange.attacker.id:exchange.defender.id);
 assert.equal(exchange.attacker.poisonTurns,expectedRecipient==='attacker'?2:0);
 assert.equal(exchange.defender.poisonTurns,expectedRecipient==='defender'?2:0);
}
assertRecipientRoute({recipient:'attacker'},'attacker');
assertRecipientRoute({recipient:'defender'},'defender');
// Missing and nullish selectors retain the legacy defender fallback.
assertRecipientRoute({},'defender');
assertRecipientRoute({recipient:null},'defender');

let effectGetterCalls=0;
let effectCoercionCalls=0;
const hostileEffect={};
Object.defineProperty(hostileEffect,'nested',{
 enumerable:true,get(){effectGetterCalls+=1;return 'not-read';}
});
Object.defineProperty(hostileEffect,Symbol.toPrimitive,{
 get(){
  effectGetterCalls+=1;
  return () => { effectCoercionCalls+=1; throw new Error('effect coercion must not execute'); };
 }
});
const objectEffectExchange=makeStatusProcExchange();
assert.throws(()=>objectEffectExchange.run([{
 effect:hostileEffect,name:'object-effect',chance:1,recipient:'defender',duration:2
}]),error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID' && error.field==='effect');
assert.equal(effectGetterCalls,0,'object-valued effect graphs must not be inspected or retained');
assert.equal(effectCoercionCalls,0,'object-valued effect discriminators must never be coerced');
objectEffectExchange.assertUnchanged();


let nameCoercions=0;
const objectNameExchange=makeStatusProcExchange();
assert.throws(()=>objectNameExchange.run([{
 effect:'poison',name:{toString(){nameCoercions+=1;return 'coerced';}},
 chance:1,recipient:'defender',duration:2
}]),error=>error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID' && error.field==='name');
assert.equal(nameCoercions,0,'object-valued proc names must not be coerced after mutation');
objectNameExchange.assertUnchanged();

const inheritedDuration=Object.create({duration:4});
Object.assign(inheritedDuration,{effect:'poison',name:'inherited-duration',chance:1,recipient:'defender'});
const inheritedExchange=makeStatusProcExchange();
assert.throws(()=>inheritedExchange.run([inheritedDuration]),
 error=>error.code==='STRATEGY_PROC_CONFIG_INVALID');
inheritedExchange.assertUnchanged();

const inheritedHeader=Object.create({chance:1});
Object.assign(inheritedHeader,{effect:'poison',name:'inherited-chance',recipient:'defender',duration:2});
const inheritedHeaderExchange=makeStatusProcExchange();
assert.throws(()=>inheritedHeaderExchange.run([inheritedHeader]),
 error=>error.code==='STRATEGY_PROC_CONFIG_INVALID');
inheritedHeaderExchange.assertUnchanged();

const sparseExchange=makeStatusProcExchange();
assert.throws(()=>sparseExchange.run(new Array(1)),
 error=>error.code==='STRATEGY_PROC_CONFIG_INVALID');
sparseExchange.assertUnchanged();

// Preserve the historical fallback operators exactly. Zero duration/stacks
// still select the old defaults, while invalid non-default inputs reject early.
const poisonDefaultExchange=makeStatusProcExchange();
poisonDefaultExchange.run([{effect:'poison',name:'poison-default',chance:1,recipient:'defender',duration:0}]);
assert.equal(poisonDefaultExchange.defender.poisonTurns,3);

const bleedDefaultExchange=makeStatusProcExchange();
bleedDefaultExchange.run([{effect:'bleed',name:'bleed-default',chance:1,recipient:'defender',stacks:0,duration:0}]);
assert.equal(bleedDefaultExchange.defender.bleedStacks,1);
assert.equal(bleedDefaultExchange.defender.bleedTurns,2);

const critDefaultExchange=makeStatusProcExchange();
critDefaultExchange.run([{effect:'crit_curse',name:'crit-default',chance:1,recipient:'defender',
 chancePenalty:null,damagePenalty:null,duration:0,source:''}]);
assert.deepEqual(critDefaultExchange.defender.effects.filter(x=>x.key==='crit_chance_add'||x.key==='crit_damage_add')
 .map(x=>({key:x.key,multiplier:x.multiplier,turns:x.turns,source:x.source})),[
  {key:'crit_chance_add',multiplier:-0.3,turns:1,source:'critical curse'},
  {key:'crit_damage_add',multiplier:-0.6,turns:1,source:'critical curse'}
 ]);

const varkhorynDefaultExchange=makeStatusProcExchange();
varkhorynDefaultExchange.run([{effect:'varkhoryn_curse',name:'varkhoryn-default',chance:1,recipient:'defender',
 curse:'attack_down',duration:null,source:''}]);
assert.deepEqual(varkhorynDefaultExchange.defender.effects.filter(x=>x.key==='attack_core')
 .map(x=>({multiplier:x.multiplier,turns:x.turns,source:x.source})),[
  {multiplier:0.8,turns:1,source:'Varkhoryn'}
 ]);

let curseValueCoercions=0;
const hostileCurseValue={
 [Symbol.toPrimitive]() { curseValueCoercions+=1; throw new Error('curse value coercion must not execute'); }
};
for(const procConfig of [
 [{effect:'crit_curse',name:'crit-object-source',chance:1,recipient:'defender',
   source:hostileCurseValue}],
 [{effect:'varkhoryn_curse',name:'varkhoryn-object-source',chance:1,recipient:'defender',
   curse:'attack_down',source:hostileCurseValue}],
 [{effect:'varkhoryn_curse',name:'varkhoryn-object-outcome',chance:1,recipient:'defender',
   curse:hostileCurseValue}]
]) {
 const exchange=makeStatusProcExchange();
 assert.throws(()=>exchange.run(procConfig),error=>
  error.code==='STRATEGY_STATUS_PROC_INPUT_INVALID'
   && error.field===(procConfig[0].effect==='crit_curse'||Object.hasOwn(procConfig[0],'source')?'source':'curse'));
 assert.equal(curseValueCoercions,0,'curse labels and source labels must not coerce caller objects');
 exchange.assertUnchanged();
}

console.log('R537 real resolveAttack proc-input preflight passed: payload/header accessors and inherited/hole entries reject without getter execution or partial exchange mutation; Poison/Bleed/Crit/Varkhoryn fallback semantics remain unchanged');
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

console.log('R537 Poison Bloom R182 audit passed: 15 exact Focus 5v5 candidates; wrong Oath and 1v1 quarantined; connected casts poison all five living enemies for at least three turns, preserve longer counters, do not affect allies or dead enemies, and reapply without stacking; Tier 1 only');
