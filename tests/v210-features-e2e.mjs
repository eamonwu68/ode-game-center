#!/usr/bin/env node
/**
 * v2.1.0 regression (Windows, isolated ODE runtime/profile):
 *  1. Fullscreen detail media box adapts to the window: the stage keeps 16:9 at
 *     the full inner width of the frame (no 520px height cap that used to leave
 *     a large blank strip to the right), and the frame/thumbnails/navigation
 *     controls scale up with the fullscreen layout.
 *  2. Borderless fullscreen ODE releases its topmost flag while unfocused and
 *     right before launching a local game, so a launcher/game opened by ODE is
 *     no longer hidden behind the ODE window. Bringing ODE back to focus
 *     restores the fullscreen topmost state.
 *
 * Uses a temporary copy of the isolated dev profile and a temporary cmd.exe
 * copy (V210Probe.exe) as the fake game. Never targets the real ODE profile.
 *
 * Defaults: ODE_RUNTIME_EXE=E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe,
 *           ODE_TEST_USERDATA=E:/GameTools/epic-ode-dev/userdata.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const { _electron: electron } = require(process.env.PLAYWRIGHT_CORE || path.join(ROOT, '..', 'moondeck', 'node_modules', 'playwright-core'));
const exe = process.env.ODE_RUNTIME_EXE || 'E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe';
const userData = process.env.ODE_TEST_USERDATA || 'E:/GameTools/epic-ode-dev/userdata';
const tempProfile = 'E:/GameTools/v210-userdata';
const fixtureDir = 'E:/GameTools/v210-fixture';
const fixtureName = 'V210Probe.exe';
const fixtureExe = fixtureDir + '/' + fixtureName;
const results = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function check(name, pass, extra) {
  results.push({ name, pass: !!pass, extra: extra === undefined ? '' : extra });
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''));
  if (!pass) throw new Error('Check failed: ' + name);
}

function killProbe() {
  try { execFileSync('taskkill', ['/IM', fixtureName, '/F'], { stdio: 'ignore', windowsHide: true }); } catch (e) { /* not running */ }
}

function probeRunning() {
  try {
    const out = String(execFileSync('tasklist', ['/FI', 'IMAGENAME eq ' + fixtureName, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true }));
    return out.toLowerCase().indexOf(fixtureName.toLowerCase()) >= 0;
  } catch (e) { return false; }
}

