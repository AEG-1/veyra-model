'use strict';
const assert=require('node:assert/strict');
const api=require('../dist/veyra-headless-runtime-r508.cjs');
const R182=require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const book=require('../data/skill_book.json');
const SKILL='Blessed Recovery';
const helperProvider=api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory=helperProvider.actorLoadoutManifestFactory;
const configHash=require('node:crypto').createHash('sha256')
 .update('r540-blessed-recovery-explicit-outcome-provider-v1').digest('hex');
function bound(result,context){
 const binding=context?.runtimeProviderCallbackBinding;
 assert.ok(binding);
 return {...result,decisionBinding:structuredClone(binding)};
}
const na=evidence=>({status:'not_applicable',evidence});
const satisfied=evidence=>({status:'satisfied',evidence});
const availabilityProvider=({actor,context})=>bound({
 status:'unknown',
 evidence:'R540 synthetic decision-bound availability; native R182 exact pair owns Grace readiness',
 gates:{
  cooldown:na('R441 catalog has no Blessed Recovery cooldown predicate'),
  charges:na('R441 catalog has no per-skill charge predicate'),
  ultimateReadiness:na('Blessed Recovery is non-ultimate'),
  resourceReadiness:{status:'unknown',evidence:'R182 exact skill/resource readiness is native catalog-owned',reason:'only the exact Saint/Grace/5v5 pair is source-scoped'},
  statusRestrictions:Number.isSafeInteger(actor?.stunTurns)&&actor.stunTurns===0
   ?satisfied('synthetic actor has explicit stunTurns=0')
   :{status:'unknown',evidence:'actor Stun state is required',reason:'actor.stunTurns is missing or malformed'},
  modeRestrictions:na('R182 resource gate is separately limited to exact 5v5'),
  skillSpecificRestrictions:na('no further Blessed Recovery restriction is inferred')
 }
},context);
const inventoryProvider=({roster,actor,actorId,context})=>{
 const rows=(context.offlineActorLoadoutManifests||[]).filter(x=>String(x.actorId)===String(actorId));
 if(rows.length!==1 || !helperProvider.actorLoadoutManifestValidator(rows[0],{actor,mode:context.mode}))
  throw new Error('R540 requires one valid decision-bound synthetic loadout manifest for the actor');
 return {complete:true,evidence:'R510 explicit Tier 1 actor-bound synthetic loadout manifest; authenticated=false',
  skillNames:rows[0].skillNames.slice()};
};
const targetProvider=({roster,actor,skill,context})=>{
 const evidence='R540 synthetic complete-roster target enumeration; Blessed Recovery is an attack action against living enemies; R453 outcome values are explicit target metadata and do not select the enemy target';
 const eligible=roster.filter(unit=>String(unit.side)!==String(actor.side)&&unit.slotVacant!==true&&unit.alive===true&&Number(unit.hp)>0);
 const livingAllies=roster.filter(unit=>String(unit.side)===String(actor.side)&&unit.slotVacant!==true&&unit.alive===true&&Number(unit.hp)>0);
 if(!livingAllies.some(unit=>String(unit.id)===String(actor.id)))
  throw new Error('R540 synthetic fixture must include the living acting Saint');
 const healRecipients=(context.mode==='1v1'
  ? [actor]
  : [actor,...livingAllies.filter(unit=>String(unit.id)!==String(actor.id)).slice(0,1)]);
 const outcome={
  cleanse:null,
  evidence:'synthetic caller-supplied event-time outcome fixture; not a heal formula or cleanse trigger claim',
  recipientHeals:healRecipients.map((unit,index)=>({recipientId:String(unit.id),appliedAmount:350+index*150}))
 };
 const eligibleIds=eligible.map(unit=>String(unit.id));
 const eligibleSet=new Set(eligibleIds);
 return bound({
  complete:true,evidence,
  targets:eligible.map(unit=>({targetId:String(unit.id),metadata:{blessedRecovery:structuredClone(outcome)}})),
  coverage:{
   evaluatedUnitIds:roster.map(unit=>String(unit.id)),
   eligibleUnitIds:eligibleIds,
   excludedUnits:roster.filter(unit=>!eligibleSet.has(String(unit.id))).map(unit=>({
    unitId:String(unit.id),
    reason:unit.slotVacant===true?'vacant_slot':String(unit.side)===String(actor.side)?'same_side':'not_living_eligible_target',
    evidence
   }))
  }
 },context);
};
const actionEnvelopeProvider=api.createVeyraCurrentViewerActionEnvelopeProvider();
const legalActionsProvider=api.createVeyraNativeLegalActionProvider({
 availabilityProvider,targetProvider,actionEnvelopeProvider,
 rulesetId:'r540-blessed-recovery-r182-r453-explicit-outcomes',
 runtimeSkillInventoryProvider:inventoryProvider,
 runtimeSkillInventoryProviderId:'r540-tier1-explicit-actor-loadout-provider',
 runtimeSkillInventoryProviderConfigHash:configHash,
 requireRuntimeSkillInventory:true,
 requireDecisionBindingEcho:true,
 unresolvedAvailabilityPolicy:'exclude_skill'
});
const clusterFactory=({scenarioId,initialStateCluster,mode,rootSpecs})=>
 api.createVeyraOfflineSelfPlaySyntheticRootClusterReceiptR512({
  scenarioId,initialStateCluster,mode,rootSpecs,
  decisionRootReceiptFactory:args=>api.createVeyraOfflineSelfPlayDecisionRootReceiptR511({
   ...args,legalActionsProvider
  })
 });
