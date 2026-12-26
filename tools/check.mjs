#!/usr/bin/env node
/**
 * Fast, dependency-free repository validation used locally and by GitHub Actions.
 * It does not launch ODE (the live E2E tests need a Windows ODE runtime and isolated profiles).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
function readJson(rel) {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { failures.push(rel + ': ' + e.message); return null; }
}
function listFiles(dir, extensions) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(function (entry) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(full, extensions);
    return extensions.includes(path.extname(entry.name)) ? [full] : [];
  });
}

const version = readJson('version.json');
const pkg = readJson('package.json');
const latest = readJson('release/latest.json');
const history = readJson('release/release-history.json');
const baseline = readJson('installer/ode-baseline.json');
if (!version || !pkg || !latest || !history || !baseline) {
  console.error(failures.join('\n'));
  process.exit(1);
}
if (!/^\d+\.\d+\.\d+$/.test(version.version)) failures.push('version.json: version must be SemVer x.y.z');
if (!Number.isInteger(Number(version.build)) || Number(version.build) < 1) failures.push('version.json: build must be a positive integer');
if (pkg.version !== version.version) failures.push(`package.json version ${pkg.version} != version.json ${version.version}`);
if (latest.version !== version.version || Number(latest.build) !== Number(version.build)) failures.push('release/latest.json is out of sync with version.json');
if (!latest.sha256 || !/^[a-f0-9]{64}$/i.test(latest.sha256)) failures.push('release/latest.json: sha256 is missing or invalid');
if (!Array.isArray(history) || !history.some(h => h.version === version.version && Number(h.build) === Number(version.build))) failures.push('release/release-history.json does not contain the current version/build');
if (version.odeBaseline && baseline.version && version.odeBaseline !== baseline.version) failures.push('installer/ode-baseline.json version differs from version.json odeBaseline');

const codeFiles = [
  ...listFiles(path.join(ROOT, 'web'), ['.js']).filter(f => !f.endsWith('hls.min.js')),
  ...listFiles(path.join(ROOT, 'tools'), ['.js', '.mjs']),
  ...listFiles(path.join(ROOT, 'tests'), ['.mjs']),
  ...fs.readdirSync(ROOT).filter(n => /\.mjs$/.test(n)).map(n => path.join(ROOT, n))
];
let checked = 0;
for (const file of codeFiles) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  checked += 1;
  if (res.status !== 0) failures.push(path.relative(ROOT, file) + ': ' + (res.stderr || res.stdout || 'syntax error').trim());
}
// The vendored hls.js bundle is checked too, but kept out of the count above.
const hls = path.join(ROOT, 'web', 'hls.min.js');
if (fs.existsSync(hls)) {
  const res = spawnSync(process.execPath, ['--check', hls], { encoding: 'utf8' });
  if (res.status !== 0) failures.push('web/hls.min.js: ' + (res.stderr || res.stdout || 'syntax error').trim());
}
if (failures.length) {
  console.error('Repository check failed:');
  for (const failure of failures) console.error(' - ' + failure);
  process.exit(1);
}
console.log(`Repository check passed: version ${version.version} (build ${version.build}), ${checked} JS/MJS files syntax-checked, JSON metadata consistent.`);
