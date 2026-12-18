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

// The same Engine outcome path preserves the three non-Poison cleanse
// semantics: inactive Frostfire/Death Mark history and unrelated effects remain,
// Elemental Dominion is removed only as its exact two-row pair, and event order
// follows the caller's original row order.
const otherCleanseCases = [
  {
    effectName: 'Frostfire',
    seed: 54025,
    install(recipient) {
      recipient.frostfireEffects = [
        { remainingDamage: 0, turnsRemaining: 0, totalDamage: 100, turns: 2 },
        { remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2 }
      ];
    },
    verify(recipient, event) {
      assert.deepEqual(event.removed, [{ remainingDamage: 100, turnsRemaining: 2 }]);
      assert.equal(event.stateAfter, 1);
      assert.equal(recipient.frostfireEffects.length, 1);
      assert.deepEqual(recipient.frostfireEffects[0],
        { remainingDamage: 0, turnsRemaining: 0, totalDamage: 100, turns: 2 });
    }
  },
  {
    effectName: 'Elemental Dominion',
    seed: 54026,
    install(recipient) {
      recipient.effects = [
        { source: 'Elemental Dominion', key: 'source_damage_taken',
          turns: 2, applierId: 'enemy-applier', multiplier: 1.20 },
        { source: 'Elemental Dominion', key: 'outgoing_damage',
          turns: 2, applierId: 'enemy-applier', multiplier: 0.85 },
        { source: 'Other Status', key: 'unrelated', turns: 3, multiplier: 1.5 }
      ];
    },
    verify(recipient, event) {
      assert.equal(event.removed.length, 2);
      assert.deepEqual(event.removed.map(row => row.key),
        ['source_damage_taken', 'outgoing_damage'],
        'the pair receipt retains the original order of the caller rows');
      assert.equal(event.stateAfter, 1);
      assert.equal(recipient.effects.length, 1);
      assert.equal(recipient.effects[0].source, 'Other Status');
    }
  },
  {
    effectName: 'Death Mark',
    seed: 54027,
    install(recipient) {
      recipient.targetMarks = [
        { source: 'Death Mark', turns: 1, multiplier: 1.25, applierId: 'enemy-applier' },
        { source: 'Death Mark', turns: 0, multiplier: 1.25, applierId: 'enemy-applier' },
        { source: 'Other Mark', turns: 2, multiplier: 1.1, applierId: 'other-applier' }
      ];
    },
    verify(recipient, event) {
      assert.equal(event.removed.length, 1);
      assert.equal(event.removed[0].source, 'Death Mark');
      assert.equal(event.stateAfter, 2);
      assert.deepEqual(recipient.targetMarks.map(row => row.source),
        ['Death Mark', 'Other Mark'],
        'inactive Death Mark bookkeeping and unrelated marks remain');
    }
  }
];
for (let caseIndex = 0; caseIndex < otherCleanseCases.length; caseIndex += 1) {
  const scenario = otherCleanseCases[caseIndex];
  const roster = makeCombatants();
  const recipient = roster.find(unit => unit.id === 'ally-2');
  scenario.install(recipient);
  const result = resolve(roster, {
    blessedRecovery: {
      cleanse: { effectName: scenario.effectName, recipientId: recipient.id },
      evidence: 'synthetic explicit event-time cleanse outcome; no trigger or target selection inference',
      recipientHeals: []
    }
  }, scenario.seed);
  const event = result.riderEvents.find(row =>
    row.effect === 'blessed_recovery_cleanse' && row.recipientId === recipient.id);
  assert.ok(event, scenario.effectName + ' must emit the named post-exchange cleanse event');
  assert.equal(event.effectName, scenario.effectName);
  scenario.verify(recipient, event);
}

