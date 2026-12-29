#!/usr/bin/env node
/**
 * v2.0.2 feature regression (Windows, isolated ODE runtime/profile):
 *  1. Update notification policy: a newer PATCH found by the startup/auto check
 *     stays silent (no modal/toast) until the user clicks 检查更新; a MINOR
 *     release found by the auto check is shown proactively. Manual checks always
 *     show the update modal.
 *  2. Store page memory: open a game detail from `/browse?cat=...&rank=...`, then
 *     use RT/LT to visit other big pages and come back to 商城 — the original
 *     genre/ranking page (hash + cat + ranking) is restored, not 全部游戏.
 *  3. Detail media gamepad: LB/RB page the media box; a video item is focused on
 *     the play button but does NOT autoplay until A; an image item is focused on
 *     the lightbox control and A opens the big image.
 *
 * Defaults: ODE_RUNTIME_EXE=E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe,
 *           ODE_TEST_USERDATA=E:/GameTools/epic-ode-dev/userdata. Never target a real profile.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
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
async function waitSel(page, selector, timeout) {
  await page.waitForFunction((sel) => !!document.querySelector(sel), selector, { timeout: timeout || 10000 });
}
function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

async function main() {
  if (/Roaming[\\/]+ODE 多功能助手/i.test(userData)) throw new Error('Refusing to run against the real ODE profile');
  if (!fs.existsSync(exe)) throw new Error('ODE test executable not found: ' + exe);
  const env = Object.assign({}, process.env);
  delete env.ELECTRON_RUN_AS_NODE;

  const exeDir = path.dirname(exe);
  const updateConfigPath = path.join(exeDir, 'update-config.json');
  const fakeSetup = 'E:/GameTools/v202-fake-setup.exe';
  const feedPatch = 'E:/GameTools/v202-feed-patch.json';
  const feedMinor = 'E:/GameTools/v202-feed-minor.json';
  const cleanup = () => {
    for (const f of [updateConfigPath, fakeSetup, feedPatch, feedMinor]) { try { fs.rmSync(f, { force: true }); } catch (e) { /* ignore */ } }
  };
  cleanup();

  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE ' + (e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('CONSOLE ' + m.text()); });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.booted && __epicOde.state.libraryLoaded, null, { timeout: 30000 });
  await page.waitForTimeout(600);

  await page.context().addInitScript(function mockXboxGamepad() {
    const pad = { connected: false, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
    window.__mockPad = { connect() { pad.connected = true; }, disconnect() { pad.connected = false; }, setButton(i, pressed, value) { pad.buttons[i] = { pressed: !!pressed || (value || 0) > 0.5, value: value !== undefined ? value : (pressed ? 1 : 0) }; }, setAxis(i, v) { pad.axes[i] = v; } };
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: function () { const snapshot = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', connected: pad.connected, mapping: 'standard', timestamp: performance.now(), buttons: pad.buttons.map(b => ({ pressed: b.pressed, value: b.value })), axes: pad.axes.slice(), vibrationActuator: { playEffect: () => Promise.resolve('complete') } }; return pad.connected ? [snapshot, null, null, null] : [null, null, null, null]; } });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.booted && __epicOde.state.libraryLoaded, null, { timeout: 30000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => window.__mockPad.connect());
  await page.waitForFunction(() => GamepadUI.getStatus().connected === true && GamepadUI.getStatus().inputMode === 'gamepad', null, { timeout: 6000 });
  await page.waitForTimeout(500);
  const BTN = { A: 0, B: 1, LB: 4, RB: 5, LT: 6, RT: 7 };
  const press = async (idx, holdMs, restMs) => {
    await page.evaluate((i) => window.__mockPad.setButton(i, false, 1), idx);
    await page.waitForTimeout(holdMs === undefined ? 90 : holdMs);
    await page.evaluate((i) => window.__mockPad.setButton(i, false, 0), idx);
    await page.waitForTimeout(restMs === undefined ? 280 : restMs);
  };
  const waitBrowse = () => page.waitForFunction(() => __epicOde.state.view === 'browse' && !__epicOde.state.browse.loading && __epicOde.state.browse.list.length > 0 && !!document.querySelector('.browse-page .game-card'), null, { timeout: 25000 });

  /* ================= 1. update notification policy ================= */
  const curVer = await page.evaluate(() => window.UpdateCenter.getState().current.version);
  const vp = curVer.split('-')[0].split('.').map((x) => parseInt(x, 10) || 0);
  const patchVer = vp[0] + '.' + vp[1] + '.' + (vp[2] + 1);
  const minorVer = vp[0] + '.' + (vp[1] + 1) + '.0';
  fs.copyFileSync('C:/Windows/System32/where.exe', fakeSetup);
  const fakeStat = fs.statSync(fakeSetup);
  const fakeSha = sha256File(fakeSetup);
  const writeFeed = (file, version, notes) => fs.writeFileSync(file, JSON.stringify({ version, build: 999, releasedAt: new Date().toISOString(), notes, setupUrl: 'v202-fake-setup.exe', sha256: fakeSha, size: fakeStat.size }, null, 2), 'utf8');
  const writeConfig = (feed) => fs.writeFileSync(updateConfigPath, JSON.stringify({ feedUrl: pathToFileURL(feed).href, autoCheck: true }, null, 2), 'utf8');

  writeFeed(feedPatch, patchVer, '仅小版本：测试更新策略');
  writeConfig(feedPatch);
  await page.evaluate(() => window.UpdateCenter.autoCheck());
  await page.waitForFunction((v) => { const st = window.UpdateCenter.getState(); return st.status === 'available' && st.available && st.available.version === v; }, patchVer, { timeout: 10000 });
  await page.waitForTimeout(900);
  const patchAuto = await page.evaluate((v) => ({
    status: window.UpdateCenter.getState().status,
    available: window.UpdateCenter.getState().available,
    manual: window.UpdateCenter.getState().manual,
    modal: __epicOde.state.modal ? __epicOde.state.modal.type : null,
    modalEl: !!document.querySelector('.update-modal'),
    toast: (document.getElementById('toast-root') || {}).innerText || '',
    versionInToast: (document.getElementById('toast-root') || {}).innerText.indexOf(v) >= 0
  }), patchVer);
  check('automatic check finding a PATCH release stays silent (no update modal, no toast) and marks it as a patch', patchAuto.status === 'available' && patchAuto.available.kind === 'patch' && patchAuto.manual === false && patchAuto.modal === null && patchAuto.modalEl === false && patchAuto.versionInToast === false, patchAuto);

  await page.evaluate(() => window.UpdateCenter.checkNow());
  await waitSel(page, '.update-modal', 6000);
  const patchManual = await page.evaluate(() => ({
    modal: __epicOde.state.modal ? __epicOde.state.modal.type : null,
    labels: document.querySelector('.update-modal .update-versions').innerText.replace(/\s+/g, ' ').trim(),
    button: document.querySelector('.update-modal [data-action="install-update"]').innerText.trim(),
    kind: window.UpdateCenter.getState().available && window.UpdateCenter.getState().available.kind
  }));
  check('clicking 检查更新 manually does show the PATCH release update modal for the user to opt in', patchManual.modal === 'update' && patchManual.kind === 'patch' && patchManual.labels.indexOf(patchVer) >= 0 && /下载并安装/.test(patchManual.button), patchManual);
  await clickSel(page, '.update-modal .modal-foot [data-action="close-modal"]');
  await page.waitForFunction(() => !__epicOde.state.modal, null, { timeout: 5000 });

  writeFeed(feedMinor, minorVer, '中版本：测试主动推送');
  writeConfig(feedMinor);
  await page.evaluate(() => window.UpdateCenter.autoCheck());
  await waitSel(page, '.update-modal', 6000);
  const minorAuto = await page.evaluate(() => ({
    modal: __epicOde.state.modal ? __epicOde.state.modal.type : null,
    labels: document.querySelector('.update-modal .update-versions').innerText.replace(/\s+/g, ' ').trim(),
    kind: window.UpdateCenter.getState().available && window.UpdateCenter.getState().available.kind,
    manual: window.UpdateCenter.getState().manual
  }));
  check('automatic check finding a MINOR release proactively shows the update modal', minorAuto.modal === 'update' && minorAuto.kind === 'minor' && minorAuto.manual === false && minorAuto.labels.indexOf(minorVer) >= 0, minorAuto);
  await clickSel(page, '.update-modal .modal-foot [data-action="close-modal"]');
  await page.waitForFunction(() => !__epicOde.state.modal, null, { timeout: 5000 });
  cleanup();

  /* ================= 2. store page memory across RT/LT ================= */
  await page.evaluate(() => __epicOde.navigate('/browse?cat=438&rank=views_week'));
  await page.waitForFunction(() => { const b = __epicOde.state.browse; return __epicOde.state.view === 'browse' && b.cat === '438' && b.ranking === 'views_week' && !b.loading && b.list.length > 0 && !!document.querySelector('.browse-page .game-card'); }, null, { timeout: 25000 });
  await page.waitForTimeout(350);
  const storeOrigin = await page.evaluate(() => ({ view: __epicOde.state.view, cat: __epicOde.state.browse.cat, q: __epicOde.state.browse.q, ranking: __epicOde.state.browse.ranking, hash: location.hash, title: (document.querySelector('.browse-title-row h1') || {}).innerText.trim(), gameId: String(__epicOde.state.browse.list[0].id) }));
  await page.evaluate((id) => __epicOde.openGameById(id), storeOrigin.gameId);
  await page.waitForFunction((id) => { const d = __epicOde.state.detail; return __epicOde.state.view === 'detail' && d.mode === 'online' && String(d.id) === String(id) && !d.loading && !!document.querySelector('.detail-page'); }, storeOrigin.gameId, { timeout: 20000 });
  await page.waitForTimeout(400);
  await press(BTN.RT, 120, 400);
  await page.waitForFunction(() => __epicOde.state.view === 'library', null, { timeout: 12000 });
  await press(BTN.LT, 120, 500);
  await page.waitForFunction((h) => __epicOde.state.view === 'browse' && location.hash === h && !__epicOde.state.browse.loading && !!document.querySelector('.browse-page .game-card'), storeOrigin.hash, { timeout: 25000 });
  await page.waitForTimeout(350);
  const restoredStore = await page.evaluate(() => ({ view: __epicOde.state.view, cat: __epicOde.state.browse.cat, q: __epicOde.state.browse.q, ranking: __epicOde.state.browse.ranking, hash: location.hash, title: (document.querySelector('.browse-title-row h1') || {}).innerText.trim() }));
  check('open a game from a genre/ranking store page, switch big pages with RT then LT, and return to the original 商城 page (not 全部游戏)', storeOrigin.cat !== '5' && restoredStore.view === 'browse' && restoredStore.cat === storeOrigin.cat && restoredStore.q === storeOrigin.q && restoredStore.ranking === storeOrigin.ranking && restoredStore.hash === storeOrigin.hash, { storeOrigin, restoredStore });

  // The topbar 商城 tab from a detail page uses the same remembered store page.
  await page.evaluate((id) => __epicOde.openGameById(id), storeOrigin.gameId);
  await page.waitForFunction((id) => { const d = __epicOde.state.detail; return __epicOde.state.view === 'detail' && d.mode === 'online' && String(d.id) === String(id) && !d.loading; }, storeOrigin.gameId, { timeout: 20000 });
  await page.waitForTimeout(300);
  await clickSel(page, '.topnav-item[data-nav="store"]');
  await page.waitForFunction((h) => __epicOde.state.view === 'browse' && location.hash === h && !__epicOde.state.browse.loading && !!document.querySelector('.browse-page .game-card'), storeOrigin.hash, { timeout: 25000 });
  const restoredByTab = await page.evaluate(() => ({ cat: __epicOde.state.browse.cat, ranking: __epicOde.state.browse.ranking, hash: location.hash }));
  check('clicking the 商城 tab from a game detail also returns to the remembered genre/ranking page', restoredByTab.cat === storeOrigin.cat && restoredByTab.ranking === storeOrigin.ranking && restoredByTab.hash === storeOrigin.hash, { storeOrigin, restoredByTab });

  /* ================= 3. detail media LB/RB and A behavior ================= */
  await page.evaluate(() => __epicOde.navigate('/browse'));
  await waitBrowse();
  await page.waitForTimeout(350);
  const browseIds = await page.evaluate(() => __epicOde.state.browse.list.slice(0, 16).map((g) => String(g.id)));
  let mediaGame = null;
  for (const id of browseIds.concat(['155542'])) {
    await page.evaluate((gid) => __epicOde.openGameById(gid), id);
    try {
      await page.waitForFunction((gid) => {
        const d = __epicOde.state.detail;
        if (!(__epicOde.state.view === 'detail' && d.mode === 'online' && String(d.id) === String(gid) && !d.loading && document.querySelector('.detail-media-frame'))) return false;
        const items = detailMediaItems(detailVideoItems(d.detail || {}, d.game), detailGallery(d.detail || {}, d.game));
        return items.some((it) => it.kind === 'video') && items.some((it) => it.kind === 'image');
      }, id, { timeout: 15000 });
    } catch (e) { continue; }
    mediaGame = await page.evaluate(() => {
      const d = __epicOde.state.detail;
      const items = detailMediaItems(detailVideoItems(d.detail || {}, d.game), detailGallery(d.detail || {}, d.game));
      return { id: String(d.id), title: (document.querySelector('.detail-titles h1') || {}).innerText || '', count: items.length, kinds: items.map((it) => it.kind), videoIndex: items.findIndex((it) => it.kind === 'video'), imageIndex: items.findIndex((it) => it.kind === 'image') };
    });
    if (mediaGame && mediaGame.videoIndex >= 0 && mediaGame.imageIndex >= 0) break;
    await page.evaluate(() => __epicOde.navigate('/browse'));
    await waitBrowse();
    await page.waitForTimeout(250);
  }
  check('opened a game detail that has both a video and an image in the media box', !!(mediaGame && mediaGame.videoIndex >= 0 && mediaGame.imageIndex >= 0), mediaGame || {});
  // Stub play() so the test can prove A invokes playback without waiting for the network video.
  await page.evaluate(() => { window.__v202PlayCalls = 0; const proto = HTMLMediaElement.prototype; if (!proto.__v202OrigPlay) { proto.__v202OrigPlay = proto.play; proto.play = function () { window.__v202PlayCalls += 1; return Promise.resolve(); }; } });
  const mediaState = () => page.evaluate(() => {
    const d = __epicOde.state.detail;
    const active = document.activeElement;
    const video = document.querySelector('.detail-media-stage video');
    const play = document.querySelector('.detail-media-stage .video-play-btn');
    return {
      index: d.mediaIndex,
      kind: (detailMediaItems(detailVideoItems(d.detail || {}, d.game), detailGallery(d.detail || {}, d.game))[d.mediaIndex] || {}).kind,
      activeClass: (active && active.className) || '',
      playFocused: !!(active && active.classList && active.classList.contains('video-play-btn')),
      imageFocused: !!(active && active.classList && active.classList.contains('detail-media-image')),
      playCalls: window.__v202PlayCalls || 0,
      paused: video ? video.paused : null,
      playButtonVisible: play ? !play.classList.contains('hidden') : null,
      scrollTop: document.getElementById('main').scrollTop
    };
  });
  const startMedia = await mediaState();
  let atImage = startMedia;
  for (let i = 0; i < mediaGame.count && atImage.index !== mediaGame.imageIndex; i += 1) {
    await press(BTN.RB, 110, 320);
    atImage = await mediaState();
  }
  check('RB pages from the video to the first image, focuses the 查看大图 control, and does not auto-play', atImage.index === mediaGame.imageIndex && atImage.kind === 'image' && atImage.imageFocused === true && atImage.playCalls === 0, { startMedia, atImage, imageIndex: mediaGame.imageIndex });
  await press(BTN.A, 110, 400);
  await page.waitForFunction(() => __epicOde.state.modal && __epicOde.state.modal.type === 'lightbox', null, { timeout: 6000 });
  const lightbox = await page.evaluate(() => ({ type: __epicOde.state.modal.type, url: __epicOde.state.modal.url, images: (__epicOde.state.modal.images || []).length }));
  check('pressing A on the focused image opens the lightbox for that image', lightbox.type === 'lightbox' && lightbox.images >= 2 && /^https?:/i.test(lightbox.url || ''), lightbox);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !__epicOde.state.modal, null, { timeout: 6000 });
  await page.waitForTimeout(250);

  let atVideo = await mediaState();
  for (let i = 0; i < mediaGame.count && atVideo.index !== mediaGame.videoIndex; i += 1) {
    await press(BTN.LB, 110, 320);
    atVideo = await mediaState();
  }
  check('LB pages back to the video, focuses the play button, and keeps playback paused until A is pressed', atVideo.index === mediaGame.videoIndex && atVideo.kind === 'video' && atVideo.playFocused === true && atVideo.playCalls === 0 && atVideo.paused === true && atVideo.playButtonVisible === true, { atVideo, videoIndex: mediaGame.videoIndex });
  await press(BTN.A, 110, 500);
  await page.waitForFunction(() => (window.__v202PlayCalls || 0) >= 1, null, { timeout: 6000 });
  const played = await mediaState();
  check('pressing A on the focused play button starts the video (play button hides)', played.playCalls >= 1 && played.playButtonVisible === false, played);
  await page.evaluate(() => { const proto = HTMLMediaElement.prototype; if (proto.__v202OrigPlay) { proto.play = proto.__v202OrigPlay; delete proto.__v202OrigPlay; } });

  const errorList = errors.slice(0, 5);
  check('no page/console errors during the v2.0.2 feature checks', errors.length === 0, errorList);

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'v202-features-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('V2.0.2 FEATURE REGRESSION PASSED');
  try { await Promise.race([app.evaluate(({ app: a }) => { setTimeout(() => a.exit(0), 50); }), wait(1500)]); } catch (e) { /* target closed */ }
  await wait(600);
  process.exit(0);
}
main().catch((err) => {
  try { const exeDir = path.dirname(exe); for (const f of ['v202-fake-setup.exe', 'v202-feed-patch.json', 'v202-feed-minor.json']) { try { fs.rmSync(path.join('E:/GameTools', f), { force: true }); } catch (e) { /* ignore */ } } try { fs.rmSync(path.join(exeDir, 'update-config.json'), { force: true }); } catch (e) { /* ignore */ } } catch (e) { /* ignore */ }
  console.error('V2.0.2 FEATURE REGRESSION FAILED:', err && err.stack ? err.stack : err);
  process.exit(1);
});
