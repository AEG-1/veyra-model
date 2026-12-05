'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const registry = JSON.parse(fs.readFileSync(path.join(root, 'build/module-registry.json'), 'utf8'));
const failures = [];
for (const row of registry.modules) {
  const file = path.join(root, row.id);
  if (!fs.existsSync(file)) { failures.push({ id: row.id, reason: 'missing' }); continue; }
  const bytes = fs.readFileSync(file);
  const sha = crypto.createHash('sha256').update(bytes).digest('hex');
  if (bytes.length !== row.bytes || sha !== row.sha256) failures.push({ id: row.id, reason: 'identity_mismatch', bytes: bytes.length, sha256: sha });
}
if (failures.length) { console.error(JSON.stringify(failures,null,2)); process.exit(1); }
console.log(`verified ${registry.modules.length} extracted source/data modules`);
