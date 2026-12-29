#!/usr/bin/env node
/**
 * v2.0.4 regression (Windows, isolated ODE runtime/profile):
 *  From a genre/ranking Store page open a game detail, scroll the detail page,
 *  then switch big pages with RT → Library and LT → 商城. The Store big page
 *  must return to THAT GAME'S DETAIL PAGE (not just the store list with the
 *  card selected), with the detail page's vertical scroll restored. The same
 *  applies when clicking 商城 from Library after leaving the detail. Clicking
 *  商城 while already on the detail goes to the remembered store list (card +
 *  scroll preserved).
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
async function clickSel(page, selector) {
  await page.evaluate((sel) => { const el = document.querySelector(sel); if (!el) throw new Error('Missing element: ' + sel); el.click(); }, selector);
}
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
  const BTN = { A: 0, B: 1, LT: 6, RT: 7 };
  const press = async (idx, holdMs, restMs) => {
    await page.evaluate((i) => window.__mockPad.setButton(i, false, 1), idx);
    await page.waitForTimeout(holdMs === undefined ? 90 : holdMs);
    await page.evaluate((i) => window.__mockPad.setButton(i, false, 0), idx);
    await page.waitForTimeout(restMs === undefined ? 300 : restMs);
  };

  /* ---------- store list: pick a card + scroll ---------- */
  await page.evaluate(() => __epicOde.navigate('/browse?cat=438&rank=views_week'));
  await page.waitForFunction(() => { const b = __epicOde.state.browse; return __epicOde.state.view === 'browse' && b.cat === '438' && b.ranking === 'views_week' && !b.loading && document.querySelectorAll('.browse-page [data-game-card]').length >= 8; }, null, { timeout: 25000 });
  await page.waitForTimeout(350);
  const list = await page.evaluate(() => {
    const main = document.getElementById('main');
    const cards = Array.from(document.querySelectorAll('.browse-page [data-game-card]'));
    const card = cards[Math.min(10, cards.length - 1)];
    const rect = card.getBoundingClientRect();
    const mr = main.getBoundingClientRect();
    main.scrollTop = Math.max(0, main.scrollTop + (rect.top - mr.top) - (main.clientHeight - rect.height) / 2);
    card.focus({ preventScroll: true });
    return { cardId: card.getAttribute('data-game-id'), scrollTop: main.scrollTop, hash: location.hash };
  });
  check('selected a lower game card on the genre/ranking store page and scrolled the store list', !!list.cardId && list.scrollTop > 80, list);

  /* ---------- open detail, scroll the detail page ---------- */
  await press(BTN.A, 120, 500);
  await page.waitForFunction((id) => { const d = __epicOde.state.detail; return __epicOde.state.view === 'detail' && d.mode === 'online' && String(d.id) === String(id) && !d.loading && !!document.querySelector('.detail-page .detail-media-frame'); }, list.cardId, { timeout: 20000 });
  await page.waitForTimeout(300);
  const detail = await page.evaluate(() => {
    const main = document.getElementById('main');
    const max = Math.max(0, main.scrollHeight - main.clientHeight);
    main.scrollTop = Math.min(520, max);
    return { id: String(__epicOde.state.detail.id), scrollTop: main.scrollTop, max, hash: location.hash };
  });
  check('opened that game detail and scrolled it down', detail.id === list.cardId && detail.scrollTop > 80 && /^#\/game\//.test(detail.hash), detail);

  /* ---------- RT → Library, LT → Store returns to the SAME DETAIL page ---------- */
  await press(BTN.RT, 120, 450);
  await page.waitForFunction(() => __epicOde.state.view === 'library', null, { timeout: 12000 });
  await press(BTN.LT, 120, 500);
  let backViaLT = false;
  try {
    await page.waitForFunction((d) => {
      const cur = __epicOde.state.detail;
      const main = document.getElementById('main');
      return __epicOde.state.view === 'detail' && cur.mode === 'online' && String(cur.id) === String(d.id) && !cur.loading && !!document.querySelector('.detail-page') && Math.abs(main.scrollTop - d.scrollTop) <= 4;
    }, detail, { timeout: 20000 });
    backViaLT = true;
  } catch (e) { /* report below */ }
  const afterLT = await page.evaluate(() => { const cur = __epicOde.state.detail; const main = document.getElementById('main'); return { view: __epicOde.state.view, id: cur.id ? String(cur.id) : '', mode: cur.mode, scrollTop: main.scrollTop, hash: location.hash }; });
  check('RT → Library then LT → 商城 returns directly to the game detail page with its vertical scroll position restored', backViaLT && afterLT.view === 'detail' && afterLT.mode === 'online' && afterLT.id === detail.id && afterLT.hash === detail.hash && Math.abs(afterLT.scrollTop - detail.scrollTop) <= 4, { detail, afterLT });

  /* ---------- RT → Library, click 商城 tab → same DETAIL page ---------- */
  await page.waitForTimeout(350);
  await press(BTN.RT, 120, 450);
  await page.waitForFunction(() => __epicOde.state.view === 'library', null, { timeout: 12000 });
  await clickSel(page, '.topnav-item[data-nav="store"]');
  let backViaTab = false;
  try {
    await page.waitForFunction((d) => {
      const cur = __epicOde.state.detail;
      const main = document.getElementById('main');
      return __epicOde.state.view === 'detail' && cur.mode === 'online' && String(cur.id) === String(d.id) && !cur.loading && Math.abs(main.scrollTop - d.scrollTop) <= 4;
    }, detail, { timeout: 20000 });
    backViaTab = true;
  } catch (e) { /* report below */ }
  const afterTab = await page.evaluate(() => { const cur = __epicOde.state.detail; const main = document.getElementById('main'); return { view: __epicOde.state.view, id: cur.id ? String(cur.id) : '', scrollTop: main.scrollTop }; });
  check('after leaving the detail to Library, clicking 商城 also returns to the remembered game detail page', backViaTab && afterTab.view === 'detail' && afterTab.id === detail.id && Math.abs(afterTab.scrollTop - detail.scrollTop) <= 4, { detail, afterTab });

  /* ---------- 商城 tab while already on the detail goes to the store LIST (card+scroll kept) ---------- */
  await clickSel(page, '.topnav-item[data-nav="store"]');
  let listOk = false;
  try {
    await page.waitForFunction((expected) => {
      if (__epicOde.state.view !== 'browse' || __epicOde.state.browse.loading || location.hash !== expected.hash) return false;
      const main = document.getElementById('main');
      const active = document.activeElement;
      const card = active && active.closest ? active.closest('[data-game-card]') : null;
      return !!card && card.getAttribute('data-game-id') === expected.cardId && Math.abs(main.scrollTop - expected.scrollTop) <= 4;
    }, list, { timeout: 20000 });
    listOk = true;
  } catch (e) { /* report below */ }
  const afterList = await page.evaluate(() => { const main = document.getElementById('main'); const active = document.activeElement; const card = active && active.closest ? active.closest('[data-game-card]') : null; return { view: __epicOde.state.view, hash: location.hash, scrollTop: main.scrollTop, cardId: card ? card.getAttribute('data-game-id') : '' }; });
  check('while on the detail, clicking 商城 goes to the remembered store list with the same card and scroll (not stuck on the detail)', listOk && afterList.view === 'browse' && afterList.hash === list.hash && afterList.cardId === list.cardId && Math.abs(afterList.scrollTop - list.scrollTop) <= 4, { list, afterList });

  check('no page/console errors during the v2.0.4 feature checks', errors.length === 0, errors.slice(0, 5));
  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'v204-features-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('V2.0.4 FEATURE REGRESSION PASSED');
  try { await Promise.race([app.evaluate(({ app: a }) => { setTimeout(() => a.exit(0), 50); }), wait(1500)]); } catch (e) { /* target closed */ }
  await wait(500);
  process.exit(0);
}
main().catch((err) => {
  console.error('V2.0.4 FEATURE REGRESSION FAILED:', err && err.stack ? err.stack : err);
  process.exit(1);
});
