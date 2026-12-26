#!/usr/bin/env node
/**
 * v1.4 regression: library cleanup (no serials / no unplayed time / launch icon only when selected /
 * renamed 本地游戏), icon-only library filter, search next to tabs with page-aware scope,
 * fixed genre priority, genre tags on Store cards, download-history playtime and local ratings/reviews.
 * Usage: ODE_RUNTIME_EXE=... ODE_TEST_USERDATA=... node tests/library-downloads-reviews-e2e.mjs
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
  fs.rmSync(path.join(userData, 'epic-ode-reviews.json'), { force: true });
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = []; page.on('pageerror', e => errors.push('PAGE ' + (e.stack || e))); page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  await page.context().addInitScript(`(${MOCK.toString()})();`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library', null, { timeout: 15000 });
  await page.waitForFunction(() => { const s = __epicOde.state, items = s.library.items; return items.length > 0 && items.every(i => Object.prototype.hasOwnProperty.call(s.localMatches, String(i.id)) && s.localMatches[String(i.id)] !== undefined); }, null, { timeout: 30000 });
  await page.waitForTimeout(800);

  const lib = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('.lib-card'));
    const played = [], unplayed = [];
    cards.forEach(card => { const item = findLocalById(card.getAttribute('data-local-id')); const p = PlaytimeTracker.summaryForLocal(item); const has = !!(p.running || p.lastPlayedAt || p.totalSeconds > 0); (has ? played : unplayed).push({ id: item.id, title: card.querySelector('.lib-title').innerText, stats: card.querySelector('.lib-stats') ? card.querySelector('.lib-stats').innerText : null, text: card.innerText }); });
    const opp = document.querySelector('.library-page').innerText;
    return { heading: document.querySelector('.library-head h1').innerText.replace(/\s+/g, ' ').trim(), serialCount: document.querySelectorAll('.lib-serial, .lib-hero-no').length, hasNoText: /No\.\d+/.test(opp), unplayedMentions: (opp.match(/未玩/g) || []).length, played, unplayed, heroMeta: !!document.querySelector('.hero-meta'), cards: cards.length };
  });
  check('library is titled 本地游戏 and has no No.xxx collection numbers anywhere', lib.heading.indexOf('本地游戏') === 0 && lib.serialCount === 0 && lib.hasNoText === false, { heading: lib.heading, serialCount: lib.serialCount, hasNoText: lib.hasNoText });
  check('played local games show their playtime; unplayed games have no 未玩/time label', lib.played.length >= 1 && lib.played.every(c => !!c.stats && c.stats.indexOf('未玩') < 0) && lib.unplayed.length >= 1 && lib.unplayed.every(c => c.stats === null) && lib.unplayedMentions === 0, { played: lib.played.map(c => c.stats), unplayed: lib.unplayed.length, unplayedMentions: lib.unplayedMentions });
  check('hero shows playtime only for a played game; switching to an unplayed game hides the meta line', lib.heroMeta === true, { heroMeta: lib.heroMeta });
  const heroSwitch = await page.evaluate(async () => {
    const items = orderedLibraryItems(); const idx = items.findIndex(i => { const p = PlaytimeTracker.summaryForLocal(i); return !(p.running || p.lastPlayedAt || p.totalSeconds > 0); });
    window.__epicOde.selectLibraryHero(idx); await new Promise(r => setTimeout(r, 250));
    const u = { heroMeta: !!document.querySelector('.hero-meta'), label: document.querySelector('.hero-state').innerText.trim() };
    window.__epicOde.selectLibraryHero(0); await new Promise(r => setTimeout(r, 250));
    return u;
  });
  check('unplayed hero has no playtime meta and no 未玩 label', heroSwitch.heroMeta === false && heroSwitch.label.indexOf('未玩') < 0, heroSwitch);
  await page.waitForTimeout(250);
  const playOpacity = async () => page.evaluate(() => Array.from(document.querySelectorAll('.lib-card .lib-play')).map(b => Number(getComputedStyle(b).opacity)));
  const op0 = await playOpacity();
  check('library launch icons are hidden by default (not persistent)', op0.length >= 9 && op0.every(v => v === 0), op0);
  await page.evaluate(() => { document.getElementById('main').scrollTop = Math.max(0, document.querySelector('.library-head').offsetTop - 24); }); await page.waitForTimeout(300);
  const cardRect = await page.evaluate(() => { const r = document.querySelector('.library-head').getBoundingClientRect(); return { x: Math.round(innerWidth / 2), y: Math.round(r.bottom + 60) }; });
  await page.mouse.move(cardRect.x, cardRect.y); await page.waitForTimeout(350);
  const opHover = await playOpacity();
  check('hovering/selecting a local card reveals only that card’s launch icon', opHover.some(v => v > 0.9) && opHover.filter(v => v > 0.9).length === 1, opHover);
  await page.mouse.move(8, 8); await page.waitForTimeout(350);
  const opAway = await playOpacity();
  check('moving away hides the launch icon again', opAway.every(v => v === 0), opAway);
  await page.evaluate(() => { document.getElementById('main').scrollTop = 0; __mockPad.connect(); }); await page.waitForTimeout(800);
  for (let i = 0; i < 5; i += 1) {
    const inCard = await page.evaluate(() => !!(document.activeElement && document.activeElement.closest('[data-library-card]')));
    if (inCard) break;
    await page.evaluate(() => __mockPad.setButton(13, true)); await page.waitForTimeout(85); await page.evaluate(() => __mockPad.setButton(13, false)); await page.waitForTimeout(140);
  }
  const gp = await page.evaluate(() => { const f = document.querySelector('.lib-card.gp-focused'); return { focused: !!f, opacity: f ? Number(getComputedStyle(f.querySelector('.lib-play')).opacity) : null, count: document.querySelectorAll('.lib-card .lib-play').length }; });
  check('gamepad selection reveals the launch icon on the focused card only', gp.focused && gp.opacity > 0.9, gp);
  await page.evaluate(() => { __mockPad.disconnect(); }); await page.waitForTimeout(500);

  // Icon-only library filter
  const filter0 = await page.evaluate(() => { const b = document.getElementById('library-search-box'), i = document.getElementById('library-search'); return { open: b.classList.contains('open'), w: Math.round(i.getBoundingClientRect().width), op: getComputedStyle(i).opacity, toggleW: document.getElementById('library-search-toggle').offsetWidth }; });
  check('library right-side filter is collapsed to an icon only', !filter0.open && filter0.w <= 2 && filter0.op === '0' && filter0.toggleW === 38, filter0);
  await page.evaluate(() => document.getElementById('library-search-toggle').click()); await page.waitForTimeout(500);
  const filter1 = await page.evaluate(() => { const b = document.getElementById('library-search-box'), i = document.getElementById('library-search'); return { open: b.classList.contains('open'), w: Math.round(i.getBoundingClientRect().width), op: Number(getComputedStyle(i).opacity), focus: document.activeElement.id }; });
  check('clicking the filter icon expands and focuses the library filter input', filter1.open && filter1.w >= 200 && filter1.op > 0.9 && filter1.focus === 'library-search', filter1);
  const filterTyped = await page.evaluate(() => { const i = document.getElementById('library-search'); i.value = '蜘蛛'; i.dispatchEvent(new Event('input', { bubbles: true })); return { query: __epicOde.state.library.query, cards: document.querySelectorAll('.lib-card').length, dotHidden: document.querySelector('.library-filter-dot').hidden }; });
  check('the library filter still narrows the local grid live', filterTyped.query === '蜘蛛' && filterTyped.cards === 1 && filterTyped.dotHidden === false, filterTyped);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const filterEsc = await page.evaluate(() => { const b = document.getElementById('library-search-box'), i = document.getElementById('library-search'); return { open: b.classList.contains('open'), focus: document.activeElement.id, w: Math.round(i.getBoundingClientRect().width) }; });
  check('Escape collapses the library filter back to its icon (filter remains applied)', !filterEsc.open && filterEsc.focus === 'library-search-toggle' && filterEsc.w <= 2, filterEsc);
  await page.evaluate(() => { const i = document.getElementById('library-search'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('library-search-toggle').click(); }); await page.waitForTimeout(500);
  await page.evaluate(() => document.activeElement && document.activeElement.blur()); await page.waitForTimeout(400);
  const filterBlur = await page.evaluate(() => ({ open: document.getElementById('library-search-box').classList.contains('open'), cards: document.querySelectorAll('.lib-card').length }));
  check('blurring the filter collapses it; clearing restores all local cards', !filterBlur.open && filterBlur.cards >= 9, filterBlur);

  // Top-bar search sits immediately right of the Store/Library tabs; scope follows current page.
  const tb = await page.evaluate(() => { const lib = document.querySelector('.topnav-item[data-nav="library"]').getBoundingClientRect(), t = document.getElementById('top-search-toggle').getBoundingClientRect(); return { leftInLeft: !!document.getElementById('top-search').closest('.topbar-left'), libRight: Math.round(lib.right), toggleLeft: Math.round(t.left), gap: Math.round(t.left - lib.right), centerX: Math.round(t.left + t.width / 2), w: innerWidth, hasCenter: !!document.querySelector('.topbar-center'), placeholder: document.getElementById('global-search').placeholder }; });
  check('search icon is now on the left, immediately after 商城/库 tabs (not centered)', tb.leftInLeft && tb.gap >= 0 && tb.gap <= 24 && tb.centerX < tb.w * 0.45 && tb.hasCenter === false, tb);
  check('search placeholder reflects the current section (Library filters local games)', /本地游戏/.test(tb.placeholder), tb.placeholder);
  await page.evaluate(() => document.getElementById('top-search-toggle').click()); await page.waitForTimeout(500);
  await page.evaluate(() => { const i = document.getElementById('global-search'); i.value = '蜘蛛'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await page.waitForTimeout(200);
  const topLib = await page.evaluate(() => ({ query: __epicOde.state.library.query, cards: document.querySelectorAll('.lib-card').length, view: __epicOde.state.view }));
  check('searching from Library searches the local library', topLib.view === 'library' && topLib.query === '蜘蛛' && topLib.cards === 1, topLib);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.evaluate(() => { const i = document.getElementById('library-search'); if (i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); } });

  await page.evaluate(() => { Array.from(document.querySelectorAll('.topnav-item')).find(b => b.getAttribute('data-nav') === 'store').click(); });
  await page.waitForFunction(() => __epicOde.state.view === 'store' && __epicOde.state.home && __epicOde.state.home.list.length >= 24, null, { timeout: 20000 }); await page.waitForTimeout(500);
  const store = await page.evaluate(() => ({
    genreOrder: Array.from(document.querySelectorAll('.genre-tile')).map(b => ({ id: b.getAttribute('data-cat'), name: b.querySelector('.genre-name').innerText.trim() })),
    cards: document.querySelectorAll('#home-games .game-card').length, tags: Array.from(document.querySelectorAll('#home-games .game-card')).map(c => c.querySelector('.game-genre-tag') ? c.querySelector('.game-genre-tag').innerText.trim() : ''), placeholder: document.getElementById('global-search').placeholder
  }));
  check('Store genres use the fixed blockbuster priority order (动作冒险 → 角色扮演 → 枪战射击 → …)', store.genreOrder.slice(0, 10).map(g => g.name).join('|') === '动作冒险|角色扮演|枪战射击|恐怖惊悚|策略战棋|即时战略|模拟经营|体育竞速|模拟机整合|休闲益智', store.genreOrder.map(g => g.name));
  check('every Store/browse game card is labelled with its ODE category', store.cards >= 24 && store.tags.every(t => t.length > 0), { cards: store.cards, sample: store.tags.slice(0, 6) });
  check('search placeholder on Store is the online-store prompt', /搜索游戏/.test(store.placeholder), store.placeholder);
  await page.evaluate(() => document.getElementById('top-search-toggle').click()); await page.waitForTimeout(450);
  await page.evaluate(() => { const i = document.getElementById('global-search'); i.value = 'lumberjack'; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('global-search-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  await page.waitForFunction(() => __epicOde.state.view === 'browse' && /lumberjack/i.test(__epicOde.state.browse.q || '') && !__epicOde.state.browse.loading, null, { timeout: 20000 });
  const storeSearch = await page.evaluate(() => ({ view: __epicOde.state.view, q: __epicOde.state.browse.q, results: document.querySelectorAll('.game-card').length, tag: document.querySelector('.game-card .game-genre-tag') ? document.querySelector('.game-card .game-genre-tag').innerText.trim() : null }));
  check('searching from Store searches online Store games (goes to Browse results, tagged cards)', storeSearch.view === 'browse' && /lumberjack/i.test(storeSearch.q) && storeSearch.results >= 1 && !!storeSearch.tag, storeSearch);

  // Downloads history: playtime + local rating/review, never shown in Library.
  await page.evaluate(() => __epicOde.navigate('/downloads'));
  await page.waitForFunction(() => __epicOde.state.view === 'downloads' && __epicOde.state.downloads.tasks.length > 0, null, { timeout: 12000 }); await page.waitForTimeout(500);
  const dl0 = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('.task-row'));
    const desk = rows.find(r => /桌面农场/.test(r.innerText));
    return { rows: rows.length, desk: desk ? { meta: desk.querySelector('.task-meta') ? desk.querySelector('.task-meta').innerText.replace(/\s+/g, ' ').trim() : null, playtime: desk.querySelector('.task-playtime') ? desk.querySelector('.task-playtime').innerText.trim() : null, stars: desk.querySelectorAll('.star-btn').length, reviewBtn: !!desk.querySelector('.review-btn') } : null, emptyPlaytimeRows: rows.filter(r => r.querySelector('.task-playtime')).length, noUnplayedText: !Array.from(document.querySelectorAll('.task-playtime')).some(x => /未玩/.test(x.innerText)) };
  });
  check('Downloads history shows recorded playtime for a previously played downloaded game', !!dl0.desk && /已玩 6 秒/.test(dl0.desk.playtime || '') && dl0.noUnplayedText, dl0.desk);
  check('completed download rows expose five rating stars and a write-review action', dl0.desk && dl0.desk.stars === 5 && dl0.desk.reviewBtn, dl0.desk);
  const rateInfo = await page.evaluate(() => {
    const row = Array.from(document.querySelectorAll('.task-row')).find(r => /桌面农场/.test(r.innerText));
    const star = Array.from(row.querySelectorAll('.star-btn')).find(b => b.getAttribute('data-rating') === '4');
    star.click();
    return { key: star.getAttribute('data-review-key'), title: star.getAttribute('data-title') };
  });
  await page.waitForTimeout(250);
  const rated = await page.evaluate(() => { const row = Array.from(document.querySelectorAll('.task-row')).find(r => /桌面农场/.test(r.innerText)); return { active: row.querySelectorAll('.star-btn.active').length, stored: window.ReviewStore.get(window.ReviewStore.keyFor(window.__epicOde.state.downloads.tasks.find(t => /桌面农场/.test(t.title || '')), findLocalByTask(window.__epicOde.state.downloads.tasks.find(t => /桌面农场/.test(t.title || ''))))), file: window.ReviewStore.filePath() }; });
  check('clicking the 4th star records a 4/5 rating in the local reviews file', rated.active === 4 && rated.stored.rating === 4 && /epic-ode-reviews\.json$/.test(rated.file) && fs.existsSync(rated.file), { active: rated.active, rating: rated.stored.rating, file: rated.file });
  await page.evaluate(() => { const row = Array.from(document.querySelectorAll('.task-row')).find(r => /桌面农场/.test(r.innerText)); row.querySelector('.review-btn').click(); });
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'review' && !!document.getElementById('review-text-input'), null, { timeout: 6000 });
  const modal0 = await page.evaluate(() => ({ starsActive: document.querySelectorAll('.review-modal .review-star.active').length, label: document.getElementById('review-rating-label').innerText, title: document.querySelector('.review-game-title').innerText }));
  check('the review editor opens from the Downloads row pre-filled with the existing rating', modal0.starsActive === 4 && /已评分 4 \/ 5/.test(modal0.label) && /桌面农场/.test(modal0.title), modal0);
  await page.evaluate(() => document.getElementById('review-text-input').focus());
  await page.keyboard.type('本地测试评价：很放松'); await page.waitForTimeout(200);
  const typed = await page.evaluate(() => ({ draft: window.__epicOde.state.modal.draft.text, chars: document.getElementById('review-char-count').innerText }));
  check('typing in the review textarea updates the draft and character count', /本地测试评价：很放松/.test(typed.draft) && Number(typed.chars) === typed.draft.length, typed);
  await page.evaluate(() => document.getElementById('review-save-btn').click()); await page.waitForTimeout(500);
  const saved = await page.evaluate(() => { const row = Array.from(document.querySelectorAll('.task-row')).find(r => /桌面农场/.test(r.innerText)); return { modal: window.__epicOde.state.modal, excerpt: row.querySelector('.task-review-excerpt') ? row.querySelector('.task-review-excerpt').innerText.trim() : null, active: row.querySelectorAll('.star-btn.active').length, reviewBtn: row.querySelector('.review-btn').innerText.trim() }; });
  check('saving the review shows the excerpt in the Downloads row and keeps the 4/5 stars', !saved.modal && /本地测试评价：很放松/.test(saved.excerpt || '') && saved.active === 4, saved);
  const fileData = JSON.parse(fs.readFileSync(path.join(userData, 'epic-ode-reviews.json'), 'utf8'));
  const storedEntry = Object.values(fileData.games).find(e => /桌面农场/.test(e.title || ''));
  check('rating and review are persisted locally under the ODE userData directory', !!storedEntry && storedEntry.rating === 4 && storedEntry.review === '本地测试评价：很放松' && storedEntry.title && fileData.version === 1, storedEntry);
  await page.evaluate(() => __epicOde.navigate('/library'));
  await page.waitForFunction(() => __epicOde.state.view === 'library' && !!document.querySelector('.library-page'), null, { timeout: 10000 }); await page.waitForTimeout(300);
  const libClean = await page.evaluate(() => ({ ratingUi: document.querySelectorAll('.library-page .task-rating, .library-page .review-btn, .library-page .star-btn, .library-page .task-review-excerpt').length, text: document.querySelector('.library-page').innerText.includes('本地测试评价') }));
  check('ratings/reviews are not shown on the Library page', libClean.ratingUi === 0 && libClean.text === false, libClean);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library', null, { timeout: 15000 }); await page.waitForTimeout(500);
  await page.evaluate(() => __epicOde.navigate('/downloads'));
  await page.waitForFunction(() => __epicOde.state.view === 'downloads' && __epicOde.state.downloads.tasks.length > 0, null, { timeout: 12000 }); await page.waitForTimeout(500);
  const persisted = await page.evaluate(() => { const row = Array.from(document.querySelectorAll('.task-row')).find(r => /桌面农场/.test(r.innerText)); return { active: row ? row.querySelectorAll('.star-btn.active').length : null, excerpt: row && row.querySelector('.task-review-excerpt') ? row.querySelector('.task-review-excerpt').innerText.trim() : null }; });
  check('rating and review survive a full app reload', persisted.active === 4 && /本地测试评价：很放松/.test(persisted.excerpt || ''), persisted);
  check('no page/console errors during v1.4 checks', errors.length === 0, errors.slice(0, 3));

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'library-downloads-reviews-v1.4-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('LIBRARY / DOWNLOADS / REVIEWS REGRESSION PASSED');
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' })); await new Promise(r => setTimeout(r, 1800)); process.exit(0);
}
main().catch(err => { console.error('LIBRARY/DOWNLOADS/REVIEWS REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
