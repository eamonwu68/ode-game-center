#!/usr/bin/env node
/**
 * v1.11 features regression (Windows, isolated ODE runtime/profile; requires network for Store/detail):
 *  1. Unified Store: /store is a legacy alias to #/browse "全部游戏"; All + each genre share one page template.
 *  2. LB/RB switches genre pages (v1.13 remap; previously RT/LT) with focus on the new
 *     active tab, visible/centered in the horizontal rail.
 *  2b. LT/RT triggers now switch pages/tabs (formerly LB/RB); LB/RB switches type pages/hero covers.
 *  3. Y cycles ranking filters (最新 → 周热度 → 全部热度 → 最新) on Store/category pages; no VK/search from Y.
 *  4. View toggles borderless fullscreen/windowed; help moved to Settings → 手柄按键说明.
 *  5. Online detail "安装包" section lives in the right column (aside), not at the bottom of the main column.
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
async function main() {
  if (/Roaming[\\/]+ODE 多功能助手/i.test(userData)) throw new Error('Refusing to run against the real ODE profile');
  if (!fs.existsSync(exe)) throw new Error('ODE test executable not found: ' + exe);
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = []; page.on('pageerror', e => errors.push('PAGE ' + (e.stack || e))); page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); }); page.on('response', r => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.booted && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library', null, { timeout: 20000 });
  await page.waitForTimeout(700);
  await page.context().addInitScript(function mockXboxGamepad() {
    const pad = { connected: false, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
    window.__mockPad = { connect() { pad.connected = true; }, disconnect() { pad.connected = false; }, setButton(i, pressed, value) { pad.buttons[i] = { pressed: !!pressed || (value || 0) > 0.5, value: value !== undefined ? value : (pressed ? 1 : 0) }; }, setAxis(i, v) { pad.axes[i] = v; } };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: function () { const snapshot = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', connected: pad.connected, mapping: 'standard', timestamp: performance.now(), buttons: pad.buttons.map(b => ({ pressed: b.pressed, value: b.value })), axes: pad.axes.slice(), vibrationActuator: { playEffect: () => Promise.resolve('complete') } }; return pad.connected ? [snapshot, null, null, null] : [null, null, null, null]; } });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.booted && __epicOde.state.libraryLoaded, null, { timeout: 20000 });
  await page.waitForTimeout(700);
  const getWin = () => app.evaluate(({ BrowserWindow, screen }) => { const w = BrowserWindow.getAllWindows().find(x => String(x.getTitle()).includes('ODE')) || BrowserWindow.getAllWindows()[0]; const b = w.getBounds(); const d = screen.getDisplayMatching(b); return { bounds: b, display: d.bounds, workArea: d.workArea, top: w.isAlwaysOnTop(), max: w.isMaximized() }; });
  const press = async (idx, holdMs, restMs) => { await page.evaluate(i => window.__mockPad.setButton(i, false, 1), idx); await page.waitForTimeout(holdMs === undefined ? 75 : holdMs); await page.evaluate(i => window.__mockPad.setButton(i, false, 0), idx); await page.waitForTimeout(restMs === undefined ? 200 : restMs); };
  const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, START: 9, DOWN: 13 };
  const waitView = (view, timeout) => page.waitForFunction(v => __epicOde.state.view === v, view, { timeout: timeout || 15000 });
  const waitBrowse = () => page.waitForFunction(() => __epicOde.state.view === 'browse' && !__epicOde.state.browse.loading && __epicOde.state.browse.list.length >= 1 && !!document.querySelector('.browse-page .game-card'), null, { timeout: 25000 });

  /* ---------- 1. unified Store: All is the first page, no separate Store home ---------- */
  await page.evaluate(() => __epicOde.navigate('/browse'));
  await waitView('browse'); await waitBrowse();
  await page.waitForTimeout(450);
  const readCtxHints = () => page.evaluate(() => Array.from(document.querySelectorAll('.gp-ctx-hint')).map(el => ({ cls: String(el.className), display: getComputedStyle(el).display, text: el.innerText.replace(/\s+/g, ' ').trim() })));
  const ctxHintsOff = await readCtxHints();
  const allPage = await page.evaluate(() => { const tr = document.querySelector('.browse-title-row'); const rr = document.querySelector('.browse-head .genre-rail-wrap'); const sr = document.querySelector('.browse-title-sort-row'); const kr = document.querySelector('.rank-tabs'); const t = tr.getBoundingClientRect(); const r = rr.getBoundingClientRect(); const k = kr.getBoundingClientRect(); return { view: __epicOde.state.view, cat: __epicOde.state.browse.cat, hash: location.hash, title: (document.querySelector('.browse-title-row h1') || {}).innerText || '', activeGenre: (document.querySelector('.genre-tile.active') || {}).getAttribute ? document.querySelector('.genre-tile.active').getAttribute('data-cat') : '', genreCount: document.querySelectorAll('.browse-head .genre-tile').length, rankingTabs: Array.from(document.querySelectorAll('.rank-tab')).map(t => t.innerText.trim()), oldStore: !!document.querySelector('.store-page'), oldMasthead: /按类型|在线游戏/.test(document.body.innerText), activeNav: (document.querySelector('.topnav-item.active') || {}).getAttribute ? document.querySelector('.topnav-item.active').getAttribute('data-nav') : '', pageClass: document.querySelector('.browse-page') ? 'browse-page' : '', titleLayout: { inSameRowAsRanking: !!(tr && sr && sr.contains(tr) && sr.contains(kr)), belowGenreRail: t.top >= r.bottom - 1, sameLineDelta: Math.abs(t.top - k.top), titleLeftOfRanking: t.left < k.left, railBottom: Math.round(r.bottom), titleTop: Math.round(t.top), rankTop: Math.round(k.top) } }; });
  check('Store opens directly on the unified 全部游戏 page (All tile active, ranking tabs, no separate home/masthead)', allPage.view === 'browse' && allPage.cat === '5' && allPage.title === '全部游戏' && allPage.activeGenre === '5' && allPage.genreCount >= 3 && allPage.rankingTabs.join('|') === '最新|周热度|全部热度' && allPage.oldStore === false && allPage.oldMasthead === false && allPage.activeNav === 'store' && allPage.pageClass === 'browse-page', allPage);
  check('page title (全部游戏 / 动作冒险 etc.) sits below the genre tabs and shares a row with the ranking tabs on the left', allPage.titleLayout.inSameRowAsRanking && allPage.titleLayout.belowGenreRail && allPage.titleLayout.sameLineDelta <= 12 && allPage.titleLayout.titleLeftOfRanking, allPage.titleLayout);
  check('contextual gamepad hints are icon-only keycaps (LT/RT around page tabs, LB/RB around genre rail, Y beside ranking tabs) and stay hidden before controller mode is active', ctxHintsOff.length === 5 && ctxHintsOff.every(h => h.display === 'none') && ctxHintsOff.map(h => h.text).sort().join('|') === 'LB|LT|RB|RT|Y' && ctxHintsOff.filter(h => /gp-page-key/.test(h.cls)).length === 2 && ctxHintsOff.filter(h => /gp-rail-key/.test(h.cls)).length === 2 && ctxHintsOff.filter(h => /gp-rank-hint/.test(h.cls)).length === 1 && (await page.evaluate(() => document.querySelectorAll('.gp-ctx-label').length === 0)), ctxHintsOff);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v111-all-games-page.png') });
  await page.evaluate(() => __epicOde.navigate('/store'));
  await page.waitForFunction(() => location.hash === '#/browse' && __epicOde.state.view === 'browse' && !__epicOde.state.browse.loading && __epicOde.state.browse.list.length >= 1 && !!document.querySelector('.browse-page .game-card'), null, { timeout: 25000 });
  await page.waitForTimeout(500);
  const legacyAlias = await page.evaluate(() => ({ hash: location.hash, view: __epicOde.state.view, cat: __epicOde.state.browse.cat, title: (document.querySelector('.browse-title-row h1') || {}).innerText || '', activeGenre: (document.querySelector('.genre-tile.active') || {}).getAttribute ? document.querySelector('.genre-tile.active').getAttribute('data-cat') : '', oldStore: !!document.querySelector('.store-page'), oldStoreSkeleton: !!document.querySelector('.skeleton-card.store-page, .store-page .skeleton-card') }));
  check('legacy #/store is only an alias to #/browse 全部游戏 and never renders the old Store home', legacyAlias.hash === '#/browse' && legacyAlias.view === 'browse' && legacyAlias.cat === '5' && legacyAlias.title === '全部游戏' && legacyAlias.activeGenre === '5' && legacyAlias.oldStore === false && legacyAlias.oldStoreSkeleton === false, legacyAlias);

  /* ---------- connect mock Xbox pad; default focus is the active All genre tab ---------- */
  await page.evaluate(() => window.__mockPad.connect());
  await page.waitForFunction(() => GamepadUI.getStatus().connected === true && GamepadUI.getStatus().inputMode === 'gamepad', null, { timeout: 6000 });
  await page.waitForTimeout(600);
  const ctxHintsOn = await readCtxHints();
  const ctxPositions = await page.evaluate(() => { const top = document.querySelector('.topnav'); const rail = document.querySelector('.genre-rail-wrap'); const ranks = document.querySelector('.rank-tabs'); const p = Array.from(document.querySelectorAll('.gp-page-key')); const r = Array.from(document.querySelectorAll('.gp-rail-key')); const y = document.querySelector('.rank-tabs .gp-rank-hint'); return { pageKeysInTopnav: p.length === 2 && p.every(x => top.contains(x)) && p[0].innerText.trim() === 'LT' && p[1].innerText.trim() === 'RT', railKeysInRail: r.length === 2 && r.every(x => rail.contains(x)) && r[0].innerText.trim() === 'LB' && r[1].innerText.trim() === 'RB' && r[0].getBoundingClientRect().left < document.querySelector('.genre-rail').getBoundingClientRect().left && r[1].getBoundingClientRect().left > document.querySelector('.genre-rail').getBoundingClientRect().right - 2, rankKeyBesideTabs: !!y && ranks.contains(y) && y.innerText.trim() === 'Y' && y.getBoundingClientRect().left < ranks.querySelector('.rank-tab').getBoundingClientRect().left }; });
  check('activating gamepad mode shows only the key icons: LT left / RT right of page tabs, LB left / RB right of genre rail, Y beside ranking tabs', ctxHintsOn.length === 5 && ctxHintsOn.every(h => h.display !== 'none') && ctxHintsOn.map(h => h.text).sort().join('|') === 'LB|LT|RB|RT|Y' && ctxPositions.pageKeysInTopnav && ctxPositions.railKeysInRail && ctxPositions.rankKeyBesideTabs, { hints: ctxHintsOn, positions: ctxPositions });
  const focusInfo = () => page.evaluate(() => {
    const active = document.activeElement; const tile = active && active.closest ? active.closest('.genre-tile') : null; const rail = document.querySelector('.genre-rail');
    const ar = tile ? tile.getBoundingClientRect() : null; const rr = rail ? rail.getBoundingClientRect() : null; const tr = document.querySelector('.topbar') ? document.querySelector('.topbar').getBoundingClientRect() : null;
    return { activeStyle: active && active.getAttribute ? active.getAttribute('data-cat') : '', activeClass: active && active.className ? String(active.className) : '', isActiveTile: !!(tile && tile.classList.contains('active') && tile.classList.contains('gp-focused')), tileCat: tile ? tile.getAttribute('data-cat') : '', tileName: tile ? (tile.querySelector('.genre-name') || {}).innerText : '', rail: rr ? { left: rr.left, right: rr.right, top: rr.top, bottom: rr.bottom, scrollLeft: rail.scrollLeft, scrollWidth: rail.scrollWidth, clientWidth: rail.clientWidth } : null, tileRect: ar ? { left: ar.left, right: ar.right, top: ar.top, bottom: ar.bottom } : null, inRail: !!(ar && rr && ar.left >= rr.left - 1 && ar.right <= rr.right + 1 && ar.top >= rr.top - 8 && ar.bottom <= rr.bottom + 8), inViewport: !!(ar && ar.top >= (tr ? tr.bottom - 2 : 0) && ar.bottom <= innerHeight && ar.left >= 0 && ar.right <= innerWidth), hints: document.getElementById('gp-hintbar').innerText.replace(/\s+/g, ' ').trim() };
  });
  const initialFocus = await focusInfo();
  check('with a controller connected, the active 全部游戏 tab is focused and visible in the rail', initialFocus.isActiveTile && initialFocus.tileCat === '5' && initialFocus.inRail && initialFocus.inViewport, initialFocus);

  /* ---------- 2. LB/RB genre switching (v1.13 remap) with correct visible focus ---------- */
  const tiles = await page.evaluate(() => Array.from(document.querySelectorAll('.genre-rail .genre-tile')).map(t => ({ cat: t.getAttribute('data-cat'), name: (t.querySelector('.genre-name') || {}).innerText.trim() })));
  check('the unified genre rail lists 全部类型 plus at least 5 game types', tiles.length >= 6 && tiles[0].cat === '5' && /全部类型/.test(tiles[0].name), tiles.slice(0, 4));
  let expected = 0;
  const stepGenre = async (dir, holdMs, restMs) => {
    const prevCat = tiles[expected].cat;
    expected = (expected + dir + tiles.length) % tiles.length;
    const wantCat = tiles[expected].cat;
    const waitForCat = () => page.waitForFunction(({ cat }) => __epicOde.state.view === 'browse' && __epicOde.state.browse.cat === cat && !__epicOde.state.browse.loading && !!document.querySelector('.genre-tile.active[data-cat="' + cat + '"]'), { cat: wantCat }, { timeout: 20000 });
    let reached = false;
    for (let attempt = 0; attempt < 3 && !reached; attempt += 1) {
      await press(dir > 0 ? BTN.RB : BTN.LB, holdMs, restMs);
      try { await waitForCat(); reached = true; } catch (e) {
        // An occasional press is lost when the test window loses foreground focus
        // (the gamepad loop correctly pauses while unfocused). Retry only when the
        // selected genre did not move at all, so a slow real transition is never
        // double-triggered.
        const cur = await page.evaluate(() => __epicOde.state.browse.cat);
        if (cur === wantCat) { reached = true; break; }
        if (cur !== prevCat) throw e;
        await page.waitForTimeout(350);
      }
    }
    if (!reached) await waitForCat();
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.waitForTimeout(230);
    return focusInfo();
  };
  let f = await stepGenre(1);
  check('RB on 全部游戏 moves to the next game-type page and keeps focus on the new active tab', f.tileCat === tiles[expected].cat && f.isActiveTile && f.tileName === tiles[expected].name && f.inRail && f.inViewport && /LT RT 切换 LB RB 切换类型/.test(f.hints) && /Y 热度/.test(f.hints), { expected: tiles[expected], focus: f });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v111-genre-focus.png') });
  const scrollSteps = []; let allFocusOk = f.isActiveTile && f.inRail && f.inViewport;
  for (let i = 0; i < 5; i += 1) { f = await stepGenre(1, 90, 160); const ok = f.isActiveTile && f.tileCat === tiles[expected].cat && f.inRail && f.inViewport; allFocusOk = allFocusOk && ok; scrollSteps.push({ i: i + 1, expected: tiles[expected].cat, ok, tileCat: f.tileCat, activeStyle: f.activeStyle, activeClass: f.activeClass, inRail: f.inRail, inViewport: f.inViewport, railScroll: f.rail && f.rail.scrollLeft, tileLeft: f.tileRect && f.tileRect.left, railLeft: f.rail && f.rail.left }); }
  check('repeated RB through off-screen types keeps the focused active tab visible inside the horizontally scrolled rail (no hidden focus)', allFocusOk && expected === 6, { expectedIndex: expected, cat: f.tileCat, railScroll: f.rail && f.rail.scrollLeft, tileRect: f.tileRect, rail: f.rail, steps: scrollSteps });
  // holding RB advances exactly one tab
  const beforeHold = expected; f = await stepGenre(1, 620, 280); await page.waitForTimeout(350);
  const holdState = await page.evaluate(() => ({ cat: __epicOde.state.browse.cat, active: document.querySelector('.genre-tile.active').getAttribute('data-cat'), focus: document.activeElement && document.activeElement.getAttribute('data-cat') }));
  check('holding RB switches only one type tab and leaves focus on that tab', expected === beforeHold + 1 && holdState.cat === tiles[expected].cat && holdState.focus === tiles[expected].cat, { expected: tiles[expected], state: holdState });
  // LB back one, then continue to All, then wrap to last with LB
  f = await stepGenre(-1); let backOk = f.isActiveTile && f.tileCat === tiles[expected].cat && f.inRail && f.inViewport;
  while (expected !== 0) { f = await stepGenre(-1, 80, 130); backOk = backOk && f.isActiveTile && f.tileCat === tiles[expected].cat && f.inRail && f.inViewport; }
  check('LB returns through previous types to 全部游戏 with visible active-tab focus at each step', backOk && expected === 0 && f.tileCat === '5', { cat: f.tileCat, railScroll: f.rail && f.rail.scrollLeft });
  f = await stepGenre(-1);
  check('LB from 全部游戏 wraps to the last game type and scrolls the rail so the focused tab is fully visible', expected === tiles.length - 1 && f.tileCat === tiles[tiles.length - 1].cat && f.isActiveTile && f.inRail && f.inViewport && f.rail.scrollLeft > 0, { cat: f.tileCat, left: f.tileRect && f.tileRect.left, rail: f.rail });
  f = await stepGenre(1);
  check('RB from the last type wraps back to 全部游戏 and restores visible focus there', expected === 0 && f.tileCat === '5' && f.isActiveTile && f.inRail && f.inViewport, { cat: f.tileCat, rail: f.rail });

  /* ---------- 2b. v1.13 swapped roles: LT/RT switch pages, LB/RB switch types/covers ---------- */
  await press(BTN.RT);
  await page.waitForFunction(() => __epicOde.state.view === 'library' && !!document.querySelector('#hero') && document.querySelectorAll('#hero .hero-dot').length >= 2, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  const afterNextPage = await page.evaluate(() => ({ view: __epicOde.state.view, cat: __epicOde.state.browse.cat, hash: location.hash, modal: __epicOde.state.modal ? __epicOde.state.modal.type : null, hints: document.getElementById('gp-hintbar').innerText.replace(/\s+/g, ' ').trim(), hero: __epicOde.state.libHeroIndex, heroCount: document.querySelectorAll('#hero .hero-dot').length }));
  check('RT (formerly next type) now switches to the next page: Browse → Library, and the selected genre page stays unchanged', afterNextPage.view === 'library' && afterNextPage.cat === '5' && afterNextPage.hash === '#/library' && afterNextPage.modal === null && /LT RT 切换 LB RB 切换封面/.test(afterNextPage.hints), afterNextPage);
  const heroBefore = await page.evaluate(() => ({ index: __epicOde.state.libHeroIndex, view: __epicOde.state.view, count: document.querySelectorAll('#hero .hero-dot').length }));
  await press(BTN.LB);
  await page.waitForTimeout(350);
  const heroAfter = await page.evaluate(() => ({ index: __epicOde.state.libHeroIndex, view: __epicOde.state.view, hash: location.hash }));
  check('LB in the Library now switches the large hero cover instead of switching pages (view stays in Library, cover index changes)', heroBefore.view === 'library' && heroAfter.view === 'library' && heroAfter.hash === '#/library' && heroAfter.index !== heroBefore.index && heroAfter.index >= 0 && heroAfter.index < heroBefore.count, { before: heroBefore, after: heroAfter });
  await press(BTN.RT, 620, 280);
  await page.waitForFunction(() => __epicOde.state.view === 'downloads', null, { timeout: 10000 });
  await page.waitForTimeout(250);
  const heldRt = await page.evaluate(() => ({ view: __epicOde.state.view, hash: location.hash, hints: document.getElementById('gp-hintbar').innerText.replace(/\s+/g, ' ').trim() }));
  await press(BTN.LT);
  await page.waitForFunction(() => __epicOde.state.view === 'library', null, { timeout: 10000 });
  await press(BTN.LT);
  await page.waitForFunction(() => __epicOde.state.view === 'browse' && location.hash === '#/browse' && !__epicOde.state.browse.loading && !!document.querySelector('.browse-page .game-card'), null, { timeout: 20000 });
  await page.waitForTimeout(350);
  const backToBrowse = await page.evaluate(() => ({ view: __epicOde.state.view, hash: location.hash, cat: __epicOde.state.browse.cat, title: (document.querySelector('.browse-title-row h1') || {}).innerText.trim(), hints: document.getElementById('gp-hintbar').innerText.replace(/\s+/g, ' ').trim() }));
  check('holding RT switches only one page (Library → Downloads, no auto-repeat); LT walks back Downloads → Library → Browse and the genre page is still 全部游戏', heldRt.view === 'downloads' && /LT RT 切换/.test(heldRt.hints) && backToBrowse.view === 'browse' && backToBrowse.cat === '5' && backToBrowse.title === '全部游戏' && /LT RT 切换 LB RB 切换类型/.test(backToBrowse.hints), { heldRt, backToBrowse });

  /* ---------- 3. Y cycles ranking pages instead of opening search ---------- */
  f = await stepGenre(1); // stay on first category so ranking must preserve the chosen type
  const catBeforeRanking = tiles[expected].cat;
  const rank0 = await page.evaluate(() => ({ ranking: __epicOde.state.browse.ranking, active: (document.querySelector('.rank-tab.active') || {}).innerText || '', vk: !!document.getElementById('gp-vk-layer'), searchOpen: !!document.getElementById('top-search') && document.getElementById('top-search').classList.contains('open') }));
  await press(BTN.Y);
  await page.waitForFunction(() => __epicOde.state.browse.ranking === 'views_week' && !__epicOde.state.browse.loading && (document.querySelector('.rank-tab.active') || {}).innerText && document.querySelector('.rank-tab.active').innerText.trim() === '周热度', null, { timeout: 20000 });
  await page.waitForTimeout(300);
  const rank1 = await page.evaluate(() => ({ ranking: __epicOde.state.browse.ranking, active: document.querySelector('.rank-tab.active').innerText.trim(), cat: __epicOde.state.browse.cat, vk: !!document.getElementById('gp-vk-layer'), searchOpen: document.getElementById('top-search').classList.contains('open'), cards: document.querySelectorAll('.browse-page .game-card').length, hints: document.getElementById('gp-hintbar').innerText.replace(/\s+/g, ' ').trim(), focus: (document.activeElement || {}).getAttribute ? document.activeElement.getAttribute('data-cat') : '' }));
  check('Y switches 最新 → 周热度 on the current type page, does not open search/VK, keeps the type, and hint says Y 热度', rank0.ranking === '' && rank1.ranking === 'views_week' && rank1.active === '周热度' && rank1.cat === catBeforeRanking && rank1.vk === false && rank1.searchOpen === false && rank1.cards >= 1 && /Y 热度/.test(rank1.hints), { before: rank0, after: rank1 });
  await press(BTN.Y);
  await page.waitForFunction(() => __epicOde.state.browse.ranking === 'views_total' && !__epicOde.state.browse.loading && document.querySelector('.rank-tab.active') && document.querySelector('.rank-tab.active').innerText.trim() === '全部热度', null, { timeout: 20000 });
  const rank2 = await page.evaluate(() => ({ ranking: __epicOde.state.browse.ranking, active: document.querySelector('.rank-tab.active').innerText.trim(), cat: __epicOde.state.browse.cat }));
  await press(BTN.Y);
  await page.waitForFunction(() => __epicOde.state.browse.ranking === '' && !__epicOde.state.browse.loading && document.querySelector('.rank-tab.active') && document.querySelector('.rank-tab.active').innerText.trim() === '最新', null, { timeout: 20000 });
  const rank3 = await page.evaluate(() => ({ ranking: __epicOde.state.browse.ranking, active: document.querySelector('.rank-tab.active').innerText.trim(), cat: __epicOde.state.browse.cat }));
  check('Y continues 周热度 → 全部热度 → 最新 and preserves the selected game type', rank1.ranking === 'views_week' && rank2.ranking === 'views_total' && rank2.active === '全部热度' && rank2.cat === catBeforeRanking && rank3.ranking === '' && rank3.active === '最新' && rank3.cat === catBeforeRanking, { rank2, rank3 });

  /* ---------- 3b. per-type page remembers the previously selected target + scroll ---------- */
  for (let i = 0; i < 10; i += 1) await press(BTN.DOWN, 60, 100);
  await page.waitForTimeout(300);
  const selectedTarget = await page.evaluate(() => { const a = document.activeElement; const card = a && a.closest ? a.closest('[data-game-card]') : null; const main = document.getElementById('main'); return { key: a && a.getAttribute ? a.getAttribute('data-gp-key') : '', cardId: card ? card.getAttribute('data-game-id') : '', title: card ? ((card.querySelector('.game-card-title') || {}).innerText || '') : '', focusIsCard: !!card, scrollTop: main ? main.scrollTop : 0, cat: __epicOde.state.browse.cat }; });
  check('D-pad navigation selects a game card on the current type page (test precondition for page memory)', selectedTarget.focusIsCard && !!selectedTarget.cardId && selectedTarget.cat === catBeforeRanking && selectedTarget.scrollTop > 0, selectedTarget);
  f = await stepGenre(1, 90, 180);
  const newPageFocus = await page.evaluate(() => ({ cat: __epicOde.state.browse.cat, activeTileFocus: !!(document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('genre-tile') && document.activeElement.classList.contains('active')) }));
  check('RB to a not-yet-remembered type page still starts on its active genre tab', newPageFocus.cat === tiles[expected].cat && newPageFocus.activeTileFocus === true, newPageFocus);
  f = await stepGenre(-1, 90, 200);
  const restoredTarget = await page.evaluate(() => { const a = document.activeElement; const card = a && a.closest ? a.closest('[data-game-card]') : null; const main = document.getElementById('main'); return { key: a && a.getAttribute ? a.getAttribute('data-gp-key') : '', cardId: card ? card.getAttribute('data-game-id') : '', focusIsCard: !!card, gpFocused: !!(a && a.classList && a.classList.contains('gp-focused')), scrollTop: main ? main.scrollTop : 0, cat: __epicOde.state.browse.cat }; });
  check('returning to a type page restores the previously selected game card and its scroll position (not reset to the top/first item)', restoredTarget.cat === catBeforeRanking && restoredTarget.focusIsCard && restoredTarget.gpFocused && restoredTarget.cardId === selectedTarget.cardId && restoredTarget.key === selectedTarget.key && Math.abs(restoredTarget.scrollTop - selectedTarget.scrollTop) <= 3, { before: selectedTarget, restored: restoredTarget });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v111-page-memory-restored.png') });

  /* ---------- 4. View toggles fullscreen; help lives in Settings ---------- */
  const winBefore = await getWin();
  const viewEdge0 = await page.evaluate(() => ({ full: __epicOde.state.windowFullScreen, help: !!document.getElementById('gp-help-layer'), hints: document.getElementById('gp-hintbar').innerText.replace(/\s+/g, ' ').trim() }));
  await press(BTN.VIEW);
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === true, null, { timeout: 6000 });
  await page.waitForTimeout(500);
  const viewFull = await page.evaluate(() => ({ full: __epicOde.state.windowFullScreen, help: !!document.getElementById('gp-help-layer'), vk: !!document.getElementById('gp-vk-layer'), hints: document.getElementById('gp-hintbar').innerText.replace(/\s+/g, ' ').trim(), title: document.getElementById('win-full-btn').title }));
  const winFull = await getWin();
  check('View (⧉) enters borderless fullscreen (no help overlay) and its hint changes to 窗口', viewEdge0.full === false && viewEdge0.help === false && /⧉ 全屏/.test(viewEdge0.hints) && viewFull.full === true && viewFull.help === false && viewFull.vk === false && /⧉ 窗口/.test(viewFull.hints) && winFull.bounds.width === winFull.display.width && winFull.bounds.height === winFull.display.height && winFull.top === true, { before: viewEdge0, full: viewFull, bounds: winFull.bounds, top: winFull.top, display: winFull.display });
  // The Back button must navigate normally without leaving fullscreen.
  await press(BTN.B);
  await page.waitForFunction(() => __epicOde.state.view === 'browse' && __epicOde.state.browse.cat === '5' && !__epicOde.state.browse.loading && (document.querySelector('.browse-title-row h1') || {}).innerText === '全部游戏' && __epicOde.state.windowFullScreen === true, null, { timeout: 20000 });
  await page.waitForTimeout(450);
  const backInFullscreen = await page.evaluate(() => ({ full: __epicOde.state.windowFullScreen, view: __epicOde.state.view, cat: __epicOde.state.browse.cat, title: (document.querySelector('.browse-title-row h1') || {}).innerText || '', hintFull: window.__epicOde.state.windowFullScreen }));
  const winAfterBack = await getWin();
  check('in fullscreen, Back (B/Escape) performs normal navigation (category → 全部游戏) and does NOT exit fullscreen', backInFullscreen.full === true && backInFullscreen.view === 'browse' && backInFullscreen.cat === '5' && backInFullscreen.title === '全部游戏' && winAfterBack.top === true && winAfterBack.bounds.width === winAfterBack.display.width && winAfterBack.bounds.height === winAfterBack.display.height, { state: backInFullscreen, bounds: winAfterBack.bounds });
  await press(BTN.VIEW);
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === false, null, { timeout: 6000 });
  await page.waitForTimeout(500);
  const viewBack = await page.evaluate(() => ({ full: __epicOde.state.windowFullScreen, help: !!document.getElementById('gp-help-layer'), hints: document.getElementById('gp-hintbar').innerText.replace(/\s+/g, ' ').trim() }));
  const winBack = await getWin();
  check('View again restores the previous window mode/bounds without opening help', viewBack.full === false && viewBack.help === false && /⧉ 全屏/.test(viewBack.hints) && winBack.bounds.width === winBefore.bounds.width && winBack.bounds.height === winBefore.bounds.height && winBack.top === false, { state: viewBack, bounds: winBack.bounds, before: winBefore.bounds });
  // View no longer opens the help overlay directly; help is reachable from Settings.
  await press(BTN.START);
  await page.waitForFunction(() => __epicOde.state.modal && __epicOde.state.modal.type === 'settings' && !!document.querySelector('.settings-modal'), null, { timeout: 6000 });
  const settingsHelpBtn = await page.evaluate(() => { const b = Array.from(document.querySelectorAll('.settings-modal button')).find(x => x.getAttribute('data-action') === 'open-gamepad-help'); return b ? { text: b.innerText.trim(), present: true } : { present: false }; });
  await page.evaluate(() => document.querySelector('.settings-modal [data-action="open-gamepad-help"]').click());
  await page.waitForFunction(() => !!document.getElementById('gp-help-layer'), null, { timeout: 6000 });
  await page.waitForTimeout(250);
  const helpInfo = await page.evaluate(() => { const rows = Array.from(document.querySelectorAll('#gp-help-layer .gp-map-row')).map(r => r.innerText.replace(/\s+/g, ' ').trim()); return { rows, tip: (document.querySelector('#gp-help-layer .gp-help-tip') || {}).innerText || '', settingsBehind: __epicOde.state.modal && __epicOde.state.modal.type === 'settings' }; });
  check('Settings has a 手柄按键说明 entry that opens the updated help overlay', settingsHelpBtn.present === true && /手柄按键说明/.test(settingsHelpBtn.text) && /Y 切换热度筛选/.test(helpInfo.rows.join(' | ')) && /⧉ 全屏 \/ 窗口/.test(helpInfo.rows.join(' | ')) && /手柄说明/.test(helpInfo.tip) && !/⧉ 本说明/.test(helpInfo.rows.join(' | ')) && helpInfo.settingsBehind === true, { button: settingsHelpBtn.text, rows: helpInfo.rows.slice(4, 8), tip: helpInfo.tip.slice(0, 100) });
  const helpRows = helpInfo.rows.join(' | ');
  check('help overlay documents the swapped v1.13 mapping: LB/RB switch 类型 / 封面, LT/RT switch 页面 (商城 · 库 · 下载 · 收藏 / versions / keyboard pages)', helpInfo.rows.some(r => /^LB RB 切换类型 \/ 封面/.test(r) && /切换游戏类型页面/.test(r) && /本地库切换封面大图游戏/.test(r) && /其他页面按住整页滚动/.test(r)) && helpInfo.rows.some(r => /^LT RT 切换页面/.test(r) && /商城 · 库 · 下载 · 收藏；安装弹窗内切换版本；键盘切页/.test(r)) && /键盘内 Y 与 LT \/ RT 仍可切换字符页/.test(helpInfo.tip) && !/LB RB 切换页面/.test(helpRows) && !/LT RT 切换类型/.test(helpRows), { rows: helpInfo.rows.slice(4, 8), tip: helpInfo.tip.slice(-60) });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v111-help-in-settings.png') });
  await press(BTN.B);
  await page.waitForFunction(() => !document.getElementById('gp-help-layer') && __epicOde.state.modal && __epicOde.state.modal.type === 'settings', null, { timeout: 5000 });
  // v1.13: in the controller keyboard, LT/RT now switch character pages (formerly LB/RB).
  const pathFocus = await page.evaluate(() => { const el = document.getElementById('settings-download-path'); if (!el) return false; el.focus(); return document.activeElement === el; });
  await press(BTN.A);
  await page.waitForFunction(() => !!document.getElementById('gp-vk-layer') && !!document.querySelector('.vk-key'), null, { timeout: 5000 });
  await page.waitForTimeout(250);
  const vkState = () => page.evaluate(() => ({ vk: !!document.getElementById('gp-vk-layer'), mode: document.querySelector('.vk-mode-tab.active') ? document.querySelector('.vk-mode-tab.active').innerText.trim() : '', hints: document.getElementById('gp-hintbar').innerText.replace(/\s+/g, ' ').trim() }));
  const vk0 = await vkState();
  await press(BTN.LB, 420, 220);
  const vkAfterLb = await vkState();
  await press(BTN.RT);
  await page.waitForTimeout(220);
  const vkAfterRt = await vkState();
  await press(BTN.LT);
  await page.waitForTimeout(220);
  const vkAfterLt = await vkState();
  check('in the controller keyboard, LT/RT now switch character pages (字母 → 数字 → 字母), LB no longer switches them, and the hint says LT RT 切换页', pathFocus === true && vk0.vk === true && vk0.mode === '字母' && /LT RT 切换页/.test(vk0.hints) && vkAfterLb.mode === '字母' && vkAfterRt.mode === '数字' && vkAfterLt.mode === '字母', { vk0, vkAfterLb, vkAfterRt, vkAfterLt });
  await press(BTN.B);
  await page.waitForFunction(() => !document.getElementById('gp-vk-layer') && __epicOde.state.modal && __epicOde.state.modal.type === 'settings', null, { timeout: 5000 });
  await page.waitForTimeout(250);
  await press(BTN.B);
  await page.waitForFunction(() => !__epicOde.state.modal, null, { timeout: 5000 });
  check('B closes help back to Settings and B again closes Settings', true, 'closed');

  // Y in Library no longer opens search / VK.
  await page.evaluate(() => __epicOde.navigate('/library'));
  await waitView('library'); await page.waitForTimeout(500);
  await press(BTN.Y);
  await page.waitForTimeout(350);
  const libY = await page.evaluate(() => ({ view: __epicOde.state.view, vk: !!document.getElementById('gp-vk-layer'), modal: __epicOde.state.modal ? __epicOde.state.modal.type : null, searchOpen: !!document.getElementById('top-search') && document.getElementById('top-search').classList.contains('open'), hints: document.getElementById('gp-hintbar').innerText.replace(/\s+/g, ' ').trim() }));
  check('Y in the Library is no longer a search shortcut (no VK/search/modal; Y hint removed)', libY.view === 'library' && libY.vk === false && libY.modal === null && libY.searchOpen === false && !/\bY\b/.test(libY.hints), libY);

  /* ---------- 5. online detail: packages/install section in the right column ---------- */
  await page.evaluate(() => __epicOde.navigate('/browse'));
  await waitView('browse'); await waitBrowse(); await page.waitForTimeout(400);
  const ids = await page.evaluate(() => __epicOde.state.browse.list.slice(0, 10).map(g => String(g.id)));
  let detailId = ''; let pkgCount = 0;
  for (const id of ids) {
    await page.evaluate(id => __epicOde.openGameById(id), id);
    try { await page.waitForFunction(id => { const d = __epicOde.state.detail; return __epicOde.state.view === 'detail' && d.mode === 'online' && String(d.id) === String(id) && !d.loading && !!document.querySelector('.detail-page'); }, id, { timeout: 20000 }); } catch (e) { continue; }
    await page.waitForTimeout(350);
    pkgCount = await page.evaluate(() => document.querySelectorAll('.detail-page #packages .package-row').length);
    if (pkgCount > 0) { detailId = id; break; }
    await page.evaluate(() => __epicOde.navigate('/browse'));
    await page.waitForFunction(() => __epicOde.state.view === 'browse' && !__epicOde.state.browse.loading && !!document.querySelector('.browse-page .game-card'), null, { timeout: 20000 });
    await page.waitForTimeout(250);
  }
  check('opened an online detail that has install packages', !!detailId && pkgCount > 0, { detailId, pkgCount });
  const detailLayout = await page.evaluate(() => {
    const side = document.querySelector('.detail-side-col'); const mainCol = document.querySelector('.detail-main-col'); const pkgs = document.querySelector('#packages');
    const sr = side.getBoundingClientRect(); const mr = mainCol.getBoundingClientRect(); const pr = pkgs.getBoundingClientRect(); const info = side.querySelector('.info-card'); const ir = info.getBoundingClientRect();
    return { id: __epicOde.state.detail.id, title: (document.querySelector('.detail-titles h1') || {}).innerText || '', inSide: !!(side && pkgs && side.contains(pkgs)), inMain: !!(mainCol && pkgs && mainCol.contains(pkgs)), sideFirstChild: !!(side && pkgs && side.firstElementChild === pkgs), packageRows: pkgs.querySelectorAll('.package-row').length, installButtons: pkgs.querySelectorAll('[data-action="open-install"]').length, heading: (pkgs.querySelector('h2') || {}).innerText.replace(/\s+/g, ' ').trim(), mainSections: Array.from(mainCol.querySelectorAll('.content-section h2')).map(h => h.innerText.trim()), duplicateIds: document.querySelectorAll('#packages').length, geometry: { mainRight: Math.round(mr.right), sideLeft: Math.round(sr.left), sideRight: Math.round(sr.right), pkgLeft: Math.round(pr.left), pkgRight: Math.round(pr.right), pkgTop: Math.round(pr.top), sideTop: Math.round(sr.top), infoTop: Math.round(ir.top) }, gridCols: getComputedStyle(document.querySelector('.detail-grid')).gridTemplateColumns };
  });
  check('online detail places 安装包 as the first card in the right column, not in the main column and no longer under media/about', detailLayout.inSide && detailLayout.inMain === false && detailLayout.sideFirstChild === true && detailLayout.packageRows === pkgCount && detailLayout.installButtons === pkgCount && /^安装包/.test(detailLayout.heading) && detailLayout.mainSections.join('|') === '预告与画面|关于这款游戏' && detailLayout.mainSections.indexOf('安装包') < 0 && detailLayout.duplicateIds === 1 && detailLayout.geometry.pkgLeft >= detailLayout.geometry.sideLeft && detailLayout.geometry.pkgRight <= detailLayout.geometry.sideRight + 1 && detailLayout.geometry.pkgLeft > detailLayout.geometry.mainRight && detailLayout.geometry.pkgTop <= detailLayout.geometry.infoTop, detailLayout);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v111-detail-right-install.png') });
  // v2.0.2: on a game detail page LB/RB page the media box (video/images)
  // instead of scrolling the page; LT/RT still switch big pages.
  await page.evaluate(() => { document.getElementById('main').scrollTop = 0; });
  await page.waitForTimeout(250);
  const mediaStart = await page.evaluate(() => ({ view: __epicOde.state.view, index: __epicOde.state.detail.mediaIndex, count: document.querySelectorAll('.detail-media-thumb').length }));
  await press(BTN.RB, 300, 300);
  const mediaNext = await page.evaluate(() => ({ index: __epicOde.state.detail.mediaIndex, focus: (document.activeElement || {}).className || '' }));
  await press(BTN.LB, 300, 300);
  const mediaBack = await page.evaluate(() => ({ index: __epicOde.state.detail.mediaIndex, focus: (document.activeElement || {}).className || '' }));
  check('on a game detail page, RB/LB page the media box next/previous (and focus the play or lightbox control) instead of scrolling the page', mediaStart.view === 'detail' && mediaStart.count > 1 && mediaNext.index === (mediaStart.index + 1) % mediaStart.count && mediaBack.index === mediaStart.index && /video-play-btn|detail-media-image/.test(mediaBack.focus), { mediaStart, mediaNext, mediaBack });
  check('no page/console errors during v1.11 feature checks', errors.length === 0, errors.slice(0, 5));

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'v111-features-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), viewport: await page.evaluate(() => ({ w: innerWidth, h: innerHeight })), checks: results }, null, 2));
  console.log('V1.11 FEATURE REGRESSION PASSED');
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' })); await new Promise(r => setTimeout(r, 1800)); process.exit(0);
}
main().catch(err => { console.error('V1.11 FEATURE REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
