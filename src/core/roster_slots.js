
'use strict';

/**
 * Normalize an undersized/uneven party into the same ten initiative positions
 * as the standard 5v5 model. Vacant positions are explicit inert records with
 * zero HP, but are marked separately from real defeated combatants so they
 * can never become Revive targets or receive actions/effects.
 */
const VACANT_SLOT_PREFIX = '__veyra_vacant_slot__';
const SLOT_MODEL_SCHEMA = 'veyra.fixed-five-slot-combat-model.v1';

function vacantSlotId(side, position) {
  return `${VACANT_SLOT_PREFIX}:${side}:${position}`;
}

function createVacantSlot(side, position) {
  if (!['ally', 'enemy'].includes(side)) throw new TypeError('vacant slot side must be ally or enemy');
  if (!Number.isInteger(position) || position < 1 || position > 5) {
    throw new RangeError('vacant slot position must be an integer from 1 through 5');
  }
  return {
    id: vacantSlotId(side, position), side, position, slotVacant: true,
    class: 'Warrior', maxHP: 1, hp: 0, alive: false, shield: 0, resource: 0, resourceMax: 100,
    attackCore: 0, attackEquipment: 0, petAttackContribution: 0,
    defenseCore: 0, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0,
    critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance: 0,
    poisonTurns: 0, bleedStacks: 0, bleedTurns: 0, burnTurns: 0, stunTurns: 0,
    dotOwnerStartTicksApplied: false, burnDamagePenaltyActive: false, burnActionPending: false,
    effects: [], frostfireEffects: [], targetMarks: [],
    tokens: 0, tokensMax: 1,
    meteorQueue: [], chaosMarks: 0, chaosRecoveryTurns: 0, chaosRecoveryChains: [], chaosRecoveryRate: 0,
    witchHuntEnabled: false, witchMarks: 0, blackSkyRainQueue: [], miracleThreadHealCut: 0,
    oathShieldCooldown: 0, manaShieldTurns: 0, reviveShieldAmount: 0, reviveShieldTurns: 0,
    oathShieldLayer: null, manaShieldLayer: null, divineBarrierLayer: null,
    runicMomentumLayer: null, runeboundSlashLayer: null, coGrantShieldBundle: null,
    radiantGuardShieldLayer: null, sacredOathShieldLayer: null, radiantGuardSacredOathBundle: null,
    partyArmorPenTurns: 0, partyArmorPenBuff: 0, armorPenBuff: 0,
    partyArmorPenSkipNextOwnerEnd: false, partyArmorPenApplierId: null,
    aegisProtections: [], miracleThreadUsed: false
  };
}

function buildFiveSlotCombatModel(combatants, {
  sideOrder = ['ally', 'enemy'],
  positionField = 'position'
} = {}) {
  if (!Array.isArray(combatants) || combatants.length < 2 || combatants.length > 10) {
    throw new TypeError('combatants must contain between 2 and 10 real combatants');
  }
  if (!Array.isArray(sideOrder) || sideOrder.length !== 2
      || new Set(sideOrder.map(String)).size !== 2
      || sideOrder.some(side => !['ally', 'enemy'].includes(String(side)))) {
    throw new TypeError("sideOrder must contain ally and enemy exactly once");
  }
  if (typeof positionField !== 'string' || !positionField.trim()) {
    throw new TypeError('positionField must be a nonempty field name');
  }

  const ids = new Set();
  const bySideAndPosition = new Map(sideOrder.map(side => [String(side), new Map()]));
  const counts = new Map(sideOrder.map(side => [String(side), 0]));
  for (let index = 0; index < combatants.length; index += 1) {
    const unit = combatants[index];
    if (!unit || typeof unit !== 'object' || Array.isArray(unit) || unit.id == null) {
      throw new TypeError(`combatants[${index}] requires an object with an ID`);
    }
    const id = String(unit.id);
    if (!id.trim() || ids.has(id)) throw new TypeError(`combatants contains an empty or duplicate ID ${id}`);
    if (id.startsWith(`${VACANT_SLOT_PREFIX}:`)) throw new TypeError(`real combatant ID ${id} uses the reserved vacant-slot namespace`);
    ids.add(id);
    if (unit.slotVacant === true) throw new TypeError('buildFiveSlotCombatModel accepts real combatants only; do not re-normalize a padded roster');
    const side = String(unit.side ?? '');
    if (!bySideAndPosition.has(side)) throw new TypeError(`combatants[${index}].side must be ally or enemy`);
    const rawPosition = unit[positionField];
    if (rawPosition == null || String(rawPosition).trim() === '' || !Number.isFinite(Number(rawPosition))) {
      throw new TypeError(`combatant ${id} requires explicit numeric ${positionField}; roster order is not silently substituted`);
    }
    const position = Number(rawPosition);
    if (!Number.isInteger(position) || position < 1 || position > 5) {
      throw new RangeError(`combatant ${id} ${positionField} must be an integer from 1 through 5`);
    }
    const sideSlots = bySideAndPosition.get(side);
    if (sideSlots.has(position)) throw new TypeError(`side ${side} has duplicate position ${position}`);
    const normalized = structuredClone(unit);
    normalized.position = position;
    delete normalized.slotVacant;
    sideSlots.set(position, normalized);
    counts.set(side, counts.get(side) + 1);
  }
  for (const side of sideOrder) {
    if (counts.get(String(side)) < 1) throw new TypeError(`side ${side} must contain at least one real combatant`);
    if (counts.get(String(side)) > 5) throw new RangeError(`side ${side} cannot exceed five real combatants`);
  }

  const roster = [];
  const initiativeOrder = [];
  const vacantSlots = [];
  for (let position = 1; position <= 5; position += 1) {
    for (const rawSide of sideOrder) {
      const side = String(rawSide);
      const unit = bySideAndPosition.get(side).get(position);
      if (unit) {
        roster.push(unit);
        initiativeOrder.push(String(unit.id));
      } else {
        const vacant = createVacantSlot(side, position);
        roster.push(vacant);
        initiativeOrder.push(vacant.id);
        vacantSlots.push({ id: vacant.id, side, position });
      }
    }
  }

  return {
    schema: SLOT_MODEL_SCHEMA,
    sideOrder: sideOrder.map(String),
    slotCountPerSide: 5,
    realCombatantCount: combatants.length,
    vacantSlotCount: vacantSlots.length,
    roster,
    initiativeOrder,
    vacantSlots,
    vacantSlotIds: vacantSlots.map(slot => slot.id)
  };
}

function isVacantSlot(unit) {
  return !!unit && unit.slotVacant === true;
}

module.exports = {
  VACANT_SLOT_PREFIX,
  SLOT_MODEL_SCHEMA,
  vacantSlotId,
  createVacantSlot,
  buildFiveSlotCombatModel,
  isVacantSlot
};

