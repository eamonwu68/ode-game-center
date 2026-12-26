#!/usr/bin/env node
/**
 * UI regression for the v1.1 requirements (isolated dev runtime required):
 *  - no local games -> Store first; local games -> Library first
 *  - top nav has only Store + Library; Downloads remains via top-right icon and LB/RB cycle
 *  - genre rail is horizontally scrollable and controller navigation scrolls it/follows focus
 *  - ranking tabs expose only 最新 / 周热度 / 全部热度 and actually change ODE list results
 *  - gamepad onboarding/login focus still works on empty profile
 * Usage: ODE_RUNTIME_EXE=... ODE_TEST_USERDATA=... ODE_EMPTY_USERDATA=... node tests/ui-regression.mjs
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
const emptyData = process.env.ODE_EMPTY_USERDATA || 'E:/GameTools/epic-ode-dev/userdata-empty';
const results = [];
function check(name, pass, extra) {
  results.push({ name, pass: !!pass, extra: extra === undefined ? '' : extra });
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''));
  if (!pass) throw new Error('Check failed: ' + name);
}
const MOCK = function () {
  const m = { connected: false, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
  window.__mockPad = {
    connect: function () { m.connected = true; }, disconnect: function () { m.connected = false; },
    setButton: function (i, pressed) { m.buttons[i] = { pressed: !!pressed, value: pressed ? 1 : 0 }; },
    setAxis: function (i, v) { m.axes[i] = v; }
  };
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: function () {
    const pad = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', connected: m.connected, mapping: 'standard', timestamp: performance.now(), buttons: m.buttons, axes: m.axes };
    return m.connected ? [pad, null, null, null] : [null, null, null, null];
  } });
};

async function main() {
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  fs.rmSync(emptyData, { recursive: true, force: true });
  fs.mkdirSync(emptyData, { recursive: true });
  // No BOM: readUiPrefs is tolerant too, but keep the fixture clean.
  fs.writeFileSync(path.join(emptyData, 'epic-ode-ui.json'), JSON.stringify({ onboardingSeen: true }), 'utf8');

  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.stack || e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.context().addInitScript(`(${MOCK.toString()})();`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && window.__epicOde.state.libraryLoaded && window.__epicOde.state.view === 'library', null, { timeout: 15000 });
  await page.waitForTimeout(2200);
  const press = async (i, ms, rest) => {
    await page.evaluate(i => __mockPad.setButton(i, true), i); await page.waitForTimeout(ms || 85);
    await page.evaluate(i => __mockPad.setButton(i, false), i); await page.waitForTimeout(rest || 125);
  };
  const snap = async l => {
    const s = await page.evaluate(() => {
      const a = document.activeElement, s = __epicOde.state, rail = document.querySelector('.genre-rail');
      const firstStoreSection = document.querySelector('.store-section');
      return {
        view: s.view, ranking: s.ranking, homeRanking: s.homeRanking, browseRanking: s.browse && s.browse.ranking, modal: s.modal && s.modal.type,
        lib: s.library.items.length, nav: Array.from(document.querySelectorAll('.topnav-item')).map(x => x.innerText.replace(/\s+/g, ' ').trim()),
        activeNav: (document.querySelector('.topnav-item.active') || {}).innerText || '', topDownloadActive: document.getElementById('top-downloads-btn').classList.contains('active'),
        focus: { cls: a.className, text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40), action: a.getAttribute && a.getAttribute('data-action'), cat: a.getAttribute && a.getAttribute('data-cat') },
        heroLocalId: document.querySelector('#hero') ? document.querySelector('#hero').getAttribute('data-hero-local-id') : null,
        heroTitle: document.querySelector('#hero .hero-title') ? document.querySelector('#hero .hero-title').textContent : null,
        heroDesc: !!document.querySelector('.hero-desc'), libHeadP: !!document.querySelector('.library-head p'), libFooter: !!document.querySelector('.library-footer'),
        railLeft: rail ? Math.round(rail.scrollLeft) : null, railWidth: rail ? rail.scrollWidth : null, railClient: rail ? rail.clientWidth : null,
        railBtns: Array.from(document.querySelectorAll('.rail-btn')).map(b => b.disabled),
        rankTabs: Array.from(document.querySelectorAll('.rank-tab')).map(b => b.innerText.trim()),
        rankActive: Array.from(document.querySelectorAll('.rank-tab.active')).map(b => b.innerText.trim()),
        firstCard: document.querySelector('.game-card-title') ? document.querySelector('.game-card-title').textContent : null,
        genreOpenAll: firstStoreSection ? !!firstStoreSection.querySelector('[data-action="open-all"]') : null,
        brandGradient: !!document.querySelector('.brand-mark svg linearGradient[id="ode-logo-g"]'),
        downloadsBtn: !!document.getElementById('top-downloads-btn'), hash: location.hash
      };
    });
    if (l) console.log(l, JSON.stringify(s));
    return s;
  };

  let s = await snap('local library boot');
  const expectedFirst = await page.evaluate(() => {
    const items = __epicOde.state.library.items.slice().sort((a, b) => {
      const pa = PlaytimeTracker.summaryForLocal(a), pb = PlaytimeTracker.summaryForLocal(b);
      if (pa.running !== pb.running) return pa.running ? -1 : 1;
      if (pa.lastPlayedAt !== pb.lastPlayedAt) return pb.lastPlayedAt - pa.lastPlayedAt;
      return (Number(b.createtime) || 0) - (Number(a.createtime) || 0);
    });
    return { id: String(items[0].id), title: titleParts(items[0].title).main };
  });
  check('local games -> startup lands on Library', s.view === 'library' && s.lib > 0 && s.activeNav.indexOf('库') === 0, { view: s.view, lib: s.lib });
  check('Library shows only recent-game hero, no long description/footer paragraphs', s.heroLocalId === expectedFirst.id && s.heroTitle === expectedFirst.title && !s.heroDesc && !s.libHeadP && !s.libFooter, { hero: s.heroTitle });
  check('top nav has only Store and Library (Downloads tab removed)', s.nav.length === 2 && s.nav[0] === '商城' && s.nav[1].indexOf('库') === 0 && s.downloadsBtn === true, s.nav);
  check('logo is the new gamepad mark (no shield gradient)', s.brandGradient === true);
  check('compact game cards do not show technical meta', await page.evaluate(() => !document.querySelector('.lib-path') && !document.querySelector('.lib-sub')));

  await page.evaluate(() => __mockPad.connect()); await page.waitForTimeout(800);
  s = await snap('connected');
  check('controller initial focus is recent hero Launch button', s.focus.action === 'launch-local' && s.heroLocalId === expectedFirst.id);

  await press(4); // LB library -> store
  await page.waitForFunction(() => __epicOde.state.view === 'store' && !!document.querySelector('.genre-tile.gp-focused'), null, { timeout: 12000 });
  await page.waitForTimeout(1200);
  s = await snap('store initial');
  check('Store is static catalog, no hero carousel', s.view === 'store' && s.heroLocalId === null && s.firstCard);
  check('genre rail is a single horizontal scroller with arrow controls, no "查看全部" beside title', s.railWidth > s.railClient && s.railBtns.length === 2 && s.railBtns[0] === true && s.railBtns[1] === false && s.genreOpenAll === false, { w: s.railWidth, c: s.railClient, btns: s.railBtns });
  check('ranking tabs are exactly 最新 / 周热度 / 全部热度 (no daily)', JSON.stringify(s.rankTabs) === JSON.stringify(['最新', '周热度', '全部热度']) && s.ranking === '', s.rankTabs);
  check('controller starts on the first priority genre tile (动作冒险)', s.focus.cls.indexOf('genre-tile') >= 0 && s.focus.cat === '438', s.focus);

  for (let i = 0; i < 8; i += 1) { await press(15); await page.waitForTimeout(150); }
  await page.waitForTimeout(500);
  s = await snap('after 8x right');
  check('D-pad traverses off-screen genre tiles and auto-scrolls the rail', s.focus.cls.indexOf('genre-tile') >= 0 && s.railLeft > 150 && s.railBtns[0] === false, { focus: s.focus.text, left: s.railLeft });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v11-genre-scrolled.png') });

  // controller A activates the focused native ranking tab
  await page.evaluate(() => { const b = Array.from(document.querySelectorAll('.rank-tab')).find(x => x.getAttribute('data-ranking') === 'views_week'); b.focus(); });
  await press(0);
  await page.waitForFunction(() => __epicOde.state.homeRanking === 'views_week' && !__epicOde.state.homeLoading && document.querySelectorAll('.game-card').length > 0, null, { timeout: 20000 });
  await page.waitForTimeout(300);
  s = await snap('week hot via A');
  const titles = { week: await page.evaluate(() => Array.from(document.querySelectorAll('.game-card-title')).slice(0, 2).map(x => x.textContent)) };
  check('controller A activates 周热度 and loads ranked results', s.ranking === 'views_week' && s.homeRanking === 'views_week' && s.rankActive.indexOf('周热度') >= 0 && s.firstCard, { first: s.firstCard });
  for (const [rank, label] of [['', 'latest'], ['views_total', 'total']]) {
    await page.evaluate(rank => { Array.from(document.querySelectorAll('.rank-tab')).find(x => x.getAttribute('data-ranking') === rank).click(); }, rank);
    await page.waitForFunction(rank => __epicOde.state.homeRanking === rank && !__epicOde.state.homeLoading && document.querySelectorAll('.game-card').length > 0, rank, { timeout: 20000 });
    await page.waitForTimeout(250);
    titles[label] = await page.evaluate(() => Array.from(document.querySelectorAll('.game-card-title')).slice(0, 2).map(x => x.textContent));
  }
  check('最新 / 周热度 / 全部热度 return distinct real ODE lists', titles.week[0] !== titles.total[0] && titles.week[0] !== titles.latest[0] && titles.total[0] !== titles.latest[0], titles);

  // LB/RB cycle still reaches Downloads without a third visible tab
  await press(5); await page.waitForFunction(() => __epicOde.state.view === 'library' && !!document.querySelector('#main .gp-focused'), null, { timeout: 8000 });
  await press(5); await page.waitForFunction(() => __epicOde.state.view === 'downloads' && !!document.querySelector('#main .gp-focused'), null, { timeout: 8000 });
  await page.waitForTimeout(600);
  s = await snap('downloads via controller');
  check('Downloads is reachable with LB/RB, has no tab: no active nav item, top-right icon highlighted', s.view === 'downloads' && s.activeNav === '' && s.topDownloadActive === true && s.nav.length === 2, { active: s.activeNav, topActive: s.topDownloadActive });
  await press(5); await page.waitForFunction(() => __epicOde.state.view === 'store' && !!document.querySelector('.genre-tile.gp-focused'), null, { timeout: 12000 });
  await page.waitForTimeout(1000);
  // browse with week ranking preserves rank in hash and active tab
  await page.evaluate(() => { Array.from(document.querySelectorAll('.rank-tab')).find(x => x.getAttribute('data-ranking') === 'views_week').click(); });
  await page.waitForFunction(() => __epicOde.state.homeRanking === 'views_week' && !__epicOde.state.homeLoading, null, { timeout: 20000 });
  await page.evaluate(() => { const t = Array.from(document.querySelectorAll('.genre-tile')).find(x => x.getAttribute('data-cat') === '456'); t.focus(); });
  await press(0);
  await page.waitForFunction(() => __epicOde.state.view === 'browse' && !__epicOde.state.browse.loading && document.querySelectorAll('.game-card').length > 0, null, { timeout: 20000 });
  await page.waitForTimeout(400);
  s = await snap('browse hot');
  check('category browsing keeps 周热度 (hash + active tab + results)', s.view === 'browse' && s.browseRanking === 'views_week' && s.ranking === 'views_week' && s.rankActive.indexOf('周热度') >= 0 && /rank=views_week/.test(s.hash), { hash: s.hash, active: s.rankActive });
  check('no page/console errors during local library + store checks', errors.length === 0, errors.slice(0, 3));
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' }));
  await new Promise(r => setTimeout(r, 2600));

  // Empty profile: first run must land on Store
  const app2 = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + emptyData], env, timeout: 30000 });
  const page2 = await app2.firstWindow({ timeout: 30000 });
  const errors2 = [];
  page2.on('pageerror', e => errors2.push(String(e.stack || e)));
  await page2.context().addInitScript(`(${MOCK.toString()})();`);
  await page2.reload({ waitUntil: 'domcontentloaded' });
  await page2.waitForFunction(() => window.__epicOde && window.__epicOde.state.libraryLoaded && window.__epicOde.state.view === 'store', null, { timeout: 15000 });
  await page2.waitForTimeout(1600);
  const e = await page2.evaluate(() => ({
    view: __epicOde.state.view, lib: __epicOde.state.library.items.length, modal: __epicOde.state.modal && __epicOde.state.modal.type,
    hash: location.hash, activeNav: (document.querySelector('.topnav-item.active') || {}).innerText || '', hero: !!document.querySelector('#hero'),
    genreRail: !!document.querySelector('.genre-rail'), hasStoreMasthead: !!document.querySelector('.store-banner'), rankTabs: Array.from(document.querySelectorAll('.rank-tab')).map(b => b.innerText.trim())
  }));
  console.log('empty boot', JSON.stringify(e));
  check('no local games -> startup lands on Store, not Library', e.view === 'store' && e.lib === 0 && e.hash === '#/store' && e.activeNav === '商城' && e.hero === false && e.genreRail === true && e.hasStoreMasthead === false, e);
  check('empty-profile ranking tabs still correct', JSON.stringify(e.rankTabs) === JSON.stringify(['最新', '周热度', '全部热度']));
  await page2.screenshot({ path: path.join(ROOT, 'screenshots', 'v11-store-first-run-empty.png') });
  await page2.evaluate(() => __mockPad.connect()); await page2.waitForTimeout(800);
  const fs0 = await page2.evaluate(() => ({ cls: document.activeElement.className, action: document.activeElement.getAttribute('data-action') }));
  check('empty-profile controller focus starts on first genre tile', fs0.cls.indexOf('genre-tile') >= 0 && fs0.action === 'open-category', fs0);
  check('no page errors on empty profile', errors2.length === 0, errors2.slice(0, 2));
  await page2.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' }));
  await new Promise(r => setTimeout(r, 2000));
  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'ui-v1.1-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('UI REGRESSION PASSED');
  process.exit(0);
}

main().catch(async err => { console.error('UI REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
