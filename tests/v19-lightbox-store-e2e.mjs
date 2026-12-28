#!/usr/bin/env node
/**
 * v1.9 lightbox & Store windowing regression:
 *  - lightbox thumbnail strip, click-to-select, wheel navigation, horizontal touch swipe
 *  - far off-screen Store cards are replaced by lightweight placeholders (images released/restored),
 *    while scrolling back restores them and visible cards stay fully loaded.
 * Requires isolated dev runtime/userData with at least 4 local games and network access for ODE Store.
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
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.maximize(); w.show(); w.focus(); });
  await page.waitForFunction(() => window.innerWidth >= 2300, null, { timeout: 6000 });
  await page.waitForTimeout(900);
  console.log('viewport', JSON.stringify(await page.evaluate(() => ({ w: innerWidth, h: innerHeight }))));

  /* ---------- Store card windowing ---------- */
  await page.evaluate(() => __epicOde.navigate('/browse'));
  await page.waitForFunction(() => window.__epicOde.state.view === 'browse' && !window.__epicOde.state.browse.loading && window.__epicOde.state.browse.list.length >= 1 && document.querySelectorAll('.game-card').length >= 24, null, { timeout: 25000 });
  await page.waitForTimeout(700);
  for (let i = 0; i < 14; i += 1) {
    await page.evaluate(() => { const m = document.getElementById('main'); m.scrollTop = m.scrollHeight; });
    await page.waitForTimeout(320);
    const n = await page.evaluate(() => document.querySelectorAll('.game-card').length);
    if (n >= 120) break;
  }
  // Additional batches may have been appended after the last programmatic scroll; go to the new bottom again.
  for (let i = 0; i < 3; i += 1) { await page.evaluate(() => { const m = document.getElementById('main'); m.scrollTop = m.scrollHeight; }); await page.waitForTimeout(650); }
  await page.waitForTimeout(800);
  const readWindow = () => page.evaluate(() => {
    const vh = innerHeight; const main = document.getElementById('main');
    const cards = Array.from(document.querySelectorAll('.game-card'));
    const vis = cards.filter(c => { const r = c.getBoundingClientRect(); return r.bottom > 80 && r.top < vh - 10; });
    const pruned = cards.filter(c => c.classList.contains('is-pruned'));
    return { cards: cards.length, images: document.querySelectorAll('.game-art').length, placeholders: document.querySelectorAll('.game-card-placeholder').length, pruned: pruned.length, prunedWithImg: pruned.filter(c => c.querySelector('img')).length, visible: vis.length, visiblePruned: vis.filter(c => c.classList.contains('is-pruned')).length, visibleMissingImg: vis.filter(c => { const im = c.querySelector('.game-art'); return !im || !im.complete || !im.naturalWidth; }).length, scrollTop: Math.round(main.scrollTop), scrollHeight: main.scrollHeight };
  });
  const waitVisibleLoaded = () => page.waitForFunction(() => { const vh = innerHeight; const vis = Array.from(document.querySelectorAll('.game-card')).filter(c => { const r = c.getBoundingClientRect(); return r.bottom > 80 && r.top < vh - 10; }); return vis.length > 0 && vis.every(c => { const im = c.querySelector('.game-art'); return !!(im && im.complete && im.naturalWidth > 0); }); }, null, { timeout: 15000 });
  await waitVisibleLoaded();
  const bottom1 = await readWindow();
  check('after scrolling far down a long Store list, far off-screen cards become lightweight placeholders with their images and DOM removed', bottom1.cards >= 96 && bottom1.pruned >= 8 && bottom1.placeholders === bottom1.pruned && bottom1.prunedWithImg === 0 && bottom1.images < bottom1.cards - bottom1.pruned + 1, { cards: bottom1.cards, images: bottom1.images, pruned: bottom1.pruned, placeholders: bottom1.placeholders, prunedWithImg: bottom1.prunedWithImg });
  check('every visible Store card remains restored with its image loaded at rest', bottom1.visible >= 12 && bottom1.visiblePruned === 0 && bottom1.visibleMissingImg === 0, { visible: bottom1.visible, visiblePruned: bottom1.visiblePruned, visibleMissingImg: bottom1.visibleMissingImg });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v19-store-windowed.png') });
  await page.evaluate(() => { document.getElementById('main').scrollTop = 0; });
  await page.waitForTimeout(800);
  const top = await readWindow();
  await waitVisibleLoaded();
  const topAfterLoaded = await readWindow();
  const topCards = await page.evaluate(() => Array.from(document.querySelectorAll('.game-card')).slice(0, 8).map(c => ({ pruned: c.classList.contains('is-pruned'), complete: (() => { const im = c.querySelector('.game-art'); return !!(im && im.complete && im.naturalWidth > 0); })() })));
  check('scrolling back to the top restores the previously pruned cards and their images; far bottom cards remain lightweight', topCards.every(c => !c.pruned && c.complete) && topAfterLoaded.pruned >= 4 && topAfterLoaded.visiblePruned === 0 && topAfterLoaded.visibleMissingImg === 0, { topPruned: top.pruned, images: top.images, cards: top.cards, first8: topCards });
  await page.evaluate(() => { const m = document.getElementById('main'); m.scrollTop = m.scrollHeight; });
  await page.waitForTimeout(900);
  await waitVisibleLoaded();
  const bottom2 = await readWindow();
  check('scrolling back to the bottom restores those cards again with images loaded and prunes the far top cards', bottom2.pruned >= 4 && bottom2.visiblePruned === 0 && bottom2.visibleMissingImg === 0 && bottom2.images > 0, { pruned: bottom2.pruned, images: bottom2.images, visible: bottom2.visible, missing: bottom2.visibleMissingImg });

  /* ---------- open an online detail with screenshots ---------- */
  await page.evaluate(() => { const m = document.getElementById('main'); m.scrollTop = 0; });
  await page.waitForTimeout(300);
  const ids = await page.evaluate(() => window.__epicOde.state.browse.list.slice(0, 8).map(g => String(g.id)));
  let detailId = ''; let gallery = [];
  for (const id of ids) {
    await page.evaluate(id => __epicOde.openGameById(id), id);
    try { await page.waitForFunction(id => { const d = __epicOde.state.detail; return __epicOde.state.view === 'detail' && d.mode === 'online' && String(d.id) === String(id) && !d.loading; }, id, { timeout: 20000 }); } catch (e) { continue; }
    await page.waitForTimeout(450);
    gallery = await page.evaluate(() => Array.from(document.querySelectorAll('.detail-page .gallery-item')).map(b => b.getAttribute('data-url')).filter(Boolean));
    if (gallery.length >= 3) { detailId = id; break; }
    await page.evaluate(() => __epicOde.navigate('/browse'));
    await page.waitForFunction(() => __epicOde.state.view === 'browse' && !__epicOde.state.browse.loading && __epicOde.state.browse.list.length >= 1 && document.querySelectorAll('.game-card').length >= 24, null, { timeout: 20000 });
    await page.waitForTimeout(400);
  }
  check('opened an online detail with at least 3 screenshots for lightbox checks', !!detailId && gallery.length >= 3, { detailId, gallery: gallery.length });
  await page.evaluate(() => { const g = document.querySelector('.detail-page .gallery-item'); g.scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelector('.detail-page .gallery-item').click());
  await page.waitForFunction(() => __epicOde.state.modal && __epicOde.state.modal.type === 'lightbox' && document.querySelectorAll('.lightbox-thumb').length > 0, null, { timeout: 5000 });
  const n = gallery.length;
  const l0 = await page.evaluate(() => ({ thumbs: document.querySelectorAll('.lightbox-thumb').length, active: Array.from(document.querySelectorAll('.lightbox-thumb')).findIndex(t => t.classList.contains('active')), src: document.querySelector('[data-lightbox-image]').getAttribute('src'), counter: document.querySelector('[data-lightbox-counter]').innerText.trim(), thumbSrcs: Array.from(document.querySelectorAll('.lightbox-thumb img')).map(i => i.getAttribute('src')) }));
  check('lightbox shows a thumbnail strip matching every screenshot with the active thumbnail highlighted', l0.thumbs === n && l0.active === 0 && l0.counter === '1 / ' + n && l0.thumbSrcs.every((s, i) => s === gallery[i]), { thumbs: l0.thumbs, active: l0.active, counter: l0.counter });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v19-lightbox-thumbnails.png') });
  const targetThumb = Math.min(3, n - 1);
  await page.evaluate(i => document.querySelector('.lightbox-thumb[data-index="' + i + '"]').click(), targetThumb);
  await page.waitForFunction(({ idx, src }) => { const m = __epicOde.state.modal; return m && m.type === 'lightbox' && m.index === idx && document.querySelector('[data-lightbox-image]').getAttribute('src') === src && document.querySelector('.lightbox-thumb.active').getAttribute('data-index') === String(idx) && document.querySelector('[data-lightbox-counter]').innerText.trim() === (idx + 1) + ' / ' + m.images.length; }, { idx: targetThumb, src: gallery[targetThumb] }, { timeout: 5000 });
  check('clicking a thumbnail jumps to that screenshot, updates the active thumbnail, main image and counter', true, (targetThumb + 1) + ' / ' + n);
  // Wheel navigation (real wheel events over the enlarged image).
  const imgRect = await page.evaluate(() => { const r = document.querySelector('[data-lightbox-image]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(imgRect.x, imgRect.y);
  await page.waitForTimeout(260);
  await page.mouse.wheel(0, 130);
  const wheelNext = (targetThumb + 1) % n;
  await page.waitForFunction(next => { const m = __epicOde.state.modal; return m && m.type === 'lightbox' && m.index === next && document.querySelector('[data-lightbox-counter]').innerText.trim() === (next + 1) + ' / ' + m.images.length; }, wheelNext, { timeout: 5000 });
  check('scrolling the mouse wheel down moves to the next screenshot', true, (wheelNext + 1) + ' / ' + n);
  await page.waitForTimeout(320);
  await page.mouse.wheel(0, -130);
  await page.waitForFunction(prev => { const m = __epicOde.state.modal; return m && m.type === 'lightbox' && m.index === prev && document.querySelector('[data-lightbox-image]').getAttribute('src') === m.images[prev]; }, targetThumb, { timeout: 5000 });
  check('scrolling the mouse wheel up moves to the previous screenshot', true, (targetThumb + 1) + ' / ' + n);
  // Horizontal touch swipe (synthetic TouchEvent-like events dispatched to the lightbox).
  const swipe = (fromX, toX) => page.evaluate(({ fromX, toX }) => {
    const el = document.querySelector('.lightbox-modal');
    const mk = (type, x) => { const ev = new Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x, clientY: 500 }] }); Object.defineProperty(ev, 'changedTouches', { value: [{ clientX: x, clientY: 500 }] }); el.dispatchEvent(ev); };
    mk('touchstart', fromX); mk('touchend', toX);
  }, { fromX, toX });
  await page.waitForTimeout(280);
  const beforeSwipe = await page.evaluate(() => __epicOde.state.modal.index);
  await swipe(700, 320);
  const swipeNext = (beforeSwipe + 1) % n;
  await page.waitForFunction(next => { const m = __epicOde.state.modal; return m && m.type === 'lightbox' && m.index === next; }, swipeNext, { timeout: 5000 });
  const afterLeft = await page.evaluate(() => __epicOde.state.modal.index);
  await page.waitForTimeout(260);
  await swipe(320, 700);
  await page.waitForFunction(prev => { const m = __epicOde.state.modal; return m && m.type === 'lightbox' && m.index === prev; }, beforeSwipe, { timeout: 5000 });
  const afterRight = await page.evaluate(() => __epicOde.state.modal.index);
  check('touch swipe left goes to the next screenshot and touch swipe right returns to the previous one', afterLeft === (beforeSwipe + 1) % n && afterRight === beforeSwipe, { before: beforeSwipe, afterLeft, afterRight, total: n });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v19-lightbox-thumbs-selected.png') });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !__epicOde.state.modal && __epicOde.state.view === 'detail', null, { timeout: 5000 });
  check('Esc closes the thumbnail lightbox and returns to the detail page', await page.evaluate(() => !__epicOde.state.modal && __epicOde.state.view === 'detail'), 'ok');
  check('no page/console errors during lightbox/store windowing checks', errors.length === 0, errors.slice(0, 4));
  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'v19-lightbox-store-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('V1.9 LIGHTBOX & STORE WINDOWING REGRESSION PASSED');
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' })); await new Promise(r => setTimeout(r, 1800)); process.exit(0);
}
main().catch(err => { console.error('V1.9 LIGHTBOX/STORE REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
