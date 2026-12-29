#!/usr/bin/env node
/**
 * v1.10 features regression (Windows, isolated ODE runtime/profile required):
 *  - true borderless fullscreen: window covers the whole display (including taskbar area),
 *    stays above the shell, updates UI state, restores bounds/maximized state on F11/View/titlebar button.
 *  - LB/RB shoulders (v1.13 remap; formerly LT/RT triggers): switch game-type pages in
 *    Store/Browse; switch local hero cover in Library (also while scrolled down);
 *    edge-triggered (holding does not repeat). LT/RT now switch pages (covered by v111).
 *  - no native loading="lazy" on local library covers or detail gallery screenshots; images load
 *    in fullscreen; store windowing still restores cards with images.
 *  - BrowserWindow icon is overridden from the official executable shield to the project icon
 *    (extracted via WM_GETICON and compared with the exe-associated icon).
 *
 * Defaults match the isolated dev runtime used by other E2E tests:
 *   ODE_RUNTIME_EXE=E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe
 *   ODE_TEST_USERDATA=E:/GameTools/epic-ode-dev/userdata
 * Never point ODE_TEST_USERDATA at a real ODE profile. Requires network for Store/detail media.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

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
function saveWindowIcons(hwnd, exePath, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const winPng = path.join(outDir, 'v110-window-icon.png').replace(/\\/g, '/');
  const exePng = path.join(outDir, 'v110-exe-icon.png').replace(/\\/g, '/');
  const q = s => "'" + String(s).replace(/'/g, "''") + "'";
  const ps = [
    '$ProgressPreference="SilentlyContinue"',
    'Add-Type -AssemblyName System.Drawing',
    'Add-Type -TypeDefinition \'using System; using System.Runtime.InteropServices; public static class WinIconProbe { [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam); }\'',
    '$h=[IntPtr]::new([int64]' + String(hwnd) + ')',
    '$big=[WinIconProbe]::SendMessage($h,0x7F,[IntPtr]1,[IntPtr]::Zero)',
    'if($big -eq [IntPtr]::Zero){ throw "WM_GETICON returned null" }',
    '$wi=[System.Drawing.Icon]::FromHandle($big); Write-Output ("window icon " + $wi.Width + "x" + $wi.Height); $wb=$wi.ToBitmap(); $wb.Save(' + q(winPng) + ',[System.Drawing.Imaging.ImageFormat]::Png); $wb.Dispose()',
    '$ei=[System.Drawing.Icon]::ExtractAssociatedIcon(' + q(exePath) + '); Write-Output ("exe icon " + $ei.Width + "x" + $ei.Height); $eb=$ei.ToBitmap(); $eb.Save(' + q(exePng) + ',[System.Drawing.Imaging.ImageFormat]::Png); $eb.Dispose()'
  ].join('\n');
  const enc = Buffer.from(ps, 'utf16le').toString('base64');
  const out = String(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc], { encoding: 'utf8', timeout: 25000, windowsHide: true }));
  return { out, winPng, exePng };
}
function sha(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }

async function main() {
  if (/Roaming[\\/]+ODE 多功能助手/i.test(userData)) throw new Error('Refusing to run against the real ODE profile');
  if (!fs.existsSync(exe)) throw new Error('ODE test executable not found: ' + exe);
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = []; page.on('pageerror', e => errors.push('PAGE ' + (e.stack || e))); page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.booted && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library', null, { timeout: 20000 });
  await page.waitForTimeout(900);
  await page.context().addInitScript(function mockXboxGamepad() {
    const pad = { connected: false, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
    window.__mockPad = { connect() { pad.connected = true; }, disconnect() { pad.connected = false; }, setButton(i, pressed, value) { pad.buttons[i] = { pressed: !!pressed || (value || 0) > 0.5, value: value !== undefined ? value : (pressed ? 1 : 0) }; }, setAxis(i, v) { pad.axes[i] = v; } };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: function () { const snapshot = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', connected: pad.connected, mapping: 'standard', timestamp: performance.now(), buttons: pad.buttons.map(b => ({ pressed: b.pressed, value: b.value })), axes: pad.axes.slice(), vibrationActuator: { playEffect: () => Promise.resolve('complete') } }; return pad.connected ? [snapshot, null, null, null] : [null, null, null, null]; } });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.booted && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library' && document.querySelector('.lib-card'), null, { timeout: 20000 });
  await page.waitForTimeout(1200);

  const getWin = () => app.evaluate(({ BrowserWindow, screen }) => {
    const w = BrowserWindow.getAllWindows().find(x => String(x.getTitle()).includes('ODE')) || BrowserWindow.getAllWindows()[0];
    const b = w.getBounds(); const d = screen.getDisplayMatching(b);
    return { bounds: b, full: w.isFullScreen(), max: w.isMaximized(), top: w.isAlwaysOnTop(), resizable: w.isResizable(), display: d.bounds, workArea: d.workArea, focused: w.isFocused() };
  });
  const initial = await getWin();
  check('test display has a taskbar work area distinct from full display bounds (so fullscreen coverage is meaningful)', initial.display.width === initial.workArea.width && initial.display.height > initial.workArea.height, { display: initial.display, workArea: initial.workArea });

  /* ---------- 1. borderless fullscreen ---------- */
  await page.evaluate(() => document.getElementById('win-full-btn').click());
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === true && document.getElementById('app').classList.contains('fullscreen'), null, { timeout: 6000 });
  await page.waitForTimeout(700);
  const full = await getWin();
  const fullUi = await page.evaluate(() => ({ stateFull: __epicOde.state.windowFullScreen, title: document.getElementById('win-full-btn').title, pressed: document.getElementById('win-full-btn').getAttribute('aria-pressed'), minDisplay: getComputedStyle(document.querySelector('[data-action="minimize-window"]')).display, maxDisplay: getComputedStyle(document.getElementById('win-max-btn')).display, topbarDrag: getComputedStyle(document.querySelector('.topbar')).webkitAppRegion, inner: [innerWidth, innerHeight], brandLogoOriginal: !!document.querySelector('.brand-mark #ode-logo-g') }));
  check('clicking the titlebar fullscreen button enters borderless fullscreen covering the entire display (including taskbar area), topmost and frameless', full.bounds.x === full.display.x && full.bounds.y === full.display.y && full.bounds.width === full.display.width && full.bounds.height === full.display.height && full.top === true && full.bounds.height > full.workArea.height, { bounds: full.bounds, display: full.display, workArea: full.workArea, top: full.top, nativeIsFullScreen: full.full });
  check('fullscreen state updates chrome: fullscreen class, exit button tooltip/pressed, hidden minimize/maximize, topbar not draggable and layout fills the display', fullUi.stateFull === true && /退出全屏/.test(fullUi.title) && fullUi.pressed === 'true' && fullUi.minDisplay === 'none' && fullUi.maxDisplay === 'none' && fullUi.topbarDrag === 'no-drag' && fullUi.inner[0] === full.display.width && fullUi.inner[1] === full.display.height, fullUi);
  check('the restored original brand logo is still shown in the top bar', fullUi.brandLogoOriginal === true);
  fs.mkdirSync(path.join(ROOT, 'screenshots'), { recursive: true });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v110-borderless-fullscreen.png') });
  await page.keyboard.press('F11');
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === false && !document.getElementById('app').classList.contains('fullscreen'), null, { timeout: 6000 });
  await page.waitForTimeout(700);
  const restored = await getWin();
  const restoredUi = await page.evaluate(() => ({ title: document.getElementById('win-full-btn').title, minDisplay: getComputedStyle(document.querySelector('[data-action="minimize-window"]')).display, inner: [innerWidth, innerHeight] }));
  check('F11 exits fullscreen and restores the previous window bounds, topmost flag and chrome', restored.bounds.x === initial.bounds.x && restored.bounds.y === initial.bounds.y && restored.bounds.width === initial.bounds.width && restored.bounds.height === initial.bounds.height && restored.top === false && restored.max === false && /全屏 \(F11\)/.test(restoredUi.title) && restoredUi.minDisplay !== 'none', { before: initial.bounds, after: restored.bounds, top: restored.top, ui: restoredUi });
  await page.keyboard.press('F11');
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === true, null, { timeout: 6000 });
  await page.waitForTimeout(500);
  await page.keyboard.press('F11');
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === false, null, { timeout: 6000 });
  await page.waitForTimeout(500);
  check('F11 also enters fullscreen and F11 exits it; bounds are restored', (await getWin()).bounds.width === initial.bounds.width && (await getWin()).bounds.height === initial.bounds.height, (await getWin()).bounds);
  // Maximize -> fullscreen -> exit should return to a maximized work-area window.
  await page.evaluate(() => document.getElementById('win-max-btn').click());
  await page.waitForFunction(() => __epicOde.state.windowMaximized === true, null, { timeout: 6000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('win-full-btn').click());
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === true, null, { timeout: 6000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => document.getElementById('win-full-btn').click());
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === false, null, { timeout: 6000 });
  await page.waitForTimeout(700);
  const afterMax = await getWin();
  const afterMaxState = await page.evaluate(() => ({ full: __epicOde.state.windowFullScreen, max: __epicOde.state.windowMaximized }));
  check('exiting fullscreen restores a previously maximized window to maximized (work-area) state', afterMax.max === true && afterMax.top === false && afterMax.bounds.width === afterMax.workArea.width && afterMax.bounds.height === afterMax.workArea.height && afterMaxState.max === true, { bounds: afterMax.bounds, workArea: afterMax.workArea, max: afterMax.max, state: afterMaxState });
  await page.evaluate(() => document.getElementById('win-max-btn').click());
  await page.waitForFunction(() => __epicOde.state.windowMaximized === false, null, { timeout: 6000 });
  await page.waitForTimeout(500);

  /* ---------- 2. gamepad LB/RB shoulder navigation (remapped from LT/RT in v1.13) ---------- */
  await page.evaluate(() => window.__mockPad.connect());
  await page.waitForFunction(() => GamepadUI.getStatus().connected === true && GamepadUI.getStatus().inputMode === 'gamepad', null, { timeout: 6000 });
  await page.waitForTimeout(500);
  const pressTrigger = async (idx, holdMs, restMs) => {
    await page.evaluate(i => window.__mockPad.setButton(i, false, 1), idx);
    await page.waitForTimeout(holdMs === undefined ? 85 : holdMs);
    await page.evaluate(i => window.__mockPad.setButton(i, false, 0), idx);
    await page.waitForTimeout(restMs === undefined ? 170 : restMs);
  };
  await page.evaluate(() => __epicOde.navigate('/browse'));
  await page.waitForFunction(() => __epicOde.state.view === 'browse' && !__epicOde.state.browse.loading && __epicOde.state.browse.list.length >= 1 && document.querySelectorAll('.genre-rail .genre-tile').length >= 2, null, { timeout: 25000 });
  await page.waitForTimeout(600);
  const storeTiles = await page.evaluate(() => Array.from(document.querySelectorAll('.genre-rail .genre-tile')).map(t => ({ cat: t.getAttribute('data-cat'), name: (t.querySelector('.genre-name') || {}).innerText.trim() })));
  await pressTrigger(5); // RB (next type; formerly RT)
  await page.waitForFunction(() => __epicOde.state.view === 'browse' && !!document.querySelector('.genre-tile.active'), null, { timeout: 8000 });
  await page.waitForTimeout(450);
  const afterRT = await page.evaluate(() => ({ view: __epicOde.state.view, cat: __epicOde.state.browse.cat, active: document.querySelector('.genre-tile.active').getAttribute('data-cat'), title: (document.querySelector('.browse-title-row h1') || {}).innerText.trim(), hints: document.getElementById('gp-hintbar').innerText.replace(/\s+/g, ' ').trim() }));
  check('RB on the 全部游戏 page switches to the first game-type page and the hint bar says LB/RB 切换类型', afterRT.view === 'browse' && afterRT.active === storeTiles[1].cat && afterRT.cat === storeTiles[1].cat && afterRT.title === storeTiles[1].name && /LB RB 切换类型/.test(afterRT.hints), { first: storeTiles[1], after: afterRT });
  await pressTrigger(5);
  await page.waitForFunction(cat => __epicOde.state.browse.cat === cat && document.querySelector('.genre-tile.active').getAttribute('data-cat') === cat, storeTiles[2].cat, { timeout: 8000 });
  const secondCat = await page.evaluate(() => ({ cat: __epicOde.state.browse.cat, title: (document.querySelector('.browse-title-row h1') || {}).innerText.trim() }));
  check('RB again switches to the next game-type page', secondCat.cat === storeTiles[2].cat && secondCat.title === storeTiles[2].name, secondCat);
  // Holding RB must only advance one page (shoulder edge detection).
  await pressTrigger(5, 620, 260);
  await page.waitForTimeout(350);
  const heldResult = await page.evaluate(() => ({ cat: __epicOde.state.browse.cat, active: document.querySelector('.genre-tile.active').getAttribute('data-cat') }));
  check('holding the RB shoulder switches only one type page (no auto-repeat while held)', heldResult.cat === storeTiles[3].cat && heldResult.active === storeTiles[3].cat, heldResult);
  await pressTrigger(4); // LB (previous type; formerly LT)
  await page.waitForFunction(cat => __epicOde.state.browse.cat === cat, storeTiles[2].cat, { timeout: 8000 });
  await pressTrigger(4);
  await page.waitForFunction(cat => __epicOde.state.browse.cat === cat, storeTiles[1].cat, { timeout: 8000 });
  await pressTrigger(4);
  await page.waitForFunction(() => __epicOde.state.browse.cat === '5' && !!document.querySelector('.genre-tile.active[data-cat="5"]'), null, { timeout: 8000 });
  const allPage = await page.evaluate(() => ({ cat: __epicOde.state.browse.cat, active: document.querySelector('.genre-tile.active').getAttribute('data-cat'), title: (document.querySelector('.browse-title-row h1') || {}).innerText.trim() }));
  check('LB switches back through previous type pages and reaches the 全部类型 page', allPage.cat === '5' && allPage.active === '5' && /全部游戏/.test(allPage.title), allPage);
  await pressTrigger(4);
  await page.waitForFunction(cat => __epicOde.state.view === 'browse' && __epicOde.state.browse.cat === cat, storeTiles[storeTiles.length - 1].cat, { timeout: 8000 });
  check('LB from 全部游戏 wraps to the last game-type page', await page.evaluate(() => __epicOde.state.browse.cat === document.querySelector('.genre-tile.active').getAttribute('data-cat')), await page.evaluate(() => __epicOde.state.browse.cat));

  // Library hero switching (including while the page is scrolled down) + wrap-around.
  await page.evaluate(() => __epicOde.navigate('/library'));
  await page.waitForFunction(() => __epicOde.state.view === 'library' && !!document.querySelector('#hero') && document.querySelectorAll('#hero .hero-dot').length >= 2, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => __epicOde.selectLibraryHero(0));
  await page.waitForFunction(() => __epicOde.state.libHeroIndex === 0, null, { timeout: 5000 });
  const heroCount = await page.evaluate(() => document.querySelectorAll('#hero .hero-dot').length);
  const hero0 = await page.evaluate(() => ({ title: document.querySelector('#hero .hero-title').innerText.trim(), activeDot: Array.from(document.querySelectorAll('#hero .hero-dot')).findIndex(d => d.classList.contains('active')), hints: document.getElementById('gp-hintbar').innerText.replace(/\s+/g, ' ').trim() }));
  await pressTrigger(5); // RB: next hero cover (formerly RT)
  await page.waitForFunction(() => __epicOde.state.libHeroIndex === 1, null, { timeout: 8000 });
  await page.waitForTimeout(300);
  const hero1 = await page.evaluate(() => ({ title: document.querySelector('#hero .hero-title').innerText.trim(), activeDot: Array.from(document.querySelectorAll('#hero .hero-dot')).findIndex(d => d.classList.contains('active')), count: (document.querySelector('#hero .hero-count') || {}).innerText || '' }));
  check('RB in the Library switches to the next large cover hero slide and keeps the hint LB/RB 切换封面', hero1.activeDot === 1 && hero1.title !== hero0.title && hero1.count === '2 / ' + heroCount && /LB RB 切换封面/.test(hero0.hints), { before: hero0.title, after: hero1.title, count: heroCount, hints: hero0.hints });
  await page.evaluate(() => { document.getElementById('main').scrollTop = 680; });
  await page.waitForTimeout(450);
  await pressTrigger(5);
  await page.waitForFunction(() => __epicOde.state.libHeroIndex === 2, null, { timeout: 8000 });
  await page.waitForTimeout(350);
  const scrolledHero = await page.evaluate(() => ({ index: __epicOde.state.libHeroIndex, scrollTop: document.getElementById('main').scrollTop, activeDot: Array.from(document.querySelectorAll('#hero .hero-dot')).findIndex(d => d.classList.contains('active')) }));
  check('RB still switches the hero cover while the Library page is scrolled down (scroll position preserved)', scrolledHero.index === 2 && scrolledHero.activeDot === 2 && scrolledHero.scrollTop > 300, scrolledHero);
  await pressTrigger(4);
  await page.waitForFunction(() => __epicOde.state.libHeroIndex === 1, null, { timeout: 8000 });
  await pressTrigger(4);
  await page.waitForFunction(() => __epicOde.state.libHeroIndex === 0, null, { timeout: 8000 });
  await pressTrigger(4);
  await page.waitForFunction(n => __epicOde.state.libHeroIndex === n - 1, heroCount, { timeout: 8000 });
  const wrapped = await page.evaluate(() => ({ index: __epicOde.state.libHeroIndex, activeDot: Array.from(document.querySelectorAll('#hero .hero-dot')).findIndex(d => d.classList.contains('active')) }));
  check('LB switches back through hero slides and wraps from the first to the last slide', wrapped.index === heroCount - 1 && wrapped.activeDot === heroCount - 1, { index: wrapped.index, total: heroCount });

  /* ---------- 3. fullscreen image loading / lazy removal / store windowing ---------- */
  await page.evaluate(() => { document.getElementById('main').scrollTop = 0; __epicOde.selectLibraryHero(0); });
  await page.waitForFunction(() => __epicOde.state.libHeroIndex === 0, null, { timeout: 5000 });
  await page.keyboard.press('F11');
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === true, null, { timeout: 6000 });
  await page.waitForTimeout(900);
  let libImages = null;
  try { await page.waitForFunction(() => { const im = Array.from(document.querySelectorAll('.lib-art')); return im.length >= 2 && im.every(i => i.complete && i.naturalWidth > 0); }, null, { timeout: 25000 }); } catch (e) { /* report below */ }
  libImages = await page.evaluate(() => ({ lazy: document.querySelectorAll('img[loading="lazy"]').length, libCount: document.querySelectorAll('.lib-art').length, libOk: Array.from(document.querySelectorAll('.lib-art')).filter(i => i.complete && i.naturalWidth > 0).length, heroOk: (() => { const i = document.querySelector('.lib-hero-art img'); return !i || (i.complete && i.naturalWidth > 0); })(), inner: [innerWidth, innerHeight] }));
  check('in borderless fullscreen every local Library cover image loads (native loading="lazy" removed from cards) and no lazy images remain', libImages.lazy === 0 && libImages.libCount >= 2 && libImages.libOk === libImages.libCount && libImages.heroOk && libImages.inner[0] === initial.display.width && libImages.inner[1] === initial.display.height, libImages);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v110-fullscreen-library.png') });

  await page.evaluate(() => __epicOde.navigate('/browse'));
  await page.waitForFunction(() => __epicOde.state.view === 'browse' && !__epicOde.state.browse.loading && __epicOde.state.browse.list.length >= 1 && document.querySelectorAll('.game-card').length >= 24, null, { timeout: 25000 });
  await page.waitForTimeout(650);
  for (let i = 0; i < 40; i += 1) { await page.evaluate(() => { const m = document.getElementById('main'); m.scrollTop = m.scrollHeight; }); await page.waitForTimeout(350); if (await page.evaluate(() => document.querySelectorAll('.game-card').length >= 144)) break; }
  for (let i = 0; i < 3; i += 1) { await page.evaluate(() => { const m = document.getElementById('main'); m.scrollTop = m.scrollHeight; }); await page.waitForTimeout(600); }
  await page.waitForTimeout(650);
  const storeWindow = await page.evaluate(() => { const vh = innerHeight; const cards = Array.from(document.querySelectorAll('.game-card')); const vis = cards.filter(c => { const r = c.getBoundingClientRect(); return r.bottom > 80 && r.top < vh - 10; }); const pruned = cards.filter(c => c.classList.contains('is-pruned')); return { cards: cards.length, images: document.querySelectorAll('.game-art').length, pruned: pruned.length, prunedWithImg: pruned.filter(c => c.querySelector('img')).length, visible: vis.length, visiblePruned: vis.filter(c => c.classList.contains('is-pruned')).length, visibleMissing: vis.filter(c => { const im = c.querySelector('.game-art'); return !im || !im.complete || !im.naturalWidth; }).length, lazy: document.querySelectorAll('img[loading="lazy"]').length }; });
  check('in borderless fullscreen long Store lists still window far cards (no images/DOM inside placeholders) while every visible card image is loaded', storeWindow.cards >= 96 && storeWindow.pruned >= 8 && storeWindow.prunedWithImg === 0 && storeWindow.visible >= 12 && storeWindow.visiblePruned === 0 && storeWindow.visibleMissing === 0 && storeWindow.lazy === 0, storeWindow);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v110-fullscreen-store.png') });
  await page.evaluate(() => { document.getElementById('main').scrollTop = 0; });
  await page.waitForTimeout(750);
  const topAfter = await page.evaluate(() => { const first = Array.from(document.querySelectorAll('.game-card')).slice(0, 8); return { restored: first.filter(c => !c.classList.contains('is-pruned')).length, loaded: first.filter(c => { const im = c.querySelector('.game-art'); return !!(im && im.complete && im.naturalWidth > 0); }).length }; });
  check('scrolling back to the top restores the pruned Store cards with their images loaded', topAfter.restored === 8 && topAfter.loaded === 8, topAfter);

  // Open an online detail with at least three screenshots and verify all gallery images are eager and loaded in fullscreen.
  const ids = await page.evaluate(() => __epicOde.state.browse.list.slice(0, 8).map(g => String(g.id)));
  let detailId = ''; let galleryCount = 0;
  for (const id of ids) {
    await page.evaluate(id => __epicOde.openGameById(id), id);
    try { await page.waitForFunction(id => { const d = __epicOde.state.detail; return __epicOde.state.view === 'detail' && d.mode === 'online' && String(d.id) === String(id) && !d.loading; }, id, { timeout: 20000 }); } catch (e) { continue; }
    await page.waitForTimeout(450);
    galleryCount = await page.evaluate(() => document.querySelectorAll('.detail-page .detail-media-thumb.image').length);
    if (galleryCount >= 3) { detailId = id; break; }
    await page.evaluate(() => __epicOde.navigate('/browse'));
    await page.waitForFunction(() => __epicOde.state.view === 'browse' && !__epicOde.state.browse.loading && __epicOde.state.browse.list.length >= 1 && document.querySelectorAll('.game-card').length >= 24, null, { timeout: 20000 });
    await page.waitForTimeout(350);
  }
  check('found an online detail with at least 3 screenshots for fullscreen gallery loading checks', !!detailId && galleryCount >= 3, { detailId, galleryCount });
  await page.evaluate(() => { const g = document.querySelector('.detail-page .detail-media-thumb.image'); g.scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(500);
  let gallery = null;
  const thumbSel = '.detail-page .detail-media-thumb.image img';
  try { await page.waitForFunction((sel) => { const im = Array.from(document.querySelectorAll(sel)); return im.length >= 3 && im.every(i => i.complete && i.naturalWidth > 0); }, thumbSel, { timeout: 25000 }); } catch (e) { /* report below */ }
  gallery = await page.evaluate((sel) => ({ count: document.querySelectorAll(sel).length, loaded: Array.from(document.querySelectorAll(sel)).filter(i => i.complete && i.naturalWidth > 0).length, lazyAttrs: Array.from(document.querySelectorAll(sel)).filter(i => i.hasAttribute('loading')).length, globalLazy: document.querySelectorAll('img[loading="lazy"]').length, view: __epicOde.state.view, full: __epicOde.state.windowFullScreen, frame: !!document.querySelector('.detail-media-frame') }), thumbSel);
  check('in borderless fullscreen all detail gallery screenshots load eagerly inside the media box thumbnails (no loading="lazy" attributes anywhere)', gallery.count >= 3 && gallery.loaded === gallery.count && gallery.lazyAttrs === 0 && gallery.globalLazy === 0 && gallery.view === 'detail' && gallery.full === true && gallery.frame === true, gallery);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v110-fullscreen-gallery.png') });
  await page.keyboard.press('F11');
  await page.waitForFunction(() => __epicOde.state.windowFullScreen === false, null, { timeout: 6000 });
  await page.waitForTimeout(600);
  check('F11 in fullscreen exits fullscreen (bounds restored) even on a detail page', (await getWin()).bounds.width === initial.bounds.width && (await getWin()).bounds.height === initial.bounds.height, (await getWin()).bounds);

  /* ---------- 4. BrowserWindow icon override ---------- */
  const hwnd = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(x => String(x.getTitle()).includes('ODE')) || BrowserWindow.getAllWindows()[0]; return w.getNativeWindowHandle().readBigUInt64LE(0).toString(); });
  const icons = saveWindowIcons(hwnd, exe, path.join(ROOT, 'screenshots'));
  const winHash = sha(icons.winPng); const exeHash = sha(icons.exePng);
  check('the live ODE BrowserWindow exposes the project controller icon (WM_GETICON 32x32) and it differs from the exe shield icon', fs.existsSync(icons.winPng) && fs.existsSync(icons.exePng) && /window icon 32x32/.test(icons.out) && winHash !== exeHash, { output: icons.out.split(/\r?\n/).filter(Boolean), windowIconSha: winHash.slice(0, 12), exeIconSha: exeHash.slice(0, 12) });
  check('no page/console errors during v1.10 feature checks', errors.length === 0, errors.slice(0, 5));

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'v110-features-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), viewport: await page.evaluate(() => ({ w: innerWidth, h: innerHeight })), checks: results }, null, 2));
  console.log('V1.10 FEATURE REGRESSION PASSED');
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' })); await new Promise(r => setTimeout(r, 1800)); process.exit(0);
}
main().catch(err => { console.error('V1.10 FEATURE REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
