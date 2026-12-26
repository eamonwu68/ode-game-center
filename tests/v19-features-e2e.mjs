#!/usr/bin/env node
/**
 * v1.9 features regression:
 *  - local library health badges, management modal, actual disk usage
 *  - local options: launch arguments, rebuild desktop shortcut, save/config directories
 *  - external (desktop/Explorer) launch detection & playtime counting
 *  - safe path repair with DB update + playtime/review/pref key migration
 *  - cleanup invalid records without touching files/tasks
 *  - local backup export/import (playtime, reviews, prefs, game options) with persistence
 *  - background throttling of poll timers and gamepad loop
 * Requires an isolated dev runtime/userData prepared as described in the header of the v1.19 fixture
 * (local id 5 -> E:/GameTools/v19-fixture/DummyGame/DummyGame.exe, local id 20 invalid with seeded old
 *  review/playtime/prefs, relocate fixture at E:/GameTools/v19-relocate/RelocateMe/RelocateGame.exe).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const { _electron: electron } = require(process.env.PLAYWRIGHT_CORE || path.join(ROOT, '..', 'moondeck', 'node_modules', 'playwright-core'));
const exe = process.env.ODE_RUNTIME_EXE || 'E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe';
const userData = process.env.ODE_TEST_USERDATA || 'E:/GameTools/epic-ode-dev/userdata';
const FIX_DIR = 'E:/GameTools/v19-fixture';
const FIX_EXE = FIX_DIR + '/DummyGame/DummyGame.exe';
const FIX_LNK = FIX_DIR + '/DummyGame.lnk';
const FIX_KEY = 'e:\\gametools\\v19-fixture\\dummygame\\dummygame.exe';
const OLD_KEY = 'e:\\gametools\\v19-missing\\marvels spider-man remastered v4.630.0.0\\spider-man.exe';
const NEW_KEY = 'e:\\gametools\\v19-relocate\\relocateme\\relocategame.exe';
const NEW_EXE = 'E:/GameTools/v19-relocate/RelocateMe/RelocateGame.exe';
const NEW_LNK = 'E:/GameTools/v19-relocate/RelocateMe.lnk';
const BACKUP = 'E:/GameTools/v19-backup.json';
const BAD_BACKUP = 'E:/GameTools/v19-bad-backup.json';
const ARGS_PROBE = 'E:/GameTools/v19-args-probe.txt';
const results = [];
function check(name, pass, extra) {
  results.push({ name, pass: !!pass, extra: extra === undefined ? '' : extra });
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''));
  if (!pass) throw new Error('Check failed: ' + name);
}
function killDummy() { try { execFileSync('taskkill', ['/IM', 'DummyGame.exe', '/F'], { stdio: 'ignore', windowsHide: true }); } catch (e) { /* none */ } }
function readShortcut(lnk) {
  const q = "'" + lnk.replace(/'/g, "''") + "'";
  const script = '$w=New-Object -ComObject WScript.Shell; $s=$w.CreateShortcut(' + q + '); Write-Output $s.TargetPath; Write-Output $s.Arguments; Write-Output $s.WorkingDirectory';
  const enc = Buffer.from(script, 'utf16le').toString('base64');
  const out = String(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc], { windowsHide: true, timeout: 15000 }));
  const lines = out.replace(/\r/g, '').split('\n'); return { target: lines[0] || '', args: lines[1] || '', cwd: lines[2] || '' };
}
async function main() {
  if (/Roaming[\\/]+ODE 多功能助手/i.test(userData)) throw new Error('Refusing to run against the real ODE profile');
  if (!fs.existsSync(FIX_EXE) || !fs.existsSync(NEW_EXE)) throw new Error('v1.9 fixture files are missing');
  killDummy();
  for (const f of [BACKUP, BAD_BACKUP, ARGS_PROBE]) { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (e) { /* ignore */ } }
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = []; page.on('pageerror', e => errors.push('PAGE ' + (e.stack || e))); page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  const dbQuery = (sql, params = []) => page.evaluate(({ sql, params }) => new Promise((resolve, reject) => {
    const sqlite3 = remote.require('sqlite3'); const db = new sqlite3.Database(require('path').join(remote.app.getPath('userData'), 'ODE.db'), sqlite3.OPEN_READONLY, err => { if (err) return reject(err.message); db.all(sql, params, (e, rows) => { db.close(); e ? reject(e.message) : resolve(rows); }); });
  }), { sql, params });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library' && __epicOde.state.library.items.length >= 4, null, { timeout: 15000 });
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.show(); w.focus(); });
  await page.waitForFunction(() => GamepadUI.getStatus().windowFocused, null, { timeout: 5000 });
  await page.waitForFunction(() => Object.keys(window.__epicOde.state.libraryHealth).length === window.__epicOde.state.library.items.length && __epicOde.state.libraryHealth['5'], null, { timeout: 5000 });
  await page.waitForTimeout(500);

  /* ---------- 1. health badges + management modal + disk usage ---------- */
  const health0 = await page.evaluate(() => {
    const st = window.__epicOde.state; const invalid = st.library.items.filter(i => !(st.libraryHealth[String(i.id)] || {}).ok);
    const c5 = document.querySelector('.lib-card[data-local-id="5"]'); const c20 = document.querySelector('.lib-card[data-local-id="20"]');
    return { items: st.library.items.length, invalid: invalid.length, invalidIds: invalid.map(i => String(i.id)), badge: document.querySelector('.library-health-badge') ? document.querySelector('.library-health-badge').innerText : '', card5Invalid: c5 ? c5.classList.contains('is-invalid') : null, card20Invalid: c20 ? c20.classList.contains('is-invalid') : null, card20Badge: c20 && c20.querySelector('.lib-status') ? c20.querySelector('.lib-status').innerText.trim() : '', health5: st.libraryHealth['5'], health20: st.libraryHealth['20'] };
  });
  check('health check marks missing local games as 路径失效 and shows the count in the library toolbar', health0.invalid >= 2 && health0.health5.ok === true && health0.card5Invalid === false && health0.health20.ok === false && health0.card20Invalid === true && /路径失效/.test(health0.card20Badge) && health0.badge === String(health0.invalid), { items: health0.items, invalid: health0.invalid, badge: health0.badge, health20: health0.health20.label });
  await page.evaluate(() => __epicOde.openLibraryHealthModal());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'library-health' && document.querySelector('.library-health-modal .health-row'), null, { timeout: 5000 });
  let hm = await page.evaluate(() => ({ rows: document.querySelectorAll('.library-health-modal .health-row').length, invalidRows: document.querySelectorAll('.library-health-modal .health-row.invalid').length, summary: document.querySelector('.health-summary').innerText.replace(/\s+/g, ' ').trim(), note: document.querySelector('.health-note').innerText, repairBtns: document.querySelectorAll('.library-health-modal [data-action="repair-local"]').length, cleanupBtns: document.querySelectorAll('.library-health-modal [data-action="cleanup-local-record"]').length }));
  check('library manager lists every record, marks invalid rows, and offers 修复路径 / 清理 buttons with a no-file-deletion note', hm.rows === health0.items && hm.invalidRows === health0.invalid && hm.repairBtns === health0.invalid && hm.cleanupBtns === health0.invalid && /不会删除任何磁盘文件/.test(hm.note) && /路径失效/.test(hm.summary), hm);
  await page.evaluate(() => document.querySelector('.library-health-modal [data-action="refresh-local-disk"][data-local-id="5"]').click());
  await page.waitForFunction(() => { const d = window.__epicOde.state.diskUsage['5']; return d && !d.loading && d.bytes > 1000000; }, null, { timeout: 10000 });
  const du5 = await page.evaluate(() => ({ disk: window.__epicOde.state.diskUsage['5'], rowText: (Array.from(document.querySelectorAll('.library-health-modal .health-row')).find(r => /V19/.test(r.innerText)) || {}).innerText || '' }));
  const expectedBytes = fs.statSync(FIX_EXE).size + fs.readFileSync(FIX_DIR + '/DummyGame/data.bin').length + fs.readFileSync(FIX_DIR + '/DummyGame/sub/readme.txt').length;
  check('actual disk usage is computed recursively for the game folder and displayed in the manager', du5.disk.bytes === expectedBytes && du5.disk.files === 3 && /MB/.test(du5.rowText), { bytes: du5.disk.bytes, expectedBytes, files: du5.disk.files });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v19-library-health.png') });
  await page.evaluate(() => document.querySelector('.library-health-modal [data-action="close-modal"]').click());
  await page.waitForFunction(() => !window.__epicOde.state.modal);

  /* ---------- 2. local detail: health, disk, options, shortcut, save dirs, launch args ---------- */
  await page.evaluate(() => __epicOde.openLocalDetail('5'));
  await page.waitForFunction(() => window.__epicOde.state.view === 'detail' && window.__epicOde.state.detail.mode === 'local' && !!document.querySelector('.detail-page'), null, { timeout: 8000 });
  await page.waitForFunction(() => { const d = window.__epicOde.state.diskUsage['5']; return d && !d.loading && d.bytes > 1000000; }, null, { timeout: 10000 });
  const detail0 = await page.evaluate(() => ({ title: document.querySelector('.detail-titles h1').innerText, healthTile: (Array.from(document.querySelectorAll('.local-tile')).find(t => /文件状态/.test(t.innerText)) || {}).innerText || '', diskTile: (Array.from(document.querySelectorAll('.local-tile')).find(t => /实际占用/.test(t.innerText)) || {}).innerText || '', argsTile: (Array.from(document.querySelectorAll('.local-tile')).find(t => /启动参数/.test(t.innerText)) || {}).innerText || '', shortcutTile: (Array.from(document.querySelectorAll('.local-tile')).find(t => /桌面快捷方式/.test(t.innerText)) || {}).innerText || '', optBtns: document.querySelectorAll('[data-action="open-local-options"]').length, saveDirBtns: document.querySelectorAll('[data-action="open-save-dirs"]').length }));
  check('local detail shows health, recursive disk usage, stored launch args, shortcut path, and options/save-dir buttons', /V19/.test(detail0.title) && /文件正常/.test(detail0.healthTile) && /MB/.test(detail0.diskTile) && /--seed/.test(detail0.argsTile) && /v19-fixture/.test(detail0.shortcutTile) && detail0.optBtns >= 2 && detail0.saveDirBtns >= 1, detail0);
  await page.evaluate(() => document.querySelector('.detail-actions [data-action="open-local-options"]').click());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'local-options' && !!document.getElementById('local-launch-args'), null, { timeout: 5000 });
  let opt0 = await page.evaluate(() => ({ val: document.getElementById('local-launch-args').value, text: document.querySelector('.local-options-modal').innerText.replace(/\s+/g, ' ').trim(), rebuild: !!document.getElementById('local-rebuild-shortcut') }));
  check('game options modal exposes the launch arguments field and shortcut rebuild control', opt0.val === '--seed' && opt0.rebuild && /重建桌面快捷方式/.test(opt0.text) && /存档 \/ 配置目录/.test(opt0.text), opt0.val);
  await page.evaluate(() => { document.getElementById('local-launch-args').value = '--windowed "My Save"'; document.getElementById('local-options-save').click(); });
  await page.waitForFunction(() => !window.__epicOde.state.modal, null, { timeout: 4000 });
  let gpFile = JSON.parse(fs.readFileSync(path.join(userData, 'epic-ode-game-prefs.json'), 'utf8'));
  check('saving launch arguments persists them to epic-ode-game-prefs.json', gpFile.games[FIX_KEY] && gpFile.games[FIX_KEY].args === '--windowed "My Save"', gpFile.games[FIX_KEY]);
  await page.evaluate(() => document.querySelector('.detail-actions [data-action="open-local-options"]').click());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'local-options' && !!document.getElementById('local-rebuild-shortcut'), null, { timeout: 5000 });
  await page.evaluate(() => document.getElementById('local-rebuild-shortcut').click());
  await page.waitForFunction(() => { const m = window.__epicOde.state.modal; return m && m.type === 'local-options' && !m.busy && /已重建/.test(m.message || ''); }, null, { timeout: 25000 });
  const sc = readShortcut(FIX_LNK); const fidRow = (await dbQuery('SELECT ShortcutKeyPath FROM localStore WHERE id = ?', [5]))[0];
  check('rebuilding the desktop shortcut writes a real .lnk with the game exe, working directory and saved arguments', fs.existsSync(FIX_LNK) && path.resolve(sc.target).toLowerCase() === path.resolve(FIX_EXE).toLowerCase() && sc.args === '--windowed "My Save"' && path.resolve(sc.cwd).toLowerCase() === path.resolve(FIX_DIR + '/DummyGame').toLowerCase() && fidRow.ShortcutKeyPath === FIX_LNK.replace(/\//g, '\\'), { target: sc.target, args: sc.args, cwd: sc.cwd, dbPath: fidRow.ShortcutKeyPath });
  await page.evaluate(() => document.querySelector('.local-options-modal [data-action="open-save-dirs"]').click());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'save-dirs' && document.querySelectorAll('.save-dir-row').length >= 5, null, { timeout: 5000 });
  const sd = await page.evaluate(() => ({ rows: Array.from(document.querySelectorAll('.save-dir-row')).map(r => r.innerText.replace(/\s+/g, ' ').trim()), note: document.querySelector('.save-dirs-note').innerText }));
  check('save/config directory dialog lists Documents, My Games, Saved Games, Roaming/Local AppData and the game folder', sd.rows.length >= 6 && sd.rows.some(t => /文档目录/.test(t)) && sd.rows.some(t => /My Games/.test(t)) && sd.rows.some(t => /Saved Games/.test(t)) && sd.rows.some(t => /Roaming/.test(t)) && sd.rows.some(t => /Local/.test(t)) && sd.rows.some(t => /v19-fixture/.test(t)), sd.rows.map(t => t.slice(0, 46)));
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v19-save-dirs.png') });
  await page.evaluate(() => document.querySelector('.save-dirs-modal [data-action="close-modal"]').click());
  await page.waitForFunction(() => !window.__epicOde.state.modal);

  // Launch with arguments through the real UI: cmd.exe copy receives /k echo launched>probe and stays running.
  await page.evaluate(() => document.querySelector('.detail-actions [data-action="open-local-options"]').click());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'local-options', null, { timeout: 5000 });
  await page.evaluate(probe => { document.getElementById('local-launch-args').value = '/k echo launched>' + probe + ' & ping -n 12 127.0.0.1 >nul'; document.getElementById('local-options-save').click(); }, ARGS_PROBE.replace(/\//g, '\\'));
  await page.waitForFunction(() => !window.__epicOde.state.modal, null, { timeout: 4000 });
  await page.evaluate(() => document.querySelector('.detail-actions [data-action="launch-local"]').click());
  let argsSession = false;
  try { await page.waitForFunction(key => { const d = PlaytimeTracker.debugState(); return d.active.includes(key) && d.activeSessions.some(s => s.key === key && s.source === 'app'); }, FIX_KEY, { timeout: 10000 }); argsSession = true; } catch (e) { argsSession = false; }
  await page.waitForTimeout(600);
  check('launching with custom arguments spawns the game with those arguments and starts playtime tracking', argsSession && fs.existsSync(ARGS_PROBE) && /launched/i.test(fs.readFileSync(ARGS_PROBE, 'utf8')), { running: argsSession, probe: fs.existsSync(ARGS_PROBE) });
  killDummy();
  await page.waitForFunction(() => PlaytimeTracker.runningCount() === 0, null, { timeout: 9000 });
  const ptAfterApp = await page.evaluate(key => { const d = PlaytimeTracker.debugState(); return { entry: d.games[key], active: d.active }; }, FIX_KEY);
  check('the argument-launched session ends cleanly and adds one play count and elapsed seconds', ptAfterApp.entry.playCount === 3 && ptAfterApp.entry.totalSeconds >= 121 && ptAfterApp.active.length === 0, { playCount: ptAfterApp.entry.playCount, totalSeconds: ptAfterApp.entry.totalSeconds });

  /* ---------- 3. external process monitoring (launched outside the game center) ---------- */
  await page.evaluate(() => __epicOde.navigate('/library'));
  await page.waitForFunction(() => window.__epicOde.state.view === 'library' && document.querySelectorAll('.lib-card').length >= 4, null, { timeout: 8000 });
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.show(); w.focus(); });
  await page.waitForFunction(() => GamepadUI.getStatus().windowFocused, null, { timeout: 5000 });
  await page.waitForTimeout(400);
  let ext = null;
  try {
    const child = spawn(FIX_EXE, ['/k', 'ping', '-n', '20', '127.0.0.1', '>nul'], { cwd: FIX_DIR + '/DummyGame', detached: true, stdio: 'ignore', windowsHide: true }); child.unref();
    await page.waitForFunction(key => { const d = PlaytimeTracker.debugState(); return d.activeSessions.some(s => s.key === key && s.source === 'external'); }, FIX_KEY, { timeout: 12000 });
    await page.waitForTimeout(900);
    ext = await page.evaluate(key => { const st = window.__epicOde.state; const local = st.library.items.find(i => String(i.id) === '5'); const card = document.querySelector('.lib-card[data-local-id="5"]'); return { summary: PlaytimeTracker.summaryForLocal(local), sessions: PlaytimeTracker.debugState().activeSessions, cardRunning: !!(card && card.querySelector('.lib-running')) }; }, FIX_KEY);
    await page.waitForTimeout(1800);
  } catch (e) { console.log('external launch wait failed:', e.message); }
  check('a known local game started outside the game center is detected as an external session and UI shows 正在游玩', ext && ext.summary.running === true && ext.sessions.some(s => s.key === FIX_KEY && s.source === 'external') && ext.cardRunning, ext ? { running: ext.summary.running, source: ext.sessions.map(s => s.source), cardRunning: ext.cardRunning } : null);
  killDummy();
  await page.waitForFunction(() => PlaytimeTracker.runningCount() === 0, null, { timeout: 9000 });
  const extEnd = await page.evaluate(key => { const d = PlaytimeTracker.debugState(); const e = d.games[key]; return { total: e.totalSeconds, playCount: e.playCount, lastSession: e.sessions[e.sessions.length - 1] }; }, FIX_KEY);
  check('the external session is finalized with elapsed time and marked source=external', ptAfterApp.entry && extEnd.total > ptAfterApp.entry.totalSeconds && extEnd.playCount === ptAfterApp.entry.playCount + 1 && extEnd.lastSession && extEnd.lastSession.source === 'external' && extEnd.lastSession.seconds >= 1, { before: ptAfterApp.entry.totalSeconds, after: extEnd.total, playCount: extEnd.playCount, session: extEnd.lastSession });

  /* ---------- 4. repair invalid path with DB update + data key migration ---------- */
  await page.evaluate(() => __epicOde.navigate('/library'));
  await page.waitForFunction(() => window.__epicOde.state.view === 'library' && document.querySelectorAll('.lib-card').length >= 4, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => __epicOde.openLibraryHealthModal());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'library-health', null, { timeout: 5000 });
  await page.evaluate(() => document.querySelector('.health-row [data-action="repair-local"][data-local-id="20"]').click());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'repair-local' && !!document.getElementById('repair-local-save'), null, { timeout: 5000 });
  const rep0 = await page.evaluate(() => ({ status: document.querySelector('.repair-status').innerText, install: document.getElementById('repair-install-path').value, open: document.getElementById('repair-open-path').value, note: document.querySelector('.repair-note').innerText }));
  check('repair dialog opens with the broken paths, status and a no-file-moving note', /路径失效/.test(rep0.status) && /v19-missing/.test(rep0.install) && /Spider-Man\.exe/.test(rep0.open) && /不会移动或删除任何文件/.test(rep0.note), rep0);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v19-repair-path.png') });
  await page.evaluate(() => { document.getElementById('repair-install-path').value = 'E:\\GameTools\\v19-relocate\\RelocateMe'; document.getElementById('repair-open-path').value = 'RelocateGame.exe'; document.getElementById('repair-local-save').click(); });
  await page.waitForFunction(() => !window.__epicOde.state.modal && window.__epicOde.state.libraryHealth['20'] && window.__epicOde.state.libraryHealth['20'].ok && window.__epicOde.state.library.items.some(i => String(i.id) === '20' && /v19-relocate/.test(i.installpath)), null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const repAfter = await page.evaluate(({ oldKey, newKey }) => { const st = window.__epicOde.state; const local = st.library.items.find(i => String(i.id) === '20'); const revOld = ReviewStore.all()[oldKey]; const revNew = ReviewStore.all()[newKey]; const pt = PlaytimeTracker.debugState().games; const prefs = gamePrefsFor(local); return { health: st.libraryHealth['20'], local: { installpath: local.installpath, openPath: local.openPath, shortcut: local.ShortcutKeyPath }, oldReviewGone: !revOld, newReview: revNew, oldPtGone: !pt[oldKey], newPt: pt[newKey], args: prefs.args, oldPrefsGone: Object.keys(st.gamePrefs.games).indexOf(oldKey) < 0 }; }, { oldKey: OLD_KEY, newKey: NEW_KEY });
  const repRow = (await dbQuery('SELECT installpath, openPath, ShortcutKeyPath FROM localStore WHERE id = ?', [20]))[0];
  check('saving repair updates ODE localStore and library health shows 文件正常', repRow && repRow.installpath === 'E:\\GameTools\\v19-relocate\\RelocateMe' && repRow.openPath === 'RelocateGame.exe' && repAfter.health.ok === true, { db: repRow, health: repAfter.health.label });
  check('path repair migrates playtime, rating/review and launch options to the new exe path (old keys removed)', repAfter.oldReviewGone && repAfter.newReview && repAfter.newReview.rating === 5 && repAfter.newReview.review === '迁移前评价' && repAfter.oldPtGone && repAfter.newPt && repAfter.newPt.totalSeconds === 300 && repAfter.newPt.playCount === 3 && repAfter.args === '--old-arg' && repAfter.oldPrefsGone, { review: repAfter.newReview, pt: repAfter.newPt ? { total: repAfter.newPt.totalSeconds, count: repAfter.newPt.playCount } : null, args: repAfter.args });
  let rsc = null; for (let i = 0; i < 30 && !rsc; i += 1) { try { const r = readShortcut(NEW_LNK); if (path.resolve(r.target).toLowerCase() === path.resolve(NEW_EXE).toLowerCase()) rsc = r; } catch (e) { /* still rebuilding */ } if (!rsc) await page.waitForTimeout(300); }
  check('repair also rebuilds an existing desktop shortcut to the relocated exe', rsc && path.resolve(rsc.target).toLowerCase() === path.resolve(NEW_EXE).toLowerCase(), rsc);

  /* ---------- 5. cleanup invalid record (single) without touching files/tasks ---------- */
  const beforeClean = await page.evaluate(() => ({ items: window.__epicOde.state.library.items.length, tasks: window.__epicOde.state.downloads.tasks.length, rev: ReviewStore.get('title:识质存在：豪华版/PRAGMATA Deluxe Edition') }));
  const beforeDb = { local: (await dbQuery('SELECT COUNT(*) AS n FROM localStore'))[0].n, tasks: (await dbQuery('SELECT COUNT(*) AS n FROM tasklist'))[0].n };
  await page.evaluate(() => __epicOde.openLibraryHealthModal());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'library-health', null, { timeout: 5000 });
  await page.evaluate(() => document.querySelector('.health-row [data-action="cleanup-local-record"][data-local-id="13"]').click());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'cleanup-invalid' && !!document.getElementById('cleanup-invalid-confirm'), null, { timeout: 5000 });
  const cleanModal = await page.evaluate(() => ({ text: document.querySelector('.cleanup-invalid-modal').innerText.replace(/\s+/g, ' ').trim(), titles: document.querySelectorAll('.cleanup-list li').length }));
  check('cleanup confirmation lists the record and clearly states that no files, tasks, playtime or reviews are deleted', cleanModal.titles === 1 && /不会删除任何磁盘文件/.test(cleanModal.text) && /下载历史、游玩时间、评分评价/.test(cleanModal.text), cleanModal.titles);
  await page.evaluate(() => document.getElementById('cleanup-invalid-confirm').click());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'library-health' && !window.__epicOde.state.library.items.some(i => String(i.id) === '13'), null, { timeout: 10000 });
  await page.waitForTimeout(600);
  const afterClean = await page.evaluate(() => ({ items: window.__epicOde.state.library.items.length, health13: window.__epicOde.state.libraryHealth['13'] || null, modal: window.__epicOde.state.modal.type }));
  const afterDb = { local: (await dbQuery('SELECT COUNT(*) AS n FROM localStore'))[0].n, tasks: (await dbQuery('SELECT COUNT(*) AS n FROM tasklist'))[0].n, row13: (await dbQuery('SELECT id FROM localStore WHERE id = ?', [13])).length };
  check('cleanup removes only the invalid localStore row; task history and other records are untouched', afterClean.items === beforeClean.items - 1 && afterDb.local === beforeDb.local - 1 && afterDb.row13 === 0 && afterDb.tasks === beforeDb.tasks && afterClean.modal === 'library-health', { before: beforeDb, after: afterDb, items: afterClean.items });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v19-library-health-after.png') });
  await page.evaluate(() => document.querySelector('.library-health-modal [data-action="close-modal"]').click());
  await page.waitForFunction(() => !window.__epicOde.state.modal);

  /* ---------- 6. backup export / mutate / import ---------- */
  await page.evaluate(() => { localStorage.setItem('epicOde.history.v1', JSON.stringify(['v19search', 'backupquery'])); });
  await page.evaluate(() => __epicOde.openLocalDetail('5'));
  await page.waitForFunction(() => window.__epicOde.state.view === 'detail' && window.__epicOde.state.detail.mode === 'local', null, { timeout: 8000 });
  await page.evaluate(() => document.querySelector('.detail-actions [data-action="open-local-options"]').click());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'local-options', null, { timeout: 5000 });
  await page.evaluate(() => { document.getElementById('local-launch-args').value = '--windowed "My Save"'; document.getElementById('local-options-save').click(); });
  await page.waitForFunction(() => !window.__epicOde.state.modal, null, { timeout: 4000 });
  await page.waitForTimeout(300);
  const beforeExport = await page.evaluate(key => ({ pt: PlaytimeTracker.debugState().games[key], review: ReviewStore.all()[key], args: gamePrefsFor(window.__epicOde.state.library.items.find(i => String(i.id) === '5')).args, prefs: JSON.parse(localStorage.getItem('epicOde.prefs.v1') || '{}') }), FIX_KEY);
  const exp = await page.evaluate(path => __epicOde.exportLocalBackupTo(path), BACKUP);
  await page.waitForTimeout(200);
  const bj = JSON.parse(fs.readFileSync(BACKUP, 'utf8'));
  check('export writes a versioned JSON backup containing playtime, rating/review, launch options, search history and preferences', fs.existsSync(BACKUP) && bj.format === 'ode-game-center-local-backup' && bj.version === 1 && exp.counts.playtimeGames >= 4 && bj.data.playtime.games[FIX_KEY] && bj.data.playtime.games[FIX_KEY].totalSeconds === beforeExport.pt.totalSeconds && bj.data.reviews.games[FIX_KEY] && bj.data.reviews.games[FIX_KEY].rating === 4 && bj.data.reviews.games[FIX_KEY].review === 'v1.9 fixture review' && bj.data.gamePrefs.games[FIX_KEY].args === '--windowed "My Save"' && Array.isArray(bj.data.searchHistory) && bj.data.searchHistory.includes('v19search') && bj.data.prefs && typeof bj.data.prefs.installPath === 'string', { bytes: fs.statSync(BACKUP).size, counts: exp.counts });
  // mutate all relevant local data
  await page.evaluate(key => { PlaytimeTracker.replaceData({ version: 1, games: {}, activeSessions: [] }); ReviewStore.save(key, { rating: 1, review: 'changed after export' }); window.__epicOde.state.gamePrefs.games[key].args = '--changed'; localStorage.setItem('epicOde.prefs.v1', JSON.stringify({ installPath: 'Z:\\changed-install', downloadPath: 'Z:\\changed-download', removeInstaller: false, createShortcut: false })); localStorage.setItem('epicOde.history.v1', JSON.stringify(['changed'])); }, FIX_KEY);
  await page.waitForTimeout(250);
  const mutated = await page.evaluate(key => ({ rating: ReviewStore.get(key).rating, review: ReviewStore.get(key).review, seconds: PlaytimeTracker.debugState().games[key] ? PlaytimeTracker.debugState().games[key].totalSeconds : 0, args: window.__epicOde.state.gamePrefs.games[key].args }), FIX_KEY);
  check('local data was changed after export (to prove import really restores it)', mutated.rating === 1 && mutated.seconds === 0 && mutated.args === '--changed', mutated);
  await page.evaluate(path => __epicOde.stageImportBackupFrom(path), BACKUP);
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'backup-import' && !!document.getElementById('import-backup-confirm'), null, { timeout: 5000 });
  const bim = await page.evaluate(() => ({ text: document.querySelector('.backup-import-modal').innerText.replace(/\s+/g, ' ').trim(), preview: document.querySelectorAll('.backup-preview-tile').length }));
  check('import shows a confirmation with preview counts and warns that current local data will be overwritten', bim.preview === 4 && /将覆盖本机当前的游玩时间、评分评价、启动参数/.test(bim.text) && /不会修改 ODE 账号/.test(bim.text), bim.preview);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v19-backup-import.png') });
  await page.evaluate(() => document.getElementById('import-backup-confirm').click());
  await page.waitForFunction(() => !window.__epicOde.state.modal, null, { timeout: 6000 });
  await page.waitForTimeout(600);
  const restored = await page.evaluate(key => ({ pt: PlaytimeTracker.debugState().games[key], rating: ReviewStore.get(key).rating, review: ReviewStore.get(key).review, args: gamePrefsFor(window.__epicOde.state.library.items.find(i => String(i.id) === '5')).args, prefs: JSON.parse(localStorage.getItem('epicOde.prefs.v1') || '{}'), history: JSON.parse(localStorage.getItem('epicOde.history.v1') || '[]'), savedPrefs: window.__epicOde.state.prefs }), FIX_KEY);
  check('import restores playtime, rating/review, launch arguments, search history and preferences', restored.pt && restored.pt.totalSeconds === beforeExport.pt.totalSeconds && restored.pt.playCount === beforeExport.pt.playCount && restored.rating === 4 && restored.review === 'v1.9 fixture review' && restored.args === '--windowed "My Save"' && restored.prefs.installPath === bj.data.prefs.installPath && restored.prefs.downloadPath === bj.data.prefs.downloadPath && restored.prefs.installPath !== 'Z:\\changed-install' && restored.history.includes('v19search'), { total: restored.pt ? restored.pt.totalSeconds : null, rating: restored.rating, args: restored.args, prefs: restored.prefs.installPath, expectedPrefs: bj.data.prefs.installPath, history: restored.history });
  const diskPrefs = JSON.parse(fs.readFileSync(path.join(userData, 'epic-ode-game-prefs.json'), 'utf8')); const diskRev = JSON.parse(fs.readFileSync(path.join(userData, 'epic-ode-reviews.json'), 'utf8')); const diskPt = JSON.parse(fs.readFileSync(path.join(userData, 'epic-ode-playtime.json'), 'utf8'));
  check('import persists restored data to disk files', diskPrefs.games[FIX_KEY].args === '--windowed "My Save"' && diskRev.games[FIX_KEY].rating === 4 && diskPt.games[FIX_KEY].totalSeconds === beforeExport.pt.totalSeconds, { args: diskPrefs.games[FIX_KEY].args, rating: diskRev.games[FIX_KEY].rating, total: diskPt.games[FIX_KEY].totalSeconds });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded, null, { timeout: 15000 });
  await page.evaluate(() => __epicOde.navigate('/library'));
  await page.waitForFunction(() => window.__epicOde.state.view === 'library' && document.querySelectorAll('.lib-card').length >= 4, null, { timeout: 8000 });
  await page.waitForTimeout(1000);
  const afterReload = await page.evaluate(key => ({ rating: ReviewStore.get(key).rating, review: ReviewStore.get(key).review, pt: PlaytimeTracker.debugState().games[key], args: gamePrefsFor(window.__epicOde.state.library.items.find(i => String(i.id) === '5')).args, prefs: JSON.parse(localStorage.getItem('epicOde.prefs.v1') || '{}') }), FIX_KEY);
  check('restored data survives a full app reload (implemented reload)', afterReload.rating === 4 && afterReload.review === 'v1.9 fixture review' && afterReload.pt && afterReload.pt.totalSeconds === beforeExport.pt.totalSeconds && afterReload.args === '--windowed "My Save"', { rating: afterReload.rating, total: afterReload.pt ? afterReload.pt.totalSeconds : null, args: afterReload.args });
  fs.writeFileSync(BAD_BACKUP, '{"format":"bogus","version":999,"data":{}}');
  const badResult = await page.evaluate(path => __epicOde.stageImportBackupFrom(path).then(() => 'resolved').catch(e => String(e && e.message || e)), BAD_BACKUP);
  const badModal = await page.evaluate(() => window.__epicOde.state.modal);
  check('an invalid backup file is rejected without opening a confirmation modal or changing data', /不是有效/.test(badResult) && badModal === null, badResult);

  /* ---------- 7. background poll throttling ---------- */
  await page.waitForFunction(() => window.__epicOde.state.view === 'library' && !window.__epicOde.state.modal, null, { timeout: 8000 });
  await app.evaluate(({ BrowserWindow }) => { const main = BrowserWindow.getAllWindows()[0]; const other = new BrowserWindow({ width: 340, height: 220, show: true, title: 'V19 Focus Shift' }); global.__v19Focus = other; other.focus(); });
  await page.waitForFunction(() => !GamepadUI.getStatus().windowFocused && GamepadUI.getStatus().loopMode === 'timer', null, { timeout: 6000 });
  await page.waitForTimeout(500);
  const bg = await page.evaluate(() => ({ gp: GamepadUI.getStatus(), pt: PlaytimeTracker.debugState() }));
  check('when the ODE window is not focused: gamepad loop drops from rAF to a ~350-600ms timer and idle process polling drops to 4s', bg.gp.loopMode === 'timer' && bg.gp.loopDelay >= 300 && bg.pt.background === true && bg.pt.nextPollDelay === 4000, { loopMode: bg.gp.loopMode, loopDelay: bg.gp.loopDelay, nextPollDelay: bg.pt.nextPollDelay, lastPollMode: bg.pt.lastPollMode });
  await app.evaluate(({ BrowserWindow }) => { if (global.__v19Focus && !global.__v19Focus.isDestroyed()) global.__v19Focus.close(); const main = BrowserWindow.getAllWindows()[0]; main.show(); main.focus(); });
  await page.waitForFunction(() => GamepadUI.getStatus().windowFocused && GamepadUI.getStatus().loopMode === 'raf', null, { timeout: 6000 });
  await page.waitForTimeout(400);
  const fg = await page.evaluate(() => ({ gp: GamepadUI.getStatus(), pt: PlaytimeTracker.debugState() }));
  check('when focus returns: gamepad resumes rAF and foreground idle polling returns to 1.1s', fg.gp.loopMode === 'raf' && fg.gp.loopDelay === 16 && fg.pt.background === false && fg.pt.nextPollDelay === 1100, { loopMode: fg.gp.loopMode, nextPollDelay: fg.pt.nextPollDelay });

  /* ---------- 8. cleanup all remaining invalid records ---------- */
  await page.evaluate(() => __epicOde.openLibraryHealthModal());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'library-health' && !!document.querySelector('.library-health-modal [data-action="cleanup-invalid-all"]'), null, { timeout: 5000 });
  const invBefore = await page.evaluate(() => ({ invalid: document.querySelectorAll('.library-health-modal .health-row.invalid').length, normal: document.querySelectorAll('.library-health-modal .health-row:not(.invalid)').length, btn: document.querySelector('.library-health-modal [data-action="cleanup-invalid-all"]').innerText.trim() }));
  await page.evaluate(() => document.querySelector('.library-health-modal [data-action="cleanup-invalid-all"]').click());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'cleanup-invalid' && !!document.getElementById('cleanup-invalid-confirm'), null, { timeout: 5000 });
  const allTitles = await page.evaluate(() => document.querySelectorAll('.cleanup-list li').length);
  await page.evaluate(() => document.getElementById('cleanup-invalid-confirm').click());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'library-health' && !document.querySelector('.library-health-modal .health-row.invalid') && !document.querySelector('.library-health-modal [data-action="cleanup-invalid-all"]'), null, { timeout: 12000 });
  const afterAll = await page.evaluate(() => ({ items: window.__epicOde.state.library.items.map(i => String(i.id)), valid: document.querySelectorAll('.library-health-modal .health-row.invalid').length === 0, rows: document.querySelectorAll('.library-health-modal .health-row').length }));
  const dbAll = (await dbQuery('SELECT COUNT(*) AS n FROM localStore'))[0].n; const dbTasksAll = (await dbQuery('SELECT COUNT(*) AS n FROM tasklist'))[0].n;
  check('清理全部失效 removes all invalid rows in one confirmation, keeps every valid game and leaves download tasks intact', invBefore.invalid === allTitles && afterAll.items.length === invBefore.normal && afterAll.valid && afterAll.rows === invBefore.normal && dbAll === invBefore.normal && dbTasksAll === beforeDb.tasks && afterAll.items.includes('5') && afterAll.items.includes('20') && afterAll.items.includes('21') && afterAll.items.includes('22'), { invalidBefore: invBefore.invalid, titles: allTitles, remaining: afterAll.items, localDb: dbAll, tasksDb: dbTasksAll });
  await page.evaluate(() => document.querySelector('.library-health-modal [data-action="close-modal"]').click());
  check('no page/console errors during v1.9 feature checks', errors.length === 0, errors.slice(0, 4));

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'v19-features-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('V1.9 FEATURE REGRESSION PASSED');
  killDummy();
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' })); await new Promise(r => setTimeout(r, 1800)); process.exit(0);
}
main().catch(err => { try { killDummy(); } catch (e) {} console.error('V1.9 FEATURE REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