// Each array-backed cleanse runs without calling mutable Array prototype
// methods after a caller-owned parent descriptor trap. The exact original
// intrinsic descriptors are restored before any test assertion runs.
function runBlessedRecoveryArrayPoisonCase(effectName, field, rows, seed) {
  const owner = fighter({
    id: 'cleanse-poison-owner-' + seed, side: 'ally', className: 'Saint',
    resource: 0, hp: 80000
  });
  const recipient = fighter({
    id: 'cleanse-poison-recipient-' + seed, side: 'ally', className: 'Paladin',
    resource: 25, hp: 70000
  });
  recipient[field] = rows;
  const methods = [
    'entries', 'filter', 'map', 'sort', 'every', 'find', 'includes', 'push', Symbol.iterator
  ];
  const nativeGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const nativeDefineProperty = Object.defineProperty;
  const nativeReflectApply = Reflect.apply;
  const targets = [];
  const originalDescriptors = [];
  const poisonCalls = [];
  for (let index = 0; index < methods.length; index += 1) {
    targets[index] = [Array.prototype, methods[index]];
    originalDescriptors[index] = nativeGetOwnPropertyDescriptor(Array.prototype, methods[index]);
    assert.ok(originalDescriptors[index], 'the poisoned Array intrinsic must have an own descriptor');
    poisonCalls[index] = 0;
  }
  let poisoned = false;
  const proxy = new Proxy(recipient, {
    getOwnPropertyDescriptor(target, key) {
      if (key === field && !poisoned) {
        poisoned = true;
        for (let index = 0; index < targets.length; index += 1) {
          const slot = targets[index];
          const descriptor = originalDescriptors[index];
          const callIndex = index;
          nativeDefineProperty(slot[0], slot[1], {
            value: function(...args) {
              poisonCalls[callIndex] += 1;
              return nativeReflectApply(descriptor.value, this, args);
            },
            enumerable: descriptor.enumerable,
            configurable: descriptor.configurable,
            writable: descriptor.writable
          });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let result = null;
  let failure = null;
  try {
    result = api.effects.applyBlessedRecoveryCleanseOutcome(owner, proxy, effectName);
  } catch (error) {
    failure = error;
  } finally {
    for (let index = 0; index < targets.length; index += 1) {
      nativeDefineProperty(targets[index][0], targets[index][1], originalDescriptors[index]);
    }
  }
  assert.equal(failure, null, effectName + ' must finish without dispatching through a poisoned Array method');
  assert.ok(result);
  assert.equal(poisoned, true, effectName + ' must reach the parent own-descriptor trap');
  assert.deepEqual(poisonCalls, methods.map(() => 0),
    effectName + ' must use captured/indexed operations after caller reflection');
  for (let index = 0; index < targets.length; index += 1) {
    assert.deepEqual(nativeGetOwnPropertyDescriptor(targets[index][0], targets[index][1]),
      originalDescriptors[index], 'restore the exact Array intrinsic descriptor');
  }
  return { recipient, result };
}

const poisonedFrostfire = runBlessedRecoveryArrayPoisonCase('Frostfire', 'frostfireEffects', [
  { remainingDamage: 20, turnsRemaining: 2, totalDamage: 20, turns: 2 },
  { remainingDamage: 0, turnsRemaining: 0, totalDamage: 20, turns: 2 }
], 54028);
assert.deepEqual(poisonedFrostfire.result.removed, [
  { remainingDamage: 20, turnsRemaining: 2 }
]);
assert.equal(poisonedFrostfire.recipient.frostfireEffects.length, 1);

const poisonedDominion = runBlessedRecoveryArrayPoisonCase('Elemental Dominion', 'effects', [
  { source: 'Elemental Dominion', key: 'outgoing_damage',
    turns: 1, applierId: 'source-1', multiplier: 0.85 },
  { source: 'Elemental Dominion', key: 'source_damage_taken',
    turns: 1, applierId: 'source-1', multiplier: 1.20 }
], 54029);
assert.equal(poisonedDominion.result.removed.length, 2);
assert.equal(poisonedDominion.recipient.effects.length, 0);

const poisonedDeathMark = runBlessedRecoveryArrayPoisonCase('Death Mark', 'targetMarks', [
  { source: 'Death Mark', turns: 1, multiplier: 1.25, applierId: 'source-1' },
  { source: 'Other Mark', turns: 2, multiplier: 1.1, applierId: 'source-2' }
], 54030);
assert.equal(poisonedDeathMark.result.removed.length, 1);
assert.equal(poisonedDeathMark.recipient.targetMarks.length, 1);

// Accessor-backed row operands remain unknown and cannot execute a getter or
// replace the source-owned parent array for any of the three array branches.
for (const unsafe of [
  {
    effectName: 'Frostfire',
    field: 'frostfireEffects',
    row: { turnsRemaining: 2 },
    accessor: 'remainingDamage',
    value: 20
  },
  {
    effectName: 'Elemental Dominion',
    field: 'effects',
    row: { source: 'Elemental Dominion', key: 'outgoing_damage',
      applierId: 'source-1', multiplier: 0.85 },
    accessor: 'turns',
    value: 1
  },
  {
    effectName: 'Death Mark',
    field: 'targetMarks',
    row: { source: 'Death Mark', turns: 1, applierId: 'source-1' },
    accessor: 'multiplier',
    value: 1.25
  }
]) {
  const owner = fighter({
    id: 'cleanse-accessor-owner-' + unsafe.effectName,
    side: 'ally', className: 'Saint', resource: 0
  });
  const recipient = fighter({
    id: 'cleanse-accessor-recipient-' + unsafe.effectName,
    side: 'ally', className: 'Paladin'
  });
  let getterCalls = 0;
  Object.defineProperty(unsafe.row, unsafe.accessor, {
    enumerable: true,
    get() { getterCalls += 1; return unsafe.value; }
  });
  recipient[unsafe.field] = [unsafe.row];
  const originalParent = recipient[unsafe.field];
  assert.throws(() => api.effects.applyBlessedRecoveryCleanseOutcome(
    owner, recipient, unsafe.effectName
  ), error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID');
  assert.equal(getterCalls, 0, unsafe.effectName + ' accessor-backed state must not execute');
  assert.strictEqual(recipient[unsafe.field], originalParent,
    unsafe.effectName + ' must leave the original parent array untouched on invalid input');
}

// A successful Proxy defineProperty return is not commit proof. If the
// destination trap installs a different parent array, the reducer restores
// the exact original own descriptor before returning its typed failure.
{
  const owner = fighter({
    id: 'cleanse-rollback-owner', side: 'ally', className: 'Saint', resource: 0
  });
  const recipient = fighter({
    id: 'cleanse-rollback-recipient', side: 'ally', className: 'Paladin'
  });
  recipient.frostfireEffects = [
    { remainingDamage: 20, turnsRemaining: 2, totalDamage: 20, turns: 2 }
  ];
  const originalParent = recipient.frostfireEffects;
  const originalDescriptor = Object.getOwnPropertyDescriptor(recipient, 'frostfireEffects');
  const callerPublishedParent = [
    { remainingDamage: 999, turnsRemaining: 9, totalDamage: 999, turns: 9 }
  ];
  let hijacked = false;
  const proxy = new Proxy(recipient, {
    defineProperty(target, key, descriptor) {
      if (key === 'frostfireEffects' && !hijacked) {
        hijacked = true;
        return Reflect.defineProperty(target, key, {
          ...descriptor,
          value: callerPublishedParent
        });
      }
      return Reflect.defineProperty(target, key, descriptor);
    }
  });
  assert.throws(() => api.effects.applyBlessedRecoveryCleanseOutcome(
    owner, proxy, 'Frostfire'
  ), error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID');
  assert.equal(hijacked, true);
  assert.strictEqual(recipient.frostfireEffects, callerPublishedParent,
    'a caller-published replacement parent must not be overwritten by cleanse rollback');
  assert.notStrictEqual(recipient.frostfireEffects, originalParent);
  assert.notDeepEqual(Object.getOwnPropertyDescriptor(recipient, 'frostfireEffects'),
    originalDescriptor, 'the caller-published parent descriptor remains in place');
}

// The same rollback applies when the Proxy trap reports failure after
// mutating its target: restore before surfacing the typed write failure.
{
  const owner = fighter({
    id: 'cleanse-false-commit-owner', side: 'ally', className: 'Saint', resource: 0
  });
  const recipient = fighter({
    id: 'cleanse-false-commit-recipient', side: 'ally', className: 'Paladin'
  });
  recipient.frostfireEffects = [
    { remainingDamage: 20, turnsRemaining: 2, totalDamage: 20, turns: 2 }
  ];
  const originalParent = recipient.frostfireEffects;
  const originalDescriptor = Object.getOwnPropertyDescriptor(recipient, 'frostfireEffects');
  const callerPublishedParent = [
    { remainingDamage: 999, turnsRemaining: 9, totalDamage: 999, turns: 9 }
  ];
  let firstWrite = true;
  const proxy = new Proxy(recipient, {
    defineProperty(target, key, descriptor) {
      if (key === 'frostfireEffects' && firstWrite) {
        firstWrite = false;
        Reflect.defineProperty(target, key, {
          ...descriptor,
          value: callerPublishedParent
        });
        return false;
      }
      return Reflect.defineProperty(target, key, descriptor);
    }
  });
  assert.throws(() => api.effects.applyBlessedRecoveryCleanseOutcome(
    owner, proxy, 'Frostfire'
  ), error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID');
  assert.equal(firstWrite, false);
  assert.strictEqual(recipient.frostfireEffects, callerPublishedParent,
    'a false commit must preserve a caller-published replacement parent');
  assert.notStrictEqual(recipient.frostfireEffects, originalParent);
  assert.notDeepEqual(Object.getOwnPropertyDescriptor(recipient, 'frostfireEffects'),
    originalDescriptor, 'a false commit must not overwrite the caller-published descriptor');
}

// A caller-owned parent descriptor trap may mutate a previously validated
// status row after the cleanse decision but before the parent-array commit.
// The transaction must detect the changed read set, abort, and preserve the
// caller-published row update without replacing the original parent array.
{
  const owner = fighter({
    id: 'cleanse-readset-owner', side: 'ally', className: 'Saint', resource: 0
  });
  const recipient = fighter({
    id: 'cleanse-readset-recipient', side: 'ally', className: 'Paladin'
  });
  const row = {
    remainingDamage: 20,
    turnsRemaining: 2,
    totalDamage: 20,
    turns: 2
  };
  recipient.frostfireEffects = [row];
  const originalParent = recipient.frostfireEffects;
  const originalRowDescriptor =
    Object.getOwnPropertyDescriptor(row, 'remainingDamage');
  let parentDescriptorReads = 0;
  let lateMutationApplied = false;
  const proxy = new Proxy(recipient, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'frostfireEffects') {
        parentDescriptorReads += 1;
        if (parentDescriptorReads === 2 && !lateMutationApplied) {
          lateMutationApplied = true;
          const descriptor = Object.getOwnPropertyDescriptor(
            target.frostfireEffects[0], 'remainingDamage'
          );
          Object.defineProperty(target.frostfireEffects[0], 'remainingDamage', {
            ...descriptor,
            value: 0
          });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(() => api.effects.applyBlessedRecoveryCleanseOutcome(
    owner, proxy, 'Frostfire'
  ), error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID'
    && error.reason === 'read_set_changed');
  assert.equal(lateMutationApplied, true,
    'the parent descriptor trap must mutate the row after its original snapshot');
  assert.equal(row.remainingDamage, 0,
    'the source row update published by the caller trap must remain reachable');
  assert.deepEqual(Object.getOwnPropertyDescriptor(row, 'remainingDamage'), {
    ...originalRowDescriptor,
    value: 0
  }, 'the caller-published row descriptor is preserved exactly');
  assert.strictEqual(recipient.frostfireEffects, originalParent,
    'a failed late-mutation preflight leaves the original parent array identity intact');
}

// Sparse indexes backed by the prototype chain are not own-data status
// rows. The source snapshot must reject rather than silently skip them.
{
  const owner = fighter({
    id: 'cleanse-inherited-owner', side: 'ally', className: 'Saint', resource: 0
  });
  const recipient = fighter({
    id: 'cleanse-inherited-recipient', side: 'ally', className: 'Paladin'
  });
  const inheritedPrototype = Object.create(Array.prototype);
  Object.defineProperty(inheritedPrototype, '0', {
    value: { source: 'Death Mark', turns: 1, multiplier: 1.25, applierId: 'source-1' },
    enumerable: true,
    configurable: true,
    writable: true
  });
  const inheritedMarks = new Array(1);
  Object.setPrototypeOf(inheritedMarks, inheritedPrototype);
  recipient.targetMarks = inheritedMarks;
  const originalParent = recipient.targetMarks;
  assert.throws(() => api.effects.applyBlessedRecoveryCleanseOutcome(
    owner, recipient, 'Death Mark'
  ), error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID'
    && error.reason === 'inherited');
  assert.strictEqual(recipient.targetMarks, originalParent,
    'an inherited target mark must not replace the recipient own parent array');
  assert.equal(Object.prototype.hasOwnProperty.call(inheritedMarks, '0'), false,
    'an inherited mark must not be copied into the own-data status ledger');
}

// A later own-slot descriptor trap may publish a replacement row into the
// original source array after an earlier slot was captured. Detect the stale
// read set before commit and leave the caller's replacement row reachable.
{
  const owner = fighter({
    id: 'cleanse-array-slot-preflight-owner',
    side: 'ally', className: 'Saint', resource: 0
  });
  const recipient = fighter({
    id: 'cleanse-array-slot-preflight-recipient',
    side: 'ally', className: 'Paladin'
  });
  const originalRow = {
    remainingDamage: 20, turnsRemaining: 2, totalDamage: 20, turns: 2
  };
  const replacementRow = {
    remainingDamage: 9, turnsRemaining: 2, totalDamage: 20, turns: 2
  };
  const rawRows = [
    originalRow,
    { remainingDamage: 0, turnsRemaining: 0, totalDamage: 20, turns: 2 }
  ];
  let published = false;
  const rows = new Proxy(rawRows, {
    getOwnPropertyDescriptor(target, key) {
      if (key === '1' && !published) {
        published = true;
        Reflect.defineProperty(target, '0', {
          value: replacementRow, writable: true, enumerable: true, configurable: true
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  Object.defineProperty(recipient, 'frostfireEffects', {
    value: rows, writable: true, enumerable: true, configurable: true
  });
  assert.throws(() => api.effects.applyBlessedRecoveryCleanseOutcome(
    owner, recipient, 'Frostfire'
  ), error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID'
    && error.field === 'frostfireEffects'
    && error.reason === 'read_set_changed');
  assert.equal(published, true);
  assert.strictEqual(recipient.frostfireEffects, rows);
  assert.strictEqual(rawRows[0], replacementRow,
    'preflight abort must preserve the source-array row published by its descriptor trap');
}

// The recipient's parent defineProperty trap may publish a new source-array
// row after the cleanse has prepared its replacement array. On rejection,
// restore the original parent pointer but do not overwrite that external slot
// update with the old snapshot.
{
  const owner = fighter({
    id: 'cleanse-array-slot-commit-owner',
    side: 'ally', className: 'Saint', resource: 0
  });
  const recipient = fighter({
    id: 'cleanse-array-slot-commit-recipient',
    side: 'ally', className: 'Paladin'
  });
  const replacementRow = {
    remainingDamage: 7, turnsRemaining: 2, totalDamage: 20, turns: 2
  };
  const rawRows = [
    { remainingDamage: 20, turnsRemaining: 2, totalDamage: 20, turns: 2 }
  ];
  const rows = new Proxy(rawRows, {
    getOwnPropertyDescriptor(target, key) {
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  Object.defineProperty(recipient, 'frostfireEffects', {
    value: rows, writable: true, enumerable: true, configurable: true
  });
  let published = false;
  const recipientProxy = new Proxy(recipient, {
    defineProperty(target, key, descriptor) {
      if (key === 'frostfireEffects' && descriptor.value !== rows && !published) {
        published = true;
        Reflect.defineProperty(rawRows, '0', {
          value: replacementRow, writable: true, enumerable: true, configurable: true
        });
      }
      return Reflect.defineProperty(target, key, descriptor);
    }
  });
  assert.throws(() => api.effects.applyBlessedRecoveryCleanseOutcome(
    owner, recipientProxy, 'Frostfire'
  ), error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID'
    && error.field === 'frostfireEffects'
    && error.reason === 'read_set_changed');
  assert.equal(published, true);
  assert.strictEqual(recipient.frostfireEffects, rows,
    'failed commit must restore the original source-array parent pointer');
  assert.strictEqual(rawRows[0], replacementRow,
    'rollback must preserve the source-array row published during the parent write');
}

// Array-slot descriptor traps can publish a newer earlier row after that
// slot was captured. A stale preflight must be rejected without replacing the
// parent or overwriting the caller-published slot.
{
  const owner = fighter({
    id: 'cleanse-array-preflight-owner', side: 'ally', className: 'Saint', resource: 0
  });
  const recipient = fighter({
    id: 'cleanse-array-preflight-recipient', side: 'ally', className: 'Paladin'
  });
  const originalRow = {
    remainingDamage: 20, turnsRemaining: 2, totalDamage: 20, turns: 2
  };
  const replacementRow = {
    remainingDamage: 9, turnsRemaining: 2, totalDamage: 20, turns: 2
  };
  const rawRows = [
    originalRow,
    { remainingDamage: 0, turnsRemaining: 0, totalDamage: 20, turns: 2 }
  ];
  let published = false;
  const rows = new Proxy(rawRows, {
    getOwnPropertyDescriptor(target, key) {
      if (key === '1' && !published) {
        published = true;
        Reflect.defineProperty(target, '0', {
          value: replacementRow, writable: true, enumerable: true, configurable: true
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  Object.defineProperty(recipient, 'frostfireEffects', {
    value: rows, writable: true, enumerable: true, configurable: true
  });
  assert.throws(() => api.effects.applyBlessedRecoveryCleanseOutcome(
    owner, recipient, 'Frostfire'
  ), error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID'
    && error.reason === 'read_set_changed');
  assert.equal(published, true);
  assert.strictEqual(recipient.frostfireEffects, rows,
    'a stale slot snapshot must not replace the original parent array');
  assert.strictEqual(rawRows[0], replacementRow,
    'the caller-published earlier row must remain reachable after the rejected preflight');
}

// The parent replacement trap can publish a new slot into the detached source
// array during commit. Post-write read-set validation must restore our parent
// pointer but retain the caller-published slot update in that original array.
{
  const owner = fighter({
    id: 'cleanse-array-commit-owner', side: 'ally', className: 'Saint', resource: 0
  });
  const recipient = fighter({
    id: 'cleanse-array-commit-recipient', side: 'ally', className: 'Paladin'
  });
  const replacementRow = {
    remainingDamage: 7, turnsRemaining: 2, totalDamage: 20, turns: 2
  };
  const rawRows = [
    { remainingDamage: 20, turnsRemaining: 2, totalDamage: 20, turns: 2 }
  ];
  const rows = new Proxy(rawRows, {
    getOwnPropertyDescriptor(target, key) {
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  Object.defineProperty(recipient, 'frostfireEffects', {
    value: rows, writable: true, enumerable: true, configurable: true
  });
  let published = false;
  const recipientProxy = new Proxy(recipient, {
    defineProperty(target, key, descriptor) {
      if (key === 'frostfireEffects' && descriptor.value !== rows && !published) {
        published = true;
        Reflect.defineProperty(rawRows, '0', {
          value: replacementRow, writable: true, enumerable: true, configurable: true
        });
      }
      return Reflect.defineProperty(target, key, descriptor);
    }
  });
  assert.throws(() => api.effects.applyBlessedRecoveryCleanseOutcome(
    owner, recipientProxy, 'Frostfire'
  ), error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID'
    && error.reason === 'read_set_changed');
  assert.equal(published, true);
  assert.strictEqual(recipient.frostfireEffects, rows,
    'the failed post-write validation must restore our original parent pointer');
  assert.strictEqual(rawRows[0], replacementRow,
    'rollback must preserve the caller-published source-array update');
}

// Elemental Dominion and Death Mark pairing decisions are also bound to the
// exact row fields read during preflight, not just to the parent array identity.
for (const lateMutation of [
  {
    effectName: 'Elemental Dominion',
    field: 'effects',
    triggerField: 'turns',
    mutateField: 'key',
    mutatedValue: 'not_outgoing_damage',
    rows: [
      { source: 'Elemental Dominion', key: 'outgoing_damage',
        turns: 2, applierId: 'caster-1', multiplier: 0.85 },
      { source: 'Elemental Dominion', key: 'source_damage_taken',
        turns: 2, applierId: 'caster-1', multiplier: 1.20 }
    ]
  },
  {
    effectName: 'Death Mark',
    field: 'targetMarks',
    triggerField: 'multiplier',
    mutateField: 'turns',
    mutatedValue: 0,
    rows: [
      { source: 'Death Mark', turns: 1, multiplier: 1.25, applierId: 'caster-2' }
    ]
  }
]) {
  const owner = fighter({
    id: 'cleanse-row-readset-owner-' + lateMutation.effectName,
    side: 'ally', className: 'Saint', resource: 0
  });
  const recipient = fighter({
    id: 'cleanse-row-readset-recipient-' + lateMutation.effectName,
    side: 'ally', className: 'Paladin'
  });
  const rawRows = lateMutation.rows.map(row => ({ ...row }));
  let published = false;
  const proxiedRows = rawRows.map((rawRow, rowIndex) => new Proxy(rawRow, {
    getOwnPropertyDescriptor(target, key) {
      if (rowIndex === 0 && key === lateMutation.triggerField && !published) {
        published = true;
        Reflect.defineProperty(target, lateMutation.mutateField, {
          value: lateMutation.mutatedValue,
          writable: true, enumerable: true, configurable: true
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  }));
  recipient[lateMutation.field] = proxiedRows;
  const originalParent = recipient[lateMutation.field];
  assert.throws(() => api.effects.applyBlessedRecoveryCleanseOutcome(
    owner, recipient, lateMutation.effectName
  ), error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID'
    && ['read_set_changed', 'snapshot_changed'].includes(error.reason));
  assert.equal(published, true, lateMutation.effectName + ' must publish a late row-field update');
  assert.strictEqual(recipient[lateMutation.field], originalParent,
    lateMutation.effectName + ' must not replace the source parent on stale row state');
  assert.equal(rawRows[0][lateMutation.mutateField], lateMutation.mutatedValue,
    lateMutation.effectName + ' must preserve the caller-published row update');
}

// A source-array Proxy may publish a replacement destination parent during
// a later read-set validation pass. Because destination and source descriptors
// share one alternating read set, the next reverse sweep must detect it before
// any stale cleanse replacement is written.
{
  const owner = fighter({
    id: 'cleanse-destination-readset-owner',
    side: 'ally', className: 'Saint', resource: 0
  });
  const recipient = fighter({
    id: 'cleanse-destination-readset-recipient',
    side: 'ally', className: 'Paladin'
  });
  const originalRow = {
    remainingDamage: 100, turnsRemaining: 2, totalDamage: 100, turns: 2
  };
  const rawRows = [originalRow];
  const callerPublishedParent = [{
    remainingDamage: 0, turnsRemaining: 0, totalDamage: 100, turns: 2
  }];
  let slotDescriptorCalls = 0;
  let published = false;
  const sourceRows = new Proxy(rawRows, {
    getOwnPropertyDescriptor(target, key) {
      if (key === '0') {
        slotDescriptorCalls += 1;
        if (slotDescriptorCalls === 2 && !published) {
          published = true;
          Object.defineProperty(recipient, 'frostfireEffects', {
            value: callerPublishedParent,
            writable: true, enumerable: true, configurable: true
          });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  recipient.frostfireEffects = sourceRows;
  assert.throws(() => api.effects.applyBlessedRecoveryCleanseOutcome(
    owner, recipient, 'Frostfire'
  ), error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID'
    && error.reason === 'read_set_changed');
  assert.equal(published, true,
    'a source slot callback must publish the replacement parent during read-set validation');
  assert.strictEqual(recipient.frostfireEffects, callerPublishedParent,
    'the caller-published destination parent must survive the aborted cleanse');
  assert.strictEqual(sourceRows[0], originalRow,
    'the original source array and row remain intact');
  assert.equal(originalRow.remainingDamage, 100);
}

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