async function main() {
  if (/Roaming[\\/]+ODE 多功能助手/i.test(userData)) throw new Error('Refusing to run against the real ODE profile');
  if (/Roaming[\\/]+ODE Game Center/i.test(userData)) throw new Error('Refusing to run against an installed ODE Game Center profile');
  if (!fs.existsSync(exe)) throw new Error('ODE test executable not found: ' + exe);
  const env = Object.assign({}, process.env);
  delete env.ELECTRON_RUN_AS_NODE;

  killProbe();
  fs.rmSync(tempProfile, { recursive: true, force: true });
  fs.rmSync(fixtureDir, { recursive: true, force: true });
  fs.mkdirSync(tempProfile, { recursive: true });
  fs.mkdirSync(fixtureDir, { recursive: true });
  for (const name of ['ODE.db', 'config.json', 'epic-ode-ui.json', 'epic-ode-playtime.json', 'epic-ode-reviews.json', 'epic-ode-game-prefs.json', 'epic-ode-update.json']) {
    const src = path.join(userData, name);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(tempProfile, name));
  }
  fs.copyFileSync(path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'cmd.exe'), fixtureExe);

  let app = null;
  let page = null;
  let localId = '';
  let sessionErrors = [];
  try {
    app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + tempProfile], env, timeout: 30000 });
    page = await app.firstWindow({ timeout: 30000 });
    sessionErrors = [];
    page.on('pageerror', (e) => sessionErrors.push('PAGE ' + (e.stack || e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) sessionErrors.push('CONSOLE ' + m.text()); });
    await page.waitForFunction(() => window.__epicOde && __epicOde.state.booted && __epicOde.state.libraryLoaded, null, { timeout: 30000 });
    await page.waitForTimeout(600);

    /* Add one fake local game to the TEMP profile only. */
    localId = await page.evaluate(({ fixtureDirWin, fixtureName }) => new Promise((resolve, reject) => {
      const nodePath = require('path');
      const sqlite3 = remote.require('sqlite3');
      const db = new sqlite3.Database(nodePath.join(remote.app.getPath('userData'), 'ODE.db'), (err) => {
        if (err) { reject(err); return; }
        db.run('INSERT INTO localStore (taskname, installpath, title, createtime, openPath, driverPath, iconPath, ShortcutKeyPath) VALUES (?,?,?,?,?,?,?,?)',
          ['V210Probe', fixtureDirWin, 'V210 串流测试', String(Date.now()), fixtureName, '', '', ''],
          function (runErr) {
            if (runErr) { db.close(); reject(runErr); return; }
            db.get("SELECT id FROM localStore WHERE taskname = 'V210Probe' ORDER BY id DESC LIMIT 1", (getErr, row) => {
              if (getErr) { db.close(); reject(getErr); return; }
              const id = row ? String(row.id) : '';
              db.close(() => resolve(id));
            });
          });
      });
    }), { fixtureDirWin: fixtureDir.replace(/\//g, '\\'), fixtureName });
    await page.waitForTimeout(500);
    await page.evaluate(() => window.__epicOde.refreshAppStore());
    await page.waitForFunction((id) => window.__epicOde && __epicOde.state.library.items.some((it) => String(it.id) === String(id)), localId, { timeout: 15000 });
    await page.waitForTimeout(600);

    /* ---------- 1. open an online detail with media ---------- */
    await page.evaluate(() => __epicOde.navigate('/browse'));
    await page.waitForFunction(() => __epicOde.state.view === 'browse' && !__epicOde.state.browse.loading && __epicOde.state.browse.list.length > 0, null, { timeout: 25000 });
    const ids = await page.evaluate(() => __epicOde.state.browse.list.slice(0, 16).map((g) => String(g.id)));
    let detailId = '';
    let mediaCount = 0;
    for (const id of ids.concat(['155542'])) {
      await page.evaluate((gid) => __epicOde.openGameById(gid), id);
      try {
        await page.waitForFunction((gid) => {
          const d = __epicOde.state.detail;
          if (!(__epicOde.state.view === 'detail' && d.mode === 'online' && String(d.id) === String(gid) && !d.loading && document.querySelector('.detail-media-frame'))) return false;
          const items = detailMediaItems(detailVideoItems(d.detail || {}, d.game), detailGallery(d.detail || {}, d.game));
          return items.length >= 2 && items.some((it) => it.kind === 'image');
        }, id, { timeout: 15000 });
      } catch (e) { continue; }
      const info = await page.evaluate(() => {
        const d = __epicOde.state.detail;
        const items = detailMediaItems(detailVideoItems(d.detail || {}, d.game), detailGallery(d.detail || {}, d.game));
        return { id: String(d.id), count: items.length, title: (document.querySelector('.detail-titles h1') || {}).innerText || '' };
      });
      detailId = info.id; mediaCount = info.count;
      if (mediaCount >= 2) break;
    }
    check('opened an online detail with media items for the fullscreen media check', !!detailId && mediaCount >= 2, { detailId, mediaCount });

    /* Pick a 16:9 screenshot when the gallery has one so the rendered content can be checked too. */
    const imageIndexes = await page.evaluate(() => {
      const d = __epicOde.state.detail;
      const items = detailMediaItems(detailVideoItems(d.detail || {}, d.game), detailGallery(d.detail || {}, d.game));
      return items.map((it, i) => it.kind === 'image' ? i : -1).filter((i) => i >= 0);
    });
    let chosenIndex = -1;
    let chosenRatio = 0;
    for (const idx of imageIndexes.slice(0, 6)) {
      await page.evaluate((i) => __epicOde.selectDetailMedia(i), idx);
      try {
        await page.waitForFunction((i) => {
          if (__epicOde.state.detail.mediaIndex !== i) return false;
          const im = document.querySelector('.detail-media-stage .detail-media-image img');
          return !!(im && im.complete && im.naturalWidth > 0);
        }, idx, { timeout: 12000 });
      } catch (e) { continue; }
      const ratio = await page.evaluate(() => {
        const im = document.querySelector('.detail-media-stage .detail-media-image img');
        return im && im.naturalWidth ? im.naturalWidth / im.naturalHeight : 0;
      });
      if (!chosenIndex || Math.abs(ratio - 16 / 9) < Math.abs(chosenRatio - 16 / 9)) { chosenIndex = idx + 1; chosenRatio = ratio; }
      if (Math.abs(ratio - 16 / 9) < 0.05) { chosenIndex = idx + 1; chosenRatio = ratio; break; }
    }
    check('selected an image media item that loads in the stage', chosenIndex > 0 && chosenRatio > 0, { chosenIndex: chosenIndex - 1, ratio: chosenRatio });

    const readMetrics = () => page.evaluate(() => {
      const frame = document.querySelector('.detail-media-frame');
      const stage = document.querySelector('.detail-media-stage');
      const thumbs = document.querySelector('.detail-media-thumbs');
      const thumb = thumbs ? thumbs.querySelector('.detail-media-thumb') : null;
      const nav = stage ? stage.querySelector('.detail-media-nav') : null;
      const img = stage ? stage.querySelector('.detail-media-image img') : null;
      const fr = frame.getBoundingClientRect();
      const sr = stage.getBoundingClientRect();
      const tr = thumb ? thumb.getBoundingClientRect() : null;
      const nr = nav ? nav.getBoundingClientRect() : null;
      const ir = img ? img.getBoundingClientRect() : null;
      const fcs = getComputedStyle(frame);
      const padL = parseFloat(fcs.paddingLeft) || 0;
      const padR = parseFloat(fcs.paddingRight) || 0;
      const borL = parseFloat(fcs.borderLeftWidth) || 0;
      const borR = parseFloat(fcs.borderRightWidth) || 0;
      const frameInner = { left: fr.left + borL + padL, right: fr.right - borR - padR, width: fr.width - borL - borR - padL - padR };
      let contentGap = null;
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const scale = Math.min(ir.width / img.naturalWidth, ir.height / img.naturalHeight);
        const renderedW = img.naturalWidth * scale;
        contentGap = Math.max(0, (ir.width - renderedW) / 2);
      }
      return {
        viewport: [innerWidth, innerHeight],
        full: !!__epicOde.state.windowFullScreen,
        frame: { left: fr.left, right: fr.right, width: fr.width, height: fr.height, padding: padL + padR, inner: frameInner },
        stage: { left: sr.left, right: sr.right, width: sr.width, height: sr.height, ratio: sr.width / sr.height },
        thumb: tr ? { width: tr.width, height: tr.height } : null,
        nav: nr ? { width: nr.width, height: nr.height } : null,
        img: img ? { rect: { left: ir.left, top: ir.top, width: ir.width, height: ir.height }, natural: [img.naturalWidth, img.naturalHeight], objectFit: getComputedStyle(img).objectFit, gapEachSide: contentGap } : null
      };
    });

    const windowed = await readMetrics();
    const ratioErrorWin = Math.abs(windowed.stage.ratio - 16 / 9);
    check('windowed media stage keeps 16:9 at the frame inner width', windowed.full === false && ratioErrorWin < 0.02 && Math.abs(windowed.stage.width - windowed.frame.inner.width) <= 1.5 && Math.abs(windowed.stage.left - windowed.frame.inner.left) <= 1.5, windowed);

    /* ---------- 2. enter fullscreen and verify the media box scales ---------- */
    await page.evaluate(() => document.getElementById('win-full-btn').click());
    await page.waitForFunction(() => __epicOde.state.windowFullScreen === true, null, { timeout: 6000 });
    await page.waitForTimeout(700);
    const getWin = () => app.evaluate(({ BrowserWindow, screen }) => {
      const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && String(x.getTitle()).includes('ODE')) || BrowserWindow.getAllWindows()[0];
      const b = w.getBounds();
      const d = screen.getDisplayMatching(b);
      return { bounds: b, display: d.bounds, workArea: d.workArea, top: w.isAlwaysOnTop(), focused: w.isFocused(), visible: w.isVisible() };
    });
    const winFull = await getWin();
    const full = await readMetrics();
    const ratioError = Math.abs(full.stage.ratio - 16 / 9);
    check('fullscreen media stage fills the frame inner width at 16:9 (no 520px height cap / right-side gap), scaling up with the window',
      full.full === true && ratioError < 0.02 && Math.abs(full.stage.width - full.frame.inner.width) <= 1.5 &&
      Math.abs(full.stage.left - full.frame.inner.left) <= 1.5 && Math.abs(full.stage.right - full.frame.inner.right) <= 1.5 &&
      full.stage.height > windowed.stage.height + 80 && full.stage.height > 520,
      { windowed: windowed.stage, fullscreen: full.stage, frameInner: full.frame.inner, inner: full.viewport, ratioError });
    check('fullscreen media frame, thumbnails and navigation controls scale up with the larger stage',
      !!full.thumb && !!windowed.thumb && full.thumb.width > windowed.thumb.width + 20 && full.thumb.height > windowed.thumb.height + 10 &&
      !!full.nav && !!windowed.nav && full.nav.width > windowed.nav.width + 4,
      { windowedThumb: windowed.thumb, fullThumb: full.thumb, windowedNav: windowed.nav, fullNav: full.nav });
    const imgFills = full.img && Math.abs(full.img.rect.width - full.stage.width) <= 1.5 && Math.abs(full.img.rect.height - full.stage.height) <= 1.5;
    const imageRatioOk = full.img && full.img.natural[0] > 0 && Math.abs(full.img.natural[0] / full.img.natural[1] - 16 / 9) < 0.06;
    check('the 16:9 screenshot fills the fullscreen stage edge-to-edge (no large blank strip on the right)',
      !!imgFills && imageRatioOk && full.img.objectFit === 'contain' && full.img.gapEachSide !== null && full.img.gapEachSide <= 2,
      { image: full.img, stage: full.stage });
    await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v210-fullscreen-media.png') });

    /* ---------- 3. fullscreen launch / topmost hand-off ---------- */
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && String(x.getTitle()).includes('ODE')) || BrowserWindow.getAllWindows()[0];
      w.focus();
    });
    await page.waitForTimeout(400);
    const beforeLaunch = await getWin();
    check('fullscreen ODE is topmost while it owns focus', beforeLaunch.top === true && beforeLaunch.focused === true &&
      beforeLaunch.bounds.width === beforeLaunch.display.width && beforeLaunch.bounds.height === beforeLaunch.display.height,
      beforeLaunch);

    await page.evaluate((id) => __epicOde.launchLocal(id), localId);
    let started = false;
    for (let i = 0; i < 30 && !started; i += 1) { await wait(150); started = probeRunning(); }
    await page.waitForTimeout(250);
    const afterLaunch = await getWin();
    const fullAfterLaunch = await page.evaluate(() => ({ full: __epicOde.state.windowFullScreen, view: __epicOde.state.view }));
    check('launching a local game from fullscreen releases ODE topmost so the game launcher/window is not hidden behind ODE, and the game process starts',
      started === true && afterLaunch.top === false && fullAfterLaunch.full === true &&
      afterLaunch.bounds.width === afterLaunch.display.width && afterLaunch.bounds.height === afterLaunch.display.height,
      { started, afterLaunch, fullAfterLaunch });

    /* In real use the launcher/game takes foreground focus; simulate that hand-off
       and verify the blur handler keeps ODE non-topmost while fullscreen. */
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && String(x.getTitle()).includes('ODE')) || BrowserWindow.getAllWindows()[0];
      w.blur();
    });
    let blurred = false;
    for (let i = 0; i < 20 && !blurred; i += 1) { await wait(150); const s = await getWin(); blurred = s.top === false && s.focused === false; }
    const afterBlur = await getWin();
    check('losing focus while fullscreen drops ODE topmost (a foreground launcher/game window can cover it)', blurred && afterBlur.top === false, afterBlur);

    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && String(x.getTitle()).includes('ODE')) || BrowserWindow.getAllWindows()[0];
      w.focus();
    });
    let restored = false;
    for (let i = 0; i < 20 && !restored; i += 1) { await wait(150); const s = await getWin(); restored = s.top === true && s.focused === true; }
    const afterRefocus = await getWin();
    const fullAfterRefocus = await page.evaluate(() => !!__epicOde.state.windowFullScreen);
    check('focusing fullscreen ODE again restores its topmost flag while it stays fullscreen', restored && afterRefocus.top === true && afterRefocus.focused === true && fullAfterRefocus === true, { afterRefocus, fullAfterRefocus });

    check('no page/console errors during the v2.1.0 feature checks', sessionErrors.length === 0, sessionErrors.slice(0, 5));

    fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'verification', 'v210-features-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
    console.log('V2.1.0 FEATURE REGRESSION PASSED');
  } finally {
    killProbe();
    try {
      if (app) await Promise.race([app.evaluate(({ app: a }) => { setTimeout(() => a.exit(0), 50); }), wait(2000)]);
    } catch (e) { /* target closed */ }
    await wait(700);
    for (let i = 0; i < 10; i += 1) {
      try { fs.rmSync(tempProfile, { recursive: true, force: true }); fs.rmSync(fixtureDir, { recursive: true, force: true }); break; } catch (e) { await wait(300); }
    }
  }
  process.exit(0);
}
main().catch((err) => {
  console.error('V2.1.0 FEATURE REGRESSION FAILED:', err && err.stack ? err.stack : err);
  process.exit(1);
});
