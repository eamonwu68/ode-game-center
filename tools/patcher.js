'use strict';
/**
 * Installer-time patcher for the official ODE application.
 *
 * Run with the freshly installed ODE executable in Electron-as-Node mode:
 *   ELECTRON_RUN_AS_NODE=1 "ODE 多功能助手.exe" patcher.js
 *       --runtime "<install>\runtime" --payload "<this>\payload"
 *       --app-version "1.0.0" --product-name "ODE Game Center"
 *
 * The payload contains only ODE Game Center's own renderer files. The original
 * ODE application archive is read from the user's downloaded official ODE
 * installation, its original index.html is retained as legacy.html for account
 * management, and the new UI is inserted in place. No ODE binaries or source
 * are bundled with ODE Game Center's installer.
 */
const fs = require('fs');
const path = require('path');
try { process.noAsar = true; } catch (e) { /* plain Node */ }
const archive = require('./asar-archive.js');
const mainPatch = require('./patch-ode-main.js');

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i].slice(0, 2) !== '--') continue;
    const key = argv[i].slice(2);
    const value = argv[i + 1] !== undefined && argv[i + 1].slice(0, 2) !== '--' ? argv[++i] : 'true';
    out[key] = value;
  }
  return out;
}

function listFiles(dir, prefix, out) {
  fs.readdirSync(dir).forEach(function (name) {
    const full = path.join(dir, name);
    const rel = prefix ? prefix + '/' + name : name;
    const stat = fs.statSync(full);
    if (stat.isDirectory()) listFiles(full, rel, out);
    else if (stat.isFile()) out.push({ rel: rel, full: full });
  });
}

const args = parseArgs(process.argv);
const runtimeDir = path.resolve(args.runtime || '');
const payloadDir = path.resolve(args.payload || path.join(__dirname, 'payload'));
const appVersion = String(args['app-version'] || 'unknown');
const productName = String(args['product-name'] || 'ODE Game Center');
if (!fs.existsSync(runtimeDir)) throw new Error('ODE runtime directory not found: ' + runtimeDir);
if (!fs.existsSync(payloadDir)) throw new Error('Patch payload not found: ' + payloadDir);
const archivePath = path.join(runtimeDir, 'resources', 'app.asar');
if (!fs.existsSync(archivePath)) throw new Error('Official ODE app.asar not found: ' + archivePath);
if (!fs.existsSync(path.join(payloadDir, 'index.html')) || !fs.existsSync(path.join(payloadDir, 'epic'))) {
  throw new Error('Patch payload is incomplete: ' + payloadDir);
}

console.log('[patcher] reading ' + archivePath);
const original = archive.readArchive(archivePath);
const files = original.files;

// Preserve ODE's original renderer for account management / legacy features.
if (!files.has('legacy.html')) {
  const currentIndex = files.get('index.html');
  if (!currentIndex || !currentIndex.data) throw new Error('Original ODE index.html is missing from app.asar');
  let legacyHtml = currentIndex.data.toString('utf8');
  const bridgeTag = '<script src="./epic/legacy-bridge.js"></script>';
  if (!legacyHtml.includes('legacy-bridge.js')) {
    if (legacyHtml.includes('</body>')) legacyHtml = legacyHtml.replace('</body>', bridgeTag + '</body>');
    else legacyHtml += bridgeTag;
  }
  files.set('legacy.html', { data: Buffer.from(legacyHtml, 'utf8') });
  console.log('[patcher] preserved original renderer as legacy.html');
} else {
  console.log('[patcher] legacy.html already present; keeping it');
}

