'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book=require('../data/skill_book.json');
const SKILL='Elemental Dominion';
const provider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=provider.actorLoadoutManifestFactory;
const clusterFactory=provider.rootClusterReceiptFactory;
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,8);
assert.equal(book.skills[SKILL].mult,12);
assert.ok(book.kits['Grand Mage'].includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Arcane Charge']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,71);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});
const identity={scenarioId:'r529-elemental-dominion-r182-arcane-charge',initialStateCluster:'r529-elemental-dominion-source-bound-riders'};
const ids=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Arcane Charge',resource:0,exact:true},
 {actorId:'ally-2',resourceName:'Arcane Charge',resource:0,exact:true},
 {actorId:'enemy-1',resourceName:'Arcane Charge',resource:0,exact:true},
 {actorId:'ally-1',resourceName:'Focus',resource:0,exact:false}
];
function rosterFor(c,v){return ids.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?'Grand Mage':'Paladin',position:Number(id.slice(-1))+(v%2),alive:true,
  hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:0,tokens:100,tokensMax:100,
  advancedResourceName:actor?c.resourceName:'Oath',resource:actor?c.resource:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R529 actor-bound inventory; reference kit is not authenticated'
}));}
const specs=configs.map((c,i)=>{const roster=rosterFor(c,i),seed=52901+i;return {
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
  assert.equal(action.tokenTransition.cost,8);
  assert.equal(action.turnBonus,1);
  assert.deepEqual(action.resourceTransition,{gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true});
  assert.equal(action.procCatalogComplete,true);assert.deepEqual(action.procConfig,[]);
  assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(),enemyIds);
  assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length,10);
 }
 exact+=actions.length;
}
assert.equal(exact,15);
// Solo remains outside the R182 5v5 evidence scope.
const soloRoster=[
 {id:'solo-mage',side:'ally',class:'Grand Mage',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Arcane Charge',resource:0,resourceMax:100,stunTurns:0},
 {id:'solo-enemy',side:'enemy',class:'Paladin',position:1,alive:true,hp:100,maxHP:100,shield:0,tokens:100,tokensMax:100,advancedResourceName:'Oath',resource:25,resourceMax:100,stunTurns:0}
];
const soloManifests=soloRoster.map(u=>manifestFactory({actorId:u.id,className:u.class,side:u.side,mode:'1v1',...identity,seed:52909,
 skillNames:u.id==='solo-mage'?[SKILL]:['Judgment Bash'],assumption:'Tier 1 synthetic wrong-mode canary'}));
const solo=provider.decisionRootReceiptFactory({roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],actorId:'solo-mage',
 phase:'action_decision',...identity,seed:52909,offlineActorLoadoutManifests:soloManifests,
 initialCycleEligibleActorIds:soloRoster.map(u=>u.id)});
assert.equal(solo.legalActions.filter(a=>a.skill.name===SKILL).length,0);
assert.notEqual(solo.skillDispositionReport.find(d=>d.skillName===SKILL).status,'legal_candidates');
function fighter({id,side,className,hp=100000,attack=1500,resource=0,evadeChance=0}){
 return api.effects.makeCombatant({id,side,maxHP:100000,hp,shield:0,resource,resourceMax:100,advancedResourceName:'Arcane Charge',class:className,
  attackCore:attack,attackEquipment:Math.round(attack*.2),defenseCore:500,defenseEquipment:100,
  critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance,
  tokens:100,tokensMax:100,chaosMarks:0});
}
const rng=seed=>new api.triggers.RandomStream(seed);
const fullTransition={gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true};
function execute({seed,evaded=false}){
 const actor=fighter({id:'grand-mage',side:'ally',className:'Grand Mage',resource:0});
 const target=fighter({id:'paladin',side:'enemy',className:evaded?null:'Paladin',attack:100,evadeChance:evaded?1:0});
 const result=api.engine.resolveAttack({attacker:actor,defender:target,skill:{name:SKILL},eventKey:'r529-'+seed,rng:rng(seed),
  resourceTransition:fullTransition,riderOutcomes:{},procConfig:[],combatants:[actor,target]});
 return {actor,target,result};
}
const hit=execute({seed:52920});
assert.equal(hit.result.damage.evasion.triggered,false);
assert.ok(hit.result.damage.target.dealt>0);
assert.equal(hit.actor.resource,25);
assert.equal(api.effects.activeOutgoingDamageModifier(hit.target),0.85);
assert.equal(api.effects.activeModifierFrom(hit.target,'source_damage_taken',hit.actor.id),1.20);
assert.equal(api.effects.activeModifierFrom(hit.target,'source_damage_taken','other-source'),1);
assert.deepEqual(hit.target.effects.map(e=>({key:e.key,multiplier:e.multiplier,turns:e.turns,source:e.source,applierId:e.applierId})).sort((a,b)=>a.key.localeCompare(b.key)),[
 {key:'outgoing_damage',multiplier:0.85,turns:2,source:SKILL,applierId:hit.actor.id},
 {key:'source_damage_taken',multiplier:1.20,turns:2,source:SKILL,applierId:hit.actor.id}
].sort((a,b)=>a.key.localeCompare(b.key)));
// Both target-side effects are tied to the Grand Mage's action clock.
api.effects.advanceApplierAction([hit.target],hit.actor.id);
assert.equal(api.effects.activeOutgoingDamageModifier(hit.target),0.85);
assert.equal(api.effects.activeModifierFrom(hit.target,'source_damage_taken',hit.actor.id),1.20);
assert.ok(hit.target.effects.every(e=>e.turns===1));
api.effects.advanceApplierAction([hit.target],hit.actor.id);
assert.equal(api.effects.activeOutgoingDamageModifier(hit.target),1);
assert.equal(api.effects.activeModifierFrom(hit.target,'source_damage_taken',hit.actor.id),1);
assert.equal(hit.target.effects.length,0);
// Evaded casts still apply the declared +25 resource transition but neither target rider.
const evaded=execute({seed:52921,evaded:true});
assert.equal(evaded.result.damage.evasion.triggered,true);
assert.equal(evaded.actor.resource,25);
assert.equal(evaded.target.effects.length,0);
assert.equal(api.effects.activeOutgoingDamageModifier(evaded.target),1);
assert.equal(api.effects.activeModifierFrom(evaded.target,'source_damage_taken',evaded.actor.id),1);
// The paired rows must reach the maintained Engine formula, not only the
// Effects lookup helpers. outgoing_damage reduces the recipient's own next
// attack against any target; source_damage_taken applies only to the recorded
// Grand Mage applier.
const elementalPair = [
  { key: 'outgoing_damage', multiplier: 0.85, turns: 2, source: SKILL, applierId: 'grand-mage' },
  { key: 'source_damage_taken', multiplier: 1.20, turns: 2, source: SKILL, applierId: 'grand-mage' }
];

