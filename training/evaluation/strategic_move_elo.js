
'use strict';

// Strategic Move Elo is separate from player Elo and model/WPR Elo.
// A contestant is an immutable move-selection policy version, identified by
// policy ID + version + configuration hash, never a player or mutable project.
// Each rating event is a paired contest: the same verified source state and
// luck seed are played twice with the policy seats swapped.

const crypto = __nativeRequire("crypto");

const SHA256_RE = /^[a-f0-9]{64}$/i;
const FORBIDDEN_PLAYER_KEYS = new Set([
  'playerid', 'player_id', 'userid', 'user_id', 'accountid', 'account_id',
  'playerelo', 'player_elo', 'participantid', 'participant_id', 'participantrating', 'participant_rating',
  'participantelo', 'participant_elo', 'historicalplayerelo', 'playerwinrate', 'player_win_rate',
  'historicalwinrate', 'historical_win_rate', 'lifetimewinrate', 'lifetime_win_rate'
]);

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key])]));
}

function canonicalJson(value) {
  return JSON.stringify(canonicalize(value));
}

function sha256(value) {
  return crypto.createHash('sha256').update(typeof value === 'string' ? value : canonicalJson(value)).digest('hex');
}

function requiredId(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${name} must be a non-empty string`);
  return value.trim();
}

function requireDigest(value, name) {
  if (typeof value !== 'string' || !SHA256_RE.test(value)) throw new TypeError(`${name} must be a 64-character SHA-256 digest`);
  return value.toLowerCase();
}

function scanForPlayerFields(value, path = '$') {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => scanForPlayerFields(entry, `${path}[${index}]`));
    return;
  }
  if (!isObject(value)) return;
  for (const [key, entry] of Object.entries(value)) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (FORBIDDEN_PLAYER_KEYS.has(normalized) || /^(player|user|account|participant)(id|elo|rating|winrate)$/i.test(key)) {
      throw new TypeError(`player-derived field is forbidden in Strategic Move Elo input: ${path}.${key}`);
    }
    scanForPlayerFields(entry, `${path}.${key}`);
  }
}

function validateDivision(division) {
  if (!isObject(division)) throw new TypeError('division must be an object');
  const mode = requiredId(division.mode, 'division.mode');
  const classMatchup = requiredId(division.classMatchup, 'division.classMatchup');
  const buildBracket = requiredId(division.buildBracket, 'division.buildBracket');
  const luckRegime = requiredId(division.luckRegime, 'division.luckRegime');
  return { mode, classMatchup, buildBracket, luckRegime };
}

// A caller-supplied status string is not source admission. Only match records
// embedded in this independently reviewed registry may enter Strategic Move
// Elo. The R371 historical-capture cohort is intentionally absent: its
// integrity admission explicitly denies strategic-Elo eligibility. Populate
// this registry only from a completed live-source qualification receipt.
const QUALIFIED_SOURCE_ADMISSION_REGISTRY = Object.freeze({});

function validateSource(source) {
  if (!isObject(source)) throw new TypeError('source evidence is required');
  if (source.status !== 'verified_source') throw new TypeError('only verified source-backed scenarios may enter a rated tournament');
  const normalized = {
    status: 'verified_source',
    sourceMatchId: requiredId(String(source.sourceMatchId ?? ''), 'source.sourceMatchId'),
    sourceArchiveSha256: requireDigest(source.sourceArchiveSha256, 'source.sourceArchiveSha256'),
    initialStateSha256: requireDigest(source.initialStateSha256, 'source.initialStateSha256'),
    rosterSha256: requireDigest(source.rosterSha256, 'source.rosterSha256'),
    sourceManifestSha256: requireDigest(source.sourceManifestSha256, 'source.sourceManifestSha256'),
    admissionReceiptSha256: requireDigest(source.admissionReceiptSha256, 'source.admissionReceiptSha256')
  };
  const admitted = QUALIFIED_SOURCE_ADMISSION_REGISTRY[normalized.sourceMatchId];
  if (!admitted) throw new TypeError('sourceMatchId has no independently qualified real-match admission receipt');
  for (const key of ['sourceArchiveSha256', 'initialStateSha256', 'rosterSha256', 'sourceManifestSha256', 'admissionReceiptSha256']) {
    if (normalized[key] !== admitted[key]) throw new TypeError(`source.${key} differs from the independently qualified admission registry`);
  }
  return normalized;
}

function normalizePolicy(policy) {
  if (!isObject(policy)) throw new TypeError('each policy must be an object');
  const normalized = {
    policyId: requiredId(policy.policyId, 'policy.policyId'),
    policyVersion: requiredId(policy.policyVersion, 'policy.policyVersion'),
    configSha256: requireDigest(policy.configSha256, 'policy.configSha256')
  };
  normalized.policyKey = sha256(normalized);
  return normalized;
}

function normalizeSeed(seed) {
  if ((typeof seed !== 'string' && typeof seed !== 'number') || String(seed).trim() === '') {
    throw new TypeError('luck seed must be a non-empty string or finite number');
  }
  if (typeof seed === 'number' && !Number.isFinite(seed)) throw new TypeError('numeric luck seed must be finite');
  return seed;
}

function policySort(a, b) {
  return a.policyKey.localeCompare(b.policyKey);
}

/**
 * Build a complete round-robin schedule of paired contests.
 * Every frozen policy-version pair sees each exact source state and luck seed
 * twice, with the policy seats reversed. This is a schedule builder only: it
 * neither runs the simulator nor verifies source manifests itself.
 */
function buildBalancedTournamentSchedule({ tournamentId, simulatorVersion, policies, scenarios, luckSeeds } = {}) {
  scanForPlayerFields({ tournamentId, simulatorVersion, policies, scenarios, luckSeeds });
  const tournament = requiredId(tournamentId, 'tournamentId');
  const simulator = requiredId(simulatorVersion, 'simulatorVersion');
  if (!Array.isArray(policies) || policies.length < 2) throw new TypeError('at least two policy contestants are required');
  if (!Array.isArray(scenarios) || scenarios.length < 1) throw new TypeError('at least one verified source scenario is required');
  if (!Array.isArray(luckSeeds) || luckSeeds.length < 1) throw new TypeError('at least one paired luck seed is required');

  const normalizedPolicies = policies.map(normalizePolicy).sort(policySort);
  const policyKeys = new Set();
  for (const policy of normalizedPolicies) {
    if (policyKeys.has(policy.policyKey)) throw new TypeError(`duplicate frozen policy version: ${policy.policyId}@${policy.policyVersion}`);
    policyKeys.add(policy.policyKey);
  }

  const normalizedScenarios = scenarios.map(scenario => {
    if (!isObject(scenario)) throw new TypeError('scenario must be an object');
    const scenarioId = requiredId(scenario.scenarioId, 'scenario.scenarioId');
    const division = validateDivision(scenario.division);
    const source = validateSource(scenario.source);
    return { scenarioId, division, divisionId: sha256(division), source };
  }).sort((a, b) => a.scenarioId.localeCompare(b.scenarioId));
  const scenarioIds = new Set();
  for (const scenario of normalizedScenarios) {
    if (scenarioIds.has(scenario.scenarioId)) throw new TypeError(`duplicate scenarioId: ${scenario.scenarioId}`);
    scenarioIds.add(scenario.scenarioId);
  }

  const seeds = luckSeeds.map(normalizeSeed).sort((a, b) => String(a).localeCompare(String(b)));
  if (new Set(seeds.map(String)).size !== seeds.length) throw new TypeError('luckSeeds must be unique by string value');

  const pairedContests = [];
  for (let i = 0; i < normalizedPolicies.length; i += 1) {
    for (let j = i + 1; j < normalizedPolicies.length; j += 1) {
      const policyA = normalizedPolicies[i];
      const policyB = normalizedPolicies[j];
      for (const scenario of normalizedScenarios) {
        for (const luckSeed of seeds) {
          const identity = {
            tournamentId: tournament,
            simulatorVersion: simulator,
            policyA,
            policyB,
            scenarioId: scenario.scenarioId,
            divisionId: scenario.divisionId,
            luckSeed,
            sourceMatchId: scenario.source.sourceMatchId,
            sourceArchiveSha256: scenario.source.sourceArchiveSha256,
            initialStateSha256: scenario.source.initialStateSha256,
            rosterSha256: scenario.source.rosterSha256,
            sourceManifestSha256: scenario.source.sourceManifestSha256
          };
          const pairId = sha256(identity);
          const makeGame = (policyASeat, policyBSeat) => ({
            gameId: sha256({ pairId, policyASeat }),
            policyAKey: policyA.policyKey,
            policyBKey: policyB.policyKey,
            policyAId: policyA.policyId,
            policyAVersion: policyA.policyVersion,
            policyAConfigSha256: policyA.configSha256,
            policyBId: policyB.policyId,
            policyBVersion: policyB.policyVersion,
            policyBConfigSha256: policyB.configSha256,
            simulatorVersion: simulator,
            policyASeat,
            policyBSeat
          });
          pairedContests.push({
            pairId,
            tournamentId: tournament,
            simulatorVersion: simulator,
            policyA,
            policyB,
            scenarioId: scenario.scenarioId,
            division: scenario.division,
            divisionId: scenario.divisionId,
            luckSeed,
            source: scenario.source,
            games: [makeGame('ally', 'enemy'), makeGame('enemy', 'ally')]
          });
        }
      }
    }
  }

  return {
    schemaVersion: '1.0.0',
    ratingSystem: 'strategic_move_policy_elo',
    tournamentId: tournament,
    simulatorVersion: simulator,
    contestantType: 'move_selection_policy_version',
    participantRatingsUsed: false,
    publicationStatus: 'internal_provisional_only',
    policies: normalizedPolicies,
    pairedContestCount: pairedContests.length,
    gameCount: pairedContests.length * 2,
    pairedContests
  };
}

function winnerScore(winnerPolicyKey, policyAKey, policyBKey) {
  if (winnerPolicyKey === null) return 0.5;
  if (winnerPolicyKey === policyAKey) return 1;
  if (winnerPolicyKey === policyBKey) return 0;
  throw new TypeError('winnerPolicyKey must identify frozen policyA, frozen policyB, or null for a draw');
}

class StrategicMoveEloBoard {
  constructor({ initialRating = 1500, kFactor = 24 } = {}) {
    if (!Number.isFinite(initialRating) || !Number.isFinite(kFactor) || kFactor <= 0) {
      throw new TypeError('initialRating and positive kFactor must be finite');
    }
    this.initialRating = initialRating;
    this.kFactor = kFactor;
    this.ratings = new Map(); // divisionId -> Map(policyKey -> rating)
    this.pairedGames = new Map(); // divisionId -> Map(policyKey -> paired contest count)
    this.policyDescriptors = new Map(); // policyKey -> immutable policy ID/version/config
    this.processed = new Set();
    this.history = [];
  }

  _map(root, divisionId) {
    if (!root.has(divisionId)) root.set(divisionId, new Map());
    return root.get(divisionId);
  }

  getRating(divisionId, policy) {
    requiredId(divisionId, 'divisionId');
    const normalized = typeof policy === 'string'
      ? { policyKey: requireDigest(policy, 'policyKey') }
      : normalizePolicy(policy);
    const map = this._map(this.ratings, divisionId);
    return map.has(normalized.policyKey) ? map.get(normalized.policyKey) : this.initialRating;
  }

  recordPairedContest(contest, results) {
    scanForPlayerFields({ contest, results });
    if (!isObject(contest)) throw new TypeError('paired contest is required');
    if (!Array.isArray(results) || results.length !== 2) throw new TypeError('exactly two seat-swapped terminal results are required');
    const tournamentId = requiredId(contest.tournamentId, 'contest.tournamentId');
    const pairId = requireDigest(contest.pairId, 'contest.pairId');
    const divisionId = requireDigest(contest.divisionId, 'contest.divisionId');
    const policyA = normalizePolicy(contest.policyA);
    const policyB = normalizePolicy(contest.policyB);
    if (policyA.policyKey === policyB.policyKey) throw new TypeError('paired policies must be distinct frozen versions');
    const simulatorVersion = requiredId(contest.simulatorVersion, 'contest.simulatorVersion');
    const source = validateSource(contest.source);
    const scenarioId = requiredId(contest.scenarioId, 'contest.scenarioId');
    const luckSeed = normalizeSeed(contest.luckSeed);
    const division = validateDivision(contest.division);
    if (sha256(division) !== divisionId) throw new TypeError('divisionId does not match the declared class/build/mode/luck division');
    const expectedPairId = sha256({
      tournamentId, simulatorVersion, policyA, policyB, scenarioId, divisionId, luckSeed,
      sourceMatchId: source.sourceMatchId, sourceArchiveSha256: source.sourceArchiveSha256,
      initialStateSha256: source.initialStateSha256, rosterSha256: source.rosterSha256,
      sourceManifestSha256: source.sourceManifestSha256
    });
    if (expectedPairId !== pairId) throw new TypeError('pairId does not match the canonical paired-contest identity');

    if (!Array.isArray(contest.games) || contest.games.length !== 2) throw new TypeError('contest schedule must contain two seat-swapped games');
    const expectedSeats = [
      { policyASeat: 'ally', policyBSeat: 'enemy' },
      { policyASeat: 'enemy', policyBSeat: 'ally' }
    ];
    const seenGameIds = new Set();
    const scores = [];
    for (let i = 0; i < 2; i += 1) {
      const scheduled = contest.games[i];
      const result = results[i];
      if (!isObject(scheduled) || !isObject(result)) throw new TypeError('each schedule and result row must be an object');
      const expectedGameId = sha256({ pairId, policyASeat: expectedSeats[i].policyASeat });
      if (scheduled.gameId !== expectedGameId || result.gameId !== scheduled.gameId) throw new TypeError('result gameId does not match canonical paired schedule order');
      if (scheduled.policyAKey !== policyA.policyKey || scheduled.policyBKey !== policyB.policyKey ||
          scheduled.policyAId !== policyA.policyId || scheduled.policyAVersion !== policyA.policyVersion || scheduled.policyAConfigSha256 !== policyA.configSha256 ||
          scheduled.policyBId !== policyB.policyId || scheduled.policyBVersion !== policyB.policyVersion || scheduled.policyBConfigSha256 !== policyB.configSha256) {
        throw new TypeError('scheduled frozen policy identity/version/configuration differs from contest');
      }
      if (result.policyAKey !== policyA.policyKey || result.policyBKey !== policyB.policyKey ||
          result.policyAId !== policyA.policyId || result.policyAVersion !== policyA.policyVersion || result.policyAConfigSha256 !== policyA.configSha256 ||
          result.policyBId !== policyB.policyId || result.policyBVersion !== policyB.policyVersion || result.policyBConfigSha256 !== policyB.configSha256) {
        throw new TypeError('result frozen policy identity/version/configuration differs from schedule');
      }
      if (scheduled.simulatorVersion !== simulatorVersion || result.simulatorVersion !== simulatorVersion) {
        throw new TypeError('result simulatorVersion differs from the schedule');
      }
      if (seenGameIds.has(result.gameId)) throw new TypeError('duplicate gameId in paired result');
      seenGameIds.add(result.gameId);
      if (scheduled.policyASeat !== expectedSeats[i].policyASeat || scheduled.policyBSeat !== expectedSeats[i].policyBSeat ||
          result.policyASeat !== scheduled.policyASeat || result.policyBSeat !== scheduled.policyBSeat) {
        throw new TypeError('paired games and results must swap policy seats exactly once');
      }
      if (result.terminal !== true) throw new TypeError('only terminal full-match outcomes may update Strategic Move Elo');
      if (result.tournamentId !== tournamentId || result.pairId !== pairId || result.scenarioId !== scenarioId || result.divisionId !== divisionId) {
        throw new TypeError('result tournament/pair/scenario/division identity mismatch');
      }
      if (String(result.luckSeed) !== String(luckSeed)) throw new TypeError('paired game luck seed mismatch');
      if (result.initialStateSha256 !== source.initialStateSha256) throw new TypeError('paired game initial-state hash mismatch');
      if (result.sourceMatchId !== source.sourceMatchId || result.sourceArchiveSha256 !== source.sourceArchiveSha256 ||
          result.rosterSha256 !== source.rosterSha256 || result.sourceManifestSha256 !== source.sourceManifestSha256) {
        throw new TypeError('paired game source provenance mismatch');
      }
      requireDigest(result.terminalStateSha256, 'result.terminalStateSha256');
      scores.push(winnerScore(result.winnerPolicyKey, policyA.policyKey, policyB.policyKey));
    }

    const eventKey = `${tournamentId}::${pairId}`;
    if (this.processed.has(eventKey)) return { status: 'duplicate_paired_contest_ignored', tournamentId, pairId };

    const pairedScoreA = (scores[0] + scores[1]) / 2;
    const ratingMap = this._map(this.ratings, divisionId);
    const gamesMap = this._map(this.pairedGames, divisionId);
    const ratingA = ratingMap.has(policyA.policyKey) ? ratingMap.get(policyA.policyKey) : this.initialRating;
    const ratingB = ratingMap.has(policyB.policyKey) ? ratingMap.get(policyB.policyKey) : this.initialRating;
    const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
    const deltaA = this.kFactor * (pairedScoreA - expectedA);
    const deltaB = -deltaA;
    ratingMap.set(policyA.policyKey, ratingA + deltaA);
    ratingMap.set(policyB.policyKey, ratingB + deltaB);
    gamesMap.set(policyA.policyKey, (gamesMap.get(policyA.policyKey) || 0) + 1);
    gamesMap.set(policyB.policyKey, (gamesMap.get(policyB.policyKey) || 0) + 1);
    this.policyDescriptors.set(policyA.policyKey, policyA);
    this.policyDescriptors.set(policyB.policyKey, policyB);
    this.processed.add(eventKey);

    const record = {
      status: 'updated_provisional',
      ratingTrack: 'strategic_move_policy',
      publicationStatus: 'internal_provisional_only',
      contestantType: 'move_selection_policy_version',
      tournamentId, pairId, scenarioId, divisionId, luckSeed,
      policyA,
      policyB,
      gameScoresA: scores,
      pairedScoreA,
      expectedA,
      deltaA,
      deltaB,
      ratingA: ratingA + deltaA,
      ratingB: ratingB + deltaB,
      sourceMatchId: source.sourceMatchId,
      sourceArchiveSha256: source.sourceArchiveSha256,
      sourceInitialStateSha256: source.initialStateSha256,
      sourceRosterSha256: source.rosterSha256,
      sourceManifestSha256: source.sourceManifestSha256
    };
    this.history.push(record);
    return record;
  }

  leaderboard(divisionId) {
    requiredId(divisionId, 'divisionId');
    const ratings = this._map(this.ratings, divisionId);
    const counts = this._map(this.pairedGames, divisionId);
    const entries = [...ratings.entries()]
      .map(([policyKey, rating]) => ({
        ...this.policyDescriptors.get(policyKey),
        rating,
        pairedContests: counts.get(policyKey) || 0,
        publicationStatus: 'internal_provisional_only',
        rankingEligible: false
      }))
      .sort((a, b) => b.rating - a.rating || b.pairedContests - a.pairedContests || a.policyKey.localeCompare(b.policyKey));
    return {
      ratingTrack: 'strategic_move_policy',
      divisionId,
      publicationStatus: 'internal_provisional_only',
      rankingEligible: false,
      publicationGate: 'No minimum sample-size, uncertainty, simulator-validation or M4/M5 acceptance threshold is configured; do not publish rankings.',
      entries
    };
  }

  snapshot() {
    const serialize = root => Object.fromEntries([...root.entries()].map(([divisionId, map]) => [divisionId, Object.fromEntries(map)]));
    return {
      schemaVersion: '1.0.0',
      ratingTrack: 'strategic_move_policy',
      publicationStatus: 'internal_provisional_only',
      initialRating: this.initialRating,
      kFactor: this.kFactor,
      ratings: serialize(this.ratings),
      pairedGames: serialize(this.pairedGames),
      policyDescriptors: Object.fromEntries(this.policyDescriptors),
      processed: [...this.processed].sort(),
      history: this.history.slice()
    };
  }

  static fromSnapshot(snapshot) {
    if (!isObject(snapshot) || snapshot.ratingTrack !== 'strategic_move_policy') throw new TypeError('not a Strategic Move Elo snapshot');
    if (snapshot.schemaVersion !== '1.0.0') throw new TypeError('unsupported Strategic Move Elo snapshot schemaVersion');
    if (snapshot.publicationStatus !== 'internal_provisional_only') throw new TypeError('snapshot publication status is not the supported provisional state');
    scanForPlayerFields(snapshot);
    if (!Array.isArray(snapshot.processed)) throw new TypeError('snapshot.processed must be an array');
    if (snapshot.processed.some(value => typeof value !== 'string' || !value.includes('::') || !value.trim())) {
      throw new TypeError('snapshot.processed entries must be non-empty paired-contest identity strings');
    }
    if (new Set(snapshot.processed).size !== snapshot.processed.length) throw new TypeError('snapshot.processed contains duplicate identities');
    if (!Array.isArray(snapshot.history)) throw new TypeError('snapshot.history must be an array');
    const board = new StrategicMoveEloBoard({ initialRating: snapshot.initialRating, kFactor: snapshot.kFactor });
    for (const [key, descriptor] of Object.entries(snapshot.policyDescriptors || {})) {
      const normalized = normalizePolicy(descriptor);
      if (normalized.policyKey !== key) throw new TypeError('snapshot policy descriptor does not match frozen policy key');
      board.policyDescriptors.set(key, normalized);
    }
    const restoreNumericMaps = (target, source, label, integer) => {
      for (const [divisionId, values] of Object.entries(source || {})) {
        requireDigest(divisionId, `${label} divisionId`);
        const map = new Map();
        for (const [key, value] of Object.entries(values || {})) {
          requireDigest(key, `${label} policyKey`);
          if (!board.policyDescriptors.has(key)) throw new TypeError(`${label} references an unknown policyKey`);
          if (!Number.isFinite(value) || (integer && (!Number.isInteger(value) || value < 0))) {
            throw new TypeError(`${label} value is invalid`);
          }
          map.set(key, value);
        }
        target.set(divisionId, map);
      }
    };
    restoreNumericMaps(board.ratings, snapshot.ratings, 'ratings', false);
    restoreNumericMaps(board.pairedGames, snapshot.pairedGames, 'pairedGames', true);
    for (const key of snapshot.processed || []) board.processed.add(String(key));
    board.history = Array.isArray(snapshot.history) ? snapshot.history.slice() : [];
    return board;
  }
}

module.exports = {
  buildBalancedTournamentSchedule,
  StrategicMoveEloBoard,
  validateSourceAdmission: validateSource,
  qualifiedSourceAdmissionRegistryEntryCount: Object.keys(QUALIFIED_SOURCE_ADMISSION_REGISTRY).length,
  policyKey: policy => normalizePolicy(policy).policyKey,
  sha256
};

