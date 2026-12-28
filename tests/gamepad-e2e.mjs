#!/usr/bin/env node
/**
 * Controller-only acceptance test for ODE Game Center.
 *
 * Requires an isolated ODE runtime + fresh copy of the ODE user data. Injects a
 * standards-mapped Xbox gamepad into the browser Gamepad API, then drives the
 * real renderer and real ODE download/install/launch pipeline using ONLY
 * controller inputs (A/B/X/Y, D-pad/left stick, LB/RB, triggers, Start, View).
 *
 * Environment:
 *   ODE_RUNTIME_EXE      copied ODE executable to test against
 *   ODE_TEST_USERDATA    isolated user-data directory (NOT the real profile)
 *   PLAYWRIGHT_CORE      path to playwright-core (defaults to sibling moondeck)
 *   ODE_GAMEPAD_SHOTS    screenshot output directory (optional)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const pwPath = process.env.PLAYWRIGHT_CORE || path.join(ROOT, '..', 'moondeck', 'node_modules', 'playwright-core');
const { _electron: electron } = require(pwPath);

const exe = process.env.ODE_RUNTIME_EXE || 'E:/GameTools/epic-ode-dev/runtime/ODE 多功能助手.exe';
const userData = process.env.ODE_TEST_USERDATA || 'E:/GameTools/epic-ode-dev/userdata';
const shotDir = process.env.ODE_GAMEPAD_SHOTS || path.join(ROOT, 'screenshots');
const TARGET_QUERY = 'LUMBERJACK';
const results = [];

function check(name, pass, extra) {
  results.push({ name, pass: !!pass, extra: extra === undefined ? '' : extra });
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && extra !== '' ? ' :: ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''));
  if (!pass) throw new Error('Check failed: ' + name + (extra ? ' ' + JSON.stringify(extra) : ''));
}

async function main() {
  if (!fs.existsSync(exe)) throw new Error('ODE test executable not found: ' + exe);
  const env = Object.assign({}, process.env);
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({
    executablePath: exe,
    args: userData ? ['--user-data-dir=' + userData] : [],
    env,
    timeout: 30000
  });
  const page = await app.firstWindow({ timeout: 30000 });
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', function (e) { pageErrors.push(e.stack || String(e)); });
  page.on('console', function (m) { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.context().addInitScript(function mockXboxGamepad() {
    const pad = { connected: false, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
    window.__mockPad = {
      connect: function () { pad.connected = true; },
      disconnect: function () { pad.connected = false; },
      setButton: function (index, pressed, value) {
        pad.buttons[index] = { pressed: !!pressed || (value || 0) > 0.5, value: value !== undefined ? value : (pressed ? 1 : 0) };
      },
      setAxis: function (index, value) { pad.axes[index] = value; }
    };
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: function () {
        const snapshot = {
          index: 0,
          id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
          connected: pad.connected,
          mapping: 'standard',
          timestamp: performance.now(),
          buttons: pad.buttons.map(function (b) { return { pressed: b.pressed, value: b.value }; }),
          axes: pad.axes.slice(),
          vibrationActuator: { playEffect: function () { return Promise.resolve('complete'); } }
        };
        return pad.connected ? [snapshot, null, null, null] : [null, null, null, null];
      }
    });
  });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__epicOde && window.__epicOde.state.booted, null, { timeout: 15000 });
  await page.waitForTimeout(4200);

  async function press(button, holdMs, restMs) {
    await page.evaluate((i) => window.__mockPad.setButton(i, true), button);
    await page.waitForTimeout(holdMs === undefined ? 85 : holdMs);
    await page.evaluate((i) => window.__mockPad.setButton(i, false), button);
    await page.waitForTimeout(restMs === undefined ? 110 : restMs);
  }
  const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
  const shot = async function (name) {
    try { fs.mkdirSync(shotDir, { recursive: true }); await page.screenshot({ path: path.join(shotDir, name) }); } catch (e) { /* screenshots are optional */ }
  };
  async function info() {
    return page.evaluate(function () {
      const a = document.activeElement;
      function describe(el) {
        if (!el) return null;
        return {
          tag: el.tagName, cls: String(el.className || ''), id: el.id || '',
          key: el.getAttribute('data-gp-key'), action: el.getAttribute('data-action'),
          vkKey: el.getAttribute('data-vk-key'), text: (el.innerText || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 120)
        };
      }
      const st = window.__epicOde.state;
      return {
        view: st.view, modal: st.modal ? st.modal.type : null,
        activeTab: (document.querySelector('.topnav-item.active') || {}).getAttribute ? document.querySelector('.topnav-item.active').getAttribute('data-nav') : '',
        vk: !!document.getElementById('gp-vk-layer'), help: !!document.getElementById('gp-help-layer'),
        connected: window.GamepadUI.getStatus().connected, inputMode: window.GamepadUI.getStatus().inputMode,
        suspended: window.GamepadUI.getStatus().suspended, suspendReason: window.GamepadUI.getStatus().suspendReason,
        hintHidden: document.getElementById('gp-hintbar').hidden,
        hints: document.getElementById('gp-hintbar').innerText.replace(/\n/g, ' ').trim(),
        focus: describe(a), gpFocusCount: document.querySelectorAll('.gp-focused').length,
        gpFocused: describe(document.querySelector('.gp-focused')),
        vkValue: document.querySelector('.vk-value') ? document.querySelector('.vk-value').textContent : null,
        vkMode: document.querySelector('.vk-mode-tab.active') ? document.querySelector('.vk-mode-tab.active').textContent : null,
        libCount: st.library.items.length,
        libFirstTitle: document.querySelector('.lib-title') ? document.querySelector('.lib-title').textContent : '',
        heroLocalId: document.querySelector('#hero') ? document.querySelector('#hero').getAttribute('data-hero-local-id') : null,
        heroTitle: document.querySelector('#hero .hero-title') ? document.querySelector('#hero .hero-title').textContent : null,
        heroDot: Array.from(document.querySelectorAll('#hero .hero-dot')).findIndex(function (d) { return d.classList.contains('active'); }),
        browseQ: st.browse.q, browseTotal: st.browse.total, cards: document.querySelectorAll('.game-card').length,
        title: (document.querySelector('.detail-titles h1') || document.querySelector('.browse-title-row h1') || {}).textContent || '',
        toasts: Array.from(document.querySelectorAll('.toast')).map(function (t) { return t.innerText; })
      };
    });
  }
  async function waitFocus(predicate, timeout) {
    await page.waitForFunction(predicate, null, { timeout: timeout || 10000 });
    await page.waitForTimeout(130);
  }
  // A tiny helper that passes the expected view as an argument:
  async function waitForView(view, timeout) {
    await page.waitForFunction(function (v) {
      return window.__epicOde.state.view === v && !!document.querySelector('#main .gp-focused');
    }, view, { timeout: timeout || 12000 });
    await page.waitForTimeout(140);
  }
  async function vkMoveTo(key) {
    for (let step = 0; step < 40; step += 1) {
      const pos = await page.evaluate(function (targetKey) {
        const cur = document.activeElement;
        const all = Array.from(document.querySelectorAll('.vk-key, .vk-suggestion'));
        const target = all.find(function (x) { return x.getAttribute('data-gp-key') === targetKey; });
        if (!cur || !target) return null;
        const c = cur.getBoundingClientRect(); const t = target.getBoundingClientRect();
        return { current: cur.getAttribute('data-gp-key'), cx: (c.left + c.right) / 2, cy: (c.top + c.bottom) / 2, tx: (t.left + t.right) / 2, ty: (t.top + t.bottom) / 2 };
      }, key);
      if (!pos) throw new Error('VK key not found: ' + key);
      if (pos.current === key) return;
      const dx = pos.tx - pos.cx; const dy = pos.ty - pos.cy;
      let button;
      if (Math.abs(dy) > 14) button = dy > 0 ? BTN.DOWN : BTN.UP;
      else button = dx > 0 ? BTN.RIGHT : BTN.LEFT;
      await press(button, 55, 70);
    }
    throw new Error('Could not navigate the on-screen keyboard to: ' + key);
  }
  async function vkType(text) {
    for (const ch of text) {
      await vkMoveTo('vk:key:abc:' + ch);
      await press(BTN.A, 55, 75);
    }
  }

  try {
    // 1. Boot main interface = local downloaded games (Library). No controller yet.
    let s = await info();
    check('boot main view is the local downloaded games Library', s.view === 'library' && s.activeTab === 'library' && s.libCount >= 1, { view: s.view, tab: s.activeTab, lib: s.libCount });
    check('boot without controller stays in pointer mode and hides hints', s.connected === false && s.hintHidden === true && s.inputMode === 'keyboard');
    const expectedFirst = await page.evaluate(function () {
      const st = window.__epicOde.state;
      const items = st.library.items.slice().sort(function (a, b) {
        const pa = PlaytimeTracker.summaryForLocal(a); const pb = PlaytimeTracker.summaryForLocal(b);
        if (pa.running !== pb.running) return pa.running ? -1 : 1;
        if (pa.lastPlayedAt !== pb.lastPlayedAt) return pb.lastPlayedAt - pa.lastPlayedAt;
        return (Number(b.createtime) || 0) - (Number(a.createtime) || 0);
      });
      return { title: titleParts(items[0].title).main, id: String(items[0].id), hasHistory: items.some(function (i) { return !!PlaytimeTracker.summaryForLocal(i).lastPlayedAt; }) };
    });
    check('library order is most-recently-played first (install time before any play history)', s.libFirstTitle === expectedFirst.title, { shown: s.libFirstTitle, expected: expectedFirst.title, hasHistory: expectedFirst.hasHistory });

    await page.evaluate(() => window.__mockPad.connect());
    await page.waitForTimeout(800);
    s = await info();
    check('Xbox standard-mapping controller is detected', s.connected === true && s.inputMode === 'gamepad');
    check('controller UI switches on: status chip, body class and hint bar', (await page.evaluate(() => document.body.classList.contains('gamepad-mode') && document.getElementById('gp-status-btn').classList.contains('connected'))) && s.hintHidden === false);
    check('startup focus is the Launch button of the recently played game’s local hero', s.focus && s.focus.action === 'launch-local' && s.heroLocalId === expectedFirst.id && s.gpFocusCount === 1 && (await page.evaluate(() => { const a = document.activeElement; return !!(a && a.closest('#hero .hero-actions')); })), { focus: s.focus, hero: s.heroLocalId, expected: expectedFirst.id });
    check('Library hero hint bar exposes A launch / Y filter / LT RT switch cover', /A 启动/.test(s.hints) && /Y 筛选/.test(s.hints) && /LT RT 切换封面/.test(s.hints), s.hints);
    await shot('gamepad-library.png');
    await page.evaluate(function () { document.querySelectorAll('.toast').forEach(function (t) { t.remove(); }); });

    // The local hero is a manual carousel: RT/LT cycles local games, never stealing focus off the primary CTA.
    const firstHeroTitle = s.heroTitle;
    await press(BTN.RT);
    await page.waitForFunction(function (oldId) {
      const hero = document.querySelector('#hero');
      return !!hero && hero.getAttribute('data-hero-local-id') !== oldId && document.activeElement === hero.querySelector('.hero-actions .btn-primary');
    }, expectedFirst.id, { timeout: 10000 });
    await page.waitForTimeout(160);
    s = await info();
    check('RT cycles the local hero carousel to the next downloaded game', s.heroLocalId !== expectedFirst.id && s.heroTitle !== firstHeroTitle && s.heroDot === 1, { from: firstHeroTitle, to: s.heroTitle, dot: s.heroDot });
    check('cycling the carousel keeps controller focus on the new local game’s Launch CTA', s.focus && s.focus.action === 'launch-local' && s.gpFocusCount === 1 && (await page.evaluate(() => !!(document.activeElement && document.activeElement.closest('#hero .hero-actions')))), s.focus);
    await shot('gamepad-library-slide2.png');
    await press(BTN.LT);
    await page.waitForFunction(function (id) {
      const hero = document.querySelector('#hero');
      return !!hero && hero.getAttribute('data-hero-local-id') === id && document.activeElement === hero.querySelector('.hero-actions .btn-primary');
    }, expectedFirst.id, { timeout: 10000 });
    await page.waitForTimeout(150);
    s = await info();
    check('LT returns to the most-recently-played game and restores its primary focus', s.heroLocalId === expectedFirst.id && s.heroDot === 0 && s.focus.action === 'launch-local', { hero: s.heroLocalId, focus: s.focus });

    // 2. LB/RB tab switching (Store, Library, Downloads) starting from Library.
    await press(BTN.RB);
    await waitForView('downloads');
    check('RB switches Library → Downloads and focuses an action', (await info()).view === 'downloads');
    await press(BTN.RB);
    await waitFocus(() => window.__epicOde.state.view === 'store' && !!document.querySelector('.genre-tile.gp-focused'));
    s = await info();
    check('RB switches Downloads → Store; the static catalog has no hero and focuses the first genre tile', s.view === 'store' && s.heroLocalId === null && s.focus.action === 'open-category' && s.gpFocusCount === 1, s.focus);
    await press(BTN.RB);
    await waitForView('library');
    check('RB wraps Store → Library', (await info()).view === 'library');
    await press(BTN.LB);
    await waitFocus(() => window.__epicOde.state.view === 'store' && !!document.querySelector('.genre-tile.gp-focused'));
    await press(BTN.LB);
    await waitForView('downloads');
    check('LB switches Store → Downloads', (await info()).view === 'downloads');
    await press(BTN.LB);
    await waitForView('library');
    check('LB wraps Downloads → Library', (await info()).view === 'library');
    await press(BTN.LB);
    await waitFocus(() => window.__epicOde.state.view === 'store' && !!document.querySelector('.genre-tile.gp-focused'));

    // 3. Store is a pure online catalog: D-pad moves between genre tiles; B on root Store is a safe no-op.
    s = await info();
    const firstGenreKey = s.focus.key;
    check('Store landing contains no rolling hero carousel', s.heroLocalId === null && s.view === 'store');
    await press(BTN.RIGHT);
    s = await info();
    check('D-pad Right moves focus to the next Store genre tile', s.focus && s.focus.action === 'open-category' && s.focus.key !== firstGenreKey && s.gpFocusCount === 1, s.focus);
    await press(BTN.LEFT);
    s = await info();
    check('D-pad Left moves focus back to the previous Store genre tile', s.focus && s.focus.key === firstGenreKey, s.focus);
    await press(BTN.B);
    check('B on root Store keeps the user on Store', (await info()).view === 'store');
    await page.waitForTimeout(320);

    // 4. Start opens Settings; B closes and restores focus.
    await press(BTN.START, 130, 160);
    await waitFocus(() => !!window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'settings' && !!document.querySelector('#settings-download-path.gp-focused'));
    s = await info();
    check('Start opens Settings with the first field focused', s.modal === 'settings' && s.focus.id === 'settings-download-path', s.focus);
    check('Settings hint bar is controller-specific', /编辑/.test(s.hints) && /关闭/.test(s.hints), s.hints);
    await press(BTN.B);
    await waitFocus(() => !window.__epicOde.state.modal && window.__epicOde.state.view === 'store');
    check('B closes Settings and returns to the main view', (await info()).modal === null);

    // 5. View opens the controller guide; B closes.
    await press(BTN.VIEW);
    await waitFocus(() => !!document.getElementById('gp-help-layer') && document.activeElement && document.activeElement.id === 'gp-help-close');
    s = await info();
    check('View opens the Xbox controller guide', s.help === true && s.focus.id === 'gp-help-close', s.focus);
    await shot('gamepad-help.png');
    await press(BTN.B);
    await waitFocus(() => !document.getElementById('gp-help-layer'));
    check('B closes the controller guide', (await info()).help === false);

    // 6. Y → on-screen keyboard; D-pad type a query; Start commits the ODE online search.
    await press(BTN.Y);
    await waitFocus(() => !!document.getElementById('gp-vk-layer') && !!document.querySelector('.vk-key.gp-focused'));
    s = await info();
    check('Y opens the on-screen keyboard with the first key focused', s.vk === true && s.focus.key === 'vk:key:abc:Q', s.focus);
    check('VK hint bar exposes A/X/Y/LB/RB/Start/B controls', /输入/.test(s.hints) && /退格/.test(s.hints) && /切换键盘/.test(s.hints) && /完成/.test(s.hints) && /取消/.test(s.hints), s.hints);
    await press(BTN.RIGHT); await press(BTN.DOWN);
    s = await info();
    check('D-pad navigates the virtual keyboard keys', s.focus.vkKey === 'S', s.focus);
    await press(BTN.Y);
    s = await info();
    check('Y cycles VK pages to numbers', s.vkMode === '数字' && s.focus.key === 'vk:key:num:1', { mode: s.vkMode, focus: s.focus });
    await press(BTN.Y);
    check('Y cycles VK pages to symbols', (await info()).vkMode === '符号');
    await press(BTN.Y);
    check('Y wraps VK pages back to letters', (await info()).vkMode === '字母');
    await vkType(TARGET_QUERY);
    s = await info();
    check('D-pad + A typed the search query on the virtual keyboard', s.vkValue === TARGET_QUERY, s.vkValue);
    await shot('gamepad-keyboard.png');
    await press(BTN.X);
    s = await info();
    check('X acts as backspace inside the VK', s.vkValue === 'LUMBERJAC', s.vkValue);
    await press(BTN.A);
    await press(BTN.START);
    await waitFocus(() => window.__epicOde.state.view === 'browse' && !document.getElementById('gp-vk-layer') && document.querySelectorAll('.game-card').length > 0 && !!document.querySelector('.game-card.gp-focused'), 20000);
    s = await info();
    check('Start commits the VK and searches ODE online', s.browseQ.toLowerCase() === 'lumberjack' && s.browseTotal >= 1 && s.cards >= 1, { q: s.browseQ, total: s.browseTotal, cards: s.cards });
    check('search results focus the first game card with a contextual hint', s.focus.cls.indexOf('game-card') >= 0 && /详情/.test(s.hints), { focus: s.focus, hints: s.hints });
    const firstTitle = await page.locator('.game-card-title').first().textContent();
    check('ODE online search returns The Lumberjack’s Routine', /伐木工/.test(firstTitle), firstTitle);

    // 7. A opens detail / B returns / A again / A installs; real ODE downloads, extracts and adds to local library.
    await press(BTN.A);
    await waitFocus(() => window.__epicOde.state.view === 'detail' && !window.__epicOde.state.detail.loading && document.querySelector('.detail-actions .btn-primary') && document.querySelector('.detail-actions .btn-primary').classList.contains('gp-focused'), 20000);
    s = await info();
    check('A opens the selected game detail and focuses the primary action', s.view === 'detail' && s.title.indexOf('伐木工') >= 0 && /安装/.test(s.focus.text), { title: s.title, focus: s.focus });
    await press(BTN.B);
    await waitFocus(() => window.__epicOde.state.view === 'browse' && !!document.querySelector('.game-card.gp-focused'));
    check('B returns from game detail to the same search results', (await info()).browseQ.toLowerCase() === 'lumberjack');
    await press(BTN.A);
    await waitFocus(() => window.__epicOde.state.view === 'detail' && !window.__epicOde.state.detail.loading && document.querySelector('.detail-actions .btn-primary.gp-focused'), 20000);
    await press(BTN.A);
    await waitFocus(() => !!window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'install' && !!document.getElementById('install-confirm') && !!document.getElementById('install-pkg-select'), 20000);
    s = await info();
    check('A on the primary action opens Install modal and focuses Confirm', s.modal === 'install' && s.focus.id === 'install-confirm', s.focus);
    check('Install modal hint bar is contextual', /确认/.test(s.hints) && /切换版本/.test(s.hints) && /取消/.test(s.hints), s.hints);
    await shot('gamepad-install-modal.png');
    await press(BTN.RB);
    await page.waitForTimeout(400);
    s = await info();
    check('LB/RB version switching in Install keeps controls focused', s.modal === 'install' && s.gpFocusCount === 1 && s.focus.id === 'install-confirm', s.focus);
    const libBefore = (await info()).libCount;
    await press(BTN.A);
    await page.waitForFunction(function () {
      const st = window.__epicOde.state;
      return !st.modal && st.downloads.tasks.some(function (t) { return t.istask && /Lumberjack/i.test(t.title || ''); });
    }, null, { timeout: 18000 });
    const taskId = await page.evaluate(() => window.__epicOde.state.downloads.tasks.find((t) => /Lumberjack/i.test(t.title || '')).id);
    console.log('install task', taskId);
    let done = false; let lastLabel = '';
    for (let i = 0; i < 150; i += 1) {
      await page.waitForTimeout(700);
      const t = await page.evaluate(function (id) {
        const task = window.__epicOde.state.downloads.tasks.find(function (x) { return x.id === id; });
        if (!task) return null;
        const st = window.__epicOde.taskStats(task);
        return { label: st.label, phase: st.phase, pct: Math.round(st.progress), state: task.downstate, error: st.error };
      }, taskId);
      if (!t) continue;
      if (t.label !== lastLabel) { lastLabel = t.label; console.log('  install state:', t.label + ' ' + t.pct + '%'); }
      if (t.phase === 'error') throw new Error('Install failed: ' + t.error);
      if (t.phase === 'done') { done = true; break; }
    }
    check('controller-started ODE task downloads, extracts and completes', done === true);
    await page.waitForFunction(function (count) { return window.__epicOde.state.library.items.length > count && !window.__epicOde.state.modal; }, libBefore, { timeout: 15000 });
    await page.waitForTimeout(1800);
    s = await info();
    check('completed game is in the local ODE library and detail CTA becomes Launch', s.libCount === libBefore + 1 && s.title.indexOf('伐木工') >= 0 && /启动/.test(s.focus.text || ''), { libCount: s.libCount, focus: s.focus, title: s.title });

    // 8. RB → Library. The local hero is pinned to the recently played game; find the newly installed game in the grid and launch with X.
    await press(BTN.RB);
    await waitFocus(() => window.__epicOde.state.view === 'library' && !!document.querySelector('#hero .hero-actions .btn-primary.gp-focused'));
    s = await info();
    const topBeforePlay = await page.evaluate(function () {
      const items = window.__epicOde.state.library.items.slice().sort(function (a, b) {
        const pa = PlaytimeTracker.summaryForLocal(a); const pb = PlaytimeTracker.summaryForLocal(b);
        if (pa.running !== pb.running) return pa.running ? -1 : 1;
        if (pa.lastPlayedAt !== pb.lastPlayedAt) return pb.lastPlayedAt - pa.lastPlayedAt;
        return (Number(b.createtime) || 0) - (Number(a.createtime) || 0);
      });
      return { id: String(items[0].id), title: titleParts(items[0].title).main };
    });
    check('RB goes to Library; the hero carousel and default focus are pinned to the most recently played game', s.view === 'library' && s.focus && s.focus.action === 'launch-local' && s.heroLocalId === topBeforePlay.id && s.heroTitle === topBeforePlay.title, { hero: s.heroLocalId, expected: topBeforePlay, focus: s.focus });
    let tries = 0;
    let inGrid = await page.evaluate(() => !!(document.activeElement && document.activeElement.closest('[data-library-card]')));
    while (!inGrid && tries < 6) { await press(BTN.DOWN); tries += 1; inGrid = await page.evaluate(() => !!(document.activeElement && document.activeElement.closest('[data-library-card]'))); }
    s = await info();
    check('D-pad Down moves from the recent-game hero into the Library grid', inGrid && s.focus && /lib-card/.test(s.focus.cls), s.focus);
    tries = 0;
    while (!/伐木工/.test((await info()).gpFocused.text || '') && tries < 4) { await press(BTN.RIGHT); tries += 1; }
    s = await info();
    check('D-pad navigates across the Library grid to the newly installed game', /伐木工/.test(s.gpFocused.text || '') && /lib-card/.test(s.gpFocused.cls || ''), s.gpFocused);
    await press(BTN.X);
    await page.waitForFunction(function () {
      const st = window.__epicOde.state;
      const item = st.library.items.find(function (i) { return /伐木工/.test(i.title || ''); });
      return !!(item && window.PlaytimeTracker && PlaytimeTracker.summaryForLocal(item).running);
    }, null, { timeout: 12000 });
    await page.waitForTimeout(1700);
    const lumberjackId = await page.evaluate(function () { const item = window.__epicOde.state.library.items.find(function (i) { return /伐木工/.test(i.title || ''); }); return item ? String(item.id) : ''; });
    // v1.7: the app now yields the controller to a launched game. Focus/controller mode is
    // deliberately suspended while Lumberjack runs; controller-only checks resume after it exits.
    await page.waitForFunction(function (id) {
      const hero = document.querySelector('#hero'); const st = GamepadUI.getStatus();
      return !!hero && hero.getAttribute('data-hero-local-id') === id && st.suspended === true && st.suspendReason === 'game' && st.inputMode === 'keyboard';
    }, lumberjackId, { timeout: 8000 });
    const runningNow = await page.evaluate(function () {
      const item = window.__epicOde.state.library.items.find(function (i) { return /伐木工/.test(i.title || ''); });
      return !!item && PlaytimeTracker.summaryForLocal(item).running === true && PlaytimeTracker.runningCount() === 1;
    });
    s = await info();
    check('X on a Library card launches the game through ODE and starts playtime tracking', runningNow, { toasts: s.toasts, hero: s.heroTitle });
    check('the just-played game becomes the Library hero/first card while gamepad input is suspended', s.libFirstTitle.indexOf('伐木工') >= 0 && s.heroLocalId === lumberjackId && s.heroTitle.indexOf('伐木工') >= 0 && s.suspended === true && s.suspendReason === 'game' && s.inputMode === 'keyboard' && s.gpFocusCount === 0, { first: s.libFirstTitle, hero: s.heroLocalId, gpFocus: s.gpFocusCount, suspended: s.suspended });
    check('the running local game displays a running badge and live playtime line', await page.evaluate(() => !!document.querySelector('.lib-running') && /正在游玩/.test((document.querySelector('.lib-card.is-running .lib-stats') || {}).innerText || '')));
    await shot('gamepad-library-playing.png');
    await press(BTN.A);
    await page.waitForTimeout(350);
    s = await info();
    check('while the game runs, controller A is ignored: no detail/settings opens and no other game launches', s.view === 'library' && s.modal === null && s.vk === false && s.gpFocusCount === 0 && s.suspended === true && (await page.evaluate(() => PlaytimeTracker.runningCount())) === 1, { view: s.view, modal: s.modal, gpFocus: s.gpFocusCount });
    const activeGameExe = await page.evaluate(() => PlaytimeTracker.debugState().active[0] || '');
    if (!activeGameExe) throw new Error('No running Lumberjack process found to end the running-game phase');
    try { execFileSync('taskkill', ['/IM', path.basename(activeGameExe), '/F'], { stdio: 'ignore', windowsHide: true }); } catch (e) { /* process may exit by itself */ }
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.show(); w.focus(); });
    await page.waitForFunction(function (id) {
      const st = GamepadUI.getStatus();
      return PlaytimeTracker.busyCount() === 0 && st.windowFocused === true && st.suspended === false && st.resumeNeedsNeutral === false && st.inputMode === 'gamepad';
    }, lumberjackId, { timeout: 12000 });
    await waitFocus(() => window.__epicOde.state.view === 'library' && !!document.querySelector('#hero .hero-actions .btn-primary.gp-focused'));
    s = await info();
    check('ending the game lifts gamepad suspension and restores controller mode on the Library hero', s.suspended === false && s.inputMode === 'gamepad' && s.heroLocalId === lumberjackId && s.heroTitle.indexOf('伐木工') >= 0 && s.focus && s.focus.action === 'launch-local', { hero: s.heroTitle, focus: s.focus });
    tries = 0;
    inGrid = await page.evaluate(() => !!(document.activeElement && document.activeElement.closest('[data-library-card]')));
    while (!inGrid && tries < 4) { await press(BTN.DOWN); tries += 1; inGrid = await page.evaluate(() => !!(document.activeElement && document.activeElement.closest('[data-library-card]'))); }
    s = await info();
    check('after game exit, D-pad Down enters the Library grid on the just-played Lumberjack card', inGrid && /伐木工/.test(s.gpFocused.text || '') && /lib-card/.test(s.gpFocused.cls || ''), s.gpFocused);
    await press(BTN.A);
    await waitFocus(() => window.__epicOde.state.view === 'detail' && window.__epicOde.state.detail.mode === 'local' && document.querySelector('.detail-actions .btn-primary.gp-focused'));
    s = await info();
    const ptTile = await page.locator('.local-tile.highlight').innerText();
    const detailText = await page.locator('.detail-page').innerText();
    check('A opens local detail showing recorded playtime, recent run and launch count', s.title.indexOf('伐木工') >= 0 && /已玩/.test(ptTile) && /最近运行/.test(detailText) && /启动次数/.test(detailText), { ptTile: ptTile.replace(/\n/g, '=') });
    await shot('gamepad-local-detail.png');
    await press(BTN.B);
    await waitFocus(() => window.__epicOde.state.view === 'library' && !!document.querySelector('#hero .hero-actions .btn-primary.gp-focused'));
    s = await info();
    check('B returns from local detail; the hero and focus land back on the recently played game', s.heroLocalId === lumberjackId && s.heroTitle.indexOf('伐木工') >= 0 && s.focus && s.focus.action === 'launch-local', { hero: s.heroTitle, focus: s.focus });

    // 9. Settings + VK editing from a focused library game.
    await press(BTN.START);
    await waitFocus(() => !!window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'settings' && document.activeElement && document.activeElement.id === 'settings-download-path');
    const originalPath = await page.evaluate(() => document.getElementById('settings-download-path').value);
    await press(BTN.A);
    await waitFocus(() => !!document.getElementById('gp-vk-layer') && document.activeElement && String(document.activeElement.getAttribute('data-gp-key') || '').indexOf('vk:key:') === 0);
    s = await info();
    check('A on a Settings text field opens the VK pre-filled with its value', s.vk === true && s.vkValue === originalPath, s.vkValue);
    check('path VK offers quick path suggestions', await page.locator('.vk-suggestion').count() >= 1);
    await press(BTN.X);
    await page.waitForTimeout(150);
    s = await info();
    check('X backspaces the path inside the VK', s.vkValue === originalPath.slice(0, -1), s.vkValue);
    await press(BTN.B);
    await waitFocus(() => !document.getElementById('gp-vk-layer') && !!window.__epicOde.state.modal && window.__epicOde.state.modal.type === 'settings' && document.activeElement && document.activeElement.id === 'settings-download-path');
    check('B cancels VK without modifying the original field and returns focus to the input', (await page.evaluate(() => document.getElementById('settings-download-path').value)) === originalPath);
    await press(BTN.B);
    await waitFocus(() => !window.__epicOde.state.modal && window.__epicOde.state.view === 'library' && !!document.querySelector('#hero .hero-actions .btn-primary.gp-focused'));
    s = await info();
    check('B again closes Settings and returns focus to the local hero of the recently played game', s.gpFocusCount === 1 && s.heroLocalId === lumberjackId && s.focus && s.focus.action === 'launch-local', s.focus);

    // 10. D-pad into the grid and across cards, LB to Store catalog, RT scroll, left stick focus, right stick scroll.
    tries = 0;
    inGrid = await page.evaluate(() => !!(document.activeElement && document.activeElement.closest('[data-library-card]')));
    while (!inGrid && tries < 6) { await press(BTN.DOWN); tries += 1; inGrid = await page.evaluate(() => !!(document.activeElement && document.activeElement.closest('[data-library-card]'))); }
    const beforeRight = (await info()).focus.key;
    await press(BTN.RIGHT);
    s = await info();
    check('D-pad Right moves between Library cards', s.focus && /lib-card/.test(s.focus.cls || '') && s.focus.key !== beforeRight, { before: beforeRight, after: s.focus });
    await press(BTN.LB);
    await waitFocus(() => window.__epicOde.state.view === 'store' && !!document.querySelector('.genre-tile.gp-focused'));
    s = await info();
    check('LB switches Library → Store, which is a static online catalog without a hero carousel', s.view === 'store' && s.heroLocalId === null && !!(await page.evaluate(() => !document.querySelector('#hero') && !!document.querySelector('.genre-rail') && !document.querySelector('.store-banner'))), s.focus);
    await shot('gamepad-store.png');
    const storeTiles = await page.evaluate(() => Array.from(document.querySelectorAll('.genre-rail .genre-tile')).map(function (t) { return { cat: t.getAttribute('data-cat'), name: (t.querySelector('.genre-name') || {}).innerText || '' }; }));
    await press(BTN.RT, 280, 220);
    await page.waitForFunction(() => window.__epicOde.state.view === 'browse' && !!document.querySelector('.genre-tile.active'), null, { timeout: 8000 });
    const storeAfterRT = await page.evaluate(() => ({ view: window.__epicOde.state.view, cat: window.__epicOde.state.browse.cat, active: document.querySelector('.genre-tile.active').getAttribute('data-cat'), title: (document.querySelector('.browse-title-row h1') || {}).innerText || '' }));
    check('RT switches from the Store catalog to the first game-type page', storeTiles.length > 1 && storeAfterRT.view === 'browse' && storeAfterRT.active === storeTiles[0].cat && storeAfterRT.cat === storeTiles[0].cat, { first: storeTiles[0], after: storeAfterRT });
    await press(BTN.LT, 240, 240);
    await page.waitForFunction(() => window.__epicOde.state.view === 'browse' && !!document.querySelector('.genre-tile.active[data-cat="5"]'), null, { timeout: 8000 });
    check('LT from the first game-type page goes to the 全部类型 page', await page.evaluate(() => window.__epicOde.state.browse.cat === '5' && /全部游戏/.test((document.querySelector('.browse-title-row h1') || {}).innerText || '')));
    const focusBeforeStick = (await info()).focus ? (await info()).focus.key : '';
    await page.evaluate(() => { window.__mockPad.setAxis(1, 1); });
    await page.waitForTimeout(800);
    await page.evaluate(() => { window.__mockPad.setAxis(1, 0); });
    await page.waitForTimeout(220);
    const focusAfterStick = (await info()).focus;
    check('left stick down moves focus to lower content', !!focusAfterStick && focusAfterStick.key !== focusBeforeStick, { before: focusBeforeStick, after: focusAfterStick });
    const beforeStick = await page.evaluate(() => document.getElementById('main').scrollTop);
    await page.evaluate(() => { window.__mockPad.setAxis(3, 0.9); });
    await page.waitForTimeout(500);
    await page.evaluate(() => { window.__mockPad.setAxis(3, 0); });
    await page.waitForTimeout(150);
    const afterStick = await page.evaluate(() => document.getElementById('main').scrollTop);
    check('right stick continuously scrolls the page', afterStick > beforeStick, beforeStick + ' → ' + afterStick);

    // 11. Mouse movement returns to pointer mode; next controller press returns to controller mode.
    await page.mouse.move(520, 360);
    await page.mouse.move(545, 385);
    await page.waitForTimeout(280);
    s = await info();
    check('mouse movement hides controller hints and returns to pointer mode', s.inputMode === 'keyboard' && s.hintHidden === true && !(await page.evaluate(() => document.body.classList.contains('gamepad-mode'))));
    await press(BTN.LEFT);
    await page.waitForTimeout(220);
    s = await info();
    check('pressing a gamepad control switches the UI back to controller mode', s.inputMode === 'gamepad' && s.hintHidden === false && (await page.evaluate(() => document.body.classList.contains('gamepad-mode'))));

    // 12. Disconnect.
    await page.evaluate(() => window.__mockPad.disconnect());
    await page.waitForTimeout(750);
    s = await info();
    check('disconnecting the controller restores pointer mode and hides hints', s.connected === false && s.inputMode === 'keyboard' && s.hintHidden === true);
    check('the controller status chip reflects disconnection', await page.evaluate(() => !document.getElementById('gp-status-btn').classList.contains('connected')));

    check('no page script errors during the controller run', pageErrors.length === 0, pageErrors.slice(0, 3));
    check('no console errors during the controller run', consoleErrors.length === 0, consoleErrors.slice(0, 3));
    console.log('ALL CONTROLLER CHECKS PASSED');
    try {
      fs.mkdirSync(path.join(ROOT, 'verification'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, 'verification', 'gamepad-e2e-last.json'), JSON.stringify({ finishedAt: new Date().toISOString(), exe, userData, checks: results }, null, 2));
    } catch (e) { /* ignore report write error */ }
    try {
      await page.evaluate(function () { require('electron').ipcRenderer.send('task', { type: 'closeWin' }); });
    } catch (e) { /* app may already be closed */ }
    await new Promise(function (resolve) { setTimeout(resolve, 1800); });
  } finally {
    try {
      await Promise.race([
        page.evaluate(function () { require('electron').ipcRenderer.send('task', { type: 'closeWin' }); }),
        new Promise(function (resolve) { setTimeout(resolve, 600); })
      ]);
    } catch (e) { /* page may already be closing */ }
    await new Promise(function (resolve) { setTimeout(resolve, 1600); });
    await Promise.race([
      app.close().catch(function () {}),
      new Promise(function (resolve) { setTimeout(resolve, 1500); })
    ]);
  }
}

main().then(function () {
  setTimeout(function () { process.exit(0); }, 1800);
}).catch(function (err) {
  console.error('GAMEPAD TEST FAILED:', err && err.stack ? err.stack : err);
  setTimeout(function () { process.exit(1); }, 1800);
});
