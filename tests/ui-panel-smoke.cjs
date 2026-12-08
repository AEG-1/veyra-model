'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../ui/src/panel.mjs'), 'utf8');
const context = vm.createContext({});
vm.runInContext(source.replace('export function mountVeyraStatusPanel', 'function mountVeyraStatusPanel') + '\n globalThis.mountVeyraStatusPanel = mountVeyraStatusPanel;', context);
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
let calls = { start:0, stop:0, tickNow:0 };
let status = { status:'locked', productionSubmissionEnabled:false, activationAuthorized:false };
const client = {
  getStatus:()=>status,
  getCompactPolicyInfo:()=>({id:'R455'}),
  start:()=>calls.start++,
  stop:()=>calls.stop++,
  tickNow:()=>calls.tickNow++
};
const panel = context.mountVeyraStatusPanel({root,client,documentRef:doc});
const host=root.children[0];
const injectedStyle = host.children[0];
assert.equal(injectedStyle.tag, 'style', 'panel owns styles inside its shadow root');
assert.match(injectedStyle.textContent, /:host\\{font:13px system-ui,sans-serif;color:#111\\}/);
assert.match(injectedStyle.textContent, /button\\{margin:4px;padding:6px 10px\\}/);
assert.equal(
  fs.existsSync(path.join(__dirname, '../ui/src/panel.css')),
  false,
  'unused sidecar stylesheet must remain removed'
);
const buttons=Object.fromEntries(host.children[3].children.map(b=>[b.textContent,b]));
assert.equal(buttons.Start.disabled,true);
assert.equal(buttons['Run one decision'].disabled,true);
assert.equal(buttons.Stop.disabled,false);
buttons.Start.click(); buttons['Run one decision'].click();
assert.deepEqual(calls,{start:0,stop:0,tickNow:0});
buttons.Stop.click();
assert.equal(calls.stop,1,'Stop must remain operable while production is locked');
status={status:'authorized fixture',productionSubmissionEnabled:true,activationAuthorized:true};
panel.refresh();
assert.equal(buttons.Start.disabled,false);
assert.equal(buttons['Run one decision'].disabled,false);
buttons.Start.click(); buttons['Run one decision'].click();
assert.deepEqual(calls,{start:1,stop:1,tickNow:1});
panel.destroy();
console.log('UI panel smoke passed; Stop remains available while production is locked');