assert.equal(book.skills[SKILL].kind,'atk');
assert.equal(book.skills[SKILL].cost,8);
assert.ok(book.kits.Saint.includes(SKILL));
assert.deepEqual(R182.skills[SKILL].resourceNames,['Grace']);
assert.equal(R182.skills[SKILL].fiveV5ActionPairs,18);
assert.equal(R182.skills[SKILL].uniqueMatches,17);
assert.deepEqual(R182.scope.pairRequirements,{before:0,consumedBeforeGain:0,after:25,max:100,actionKind:'attack'});

const identity={scenarioId:'r540-blessed-recovery-r182-grace',initialStateCluster:'r540-explicit-event-time-outcome-contract'};
const ids=[...Array.from({length:5},(_,i)=>'ally-'+(i+1)),...Array.from({length:5},(_,i)=>'enemy-'+(i+1))];
const configs=[
 {actorId:'ally-1',resourceName:'Grace',resource:0,exact:true},
 {actorId:'enemy-1',resourceName:'Grace',resource:0,exact:true},
 {actorId:'ally-2',resourceName:'Grace',resource:0,exact:true},
 {actorId:'ally-1',resourceName:'Zeal',resource:0,exact:false}
];
function rosterFor(c,v){return ids.map((id,i)=>{
 const side=id.startsWith('ally-')?'ally':'enemy',actor=id===c.actorId;
 return {id,side,class:actor?'Saint':'Paladin',position:Number(id.slice(-1))+(v%2),
  alive:true,hp:100-v*2-(side==='enemy'?i%5:0),maxHP:100,shield:0,tokens:100,tokensMax:100,
  sourceFieldStates:{tokens:'number_positive',tokens_max:'number_positive'},
  advancedResourceName:actor?c.resourceName:'Oath',resource:actor?c.resource:25,resourceMax:100,stunTurns:0};
});}
function manifests(roster,c,seed){return roster.map(u=>manifestFactory({
 actorId:u.id,className:u.class,side:u.side,mode:'5v5',...identity,seed,
 skillNames:u.id===c.actorId?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R540 actor-bound inventory; reference class kit is not authenticated'
}));}
const specs=configs.map((c,i)=>{const roster=rosterFor(c,i),seed=54001+i;return {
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
 const actionTargetIds=actions.map(action=>String(action.targetId));
 assert.deepEqual(actionTargetIds.slice().sort(),enemyIds);
 assert.equal(new Set(actionTargetIds).size,5);
 assert.equal(new Set(actions.map(action=>String(action.actorId))).size,1);
 for(const action of actions){
  assert.equal(action.actorId,c.actorId);
  assert.deepEqual(action.targetIds,[]);
  assert.equal(action.tokenTransition.cost,8);
  assert.equal(action.turnBonus,1);
  assert.deepEqual(action.resourceTransition,{gain:25,max:100,consumeAtMax:false,gainOnlyIfAlive:true});
  assert.equal(action.procCatalogComplete,true);
  assert.deepEqual(action.procConfig,[]);
  assert.deepEqual(action.riderOutcomes.blessedRecovery.cleanse,null);
  assert.ok(action.riderOutcomes.blessedRecovery.evidence.length>0);
  assert.ok(Array.isArray(action.riderOutcomes.blessedRecovery.recipientHeals));
  assert.equal(action.riderOutcomes.blessedRecovery.recipientHeals.length,2);
  assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(),enemyIds);
  assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length,10);
  if(!positiveEnvelope)positiveEnvelope=action;
 }
 exact+=actions.length;
}
assert.equal(exact,15);

