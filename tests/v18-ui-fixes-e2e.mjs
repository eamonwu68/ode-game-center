#!/usr/bin/env node
/**
 * v1.8 UI fixes regression:
 *  1) category pages keep the same icon genre-tile rail as the Store (including colors, icons, active state);
 *  2) at a large/maximized window, hovering a library card near its bottom edge no longer makes the
 *     play icon / card hover state flicker (the whole-card hover translate was removing its own hit area);
 *  3) the game detail Back button is fixed under the top bar and remains visible/clickable after scrolling
 *     (both online detail and local detail);
 *  4) the detail screenshot lightbox supports prev/next buttons, keyboard ArrowLeft/ArrowRight and
 *     counter updates with wrap-around; closing keeps the detail scroll position.
 * Requires an isolated dev runtime/userData and network access for the online Store/detail APIs.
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
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = []; page.on('pageerror', e => errors.push('PAGE ' + (e.stack || e))); page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library', null, { timeout: 15000 });
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.maximize(); });
  await page.waitForFunction(() => window.innerWidth >= 1600, null, { timeout: 6000 });
  await page.waitForTimeout(1100);
  const viewport = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  console.log('viewport', JSON.stringify(viewport));

  /* ---------- 2. large-window library card hover stability ---------- */
  await page.mouse.move(8, 8); await page.waitForTimeout(300);
  await page.evaluate(() => { const m = document.getElementById('main'); const c = document.querySelector('.lib-card'); if (m && c) m.scrollTop += c.getBoundingClientRect().top - 190; });
  await page.waitForTimeout(500);
  const rect = await page.evaluate(() => { const c = document.querySelector('.lib-card'); const r = c.getBoundingClientRect(); const p = c.querySelector('.lib-play'); const pr = p.getBoundingClientRect(); const cs = getComputedStyle(p); return { x: r.x, y: r.y, w: r.width, h: r.height, playX: pr.x, playY: pr.y, playW: pr.width, playH: pr.height, opacity: cs.opacity, pointerEvents: cs.pointerEvents, cardTransform: getComputedStyle(c).transform }; });
  check('large window: library card play icon is hidden before hover', rect.opacity === '0' && rect.pointerEvents === 'none' && rect.cardTransform === 'none' && rect.w > 380, { width: rect.w, opacity: rect.opacity, cardTransform: rect.cardTransform });
  // Move just inside the bottom edge, at horizontal center (away from the play button). Before the fix the
  // whole card translated up 4px on hover, leaving the pointer outside, dropping hover, returning, oscillating.
  let hoverStability = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const fresh = await page.evaluate(() => { const c = document.querySelector('.lib-card'); c.setAttribute('data-hover-probe', '1'); const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    await page.mouse.move(8, 8); await page.waitForTimeout(350);
    await page.mouse.move(fresh.x + fresh.w / 2, fresh.y + fresh.h - 1.5);
    await page.waitForTimeout(380);
    hoverStability = await page.evaluate(() => new Promise(resolve => {
      const card = document.querySelector('[data-hover-probe="1"]') || document.querySelector('.lib-card'); const play = card.querySelector('.lib-play');
      let hoverChanges = 0, opacityChanges = 0, lastHover = card.matches(':hover'), lastOpacity = getComputedStyle(play).opacity, samples = 0, done = false; const t0 = performance.now(); const events = [];
      let timer = 0; let guard = 0;
      function finish(extra) {
        if (done) return; done = true; clearInterval(timer); clearTimeout(guard);
        let info = {}; try { info = { cardTransform: getComputedStyle(card).transform, artTransform: getComputedStyle(card.querySelector('.lib-art')).transform, borderColor: getComputedStyle(card).borderColor }; } catch (e) { info = { infoError: String(e) }; }
        resolve(Object.assign({ frames: samples, hoverChanges, opacityChanges, hovered: lastHover, opacity: getComputedStyle(play).opacity, events }, info, extra || {}));
      }
      function tick() {
        if (done) return;
        try {
          if (!card.isConnected || document.querySelector('.lib-card') !== card) { finish({ replaced: true }); return; }
          const h = card.matches(':hover'); const o = getComputedStyle(play).opacity; samples += 1;
          if (h !== lastHover) { hoverChanges += 1; lastHover = h; const r = card.getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height - 1.5); events.push({ t: Math.round(performance.now() - t0), to: h, scrollTop: document.getElementById('main').scrollTop, rectY: Math.round(r.y * 10) / 10, rectH: Math.round(r.height * 10) / 10, focus: document.hasFocus(), winFocus: GamepadUI.getStatus().windowFocused, el: e ? e.tagName + '.' + String(e.className).slice(0, 80) : null, active: document.activeElement ? document.activeElement.tagName + '.' + String(document.activeElement.className).slice(0, 60) : null }); }
          if (o !== lastOpacity) { opacityChanges += 1; lastOpacity = o; }
        } catch (e) { finish({ error: String(e && e.stack || e) }); }
      }
      timer = setInterval(tick, 18);
      guard = setTimeout(function () { finish({}); }, 1500);
    }));
    if (!hoverStability.replaced && hoverStability.hovered && hoverStability.hoverChanges === 0) break;
  }
  check('large window: hovering at the card bottom edge no longer oscillates hover/play-icon opacity', hoverStability.frames > 40 && hoverStability.hoverChanges === 0 && hoverStability.opacityChanges === 0 && hoverStability.hovered === true && hoverStability.opacity === '1' && hoverStability.cardTransform === 'none', hoverStability);
  const artScaleMatch = String(hoverStability.artTransform || '').match(/^matrix\(([^,]+)/);
  const artScale = artScaleMatch ? Number(artScaleMatch[1]) : 0;
  check('card hover still gives visual feedback via border/shadow and art zoom without moving the hit area', artScale > 1.02 && hoverStability.borderColor !== 'rgba(255, 255, 255, 0.09)', { art: hoverStability.artTransform, artScale, border: hoverStability.borderColor });
  await page.mouse.move(8, 8); await page.waitForTimeout(300);

  /* ---------- 2b. large-window Store scrolling: card artwork must not pop in late or go missing ---------- */
  try { await app.evaluate(async ({ session }) => { try { await session.defaultSession.clearCache(); } catch (e) { /* ignore */ } }); } catch (e) { /* ignore cache-clear errors */ }
  await page.evaluate(() => __epicOde.navigate('/store'));
  await page.waitForFunction(() => __epicOde.state.view === 'store' && __epicOde.state.home && document.querySelectorAll('.game-art').length >= 24, null, { timeout: 20000 });
  await page.waitForTimeout(650);
  const storeEager = await page.evaluate(() => { const imgs = Array.from(document.querySelectorAll('.game-art')); return { cards: document.querySelectorAll('.game-card').length, images: imgs.length, lazy: imgs.filter(i => i.getAttribute('loading') === 'lazy').length, withSrc: imgs.filter(i => !!i.getAttribute('src')).length, complete: imgs.filter(i => i.complete && i.naturalWidth > 0).length }; });
  check('Store card artwork is eager: no native lazy-loading images remain in the infinite grid', storeEager.images >= 24 && storeEager.lazy === 0 && storeEager.withSrc === storeEager.images, storeEager);
  const visibleImagesReady = () => page.evaluate(() => {
    const vh = innerHeight; const cards = Array.from(document.querySelectorAll('.game-card'));
    const vis = cards.filter(c => { const r = c.getBoundingClientRect(); return r.bottom > 90 && r.top < vh - 10; }).map(c => { const im = c.querySelector('.game-art'); return { title: (c.querySelector('.game-card-title') || {}).innerText || '', complete: im ? im.complete : null, nw: im ? im.naturalWidth : null, loading: im ? im.getAttribute('loading') : null }; });
    return { scrollTop: document.getElementById('main').scrollTop, scrollHeight: document.getElementById('main').scrollHeight, cards: cards.length, images: document.querySelectorAll('.game-art').length, visible: vis.length, missing: vis.filter(x => !x.complete || !x.nw), ready: vis.length > 0 && vis.every(x => x.complete && x.nw > 0) };
  });
  const visibleAllComplete = () => page.waitForFunction(() => { const vh = innerHeight; const cards = Array.from(document.querySelectorAll('.game-card')); const vis = cards.filter(c => { const r = c.getBoundingClientRect(); return r.bottom > 90 && r.top < vh - 10; }); return vis.length > 0 && vis.every(c => { const im = c.querySelector('.game-art'); return im && im.complete && im.naturalWidth > 0; }); }, null, { timeout: 15000 });
  // Rapid downward scrolling like a mouse-wheel fling at 2560px wide.
  for (let i = 0; i < 7; i += 1) { await page.evaluate(() => { const m = document.getElementById('main'); m.scrollTop = Math.min(m.scrollHeight - m.clientHeight, m.scrollTop + 560); }); await page.waitForTimeout(80); }
  await page.waitForTimeout(400);
  await visibleAllComplete();
  const storeRest1 = await visibleImagesReady();
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v18-store-large-scrolled.png') });
  check('after rapidly scrolling down the large-window Store, every visible card shows its artwork at rest without resizing', storeRest1.missing.length === 0 && storeRest1.visible >= 12 && storeRest1.ready, Object.assign({}, storeRest1, { missing: storeRest1.missing.slice(0, 3) }));
  // Scroll further to append another infinite-scroll batch, then scroll back up: no blanks at either position.
  for (let i = 0; i < 9; i += 1) { await page.evaluate(() => { const m = document.getElementById('main'); m.scrollTop = Math.min(m.scrollHeight - m.clientHeight, m.scrollTop + 600); }); await page.waitForTimeout(80); }
  await page.waitForTimeout(700);
  await visibleAllComplete();
  const storeRest2 = await visibleImagesReady();
  await page.evaluate(() => { document.getElementById('main').scrollTop = 700; }); await page.waitForTimeout(550);
  await visibleAllComplete();
  const storeBack = await visibleImagesReady();
  check('scrolling further (new infinite batch) and back up keeps all visible Store card images displayed', storeRest2.ready && storeBack.ready && storeRest2.images >= storeRest1.images && storeRest2.missing.length === 0 && storeBack.missing.length === 0, { first: { images: storeRest1.images, visible: storeRest1.visible }, further: { images: storeRest2.images, visible: storeRest2.visible, missing: storeRest2.missing.length }, back: { visible: storeBack.visible, missing: storeBack.missing.length } });
  check('all rendered Store cards keep an eager src (including offscreen cards), with no native lazy loading', await page.evaluate(() => { const imgs = Array.from(document.querySelectorAll('.game-art')); return imgs.length >= 24 && imgs.every(i => !!i.getAttribute('src') && i.getAttribute('loading') !== 'lazy'); }), 'eager');

  /* ---------- 1. category page genre rail matches the Store ---------- */
  await page.evaluate(() => __epicOde.navigate('/store'));
  await page.waitForFunction(() => __epicOde.state.view === 'store' && __epicOde.state.home && document.querySelectorAll('.store-page .genre-tile').length >= 8, null, { timeout: 20000 });
  await page.waitForTimeout(500);
  const readTiles = () => page.evaluate(() => Array.from(document.querySelectorAll('.browse-head .genre-tile, .store-page .genre-tile')).map(t => { const ico = t.querySelector('.genre-icon'); const svg = t.querySelector('.genre-icon .ico'); const r = t.getBoundingClientRect(); const cs = getComputedStyle(t); const is = getComputedStyle(ico); return { cat: t.getAttribute('data-cat'), name: t.querySelector('.genre-name') ? t.querySelector('.genre-name').innerText.trim() : '', hasIcon: !!svg, icon: ico ? ico.innerHTML : '', h: Math.round(r.height), bg: cs.backgroundImage, border: cs.borderColor, radius: cs.borderRadius, iconBg: is.backgroundColor, iconRadius: is.borderRadius, active: t.classList.contains('active'), ariaCurrent: t.getAttribute('aria-current') }; }));
  const storeTiles = await page.evaluate(() => Array.from(document.querySelectorAll('.store-page .genre-tile')).map(t => ({ cat: t.getAttribute('data-cat'), name: t.querySelector('.genre-name').innerText.trim(), hasIcon: !!t.querySelector('.genre-icon .ico'), icon: t.querySelector('.genre-icon') ? t.querySelector('.genre-icon').innerHTML : '', h: Math.round(t.getBoundingClientRect().height), bg: getComputedStyle(t).backgroundImage, border: getComputedStyle(t).borderColor, radius: getComputedStyle(t).borderRadius, iconBg: getComputedStyle(t.querySelector('.genre-icon')).backgroundColor, iconRadius: getComputedStyle(t.querySelector('.genre-icon')).borderRadius })));
  check('Store shows icon genre tiles with colored gradient backgrounds', storeTiles.length >= 8 && storeTiles.every(t => t.hasIcon && /gradient/.test(t.bg)) && new Set(storeTiles.map(t => t.bg)).size >= 3, { count: storeTiles.length, heights: [...new Set(storeTiles.map(t => t.h))], colors: new Set(storeTiles.map(t => t.bg)).size });
  const pickCat = storeTiles[2].cat;
  await page.evaluate(cat => { const t = Array.from(document.querySelectorAll('.store-page .genre-tile')).find(x => x.getAttribute('data-cat') === cat); t.click(); }, pickCat);
  await page.waitForFunction(cat => __epicOde.state.view === 'browse' && String(__epicOde.state.browse.cat) === String(cat) && !__epicOde.state.browse.loading && __epicOde.state.browse.list.length > 0 && document.querySelectorAll('.browse-head .genre-tile').length > 0, pickCat, { timeout: 20000 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v18-browse-genre-tiles.png') });
  const browseTiles = await page.evaluate(() => Array.from(document.querySelectorAll('.browse-head .genre-tile')).map(t => { const ico = t.querySelector('.genre-icon'); const svg = t.querySelector('.genre-icon .ico'); const r = t.getBoundingClientRect(); const cs = getComputedStyle(t); const is = getComputedStyle(ico); return { cat: t.getAttribute('data-cat'), name: t.querySelector('.genre-name') ? t.querySelector('.genre-name').innerText.trim() : '', hasIcon: !!svg, icon: ico ? ico.innerHTML : '', h: Math.round(r.height), bg: cs.backgroundImage, border: cs.borderColor, iconBg: is.backgroundColor, active: t.classList.contains('active'), ariaCurrent: t.getAttribute('aria-current'), opacity: cs.opacity, display: cs.display }; }));
  const browseForCats = browseTiles.filter(t => t.cat !== '5');
  const storeByCat = new Map(storeTiles.map(t => [t.cat, t]));
  const mismatches = storeTiles.filter(st => { const bt = browseForCats.find(t => t.cat === st.cat); return !bt || bt.icon !== st.icon || bt.bg !== st.bg || bt.h !== st.h || (!bt.active && bt.iconBg !== st.iconBg) || !bt.hasIcon; }).map(st => ({ cat: st.cat, store: st, browse: browseForCats.find(t => t.cat === st.cat) }));
  check('category page uses icon genre tiles (no plain text chips) and keeps every Store category tile identical in icon/color/size', browseForCats.length === storeTiles.length && mismatches.length === 0 && browseTiles.every(t => t.hasIcon && /gradient/.test(t.bg) && t.display !== 'none') && (await page.evaluate(() => document.querySelectorAll('.browse-head .cat-chip, .browse-head .cat-strip').length)) === 0, { store: storeTiles.length, browse: browseTiles.length, mismatches: mismatches.slice(0, 2) });
  check('category page has an icon 全部类型 tile and highlights only the active category', browseTiles.some(t => t.cat === '5' && /全部类型/.test(t.name) && t.hasIcon && !t.active) && browseTiles.filter(t => t.active).length === 1 && browseForCats.find(t => t.active) && browseForCats.find(t => t.active).cat === pickCat && browseForCats.find(t => t.active).ariaCurrent === 'true', { active: browseForCats.filter(t => t.active).map(t => t.name), allCount: browseTiles.filter(t => t.cat === '5').length });
  const nextCat = storeTiles[4].cat;
  await page.evaluate(cat => { const t = Array.from(document.querySelectorAll('.browse-head .genre-tile')).find(x => x.getAttribute('data-cat') === cat); t.click(); }, nextCat);
  await page.waitForFunction(cat => String(__epicOde.state.browse.cat) === String(cat) && !__epicOde.state.browse.loading && __epicOde.state.browse.list.length > 0 && document.querySelector('.browse-head .genre-tile.active') && document.querySelector('.browse-head .genre-tile.active').getAttribute('data-cat') === String(cat), nextCat, { timeout: 20000 });
  await page.waitForTimeout(300);
  const active2 = await page.evaluate(() => { const a = document.querySelector('.browse-head .genre-tile.active'); return { cat: a.getAttribute('data-cat'), name: a.querySelector('.genre-name').innerText.trim(), count: document.querySelectorAll('.browse-head .genre-tile.active').length, hasIcon: !!a.querySelector('.genre-icon .ico'), title: document.querySelector('.browse-title-row h1').innerText }; });
  check('clicking another category tile updates the active tile, keeps icons and reloads the category title', active2.cat === nextCat && active2.count === 1 && active2.hasIcon && active2.title === active2.name, active2);
  await page.evaluate(() => { const t = document.querySelector('.browse-head .genre-tile[data-cat="5"]'); t.click(); });
  await page.waitForFunction(() => String(__epicOde.state.browse.cat) === '5' && !__epicOde.state.browse.loading && document.querySelector('.browse-head .genre-tile.active') && document.querySelector('.browse-head .genre-tile.active').getAttribute('data-cat') === '5', null, { timeout: 20000 });
  const allActive = await page.evaluate(() => ({ active: document.querySelector('.browse-head .genre-tile.active').innerText.trim(), title: document.querySelector('.browse-title-row h1').innerText, hasIcon: !!document.querySelector('.browse-head .genre-tile.active .genre-icon .ico') }));
  check('clicking 全部类型 returns to all games and highlights the 全部类型 tile', /全部类型/.test(allActive.active) && /全部游戏/.test(allActive.title) && allActive.hasIcon, allActive);

  /* ---------- 3 & 4. online detail: floating back + lightbox paging ---------- */
  const gameIds = await page.evaluate(() => __epicOde.state.browse.list.slice(0, 8).map(g => String(g.id)));
  let detailId = '', galleryDom = [];
  for (const id of gameIds) {
    await page.evaluate(id => { window.__epicOde.openGameById(id); }, id);
    try {
      await page.waitForFunction(id => { const d = window.__epicOde.state.detail; return window.__epicOde.state.view === 'detail' && d.mode === 'online' && String(d.id) === String(id) && !d.loading; }, id, { timeout: 20000 });
    } catch (e) { continue; }
    await page.waitForTimeout(500);
    galleryDom = await page.evaluate(() => Array.from(document.querySelectorAll('.detail-page .gallery-item')).map(b => b.getAttribute('data-url')).filter(Boolean));
    if (galleryDom.length >= 2) { detailId = id; break; }
    // Keep the history stack simple: return to the all-games browse page before trying another game.
    await page.evaluate(() => __epicOde.navigate('/browse?cat=5'));
    await page.waitForFunction(() => __epicOde.state.view === 'browse' && !__epicOde.state.browse.loading, null, { timeout: 20000 });
    await page.waitForTimeout(300);
  }
  check('opened an online game detail with at least 2 gallery screenshots', !!detailId && galleryDom.length >= 2, { detailId, galleryCount: galleryDom.length });
  await page.waitForTimeout(500);
  const backTop = await page.evaluate(() => { const b = document.querySelector('.detail-page .detail-back-btn'); const r = b.getBoundingClientRect(); const tb = document.querySelector('.topbar').getBoundingClientRect(); const m = document.getElementById('main'); return { pos: getComputedStyle(b).position, x: r.x, y: r.y, w: r.width, h: r.height, topbarBottom: tb.bottom, scrollTop: m.scrollTop, visible: r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight, hit: (() => { const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!e && (e === b || b.contains(e)); })(), text: b.innerText.trim() }; });
  check('online detail has a fixed Back button pinned under the title bar even at the top', backTop.pos === 'fixed' && backTop.text === '返回' && backTop.y >= backTop.topbarBottom && backTop.x <= 30 && backTop.visible && backTop.hit, backTop);
  await page.evaluate(() => { const g = document.querySelector('.detail-page .gallery-item'); g.scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(600);
  const backScrolled = await page.evaluate(() => { const b = document.querySelector('.detail-page .detail-back-btn'); const r = b.getBoundingClientRect(); const m = document.getElementById('main'); return { pos: getComputedStyle(b).position, x: r.x, y: r.y, w: r.width, h: r.height, scrollTop: m.scrollTop, visible: r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, hit: (() => { const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!e && (e === b || b.contains(e)); })(), opacity: getComputedStyle(b).opacity }; });
  check('after scrolling down to the screenshot section, the Back button stays fixed/visible/clickable at the same top-left position', backScrolled.scrollTop > 500 && backScrolled.pos === 'fixed' && Math.abs(backScrolled.x - backTop.x) < 1 && Math.abs(backScrolled.y - backTop.y) < 1 && backScrolled.visible && backScrolled.hit && backScrolled.opacity === '1', { top: { x: backTop.x, y: backTop.y }, scrolled: backScrolled });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v18-detail-floating-back.png') });

  const n = galleryDom.length;
  await page.evaluate(() => { document.querySelector('.detail-page .gallery-item').click(); });
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'lightbox' && !!document.querySelector('[data-lightbox-image]'), null, { timeout: 5000 });
  const light0 = await page.evaluate(() => ({ src: document.querySelector('[data-lightbox-image]').getAttribute('src'), counter: document.querySelector('[data-lightbox-counter]').innerText.trim(), prev: !!document.querySelector('[data-action="lightbox-prev"]'), next: !!document.querySelector('[data-action="lightbox-next"]'), modal: __epicOde.state.modal.type, index: __epicOde.state.modal.index }));
  check('clicking the first gallery screenshot opens the lightbox at 1 / N with previous/next buttons', light0.modal === 'lightbox' && light0.src === galleryDom[0] && light0.counter === '1 / ' + n && light0.prev && light0.next && light0.index === 0, { counter: light0.counter, srcMatches: light0.src === galleryDom[0] });
  // Click the next arrow with the real mouse (also proves the button is above the overlay and hit-testable).
  const nextRect = await page.evaluate(() => { const r = document.querySelector('[data-action="lightbox-next"]').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.mouse.click(nextRect.x + nextRect.w / 2, nextRect.y + nextRect.h / 2);
  await page.waitForFunction(expected => { const m = window.__epicOde.state.modal; const img = document.querySelector('[data-lightbox-image]'); const c = document.querySelector('[data-lightbox-counter]'); return m && m.type === 'lightbox' && img && img.getAttribute('src') === expected && c && c.innerText.trim() === '2 / ' + m.images.length; }, galleryDom[1], { timeout: 5000 });
  const light1 = await page.evaluate(() => ({ src: document.querySelector('[data-lightbox-image]').getAttribute('src'), counter: document.querySelector('[data-lightbox-counter]').innerText.trim(), index: __epicOde.state.modal.index, stillOpen: __epicOde.state.modal.type === 'lightbox' }));
  check('clicking the right arrow shows the next screenshot (2 / N) without closing the lightbox', light1.stillOpen && light1.src === galleryDom[1] && light1.counter === '2 / ' + n && light1.index === 1, { counter: light1.counter, index: light1.index });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v18-detail-lightbox.png') });
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(expected => { const m = window.__epicOde.state.modal; return m && m.type === 'lightbox' && m.index === 2 && document.querySelector('[data-lightbox-image]').getAttribute('src') === expected && document.querySelector('[data-lightbox-counter]').innerText.trim() === '3 / ' + m.images.length; }, galleryDom[2], { timeout: 5000 });
  check('keyboard ArrowRight advances to the third screenshot and updates 3 / N', true, '3 / ' + n);
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(expected => { const m = window.__epicOde.state.modal; return m && m.type === 'lightbox' && m.index === 1 && document.querySelector('[data-lightbox-image]').getAttribute('src') === expected && document.querySelector('[data-lightbox-counter]').innerText.trim() === '2 / ' + m.images.length; }, galleryDom[1], { timeout: 5000 });
  check('keyboard ArrowLeft goes back to the second screenshot and updates 2 / N', true, '2 / ' + n);
  await page.mouse.click(nextRect.x + nextRect.w / 2, nextRect.y + nextRect.h / 2);
  await page.waitForFunction(() => { const m = window.__epicOde.state.modal; return m && m.type === 'lightbox' && m.index === 2; }, null, { timeout: 5000 });
  await page.evaluate(() => document.querySelector('[data-action="lightbox-prev"]').click());
  await page.waitForFunction(() => { const m = window.__epicOde.state.modal; return m && m.type === 'lightbox' && m.index === 1; }, null, { timeout: 5000 });
  const lightPrev = await page.evaluate(() => ({ src: document.querySelector('[data-lightbox-image]').getAttribute('src'), counter: document.querySelector('[data-lightbox-counter]').innerText.trim() }));
  check('clicking the left arrow returns to the previous screenshot with matching image and counter', lightPrev.src === galleryDom[1] && lightPrev.counter === '2 / ' + n, lightPrev);
  // Wrap-around: go to first, then left arrow => last; right arrow from last => first.
  await page.evaluate(() => document.querySelector('[data-action="lightbox-prev"]').click());
  await page.waitForFunction(() => __epicOde.state.modal && __epicOde.state.modal.index === 0, null, { timeout: 3000 });
  await page.evaluate(() => document.querySelector('[data-action="lightbox-prev"]').click());
  await page.waitForFunction(total => { const m = window.__epicOde.state.modal; return m && m.type === 'lightbox' && m.index === total - 1 && document.querySelector('[data-lightbox-image]').getAttribute('src') === m.images[total - 1] && document.querySelector('[data-lightbox-counter]').innerText.trim() === total + ' / ' + total; }, n, { timeout: 5000 });
  const lightWrapBack = await page.evaluate(() => ({ counter: document.querySelector('[data-lightbox-counter]').innerText.trim(), index: __epicOde.state.modal.index }));
  check('clicking previous on the first image wraps to the last image (N / N)', lightWrapBack.index === n - 1 && lightWrapBack.counter === n + ' / ' + n, lightWrapBack);
  await page.evaluate(() => document.querySelector('[data-action="lightbox-next"]').click());
  await page.waitForFunction(() => { const m = window.__epicOde.state.modal; return m && m.type === 'lightbox' && m.index === 0 && document.querySelector('[data-lightbox-counter]').innerText.trim() === '1 / ' + m.images.length; }, null, { timeout: 5000 });
  check('clicking next on the last image wraps back to the first image (1 / N)', true, '1 / ' + n);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__epicOde.state.modal && __epicOde.state.view === 'detail', null, { timeout: 5000 });
  const afterClose = await page.evaluate(() => { const m = document.getElementById('main'); const b = document.querySelector('.detail-page .detail-back-btn'); const r = b.getBoundingClientRect(); return { modal: __epicOde.state.modal, view: __epicOde.state.view, scrollTop: m.scrollTop, backY: r.y, backVisible: r.top >= 0 && r.bottom <= innerHeight }; });
  check('Escape closes the lightbox; the detail page and its scroll position remain, with the Back button still floating', afterClose.modal === null && afterClose.view === 'detail' && afterClose.scrollTop > 500 && afterClose.backVisible, afterClose);
  // Real mouse click on the floating Back button after scrolling: must return to the same browse page.
  const br = await page.evaluate(() => { const r = document.querySelector('.detail-page .detail-back-btn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(br.x, br.y);
  await page.waitForFunction(() => window.__epicOde.state.view === 'browse' && !!document.querySelector('.browse-head .genre-tile'), null, { timeout: 8000 });
  const afterBack = await page.evaluate(() => ({ view: __epicOde.state.view, cat: __epicOde.state.browse.cat, tiles: document.querySelectorAll('.browse-head .genre-tile').length, detailGone: !document.querySelector('.detail-page') }));
  check('clicking the floating Back button after scrolling returns to the category browse page', afterBack.view === 'browse' && afterBack.tiles >= 8 && afterBack.detailGone, afterBack);

  // Local-game detail also keeps its Back button floating and clickable.
  await page.evaluate(() => __epicOde.navigate('/library'));
  await page.waitForFunction(() => __epicOde.state.view === 'library' && __epicOde.state.library.items.length > 0, null, { timeout: 8000 });
  const localId = await page.evaluate(() => String(__epicOde.state.library.items[0].id));
  await page.evaluate(id => __epicOde.openLocalDetail(id), localId);
  await page.waitForFunction(() => __epicOde.state.view === 'detail' && __epicOde.state.detail.mode === 'local' && !!document.querySelector('.detail-page .detail-back-btn'), null, { timeout: 8000 });
  await page.waitForTimeout(400);
  const lb = await page.evaluate(() => { const b = document.querySelector('.detail-page .detail-back-btn'); const r = b.getBoundingClientRect(); const tb = document.querySelector('.topbar').getBoundingClientRect(); return { pos: getComputedStyle(b).position, x: r.x, y: r.y, topbarBottom: tb.bottom, text: b.innerText.trim(), hit: (() => { const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!e && (e === b || b.contains(e)); })() }; });
  check('local game detail also has the fixed floating Back button under the top bar', lb.pos === 'fixed' && lb.text === '返回游戏库' && lb.y >= lb.topbarBottom && lb.hit, lb);
  await page.evaluate(() => { const m = document.getElementById('main'); m.scrollTop = 500; });
  await page.waitForTimeout(350);
  const lb2 = await page.evaluate(() => { const b = document.querySelector('.detail-page .detail-back-btn'); const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, scrollTop: document.getElementById('main').scrollTop, visible: r.top >= 0 && r.bottom <= innerHeight, hit: (() => { const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!e && (e === b || b.contains(e)); })() }; });
  check('local detail Back button stays at the same top-left after scrolling and remains clickable', lb2.visible && lb2.hit && Math.abs(lb2.x - lb.x) < 1 && Math.abs(lb2.y - lb.y) < 1, { before: { x: lb.x, y: lb.y }, after: lb2 });
  await page.mouse.click(lb2.x + 20, lb2.y + 12);
  await page.waitForFunction(() => window.__epicOde.state.view === 'library', null, { timeout: 8000 });
  check('clicking the floating Back button on local detail returns to the game library', await page.evaluate(() => __epicOde.state.view === 'library'), 'library');
  check('no page/console errors during v1.8 UI checks', errors.length === 0, errors.slice(0, 4));

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'ui-v18-fixes-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), viewport, checks: results }, null, 2));
  console.log('V1.8 UI FIXES REGRESSION PASSED');
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' })); await new Promise(r => setTimeout(r, 1800)); process.exit(0);
}
main().catch(err => { console.error('V1.8 UI FIXES REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
