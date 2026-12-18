
'use strict';

// Veyra v4 deterministic arithmetic. No RNG, noise, class residual, or learned
// damage jitter belongs in this module. All transient multipliers are explicit inputs.
const EPS = 1e-9;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const jsRound = x => Math.floor(x + 0.5);
const n0 = x => x == null ? 0 : x;
const n1 = x => x == null ? 1 : x;

function requireFiniteMathNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number`);
  }
  return value;
}

function assertFiniteMathInputs(values) {
  for (const [label, value] of Object.entries(values)) {
    requireFiniteMathNumber(value, label);
  }
}

function makeUnitProfile(input = {}) {
  const n = { ...input };
  const nonNegative = [
    'attackCore', 'attackEquipment', 'petAttackContribution',
    'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'petDefenseRaw',
    'critChance', 'critMultiplier', 'retaliationCritChance', 'retaliationCritMultiplier',
    'evadeChance', 'maxHP', 'hp', 'shield', 'resource'
  ];
  for (const k of nonNegative) {
    if (n[k] !== undefined && (!Number.isFinite(n[k]) || n[k] < 0)) {
      throw new TypeError(`Invalid non-negative unit stat: ${k}`);
    }
  }
  for (const k of ['critChance', 'retaliationCritChance', 'evadeChance']) {
    if (n[k] !== undefined && n[k] > 1) throw new RangeError(`${k} must be a probability in [0,1]`);
  }
  if (n.backStabPenetration !== undefined) n.backStabPenetration = clamp(n.backStabPenetration, 0, 0.95);
  return Object.freeze(n);
}

function effectivePenetration({ skillName, backStabBase = 0, poisoned = false, armorPenBuff = 0, cap = 0.95 }) {
  const skillBase = skillName === 'Back Stab' ? backStabBase * (poisoned ? 2 : 1) : 0;
  // Capture formula evidence: base Back Stab penetration and external AP buffs add.
  return clamp(skillBase + armorPenBuff, 0, cap);
}

function armorChannels(raw, penetration) {
  const p = clamp(penetration, 0, 0.95);
  const core = Math.max(0, n0(raw.core));
  const equipment = Math.max(0, n0(raw.equipment));
  const pet = Math.max(0, n0(raw.pet));
  return {
    raw: { core, equipment, pet },
    used: { core: core * (1 - p), equipment: equipment * (1 - p), pet: pet * (1 - p) },
    ignored: { core: core * p, equipment: equipment * p, pet: pet * p }
  };
}

function clashScore(core, equipment) { return n0(core) + 0.5 * n0(equipment); }

function exchangeBase({ family = 'std', attacker, defender, attackerWins, defenseWins }) {
  if (!attacker || !defender) throw new TypeError('attacker and defender are required');
  const a = attacker, d = defender;
  let targetBase;
  if (family === 'def' || family === 'defense') {
    targetBase = defenseWins
      ? 0.6 * n0(a.defenseCore) + n0(a.defenseEquipment) + n0(a.petDefenseContribution)
      : 0.3 * n0(a.defenseCore) + 0.5 * n0(a.defenseEquipment) + n0(a.petDefenseContribution);
  } else if (family === 'mk' || family === 'magic_knight') {
    targetBase = 0.6 * (n0(a.attackCore) + n0(a.attackEquipment) + n0(a.defenseCore) + n0(a.defenseEquipment))
      + 0.75 * (n0(a.petAttackContribution) + n0(a.petDefenseContribution));
  } else {
    targetBase = attackerWins
      ? n0(a.attackCore) + n0(a.attackEquipment) + n0(a.petAttackContribution)
      : 0.5 * (n0(a.attackCore) + n0(a.attackEquipment)) + n0(a.petAttackContribution);
  }
  // Retaliation always uses the ordinary attack-vs-defence clash, even for a
  // defensive-family or Magic Knight attack.
  const retalBase = attackerWins
    ? 0.3 * n0(d.defenseCore) + 0.5 * n0(d.defenseEquipment) + n0(d.petDefenseContribution)
    : 0.6 * n0(d.defenseCore) + n0(d.defenseEquipment) + n0(d.petDefenseContribution);
  return { targetBase, retalBase };
}

function barFactor({ unit, skill, fullResource }) {
  let factor = 1;
  const book = __require("src/core/skill_rules.js").barRules();
  if (fullResource) {
    if (book.barBonus[unit.class] && !(skill.noBarBonus)) factor *= book.barBonus[unit.class];
    if ((skill.family === 'def' || skill.family === 'defense') && book.barBonusDef[unit.class]) factor *= book.barBonusDef[unit.class];
    if (skill.fullBarMultiplier) factor *= skill.fullBarMultiplier;
  }
  if (unit.class === 'Berserker') factor *= 2 - clamp(n0(unit.hp) / Math.max(1, n0(unit.maxHP)), 0, 1);
  return factor;
}

/**
 * Reconstruct the captured damage stages. `postGlobalTargetMultiplier` is an
 * explicit aggregate for any remaining target-side status/mark multipliers;
 * it must be sourced from current state, never learned as random residual noise.
 */
function deterministicDamage({
  targetBase, retalBase = 0, skillMultiplier = 1, skillExtraDamage = 0,
  barMultiplier = 1, outgoingMultiplier = 1, powerSlashMultiplier = 1,
  turnBonusMultiplier = 1, globalDamageMultiplier = 0.5,
  combatOutgoingMultiplier = 1, outgoingSkillMultiplier = 1, actorExchangeMultiplier = 1,
  targetExchangeMultiplier = 1, targetTakenMultiplier = 1,
  postGlobalTargetMultiplier = 1, targetGuardMultiplier = 1,
  retaliationTokenMultiplier = 1, attackerTakenMultiplier = 1,
  retaliationPostGlobalMultiplier = 1, armorPenetration = 0,
  targetShield = 0, attackerShield = 0,
  targetShieldPierce = false, attackerShieldPierce = false
}) {
  // The deterministic stage is the final arithmetic boundary before HP/shield
  // mutations. Reject strings, boxed numbers and non-finite values rather than
  // allowing JavaScript coercion to rank or commit a corrupt damage result.
  assertFiniteMathInputs({
    targetBase, retalBase, skillMultiplier, skillExtraDamage, barMultiplier,
    outgoingMultiplier, powerSlashMultiplier, turnBonusMultiplier,
    globalDamageMultiplier, combatOutgoingMultiplier, outgoingSkillMultiplier,
    actorExchangeMultiplier, targetExchangeMultiplier, targetTakenMultiplier,
    postGlobalTargetMultiplier, targetGuardMultiplier, retaliationTokenMultiplier,
    attackerTakenMultiplier, retaliationPostGlobalMultiplier, armorPenetration,
    targetShield, attackerShield
  });
  if (typeof targetShieldPierce !== 'boolean' || typeof attackerShieldPierce !== 'boolean') {
    throw new TypeError('targetShieldPierce and attackerShieldPierce must be booleans');
  }
  const afterSkill = targetBase * skillMultiplier + skillExtraDamage;
  const afterBar = afterSkill * barMultiplier;
  // Captures expose the combat status lane and passive/equipment outgoing
  // contribution separately, then add their rate deltas around neutral 1.0.
  // E.g. 0.90 status + 1.0875 passive contribution = 0.9875 total.
  const afterOutgoing = afterBar * ((outgoingMultiplier - 1) + combatOutgoingMultiplier) * outgoingSkillMultiplier;
  const afterPowerSlash = afterOutgoing * powerSlashMultiplier;
  const afterTurnBonus = jsRound(afterPowerSlash * turnBonusMultiplier);
  const afterGlobal = jsRound(afterTurnBonus * globalDamageMultiplier);
  const afterExchangeBuff = jsRound(afterGlobal * actorExchangeMultiplier * targetExchangeMultiplier
    * targetTakenMultiplier * postGlobalTargetMultiplier * targetGuardMultiplier);
  const preCritTarget = afterExchangeBuff;

  // Retaliation has a captured intermediate rounding boundary after the
  // turn-bonus stage, then the global and actor-taken multipliers are applied.
  // Keeping this sequence matters for advanced skills with a retaliation
  // token multiplier: 2357 * 6 * 1.1 -> 15556, then * 0.5 * 0.989 -> 7692.
  // Combining the products into one final round incorrectly produces 7693.
  const retaliationAfterTurnBonus = jsRound(retalBase * (1 - clamp(armorPenetration, 0, 0.95))
    * retaliationTokenMultiplier * turnBonusMultiplier);
  const retaliationAfterGlobal = retaliationAfterTurnBonus * globalDamageMultiplier;
  const preCritRetaliation = jsRound(retaliationAfterGlobal
    * attackerTakenMultiplier * retaliationPostGlobalMultiplier);
  const targetBlocked = targetShieldPierce ? 0 : Math.min(Math.max(0, targetShield), preCritTarget);
  const retaliationBlocked = attackerShieldPierce ? 0 : Math.min(Math.max(0, attackerShield), preCritRetaliation);
  const result = {
    stages: { afterSkill, afterBar, afterOutgoing, afterPowerSlash, afterTurnBonus, afterGlobal, afterExchangeBuff, preCritTarget, retaliationAfterTurnBonus, retaliationAfterGlobal, preCritRetaliation },
    target: { damageBeforeShield: preCritTarget, blocked: targetBlocked, dealt: Math.max(0, preCritTarget - targetBlocked) },
    retaliation: { damageBeforeShield: preCritRetaliation, blocked: retaliationBlocked, dealt: Math.max(0, preCritRetaliation - retaliationBlocked) }
  };
  // Finite inputs can still overflow during multiplication. Never expose an
  // Infinity/NaN stage to the decision layer or the native transition.
  assertFiniteTree(result, 'damage');
  return result;
}

function resolveCrit(baseDamage, triggered, multiplier) {
  if (!Number.isFinite(baseDamage) || !Number.isFinite(multiplier) || multiplier < 0) throw new TypeError('Invalid crit inputs');
  if (typeof triggered !== 'boolean') throw new TypeError('triggered must be a boolean');
  const result = triggered ? jsRound(baseDamage * multiplier) : baseDamage;
  if (!Number.isFinite(result)) throw new RangeError('critical damage result must be finite');
  return result;
}

function assertFiniteTree(o, path = 'root') {
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'number' && !Number.isFinite(v)) throw new TypeError(`Non-finite value at ${path}.${k}`);
    if (v && typeof v === 'object') assertFiniteTree(v, `${path}.${k}`);
  }
}

module.exports = { EPS, clamp, jsRound, makeUnitProfile, effectivePenetration, armorChannels,
  clashScore, exchangeBase, barFactor, deterministicDamage, resolveCrit, assertFiniteTree };

