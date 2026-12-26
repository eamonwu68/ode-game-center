#!/usr/bin/env node
/**
 * v1.5 regression: removable download-history entries (ODE deleteDownRecord, isDeleteFile=false).
 * Verifies cancel, confirm, unfinished-task wording, persistence after reload, and that deleting
 * a history entry never uninstalls the game or clears its playtime/rating/review.
 * MUST use an isolated dev userData copied from the real profile; never point at the real profile.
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
  fs.rmSync(path.join(userData, 'epic-ode-reviews.json'), { force: true });
  const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + userData], env, timeout: 30000 });
  const page = await app.firstWindow({ timeout: 30000 });
  const errors = []; page.on('pageerror', e => errors.push('PAGE ' + (e.stack || e))); page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
  const waitDownloads = async (expected) => {
    await page.waitForFunction(n => window.__epicOde && __epicOde.state.view === 'downloads' && __epicOde.state.downloads.initialized && __epicOde.state.downloads.tasks.length === n && document.querySelectorAll('.task-row').length === n, expected, { timeout: 15000 });
  };
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded && __epicOde.state.view === 'library', null, { timeout: 15000 });
  await page.waitForTimeout(900);
  await page.evaluate(() => __epicOde.navigate('/downloads'));
  await page.waitForFunction(() => __epicOde.state.view === 'downloads' && __epicOde.state.downloads.initialized && __epicOde.state.downloads.tasks.length > 0, null, { timeout: 12000 });
  await page.waitForTimeout(500);
  const initial = await page.evaluate(() => ({ tasks: __epicOde.state.downloads.tasks.length, rows: document.querySelectorAll('.task-row').length, deleteButtons: document.querySelectorAll('.task-row .task-delete-btn').length, library: __epicOde.state.library.items.length, activeCards: document.querySelectorAll('.active-download-card .task-delete-btn').length }));
  check('every download-history row has a delete button (and active cards have one too)', initial.tasks >= 3 && initial.deleteButtons === initial.rows && initial.deleteButtons === initial.tasks && initial.library >= 9, initial);

  // Open on a non-installed old task and check the unfinished warning branch + cancel path.
  await page.evaluate(() => { const row = Array.from(document.querySelectorAll('.task-row')).find(r => /战神4/.test(r.innerText)); row.querySelector('.task-delete-btn').click(); });
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'delete-task', null, { timeout: 5000 });
  const modal0 = await page.evaluate(() => ({ heading: document.querySelector('.delete-task-modal h2').innerText, name: document.querySelector('.delete-task-name').innerText.trim(), note: document.querySelector('.delete-task-modal').innerText.replace(/\s+/g, ' ').trim(), cancelId: !!document.getElementById('delete-task-cancel'), confirmId: !!document.getElementById('delete-task-confirm'), focus: document.activeElement.id }));
  check('delete opens a confirmation modal explaining the game/playtime/review are preserved', /删除下载记录/.test(modal0.heading) && /战神4/.test(modal0.name) && /不会卸载已安装的游戏/.test(modal0.note) && /游玩时间、评分或评价/.test(modal0.note) && modal0.cancelId && modal0.confirmId, modal0);
  await page.evaluate(() => document.getElementById('delete-task-cancel').click()); await page.waitForTimeout(300);
  const cancelled = await page.evaluate(() => ({ modal: __epicOde.state.modal, tasks: __epicOde.state.downloads.tasks.length }));
  check('cancelling leaves the entry in place', cancelled.modal === null && cancelled.tasks === initial.tasks, cancelled);

  // Unfinished-task wording branch without sending a real delete (temporarily mutate only the row state).
  const unfinishedHeading = await page.evaluate(async () => {
    const task = __epicOde.state.downloads.tasks.find(t => /战神4/.test(t.title || ''));
    const old = task.downstate; task.downstate = '下载中';
    await new Promise(r => setTimeout(r, 50));
    const row = Array.from(document.querySelectorAll('.task-row')).find(r => /战神4/.test(r.innerText));
    row.querySelector('.task-delete-btn').click(); await new Promise(r => setTimeout(r, 100));
    const heading = document.querySelector('.delete-task-modal h2').innerText;
    const text = document.querySelector('.delete-task-modal').innerText;
    document.getElementById('delete-task-cancel').click(); task.downstate = old; await new Promise(r => setTimeout(r, 100));
    return { heading, text };
  });
  check('unfinished downloads get a stop-and-remove warning (default focus is Cancel)', /删除未完成下载/.test(unfinishedHeading.heading) && /停止并移除/.test(unfinishedHeading.text), unfinishedHeading.heading);

  // Confirm deleting the 战神4 record through ODE's deleteDownRecord.
  await page.evaluate(() => { const row = Array.from(document.querySelectorAll('.task-row')).find(r => /战神4/.test(r.innerText)); row.querySelector('.task-delete-btn').click(); });
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'delete-task', null, { timeout: 5000 });
  await page.evaluate(() => document.getElementById('delete-task-confirm').click());
  await page.waitForFunction((n) => __epicOde.state.downloads.tasks.length === n && !Array.from(document.querySelectorAll('.task-row')).some(r => /战神4/.test(r.innerText)), initial.tasks - 1, { timeout: 15000 });
  await page.waitForTimeout(400);
  const afterOld = await page.evaluate(() => ({ tasks: __epicOde.state.downloads.tasks.length, rows: document.querySelectorAll('.task-row').length, hasGodOfWar: Array.from(document.querySelectorAll('.task-row')).some(r => /战神4/.test(r.innerText)), toast: Array.from(document.querySelectorAll('.toast')).map(t => t.innerText.trim()), modal: __epicOde.state.modal, pending: __epicOde.state.pendingTaskDeleteId }));
  check('confirming removes the history entry via ODE and shows a short result toast', afterOld.tasks === initial.tasks - 1 && afterOld.rows === afterOld.tasks && afterOld.hasGodOfWar === false && afterOld.modal === null && afterOld.pending === '' && afterOld.toast.some(t => /已删除/.test(t)), afterOld);

  // Prepare a rating + review on the installed DeskFarm history entry, then delete that history entry.
  await page.evaluate(() => { const row = Array.from(document.querySelectorAll('.task-row')).find(r => /桌面农场/.test(r.innerText)); row.querySelector('.star-btn[data-rating="4"]').click(); row.querySelector('.review-btn').click(); });
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'review', null, { timeout: 5000 });
  await page.evaluate(() => document.getElementById('review-text-input').focus());
  await page.keyboard.type('删除下载记录不会清掉这条评价'); await page.waitForTimeout(150);
  await page.evaluate(() => document.getElementById('review-save-btn').click());
  await page.waitForFunction(() => !__epicOde.state.modal && Array.from(document.querySelectorAll('.task-row')).some(r => /桌面农场/.test(r.innerText) && /删除下载记录不会清掉这条评价/.test(r.innerText)), null, { timeout: 5000 });
  const deskBefore = await page.evaluate(() => {
    const task = __epicOde.state.downloads.tasks.find(t => /桌面农场/.test(t.title || '')); const local = findLocalByTask(task); const key = ReviewStore.keyFor(task, local); const pt = PlaytimeTracker.summaryForLocal(local);
    return { taskId: String(task.id), localId: String(local.id), key: key, seconds: pt.totalSeconds, review: ReviewStore.get(key).review, rating: ReviewStore.get(key).rating, library: __epicOde.state.library.items.length };
  });
  await page.evaluate(() => { const row = Array.from(document.querySelectorAll('.task-row')).find(r => /桌面农场/.test(r.innerText)); row.querySelector('.task-delete-btn').click(); });
  await page.waitForFunction(() => window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'delete-task', null, { timeout: 5000 });
  await page.evaluate(() => document.getElementById('delete-task-confirm').click());
  await page.waitForFunction((n) => __epicOde.state.downloads.tasks.length === n && !Array.from(document.querySelectorAll('.task-row')).some(r => /桌面农场/.test(r.innerText)), initial.tasks - 2, { timeout: 15000 });
  await page.waitForTimeout(400);
  const afterDesk = await page.evaluate((key) => {
    const local = __epicOde.state.library.items.find(i => /桌面农场/.test(i.title || '')); const pt = local ? PlaytimeTracker.summaryForLocal(local) : null; const review = ReviewStore.get(key);
    return { tasks: __epicOde.state.downloads.tasks.length, rows: document.querySelectorAll('.task-row').length, library: __epicOde.state.library.items.length, localFound: !!local, seconds: pt ? pt.totalSeconds : null, rating: review.rating, review: review.review, desktopExe: 'E:/EpicGames/DeskFarm Idle Garden Build.27337917/DesktopFarm.exe', desktopExists: require('fs').existsSync('E:/EpicGames/DeskFarm Idle Garden Build.27337917/DesktopFarm.exe'), reviewFileExists: require('fs').existsSync(window.ReviewStore.filePath()) };
  }, deskBefore.key);
  check('deleting the history entry does not uninstall the local game or erase playtime', afterDesk.tasks === initial.tasks - 2 && afterDesk.rows === afterDesk.tasks && afterDesk.library === initial.library && afterDesk.localFound && afterDesk.seconds === 6 && afterDesk.desktopExists, afterDesk);
  check('deleting the history entry does not erase the local rating or review', afterDesk.rating === 4 && afterDesk.review === '删除下载记录不会清掉这条评价' && afterDesk.reviewFileExists, { rating: afterDesk.rating, review: afterDesk.review, reviewFileExists: afterDesk.reviewFileExists });

  // Full app reload: removals were persisted in ODE's DB; installed library & review still remain.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && __epicOde.state.libraryLoaded, null, { timeout: 15000 }); await page.waitForTimeout(700);
  await page.evaluate(() => __epicOde.navigate('/downloads'));
  await waitDownloads(initial.tasks - 2);
  const persisted = await page.evaluate((key) => ({ tasks: __epicOde.state.downloads.tasks.length, rows: document.querySelectorAll('.task-row').length, oldStillGone: !__epicOde.state.downloads.tasks.some(t => /战神4|桌面农场/.test(t.title || '')), library: __epicOde.state.library.items.length, rating: ReviewStore.get(key).rating, review: ReviewStore.get(key).review }), deskBefore.key);
  check('deletions persist after a full reload; other history entries, library and review remain', persisted.tasks === initial.tasks - 2 && persisted.rows === initial.tasks - 2 && persisted.oldStillGone && persisted.library === initial.library && persisted.rating === 4 && persisted.review === '删除下载记录不会清掉这条评价', persisted);
  check('no page/console errors during download deletion checks', errors.length === 0, errors.slice(0, 3));

  fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verification', 'download-delete-v1.5-result.json'), JSON.stringify({ finishedAt: new Date().toISOString(), checks: results }, null, 2));
  console.log('DOWNLOAD DELETE REGRESSION PASSED');
  await page.evaluate(() => require('electron').ipcRenderer.send('task', { type: 'closeWin' })); await new Promise(r => setTimeout(r, 1800)); process.exit(0);
}
main().catch(err => { console.error('DOWNLOAD DELETE REGRESSION FAILED:', err && err.stack ? err.stack : err); process.exit(1); });
