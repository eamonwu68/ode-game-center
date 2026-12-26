#!/usr/bin/env node
/**
 * v1.7 regression: controller focus stealing fix.
 * Requires an isolated dev runtime/userData. localStore id 20 is pointed at a harmless
 * E:/GameTools/gamepad-fixture/DummyGame/DummyGame.exe (a copy of cmd.exe) so launchLocal()
 * starts a real process that PlaytimeTracker can detect and taskkill can end.
 * Verifies:
 *  - when the app window loses focus, all gamepad buttons are ignored and held buttons cannot
 *    act on focus return until released;
 *  - while a launched game is running (even if the ODE window is brought to the foreground),
 *    gamepad input stays suspended and cannot open other games/pages;
 *  - after the game exits and the pad is neutral, controller navigation resumes normally.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const { _electron: electron } = require(process.env.PLAYWRIGHT_CORE || path.join(ROOT, '..', 'moondeck', 'node_modules', 'playwright-core'));
const exe = process.env.ODE_RUNTIME_EXE || 'E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe';
const userData = process.env.ODE_TEST_USERDATA || 'E:/GameTools/epic-ode-dev/userdata';
const dummyExe = 'E:/GameTools/gamepad-fixture/DummyGame/DummyGame.exe';
const results = [];
function check(name, pass, extra) {
  results.push({ name, pass: !!pass, extra: extra === undefined ? '' : extra });
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''));
  if (!pass) throw new Error('Check failed: ' + name);
}
const MOCK = function () {
  const m = { connected: false, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
  window.__mockPad = { connect: function () { m.connected = true; }, disconnect: function () { m.connected = false; }, setButton: function (i, p) { m.buttons[i] = { pressed: !!p, value: p ? 1 : 0 }; }, setAxis: function (i, v) { m.axes[i] = v; } };
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: function () {
    return m.connected ? [{ index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', connected: true, mapping: 'standard', timestamp: performance.now(), buttons: m.buttons, axes: m.axes }, null, null, null] : [null, null, null, null];
  } });
};
async function main() {
  if (/Roaming[\\/]+ODE 多功能助手/i.test(userData)) throw new Error('Refusing to run against the real ODE profile');
  if (!fs.existsSync(dummyExe)) throw new Error('Missing dummy DummyGame.exe fixture at ' + dummyExe);
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = []; page.on('pageerror', e => errors.push('PAGE ' + (e.stack || e))); page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  await page.context().addInitScript(`(${MOCK.toString()})();`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library', null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => __mockPad.connect());
  await page.waitForFunction(() => GamepadUI.getStatus().inputMode === 'gamepad' && document.activeElement && document.activeElement.classList.contains('gp-focused'), null, { timeout: 5000 });
  await page.waitForTimeout(350);
  const snap = async () => page.evaluate(() => {
    const st = GamepadUI.getStatus(), s = __epicOde.state, a = document.activeElement;
    return { view: s.view, modal: s.modal && s.modal.type, lib: s.library.items.length, detMode: s.detail && s.detail.mode, detId: s.detail && s.detail.id, running: PlaytimeTracker.runningCount(), busy: PlaytimeTracker.busyCount(), focusAction: a && a.getAttribute && a.getAttribute('data-action'), focusCls: a && a.className, gpFocus: document.querySelectorAll('.gp-focused').length, vk: !!document.getElementById('gp-vk-layer'), help: !!document.getElementById('gp-help-layer'), bodyMode: document.body.classList.contains('gamepad-mode'), statusLabel: document.querySelector('#gp-status-btn .gp-status-label') ? document.querySelector('#gp-status-btn .gp-status-label').innerText : '', statusTitle: document.getElementById('gp-status-btn') ? document.getElementById('gp-status-btn').title : '', hasFocus: document.hasFocus(), st };
  });
  const press = async (i, ms, rest) => { await page.evaluate(i => __mockPad.setButton(i, true), i); await page.waitForTimeout(ms || 80); await page.evaluate(i => __mockPad.setButton(i, false), i); await page.waitForTimeout(rest || 110); };
  const base = await snap();
  check('baseline: pad connected, controller mode focused in Library with 9 games', base.st.connected && base.st.inputMode === 'gamepad' && base.view === 'library' && base.modal === null && base.lib === 9 && base.gpFocus >= 1 && !base.st.suspended, base);

  // A. Another window takes focus (e.g. the launched game): controller must not touch the app.
  await app.evaluate(({ BrowserWindow }) => {
    const main = BrowserWindow.getAllWindows()[0];
    const other = new BrowserWindow({ width: 360, height: 220, show: true, title: 'Gamepad Suspension Focus Shift' });
    global.__suspendFocusWindow = other;
    other.focus();
  });
  await page.waitForFunction(() => !GamepadUI.getStatus().windowFocused && GamepadUI.getStatus().suspended, null, { timeout: 6000 });
  await page.waitForTimeout(350);
  const blurred = await snap();
  check('blurring the ODE window suspends the gamepad and exits controller mode', blurred.st.suspended === true && blurred.st.suspendReason === 'blur' && blurred.st.inputMode === 'keyboard' && blurred.st.windowFocused === false && blurred.bodyMode === false && blurred.gpFocus === 0, blurred);
  // Press many dangerous buttons while unfocused (A, X, RB, Y, B, Dpad right, Start, View, LB, Dpad down, right stick).
  for (const b of [0, 2, 5, 3, 1, 15, 9, 8, 4, 13]) await press(b, 75, 100);
  await page.evaluate(() => { __mockPad.setAxis(2, 0.9); }); await page.waitForTimeout(250); await page.evaluate(() => { __mockPad.setAxis(2, 0); });
  await page.waitForTimeout(250);
  const afterUnfocused = await snap();
  check('while unfocused, A/X/RB/Y/B/Start/View/LB/D-pad/right-stick are ignored: no page change, no modal, no VK/help, no other game opened', afterUnfocused.view === 'library' && afterUnfocused.modal === null && afterUnfocused.detMode === base.detMode && afterUnfocused.detId === base.detId && afterUnfocused.vk === false && afterUnfocused.help === false && afterUnfocused.lib === 9 && afterUnfocused.running === 0 && afterUnfocused.gpFocus === 0, afterUnfocused);
  // Hold A while restoring focus; held button must not act until released.
  await page.evaluate(() => __mockPad.setButton(0, true));
  await page.waitForTimeout(150);
  await app.evaluate(({ BrowserWindow }) => {
    if (global.__suspendFocusWindow && !global.__suspendFocusWindow.isDestroyed()) global.__suspendFocusWindow.close();
    const main = BrowserWindow.getAllWindows()[0]; main.show(); main.focus();
  });
  await page.waitForFunction(() => GamepadUI.getStatus().windowFocused === true, null, { timeout: 6000 });
  await page.waitForTimeout(650);
  const heldOnReturn = await snap();
  check('after focus returns with A still held, the held button does nothing (resume waits for neutral)', heldOnReturn.st.suspended === false && heldOnReturn.st.resumeNeedsNeutral === true && heldOnReturn.view === 'library' && heldOnReturn.modal === null && heldOnReturn.lib === 9, heldOnReturn);
  check('held-on-return state: still Library, no modal/detail change, controller mode not re-engaged yet', heldOnReturn.view === 'library' && heldOnReturn.modal === null && heldOnReturn.detId === base.detId && heldOnReturn.detMode === base.detMode && heldOnReturn.st.inputMode === 'keyboard' && heldOnReturn.gpFocus === 0, { view: heldOnReturn.view, modal: heldOnReturn.modal, st: heldOnReturn.st, gpFocus: heldOnReturn.gpFocus });
  await page.evaluate(() => __mockPad.setButton(0, false));
  await page.waitForFunction(() => !GamepadUI.getStatus().resumeNeedsNeutral, null, { timeout: 3000 });
  await page.waitForTimeout(200);
  await press(5, 85, 140); // RB: library -> downloads
  await page.waitForFunction(() => __epicOde.state.view === 'downloads', null, { timeout: 5000 });
  const resumed = await snap();
  check('after releasing the held button, a fresh RB press works again (Library → Downloads)', resumed.view === 'downloads' && resumed.st.suspended === false && resumed.st.resumeNeedsNeutral === false, { view: resumed.view, st: resumed.st });

  // B. While a game launched by the app is running, gamepad input stays suspended even if the ODE window is focused.
  await page.evaluate(() => __epicOde.navigate('/library'));
  await page.waitForFunction(() => __epicOde.state.view === 'library' && !GamepadUI.getStatus().resumeNeedsNeutral, null, { timeout: 5000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => __epicOde.launchLocal('20'));
  let running = false;
  try { await page.waitForFunction(() => PlaytimeTracker.runningCount() === 1, null, { timeout: 10000 }); running = true; } catch (e) { running = false; }
  const launchedSnap = await snap();
  check('launchLocal starts the dummy game and PlaytimeTracker enters running state (busy/suspended immediately)', running && launchedSnap.running === 1 && launchedSnap.busy === 1, launchedSnap);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.show(); w.focus(); });
  await page.waitForFunction(() => GamepadUI.getStatus().windowFocused === true, null, { timeout: 6000 });
  await page.waitForTimeout(500);
  const runningFocused = await snap();
  check('while the game runs and the ODE window is foreground, gamepad is suspended with reason game and UI shows 已暂停', runningFocused.running === 1 && runningFocused.st.suspended === true && runningFocused.st.suspendReason === 'game' && runningFocused.st.gameBusy === true && runningFocused.st.inputMode === 'keyboard' && runningFocused.statusLabel === '已暂停' && runningFocused.gpFocus === 0, runningFocused);
  for (const b of [0, 2, 5, 4, 3, 1, 15, 13, 9, 8]) await press(b, 75, 95);
  await page.waitForTimeout(350);
  const afterGameButtons = await snap();
  check('gameplay controller inputs (A/X/RB/LB/Y/B/D-pad/Start/View) are ignored while the game runs: no new page/modal/game', afterGameButtons.view === 'library' && afterGameButtons.modal === null && afterGameButtons.detMode === base.detMode && afterGameButtons.lib === 9 && afterGameButtons.running === 1 && afterGameButtons.vk === false && afterGameButtons.help === false, afterGameButtons);
  check('status chip stays paused during gameplay (no focus ring, pointer mode remains)', afterGameButtons.st.suspended === true && afterGameButtons.st.suspendReason === 'game' && afterGameButtons.gpFocus === 0 && afterGameButtons.bodyMode === false, { st: afterGameButtons.st, gpFocus: afterGameButtons.gpFocus, bodyMode: afterGameButtons.bodyMode });

  // End the dummy game; tracker should settle, suspension should lift once neutral, and controller should work again.
  try { execFileSync('taskkill', ['/IM', 'DummyGame.exe', '/F'], { stdio: 'ignore', windowsHide: true }); } catch (e) { /* already gone */ }
  await page.waitForFunction(() => PlaytimeTracker.runningCount() === 0 && PlaytimeTracker.busyCount() === 0, null, { timeout: 12000 });
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.show(); w.focus(); });
  await page.waitForFunction(() => GamepadUI.getStatus().windowFocused === true && !GamepadUI.getStatus().suspended && !GamepadUI.getStatus().resumeNeedsNeutral, null, { timeout: 7000 });
  await page.waitForTimeout(350);
  const ended = await snap();
  check('after the game exits: PlaytimeTracker settles to 0, gamepad suspension lifts, UI returns to normal connected state', ended.running === 0 && ended.busy === 0 && ended.st.suspended === false && ended.st.resumeNeedsNeutral === false && ended.st.gameBusy === false && ended.st.suspendReason === '', ended);
  await press(5, 85, 140); // RB: library -> downloads
  await page.waitForFunction(() => __epicOde.state.view === 'downloads', null, { timeout: 5000 });
  const resumedAfterGame = await snap();
  check('after the game exits a fresh RB press controls the app again (Library → Downloads)', resumedAfterGame.view === 'downloads' && resumedAfterGame.st.suspended === false && resumedAfterGame.st.inputMode === 'gamepad', { view: resumedAfterGame.view, st: resumedAfterGame.st });
  check('no page/console errors during suspension checks', errors.length === 0, errors.slice(0, 3));

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'gamepad-suspend-v1.7-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('GAMEPAD SUSPENSION REGRESSION PASSED');
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' })); await new Promise(r => setTimeout(r, 1800)); process.exit(0);
}
main().catch(err => { console.error('GAMEPAD SUSPENSION REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
