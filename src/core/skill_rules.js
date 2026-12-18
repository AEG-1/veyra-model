
'use strict';
const SKILL_BOOK_DATA = __require("data/skill_book.json");
const SKILL_RIDERS_DATA = __require("data/skill_riders.json");
const SKILL_COST_EVIDENCE_DATA = __require("data/skill_cost_reference_2026-11-06.json");
let CACHE, RIDERS, COST_EVIDENCE;

// These JSON files are canonical rules/evidence inputs shared across the
// engine. Returning the cached mutable object lets any caller silently alter
// future getSkill(), cost-validation, or bar-rule results. Freeze every nested
// object/array once at load time; consumers that need an editable catalog can
// take structuredClone(skillBook()).
function deepFreeze(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  const children = Object.values(value);
  for (let childIndex = 0; childIndex < children.length; childIndex += 1) {
    deepFreeze(children[childIndex], seen);
  }
  return Object.freeze(value);
}

function skillBook() {
  if (!CACHE) CACHE = deepFreeze(JSON.parse(JSON.stringify(SKILL_BOOK_DATA)));
  return CACHE;
}
function riderBook() {
  if (!RIDERS) RIDERS = deepFreeze(JSON.parse(JSON.stringify(SKILL_RIDERS_DATA)));
  return RIDERS;
}
function skillCostEvidence() {
  if (!COST_EVIDENCE) COST_EVIDENCE = deepFreeze(JSON.parse(JSON.stringify(SKILL_COST_EVIDENCE_DATA)));
  return COST_EVIDENCE;
}
function familyName(fam) { return fam === 'def' ? 'def' : fam === 'mk' ? 'mk' : 'std'; }
function getSkill(name, overrides = {}) {
  const row = skillBook().skills[name];
  if (!row) return { name, family: 'std', exchangeMultiplier: 1, retaliationMultiplier: 1, kind: 'atk', ...overrides };
  const isPowerSlash = name === 'Power Slash';
  const riders = riderBook().skills[name] || {};
  return {
    name, family: familyName(row.fam), exchangeMultiplier: isPowerSlash ? 1 : (row.mult ?? 1),
    powerSlashMultiplier: isPowerSlash ? 12 : 1,
    retaliationMultiplier: row.retal ?? 1, kind: row.kind || 'atk', cost: row.cost ?? 0,
    ultimate: !!row.ult, extra: row.extra ?? 0, healRate: row.rate ?? null,
    costEvidence: skillCostEvidence().skills[name] || null,
    riders, noBarBonus: !!riders.noBarBonus, pierce: !!riders.pierce, fullBarMultiplier: riders.fullBarMultiplier || 1,
    ...overrides
  };
}
function classesForSkill(name) {
  const kits = skillBook().kits || {};
  const classNames = Object.keys(kits);
  const result = [];
  for (let classIndex = 0; classIndex < classNames.length; classIndex += 1) {
    const className = classNames[classIndex];
    const skills = kits[className];
    if (!Array.isArray(skills)) continue;
    for (let skillIndex = 0; skillIndex < skills.length; skillIndex += 1) {
      if (skills[skillIndex] === name) {
        result[result.length] = className;
        break;
      }
    }
  }
  return result;
}
function barRules() { const b = skillBook(); return { barBonus: b.barBonus || {}, barBonusDef: b.barBonusDef || {} }; }
module.exports = { skillBook, riderBook, skillCostEvidence, getSkill, classesForSkill, barRules };

