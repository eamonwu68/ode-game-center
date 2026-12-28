#!/usr/bin/env node
/**
 * Build a drop-in ODE resources/app.asar whose renderer entry is the ODE 游戏中心.
 * The original ODE main process, preload behavior and original renderer remain intact;
 * the original index.html is preserved as legacy.html with a bridge back to the new UI.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { EPIC_FILES, stageUi, readVersionInfo } from './tools/ui-files.mjs';
import odeMainPatch from './tools/patch-ode-main.js';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.dirname(__filename);
const require = createRequire(import.meta.url);

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const value = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
    out[key] = value;
  }
  return out;
}

function resolveAsar() {
  const candidates = [
    process.env.ODE_ASAR_MODULE,
    path.join(ROOT, '..', 'moondeck', 'node_modules', '.pnpm', '@electron+asar@3.4.1', 'node_modules', '@electron', 'asar'),
    path.join(ROOT, 'node_modules', '@electron', 'asar')
  ].filter(Boolean);
  for (const candidate of candidates) {
    try { return require(candidate); } catch { /* try next */ }
  }
  throw new Error('找不到 @electron/asar。请设置 ODE_ASAR_MODULE，或在 moondeck 存在的工作区中运行。');
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

const args = parseArgs(process.argv.slice(2));
const backupOriginal = path.join(ROOT, 'backup', 'app.asar.original');
const defaultSource = process.env.ODE_SOURCE_ASAR || (fs.existsSync(backupOriginal) ? backupOriginal : 'E:/ODE/resources/app.asar');
const sourceAsar = path.resolve(args['source-asar'] || defaultSource);
const outDir = path.resolve(args.out || path.join(ROOT, 'dist'));
const outAsar = path.join(outDir, 'app.asar');
const webDir = path.join(ROOT, 'web');
const stageDir = path.join(outDir, '.stage');

if (!fs.existsSync(sourceAsar)) throw new Error('找不到原始 ODE app.asar：' + sourceAsar);
const asar = resolveAsar();

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });
await asar.extractAll(sourceAsar, stageDir);

const legacySource = path.join(stageDir, 'index.html');
let legacyHtml = fs.readFileSync(legacySource, 'utf8');
const bridgeTag = '<script src="./epic/legacy-bridge.js"></script>';
if (!legacyHtml.includes('legacy-bridge.js')) {
  if (legacyHtml.includes('</body>')) legacyHtml = legacyHtml.replace('</body>', bridgeTag + '</body>');
  else legacyHtml += bridgeTag;
}
fs.writeFileSync(path.join(stageDir, 'legacy.html'), legacyHtml, 'utf8');

const epicDir = path.join(stageDir, 'epic');
for (const name of ['index.html']) {
  fs.copyFileSync(path.join(webDir, name), path.join(stageDir, name));
}
const versionInfo = readVersionInfo(ROOT);
const appMeta = stageUi(webDir, epicDir, versionInfo, args['feed-url'] ? { updateFeedUrl: args['feed-url'] } : {});
// Main-process icon + renderer pairing: give the real ODE BrowserWindow our
// controller icon before its first paint. The icon is read from inside app.asar.
const backgroundPath = path.join(stageDir, 'background.js');
const backgroundEntry = fs.readFileSync(backgroundPath, 'utf8');
const mainPatch = odeMainPatch.patchBackground(backgroundEntry);
if (mainPatch.changed) fs.writeFileSync(backgroundPath, mainPatch.code, 'utf8');
fs.copyFileSync(path.join(ROOT, 'assets', 'ode-game-center.ico'), path.join(stageDir, 'ode-game-center.ico'));

fs.rmSync(outAsar, { force: true });
await asar.createPackage(stageDir, outAsar);
fs.rmSync(stageDir, { recursive: true, force: true });

const manifest = {
  builtAt: new Date().toISOString(),
  sourceAsar,
  sourceAsarSha256: sha256(sourceAsar),
  outputAsar: outAsar,
  outputAsarSha256: sha256(outAsar),
  outputBytes: fs.statSync(outAsar).size,
  appVersion: appMeta.version,
  appBuild: appMeta.build,
  mainPatch: { windowIcon: 'ode-game-center.ico', backgroundChanged: mainPatch.changed },
  newUiFiles: ['index.html'].concat(EPIC_FILES.map(function (name) { return 'epic/' + name; })),
  originalUiPreservedAs: 'legacy.html'
};
fs.writeFileSync(path.join(outDir, 'build-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(JSON.stringify(manifest, null, 2));
