
'use strict';
// Simulator-relative policy Elo. It accepts only complete engine-vs-engine
// terminal matches paired on the same initial state/seed with seats swapped.
const crypto=__nativeRequire("crypto");
const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const hash=x=>crypto.createHash('sha256').update(typeof x==='string'?x:JSON.stringify(canon(x))).digest('hex');
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/i.test(x);
function need(v,n){if(typeof v!=='string'||!v.trim())throw new TypeError(`${n} is required`);return v.trim();}
function policy(p){if(!p||typeof p!=='object')throw new TypeError('frozen policy descriptor required');const q={id:need(p.id,'policy.id'),version:need(p.version,'policy.version'),configSha256:p.configSha256};if(!digest(q.configSha256))throw new TypeError('policy configSha256 must be SHA-256');q.key=hash(q);return q;}
class EngineSelfPlayElo {
 constructor({initialRating=1500,kFactor=24}={}){if(!Number.isFinite(initialRating)||!Number.isFinite(kFactor)||kFactor<=0)throw new TypeError('invalid Elo parameters');this.initialRating=initialRating;this.kFactor=kFactor;this.ratings=new Map();this.policies=new Map();this.processed=new Set();this.history=[];}
 rating(p){const q=policy(p);return this.ratings.get(q.key)??this.initialRating;}
 recordPair(pair,results){
  if(pair?.provenance?.kind!=='engine_self_play')throw new Error('only engine self-play contests may update this Elo');
  if(pair.complete!==true||pair.terminal!==true)throw new Error('Elo requires a complete terminal paired contest');
  const a=policy(pair.policyA),b=policy(pair.policyB);if(a.key===b.key)throw new Error('policies must differ');
  if(!digest(pair.initialStateSha256)||!digest(pair.simulatorConfigSha256)||!digest(pair.scenarioSha256))throw new Error('initial state, scenario, and simulator config hashes required');
  if((typeof pair.seed!=='string'&&typeof pair.seed!=='number')||String(pair.seed)==='')throw new Error('paired seed required');
  if(!Array.isArray(results)||results.length!==2)throw new Error('exactly two seat-swapped results required');
  const seats=[['ally','enemy'],['enemy','ally']],scores=[];
  for(let i=0;i<2;i++){
   const r=results[i];if(r?.complete!==true||r.terminal!==true||!['A','B','draw'].includes(r.winner))throw new Error('both results must be complete terminal outcomes');
   if(r.policyASeat!==seats[i][0]||r.policyBSeat!==seats[i][1])throw new Error('seat swap mismatch');
   if(r.initialStateSha256!==pair.initialStateSha256||r.scenarioSha256!==pair.scenarioSha256||String(r.seed)!==String(pair.seed)||r.simulatorConfigSha256!==pair.simulatorConfigSha256)throw new Error('paired condition mismatch');
   if(!digest(r.terminalStateSha256))throw new Error('terminal state hash required');
   scores.push(r.winner==='draw'?.5:r.winner==='A'?1:0);
  }
  const policyPair=[a.key,b.key].sort();
  const id=hash({policies:policyPair,initialStateSha256:pair.initialStateSha256,scenarioSha256:pair.scenarioSha256,simulatorConfigSha256:pair.simulatorConfigSha256,seed:pair.seed});
  if(this.processed.has(id))return {status:'duplicate_ignored',pairId:id};
  const ra=this.rating(pair.policyA),rb=this.rating(pair.policyB),score=(scores[0]+scores[1])/2,expected=1/(1+10**((rb-ra)/400)),delta=this.kFactor*(score-expected);
  this.ratings.set(a.key,ra+delta);this.ratings.set(b.key,rb-delta);this.policies.set(a.key,a);this.policies.set(b.key,b);this.processed.add(id);
  const event={pairId:id,policyA:a,policyB:b,scoreA:score,ratingABefore:ra,ratingBBefore:rb,ratingAAfter:ra+delta,ratingBAfter:rb-delta,delta};this.history.push(event);return {status:'recorded',...event};
 }
 leaderboard(){return [...this.ratings.entries()].map(([policyKey,rating])=>({policyKey,policy:this.policies.get(policyKey)||null,rating})).sort((a,b)=>b.rating-a.rating);}
}
module.exports={EngineSelfPlayElo,policyKey:p=>policy(p).key};

