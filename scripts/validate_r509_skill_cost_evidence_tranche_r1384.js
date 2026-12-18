  revalidationRequiredEveryDecision: true
});
const BOUNDARIES = Object.freeze([
  'Historical cost reference is an aggregate cohort cross-check, not a per-event join to the current viewer descriptor.',
  'Match, actor, event and descriptor identifiers are not retained in the historical cost reference; uniqueMatches is an aggregate denominator only.',
  'The live current-viewer me.skills.cost must be rebound and revalidated on every decision. The pinned DevTools receipt does not retain current descriptor cost values.',
  'Canonical token cost does not establish current actor class-kit membership, target legality, readiness, resource transition, gain, refund, reward, free-proc probability, turn reset, death persistence, server acceptance or write authorization.',
  "R509 class-kit rows remain diagnostic only. Historical cost consistency does not change any row's R509 disposition or qualify it for training/WPR."
]);

function readJson(root, relativePath) {