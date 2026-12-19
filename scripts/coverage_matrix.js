'use strict';
// Coverage probe: for every class in the skill book, and for each skill in its kit
// (plus the full kit), run small seat-swapped mirror self-play and report whether
// the simulator completes matches or blocks, and why. In 5v5 it tries each
// class's advanced-resource name(s) at resource 0 and 100 and keeps the best.
// Usage: node scripts/coverage_matrix.js [--mode 1v1|5v5] [--roots N] [--json FILE]
// (5v5 takes ~5 minutes; run `npm run build:refresh` first.)
const fs = require('node:fs');
const path = require('node:path');
global.nativeRequire = require; global.__nativeRequire = require;
global.__require = id => require(path.resolve(__dirname, '..', id));
const ROOT = path.resolve(__dirname, '..');
const api = require(path.join(ROOT, 'dist/veyra-headless-runtime-r508.cjs'));
const Learning = require(path.join(ROOT, 'training/pipeline/engine_selfplay_learning.js'));
const SelfPlay = require(path.join(ROOT, 'training/pipeline/engine_selfplay_runner.js'));
const { createR173LegalActionsProvider } = require(path.join(ROOT, 'scripts/candidate_coverage_bridge.js'));
const book = require(path.join(ROOT, 'data/skill_book.json'));

const args = process.argv.slice(2);
const roots = Number(args[args.indexOf('--roots') + 1]) || 4;
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const MODE = (args.includes('--mode') ? args[args.indexOf('--mode') + 1] : '1v1');
const N = MODE === '5v5' ? 5 : 1;
const RES = {
  Archer: ['Focus'], Assassin: ['Speed Energy'], Berserker: ['Rage'], Cleric: ['Grace'],
  'Grand Mage': ['Arcane Charge'], Hunter: ['Focus', 'Speed Energy'], Inquisitor: ['Zeal'],
  Mage: ['Arcane Charge'], 'Magic Knight': ['Runic Energy'], Paladin: ['Oath'],
  Saint: ['Grace'], Warrior: ['Rage', 'Oath']
};

function make(cls, id, side, hp, atk, position, resName, resVal) {
  return api.effects.makeCombatant({
    id, side, class: cls, position, hp, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
    advancedResourceName: resName, resource: resVal, resourceMax: 100,
    armorPenBuff: 0, critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance: 0, attackCore: atk, attackEquipment: 0,
    petAttackContribution: 0, defenseCore: 35, defenseEquipment: 0, petDefenseContribution: 0,
    petDefenseRaw: 0, stunTurns: 0, poisonTurns: 0, oathShieldCooldown: 0, miracleThreadHealCut: 0
  });
}
function rnd(seed) { let t = (seed + 0x6D2B79F5) >>> 0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
function policy(id) {
  return Object.freeze({ id, version: '1.0.0',
    configSha256: Learning.digest({ id, v: 1 }),
    selectAction(input) { return input.candidates[0].handle; } });
}

function probe(cls, skills, resName, resVal) {
  const offline = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
  const fp = SelfPlay.resolveRegisteredRolloutFeatureProvider('veyra-public-state-win-features');
  const scenarios = []; const bindings = Object.create(null);
  for (let i = 0; i < roots; i++) {
    const sid = `cov-${cls.replace(/\W/g, '')}-${i}`; const seed = 91000 + i;
    const cluster = Learning.digest({ sid, seed });
    const units = [];
    for (const side of ['ally', 'enemy']) for (let pos = 1; pos <= N; pos++) {
      const r1 = rnd(seed + pos * 3 + (side === 'ally' ? 0 : 101)), r2 = rnd(seed + pos * 5 + (side === 'ally' ? 17 : 211));
      const hp = side === 'ally' ? 55 + Math.floor(r1 * 46) : 40 + Math.floor(r1 * 71);
      units.push(make(cls, `${side}-x${pos}`, side, hp, 300 + Math.floor(r2 * 201), pos, resName, resVal));
    }
    const manifests = units.map(u => offline.actorLoadoutManifestFactory({
      actorId: u.id, className: cls, side: u.side, mode: MODE, scenarioId: sid,
      initialStateCluster: cluster, seed, skillNames: skills, assumption: 'coverage probe' }));
    const order = []; for (let pos = 1; pos <= N; pos++) order.push(`ally-x${pos}`, `enemy-x${pos}`);
    bindings[sid] = { scenarioId: sid, initialStateCluster: cluster, seed, mode: MODE,
      sideOrder: ['ally', 'enemy'], initialCycleEligibleActorIds: order, positionField: 'position', offlineActorLoadoutManifests: manifests };
    scenarios.push({ scenarioId: sid, sourceMatchId: 'synthetic-only:' + sid, sourceMatchStartedAtMs: 1e6 + i * 1000,
      sourceMatchFinalAtMs: 1e6 + i * 1000 + 100, scenarioStartedAtMs: 1e6 + i * 1000 + 10, randomSeed: seed,
      initialStateCluster: cluster, initialActorId: 'ally-x1', initiativeOrder: order, syntheticOnly: true, initialState: units });
  }
  const lap = createR173LegalActionsProvider({ runtimeApi: api, offlineProvider: offline, scenarioBindings: bindings });
  const A = policy('cov-a'), B = policy('cov-b');
  try {
    const t = SelfPlay.runSelfPlayTournament({ scenarios, policies: { A, B }, legalActionsProvider: lap,
      legalActionProviderId: offline.providerId, legalActionProviderConfigHash: offline.providerConfigSha256,
      rolloutFeatureProvider: fp.provider,
      rolloutFeatureProviderIdentity: { schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
        id: fp.id, version: fp.version, configSha256: fp.configSha256, sourceSha256: fp.sourceSha256 },
      maxPlies: 80, maxPairs: scenarios.length });
    const key = `${A.id}@${A.version}:${A.configSha256}`;
    const r = t.rolloutsByPolicy[key] || [];
    const reasons = {};
    for (const b of t.blockedMatches) { const k = String(b.code || b.reason || b.error || JSON.stringify(b)).slice(0, 110); reasons[k] = (reasons[k] || 0) + 1; }
    return { ok: true, pairs: t.pairs.length, rollouts: r.length, decisive: r.filter(x => x.outcome === 'ally' || x.outcome === 'enemy').length,
      blocked: t.blockedMatches.length, reasons };
  } catch (err) {
    return { ok: false, error: String(err.code || '') + ' ' + String(err.message).slice(0, 160) };
  }
}

function best(cls, skills) {
  let out = null;
  for (const rn of RES[cls]) for (const rv of [0, 100]) {
    const r = probe(cls, skills, rn, rv); r.resource = `${rn}=${rv}`;
    if (!out || (r.ok && (!out.ok || r.rollouts > out.rollouts))) out = r;
  }
  return out;
}
const rows = [];
for (const [cls, kit] of Object.entries(book.kits)) {
  const cells = { class: cls, full: best(cls, kit), skills: {} };
  for (const s of kit) cells.skills[s] = best(cls, [s]);
  rows.push(cells);
  const okSkills = Object.values(cells.skills).filter(c => c.ok && c.rollouts > 0).length;
  console.log(`${cls.padEnd(13)} full:${fmt(cells.full)}  skills playable ${okSkills}/${kit.length}`);
}
function fmt(c) { return c.ok ? `${c.rollouts}r/${c.blocked}b` : 'ERR'; }
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(rows, null, 2));