// R182 is explicitly the selected 5v5 Grace pair. The custom R453 outcome
// metadata does not widen the resource-pair evidence into solo 1v1.
const soloRoster=[
 {id:'solo-saint',side:'ally',class:'Saint',position:1,alive:true,hp:80000,maxHP:100000,shield:0,
  tokens:100,tokensMax:100,sourceFieldStates:{tokens:'number_positive',tokens_max:'number_positive'},
  advancedResourceName:'Grace',resource:0,resourceMax:100,stunTurns:0},
 {id:'solo-target',side:'enemy',class:'Paladin',position:1,alive:true,hp:90000,maxHP:100000,shield:0,
  tokens:100,tokensMax:100,sourceFieldStates:{tokens:'number_positive',tokens_max:'number_positive'},
  advancedResourceName:'Oath',resource:25,resourceMax:100,stunTurns:0}
];
const soloManifests=soloRoster.map(unit=>manifestFactory({
 actorId:unit.id,className:unit.class,side:unit.side,mode:'1v1',
 scenarioId:'r540-blessed-recovery-r182-solo-canary',
 initialStateCluster:'r540-blessed-recovery-r182-solo-canary',
 seed:54010,
 skillNames:unit.id==='solo-saint'?[SKILL]:['Judgment Bash'],
 assumption:'Tier 1 synthetic R540 unsupported-mode canary; not authenticated'
}));
const soloReceipt=api.createVeyraOfflineSelfPlayDecisionRootReceiptR511({
 legalActionsProvider,roster:soloRoster,mode:'1v1',sideOrder:['ally','enemy'],actorId:'solo-saint',
 phase:'action_decision',scenarioId:'r540-blessed-recovery-r182-solo-canary',
 initialStateCluster:'r540-blessed-recovery-r182-solo-canary',seed:54010,
 offlineActorLoadoutManifests:soloManifests,
 initialCycleEligibleActorIds:soloRoster.map(unit=>unit.id)
});
assert.equal(soloReceipt.legalActions.filter(action=>action.skill.name===SKILL).length,0);
assert.notEqual(soloReceipt.skillDispositionReport.find(row=>row.skillName===SKILL).status,'legal_candidates');

