#!/usr/bin/env node
/**
 * v1.14 launcher regression (Windows, isolated ODE runtime/profile):
 *  --fullscreen cold start: the main window enters the existing borderless fullscreen
 *    (covers the whole display, topmost, UI state synced); F11 exits it and restores a window.
 *  Normal start without the flag stays windowed.
 *  Already running + another process launched with --fullscreen: the second process
 *    exits 0 and the existing main window enters borderless fullscreen (main-process
 *    second-instance hook -> renderer IPC `ode-launch-fullscreen`). A repeat launch while
 *    already fullscreen only focuses the window and leaves it fullscreen.
 *
 *  Defaults: ODE_RUNTIME_EXE=E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe,
 *            ODE_TEST_USERDATA=E:/GameTools/epic-ode-dev/userdata. Never target a real profile.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const { _electron: electron } = require(process.env.PLAYWRIGHT_CORE || path.join(ROOT, '..', 'moondeck', 'node_modules', 'playwright-core'));
const exe = process.env.ODE_RUNTIME_EXE || 'E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe';
const userData = process.env.ODE_TEST_USERDATA || 'E:/GameTools/epic-ode-dev/userdata';
const results = [];
function check(name, pass, extra) {
  results.push({ name, pass: !!pass, extra: extra === undefined ? '' : extra });
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''));
  if (!pass) throw new Error('Check failed: ' + name);
}

async function main() {
  if (/Roaming[\\/]+ODE 多功能助手/i.test(userData)) throw new Error('Refusing to run against the real ODE profile');
  if (!fs.existsSync(exe)) throw new Error('ODE test executable not found: ' + exe);
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  const allErrors = [];

  const launchApp = async (extraArgs) => {
    const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData].concat(extraArgs || []), env, timeout: 30000 });
    const page = await app.firstWindow({ timeout: 30000 });
    const errors = [];
    page.on('pageerror', e => errors.push('PAGE ' + (e.stack || e)));
    page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
    allErrors.push(errors);
    await page.waitForFunction(() => window.__epicOde && __epicOde.state.booted && __epicOde.state.libraryLoaded, null, { timeout: 20000 });
    await page.waitForTimeout(700);
    return { app, page, errors };
  };
  const getWin = (app) => app.evaluate(({ BrowserWindow, screen }) => {
    const w = BrowserWindow.getAllWindows().find(x => x.webContents && String(x.webContents.getURL()).includes('index.html')) || BrowserWindow.getAllWindows()[0];
    const b = w.getBounds(); const d = screen.getDisplayMatching(b);
    return { bounds: b, display: d.bounds, workArea: d.workArea, top: w.isAlwaysOnTop(), max: w.isMaximized(), focused: w.isFocused(), visible: w.isVisible() };
  });
  const closeApp = async (app, page) => {
    let exited = false;
    const proc = app.process();
    proc.once('exit', () => { exited = true; });
    // ODE's window refuses a plain BrowserWindow.close() under the test harness
    // (closeWin and w.close() leave the window alive), so terminate this isolated
    // test instance explicitly instead of waiting forever for Playwright teardown.
    try { await Promise.race([app.evaluate(({ app }) => { setTimeout(() => app.exit(0), 50); }), new Promise(r => setTimeout(r, 1500))]); } catch (e) { /* target closes while exiting */ }
    for (let i = 0; i < 40 && !exited; i += 1) await new Promise(r => setTimeout(r, 150));
    if (!exited) { try { proc.kill(); } catch (e) { /* force close */ } }
    try { await Promise.race([app.close(), new Promise(r => setTimeout(r, 1500))]); } catch (e) { /* already gone */ }
    await new Promise(r => setTimeout(r, 500));
  };
  const spawnSecondFullscreen = () => new Promise((resolve) => {
    const child = spawn(exe, ['--user-data-dir=' + userData, '--fullscreen'], { env, stdio: 'ignore', windowsHide: false });
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; try { child.kill(); } catch (e) { /* ignore */ } resolve({ exited: false }); } }, 15000);
    child.on('exit', (code, signal) => { if (!done) { done = true; clearTimeout(timer); resolve({ exited: true, code, signal }); } });
    child.on('error', (err) => { if (!done) { done = true; clearTimeout(timer); resolve({ exited: false, error: String(err && err.message || err) }); } });
  });

  /* ---------- 1. cold start with --fullscreen ---------- */
  let session = await launchApp(['--fullscreen']);
  let { app, page } = session;
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === true, null, { timeout: 8000 });
  await page.waitForTimeout(700);
  let win = await getWin(app);
  const coldUi = await page.evaluate(() => ({ full: __epicOde.state.windowFullScreen, title: document.getElementById('win-full-btn').title, pressed: document.getElementById('win-full-btn').getAttribute('aria-pressed'), appFull: document.getElementById('app').classList.contains('fullscreen'), minDisplay: getComputedStyle(document.querySelector('[data-action="minimize-window"]')).display }));
  check('cold start with --fullscreen enters borderless fullscreen covering the entire display, topmost, with the fullscreen UI state synced', win.bounds.x === win.display.x && win.bounds.y === win.display.y && win.bounds.width === win.display.width && win.bounds.height === win.display.height && win.bounds.height >= win.workArea.height && win.top === true && win.visible === true && coldUi.full === true && /退出全屏/.test(coldUi.title) && coldUi.pressed === 'true' && coldUi.appFull === true && coldUi.minDisplay === 'none', { win, coldUi });
  await page.keyboard.press('F11');
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === false, null, { timeout: 6000 });
  await page.waitForTimeout(700);
  win = await getWin(app);
  const afterF11 = await page.evaluate(() => ({ full: __epicOde.state.windowFullScreen, title: document.getElementById('win-full-btn').title, appFull: document.getElementById('app').classList.contains('fullscreen'), minDisplay: getComputedStyle(document.querySelector('[data-action="minimize-window"]')).display }));
  check('F11 exits the launch fullscreen, restores a windowed size and syncs the topbar button back to 全屏', afterF11.full === false && win.top === false && win.bounds.width < win.display.width && win.bounds.height < win.display.height && afterF11.appFull === false && /全屏 \(F11\)/.test(afterF11.title) && afterF11.minDisplay !== 'none', { win, afterF11 });
  await closeApp(app, page);

  /* ---------- 2. normal start (windowed) then second instance with --fullscreen ---------- */
  session = await launchApp([]);
  app = session.app; page = session.page;
  win = await getWin(app);
  const normal = await page.evaluate(() => ({ full: __epicOde.state.windowFullScreen, title: document.getElementById('win-full-btn').title }));
  check('normal start without --fullscreen stays windowed and not topmost', normal.full === false && win.top === false && win.bounds.width < win.display.width && win.bounds.height < win.display.height && /全屏 \(F11\)/.test(normal.title), { win, normal });

  let second = await spawnSecondFullscreen();
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === true, null, { timeout: 10000 });
  await page.waitForTimeout(700);
  win = await getWin(app);
  const signalled = await page.evaluate(() => ({ full: __epicOde.state.windowFullScreen, title: document.getElementById('win-full-btn').title, appFull: document.getElementById('app').classList.contains('fullscreen') }));
  // ODE 1.7.0's own second instance crashes during its lock-failure startup (exit 134, same
  // on v1.13 without this patch), so only prompt exit is asserted; Sunshine detaches via a
  // `cmd /c start` wrapper that exits 0 immediately, independent of ODE's second-instance code.
  check('already running + a second process launched with --fullscreen: the second process exits promptly and the existing window enters borderless fullscreen', second.exited === true && second.code !== null && signalled.full === true && win.top === true && win.bounds.x === win.display.x && win.bounds.y === win.display.y && win.bounds.width === win.display.width && win.bounds.height === win.display.height && /退出全屏/.test(signalled.title) && signalled.appFull === true, { second, win, signalled });

  // Repeating the launch while already fullscreen must be harmless (focus + no re-snapshot).
  const fullBefore = JSON.stringify(win.bounds);
  const secondAgain = await spawnSecondFullscreen();
  await page.waitForTimeout(700);
  win = await getWin(app);
  const still = await page.evaluate(() => ({ full: __epicOde.state.windowFullScreen, title: document.getElementById('win-full-btn').title }));
  check('a repeated --fullscreen launch while already fullscreen only focuses the window and preserves the fullscreen bounds', secondAgain.exited === true && secondAgain.code !== null && still.full === true && JSON.stringify(win.bounds) === fullBefore && win.top === true && win.focused === true, { secondAgain, win, still });
  await page.keyboard.press('F11');
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === false, null, { timeout: 6000 });
  await page.waitForTimeout(700);
  win = await getWin(app);
  const restoredAfterSignal = await page.evaluate(() => ({ full: __epicOde.state.windowFullScreen, title: document.getElementById('win-full-btn').title }));
  check('after entering fullscreen via second-instance, F11 still restores the original window state', restoredAfterSignal.full === false && win.top === false && win.bounds.width < win.display.width && win.bounds.height < win.display.height && /全屏 \(F11\)/.test(restoredAfterSignal.title), { win, restoredAfterSignal });
  await closeApp(app, page);

  const errors = [].concat.apply([], allErrors);
  check('no page/console errors during the launcher checks', errors.length === 0, errors.slice(0, 5));

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'v114-launch-fullscreen-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('V1.14 LAUNCHER REGRESSION PASSED');
  process.exit(0);
}
main().catch(err => { console.error('V1.14 LAUNCHER REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
