
'use strict';

// Veyra v4 deterministic arithmetic. No RNG, noise, class residual, or learned
// damage jitter belongs in this module. All transient multipliers are explicit inputs.
const EPS = 1e-9;
// Capture page-realm arithmetic intrinsics before the live decision path runs.
// Finite but poisoned replacements can silently change rankings/damage while
// still passing every NaN/Infinity check.
const MATH_MIN = Math.min;
const MATH_MAX = Math.max;
const MATH_FLOOR = Math.floor;
const FINITE_MATH_IS_FINITE = Number.isFinite;
const OBJECT_ENTRIES = Object.entries;
const clamp = (x, lo, hi) => MATH_MAX(lo, MATH_MIN(hi, x));
const jsRound = x => MATH_FLOOR(x + 0.5);
const n0 = x => x == null ? 0 : x;
const n1 = x => x == null ? 1 : x;

function requireFiniteMathNumber(value, label) {
  if (typeof value !== 'number' || !FINITE_MATH_IS_FINITE(value)) {
    throw new TypeError(`${label} must be a finite number`);
  }
  return value;
}

// The caller supplies a locally constructed array of [label, value] pairs.
// Use indexed reads rather than mutable Object.entries / array iterators:
// a page-replaced enumerator must not be able to turn a failed numeric
// preflight into an empty validation pass.
function assertFiniteMathInputs(values) {
  for (let index = 0; index < values.length; index += 1) {
    const entry = values[index];
    requireFiniteMathNumber(entry[1], entry[0]);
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
    if (n[k] !== undefined && (!FINITE_MATH_IS_FINITE(n[k]) || n[k] < 0)) {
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
  const core = MATH_MAX(0, n0(raw.core));
  const equipment = MATH_MAX(0, n0(raw.equipment));
  const pet = MATH_MAX(0, n0(raw.pet));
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
  if (unit.class === 'Berserker') factor *= 2 - clamp(n0(unit.hp) / MATH_MAX(1, n0(unit.maxHP)), 0, 1);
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
  assertFiniteMathInputs([
    ['targetBase', targetBase],
    ['retalBase', retalBase],
    ['skillMultiplier', skillMultiplier],
    ['skillExtraDamage', skillExtraDamage],
    ['barMultiplier', barMultiplier],
    ['outgoingMultiplier', outgoingMultiplier],
    ['powerSlashMultiplier', powerSlashMultiplier],
    ['turnBonusMultiplier', turnBonusMultiplier],
    ['globalDamageMultiplier', globalDamageMultiplier],
    ['combatOutgoingMultiplier', combatOutgoingMultiplier],
    ['outgoingSkillMultiplier', outgoingSkillMultiplier],
    ['actorExchangeMultiplier', actorExchangeMultiplier],
    ['targetExchangeMultiplier', targetExchangeMultiplier],
    ['targetTakenMultiplier', targetTakenMultiplier],
    ['postGlobalTargetMultiplier', postGlobalTargetMultiplier],
    ['targetGuardMultiplier', targetGuardMultiplier],
    ['retaliationTokenMultiplier', retaliationTokenMultiplier],
    ['attackerTakenMultiplier', attackerTakenMultiplier],
    ['retaliationPostGlobalMultiplier', retaliationPostGlobalMultiplier],
    ['armorPenetration', armorPenetration],
    ['targetShield', targetShield],
    ['attackerShield', attackerShield]
  ]);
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
  const targetBlocked = targetShieldPierce ? 0 : MATH_MIN(MATH_MAX(0, targetShield), preCritTarget);
  const retaliationBlocked = attackerShieldPierce ? 0 : MATH_MIN(MATH_MAX(0, attackerShield), preCritRetaliation);
  const targetDealt = MATH_MAX(0, preCritTarget - targetBlocked);
  const retaliationDealt = MATH_MAX(0, preCritRetaliation - retaliationBlocked);
  // Validate the known result shape directly. The generic assertFiniteTree()
  // helper uses Object.entries; this security boundary must not depend on a
  // mutable same-realm enumerator to decide which damage stages were checked.
  assertFiniteMathInputs([
    ['damage.stages.afterSkill', afterSkill],
    ['damage.stages.afterBar', afterBar],
    ['damage.stages.afterOutgoing', afterOutgoing],
    ['damage.stages.afterPowerSlash', afterPowerSlash],
    ['damage.stages.afterTurnBonus', afterTurnBonus],
    ['damage.stages.afterGlobal', afterGlobal],
    ['damage.stages.afterExchangeBuff', afterExchangeBuff],
    ['damage.stages.preCritTarget', preCritTarget],
    ['damage.stages.retaliationAfterTurnBonus', retaliationAfterTurnBonus],
    ['damage.stages.retaliationAfterGlobal', retaliationAfterGlobal],
    ['damage.stages.preCritRetaliation', preCritRetaliation],
    ['damage.target.damageBeforeShield', preCritTarget],
    ['damage.target.blocked', targetBlocked],
    ['damage.target.dealt', targetDealt],
    ['damage.retaliation.damageBeforeShield', preCritRetaliation],
    ['damage.retaliation.blocked', retaliationBlocked],
    ['damage.retaliation.dealt', retaliationDealt]
  ]);
  return {
    stages: { afterSkill, afterBar, afterOutgoing, afterPowerSlash, afterTurnBonus, afterGlobal, afterExchangeBuff, preCritTarget, retaliationAfterTurnBonus, retaliationAfterGlobal, preCritRetaliation },
    target: { damageBeforeShield: preCritTarget, blocked: targetBlocked, dealt: targetDealt },
    retaliation: { damageBeforeShield: preCritRetaliation, blocked: retaliationBlocked, dealt: retaliationDealt }
  };
}

function resolveCrit(baseDamage, triggered, multiplier) {
  if (!FINITE_MATH_IS_FINITE(baseDamage) || !FINITE_MATH_IS_FINITE(multiplier) || multiplier < 0) throw new TypeError('Invalid crit inputs');
  if (typeof triggered !== 'boolean') throw new TypeError('triggered must be a boolean');
  const result = triggered ? jsRound(baseDamage * multiplier) : baseDamage;
  if (!FINITE_MATH_IS_FINITE(result)) throw new RangeError('critical damage result must be finite');
  return result;
}

function assertFiniteTree(o, path = 'root') {
  const entries = OBJECT_ENTRIES(o);
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const key = entry[0];
    const value = entry[1];
    if (typeof value === 'number' && !FINITE_MATH_IS_FINITE(value)) {
      throw new TypeError(`Non-finite value at ${path}.${key}`);
    }
    if (value && typeof value === 'object') assertFiniteTree(value, `${path}.${key}`);
  }
}

module.exports = { EPS, clamp, jsRound, makeUnitProfile, effectivePenetration, armorChannels,
  clashScore, exchangeBase, barFactor, deterministicDamage, resolveCrit, assertFiniteTree };