function resolveFollowUpSlash(attacker, defender, seed, eventKey) {
  return api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Slash' },
    eventKey,
    rng: rng(seed),
    resourceTransition: null,
    riderOutcomes: {},
    procConfig: [],
    combatants: [attacker, defender]
  });
}

// Recipient-side outgoing lane: the actual Engine stage is 0.85 of the same
// attack with an otherwise identical unmodified recipient.
{
  const modifiedRecipient = fighter({
    id: 'elemental-recipient', side: 'enemy', className: 'Paladin', attack: 1500
  });
  modifiedRecipient.effects = structuredClone(elementalPair);
  const baselineRecipient = fighter({
    id: 'elemental-recipient', side: 'enemy', className: 'Paladin', attack: 1500
  });
  const modifiedTarget = fighter({
    id: 'elemental-outgoing-target', side: 'ally', className: 'Warrior', attack: 100
  });
  const baselineTarget = fighter({
    id: 'elemental-outgoing-target', side: 'ally', className: 'Warrior', attack: 100
  });
  const modified = resolveFollowUpSlash(
    modifiedRecipient, modifiedTarget, 52930, 'r529-elemental-outgoing-consumer'
  );
  const baseline = resolveFollowUpSlash(
    baselineRecipient, baselineTarget, 52930, 'r529-elemental-outgoing-control'
  );

  assert.equal(modified.damage.stages.afterBar, baseline.damage.stages.afterBar,
    'the controlled recipients have identical pre-status attack stages');
  assert.equal(modified.damage.stages.afterOutgoing, modified.damage.stages.afterBar * 0.85,
    'the paired Elemental Dominion outgoing rider must reach the actual Engine outgoing formula');
  assert.equal(baseline.damage.stages.afterOutgoing, baseline.damage.stages.afterBar,
    'the unmodified control retains the neutral outgoing lane');
  assert.equal(modified.damage.target.dealt, modified.damage.stages.afterExchangeBuff,
    'the actual target damage consumes the completed deterministic Engine stage');
  assert.ok(modified.damage.target.dealt < baseline.damage.target.dealt,
    'the recipient deals less actual damage while its outgoing rider is active');
}

// Source-specific vulnerability lane: the same target and attacking stats
// produce a 1.20 target multiplier only for the original Grand Mage applier.
// A second Grand Mage with identical stats must not inherit that attribution.
{
  const targetForSourceAttack = id => {
    const target = fighter({
      id, side: 'enemy', className: 'Paladin', attack: 100
    });
    target.effects = structuredClone(elementalPair);
    return target;
  };
  const applier = fighter({
    id: 'grand-mage', side: 'ally', className: 'Grand Mage', attack: 1500
  });
  const otherMage = fighter({
    id: 'other-grand-mage', side: 'ally', className: 'Grand Mage', attack: 1500
  });
  const matchedTarget = targetForSourceAttack('elemental-source-recipient');
  const unmatchedTarget = targetForSourceAttack('elemental-source-recipient');
  const matched = resolveFollowUpSlash(
    applier, matchedTarget, 52931, 'r529-elemental-source-matched'
  );
  const unmatched = resolveFollowUpSlash(
    otherMage, unmatchedTarget, 52931, 'r529-elemental-source-unmatched'
  );

  assert.equal(matched.damage.stages.afterGlobal, unmatched.damage.stages.afterGlobal,
    'matching and non-matching appliers have identical pre-target-vulnerability stages');
  assert.equal(matched.damage.stages.afterExchangeBuff,
    Math.round(matched.damage.stages.afterGlobal * 1.20),
    'the recorded Grand Mage receives the 1.20 source-bound vulnerability in the real Engine formula');
  assert.equal(unmatched.damage.stages.afterExchangeBuff, unmatched.damage.stages.afterGlobal,
    'a different attacker must not receive the target vulnerability');
  assert.ok(matched.damage.target.dealt > unmatched.damage.target.dealt,
    'only the recorded applier deals the increased actual target damage');
}

console.log('R529 Elemental Dominion R182 audit passed: 15 exact Arcane Charge 5v5 candidates; wrong resource and 1v1 quarantined; connected casts apply 15% outgoing reduction plus source-bound 20% taken vulnerability for two caster actions; evaded casts apply neither rider; Tier 1 only');
