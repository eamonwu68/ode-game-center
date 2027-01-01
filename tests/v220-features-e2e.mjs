#!/usr/bin/env node
/**
 * v2.2.0 feature regression (Windows, isolated ODE runtime/profile):
 *  1. Store detail: a 收藏 button sits at the right end of the action row
 *     (after 安装游戏 / 查看安装包, or after the installed-game buttons). Clicking
 *     it adds the game to epic-ode-favorites.json, fills the star, and shows a
 *     count badge on the new top-right 收藏 icon next to 下载.
 *  2. Persistence: reloading the app keeps the favorite; the topbar 收藏 icon
 *     opens a /favorites page laid out like the downloads page.
 *  3. Local backup: export includes favorites, the import preview lists them,
 *     and importing restores them.
 *  4. RT/LT cycles 收藏 → 商城 → 库 → 下载 → 收藏 (favorites detail remembered by
 *     the store tab is allowed to restore, like v2.0.4).
 *  5. B / Esc / the back button stay inside the detail's own domain: B from a
 *     store detail returns to the store list (never to 库 or 收藏 pages that
 *     were only reached by RT/LT hard switches), even after a full RT cycle and
 *     when the list card + scroll were remembered. B from a favorites detail
 *     returns to /favorites; B from a local detail returns to 库.
 *  6. Removing the favorite from its row (star button) restores the empty state.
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
const FAV_FILE = path.join(userData, 'epic-ode-favorites.json');
const TMP_BACKUP = path.join(userData, 'v220-backup-tmp.json');
const results = [];
let app = null;
let originalFav = null;
let hadFavFile = false;

function check(name, pass, extra) {
  results.push({ name, pass: !!pass, extra: extra === undefined ? '' : extra });
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''));
  if (!pass) throw new Error('Check failed: ' + name);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function clickSel(page, selector) {
  await page.evaluate((sel) => { const el = document.querySelector(sel); if (!el) throw new Error('Missing element: ' + sel); el.click(); }, selector);
}
function restoreTestFiles() {
  try {
    if (hadFavFile) fs.writeFileSync(FAV_FILE, originalFav);
    else if (fs.existsSync(FAV_FILE)) fs.unlinkSync(FAV_FILE);
  } catch (e) { /* best effort */ }
  try { if (fs.existsSync(TMP_BACKUP)) fs.unlinkSync(TMP_BACKUP); } catch (e) { /* best effort */ }
}

