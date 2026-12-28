#!/usr/bin/env node
/**
 * Versioned release builder for ODE Game Center.
 *
 *   node release.mjs                                  build current version into release/
 *   node release.mjs --bump patch --notes "..."      bump version.json, then build
 *   node release.mjs --feed-url https://.../latest.json
 *
 * Artifacts: release/ODEGameCenter-Setup-<version>.exe, latest.json,
 * SHA256SUMS.txt, RELEASE_NOTES.md, release-history.json.
 * The installer payload includes only our own renderer code, patcher, docs and
 * installer tools. The official ODE runtime is acquired from the vendor on the
 * friend's machine by bootstrap.ps1 during install.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { stageUi, EPIC_FILES, readVersionInfo } from './tools/ui-files.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function argValue(name) {
  const i = args.indexOf('--' + name);
  return i >= 0 ? (args[i + 1] !== undefined ? args[i + 1] : true) : undefined;
}
function log(...a) { console.log(...a); }
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function bumpVersion(v, kind) {
  const parts = v.split('-')[0].split('.').map(Number);
  while (parts.length < 3) parts.push(0);
  if (kind === 'major') { parts[0] += 1; parts[1] = 0; parts[2] = 0; }
  else if (kind === 'minor') { parts[1] += 1; parts[2] = 0; }
  else { parts[2] += 1; }
  return parts.slice(0, 3).join('.');
}

const versionFile = path.join(ROOT, 'version.json');
let versionInfo = readVersionInfo(ROOT);
const bump = argValue('bump');
if (bump) {
  if (!['patch', 'minor', 'major'].includes(bump)) throw new Error('--bump must be patch, minor or major');
  versionInfo.version = bumpVersion(versionInfo.version, bump);
  versionInfo.build = (Number(versionInfo.build) || 0) + 1;
  if (argValue('notes')) versionInfo.releaseNotes = String(argValue('notes'));
  if (argValue('feed-url') !== undefined) versionInfo.updateFeedUrl = String(argValue('feed-url') || '');
  versionInfo.releasedAt = new Date().toISOString();
  fs.writeFileSync(versionFile, JSON.stringify(versionInfo, null, 2) + '\n', 'utf8');
  try {
    const pkgFile = path.join(ROOT, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
    pkg.version = versionInfo.version;
    fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  } catch (e) { log('Warning: could not sync package.json version:', e.message); }
  log('Bumped version to', versionInfo.version, 'build', versionInfo.build);
} else if (argValue('feed-url') !== undefined) {
  versionInfo.updateFeedUrl = String(argValue('feed-url') || '');
  fs.writeFileSync(versionFile, JSON.stringify(versionInfo, null, 2) + '\n', 'utf8');
  log('Updated updateFeedUrl:', versionInfo.updateFeedUrl || '(disabled)');
}

const outDir = path.resolve(argValue('out') || path.join(ROOT, 'release'));
const baseline = JSON.parse(fs.readFileSync(path.join(ROOT, 'installer', 'ode-baseline.json'), 'utf8'));
if (versionInfo.odeBaseline && versionInfo.odeBaseline !== baseline.version) {
  log('Note: version.json odeBaseline', versionInfo.odeBaseline, 'differs from installer baseline', baseline.version, '— using', baseline.version);
}
const nsExeName = 'ODEGameCenter-Setup-' + versionInfo.version + '.exe';
const outExe = path.join(outDir, nsExeName);
fs.mkdirSync(outDir, { recursive: true });

// Locate makensis.
function findMakensis() {
  const candidates = [
    process.env.MAKENSIS,
    path.join(process.env.LOCALAPPDATA || '', 'electron-builder', 'Cache', 'nsis', 'nsis-3.0.4.1', 'makensis.exe'),
    'C:\\Program Files (x86)\\NSIS\\makensis.exe',
    'C:\\Program Files\\NSIS\\makensis.exe'
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error('makensis.exe not found. Set MAKENSIS or install NSIS 3.');
}
const makensis = findMakensis();
const workDir = path.join(outDir, '.staging');
fs.rmSync(workDir, { recursive: true, force: true });
const payloadDir = path.join(workDir, 'payload');
fs.mkdirSync(path.join(payloadDir, 'tools'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'web', 'index.html'), path.join(payloadDir, 'index.html'));
const meta = stageUi(path.join(ROOT, 'web'), path.join(payloadDir, 'epic'), versionInfo, { updateFeedUrl: versionInfo.updateFeedUrl || '' });
fs.copyFileSync(path.join(ROOT, 'tools', 'patcher.js'), path.join(payloadDir, 'tools', 'patcher.js'));
fs.copyFileSync(path.join(ROOT, 'tools', 'asar-archive.js'), path.join(payloadDir, 'tools', 'asar-archive.js'));
fs.copyFileSync(path.join(ROOT, 'tools', 'patch-ode-main.js'), path.join(payloadDir, 'tools', 'patch-ode-main.js'));
// 7-Zip standalone extractor (LGPL) used to unpack the official ODE Setup on
// the friend's PC without running its installer or touching the registry.
const sevenZipCandidates = [
  process.env.ODE_GC_7ZA,
  path.join(ROOT, 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe'),
  path.join(ROOT, '..', 'moondeck', 'node_modules', '.pnpm', '7zip-bin@5.2.0', 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe'),
  path.join(ROOT, 'tools', '7za.exe')
].filter(Boolean);
const sevenZip = sevenZipCandidates.find((candidate) => fs.existsSync(candidate));
if (!sevenZip) throw new Error('7za.exe not found. Set ODE_GC_7ZA to a 7-Zip standalone x64 extractor.');
fs.copyFileSync(sevenZip, path.join(payloadDir, 'tools', '7za.exe'));
const sevenZipLicense = path.join(path.dirname(sevenZip), '..', '..', 'LICENSE.txt');
fs.writeFileSync(path.join(payloadDir, 'tools', '7za-LICENSE.txt'), fs.existsSync(sevenZipLicense) ? fs.readFileSync(sevenZipLicense, 'utf8') : '7-Zip standalone extractor — see https://www.7-zip.org/license.txt\n', 'utf8');
// Windows PowerShell 5.1 reads scripts correctly when they carry a UTF-8 BOM.
const bootstrapText = fs.readFileSync(path.join(ROOT, 'tools', 'bootstrap.ps1'), 'utf8').replace(/^\uFEFF/, '');
fs.writeFileSync(path.join(payloadDir, 'tools', 'bootstrap.ps1'), '\uFEFF' + bootstrapText, 'utf8');
fs.copyFileSync(path.join(ROOT, 'assets', 'ode-game-center.ico'), path.join(payloadDir, 'icon.ico'));
fs.copyFileSync(path.join(ROOT, 'installer', 'README-install.txt'), path.join(payloadDir, 'README.txt'));
const releaseInfo = {
  appName: versionInfo.appName || 'ODE Game Center',
  version: versionInfo.version,
  build: Number(versionInfo.build) || 1,
  odeBaseline: baseline.version,
  updateFeedUrl: versionInfo.updateFeedUrl || '',
  releaseNotes: versionInfo.releaseNotes || '',
  releasedAt: versionInfo.releasedAt || new Date().toISOString()
};
fs.writeFileSync(path.join(payloadDir, 'version.json'), JSON.stringify(releaseInfo, null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(payloadDir, 'install-config.json'), JSON.stringify({
  version: versionInfo.version, build: releaseInfo.build, feedUrl: releaseInfo.updateFeedUrl,
  odePageUrl: baseline.homepage, odeDownloadPage: baseline.downloadPage,
  odeBaseline: { version: baseline.version, sha256: baseline.sha256, size: baseline.size }
}, null, 2) + '\n', 'utf8');

// Compile NSIS script with a UTF-8 BOM so SimpChinese strings survive.
const nsiSource = fs.readFileSync(path.join(ROOT, 'installer', 'ODEGameCenter.nsi'), 'utf8').replace(/^\uFEFF/, '');
const nsiPath = path.join(workDir, 'ODEGameCenter.nsi');
fs.writeFileSync(nsiPath, '\uFEFF' + nsiSource, 'utf8');
const fileVersion = versionInfo.version.split('-')[0] + '.' + releaseInfo.build;
const defines = [
  'APP_VERSION=' + versionInfo.version,
  'APP_BUILD=' + releaseInfo.build,
  'FILE_VERSION=' + fileVersion,
  'OUT_FILE=' + outExe,
  'PAYLOAD_DIR=' + payloadDir,
  'ICON_FILE=' + path.join(ROOT, 'assets', 'ode-game-center.ico'),
  'ODE_BASELINE=' + baseline.version,
  'ODE_HOMEPAGE=' + baseline.homepage
];
log('Compiling installer with', makensis);
const res = spawnSync(makensis, ['/V2'].concat(defines.map((d) => '/D' + d), [nsiPath]), { encoding: 'utf8', timeout: 180000 });
if (res.stdout) process.stdout.write(res.stdout);
if (res.stderr) process.stderr.write(res.stderr);
if (res.status !== 0) {
  fs.rmSync(workDir, { recursive: true, force: true });
  throw new Error('makensis failed with exit code ' + res.status);
}
fs.rmSync(workDir, { recursive: true, force: true });
if (!fs.existsSync(outExe)) throw new Error('Installer was not produced: ' + outExe);

const size = fs.statSync(outExe).size;
const digest = sha256(outExe);
const releasedAt = new Date().toISOString();
const latest = {
  appName: releaseInfo.appName,
  version: releaseInfo.version,
  build: releaseInfo.build,
  releasedAt,
  notes: releaseInfo.releaseNotes,
  odeBaseline: baseline.version,
  setupUrl: nsExeName,
  sha256: digest,
  size
};
fs.writeFileSync(path.join(outDir, 'latest.json'), JSON.stringify(latest, null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(outDir, 'SHA256SUMS.txt'), digest + '  ' + nsExeName + '\n', 'utf8');
fs.writeFileSync(path.join(outDir, 'RELEASE_NOTES.md'), '# ODE Game Center v' + versionInfo.version + ' (build ' + releaseInfo.build + ')\n\n' +
  '- Released: ' + releasedAt + '\n- ODE baseline: ' + baseline.version + '\n- Installer: `' + nsExeName + '` (' + size + ' bytes)\n- SHA-256: `' + digest + '`\n' +
  '- Update feed URL: ' + (releaseInfo.updateFeedUrl || '（未配置在线更新源；可通过新版安装包覆盖升级）') + '\n\n## 更新内容\n\n' + (releaseInfo.releaseNotes || '') + '\n', 'utf8');
const historyFile = path.join(outDir, 'release-history.json');
let history = [];
try { history = JSON.parse(fs.readFileSync(historyFile, 'utf8')); } catch (e) { history = []; }
history = history.filter((h) => h.version !== releaseInfo.version);
history.unshift({ version: releaseInfo.version, build: releaseInfo.build, releasedAt, setup: nsExeName, size, sha256: digest, notes: releaseInfo.releaseNotes });
fs.writeFileSync(historyFile, JSON.stringify(history, null, 2) + '\n', 'utf8');

log('Built ' + outExe);
log(JSON.stringify({ version: versionInfo.version, build: releaseInfo.build, size, sha256: digest }, null, 2));
