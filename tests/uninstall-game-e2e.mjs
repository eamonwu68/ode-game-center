#!/usr/bin/env node
/**
 * v1.6 regression: uninstall a local game from its detail page via ODE's native unloadResource.
 * Requires an isolated dev userData prepared with a disposable localStore/tasklist row (id 20 / 22)
 * pointing at E:/GameTools/uninstall-fixture (DummyGame folder, dummy shortcut, seeded 42s playtime).
 * Never run against the real ODE profile; the fixture deletes the dummy folder only.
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
  const fixture = 'E:/GameTools/uninstall-fixture';
  const targetFolder = path.join(fixture, 'DummyGame');
  const dummyExe = path.join(targetFolder, 'DummyGame.exe');
  const dummyShortcut = path.join(fixture, 'DummyGame.lnk');
  if (!fs.existsSync(dummyExe) || !fs.existsSync(dummyShortcut)) throw new Error('Uninstall fixture is not prepared');
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = []; page.on('pageerror', e => errors.push('PAGE ' + (e.stack || e))); page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library', null, { timeout: 15000 });
  await page.waitForTimeout(900);

  // Seed the review via the local ReviewStore under the same task/local exe key (UI rating is covered by v1.4 tests).
  await page.evaluate(() => __epicOde.navigate('/downloads'));
  await page.waitForFunction(() => __epicOde.state.view === 'downloads' && __epicOde.state.downloads.initialized && __epicOde.state.downloads.tasks.length === 7 && document.querySelectorAll('.task-row').length === 7, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  const before = await page.evaluate(() => {
    const row = Array.from(document.querySelectorAll('.task-row')).find(r => /漫威蜘蛛侠/.test(r.innerText));
    const task = __epicOde.state.downloads.tasks.find(t => /漫威蜘蛛侠/.test(t.title || '')); const local = findLocalByTask(task); const key = ReviewStore.keyFor(task, local);
    ReviewStore.save(key, { title: local.title, rating: 5, review: '卸载后保留的评价' });
    return { tasks: __epicOde.state.downloads.tasks.length, library: __epicOde.state.library.items.length, key: key, localId: String(local.id), taskId: String(task.id), rowFound: !!row, rowPlaytime: row && row.querySelector('.task-playtime') ? row.querySelector('.task-playtime').innerText.trim() : null, rowLaunch: !!(row && row.querySelector('[data-action="launch-local"]')), rowReview: row && row.querySelector('.task-review-excerpt') ? row.querySelector('.task-review-excerpt').innerText : null, dummyFiles: require('fs').existsSync('E:/GameTools/uninstall-fixture/DummyGame/data.pak') };
  });
  check('fixture is visible as installed local game + download-history row with playtime and a review', before.library === 9 && before.tasks === 7 && before.rowFound && before.rowPlaytime === '已玩 42 秒' && before.rowLaunch && before.dummyFiles, before);

  await page.evaluate(() => __epicOde.navigate('/local/20'));
  await page.waitForFunction(() => __epicOde.state.view === 'detail' && __epicOde.state.detail.mode === 'local' && !!document.querySelector('.detail-page'), null, { timeout: 10000 });
  await page.waitForTimeout(600);
  const detail0 = await page.evaluate(() => ({ title: document.querySelector('.detail-titles h1').innerText, buttons: Array.from(document.querySelectorAll('[data-action="uninstall-local"]')).map(b => ({ text: b.innerText.trim(), disabled: b.disabled, cls: b.className })), launch: !!document.querySelector('.detail-actions [data-action="launch-local"]') }));
  check('local-game detail page shows visible 卸载游戏 buttons (hero + side) alongside Launch', detail0.buttons.length === 2 && detail0.buttons.every(b => /卸载游戏/.test(b.text) && b.disabled === false) && detail0.launch === true, detail0);

  // First open + cancel: nothing should change.
  await page.evaluate(() => document.querySelector('.detail-actions [data-action="uninstall-local"]').click());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'uninstall' && window.__epicOde.state.modal.step === 'confirm', null, { timeout: 5000 });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'uninstall-confirm.png') });
  const modal0 = await page.evaluate(() => ({ heading: document.querySelector('.uninstall-modal h2').innerText, name: document.querySelector('.uninstall-game-name').innerText.trim(), text: document.querySelector('.uninstall-modal').innerText.replace(/\s+/g, ' ').trim(), cancel: !!document.getElementById('uninstall-cancel'), confirm: !!document.getElementById('uninstall-confirm') }));
  check('uninstall confirmation explains file/library removal while download history, playtime, rating and review are kept', /卸载游戏/.test(modal0.heading) && /漫威蜘蛛侠/.test(modal0.name) && /安装文件夹/.test(modal0.text) && /下载页的下载记录会保留/.test(modal0.text) && /之后到下载页单独删除/.test(modal0.text) && /游玩时间、评分和评价不会删除/.test(modal0.text) && modal0.cancel && modal0.confirm, modal0);
  await page.evaluate(() => document.getElementById('uninstall-cancel').click()); await page.waitForTimeout(350);
  const afterCancel = await page.evaluate(() => ({ modal: __epicOde.state.modal, library: __epicOde.state.library.items.length, view: __epicOde.state.view }));
  check('cancelling leaves the game, its files and library record untouched', afterCancel.modal === null && afterCancel.library === 9 && afterCancel.view === 'detail' && fs.existsSync(dummyExe) && fs.existsSync(dummyShortcut), afterCancel);

  // Confirm uninstall through ODE's unloadResource.
  await page.evaluate(() => document.querySelector('.detail-actions [data-action="uninstall-local"]').click());
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'uninstall' && window.__epicOde.state.modal.step === 'confirm', null, { timeout: 5000 });
  await page.evaluate(() => document.getElementById('uninstall-confirm').click());
  await page.waitForFunction(() => { const m = window.__epicOde.state.modal; return m && m.type === 'uninstall' && m.step === 'progress'; }, null, { timeout: 4000 });
  await page.waitForFunction(() => { const m = window.__epicOde.state.modal; return m && m.type === 'uninstall' && m.step === 'success'; }, null, { timeout: 20000 });
  await page.waitForFunction(() => __epicOde.state.library.items.length === 8 && !__epicOde.state.library.items.some(i => String(i.id) === '20'), null, { timeout: 8000 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'uninstall-success.png') });
  const success = await page.evaluate(() => ({ heading: document.querySelector('.uninstall-modal h2').innerText, text: document.querySelector('.uninstall-modal').innerText.replace(/\s+/g, ' ').trim(), finish: !!document.getElementById('uninstall-finish'), library: __epicOde.state.library.items.length, localGone: !__epicOde.state.library.items.some(i => String(i.id) === '20') }));
  check('ODE uninstall reports success and removes the local library record', /卸载完成/.test(success.heading) && success.finish && success.library === 8 && success.localGone && /下载记录已保留/.test(success.text) && /评分和评价仍保留/.test(success.text), success);
  check('ODE uninstall actually removed the dummy game folder, its files and desktop shortcut', !fs.existsSync(targetFolder) && !fs.existsSync(dummyShortcut) && !fs.existsSync(dummyExe), { targetFolderExists: fs.existsSync(targetFolder), dummyExeExists: fs.existsSync(dummyExe), dummyShortcutExists: fs.existsSync(dummyShortcut) });
  await page.evaluate(() => document.getElementById('uninstall-finish').click());
  await page.waitForFunction(() => !window.__epicOde.state.modal && window.__epicOde.state.view === 'library' && __epicOde.state.library.items.length === 8, null, { timeout: 8000 });
  await page.waitForFunction(() => document.querySelectorAll('.lib-card').length === 8, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  const libAfter = await page.evaluate(() => ({ heading: document.querySelector('.library-head h1').innerText.replace(/\s+/g, ' ').trim(), cards: document.querySelectorAll('.lib-card').length, hasSpider: Array.from(document.querySelectorAll('.lib-card')).some(c => /蜘蛛侠/.test(c.innerText)), shelf: __epicOde.state.view }));
  check('after finishing, the app returns to Local Games with 8 cards and no uninstalled game', libAfter.cards === 8 && !libAfter.hasSpider && /本地游戏 8/.test(libAfter.heading) && libAfter.shelf === 'library', libAfter);

  // Download history and its playtime/rating/review must remain; only the launch action disappears.
  await page.evaluate(() => __epicOde.navigate('/downloads'));
  await page.waitForFunction(() => __epicOde.state.view === 'downloads' && __epicOde.state.downloads.tasks.length === 7 && document.querySelectorAll('.task-row').length === 7, null, { timeout: 12000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(ROOT, 'screenshots', 'downloads-after-uninstall.png') });
  const dlAfter = await page.evaluate(() => {
    const row = Array.from(document.querySelectorAll('.task-row')).find(r => /漫威蜘蛛侠/.test(r.innerText));
    return { tasks: __epicOde.state.downloads.tasks.length, rows: document.querySelectorAll('.task-row').length, rowFound: !!row, rowText: row ? row.innerText.replace(/\s+/g, ' ').trim() : null, rowPlaytime: row && row.querySelector('.task-playtime') ? row.querySelector('.task-playtime').innerText.trim() : null, rowStars: row ? row.querySelectorAll('.star-btn').length : null, activeStars: row ? row.querySelectorAll('.star-btn.active').length : null, rowReview: row && row.querySelector('.task-review-excerpt') ? row.querySelector('.task-review-excerpt').innerText.trim() : null, rowLaunch: !!(row && row.querySelector('[data-action="launch-local"]')), rowDelete: !!(row && row.querySelector('.task-delete-btn')), reviewEntry: window.ReviewStore.get(window.ReviewStore.keyFor(window.__epicOde.state.downloads.tasks.find(t => /漫威蜘蛛侠/.test(t.title || '')), null)) };
  });
  check('download-history entry remains after uninstall (user deletes it separately); playtime, 5-star rating and review remain', dlAfter.tasks === 7 && dlAfter.rows === 7 && dlAfter.rowFound && dlAfter.rowPlaytime === '已玩 42 秒' && dlAfter.rowStars === 5 && dlAfter.activeStars === 5 && /卸载后保留的评价/.test(dlAfter.rowReview || '') && dlAfter.rowDelete && dlAfter.rowLaunch === false && dlAfter.reviewEntry.rating === 5 && dlAfter.reviewEntry.review === '卸载后保留的评价', dlAfter);
  const ptFile = JSON.parse(fs.readFileSync(path.join(userData, 'epic-ode-playtime.json'), 'utf8'));
  const dummyKey = (before.key || '').toLowerCase();
  const savedPt = ptFile.games[dummyKey];
  check('local playtime file still contains the original 42-second record after uninstall', !!savedPt && savedPt.totalSeconds === 42 && savedPt.playCount === 2, savedPt ? { seconds: savedPt.totalSeconds, playCount: savedPt.playCount } : null);

  // Full reload: library stays 8, download history stays 7 with preserved data.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded, null, { timeout: 15000 }); await page.waitForTimeout(700);
  await page.evaluate(() => __epicOde.navigate('/downloads'));
  await page.waitForFunction(() => __epicOde.state.view === 'downloads' && __epicOde.state.downloads.initialized && __epicOde.state.downloads.tasks.length === 7 && document.querySelectorAll('.task-row').length === 7, null, { timeout: 12000 }); await page.waitForTimeout(400);
  const persisted = await page.evaluate(() => {
    const row = Array.from(document.querySelectorAll('.task-row')).find(r => /漫威蜘蛛侠/.test(r.innerText));
    return { library: __epicOde.state.library.items.length, tasks: __epicOde.state.downloads.tasks.length, rowFound: !!row, rowPlaytime: row && row.querySelector('.task-playtime') ? row.querySelector('.task-playtime').innerText.trim() : null, activeStars: row ? row.querySelectorAll('.star-btn.active').length : null, rowReview: row && row.querySelector('.task-review-excerpt') ? row.querySelector('.task-review-excerpt').innerText.trim() : null };
  });
  check('after a full reload: local game stays uninstalled while download history/playtime/rating/review persist', persisted.library === 8 && persisted.tasks === 7 && persisted.rowFound && persisted.rowPlaytime === '已玩 42 秒' && persisted.activeStars === 5 && /卸载后保留的评价/.test(persisted.rowReview || ''), persisted);
  check('no page/console errors during uninstall checks', errors.length === 0, errors.slice(0, 3));

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'uninstall-game-v1.6-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('UNINSTALL GAME REGRESSION PASSED');
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' })); await new Promise(r => setTimeout(r, 1800)); process.exit(0);
}
main().catch(err => { console.error('UNINSTALL GAME REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