async function main() {
  if (/Roaming[\\/]+ODE 多功能助手/i.test(userData)) throw new Error('Refusing to run against the real ODE profile');
  if (!fs.existsSync(exe)) throw new Error('ODE test executable not found: ' + exe);
  hadFavFile = fs.existsSync(FAV_FILE);
  if (hadFavFile) originalFav = fs.readFileSync(FAV_FILE);
  try { if (fs.existsSync(FAV_FILE)) fs.unlinkSync(FAV_FILE); } catch (e) { /* ignore */ }

  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE ' + (e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('CONSOLE ' + m.text()); });
  const booted = () => page.waitForFunction(() => window.__epicOde && __epicOde.state.booted && __epicOde.state.libraryLoaded, null, { timeout: 30000 });
  await booted();
  await page.waitForTimeout(500);
  await page.context().addInitScript(function mockXboxGamepad() {
    const pad = { connected: false, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
    window.__mockPad = { connect() { pad.connected = true; }, disconnect() { pad.connected = false; }, setButton(i, pressed, value) { pad.buttons[i] = { pressed: !!pressed || (value || 0) > 0.5, value: value !== undefined ? value : (pressed ? 1 : 0) }; }, setAxis(i, v) { pad.axes[i] = v; } };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: function () { const snapshot = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', connected: pad.connected, mapping: 'standard', timestamp: performance.now(), buttons: pad.buttons.map(b => ({ pressed: b.pressed, value: b.value })), axes: pad.axes.slice(), vibrationActuator: { playEffect: () => Promise.resolve('complete') } }; return pad.connected ? [snapshot, null, null, null] : [null, null, null, null]; } });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await booted();
  await page.waitForTimeout(500);
  const connectPad = async () => {
    await page.evaluate(() => window.__mockPad.connect());
    await page.waitForFunction(() => GamepadUI.getStatus().connected === true && GamepadUI.getStatus().inputMode === 'gamepad', null, { timeout: 8000 });
    await page.waitForTimeout(400);
  };
  await connectPad();
  const BTN = { A: 0, B: 1, LT: 6, RT: 7 };
  const press = async (idx, holdMs, restMs) => {
    await page.evaluate((i) => window.__mockPad.setButton(i, false, 1), idx);
    await page.waitForTimeout(holdMs === undefined ? 90 : holdMs);
    await page.evaluate((i) => window.__mockPad.setButton(i, false, 0), idx);
    await page.waitForTimeout(restMs === undefined ? 300 : restMs);
  };
  const waitStoreList = (hash) => page.waitForFunction((h) => {
    const b = __epicOde.state.browse;
    return __epicOde.state.view === 'browse' && !b.loading && document.querySelectorAll('.browse-page [data-game-card]').length >= 8 && (!h || location.hash === h);
  }, hash || null, { timeout: 25000 });
  const pickCard = async (preferredId) => page.evaluate((pref) => {
    const main = document.getElementById('main');
    const cards = Array.from(document.querySelectorAll('.browse-page [data-game-card]'));
    const card = (pref && cards.find((c) => c.getAttribute('data-game-id') === pref)) || cards[Math.min(10, cards.length - 1)];
    const rect = card.getBoundingClientRect();
    const mr = main.getBoundingClientRect();
    main.scrollTop = Math.max(0, main.scrollTop + (rect.top - mr.top) - (main.clientHeight - rect.height) / 2);
    card.focus({ preventScroll: true });
    return { cardId: card.getAttribute('data-game-id'), scrollTop: main.scrollTop, hash: location.hash };
  }, preferredId || '');
  const waitDetail = (id, extra) => page.waitForFunction((arg) => {
    const d = __epicOde.state.detail;
    if (__epicOde.state.view !== 'detail' || d.mode !== 'online' || String(d.id) !== String(arg.id) || d.loading || !document.querySelector('.detail-page .detail-actions')) return false;
    if (arg.origin && d.origin !== arg.origin) return false;
    return true;
  }, { id: id, origin: extra && extra.origin }, { timeout: 20000 });

  /* ---------- 1. favorite button in the store detail action row ---------- */
  await page.evaluate(() => __epicOde.navigate('/browse?cat=438&rank=views_week'));
  await waitStoreList();
  await page.waitForTimeout(350);
  const list1 = await pickCard();
  check('selected a game card on the genre/ranking store page', !!list1.cardId && list1.scrollTop > 80, list1);
  await press(BTN.A, 120, 500);
  await waitDetail(list1.cardId);
  await page.waitForTimeout(300);
  const actions = await page.evaluate(() => {
    const row = document.querySelector('.detail-actions');
    const btns = Array.from(row.querySelectorAll('button'));
    const fav = row.querySelector('[data-action="toggle-favorite"]');
    const first = btns[0];
    const prev = btns.length > 1 ? btns[btns.length - 2] : first;
    const fr = fav ? fav.getBoundingClientRect() : null;
    const pr = prev ? prev.getBoundingClientRect() : null;
    const r1 = first ? first.getBoundingClientRect() : null;
    return {
      count: btns.length, isLast: btns[btns.length - 1] === fav, favText: fav ? fav.textContent.trim() : '',
      pressed: fav ? fav.getAttribute('aria-pressed') : '', firstText: first ? first.textContent.trim() : '',
      firstAction: first ? first.getAttribute('data-action') : '', prevAction: prev ? prev.getAttribute('data-action') : '',
      favLeft: fr ? fr.left : 0, prevRight: pr ? pr.right : 0, firstLeft: r1 ? r1.left : 0,
      sameRow: !!(fr && pr && fr.left >= pr.right - 2 && fr.top < pr.bottom && fr.bottom > pr.top),
      titles: btns.map(b => b.textContent.trim())
    };
  });
  check('the favorite button is at the right end of the store detail action row, immediately right of 安装游戏 / 查看安装包', actions.isLast && actions.count >= 2 && actions.favText.indexOf('收藏') >= 0 && actions.pressed === 'false' && actions.sameRow && actions.favLeft > actions.firstLeft, actions);

  const topbar = await page.evaluate(() => {
    const dl = document.getElementById('top-downloads-btn');
    const fv = document.getElementById('top-favorites-btn');
    return { dl: !!dl, fv: !!fv, adjacent: !!(dl && fv && dl.nextElementSibling === fv), inRight: !!(dl && fv && dl.closest('.topbar-right') && fv.closest('.topbar-right')), title: fv ? fv.title : '', pressed: fv ? fv.getAttribute('aria-pressed') : '' };
  });
  check('a 收藏 icon sits right next to the downloads icon in the top-right topbar', topbar.dl && topbar.fv && topbar.adjacent && topbar.inRight && topbar.title === '收藏', topbar);

  /* ---------- 2. click favorite: fills the star, badge + file ---------- */
  await clickSel(page, '.detail-actions [data-action="toggle-favorite"]');
  await page.waitForFunction((id) => window.FavoriteStore && FavoriteStore.has(id) && /已收藏/.test((document.querySelector('.detail-actions [data-action="toggle-favorite"]') || {}).textContent || ''), list1.cardId, { timeout: 5000 });
  await page.waitForTimeout(350);
  const favState = await page.evaluate((id) => {
    const fav = document.querySelector('.detail-actions [data-action="toggle-favorite"]');
    const badge = document.getElementById('top-favorites-badge');
    return { has: FavoriteStore.has(id), pressed: fav.getAttribute('aria-pressed'), text: fav.textContent.trim(), active: fav.classList.contains('active'), badgeHidden: badge.hidden, badge: badge.textContent, filePath: FavoriteStore.filePath(), title: (FavoriteStore.all()[id] || {}).title || '' };
  }, list1.cardId);
  let stored = null;
  try { stored = JSON.parse(fs.readFileSync(FAV_FILE, 'utf8')); } catch (e) { stored = null; }
  check('clicking the favorite button adds the game, fills the star and updates the topbar badge', favState.has && favState.pressed === 'true' && favState.active && favState.text.indexOf('已收藏') >= 0 && favState.badgeHidden === false && favState.badge === '1', favState);
  check('the favorite is persisted to epic-ode-favorites.json with its title and display snapshot', !!stored && !!stored.games && !!stored.games[list1.cardId] && !!stored.games[list1.cardId].title && !!stored.games[list1.cardId].image && stored.games[list1.cardId].title === favState.title, stored ? { file: path.basename(FAV_FILE), keys: Object.keys(stored.games), entry: stored.games[list1.cardId] } : null);

  /* ---------- 3. persistence across a reload + favorites page ---------- */
  await page.reload({ waitUntil: 'domcontentloaded' });
  await booted();
  await page.waitForTimeout(500);
  await connectPad();
  await waitDetail(list1.cardId);
  await page.waitForTimeout(350);
  const afterReload = await page.evaluate((id) => {
    const fav = document.querySelector('.detail-actions [data-action="toggle-favorite"]');
    const badge = document.getElementById('top-favorites-badge');
    return { has: FavoriteStore.has(id), pressed: fav ? fav.getAttribute('aria-pressed') : '', text: fav ? fav.textContent.trim() : '', badgeHidden: badge ? badge.hidden : null, badge: badge ? badge.textContent : '' };
  }, list1.cardId);
  check('after a reload the favorite is still present, the detail star is still filled and the badge still shows 1', afterReload.has && afterReload.pressed === 'true' && afterReload.text.indexOf('已收藏') >= 0 && afterReload.badgeHidden === false && afterReload.badge === '1', afterReload);

  await clickSel(page, '#top-favorites-btn');
  await page.waitForFunction(() => __epicOde.state.view === 'favorites' && !!document.querySelector('.favorites-page .fav-row'), null, { timeout: 10000 });
  await page.waitForTimeout(300);
  const favPage = await page.evaluate((id) => {
    const pageEl = document.querySelector('.favorites-page');
    const row = document.querySelector('.fav-row[data-favorite-id="' + id + '"]');
    return {
      hash: location.hash, view: __epicOde.state.view, h1: (document.querySelector('.favorites-page h1') || {}).textContent || '',
      sameLayoutClasses: !!(pageEl && pageEl.classList.contains('downloads-page') && document.querySelector('.favorites-page .downloads-layout') && document.querySelector('.favorites-page .downloads-main') && document.querySelector('.favorites-page .favorites-side')),
      rowCount: document.querySelectorAll('.fav-row').length, rowId: row ? row.getAttribute('data-favorite-id') : '',
      hasOpen: !!(row && row.querySelector('[data-action="open-game"]')), hasRemove: !!(row && row.querySelector('[data-action="toggle-favorite"]')),
      rowTitle: row ? (row.querySelector('.task-title') || {}).textContent || '' : '',
      topbarActive: document.getElementById('top-favorites-btn').classList.contains('active')
    };
  }, list1.cardId);
  check('the topbar 收藏 icon opens a /favorites page using the downloads layout with the saved game row', favPage.view === 'favorites' && favPage.hash === '#/favorites' && favPage.h1 === '收藏' && favPage.sameLayoutClasses && favPage.rowCount === 1 && favPage.rowId === list1.cardId && favPage.hasOpen && favPage.hasRemove && favPage.topbarActive, favPage);

  /* ---------- 4. local backup export / import includes favorites ---------- */
  const exportRes = await page.evaluate((p) => __epicOde.exportLocalBackupTo(p), TMP_BACKUP);
  let backupJson = null;
  try { backupJson = JSON.parse(fs.readFileSync(TMP_BACKUP, 'utf8')); } catch (e) { backupJson = null; }
  check('local backup export counts and includes favorites', !!exportRes && exportRes.counts && exportRes.counts.favorites === 1 && !!backupJson && !!backupJson.data.favorites && !!backupJson.data.favorites.games[list1.cardId], { counts: exportRes && exportRes.counts, favoriteIds: backupJson && backupJson.data && backupJson.data.favorites ? Object.keys(backupJson.data.favorites.games) : [] });
  await page.evaluate(() => FavoriteStore.importData({ version: 1, games: {} }));
  await page.waitForTimeout(250);
  const preview = await page.evaluate((p) => __epicOde.stageImportBackupFrom(p), TMP_BACKUP);
  await page.waitForTimeout(350);
  const importPreview = await page.evaluate(() => {
    const modal = document.querySelector('.backup-import-modal');
    return { open: !!modal, text: modal ? modal.innerText : '', favCleared: !FavoriteStore.has(String(__epicOde.state.detail.id)) };
  });
  check('importing an old-compatible backup previews 收藏 count and offers to restore it', preview.favorites === 1 && importPreview.open && importPreview.text.indexOf('收藏') >= 0 && preview.reviews >= 0, { preview: preview, text: importPreview.text.slice(0, 220) });
  await clickSel(page, '#import-backup-confirm');
  await page.waitForFunction((id) => window.FavoriteStore && FavoriteStore.has(id) && !!document.querySelector('.fav-row[data-favorite-id="' + id + '"]'), list1.cardId, { timeout: 8000 });
  let afterImport = null;
  try { afterImport = JSON.parse(fs.readFileSync(FAV_FILE, 'utf8')); } catch (e) { afterImport = null; }
  check('confirming the import restores the favorite and the favorites page row', !!afterImport && !!afterImport.games && !!afterImport.games[list1.cardId] && (await page.evaluate((id) => document.querySelectorAll('.fav-row[data-favorite-id="' + id + '"]').length, list1.cardId)) === 1, { file: afterImport ? { keys: Object.keys(afterImport.games) } : null });

  /* ---------- 5. RT cycle: 收藏 → 商城 → 库 → 下载 → 收藏 ---------- */
  const cycle = [];
  await press(BTN.RT, 120, 550);
  await waitDetail(list1.cardId, { origin: 'store' });
  cycle.push('detail');
  const restored = await page.evaluate(() => ({ view: __epicOde.state.view, origin: __epicOde.state.detail.origin, hash: location.hash }));
  await press(BTN.RT, 120, 450);
  await page.waitForFunction(() => __epicOde.state.view === 'library', null, { timeout: 12000 });
  cycle.push('library');
  await press(BTN.RT, 120, 450);
  await page.waitForFunction(() => __epicOde.state.view === 'downloads', null, { timeout: 12000 });
  cycle.push('downloads');
  await press(BTN.RT, 120, 500);
  await page.waitForFunction(() => __epicOde.state.view === 'favorites' && location.hash === '#/favorites', null, { timeout: 12000 });
  cycle.push('favorites');
  check('RT hard-switches through the four big pages: 收藏 → 商城(detail) → 库 → 下载 → 收藏', restored.view === 'detail' && restored.origin === 'store' && cycle.join('>') === 'detail>library>downloads>favorites', { cycle: cycle, restored: restored });

  /* ---------- 6. B stays inside the page domain (the v2.2.0 fix) ---------- */
  await page.evaluate(() => __epicOde.navigate('/browse?cat=438&rank=views_week'));
  await waitStoreList();
  await page.waitForTimeout(350);
  const list2 = await pickCard(list1.cardId);
  await press(BTN.A, 120, 500);
  await waitDetail(list2.cardId);
  await page.waitForTimeout(250);
  await press(BTN.RT, 120, 450);
  await page.waitForFunction(() => __epicOde.state.view === 'library', null, { timeout: 12000 });
  await press(BTN.LT, 120, 500);
  await waitDetail(list2.cardId);
  const beforeB = await page.evaluate(() => ({ view: __epicOde.state.view, origin: __epicOde.state.detail.origin, hash: location.hash }));
  await press(BTN.B, 120, 600);
  let backOk = false;
  try {
    await page.waitForFunction((exp) => {
      if (__epicOde.state.view !== 'browse' || __epicOde.state.browse.loading || location.hash !== exp.hash) return false;
      const main = document.getElementById('main');
      const active = document.activeElement;
      const card = active && active.closest ? active.closest('[data-game-card]') : null;
      return !!card && card.getAttribute('data-game-id') === exp.cardId && Math.abs(main.scrollTop - exp.scrollTop) <= 4;
    }, list2, { timeout: 20000 });
    backOk = true;
  } catch (e) { /* report below */ }
  const afterB = await page.evaluate(() => {
    const main = document.getElementById('main');
    const active = document.activeElement;
    const card = active && active.closest ? active.closest('[data-game-card]') : null;
    return { view: __epicOde.state.view, hash: location.hash, scrollTop: main.scrollTop, cardId: card ? card.getAttribute('data-game-id') : '' };
  });
  check('B from a store detail (after RT → 库 and LT back) returns to the store list with the same card/scroll — not to the 库 page', beforeB.view === 'detail' && beforeB.origin === 'store' && backOk && afterB.view === 'browse' && afterB.hash === list2.hash && afterB.cardId === list2.cardId && Math.abs(afterB.scrollTop - list2.scrollTop) <= 4, { beforeB: beforeB, list2: list2, afterB: afterB });

  /* ---------- 6b. B after a full RT cycle to 收藏 and back to the store detail ---------- */
  await press(BTN.A, 120, 500);
  await waitDetail(list2.cardId);
  await page.waitForTimeout(250);
  await press(BTN.RT, 120, 450);
  await page.waitForFunction(() => __epicOde.state.view === 'library', null, { timeout: 12000 });
  await press(BTN.RT, 120, 450);
  await page.waitForFunction(() => __epicOde.state.view === 'downloads', null, { timeout: 12000 });
  await press(BTN.RT, 120, 450);
  await page.waitForFunction(() => __epicOde.state.view === 'favorites', null, { timeout: 12000 });
  await press(BTN.RT, 120, 500);
  await waitDetail(list2.cardId, { origin: 'store' });
  const beforeB2 = await page.evaluate(() => ({ view: __epicOde.state.view, origin: __epicOde.state.detail.origin, hash: location.hash }));
  await press(BTN.B, 120, 600);
  let backOk2 = false;
  try {
    await page.waitForFunction((exp) => { if (__epicOde.state.view !== 'browse' || __epicOde.state.browse.loading) return false; return location.hash === exp.hash; }, list2, { timeout: 12000 });
    backOk2 = true;
  } catch (e) { /* report below */ }
  const afterB2 = await page.evaluate(() => ({ view: __epicOde.state.view, hash: location.hash }));
  check('after a full RT hard-switch cycle (库→下载→收藏→商城 detail), B still returns to the store list, never to 库/下载/收藏', beforeB2.view === 'detail' && beforeB2.origin === 'store' && backOk2 && afterB2.view === 'browse' && afterB2.hash === list2.hash, { beforeB2: beforeB2, afterB2: afterB2 });

  await page.waitForTimeout(400);

  /* ---------- 6c. B from a favorite detail returns to /favorites ---------- */
  await page.evaluate(() => __epicOde.navigate('/favorites'));
  await page.waitForFunction(() => __epicOde.state.view === 'favorites' && !!document.querySelector('.fav-row'), null, { timeout: 10000 });
  await page.waitForTimeout(300);
  await clickSel(page, '.fav-row .fav-open');
  await waitDetail(list2.cardId, { origin: 'favorites' });
  await page.waitForTimeout(300);
  const favDetailInfo = await page.evaluate(() => ({ view: __epicOde.state.view, origin: __epicOde.state.detail.origin, hash: location.hash, pressed: (document.querySelector('.detail-actions [data-action="toggle-favorite"]') || {}).getAttribute('aria-pressed') }));
  await press(BTN.B, 120, 500);
  let favBackOk = false;
  try {
    await page.waitForFunction(() => __epicOde.state.view === 'favorites' && location.hash === '#/favorites' && !!document.querySelector('.fav-row'), null, { timeout: 10000 });
    favBackOk = true;
  } catch (e) { /* report below */ }
  const afterFavB = await page.evaluate(() => ({ view: __epicOde.state.view, hash: location.hash }));
  check('B from a game detail opened from 收藏 returns to /favorites, not the store list or 库', favDetailInfo.view === 'detail' && favDetailInfo.origin === 'favorites' && favDetailInfo.pressed === 'true' && favBackOk && afterFavB.view === 'favorites' && afterFavB.hash === '#/favorites', { favDetailInfo: favDetailInfo, afterFavB: afterFavB });

  /* ---------- 6d. B from a local (library) detail returns to 库 ---------- */
  await page.evaluate(() => __epicOde.navigate('/library'));
  await page.waitForFunction(() => __epicOde.state.view === 'library' && __epicOde.state.library.items.length > 0 && !!document.querySelector('[data-library-card]'), null, { timeout: 12000 }).catch(() => {});
  const openedLocal = await page.evaluate(() => {
    const card = document.querySelector('[data-library-card]');
    if (!card) return false;
    card.click();
    return true;
  });
  let localDetailOk = false;
  if (openedLocal) {
    try {
      await page.waitForFunction(() => __epicOde.state.view === 'detail' && __epicOde.state.detail.mode === 'local' && !!document.querySelector('.detail-page'), null, { timeout: 10000 });
      localDetailOk = true;
    } catch (e) { /* report below */ }
  }
  let localBackOk = false;
  if (localDetailOk) {
    await press(BTN.B, 120, 500);
    try {
      await page.waitForFunction(() => __epicOde.state.view === 'library', null, { timeout: 10000 });
      localBackOk = true;
    } catch (e) { /* report below */ }
  }
  check('B from a local library detail returns to 库 (and the library has at least one game in the isolated profile)', localDetailOk && localBackOk, { openedLocal: openedLocal, localDetailOk: localDetailOk, localBackOk: localBackOk });

  /* ---------- 7. removing the favorite from its row ---------- */
  await page.evaluate(() => __epicOde.navigate('/favorites'));
  await page.waitForFunction((id) => __epicOde.state.view === 'favorites' && !!document.querySelector('.fav-row[data-favorite-id="' + id + '"]'), list2.cardId, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.evaluate((id) => { const btn = document.querySelector('.fav-row[data-favorite-id="' + id + '"] [data-action="toggle-favorite"]'); if (!btn) throw new Error('missing favorite remove button'); btn.click(); }, list2.cardId);
  await page.waitForFunction((id) => window.FavoriteStore && !FavoriteStore.has(id) && !document.querySelector('.fav-row') && !!document.querySelector('.favorites-page .empty-state'), list2.cardId, { timeout: 6000 });
  await page.waitForTimeout(300);
  const afterRemove = await page.evaluate(() => {
    const badge = document.getElementById('top-favorites-badge');
    const empty = document.querySelector('.favorites-page .empty-state');
    return { view: __epicOde.state.view, rows: document.querySelectorAll('.fav-row').length, emptyText: empty ? empty.innerText : '', badgeHidden: badge ? badge.hidden : null, badge: badge ? badge.textContent : '', hasInStore: FavoriteStore.list().length };
  });
  let afterRemoveFile = null;
  try { afterRemoveFile = JSON.parse(fs.readFileSync(FAV_FILE, 'utf8')); } catch (e) { afterRemoveFile = null; }
  check('the star button on the favorites row removes the favorite, hides the badge and shows the empty 收藏 state', afterRemove.view === 'favorites' && afterRemove.rows === 0 && afterRemove.emptyText.indexOf('还没有收藏') >= 0 && afterRemove.badgeHidden === true && afterRemove.hasInStore === 0 && !!afterRemoveFile && Object.keys(afterRemoveFile.games || {}).length === 0, { afterRemove: afterRemove, fileGames: afterRemoveFile && afterRemoveFile.games });

  check('no page/console errors during the v2.2.0 feature checks', errors.length === 0, errors.slice(0, 5));
  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'v220-features-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('V2.2.0 FEATURE REGRESSION PASSED');
  try { await Promise.race([app.evaluate(({ app: a }) => { setTimeout(() => a.exit(0), 50); }), wait(1500)]); } catch (e) { /* target closed */ }
  await wait(500);
  restoreTestFiles();
  process.exit(0);
}

main().catch(async (err) => {
  console.error('V2.2.0 FEATURE REGRESSION FAILED:', err && err.stack ? err.stack : err);
  try { if (app) await Promise.race([app.evaluate(({ app: a }) => { setTimeout(() => a.exit(0), 50); }), wait(1500)]); } catch (e) { /* target closed */ }
  await wait(300);
  restoreTestFiles();
  process.exit(1);
});
