'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../ui/src/panel.mjs'), 'utf8');
const context = vm.createContext({});
vm.runInContext(source.replace('export function mountVeyraStatusPanel', 'function mountVeyraStatusPanel')
  + '\n globalThis.mountVeyraStatusPanel = mountVeyraStatusPanel;', context);
class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.listeners = {}; this.disabled = false; this.textContent = ''; this.attrs = {}; }
  setAttribute(k,v) { this.attrs[k]=v; }
  append(...items) { this.children.push(...items); }
  appendChild(item) { this.children.push(item); return item; }
  addEventListener(k,fn) { this.listeners[k]=fn; }
  attachShadow() { return this; }
  remove() { this.removed=true; }
  click() { if (!this.disabled) this.listeners.click?.(); }
}
const doc = { createElement(tag) { return new Element(tag); } };
const root = new Element('root');
let calls = { start:0, startShadow:0, stop:0, tickNow:0 };
let status = { status:'locked', productionSubmissionEnabled:false, activationAuthorized:false, shadowAvailable:true };
const client = {
  getStatus:()=>status,
  getCompactPolicyInfo:()=>({id:'R455'}),
  start:()=>calls.start++,
  startShadow:()=>calls.startShadow++,
  stop:()=>calls.stop++,
  tickNow:()=>calls.tickNow++
};
const panel = context.mountVeyraStatusPanel({root,client,documentRef:doc});
const host=root.children[0];
const injectedStyle=host.children[0];
assert.equal(injectedStyle.tag,'style','panel styles remain inside the Shadow DOM');
assert.match(injectedStyle.textContent, /:host\{font:13px system-ui,sans-serif;color:#111\}/);
assert.match(injectedStyle.textContent, /button\{margin:4px;padding:6px 10px\}/);
assert.equal(fs.existsSync(path.join(__dirname,'../ui/src/panel.css')),false,
  'the unused panel stylesheet sidecar remains removed');
const controls=host.children[3].children;
const buttons=Object.fromEntries(controls.map(b=>[b.textContent,b]));
assert.equal(buttons.Start.disabled,true);
assert.equal(buttons['Run one decision'].disabled,true);
assert.equal(buttons['Start shadow'].disabled,false);
assert.equal(buttons.Stop.disabled,false);
buttons.Start.click();
buttons['Run one decision'].click();
assert.deepEqual(calls,{start:0,startShadow:0,stop:0,tickNow:0},
  'production controls remain blocked by the release lock');
buttons['Start shadow'].click();
assert.equal(calls.startShadow,1,'the explicit shadow start is independently available');
buttons.Stop.click();
assert.equal(calls.stop,1,'Stop remains operable while production is locked');

status={status:'shadow_running',mode:'shadow_only',shadowAvailable:true,shadowRunning:true,
  productionSubmissionEnabled:false,activationAuthorized:false,requestSent:false,
  localStateReadAgeMs:175,
  stateReadAgeBasis:'local_elapsed_since_successfully_decoded_state_response',
  serverTimestampUsed:false,
  lastStateReadTurnNo:4,
  lastReconciliation:{status:'no_pending_submission'},
  lastResult:{
    actorTurnStatus:'current_viewer_actor_verified',
    turnNo:4,
    candidateAvailability:'available',
    legalActionCount:2,
    selectedAction:{status:'selected',actionType:'skill',targetCount:1},
    requestOutcome:{status:'disabled',requestSent:false}
  }};
panel.refresh();
assert.equal(host.children[2].textContent.includes('"localStateReadAgeMs": 175'),true,
  'the panel exposes local state-read age');
assert.equal(host.children[2].textContent.includes('"serverTimestampUsed": false'),true,
  'the panel does not imply a server timestamp was used');
assert.equal(host.children[2].textContent.includes('"candidateAvailability": "available"'),true,
  'the panel shows candidate availability');
assert.equal(host.children[2].textContent.includes('"requestOutcome"'),true,
  'the panel shows request outcome');
assert.equal(host.children[2].textContent.includes('"actionType": "skill"'),true,
  'the panel shows only the fixed action category');
assert.equal(host.children[2].textContent.includes('"Slash"'),false,
  'the panel does not display a private skill identity');
assert.equal(host.children[2].textContent.includes('"no_pending_submission"'),true,
  'the panel shows reconciliation status');
assert.equal(buttons['Start shadow'].disabled,true,'a running shadow session cannot start twice');
assert.equal(buttons.Start.disabled,true);
assert.equal(buttons['Run one decision'].disabled,true);
status={status:'authorized fixture',productionSubmissionEnabled:true,activationAuthorized:true};
panel.refresh();
assert.equal(buttons.Start.disabled,false);
assert.equal(buttons['Run one decision'].disabled,false);
buttons.Start.click(); buttons['Run one decision'].click();
assert.deepEqual(calls,{start:1,startShadow:1,stop:1,tickNow:1});
panel.destroy();
console.log('UI panel smoke passed; explicit shadow control is separate from production controls');
