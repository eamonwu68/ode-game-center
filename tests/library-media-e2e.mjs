#!/usr/bin/env node
/**
 * v1.2 regression: high-resolution library artwork, collectible library markup,
 * inline Store pagination (no jump-to-top), original ODE detail media + Steam/official links,
 * and HLS trailer playback.
 * Usage: ODE_RUNTIME_EXE=... ODE_TEST_USERDATA=... node tests/library-media-e2e.mjs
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
  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE ' + (e.stack || e)));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  await page.context().addInitScript(`(${MOCK.toString()})();`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library', null, { timeout: 15000 });
  await page.waitForFunction(() => {
    const s = __epicOde.state, items = s.library.items;
    return items.length > 0 && items.every(i => Object.prototype.hasOwnProperty.call(s.localMatches, String(i.id)) && s.localMatches[String(i.id)] !== undefined);
  }, null, { timeout: 30000 });
  await page.waitForTimeout(700);

  const art = await page.evaluate(() => {
    const s = __epicOde.state;
    return {
      items: s.library.items.map(i => {
        const m = s.localMatches[String(i.id)];
        const card = Array.from(document.querySelectorAll('.lib-card')).find(c => c.getAttribute('data-local-id') === String(i.id));
        return { id: i.id, title: titleParts(i.title).main, matched: !!m, matchTitle: m ? m.post_title : null, expected: m ? gameVisual(m) : imageUrl(i.iconPath), actual: card && card.querySelector('.lib-art') ? card.querySelector('.lib-art').getAttribute('src') : null, hasSerial: !!(card && card.querySelector('.lib-serial')) };
      }),
      heading: document.querySelector('.library-head h1').textContent.replace(/\s+/g, ' ').trim(),
      cardStyle: getComputedStyle(document.querySelector('.lib-card')).borderRadius,
      heroArt: document.querySelector('.lib-hero-art img') ? document.querySelector('.lib-hero-art img').getAttribute('src') : null,
      hasAnySerial: document.querySelectorAll('.lib-serial, .lib-hero-no').length > 0,
      heroNo: document.querySelector('.lib-hero-no') ? document.querySelector('.lib-hero-no').textContent : null
    };
  });
  check('all local games are matched to ODE online catalog entries', art.items.every(x => x.matched) && art.items.length >= 9, { count: art.items.length, matched: art.items.filter(x => x.matched).length });
  check('library cards use exactly the Store high-resolution thumbnail for every matched game', art.items.every(x => x.actual === x.expected) && art.items.every(x => /^https?:/.test(x.actual || '')), art.items.slice(0, 2));
  check('library hero also uses the Store high-resolution artwork', art.items.some(x => x.actual === art.heroArt) && art.heroArt, { heroArt: art.heroArt });
  check('library is titled 本地游戏 with a collectible card wall but no No. collection numbers', /本地游戏/.test(art.heading) && !/游戏收藏|No\./.test(art.heading) && art.items.every(x => !x.hasSerial) && art.hasAnySerial === false && parseFloat(art.cardStyle) >= 16, { heading: art.heading, cardStyle: art.cardStyle, hasAnySerial: art.hasAnySerial });

  await page.evaluate(() => __mockPad.connect()); await page.waitForTimeout(700);
  const press = async (i, ms, rest) => {
    await page.evaluate(i => __mockPad.setButton(i, true), i); await page.waitForTimeout(ms || 85);
    await page.evaluate(i => __mockPad.setButton(i, false), i); await page.waitForTimeout(rest || 125);
  };
  await press(4); // LB library -> Store
  await page.waitForFunction(() => __epicOde.state.view === 'store' && !!document.querySelector('.genre-tile.gp-focused'), null, { timeout: 12000 });
  await page.waitForFunction(() => __epicOde.state.home && __epicOde.state.home.list.length >= 24, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  const storeStart = await page.evaluate(() => ({ list: __epicOde.state.home.list.length, total: __epicOde.state.homeTotal, page: __epicOde.state.homePage, openAll: document.querySelectorAll('[data-action="open-all"]').length, viewAllText: document.body.innerText.includes('查看全部') }));
  check('Store bottom has no "查看全部" jump button', storeStart.openAll === 0 && storeStart.viewAllText === false, storeStart);

  await page.evaluate(() => { const m = document.getElementById('main'); m.scrollTop = m.scrollHeight; });
  await page.waitForFunction(n => __epicOde.state.home.list.length > n, storeStart.list, { timeout: 20000 });
  await page.waitForTimeout(350);
  const after1 = await page.evaluate(() => ({ list: __epicOde.state.home.list.length, page: __epicOde.state.homePage, scrollTop: document.getElementById('main').scrollTop, view: __epicOde.state.view, hash: location.hash, firstCard: document.querySelector('.game-card-title').textContent, cards: document.querySelectorAll('#home-games .game-card').length }));
  check('scrolling to Store bottom loads the next page inline (stays on Store, no navigation)', after1.view === 'store' && after1.hash === '#/store' && after1.list > storeStart.list && after1.list <= 48 && after1.page === 2 && after1.cards === after1.list && after1.firstCard, after1);
  check('inline pagination keeps the scroll position (no jump to top), even with controller focus saved', after1.scrollTop > 500, { scrollTop: after1.scrollTop });
  await page.evaluate(() => { const m = document.getElementById('main'); m.scrollTop = m.scrollHeight; });
  await page.waitForFunction(n => __epicOde.state.home.list.length > n, after1.list, { timeout: 20000 });
  await page.waitForTimeout(350);
  const after2 = await page.evaluate(() => ({ list: __epicOde.state.home.list.length, page: __epicOde.state.homePage, scrollTop: document.getElementById('main').scrollTop, view: __epicOde.state.view, hash: location.hash, cards: document.querySelectorAll('#home-games .game-card').length }));
  check('continuing to scroll appends more pages without duplicate cards or jumping', after2.view === 'store' && after2.hash === '#/store' && after2.list > after1.list && after2.list <= 72 && after2.page === 3 && after2.cards === after2.list && after2.scrollTop > after1.scrollTop, after2);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v12-store-infinite.png') });

  // ODE detail for Lumberjack's Routine: trailer + full screenshot carousel + Steam link
  await page.evaluate(() => __epicOde.navigate('/game/151833'));
  await page.waitForFunction(() => __epicOde.state.view === 'detail' && !__epicOde.state.detail.loading && __epicOde.state.detail.mode === 'online' && !!document.querySelector('.detail-video'), null, { timeout: 20000 });
  await page.waitForTimeout(700);
  const media = await page.evaluate(() => {
    const videos = Array.from(document.querySelectorAll('.detail-video')).map(v => ({ hls: v.getAttribute('data-hls-src'), poster: v.getAttribute('poster'), src: v.getAttribute('src') }));
    const links = Array.from(document.querySelectorAll('.detail-link-btn')).map(b => ({ text: b.innerText.trim(), url: b.getAttribute('data-url') }));
    return { videos, images: document.querySelectorAll('.media-image').length, carousel: (__epicOde.state.detail.detail.carousel || []).length, links };
  });
  check('game detail embeds original ODE trailer metadata (HLS + poster)', media.videos.length >= 1 && /\.m3u8/.test(media.videos[0].hls || '') && /^https?:/.test(media.videos[0].poster || ''), media.videos[0]);
  check('game detail shows every original ODE carousel screenshot', media.carousel > 0 && media.images === media.carousel && media.images >= 4, { images: media.images, carousel: media.carousel });
  check('game detail exposes the ODE official/Steam link as a button', media.links.some(l => l.text === 'Steam' && /steampowered\.com\/app\/4695000/.test(l.url || '')), media.links);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v12-detail-hero.png') });
  await page.evaluate(() => { const el = document.querySelector('.media-section'); if (el) el.scrollIntoView({ block: 'start' }); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v12-detail-media.png') });

  const external = await page.evaluate(() => {
    try {
      const r = require('electron').remote; window.__openedUrls = [];
      r.shell.openExternal = function (u) { window.__openedUrls.push(u); return Promise.resolve(); };
      const b = document.querySelector('.detail-link-btn'); if (b) b.click();
      return { opened: window.__openedUrls.slice(), err: null };
    } catch (e) { return { opened: [], err: String(e) }; }
  });
  check('clicking the detail link sends the validated URL to the system browser', external.opened.length === 1 && /^https:\/\/store\.steampowered\.com\/app\/4695000\//.test(external.opened[0] || ''), external);

  const play = await page.evaluate(async () => {
    const video = document.querySelector('.detail-video');
    const btn = document.querySelector('.video-play-btn');
    if (!video || !btn) return { error: 'missing video or play button' };
    video.muted = true;
    btn.click();
    const t0 = Date.now();
    while (Date.now() - t0 < 20000) {
      await new Promise(r => setTimeout(r, 350));
      if (video.readyState >= 1 && !video.paused) break;
    }
    return { hlsLoaded: !!window.Hls, hlsSupported: !!(window.Hls && Hls.isSupported()), readyState: video.readyState, duration: video.duration, paused: video.paused, overlayHidden: btn.classList.contains('hidden'), error: video.error ? video.error.message : null };
  });
  check('ODE HLS trailer actually loads and plays in the detail page', play.hlsLoaded && play.hlsSupported && play.readyState >= 1 && play.paused === false && play.duration > 0 && play.overlayHidden, play);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v12-detail-video.png') });
  check('no page/console errors during high-res art, pagination, media and link checks', errors.length === 0, errors.slice(0, 3));

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'library-media-v1.2-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('LIBRARY/MEDIA REGRESSION PASSED');
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' }));
  await new Promise(r => setTimeout(r, 1500));
  process.exit(0);
}
main().catch(err => { console.error('LIBRARY/MEDIA REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