// Replace the renderer entry, and all of our previous overlay files.
const payloadFiles = [];
listFiles(payloadDir, '', payloadFiles);
Array.from(files.keys()).forEach(function (filePath) {
  if (filePath.indexOf('epic/') === 0) files.delete(filePath);
});
let indexFromPayload = false;
payloadFiles.forEach(function (entry) {
  const rel = entry.rel.replace(/\\/g, '/');
  if (rel === 'index.html') indexFromPayload = true;
  else if (rel.indexOf('epic/') !== 0) return; // only index.html + epic/** belong in app.asar
  files.set(rel, { data: fs.readFileSync(entry.full) });
});
if (!indexFromPayload) throw new Error('Patch payload has no index.html');

// Controller icon for the loading window/taskbar, and the main-process patch
// that passes it to the real ODE BrowserWindow before first paint.
const iconSource = path.join(payloadDir, 'icon.ico');
if (!fs.existsSync(iconSource)) throw new Error('Patch payload is missing icon.ico');
files.set('ode-game-center.ico', { data: fs.readFileSync(iconSource) });
const backgroundEntry = files.get('background.js');
if (!backgroundEntry || !backgroundEntry.data) throw new Error('ODE background.js is missing from app.asar');
const patchedMain = mainPatch.patchBackground(backgroundEntry.data.toString('utf8'));
if (patchedMain.changed) {
  files.set('background.js', { data: Buffer.from(patchedMain.code, 'utf8') });
  console.log('[patcher] applied BrowserWindow controller icon');
} else {
  console.log('[patcher] BrowserWindow controller icon already present');
}

// Isolate this app's profile from an official ODE installation sharing the PC.
// Electron derives app.getName() and userData from productName in package.json.
const pkgEntry = files.get('package.json');
if (!pkgEntry || !pkgEntry.data) throw new Error('package.json is missing from app.asar');
const pkg = JSON.parse(pkgEntry.data.toString('utf8'));
if (pkg.name !== 'ODE' && !String(pkg.name || '').toLowerCase().includes('ode')) {
  console.warn('[patcher] unexpected original package name: ' + pkg.name);
}
pkg.productName = productName;
files.set('package.json', { data: Buffer.from(JSON.stringify(pkg, null, 2), 'utf8') });
console.log('[patcher] productName=' + productName + ' (app data: %APPDATA%\\' + productName + ')');

// First patching keeps a pristine backup for repair/rollback. Upgrades leave it untouched.
const backupPath = archivePath + '.ode-original';
if (!fs.existsSync(backupPath)) {
  fs.copyFileSync(archivePath, backupPath);
  console.log('[patcher] saved pristine backup: ' + path.basename(backupPath));
}

const tempPath = archivePath + '.new-' + process.pid;
try {
  const bytes = archive.writeArchive(tempPath, files);
  console.log('[patcher] wrote patched archive (' + bytes + ' bytes, ' + files.size + ' files)');
  // Atomic-ish replacement on Windows: move old aside, put new in place, remove old.
  const oldPath = archivePath + '.old-' + process.pid;
  fs.renameSync(archivePath, oldPath);
  try {
    fs.renameSync(tempPath, archivePath);
  } catch (err) {
    try { fs.renameSync(oldPath, archivePath); } catch (e2) { /* best effort */ }
    throw err;
  }
  try { fs.unlinkSync(oldPath); } catch (e3) { /* best effort */ }
  fs.writeFileSync(path.join(runtimeDir, 'resources', 'ode-game-center-patch.json'), JSON.stringify({
    appName: productName, appVersion: appVersion, odeVersion: pkg.version, appliedAt: new Date().toISOString(), uiFiles: payloadFiles.filter(function (f) { return f.rel === 'index.html' || f.rel.replace(/\\/g, '/').indexOf('epic/') === 0; }).map(function (f) { return f.rel.replace(/\\/g, '/'); })
  }, null, 2) + '\n', 'utf8');
  console.log('[patcher] done; ODE Game Center ' + appVersion + ' applied onto ODE ' + pkg.version);
} catch (err) {
  try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch (e) { /* best effort */ }
  console.error('[patcher] FAILED: ' + (err && err.stack || err));
  process.exit(1);
}
