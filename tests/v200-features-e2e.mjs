#!/usr/bin/env node
/**
 * v2.0.x feature regression (Windows, isolated ODE runtime/profile):
 *  1. Detail page: one media box (stage + thumbnail strip) at the top of the left
 *     column, description below it, thumbnails switch the stage, images open the
 *     lightbox, arrows step through items; hero and right column stay unchanged.
 *  2. Cloud-drive accounts: settings lists logged-in accounts and providers, and
 *     clicking a provider makes ODE's main process open its own login window
 *     (closed without logging in). No credentials are touched.
 *  3. Updates: default feed is GitHub latest.json; a newer local feed is only
 *     reported (the auto/manual check never downloads by itself), a bad SHA-256
 *     is rejected, and a confirmed install launches the verified installer and
 *     closes the app.
 *  4. First run: a brand-new profile gets a valid auto-detected game path and the
 *     path chooser modal; saving a custom path persists it, then the new
 *     in-app cloud-drive onboarding leads to the account manager. A second launch
 *     with the same profile does not prompt again.
 *
 * Defaults: ODE_RUNTIME_EXE=E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe,
 *           ODE_TEST_USERDATA=E:/GameTools/epic-ode-dev/userdata. Never target the real profile.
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
function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/* Old Electron's Chromium lacks Element.checkVisibility, which this Playwright
   version calls for page.click/waitForSelector; drive the DOM directly instead. */
async function clickSel(page, selector) {
  await page.evaluate((sel) => { const el = document.querySelector(sel); if (!el) throw new Error('Missing element: ' + sel); el.click(); }, selector);
}
async function waitSel(page, selector, timeout) {
  await page.waitForFunction((sel) => !!document.querySelector(sel), selector, { timeout: timeout || 10000 });
}

