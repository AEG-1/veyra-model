
'use strict';

// Only named, explicit game triggers use this PRNG. It is never used for stats,
// damage jitter, target choice, ratings, or planner exploration.
class RandomStream {
  constructor(seed = 0x9e3779b9) { this.state = seed >>> 0; }
  next() {
    let t = this.state += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  fork(label = 0) {
    let h = 2166136261;
    for (const c of String(label)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return new RandomStream((this.state ^ h) >>> 0);
  }
}
function trigger(stream, probability, label = 'proc') {
  if (!(stream instanceof RandomStream)) throw new TypeError('RandomStream required');
  if (probability == null || !Number.isFinite(probability)) return { status: 'unknown_probability', triggered: null, label };
  if (probability < 0 || probability > 1) throw new RangeError(`Trigger probability for ${label} must be in [0,1]`);
  const p = probability;
  if (p === 0 || p === 1) return { status: 'deterministic_probability', triggered: p === 1, probability: p, label };
  const draw = stream.next();
  return { status: 'sampled', triggered: draw < p, probability: p, draw, label };
}
function forcedTrigger(value, label = 'captured-outcome') {
  if (typeof value !== 'boolean') throw new TypeError('Captured outcome must be boolean');
  return { status: 'forced_from_capture', triggered: value, label };
}
module.exports = { RandomStream, trigger, forcedTrigger };