// R182's legal-pair fixture is Grace 0→25. The event-time outcomes below are
// explicit caller-supplied observations; this test never invents a heal formula,
// cleanse proc rate, recipient-selection policy, or an automatic target choice.
function fighter({id,side,className,resource=25,hp=80000,maxHP=100000,attackCore=500,attackEquipment=100,defenseCore=500,defenseEquipment=100,poisonTurns=0,evadeChance=0}){
 return api.effects.makeCombatant({id,side,maxHP,hp,shield:0,resource,resourceMax:100,
  advancedResourceName:side==='ally'?'Grace':'Oath',class:className,
  attackCore,attackEquipment,defenseCore,defenseEquipment,
  critChance:0,critMultiplier:1,retaliationCritChance:0,retaliationCritMultiplier:1,evadeChance,
  poisonTurns,tokens:100,tokensMax:100,chaosMarks:0});
}
function makeCombatants({evaded=false}={}){
 const allies=[
  fighter({id:'saint-caster',side:'ally',className:'Saint',resource:0,hp:80000,attackCore:1200,attackEquipment:240}),
  fighter({id:'ally-2',side:'ally',className:'Paladin',poisonTurns:2,hp:70000}),
  fighter({id:'ally-3',side:'ally',className:'Paladin',hp:75000}),
  fighter({id:'ally-4',side:'ally',className:'Paladin',hp:90000}),
  fighter({id:'ally-5',side:'ally',className:'Paladin',hp:88000})
 ];
 const enemies=[
  fighter({id:'enemy-1',side:'enemy',className:evaded?null:'Paladin',evadeChance:evaded?1:0,hp:90000,attackCore:100,attackEquipment:20}),
  fighter({id:'enemy-2',side:'enemy',className:'Paladin'}),
  fighter({id:'enemy-3',side:'enemy',className:'Paladin'}),
  fighter({id:'enemy-4',side:'enemy',className:'Paladin'}),
  fighter({id:'enemy-5',side:'enemy',className:'Paladin'})
 ];
 return [...allies,...enemies];
}
function resolve(roster,riderOutcomes,seed){
 const actor=roster.find(x=>x.id==='saint-caster');
 const target=roster.find(x=>x.id==='enemy-1');
 return api.engine.resolveAttack({attacker:actor,defender:target,skill:{name:SKILL},
  eventKey:'r540-blessed-recovery-'+seed,rng:new api.triggers.RandomStream(seed),
  resourceTransition:positiveEnvelope.resourceTransition,riderOutcomes,
  procConfig:positiveEnvelope.procConfig,combatants:roster});
}
const missingOutcomeRoster=makeCombatants();
assert.throws(()=>resolve(missingOutcomeRoster,{},54020),
 error=>error.code==='STRATEGY_BLESSED_RECOVERY_OUTCOME_UNRESOLVED');
assert.equal(missingOutcomeRoster.find(x=>x.id==='saint-caster').resource,0);
assert.equal(missingOutcomeRoster.find(x=>x.id==='ally-2').poisonTurns,2);

// A malformed event-time outcome must fail closed before any outcome mutation.
const malformedRoster=makeCombatants();
assert.throws(()=>resolve(malformedRoster,{blessedRecovery:{
 cleanse:null,evidence:'synthetic explicit outcome fixture',
 recipientHeals:[{recipientId:'missing-recipient',appliedAmount:500}]
}},54021),error=>error.code==='STRATEGY_BLESSED_RECOVERY_OUTCOME_INVALID');
assert.equal(malformedRoster.find(x=>x.id==='ally-2').poisonTurns,2);