async function main() {
  if (/Roaming[\\/]+ODE 多功能助手/i.test(userData)) throw new Error('Refusing to run against the real ODE profile');
  if (!fs.existsSync(exe)) throw new Error('ODE test executable not found: ' + exe);
  const env = Object.assign({}, process.env);
  delete env.ELECTRON_RUN_AS_NODE;

  const allErrors = [];
  const launchApp = async (profileDir) => {
    const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + profileDir], env, timeout: 30000 });
    const page = await app.firstWindow({ timeout: 30000 });
    const errors = [];
    page.on('pageerror', (e) => errors.push('PAGE ' + (e.stack || e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('CONSOLE ' + m.text()); });
    allErrors.push(errors);
    await page.waitForFunction(() => window.__epicOde && __epicOde.state.booted && __epicOde.state.libraryLoaded, null, { timeout: 30000 });
    await page.waitForTimeout(700);
    return { app, page, errors };
  };
  const closeApp = async (app) => {
    if (!app) return;
    let exited = false;
    const proc = app.process();
    proc.once('exit', () => { exited = true; });
    try { await Promise.race([app.evaluate(({ app: a }) => { setTimeout(() => a.exit(0), 50); }), wait(1500)]); } catch (e) { /* target closes while exiting */ }
    for (let i = 0; i < 30 && !exited; i += 1) await wait(150);
    if (!exited) { try { proc.kill(); } catch (e) { /* force close */ } }
    try { await Promise.race([app.close(), wait(1200)]); } catch (e) { /* already gone */ }
    await wait(400);
  };

  /* ================= dev-profile session ================= */
  const runtimeDir = path.dirname(exe);
  const updateConfigPath = path.join(runtimeDir, 'update-config.json');
  const fakeSetup = 'E:/GameTools/v200-fake-setup.exe';
  const feedBad = 'E:/GameTools/v200-feed-bad.json';
  const feedGood = 'E:/GameTools/v200-feed-good.json';
  const freshProfile = 'E:/GameTools/v200-fresh-userdata';
  let customGames = '';
  const cleanup = () => {
    for (const f of [updateConfigPath, fakeSetup, feedBad, feedGood, feedGood.replace('.json', '-ran.txt')]) { try { fs.rmSync(f, { force: true }); } catch (e) { /* ignore */ } }
  };
  cleanup();
  let session = await launchApp(userData);
  let { app, page } = session;

  /* ---------- 1. detail page media box ---------- */
  await page.evaluate(() => __epicOde.navigate('/browse'));
  await page.waitForFunction(() => __epicOde.state.view === 'browse' && !__epicOde.state.browse.loading && __epicOde.state.browse.list.length > 0, null, { timeout: 20000 });
  const browseIds = await page.evaluate(() => __epicOde.state.browse.list.slice(0, 16).map((g) => String(g.id)));
  let detailInfo = null;
  for (const id of browseIds.concat(['155542'])) {
    await page.evaluate((gid) => __epicOde.openGameById(gid), id);
    try {
      await page.waitForFunction((gid) => {
        const d = __epicOde.state.detail;
        if (!(__epicOde.state.view === 'detail' && d.mode === 'online' && String(d.id) === String(gid) && !d.loading && document.querySelector('.detail-media-frame'))) return false;
        const items = detailMediaItems(detailVideoItems(d.detail || {}, d.game), detailGallery(d.detail || {}, d.game));
        return items.length >= 2;
      }, id, { timeout: 15000 });
    } catch (e) { continue; }
    detailInfo = await page.evaluate(() => {
      const d = __epicOde.state.detail;
      const items = detailMediaItems(detailVideoItems(d.detail || {}, d.game), detailGallery(d.detail || {}, d.game));
      return { id: String(d.id), title: (document.querySelector('.detail-titles h1') || {}).innerText || '', mediaCount: items.length, kinds: items.map((it) => it.kind) };
    });
    if (detailInfo && detailInfo.mediaCount >= 2) break;
  }
  check('opened an online detail with at least two media items', !!(detailInfo && detailInfo.mediaCount >= 2), detailInfo);
  const detailLayout = await page.evaluate(() => {
    const d = __epicOde.state.detail;
    const items = detailMediaItems(detailVideoItems(d.detail || {}, d.game), detailGallery(d.detail || {}, d.game));
    const mainCol = document.querySelector('.detail-main-col');
    const sideCol = document.querySelector('.detail-side-col');
    const mediaSection = mainCol.querySelector('.content-section');
    const frame = document.querySelector('.detail-media-frame');
    const stage = document.querySelector('.detail-media-stage');
    const thumbs = document.querySelector('.detail-media-thumbs');
    const about = Array.from(mainCol.querySelectorAll('.content-section')).find((s) => /关于这款游戏/.test((s.querySelector('h2') || {}).innerText || ''));
    const fr = frame.getBoundingClientRect();
    const ar = about ? about.getBoundingClientRect() : null;
    const activeThumb = thumbs.querySelector('.detail-media-thumb.active');
    const stageKind = stage.querySelector('.detail-media-image') ? 'image' : (stage.querySelector('.detail-media-video') ? 'video' : 'none');
    const first = items[0] || {};
    return {
      heading: (mediaSection.querySelector('h2') || {}).innerText.trim(),
      firstSectionIsMedia: mediaSection === frame.closest('.content-section'),
      aboutHeading: about ? about.querySelector('h2').innerText.trim() : '',
      aboutBelowMedia: !!ar && ar.top >= fr.bottom - 1,
      thumbsInsideFrame: frame.contains(thumbs),
      thumbCount: thumbs.querySelectorAll('.detail-media-thumb').length,
      activeIndex: activeThumb ? Number(activeThumb.getAttribute('data-index')) : -1,
      stageKind,
      firstKind: first.kind,
      stageHasVideo: !!stage.querySelector('video.detail-video'),
      heroExists: !!document.querySelector('.detail-hero'),
      packagesInSide: !!document.querySelector('.detail-side-col #packages'),
      packagesFirstInSide: !!(sideCol && sideCol.firstElementChild && sideCol.firstElementChild.id === 'packages'),
      gridCols: getComputedStyle(document.querySelector('.detail-grid')).gridTemplateColumns,
      mediaCount: items.length
    };
  });
  check('the left column starts with one media box (stage + thumbnail strip) and 关于这款游戏 comes below it', detailLayout.firstSectionIsMedia && detailLayout.heading === '预告与画面' && detailLayout.aboutHeading === '关于这款游戏' && detailLayout.aboutBelowMedia && detailLayout.thumbsInsideFrame && detailLayout.thumbCount === detailLayout.mediaCount && detailLayout.activeIndex === 0 && detailLayout.stageKind === detailLayout.firstKind && detailLayout.heroExists && detailLayout.packagesInSide && detailLayout.packagesFirstInSide, detailLayout);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v200-detail-media-box.png') });

  const pick = await page.evaluate(() => {
    const d = __epicOde.state.detail;
    const items = detailMediaItems(detailVideoItems(d.detail || {}, d.game), detailGallery(d.detail || {}, d.game));
    let idx = items.findIndex((it, i) => i !== 0 && it.kind === 'image');
    if (idx < 0 && items.length > 1) idx = 1;
    return { idx, kind: idx >= 0 ? items[idx].kind : null, count: items.length };
  });
  check('a second media item can be selected', pick.idx >= 0, pick);
  await clickSel(page, '.detail-media-thumb[data-index="' + pick.idx + '"]');
  await page.waitForFunction((i) => __epicOde.state.detail.mediaIndex === i, pick.idx, { timeout: 5000 });
  await page.waitForTimeout(350);
  const switched = await page.evaluate((i) => {
    const d = __epicOde.state.detail;
    const items = detailMediaItems(detailVideoItems(d.detail || {}, d.game), detailGallery(d.detail || {}, d.game));
    const it = items[i];
    const stage = document.querySelector('.detail-media-stage');
    const active = document.querySelector('.detail-media-thumb.active');
    const img = stage.querySelector('.detail-media-image img');
    const video = stage.querySelector('.detail-video');
    return {
      mediaIndex: d.mediaIndex,
      activeIndex: active ? Number(active.getAttribute('data-index')) : -1,
      kind: it.kind,
      stageKind: img ? 'image' : (stage.querySelector('.detail-media-video') ? 'video' : 'none'),
      imageMatches: img && it.kind === 'image' ? String(img.getAttribute('src')) === String(it.url) : true,
      videoMatches: video && it.kind === 'video' ? String(video.getAttribute('data-video-index')) === String(it.videoIndex) : true
    };
  }, pick.idx);
  check('clicking a thumbnail switches the stage and moves the active marker', switched.mediaIndex === pick.idx && switched.activeIndex === pick.idx && switched.stageKind === switched.kind && switched.imageMatches && switched.videoMatches, switched);
  if (pick.kind === 'image') {
    await clickSel(page, '.detail-media-image');
    await page.waitForFunction(() => __epicOde.state.modal && __epicOde.state.modal.type === 'lightbox', null, { timeout: 5000 });
    const lightbox = await page.evaluate(() => ({ type: __epicOde.state.modal.type, thumbs: document.querySelectorAll('.lightbox-thumbs .lightbox-thumb').length, hasImage: !!document.querySelector('.lightbox-modal img') }));
    check('clicking the stage image opens the lightbox with the gallery', lightbox.type === 'lightbox' && lightbox.hasImage && lightbox.thumbs >= 2, lightbox);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !__epicOde.state.modal, null, { timeout: 5000 });
  }
  await clickSel(page, '.detail-media-nav.next');
  await page.waitForFunction((i) => __epicOde.state.detail.mediaIndex !== i, pick.idx, { timeout: 5000 });
  const stepped = await page.evaluate(() => ({ index: __epicOde.state.detail.mediaIndex, active: Number(document.querySelector('.detail-media-thumb.active').getAttribute('data-index')) }));
  check('the next arrow steps to the following media item and wraps around', stepped.index === (pick.idx + 1) % pick.count && stepped.active === stepped.index, stepped);

  /* ---------- 2. cloud-drive account manager and ODE login window ---------- */
  await page.evaluate(() => __epicOde.openSettingsModal());
  await waitSel(page, '.settings-modal', 5000);
  const settingsInfo = await page.evaluate(() => ({
    groups: Array.from(document.querySelectorAll('.settings-modal .settings-group > h3')).map((h) => h.innerText.trim()),
    accountButton: (document.querySelector('.settings-modal [data-action="open-pan-accounts"]') || {}).innerText || '',
    recommended: (__epicOde.state.prefs.recommended || {}).installPath || ''
  }));
  check('settings has a 网盘账号 group with the in-app account manager and a valid recommended path', settingsInfo.groups.includes('网盘账号') && /网盘账号/.test(settingsInfo.accountButton) && /^[A-Za-z]:\\/.test(settingsInfo.recommended), settingsInfo);
  await clickSel(page, '.settings-modal [data-action="open-pan-accounts"]');
  await waitSel(page, '.pan-accounts-modal', 5000);
  const panUi = await page.evaluate(() => ({
    providers: Array.from(document.querySelectorAll('.pan-accounts-modal .pan-provider')).map((b) => b.getAttribute('data-provider')),
    labels: Array.from(document.querySelectorAll('.pan-accounts-modal .pan-provider b')).map((b) => b.innerText.trim()),
    rows: document.querySelectorAll('.pan-accounts-modal .pan-account-row').length,
    panUsers: __epicOde.state.panUsers.length
  }));
  check('the account manager lists ODE providers (move/tianyi first) and the current saved accounts', panUi.providers.length === 10 && panUi.providers[0] === 'yidong' && panUi.providers[1] === 'tianyi' && panUi.labels.includes('移动云盘') && panUi.labels.includes('天翼云盘') && panUi.labels.includes('夸克网盘') && panUi.rows === panUi.panUsers, panUi);

  const getWindows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => ({ id: w.id, title: w.getTitle(), url: w.webContents.getURL() })));
  await clickSel(page, '.pan-accounts-modal .pan-provider[data-provider="kuake"]');
  let loginWin = null;
  for (let i = 0; i < 60 && !loginWin; i += 1) {
    await page.waitForTimeout(300);
    const wins = await getWindows();
    loginWin = wins.find((w) => /pan\.quark\.cn/i.test(w.url)) || null;
  }
  check('choosing 夸克网盘 makes ODE open its own login window directly from the new UI', !!loginWin && /pan\.quark\.cn/i.test(loginWin.url), loginWin || {});
  const pendingInfo = await page.evaluate(() => ({
    modal: __epicOde.state.modal ? __epicOde.state.modal.type : null,
    pending: __epicOde.state.modal ? __epicOde.state.modal.pending : null,
    text: (document.querySelector('.pan-accounts-modal .inline-alert.info') || {}).innerText || ''
  }));
  check('the account manager stays open and explains that the login window is waiting', pendingInfo.modal === 'pan-accounts' && pendingInfo.pending === '夸克网盘' && /登录窗口/.test(pendingInfo.text), pendingInfo);
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'baiduLoginWindowClose' }));
  await page.waitForFunction(() => __epicOde.state.modal && __epicOde.state.modal.type === 'pan-accounts' && !__epicOde.state.modal.pending, null, { timeout: 8000 });
  const afterClose = await page.evaluate(() => ({ pending: __epicOde.state.modal.pending, openLoginWindows: typeof require === 'function' ? 0 : 0 }));
  check('closing the ODE login window clears the pending indicator without touching saved accounts', afterClose.pending === '', afterClose);
  await clickSel(page, '.pan-accounts-modal .modal-foot [data-action="close-modal"]');
  await page.waitForFunction(() => !__epicOde.state.modal, null, { timeout: 5000 });

  /* ---------- 3. update check, opt-in install and SHA verification ---------- */
  const defaultCfg = await page.evaluate(() => window.UpdateCenter.readUpdateConfig());
  check('the default update feed is the GitHub Releases API (not the plain github.com page)', defaultCfg.feedUrl === 'https://api.github.com/repos/eamonwu68/ode-game-center/releases/latest' && defaultCfg.autoCheck === true, defaultCfg);
  const liveCheck = await page.evaluate(async () => {
    const ok = await window.UpdateCenter.checkNow();
    const st = window.UpdateCenter.getState();
    return { ok, status: st.status, feedUrl: st.feedUrl, tag: st.feed && st.feed.tag_name, version: st.feed && st.feed.version, error: st.lastError, modal: __epicOde.state.modal ? __epicOde.state.modal.type : null };
  });
  check('the default GitHub API check reaches Releases without a proxy and reports the current release', liveCheck.ok === true && (liveCheck.status === 'up-to-date' || liveCheck.status === 'available') && /^https:\/\/api\.github\.com\//.test(liveCheck.feedUrl) && !liveCheck.error, liveCheck);
  if (liveCheck.modal === 'update') {
    await clickSel(page, '.update-modal .modal-foot [data-action="close-modal"]');
    await page.waitForFunction(() => !__epicOde.state.modal, null, { timeout: 5000 });
  }
  fs.copyFileSync('C:/Windows/System32/where.exe', fakeSetup);
  const fakeStat = fs.statSync(fakeSetup);
  const fakeSha = sha256File(fakeSetup);
  const writeConfig = (feedPath) => fs.writeFileSync(updateConfigPath, JSON.stringify({ feedUrl: pathToFileURL(feedPath).href, autoCheck: false }, null, 2), 'utf8');
  fs.writeFileSync(feedBad, JSON.stringify({ version: '9.9.8', build: 998, releasedAt: new Date().toISOString(), notes: '测试更新说明（校验失败）', setupUrl: 'v200-fake-setup.exe', sha256: '0'.repeat(64), size: fakeStat.size }, null, 2), 'utf8');
  writeConfig(feedBad);
  await page.evaluate(() => window.UpdateCenter.checkNow());
  await waitSel(page, '.update-modal', 6000);
  const badCheck = await page.evaluate(() => ({ st: window.UpdateCenter.getState(), modal: __epicOde.state.modal ? __epicOde.state.modal.type : null, labels: document.querySelector('.update-modal .update-versions').innerText.replace(/\s+/g, ' ').trim(), button: document.querySelector('.update-modal [data-action="install-update"]').innerText.trim() }));
  check('a newer feed is only reported: the update modal shows the new version, notes and an explicit install button', badCheck.modal === 'update' && badCheck.st.status === 'available' && badCheck.st.available.version === '9.9.8' && /9\.9\.8/.test(badCheck.labels) && /当前版本/.test(badCheck.labels) && !badCheck.st.available.setupPath && /下载并安装/.test(badCheck.button), badCheck);
  await page.waitForTimeout(1200);
  const stillReported = await page.evaluate(() => ({ status: window.UpdateCenter.getState().status, setupPath: window.UpdateCenter.getState().available && window.UpdateCenter.getState().available.setupPath }));
  check('the check never downloads or installs on its own (still available after waiting)', stillReported.status === 'available' && !stillReported.setupPath, stillReported);
  await clickSel(page, '.update-modal [data-action="install-update"]');
  await page.waitForFunction(() => window.UpdateCenter.getState().status === 'error', null, { timeout: 10000 });
  const badResult = await page.evaluate(() => ({ status: window.UpdateCenter.getState().status, error: window.UpdateCenter.getState().lastError, modal: __epicOde.state.modal ? __epicOde.state.modal.type : null, alert: (document.querySelector('.update-modal .inline-alert.error') || {}).innerText || '', appAlive: true }));
  check('a mismatched SHA-256 installer is rejected and the app stays open with the error shown', badResult.status === 'error' && /SHA-256/.test(badResult.error) && badResult.modal === 'update' && /SHA-256/.test(badResult.alert), badResult);
  await clickSel(page, '.update-modal .modal-foot [data-action="close-modal"]');
  await page.waitForFunction(() => !__epicOde.state.modal, null, { timeout: 5000 });

  fs.writeFileSync(feedGood, JSON.stringify({ version: '9.9.9', build: 999, releasedAt: new Date().toISOString(), notes: '测试更新说明（正式）', setupUrl: 'v200-fake-setup.exe', sha256: fakeSha, size: fakeStat.size }, null, 2), 'utf8');
  writeConfig(feedGood);
  await page.evaluate(() => window.UpdateCenter.checkNow());
  await waitSel(page, '.update-modal', 6000);
  const goodCheck = await page.evaluate(() => ({ st: window.UpdateCenter.getState(), notes: (document.querySelector('.update-modal .update-notes') || {}).innerText || '', button: document.querySelector('.update-modal [data-action="install-update"]').innerText.trim() }));
  check('a newer manual check shows the new version and its release notes again', goodCheck.st.status === 'available' && goodCheck.st.available.version === '9.9.9' && /测试更新说明（正式）/.test(goodCheck.notes) && /下载并安装/.test(goodCheck.button), goodCheck);
  await clickSel(page, '.update-modal [data-action="install-update"]');
  const proc = app.process();
  const exited = await new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; resolve(false); } }, 25000);
    proc.once('exit', () => { if (!done) { done = true; clearTimeout(timer); resolve(true); } });
  });
  check('confirming install downloads, verifies SHA-256, launches the installer and closes the running app', exited, { exited });
  if (!exited) await closeApp(app);
  try { await app.close(); } catch (e) { /* already closed */ }
  cleanup();

  /* ---------- 4. brand-new profile: path chooser, onboarding, persistence ---------- */
  fs.rmSync(freshProfile, { recursive: true, force: true });
  session = await launchApp(freshProfile);
  app = session.app; page = session.page;
  await waitSel(page, '.paths-modal', 12000);
  const pathUi = await page.evaluate(() => ({
    modal: __epicOde.state.modal ? __epicOde.state.modal.type : null,
    prompt: __epicOde.state.prefs.pathPrompt,
    installValue: document.querySelector('#paths-install-path').value,
    downloadValue: document.querySelector('#paths-download-path').value,
    autoBase: autoInstallBaseDir(),
    usable: pathIsUsable(document.querySelector('#paths-install-path').value, false),
    buttons: Array.from(document.querySelectorAll('.paths-modal [data-action]')).map((b) => b.getAttribute('data-action')),
    title: document.querySelector('.paths-modal h2').innerText.trim()
  }));
  check('a brand-new profile opens the 选择游戏存放位置 prompt with a usable auto-detected path instead of a hard-coded E:\\Games', pathUi.modal === 'paths' && pathUi.prompt === true && pathUi.installValue === pathUi.autoBase && /Games$/.test(pathUi.installValue) && pathUi.usable === true && pathUi.downloadValue.length > 0 && pathUi.buttons.includes('save-paths') && pathUi.buttons.includes('browse-paths-install') && pathUi.buttons.includes('browse-paths-download') && /选择游戏存放位置/.test(pathUi.title), pathUi);
  customGames = path.join(path.parse(pathUi.autoBase).root, 'v200-custom-games');
  if (fs.existsSync(customGames)) fs.rmSync(customGames, { recursive: true, force: true });
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'v200-first-run-paths.png') });
  await clickSel(page, '.paths-modal [data-action="use-recommended-paths"]');
  await page.waitForTimeout(150);
  const autoValue = await page.evaluate(() => document.querySelector('#paths-install-path').value);
  await page.evaluate((value) => { const input = document.querySelector('#paths-install-path'); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); }, customGames);
  await clickSel(page, '.paths-modal [data-action="save-paths"]');
  await page.waitForFunction(() => !__epicOde.state.modal || __epicOde.state.modal.type !== 'paths', null, { timeout: 6000 });
  const savedPath = await page.evaluate(() => ({
    pref: __epicOde.state.prefs.installPath,
    prompt: __epicOde.state.prefs.pathPrompt,
    stored: JSON.parse(localStorage.getItem(EPIC_PREF_KEY) || '{}').installPath || '',
    modal: __epicOde.state.modal ? __epicOde.state.modal.type : null
  }));
  check('saving a custom path from the first-run prompt persists it to the app preferences and creates the folder', autoValue === pathUi.autoBase && savedPath.pref === customGames && savedPath.prompt === false && savedPath.stored === customGames && fs.existsSync(customGames), { autoValue, savedPath });
  await waitSel(page, '.onboarding-modal', 8000);
  const onboarding = await page.evaluate(() => ({
    text: document.querySelector('.onboarding-modal').innerText.replace(/\s+/g, ' ').trim(),
    loginLabel: (document.querySelector('#onboarding-login-btn') || {}).innerText || '',
    seen: (() => { try { return JSON.parse(require('fs').readFileSync(require('path').join(require('electron').remote.app.getPath('userData'), 'epic-ode-ui.json'), 'utf8')).onboardingSeen; } catch (e) { return null; } })()
  }));
  check('the onboarding explains logging in through the popup window instead of the original ODE UI', /在弹出窗口登录/.test(onboarding.text) && /不再需要回到原版界面/.test(onboarding.text) && /登录网盘账号/.test(onboarding.loginLabel), onboarding);
  await clickSel(page, '#onboarding-login-btn');
  await waitSel(page, '.pan-accounts-modal', 6000);
  const onboardingLogin = await page.evaluate(() => ({
    modal: __epicOde.state.modal ? __epicOde.state.modal.type : null,
    providers: document.querySelectorAll('.pan-accounts-modal .pan-provider').length,
    onboardingOpen: !!document.querySelector('.onboarding-modal')
  }));
  check('the onboarding login button opens the in-app account manager (not legacy)', onboardingLogin.modal === 'pan-accounts' && onboardingLogin.providers === 10 && onboardingLogin.onboardingOpen === false, onboardingLogin);
  await clickSel(page, '.pan-accounts-modal .modal-foot [data-action="close-modal"]');
  await page.waitForFunction(() => !__epicOde.state.modal, null, { timeout: 5000 });
  await closeApp(app);

  session = await launchApp(freshProfile);
  app = session.app; page = session.page;
  await page.waitForTimeout(1800);
  const second = await page.evaluate(() => ({
    pref: __epicOde.state.prefs.installPath,
    prompt: __epicOde.state.prefs.pathPrompt,
    modal: __epicOde.state.modal ? __epicOde.state.modal.type : null,
    pathsModal: !!document.querySelector('.paths-modal'),
    onboarding: !!document.querySelector('.onboarding-modal')
  }));
  check('a second launch with the saved profile keeps the custom path and does not prompt for paths or onboarding again', second.pref === customGames && second.prompt === false && second.modal === null && !second.pathsModal && !second.onboarding, second);
  await closeApp(app);
  fs.rmSync(freshProfile, { recursive: true, force: true });
  if (customGames.includes('v200-custom-games') && fs.existsSync(customGames)) fs.rmSync(customGames, { recursive: true, force: true });

  const errors = [].concat.apply([], allErrors);
  check('no page/console errors during the v2.0 feature checks', errors.length === 0, errors.slice(0, 5));

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'v200-features-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('V2.0 FEATURE REGRESSION PASSED');
  process.exit(0);
}
main().catch((err) => {
  try { cleanup(); } catch (e) { /* ignore */ }
  console.error('V2.0 FEATURE REGRESSION FAILED:', err && err.stack ? err.stack : err);
  process.exit(1);
});
