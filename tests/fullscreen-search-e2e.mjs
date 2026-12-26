#!/usr/bin/env node
/**
 * v1.3 regression: full-screen scaling + automatic content fill, centered genre rail with hidden
 * scrollbar, icon navigation tabs, on-demand global search (mouse/keyboard/gamepad), and the removed
 * Store masthead.
 * Usage: ODE_RUNTIME_EXE=... ODE_TEST_USERDATA=... node tests/fullscreen-search-e2e.mjs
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
const MOCK = function () {
  const m = { connected: false, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
  window.__mockPad = { connect: function () { m.connected = true; }, disconnect: function () { m.connected = false; }, setButton: function (i, p) { m.buttons[i] = { pressed: !!p, value: p ? 1 : 0 }; } };
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: function () {
    return m.connected ? [{ index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', connected: true, mapping: 'standard', timestamp: performance.now(), buttons: m.buttons, axes: m.axes }, null, null, null] : [null, null, null, null];
  } });
};
async function main() {
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = []; page.on('pageerror', e => errors.push('PAGE ' + (e.stack || e))); page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library', null, { timeout: 15000 });
  await page.waitForFunction(() => { const s = __epicOde.state, items = s.library.items; return items.length > 0 && items.every(i => Object.prototype.hasOwnProperty.call(s.localMatches, String(i.id)) && s.localMatches[String(i.id)] !== undefined); }, null, { timeout: 30000 });
  await page.waitForTimeout(700);

  const search0 = await page.evaluate(() => ({ open: document.getElementById('top-search').classList.contains('open'), width: Math.round(document.querySelector('.top-search .search-box').getBoundingClientRect().width), opacity: getComputedStyle(document.querySelector('.top-search .search-box')).opacity, toggleW: document.getElementById('top-search-toggle').offsetWidth, navIcons: document.querySelectorAll('.topnav-item .ico').length, navHtml: Array.from(document.querySelectorAll('.topnav-item')).map(b => ({ text: b.innerText.replace(/\s+/g, ' ').trim(), hasStoreIcon: !!b.querySelector('svg.ico') })) }));
  check('top navigation tabs have simple icons instead of being text-only', search0.navIcons === 2 && search0.navHtml.every(n => n.hasStoreIcon), search0.navHtml);
  check('global search starts collapsed: only a magnifier button, no permanent search field', !search0.open && search0.width <= 2 && search0.opacity === '0' && search0.toggleW === 38, search0);

  await page.evaluate(() => document.getElementById('top-search-toggle').click());
  await page.waitForTimeout(500);
  const search1 = await page.evaluate(() => ({ open: document.getElementById('top-search').classList.contains('open'), width: Math.round(document.querySelector('.top-search .search-box').getBoundingClientRect().width), opacity: getComputedStyle(document.querySelector('.top-search .search-box')).opacity, focus: document.activeElement && document.activeElement.id }));
  check('clicking the search icon expands the search field and focuses it', search1.open && search1.width >= 300 && parseFloat(search1.opacity) >= 0.99 && search1.focus === 'global-search', search1);
  const typed = await page.evaluate(() => { const i = document.getElementById('global-search'); i.value = '蜘蛛'; i.dispatchEvent(new Event('input', { bubbles: true })); return { query: __epicOde.state.library.query, cards: document.querySelectorAll('.lib-card').length, dotHidden: document.querySelector('.search-active-dot').hidden }; });
  check('typing in the expanded search filters the library live', typed.query === '蜘蛛' && typed.cards === 1, typed);
  await page.evaluate(() => document.getElementById('top-search-toggle').click()); await page.waitForTimeout(250);
  const search2 = await page.evaluate(() => ({ open: document.getElementById('top-search').classList.contains('open'), cards: document.querySelectorAll('.lib-card').length, dotHidden: document.querySelector('.search-active-dot').hidden }));
  check('search collapses again after confirming; active filter indicated by a small dot', !search2.open && search2.cards === 1 && search2.dotHidden === false, search2);
  await page.evaluate(() => document.getElementById('top-search-toggle').click()); await page.waitForTimeout(250);
  await page.evaluate(() => document.getElementById('search-clear-btn').click()); await page.waitForTimeout(250);
  const cleared = await page.evaluate(() => ({ query: __epicOde.state.library.query, cards: document.querySelectorAll('.lib-card').length, open: document.getElementById('top-search').classList.contains('open') }));
  check('the clear button clears the filter while keeping search ready for a new query', cleared.query === '' && cleared.cards >= 9 && cleared.open, cleared);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const esc = await page.evaluate(() => ({ open: document.getElementById('top-search').classList.contains('open'), focus: document.activeElement && document.activeElement.id }));
  check('Escape collapses the search panel', !esc.open, esc);
  await page.keyboard.press('Control+K'); await page.waitForTimeout(300);
  const hot = await page.evaluate(() => ({ open: document.getElementById('top-search').classList.contains('open'), focus: document.activeElement && document.activeElement.id }));
  check('the keyboard shortcut opens the same search panel on demand', hot.open && hot.focus === 'global-search', hot);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  // Default Store page at 1280×760
  await page.evaluate(() => { Array.from(document.querySelectorAll('.topnav-item')).find(b => b.getAttribute('data-nav') === 'store').click(); });
  await page.waitForFunction(() => __epicOde.state.view === 'store' && __epicOde.state.home && __epicOde.state.home.list.length >= 24, null, { timeout: 20000 });
  await page.waitForTimeout(600);
  const d = await page.evaluate(() => {
    const rail = document.querySelector('.genre-rail'), h1s = Array.from(document.querySelectorAll('#main h1')).map(h => h.innerText.trim());
    return { w: innerWidth, list: __epicOde.state.home.list.length, banner: !!document.querySelector('.store-banner'), h1s, h2s: Array.from(document.querySelectorAll('.store-section h2')).map(h => h.innerText.replace(/\s+/g, ' ').trim()), count: document.querySelector('.section-tools .store-count') ? document.querySelector('.section-tools .store-count').innerText.trim() : null, railW: rail.scrollWidth, railClient: rail.clientWidth, railBox: rail.offsetHeight, railInner: rail.clientHeight, centered: rail.classList.contains('is-centered'), arrows: Array.from(document.querySelectorAll('.rail-btn')).map(b => getComputedStyle(b).visibility), topbarH: document.getElementById('topbar').offsetHeight, brand: getComputedStyle(document.querySelector('.brand-mark svg')).width, navFont: getComputedStyle(document.querySelector('.topnav-item')).fontSize, navIcon: getComputedStyle(document.querySelector('.topnav-item .ico')).width, heroTitle: document.querySelector('.hero-title') ? getComputedStyle(document.querySelector('.hero-title')).fontSize : null };
  });
  check('Store top has no redundant "游戏商店" masthead layer; online count is folded into the game section', d.banner === false && d.h1s.length === 0 && d.h2s[0] === '按类型' && d.h2s[1].indexOf('在线游戏') === 0 && !!d.count, { h1s: d.h1s, h2s: d.h2s, count: d.count });
  check('default (1280) Store still lets an overflowing genre rail scroll; scrollbar is hidden (no extra box height)', d.railW > d.railClient && d.railBox === d.railInner && d.arrows[0] === 'visible' && d.arrows[1] === 'visible' && d.centered === false, { w: d.railW, c: d.railClient, box: d.railBox, inner: d.railInner, arrows: d.arrows });
  check('default sizes are unchanged before maximizing', d.w === 1280 && d.topbarH === 64 && d.brand === '34px' && d.navFont === '14px' && d.navIcon === '15px', { w: d.w, topbarH: d.topbarH, brand: d.brand, navFont: d.navFont, navIcon: d.navIcon });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v13-default-store.png') });

  // 1920×1080 full-screen / large-window stage: all genres must also fit and center here.
  await app.evaluate(({ BrowserWindow }) => { const win = BrowserWindow.getAllWindows()[0]; win.unmaximize(); win.setSize(1920, 1080); win.center(); });
  await page.waitForFunction(() => innerWidth === 1920, null, { timeout: 8000 });
  await page.waitForFunction(() => __epicOde.state.home && __epicOde.state.home.list.length > 24, null, { timeout: 15000 });
  await page.waitForTimeout(450);
  const hd = await page.evaluate(() => {
    const rail = document.querySelector('.genre-rail'), tiles = rail.querySelectorAll('.genre-tile'), first = tiles[0].getBoundingClientRect(), last = tiles[tiles.length - 1].getBoundingClientRect(), rr = rail.getBoundingClientRect();
    return { w: innerWidth, h: innerHeight, list: __epicOde.state.home.list.length, page: __epicOde.state.homePage, centered: rail.classList.contains('is-centered'), arrowsHidden: Array.from(document.querySelectorAll('.rail-btn')).every(b => getComputedStyle(b).display === 'none' || getComputedStyle(b).visibility === 'hidden'), gapL: Math.round(first.left - rr.left), gapR: Math.round(rr.right - last.right), railW: rail.scrollWidth, railClient: rail.clientWidth, topbarH: document.getElementById('topbar').offsetHeight, brand: getComputedStyle(document.querySelector('.brand-mark svg')).width, navFont: getComputedStyle(document.querySelector('.topnav-item')).fontSize };
  });
  check('1920×1080 full-screen: genre row fits and centers, text/icons scale, and Store auto-fills content', hd.w === 1920 && hd.centered && hd.arrowsHidden && Math.abs(hd.gapL - hd.gapR) <= 2 && hd.gapL >= 20 && hd.list > 24 && hd.topbarH >= 74 && parseFloat(hd.brand) >= 42 && parseFloat(hd.navFont) >= 16, hd);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v13-1920-store.png') });

  // Maximize to the real display (2560×1440) and verify responsive icon/text scaling + centered rail
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].maximize());
  await page.waitForFunction(() => innerWidth >= 2000, null, { timeout: 8000 });
  await page.waitForTimeout(500);
  await page.waitForFunction(() => __epicOde.state.home && __epicOde.state.home.list.length > 24, null, { timeout: 15000 });
  const w = await page.evaluate(() => {
    const rail = document.querySelector('.genre-rail'), tiles = rail.querySelectorAll('.genre-tile'), first = tiles[0].getBoundingClientRect(), last = tiles[tiles.length - 1].getBoundingClientRect(), rr = rail.getBoundingClientRect();
    return { w: innerWidth, h: innerHeight, list: __epicOde.state.home.list.length, page: __epicOde.state.homePage, topbarH: document.getElementById('topbar').offsetHeight, brand: getComputedStyle(document.querySelector('.brand-mark svg')).width, navFont: getComputedStyle(document.querySelector('.topnav-item')).fontSize, navIcon: getComputedStyle(document.querySelector('.topnav-item .ico')).width, cardTitle: getComputedStyle(document.querySelector('.game-card-title')).fontSize, rankH: document.querySelector('.rank-tab').offsetHeight, centered: rail.classList.contains('is-centered'), wrapCentered: rail.closest('.genre-rail-wrap').classList.contains('is-centered'), arrows: Array.from(document.querySelectorAll('.rail-btn')).map(b => getComputedStyle(b).display === 'none' || getComputedStyle(b).visibility === 'hidden'), gapL: Math.round(first.left - rr.left), gapR: Math.round(rr.right - last.right), railW: rail.scrollWidth, railClient: rail.clientWidth, searchW: Math.round(document.querySelector('.top-search .search-box').getBoundingClientRect().width) };
  });
  check('maximizing/full-screen enlarges topbar, brand icon, tab text, tab icons, card text and rank tabs', w.w >= 2400 && w.topbarH >= 80 && parseFloat(w.brand) >= 42 && parseFloat(w.navFont) >= 17 && parseFloat(w.navIcon) >= 18 && parseFloat(w.cardTitle) >= 17 && w.rankH >= 32, w);
  check('at full-screen all genre tiles fit and are centered (equal left/right gaps), with arrows hidden', w.railW === w.railClient && w.centered && w.wrapCentered && w.arrows[0] === true && w.arrows[1] === true && Math.abs(w.gapL - w.gapR) <= 2 && w.gapL >= 30, w);
  check('full-screen Store automatically loads more content without scrolling', w.list > 24 && w.page >= 2, { list: w.list, page: w.page });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v13-wide-store.png') });
  await page.evaluate(() => document.getElementById('top-search-toggle').click()); await page.waitForTimeout(500);
  const ws = await page.evaluate(() => ({ width: Math.round(document.querySelector('.top-search .search-box').getBoundingClientRect().width), font: getComputedStyle(document.querySelector('.search-box input')).fontSize, open: document.getElementById('top-search').classList.contains('open') }));
  check('full-screen search field scales up only when opened', ws.open && ws.width >= 420 && parseFloat(ws.font) >= 15, ws);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v13-wide-search-open.png') });
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  await page.evaluate(() => { Array.from(document.querySelectorAll('.topnav-item')).find(b => b.getAttribute('data-nav') === 'library').click(); });
  await page.waitForFunction(() => __epicOde.state.view === 'library' && !!document.querySelector('.hero-title'), null, { timeout: 10000 });
  await page.waitForTimeout(700);
  const l = await page.evaluate(() => ({ w: innerWidth, hero: getComputedStyle(document.querySelector('.hero-title')).fontSize, libTitle: getComputedStyle(document.querySelector('.lib-title')).fontSize, stats: document.querySelector('.lib-stats') ? getComputedStyle(document.querySelector('.lib-stats')).fontSize : null, heroState: getComputedStyle(document.querySelector('.hero-state')).fontSize, topbarH: document.getElementById('topbar').offsetHeight, cards: document.querySelectorAll('.lib-card').length }));
  check('maximized/full-screen library scales the hero title, card titles, playtime text and status text', parseFloat(l.hero) >= 80 && parseFloat(l.libTitle) >= 22 && parseFloat(l.stats) >= 13 && parseFloat(l.heroState) >= 14, l);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v13-wide-library.png') });
  await page.evaluate(() => document.getElementById('main').scrollTop = document.querySelector('.library-head').offsetTop - 8);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v13-wide-library-cards.png') });

  // Gamepad Y opens the on-demand top search panel as well as its virtual keyboard.
  await page.context().addInitScript(`(${MOCK.toString()})();`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library', null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => __mockPad.connect()); await page.waitForTimeout(900);
  const press = async (i, ms, rest) => { await page.evaluate(i => __mockPad.setButton(i, true), i); await page.waitForTimeout(ms || 85); await page.evaluate(i => __mockPad.setButton(i, false), i); await page.waitForTimeout(rest || 120); };
  await press(3); // Y
  await page.waitForFunction(() => !!document.getElementById('gp-vk-layer') && document.querySelector('.vk-key.gp-focused'), null, { timeout: 6000 });
  const y = await page.evaluate(() => ({ vk: !!document.getElementById('gp-vk-layer'), searchOpen: document.getElementById('top-search').classList.contains('open'), inputFocused: document.activeElement && document.activeElement.getAttribute('data-gp-key') }));
  check('gamepad Y also opens the search panel on demand together with its virtual keyboard', y.vk && y.searchOpen, y);
  await press(1); await page.waitForTimeout(500); // B cancels VK; panel stays open for search
  const cancel = await page.evaluate(() => ({ vk: !!document.getElementById('gp-vk-layer'), searchOpen: document.getElementById('top-search').classList.contains('open') }));
  check('cancelling the virtual keyboard leaves the search input ready; B again collapses it', cancel.vk === false && cancel.searchOpen === true, cancel);
  await press(1); await page.waitForTimeout(300);
  const closedByPad = await page.evaluate(() => ({ open: document.getElementById('top-search').classList.contains('open'), modal: window.__epicOde.state.modal }));
  check('gamepad B collapses the search panel without navigating away', closedByPad.open === false && closedByPad.modal === null, closedByPad);
  check('no page/console errors during full-screen/search checks', errors.length === 0, errors.slice(0, 3));

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'fullscreen-search-v1.3-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('FULLSCREEN / SEARCH REGRESSION PASSED');
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' }));
  await new Promise(r => setTimeout(r, 1800));
  process.exit(0);
}
main().catch(err => { console.error('FULLSCREEN/SEARCH REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