// Valid, caller-specified heal rows and one explicit named cleanse are applied
// after the exchange; no formula or recipient selection is inferred here.
const connectedRoster=makeCombatants();
const saint=connectedRoster.find(x=>x.id==='saint-caster');
const ally2=connectedRoster.find(x=>x.id==='ally-2');
const ally3=connectedRoster.find(x=>x.id==='ally-3');
const saintHpBefore=saint.hp;
const ally3HpBefore=ally3.hp;
const outcome={
 cleanse:{effectName:'Poison',recipientId:'ally-2'},
 evidence:'synthetic test supplied explicit event-time applied outcomes',
 recipientHeals:[
  {recipientId:'saint-caster',appliedAmount:500},
  {recipientId:'ally-3',appliedAmount:1200}
 ]
};
const connected=resolve(connectedRoster,{blessedRecovery:outcome},54022);
assert.equal(connected.damage.evasion.triggered,false);
assert.ok(connected.damage.target.dealt>0);
assert.equal(saint.resource,25);
assert.equal(ally2.poisonTurns,0);
const cleanseEvent=connected.riderEvents.find(x=>x.effect==='blessed_recovery_cleanse');
assert.ok(cleanseEvent);
assert.equal(cleanseEvent.recipientId,'ally-2');
assert.equal(cleanseEvent.effectName,'Poison');
const healEvents=connected.riderEvents.filter(x=>x.effect==='blessed_recovery_heal');
assert.equal(healEvents.length,2);
assert.equal(healEvents.find(x=>x.recipientId==='saint-caster').healed,500);
assert.equal(healEvents.find(x=>x.recipientId==='ally-3').healed,1200);
assert.equal(saint.hp,saintHpBefore-connected.damage.retaliation.dealt+500);
assert.equal(ally3.hp,ally3HpBefore+1200);

// The same caller-named cleanse accepts a legacy boolean-only status through
// the complete Engine outcome path, but explicitly reports its duration as
// unknown instead of fabricating removed turns.
const booleanOnlyRoster = makeCombatants();
const booleanOnlyAlly = booleanOnlyRoster.find(x => x.id === 'ally-2');
delete booleanOnlyAlly.poisonTurns;
booleanOnlyAlly.poisoned = true;
const booleanOnlyOutcome = {
  cleanse:{effectName:'Poison',recipientId:'ally-2'},
  evidence:'synthetic explicit boolean-only active status; duration unobserved',
  recipientHeals:[]
};
const booleanOnlyResult = resolve(booleanOnlyRoster,{blessedRecovery:booleanOnlyOutcome},54024);
const booleanOnlyEvent = booleanOnlyResult.riderEvents.find(x =>
  x.effect === 'blessed_recovery_cleanse' && x.recipientId === 'ally-2');
assert.ok(booleanOnlyEvent);
assert.deepEqual(booleanOnlyEvent.removed,{turns:null,durationKnown:false});
assert.deepEqual(booleanOnlyEvent.stateAfter,{poisoned:false,poisonTurns:null,durationKnown:false});
assert.equal(booleanOnlyAlly.poisoned,false);
assert.equal(Object.hasOwn(booleanOnlyAlly,'poisonTurns'),false);

// An event outcome that claims applied heals/cleanse cannot be committed for an
// evaded cast. Validation rejects before changing the selected recipient state.
const evadedRoster=makeCombatants({evaded:true});
const evadedSaint=evadedRoster.find(x=>x.id==='saint-caster');
const evadedAlly2=evadedRoster.find(x=>x.id==='ally-2');
const evadedAlly3=evadedRoster.find(x=>x.id==='ally-3');
const evadedSaintHp=evadedSaint.hp;
const evadedAlly3Hp=evadedAlly3.hp;
assert.throws(()=>resolve(evadedRoster,{blessedRecovery:outcome},54023));
assert.equal(evadedSaint.resource,0);
assert.equal(evadedSaint.hp,evadedSaintHp);
assert.equal(evadedAlly2.poisonTurns,2);
assert.equal(evadedAlly3.hp,evadedAlly3Hp);

console.log('R540 Blessed Recovery R182/R453 audit passed: 15 exact Grace 5v5 candidates; wrong Zeal and 1v1 quarantined; missing/malformed event-time outcomes fail closed; connected caller-supplied heal amounts and named Poison cleanse apply post-exchange; evaded applied-outcome claims rejected; no heal formula, proc rate or target-selection inference; Tier 1 only');
