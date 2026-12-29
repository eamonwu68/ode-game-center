#!/usr/bin/env node
/**
 * v2.0.3 regression (Windows, isolated ODE runtime/profile):
 *  On a genre/ranking Store page, select a specific game card and scroll the
 *  main list down; press A to open its detail; press B to go back to the list.
 *  The same game card must be focused again and the same vertical scroll
 *  position restored.
 *
 *  (Since v2.0.4, leaving the detail with RT/LT and coming back to 商城 returns
 *   to the detail page itself — that is covered by v204-features-e2e.mjs.)
 *
 * Defaults: ODE_RUNTIME_EXE=E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe,
 *           ODE_TEST_USERDATA=E:/GameTools/epic-ode-dev/userdata. Never target a real profile.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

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
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function main() {
  if (/Roaming[\\/]+ODE 多功能助手/i.test(userData)) throw new Error('Refusing to run against the real ODE profile');
  if (!fs.existsSync(exe)) throw new Error('ODE test executable not found: ' + exe);
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE ' + (e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('CONSOLE ' + m.text()); });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.booted && __epicOde.state.libraryLoaded, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  await page.context().addInitScript(function mockXboxGamepad() {
    const pad = { connected: false, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
    window.__mockPad = { connect() { pad.connected = true; }, disconnect() { pad.connected = false; }, setButton(i, pressed, value) { pad.buttons[i] = { pressed: !!pressed || (value || 0) > 0.5, value: value !== undefined ? value : (pressed ? 1 : 0) }; }, setAxis(i, v) { pad.axes[i] = v; } };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: function () { const snapshot = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', connected: pad.connected, mapping: 'standard', timestamp: performance.now(), buttons: pad.buttons.map(b => ({ pressed: b.pressed, value: b.value })), axes: pad.axes.slice(), vibrationActuator: { playEffect: () => Promise.resolve('complete') } }; return pad.connected ? [snapshot, null, null, null] : [null, null, null, null]; } });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.booted && __epicOde.state.libraryLoaded, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__mockPad.connect());
  await page.waitForFunction(() => GamepadUI.getStatus().connected === true && GamepadUI.getStatus().inputMode === 'gamepad', null, { timeout: 6000 });
  await page.waitForTimeout(400);
  const BTN = { A: 0, B: 1 };
  const press = async (idx, holdMs, restMs) => {
    await page.evaluate((i) => window.__mockPad.setButton(i, false, 1), idx);
    await page.waitForTimeout(holdMs === undefined ? 90 : holdMs);
    await page.evaluate((i) => window.__mockPad.setButton(i, false, 0), idx);
    await page.waitForTimeout(restMs === undefined ? 300 : restMs);
  };

  await page.evaluate(() => __epicOde.navigate('/browse?cat=438&rank=views_week'));
  await page.waitForFunction(() => { const b = __epicOde.state.browse; return __epicOde.state.view === 'browse' && b.cat === '438' && b.ranking === 'views_week' && !b.loading && document.querySelectorAll('.browse-page [data-game-card]').length >= 8; }, null, { timeout: 25000 });
  await page.waitForTimeout(350);
  const target = await page.evaluate(() => {
    const main = document.getElementById('main');
    const cards = Array.from(document.querySelectorAll('.browse-page [data-game-card]'));
    const card = cards[Math.min(12, cards.length - 1)];
    const rect = card.getBoundingClientRect();
    const mr = main.getBoundingClientRect();
    main.scrollTop = Math.max(0, main.scrollTop + (rect.top - mr.top) - (main.clientHeight - rect.height) / 2);
    card.focus({ preventScroll: true });
    return { cardId: card.getAttribute('data-game-id'), scrollTop: main.scrollTop, hash: location.hash, cat: __epicOde.state.browse.cat, ranking: __epicOde.state.browse.ranking, focused: document.activeElement === card };
  });
  check('selected a specific game card lower in the genre/ranking list and scrolled the store list down', target.focused === true && !!target.cardId && target.scrollTop > 80 && target.cat === '438' && target.ranking === 'views_week', target);

  await press(BTN.A, 120, 500);
  await page.waitForFunction((id) => { const d = __epicOde.state.detail; return __epicOde.state.view === 'detail' && d.mode === 'online' && String(d.id) === String(id) && !d.loading && !!document.querySelector('.detail-page'); }, target.cardId, { timeout: 20000 });
  await page.waitForTimeout(300);
  await press(BTN.B, 120, 500);
  let restored = null;
  try {
    await page.waitForFunction((expected) => {
      if (__epicOde.state.view !== 'browse' || __epicOde.state.browse.loading || location.hash !== expected.hash) return false;
      const main = document.getElementById('main');
      const active = document.activeElement;
      const card = active && active.closest ? active.closest('[data-game-card]') : null;
      return !!card && card.getAttribute('data-game-id') === expected.cardId && Math.abs(main.scrollTop - expected.scrollTop) <= 4;
    }, target, { timeout: 15000 });
  } catch (e) { /* report below */ }
  restored = await page.evaluate(() => {
    const main = document.getElementById('main');
    const active = document.activeElement;
    const card = active && active.closest ? active.closest('[data-game-card]') : null;
    return { view: __epicOde.state.view, hash: location.hash, cat: __epicOde.state.browse.cat, ranking: __epicOde.state.browse.ranking, scrollTop: main.scrollTop, focusCardId: card ? card.getAttribute('data-game-id') : '', focusIsCard: !!card };
  });
  check('B (back) from the detail returns to the store list and restores the same card focus and vertical scroll position', restored.view === 'browse' && restored.hash === target.hash && restored.cat === target.cat && restored.ranking === target.ranking && restored.focusCardId === target.cardId && restored.focusIsCard === true && Math.abs(restored.scrollTop - target.scrollTop) <= 4, { target, restored });

  check('no page/console errors during the v2.0.3 feature checks', errors.length === 0, errors.slice(0, 5));
  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'v203-features-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('V2.0.3 FEATURE REGRESSION PASSED');
  try { await Promise.race([app.evaluate(({ app: a }) => { setTimeout(() => a.exit(0), 50); }), wait(1500)]); } catch (e) { /* target closed */ }
  await wait(500);
  process.exit(0);
}
main().catch((err) => {
  console.error('V2.0.3 FEATURE REGRESSION FAILED:', err && err.stack ? err.stack : err);
  process.exit(1);
});
