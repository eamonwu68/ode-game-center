/* ODE 游戏中心 · ODE IPC 桥、路由与交互控制 */
(function () {
  'use strict';

  let globalSearchTimer = null;
  let initialized = false;
  let pendingHomeWait = false;
  let detailHlsPlayers = [];
  let lightboxWheelAt = 0;
  let lightboxTouchStart = null;
  let cardWindowTimer = 0;

  /* ---------- DOM helpers ---------- */
  function mainEl() { return document.getElementById('main'); }
  function modalRoot() { return document.getElementById('modal-root'); }

  function showToast(message, type, duration) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const text = cleanInline(message);
    if (!text) return;
    const kind = type || 'info';
    const icons = { success: 'check', error: 'alert', warning: 'alert', info: 'info' };
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.innerHTML = icon(icons[kind] || 'info', 17) + '<div>' + esc(text) + '</div>';
    root.appendChild(el);
    while (root.children.length > 4) root.removeChild(root.firstChild);
    const ttl = duration || (kind === 'error' ? 5600 : 3800);
    setTimeout(function () {
      if (!el.parentNode) return;
      el.style.transition = 'opacity .22s ease, transform .22s ease';
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 240);
    }, ttl);
  }

  function updateDock() {
    const dock = document.getElementById('download-dock');
    if (!dock) return;
    const html = renderDockHtml();
    dock.hidden = !html;
    dock.innerHTML = html;
  }

  function updateSearchToggleState() {
    const toggle = document.getElementById('top-search-toggle');
    const dot = document.querySelector('.search-active-dot');
    const activeQuery = state.view === 'browse' ? (state.browse.q || '') : (state.view === 'library' ? (state.library.query || '') : '');
    if (dot) dot.hidden = !activeQuery;
    if (toggle) {
      toggle.classList.toggle('has-query', !!activeQuery);
      toggle.setAttribute('aria-expanded', document.getElementById('top-search') && document.getElementById('top-search').classList.contains('open') ? 'true' : 'false');
    }
  }

  function openGlobalSearch(options) {
    const wrap = document.getElementById('top-search');
    if (!wrap) return;
    wrap.classList.add('open');
    const toggle = document.getElementById('top-search-toggle');
    if (toggle) toggle.setAttribute('aria-expanded', 'true');
    const input = document.getElementById('global-search');
    if (input && (!options || options.focus !== false)) {
      setTimeout(function () {
        try { input.focus(); if (options && options.select) input.select(); } catch (e) { /* ignore */ }
      }, 50);
    }
    updateSearchToggleState();
  }

  function closeGlobalSearch(refocusToggle) {
    const wrap = document.getElementById('top-search');
    if (wrap) wrap.classList.remove('open');
    const toggle = document.getElementById('top-search-toggle');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    const input = document.getElementById('global-search');
    if (input && document.activeElement === input) { try { input.blur(); } catch (e) { /* ignore */ } }
    if (refocusToggle && toggle) { try { toggle.focus(); } catch (e) { /* ignore */ } }
    updateSearchToggleState();
  }

  function toggleGlobalSearch() {
    const wrap = document.getElementById('top-search');
    if (!wrap) return;
    if (!wrap.classList.contains('open')) { openGlobalSearch({ focus: true }); return; }
    const input = document.getElementById('global-search');
    const q = cleanInline(input && input.value);
    if (q && state.view !== 'library') { submitGlobalSearch(); return; }
    closeGlobalSearch(true);
  }

  function updateLibrarySearchToggleState() {
    const box = document.getElementById('library-search-box');
    const toggle = document.getElementById('library-search-toggle');
    const dot = document.querySelector('.library-filter-dot');
    if (dot) dot.hidden = !state.library.query;
    if (toggle) toggle.setAttribute('aria-expanded', box && box.classList.contains('open') ? 'true' : 'false');
  }

  function openLibrarySearch(options) {
    const box = document.getElementById('library-search-box');
    if (!box) return;
    box.classList.add('open');
    const input = document.getElementById('library-search');
    if (input && (!options || options.focus !== false)) {
      setTimeout(function () { try { input.focus(); } catch (e) { /* ignore */ } }, 50);
    }
    updateLibrarySearchToggleState();
  }

  function closeLibrarySearch(refocusToggle) {
    const box = document.getElementById('library-search-box');
    if (box) box.classList.remove('open');
    const input = document.getElementById('library-search');
    if (input && document.activeElement === input) { try { input.blur(); } catch (e) { /* ignore */ } }
    const toggle = document.getElementById('library-search-toggle');
    if (refocusToggle && toggle) { try { toggle.focus(); } catch (e) { /* ignore */ } }
    updateLibrarySearchToggleState();
  }

  function toggleLibrarySearch() {
    const box = document.getElementById('library-search-box');
    if (!box) return;
    if (!box.classList.contains('open')) { openLibrarySearch({ focus: true }); return; }
    closeLibrarySearch(true);
  }

  function updateTaskStarsInRow(key, rating) {
    document.querySelectorAll('.task-row .star-btn').forEach(function (btn) {
      if (btn.getAttribute('data-review-key') === key) btn.classList.toggle('active', Number(btn.getAttribute('data-rating')) <= rating);
    });
  }

  function rateTaskFromEl(el) {
    if (!window.ReviewStore || !el) return;
    const key = el.getAttribute('data-review-key') || '';
    const rating = Math.max(1, Math.min(5, Number(el.getAttribute('data-rating')) || 0));
    const title = el.getAttribute('data-title') || '';
    if (!key || !rating) return;
    if (ReviewStore.save(key, { title: title, rating: rating })) updateTaskStarsInRow(key, rating);
    else showToast('保存失败', 'error', 2600);
  }

  function openReviewModal(taskId) {
    if (!window.ReviewStore) return;
    const task = findTaskById(taskId);
    if (!task) return;
    const local = findLocalByTask(task);
    const key = ReviewStore.keyFor(task, local);
    const review = ReviewStore.get(key);
    const title = (local && local.title) || task.title || task.taskname || '';
    state.modal = {
      type: 'review', token: ++state.modalToken, taskId: String(task.id), key: key, title: title,
      draft: { rating: Number(review.rating) || 0, text: review.review || '' }
    };
    renderModal();
  }

  function setReviewDraftRating(value) {
    const m = state.modal;
    if (!m || m.type !== 'review') return;
    const rating = Math.max(1, Math.min(5, Math.round(Number(value) || 0)));
    m.draft.rating = rating;
    const layer = document.querySelector('.review-modal');
    if (layer) {
      layer.querySelectorAll('.review-star').forEach(function (btn) {
        btn.classList.toggle('active', Number(btn.getAttribute('data-rating')) <= rating);
      });
      const label = document.getElementById('review-rating-label');
      if (label) label.textContent = '已评分 ' + rating + ' / 5';
    }
  }

  function saveReviewModal() {
    const m = state.modal;
    if (!m || m.type !== 'review' || !window.ReviewStore) return;
    const input = document.getElementById('review-text-input');
    const text = input ? input.value : (m.draft.text || '');
    if (!ReviewStore.save(m.key, { title: m.title, rating: m.draft.rating, review: text })) {
      showToast('保存失败', 'error', 2600);
      return;
    }
    closeModal();
    if (state.view === 'downloads') renderMain({ keepScroll: true });
    showToast('已保存', 'success', 1600);
  }

  function openDeleteTaskModal(taskId) {
    const task = findTaskById(taskId);
    if (!task) return;
    const stats = taskStats(task);
    const agent = getTaskAgent(task);
    state.modal = {
      type: 'delete-task', token: ++state.modalToken, taskId: String(task.id),
      title: agent.title || task.title || task.taskname || '',
      unfinished: stats.phase === 'active' || stats.phase === 'paused'
    };
    renderModal();
  }

  function confirmDeleteTask() {
    const m = state.modal;
    if (!m || m.type !== 'delete-task' || m.busy) return;
    const task = findTaskById(m.taskId);
    if (!task) { closeModal(); return; }
    m.busy = true;
    const taskId = String(task.id);
    state.pendingTaskDeleteId = taskId;
    ipc.send('task', { type: 'deleteDownRecord', id: task.id, istask: true, isDeleteFile: false });
    closeModal();
    if (state.view === 'downloads') renderMain({ keepScroll: true });
    showToast('正在删除…', 'info', 1600);
    setTimeout(requestDownloadsSync, 700);
    setTimeout(function () {
      if (state.pendingTaskDeleteId !== taskId) return;
      state.pendingTaskDeleteId = '';
      requestDownloadsSync();
      if (state.view === 'downloads' && !state.modal) renderMain({ keepScroll: true });
      showToast('删除失败', 'error', 2600);
    }, 9000);
  }

  function openUninstallModal(localId) {
    const local = findLocalById(localId);
    if (!local) return;
    if (window.PlaytimeTracker && PlaytimeTracker.isRunningLocal(local)) {
      showToast('请先退出游戏后再卸载', 'warning', 2400);
      return;
    }
    state.modal = {
      type: 'uninstall', token: ++state.modalToken, localId: String(local.id),
      title: local.title || local.taskname || '本地游戏', step: 'confirm', percent: 0, message: '', error: ''
    };
    renderModal();
  }

  function confirmUninstall() {
    const m = state.modal;
    if (!m || m.type !== 'uninstall' || m.step !== 'confirm') return;
    const local = findLocalById(m.localId);
    if (!local) { showToast('找不到这条本地游戏记录', 'error', 2600); closeModal(); return; }
    m.step = 'progress';
    m.percent = 0;
    m.message = '正在准备卸载…';
    m.error = '';
    renderModal();
    ipc.send('task', { type: 'unloadResource', id: Number(local.id) || local.id });
  }

  function scheduleAutoFill() {
    setTimeout(function () {
      if (state.modal) return;
      const main = mainEl();
      if (!main) return;
      // In maximized/full-screen layouts a page that only overflows by a few
      // pixels looks empty and makes scrolling awkward; prefetch until there
      // is a comfortable amount of content below the fold.
      if (main.scrollHeight > main.clientHeight + 600) return;
      if (state.view === 'store' && state.home && !state.homeLoading && !state.homeLoadingMore) {
        if ((state.home.list || []).length < (Number(state.homeTotal) || 0)) loadMoreHome();
      } else if (state.view === 'browse' && !state.browse.loading && !state.browse.loadingMore) {
        if (state.browse.list.length < state.browse.total) loadMoreBrowse();
      }
    }, 70);
  }

  function renderMain(opts) {
    const options = opts || {};
    if (window.GamepadUI) window.GamepadUI.beforeMainRender(options);
    const el = mainEl();
    if (!el) return;
    cleanupDetailVideos();
    const prevScroll = el.scrollTop;
    if (state.view === 'library' || (state.view === 'detail' && state.detail.mode === 'local')) refreshLibraryHealth();
    let html = '';
    if (state.view === 'store' || state.view === 'browse') html = renderBrowsePage();
    else if (state.view === 'library') html = renderLibraryPage();
    else if (state.view === 'downloads') html = renderDownloadsPage();
    else if (state.view === 'favorites') html = renderFavoritesPage();
    else if (state.view === 'detail') html = renderDetailPage();
    else html = renderStorePage();
    el.innerHTML = html;
    if (options.resetScroll) el.scrollTop = 0;
    else el.scrollTop = prevScroll;
    document.body.dataset.view = state.view;
    updateTopbarView();
    updateCardStates();
    updateDock();
    updateGenreRailButtons();
    if (state.view === 'store' || state.view === 'browse') scheduleCardWindowing(0);
    if (state.view === 'detail' && state.detail.mode === 'local') {
      const localId = state.detail.localId || (state.detail.local && state.detail.local.id);
      if (localId != null) setTimeout(function () { ensureLocalDiskUsage(localId); }, 30);
    }
    if (window.GamepadUI) window.GamepadUI.afterMainRender(options);
    scheduleAutoFill();
  }

  function updateCardStates() {
    const cards = document.querySelectorAll('[data-game-card]');
    cards.forEach(function (card) {
      const game = findGame(card.getAttribute('data-game-id'));
      if (!game) return;
      const quick = card.querySelector('.game-quick');
      if (quick) {
        const s = renderQuickState(game);
        quick.className = 'game-quick ' + s.type;
        quick.innerHTML = s.html;
      }
      const badge = card.querySelector('.game-installed-badge');
      if (badge) badge.hidden = !installedForGame(game);
    });
  }

  /* v1.9: windowed store cards. Far off-screen cards become lightweight
   * placeholders (their <img> and DOM are released); scrolling back restores
   * the card instantly from the in-memory game list. */
  function restorePrunedGameCard(card) {
    if (!card || !card.classList.contains('is-pruned')) return false;
    const game = findGame(card.getAttribute('data-game-id'));
    if (!game) return false;
    card.classList.remove('is-pruned');
    card.style.height = '';
    card.removeAttribute('data-pruned-height');
    card.innerHTML = renderGameCardBody(game);
    return true;
  }

  function restoreAllPrunedGameCards() {
    let restored = 0;
    document.querySelectorAll('.game-card.is-pruned').forEach(function (card) {
      if (restorePrunedGameCard(card)) restored += 1;
    });
    if (restored) updateCardStates();
    return restored;
  }

  function pruneFarGameCards() {
    if (state.view !== 'store' && state.view !== 'browse') return { pruned: 0, restored: 0, total: 0 };
    const main = mainEl(); if (!main) return { pruned: 0, restored: 0, total: 0 };
    const vh = window.innerHeight || document.documentElement.clientHeight || 760;
    const pruneMargin = Math.max(900, vh * 2.0);
    const restoreMargin = Math.max(700, vh * 1.6);
    const cards = main.querySelectorAll('.game-card');
    let pruned = 0; let restored = 0;
    cards.forEach(function (card) {
      const r = card.getBoundingClientRect();
      if (card.classList.contains('is-pruned')) {
        if (r.bottom > -restoreMargin && r.top < vh + restoreMargin) {
          if (restorePrunedGameCard(card)) restored += 1;
        }
      } else if ((r.bottom < -pruneMargin || r.top > vh + pruneMargin) && !card.contains(document.activeElement) && card.getAttribute('data-game-id')) {
        const h = Math.max(100, Math.round(r.height));
        card.setAttribute('data-pruned-height', String(h));
        card.style.height = h + 'px';
        card.classList.add('is-pruned');
        card.innerHTML = '<div class="game-card-placeholder" aria-hidden="true"></div>';
        pruned += 1;
      }
    });
    if (restored) updateCardStates();
    return { pruned: pruned, restored: restored, total: cards.length, prunedAfter: document.querySelectorAll('.game-card.is-pruned').length };
  }

  function scheduleCardWindowing(delay) {
    if (cardWindowTimer) clearTimeout(cardWindowTimer);
    cardWindowTimer = setTimeout(function () {
      cardWindowTimer = 0;
      try { pruneFarGameCards(); } catch (e) { /* windowing must never break scrolling */ }
    }, delay == null ? 28 : delay);
  }

  function updateLibraryGridOnly() {
    const grid = document.getElementById('library-grid');
    if (grid) grid.innerHTML = renderLibraryGridHtml();
    const clearBtn = document.getElementById('search-clear-btn');
    const input = document.getElementById('global-search');
    if (clearBtn && input) clearBtn.hidden = !String(input.value || '').length;
    updateSearchToggleState();
    updateLibrarySearchToggleState();
  }

  function updateGenreRailButtons() {
    const rail = document.querySelector('.genre-rail');
    if (!rail) return;
    const prev = document.querySelector('.rail-btn.prev');
    const next = document.querySelector('.rail-btn.next');
    const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
    const centered = rail.scrollWidth <= rail.clientWidth + 2;
    rail.classList.toggle('is-centered', centered);
    const wrap = rail.closest('.genre-rail-wrap');
    if (wrap) wrap.classList.toggle('is-centered', centered);
    if (rail.getAttribute('data-center-active') === '1' && rail.getAttribute('data-active-centered') !== '1') {
      rail.setAttribute('data-active-centered', '1');
      const active = rail.querySelector('.genre-tile.active');
      if (active && !centered) {
        const rr = rail.getBoundingClientRect();
        const ar = active.getBoundingClientRect();
        // Positive delta scrolls right when the active tile is right of the
        // rail centre; the previous formula had the opposite sign and pushed
        // the first category tiles out of the visible rail.
        const target = (ar.left + ar.width / 2) - (rr.left + rr.width / 2);
        const nextLeft = Math.max(0, Math.min(max, rail.scrollLeft + target));
        const previousBehavior = rail.style.scrollBehavior;
        rail.style.scrollBehavior = 'auto';
        rail.scrollLeft = nextLeft;
        rail.style.scrollBehavior = previousBehavior;
      }
    }
    if (prev) prev.disabled = rail.scrollLeft <= 2;
    if (next) next.disabled = rail.scrollLeft >= max - 2;
  }

  function cleanupDetailVideos() {
    detailHlsPlayers.forEach(function (hls) { try { hls.destroy(); } catch (e) { /* ignore */ } });
    detailHlsPlayers = [];
    document.querySelectorAll('.detail-video').forEach(function (video) { try { video.pause(); } catch (e) { /* ignore */ } });
  }

  function activateDetailVideo(index) {
    const wrap = document.querySelector('.media-video[data-video-index="' + Number(index) + '"]');
    const video = wrap ? wrap.querySelector('video.detail-video') : null;
    if (!video) return;
    const playBtn = wrap.querySelector('.video-play-btn');
    const start = function () {
      if (playBtn) playBtn.classList.add('hidden');
      try { const p = video.play(); if (p && p.catch) p.catch(function () { if (playBtn) playBtn.classList.remove('hidden'); }); } catch (e) { /* ignore */ }
    };
    const hlsSrc = video.getAttribute('data-hls-src');
    if (hlsSrc && video.getAttribute('data-hls-attached') !== '1') {
      const HlsCtor = window.Hls;
      if (HlsCtor && typeof HlsCtor.isSupported === 'function' && HlsCtor.isSupported()) {
        const hls = new HlsCtor({ enableWorker: true, maxBufferLength: 30 });
        detailHlsPlayers.push(hls);
        video.setAttribute('data-hls-attached', '1');
        hls.on(HlsCtor.Events.MANIFEST_PARSED, start);
        hls.on(HlsCtor.Events.ERROR, function (_evt, data) {
          if (!data || !data.fatal) return;
          try { hls.destroy(); } catch (e) { /* ignore */ }
          video.removeAttribute('data-hls-attached');
          if (playBtn) playBtn.classList.remove('hidden');
          showToast('预告片加载失败', 'error', 3000);
        });
        hls.loadSource(hlsSrc);
        hls.attachMedia(video);
        return;
      }
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = hlsSrc; video.load(); start(); return;
      }
      showToast('当前环境无法播放此视频', 'error', 3000);
      return;
    }
    start();
  }

  function detailMediaList() {
    if (!state.detail || state.detail.mode !== 'online') return [];
    return detailMediaItems(detailVideoItems(state.detail.detail || {}, state.detail.game), detailGallery(state.detail.detail || {}, state.detail.game));
  }

  function scrollDetailThumbIntoView() {
    const strip = document.querySelector('.detail-media-thumbs');
    if (!strip) return;
    const active = strip.querySelector('.detail-media-thumb.active');
    if (!active) return;
    const sr = strip.getBoundingClientRect();
    const ar = active.getBoundingClientRect();
    if (ar.left < sr.left || ar.right > sr.right) {
      strip.scrollLeft += (ar.left + ar.width / 2) - (sr.left + sr.width / 2);
    }
  }

  function selectDetailMedia(index) {
    if (!state.detail || state.detail.mode !== 'online') return false;
    const items = detailMediaList();
    if (!items.length) return false;
    state.detail.mediaIndex = normalizeDetailMediaIndex(index, items.length);
    renderMain({ keepScroll: true });
    setTimeout(scrollDetailThumbIntoView, 0);
    return true;
  }

  function stepDetailMedia(delta) {
    const items = detailMediaList();
    if (items.length < 2) return false;
    const current = normalizeDetailMediaIndex(state.detail.mediaIndex, items.length);
    const dir = Number(delta) < 0 ? -1 : 1;
    return selectDetailMedia((current + dir + items.length) % items.length);
  }

  function selectLibraryHero(index) {
    const items = orderedLibraryItems();
    if (!items.length) return;
    const next = Math.max(0, Math.min(Number(index) || 0, items.length - 1));
    if (next === state.libHeroIndex) return;
    state.libHeroIndex = next;
    if (state.view === 'library' && !state.modal) renderMain({ keepScroll: true });
  }

  function resetLibraryHero() {
    state.libHeroIndex = 0;
  }

  function cycleLibraryHero(direction) {
    const items = orderedLibraryItems();
    if (items.length < 2) return false;
    const delta = Number(direction) < 0 ? -1 : 1;
    const current = Math.max(0, Math.min(Number(state.libHeroIndex) || 0, items.length - 1));
    selectLibraryHero((current + delta + items.length) % items.length);
    return true;
  }

  /* ---------- window chrome / true borderless fullscreen ---------- */
  let appWindowRef = null;
  let windowStateBound = false;
  let borderlessSnapshot = null;
  let launchFullscreenPending = false;

  function getAppWindow() {
    if (appWindowRef && !appWindowRef.isDestroyed()) return appWindowRef;
    try { appWindowRef = remote && remote.getCurrentWindow ? remote.getCurrentWindow() : null; } catch (e) { appWindowRef = null; }
    return appWindowRef;
  }

  function syncWindowStateFrom(win) {
    const w = win || getAppWindow();
    if (!w) return;
    try {
      if (!state.windowFullScreen) state.windowMaximized = !!w.isMaximized();
    } catch (e) { /* window may be closing */ }
    updateTopbarView();
  }

  /* v2.1.0: borderless fullscreen covers the taskbar with a topmost window, but
     it must never stay on top of a game launcher/game it launched. Drop the
     topmost flag while ODE is unfocused (the launched app has focus), and
     restore it when the user brings ODE back. */
  function releaseFullscreenTopMost(win) {
    const w = win || getAppWindow();
    if (!w || !state.windowFullScreen) return;
    try { if (w.isAlwaysOnTop()) w.setAlwaysOnTop(false); } catch (e) { /* best effort */ }
  }

  function restoreFullscreenTopMost(win) {
    const w = win || getAppWindow();
    if (!w || !state.windowFullScreen) return;
    try { if (!w.isAlwaysOnTop()) w.setAlwaysOnTop(true, 'screen-saver'); } catch (e) { /* best effort */ }
  }

  function prepareWindowForGameLaunch() {
    const w = getAppWindow();
    if (!w || !state.windowFullScreen) return;
    try { if (w.isAlwaysOnTop()) w.setAlwaysOnTop(false); } catch (e) { /* best effort */ }
  }

  function bindWindowStateEvents() {
    const win = getAppWindow();
    if (!win || windowStateBound) { if (win) syncWindowStateFrom(win); return; }
    windowStateBound = true;
    ['maximize', 'unmaximize', 'restore', 'minimize', 'show'].forEach(function (name) {
      try { win.on(name, function () { syncWindowStateFrom(win); }); } catch (e) { /* optional event */ }
    });
    try { win.on('blur', function () { releaseFullscreenTopMost(win); }); } catch (e) { /* optional event */ }
    try { win.on('focus', function () { restoreFullscreenTopMost(win); }); } catch (e) { /* optional event */ }
    syncWindowStateFrom(win);
  }

  function fullscreenDisplayBounds(win) {
    try {
      const scr = remote && remote.screen;
      if (scr && typeof scr.getDisplayMatching === 'function') {
        const d = scr.getDisplayMatching(win.getBounds());
        if (d && d.bounds) return { x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height };
      }
    } catch (e) { /* fall back below */ }
    // Fallback for environments where remote.screen is unavailable.
    const scale = window.devicePixelRatio || 1;
    return { x: 0, y: 0, width: Math.round(screen.width * scale), height: Math.round(screen.height * scale) };
  }

  function enterBorderlessFullscreen(win) {
    const prev = {
      bounds: win.getBounds(),
      maximized: win.isMaximized(),
      alwaysOnTop: win.isAlwaysOnTop(),
      resizable: win.isResizable()
    };
    const target = fullscreenDisplayBounds(win);
    try {
      if (prev.maximized) {
        win.unmaximize();
        // Electron 13's getNormalBounds() returns the work-area bounds for
        // this frameless window, so capture the actual restore bounds right
        // after unmaximizing (before we stretch it to the full display).
        try { prev.normalBounds = win.getBounds(); } catch (e1) { prev.normalBounds = prev.bounds; }
      }
      if (typeof win.setMenuBarVisibility === 'function') win.setMenuBarVisibility(false);
      // A transparent/frameless Electron window on Windows does not report
      // isFullScreen() even though setFullScreen resizes it. Drive a real
      // borderless full-display mode explicitly: cover the entire monitor
      // (including the taskbar area) and stay above the shell while active.
      try { win.show(); win.focus(); } catch (eFocus) { /* optional */ }
      win.setAlwaysOnTop(true, 'screen-saver');
      win.setBounds(target, false);
      try { if (typeof win.moveTop === 'function') win.moveTop(); } catch (eTop) { /* optional */ }
      borderlessSnapshot = prev;
      state.windowFullScreen = true;
      state.windowMaximized = false;
      updateTopbarView();
      setTimeout(function () { updateGenreRailButtons(); scheduleAutoFill(); }, 60);
      return true;
    } catch (e) {
      borderlessSnapshot = null;
      try { win.setAlwaysOnTop(!!prev.alwaysOnTop); win.setBounds(prev.normalBounds || prev.bounds, false); if (prev.maximized) win.maximize(); } catch (e2) { /* best effort */ }
      state.windowFullScreen = false;
      updateTopbarView();
      showToast('进入全屏失败：' + String(e && e.message || e), 'error', 2800);
      return false;
    }
  }

  function exitBorderlessFullscreen(win) {
    const prev = borderlessSnapshot || { bounds: win.getBounds(), maximized: false, alwaysOnTop: false, resizable: true };
    borderlessSnapshot = null;
    state.windowFullScreen = false;
    try {
      win.setAlwaysOnTop(!!prev.alwaysOnTop);
      if (prev.maximized) {
        // Re-create the maximized state from the original normal bounds so
        // Windows/Electron can still restore/unmaximize normally afterwards.
        win.setBounds(prev.normalBounds || prev.bounds, false);
        win.maximize();
      } else {
        win.setBounds(prev.bounds, false);
      }
      state.windowMaximized = !!prev.maximized;
    } catch (e) { showToast('退出全屏失败：' + String(e && e.message || e), 'error', 2600); }
    updateTopbarView();
    setTimeout(function () { updateGenreRailButtons(); scheduleAutoFill(); }, 60);
    return true;
  }

  function toggleFullScreen(force) {
    const win = getAppWindow();
    if (!win) { showToast('当前窗口不支持全屏', 'error', 2200); return false; }
    const want = typeof force === 'boolean' ? force : !state.windowFullScreen;
    if (want === !!state.windowFullScreen) return true;
    return want ? enterBorderlessFullscreen(win) : exitBorderlessFullscreen(win);
  }

  /* ---------- launcher / Moonlight --fullscreen startup ---------- */
  function launchArgRequestsFullscreen() {
    try {
      // The renderer's own process.argv does not contain the app's switches, but
      // Electron's remote module exposes the main-process argv (verified).
      const argv = remote && remote.process && Array.isArray(remote.process.argv)
        ? remote.process.argv
        : ((typeof process !== 'undefined' && Array.isArray(process.argv)) ? process.argv : []);
      return argv.indexOf('--fullscreen') >= 0;
    } catch (e) { return false; }
  }

  // Enters the existing tested borderless fullscreen path and keeps its state
  // (bounds snapshot, topbar "窗口" button, gamepad hints) in sync. Called once
  // at startup when launched with --fullscreen, or when another instance is
  // started with --fullscreen while this one is already running.
  function applyLaunchFullscreen() {
    if (!state.booted || !getAppWindow()) { launchFullscreenPending = true; return; }
    launchFullscreenPending = false;
    const win = getAppWindow();
    if (state.windowFullScreen) {
      try { if (typeof win.isMinimized === 'function' && win.isMinimized()) win.restore(); win.show(); win.focus(); } catch (e0) { /* optional */ }
      return;
    }
    try { if (typeof win.isMinimized === 'function' && win.isMinimized()) win.restore(); win.show(); win.focus(); } catch (e1) { /* optional */ }
    toggleFullScreen(true);
  }

  /* ---------- routing ---------- */
  function defaultHomePath() {
    return state.libraryLoaded && state.library.items.length > 0 ? '/library' : '/browse';
  }

  function parseHashRoute() {
    const raw = String(window.location.hash || '').replace(/^#/, '') || '/home';
    const qIndex = raw.indexOf('?');
    const path = qIndex >= 0 ? raw.slice(0, qIndex) : raw;
    const query = qIndex >= 0 ? raw.slice(qIndex + 1) : '';
    const params = new URLSearchParams(query);
    if (path === '/store') return { name: 'store' };
    if (path === '/browse') return { name: 'browse', cat: params.get('cat') || '5', q: params.get('q') || '', rank: params.get('rank') || '' };
    if (path === '/library') return { name: 'library' };
    if (path === '/downloads') return { name: 'downloads' };
    if (path === '/favorites') return { name: 'favorites' };
    if (path === '/home' || path === '/' || path === '') return { name: 'home' };
    let m = path.match(/^\/game\/(.+)$/);
    if (m) return { name: 'game', id: decodeURIComponent(m[1]) };
    m = path.match(/^\/local\/(.+)$/);
    if (m) return { name: 'local', id: decodeURIComponent(m[1]) };
    return { name: 'home' };
  }

  function navigate(path, options) {
    const clean = String(path || '/browse').charAt(0) === '/' ? String(path || '/browse') : '/' + path;
    if (window.location.hash === '#' + clean) {
      handleRouteChange(false);
      return;
    }
    /* v2.2.0: switching top-level pages (商城 / 库 / 下载 / 收藏, including
       RT/LT and the topbar) is a hard switch, not a history step. Replace the
       current entry so a later B/Esc/返回 inside a page can never travel to a
       different top-level page that was only reached by RT/LT. */
    if (options && options.replace && window.history && typeof window.history.replaceState === 'function') {
      try {
        window.history.replaceState(null, '', '#' + clean);
        handleRouteChange();
        return;
      } catch (e) { /* fall through to a normal hash navigation */ }
    }
    state.navCount += 1;
    window.location.hash = clean;
  }

  /* v2.0.2: the 商城 tab / LT-RT page switch restores the last browse page
     (genre, search, ranking) instead of always landing on 全部游戏. */
  function lastStorePath() {
    if (state.lastStoreDetail && state.lastStoreDetail.path) return state.lastStoreDetail.path;
    const path = String(state.lastBrowsePath || '');
    return /^\/browse(?:\?|$)/.test(path) ? path : '/browse';
  }

  function lastFavoritesPath() {
    if (state.lastFavoritesDetail && state.lastFavoritesDetail.path) return state.lastFavoritesDetail.path;
    return '/favorites';
  }

  /* v2.2.0: B / Esc / the back button are page-local. They return to the list
     page of the same domain the detail was opened from; RT/LT and topbar tabs
     are hard switches and must never become a back destination. */
  function goBack() {
    if (state.view === 'detail' && state.detail) {
      const d = state.detail;
      if (d.mode === 'local') { navigate('/library'); return; }
      const origin = d.origin || 'store';
      if (origin === 'favorites') {
        state.lastFavoritesDetail = null;
        navigate('/favorites');
        return;
      }
      if (origin === 'library') { navigate('/library'); return; }
      state.lastStoreDetail = null;
      const listPath = String(state.lastBrowsePath || '');
      navigate(/^\/browse(?:\?|$)/.test(listPath) ? listPath : '/browse');
      return;
    }
    if (state.navCount > 0) {
      state.navCount -= 1;
      window.history.back();
      return;
    }
    navigate('/browse');
  }

  async function handleRouteChange() {
    const route = parseHashRoute();
    const tabHint = state.pendingTabOrigin || '';
    state.pendingTabOrigin = '';
    if (state.modal) {
      if (state.modal.type === 'install' && state.modal.busy) return;
      state.modal = null;
      renderModal();
    }
    const previousView = state.view;
    /* v2.0.3: remember the selected game card + vertical scroll of the store
       page before leaving it (or before a mouse genre/search/ranking change). */
    if (state.view === 'browse' && window.GamepadUI && typeof GamepadUI.rememberBrowsePage === 'function') {
      const sameBrowse = route.name === 'browse'
        && String(state.browse.cat || '5') === String(route.cat || '5')
        && String(state.browse.q || '') === String(route.q || '')
        && normalizeRanking(state.browse.ranking) === normalizeRanking(route.rank);
      if (!sameBrowse) GamepadUI.rememberBrowsePage();
    }
    /* v2.0.4 / v2.2.0: leaving an online detail for another big page keeps the
       detail route and its vertical scroll, so RT/LT back to 商城 (or 收藏)
       returns to that game page instead of only its card in the list. */
    if (previousView === 'detail' && state.detail && state.detail.mode === 'online'
        && (route.name === 'library' || route.name === 'downloads' || route.name === 'favorites' || route.name === 'browse' || route.name === 'store')) {
      const mainNow = document.getElementById('main');
      const detailMemory = {
        id: String(state.detail.id),
        path: '/game/' + encodeURIComponent(String(state.detail.id)),
        scrollTop: mainNow ? mainNow.scrollTop : 0
      };
      if (state.detail.origin === 'store' && route.name !== 'browse' && route.name !== 'store') state.lastStoreDetail = detailMemory;
      if (state.detail.origin === 'favorites' && route.name !== 'favorites') state.lastFavoritesDetail = detailMemory;
    }
    if (route.name === 'browse') state.lastStoreDetail = null;
    if (route.name === 'home') {
      if (!state.libraryLoaded) {
        pendingHomeWait = true;
        return;
      }
      const target = state.library.items.length > 0 ? '/library' : '/browse';
      try {
        window.history.replaceState(null, '', '#' + target);
      } catch (e) {
        window.location.hash = target;
        return;
      }
      await handleRouteChange();
      return;
    }
    if (route.name === 'store') {
      // The old Store "home" page is gone. /store is only a legacy alias that
      // lands on the first unified catalog page: 全部游戏 (#/browse).
      try {
        window.history.replaceState(null, '', '#/browse');
      } catch (e) {
        window.location.hash = '/browse';
        return;
      }
      await handleRouteChange();
      return;
    }
    if (route.name === 'browse') {
      state.view = 'browse';
      const b = state.browse;
      const nextCat = String(route.cat || '5');
      const nextQ = route.q || '';
      const nextRank = normalizeRanking(route.rank);
      state.lastBrowsePath = browseHash(nextCat, nextQ, nextRank);
      const changed = String(b.cat) !== nextCat || String(b.q) !== nextQ || normalizeRanking(b.ranking) !== nextRank;
      b.cat = nextCat;
      b.q = nextQ;
      b.ranking = nextRank;
      state.ranking = nextRank;
      if (previousView !== 'browse' && previousView !== 'store' && window.GamepadUI && typeof GamepadUI.armBrowseRestore === 'function') {
        GamepadUI.armBrowseRestore();
      }
      if (changed || !b.list.length || b.error) {
        renderMain({ resetScroll: true });
        await loadBrowse(false, false);
      } else {
        renderMain({ resetScroll: true });
        updateTopbarView();
      }
      return;
    }
    if (route.name === 'library') {
      state.view = 'library';
      resetLibraryHero();
      renderMain({ resetScroll: true });
      refreshAppStore();
      return;
    }
    if (route.name === 'downloads') {
      state.view = 'downloads';
      renderMain({ resetScroll: true });
      refreshAppStore();
      requestDownloadsSync();
      return;
    }
    if (route.name === 'favorites') {
      state.view = 'favorites';
      state.lastFavoritesDetail = null;
      renderMain({ resetScroll: true });
      refreshAppStore();
      return;
    }
    if (route.name === 'game') {
      const prev = previousView;
      /* A tab switch (RT/LT or topbar icon) is the only way to jump from one
         online detail to another tab's remembered detail. The hint tells the
         two tab memories apart when both point at the same game id. */
      const fromStoreTab = tabHint ? tabHint === 'store' : (prev === 'library' || prev === 'downloads');
      const fromFavoritesTab = tabHint ? tabHint === 'favorites' : (prev === 'library' || prev === 'downloads');
      const returnStoreDetail = !!(state.lastStoreDetail && String(state.lastStoreDetail.id) === String(route.id)
        && fromStoreTab);
      const returnFavoritesDetail = !!(state.lastFavoritesDetail && String(state.lastFavoritesDetail.id) === String(route.id)
        && fromFavoritesTab && !returnStoreDetail);
      if (returnStoreDetail) {
        state.detailOrigin = 'store';
        state.pendingDetailScroll = { id: String(route.id), scrollTop: Number(state.lastStoreDetail.scrollTop) || 0 };
      } else if (returnFavoritesDetail) {
        state.detailOrigin = 'favorites';
        state.pendingDetailScroll = { id: String(route.id), scrollTop: Number(state.lastFavoritesDetail.scrollTop) || 0 };
      } else {
        state.pendingDetailScroll = null;
        if (prev === 'library') state.detailOrigin = 'library';
        else if (prev === 'store' || prev === 'browse') state.detailOrigin = 'store';
        else if (prev === 'favorites') state.detailOrigin = 'favorites';
        /* Opening a new game from a list replaces that tab's remembered
           detail; the other tab keeps its own memory untouched. */
        if (prev === 'store' || prev === 'browse') state.lastStoreDetail = null;
        if (prev === 'favorites') state.lastFavoritesDetail = null;
      }
      state.view = 'detail';
      loadGameRoute(route.id, state.detailOrigin || 'store');
      return;
    }
    if (route.name === 'local') {
      state.view = 'detail';
      state.detailOrigin = 'library';
      loadLocalRoute(route.id);
      return;
    }
    navigate(defaultHomePath());
  }

  /* ---------- home / online ---------- */
  async function loadHome(force, silent) {
    if (state.home && !force && !state.homeError && state.homeRanking === state.ranking) {
      if (state.view === 'store') renderMain({ keepScroll: true });
      return;
    }
    const token = ++state.homeToken;
    const hadHome = !!state.home;
    state.homeLoading = true;
    state.homeLoadingMore = false;
    state.homeError = '';
    if (state.view === 'store' && !hadHome) renderMain({});
    try {
      const data = await requestGameList({ cat: ODE_TOPIC_GAMES, page: 1, size: 24, ranking: state.ranking }, !!force);
      if (token !== state.homeToken) return;
      state.home = data;
      state.homeRanking = state.ranking;
      state.homePage = 1;
      state.homeTotal = Number(data.Numberofarticlescount) || (data.list || []).length;
      state.homeLoading = false;
      state.homeError = '';
      state.categories = data.parentList || [];
      if (state.view === 'store') renderMain({ keepScroll: hadHome });
      if (hadHome && force && !silent) showToast('已刷新', 'success', 1800);
    } catch (err) {
      if (token !== state.homeToken) return;
      state.homeLoading = false;
      state.homeError = humanError(err);
      if (hadHome && silent) {
        state.ranking = state.homeRanking || '';
        state.homeError = '';
        if (state.view === 'store') renderMain({ keepScroll: true });
        showToast('加载失败', 'error', 2600);
        return;
      }
      if (state.view === 'store') {
        if (hadHome) { showToast('刷新失败：' + state.homeError, 'error'); renderMain({ keepScroll: true }); }
        else renderMain({});
      }
    }
  }

  function updateInfiniteFooter(id, loading, hasMore) {
    const el = document.getElementById(id);
    if (!el) return;
    const holder = document.createElement('div');
    holder.innerHTML = renderInfiniteFooter(loading, hasMore, id);
    if (holder.firstElementChild) el.replaceWith(holder.firstElementChild);
  }

  async function loadMoreHome() {
    if (state.view !== 'store' || state.homeLoading || state.homeLoadingMore || !state.home || !Array.isArray(state.home.list)) return;
    const page = Number(state.homePage) || 1;
    const total = Number(state.homeTotal) || 0;
    if (total && state.home.list.length >= total) return;
    const token = state.homeToken;
    const ranking = state.ranking;
    state.homeLoadingMore = true;
    updateInfiniteFooter('home-load-more', true, true);
    try {
      const data = await requestGameList({ cat: ODE_TOPIC_GAMES, page: page + 1, size: 24, ranking: ranking }, false);
      if (token !== state.homeToken) return;
      state.homeLoadingMore = false;
      if (ranking !== state.ranking || state.view !== 'store' || !state.home) return;
      const existing = new Set((state.home.list || []).map(function (g) { return String(g.id); }));
      const newItems = (data.list || []).filter(function (g) { if (existing.has(String(g.id))) return false; existing.add(String(g.id)); return true; });
      newItems.forEach(function (g) { state.home.list.push(g); });
      state.homePage = page + 1;
      state.homeTotal = Number(data.Numberofarticlescount) || state.homeTotal || state.home.list.length;
      if (!newItems.length) state.homeTotal = state.home.list.length;
      const grid = document.querySelector('#home-games .game-grid');
      if (grid && newItems.length) grid.insertAdjacentHTML('beforeend', newItems.map(renderGameCard).join(''));
      updateInfiniteFooter('home-load-more', false, state.home.list.length < state.homeTotal);
      if (newItems.length) scheduleCardWindowing(0);
      scheduleAutoFill();
    } catch (err) {
      if (token !== state.homeToken) return;
      state.homeLoadingMore = false;
      if (state.view === 'store') {
        updateInfiniteFooter('home-load-more', false, state.home.list.length < (Number(state.homeTotal) || 0));
        showToast('加载失败', 'error', 2600);
      }
    }
  }

  async function loadBrowse(force, preserveScroll) {
    const b = state.browse;
    const ranking = normalizeRanking(b.ranking);
    const key = String(b.cat || '5') + '|' + String(b.q || '') + '|' + ranking;
    const token = ++b.token;
    b.loading = true;
    b.loadingMore = false;
    b.error = '';
    b.page = 1;
    b.list = [];
    b.total = 0;
    b.loadedKey = key;
    if (state.view === 'browse') renderMain({ resetScroll: !preserveScroll });
    try {
      const data = await requestGameList({ cat: b.cat || '5', s: b.q || '', page: 1, size: 24, ranking: ranking }, !!force);
      if (token !== b.token || key !== (String(b.cat || '5') + '|' + String(b.q || '') + '|' + normalizeRanking(b.ranking))) return;
      b.parentList = data.parentList || b.parentList || [];
      b.total = Number(data.Numberofarticlescount) || 0;
      b.pageSize = Number(data.pageSize) || 24;
      b.list = data.list || [];
      b.loading = false;
      b.error = '';
      if (state.view === 'browse') renderMain({ keepScroll: !!preserveScroll, focusInitial: true });
      else updateTopbarView();
    } catch (err) {
      if (token !== b.token) return;
      b.loading = false;
      b.error = humanError(err);
      if (state.view === 'browse') renderMain({ keepScroll: !!preserveScroll });
    }
  }

  async function loadMoreBrowse() {
    const b = state.browse;
    if (b.loading || b.loadingMore || b.list.length >= b.total) return;
    const ranking = normalizeRanking(b.ranking);
    const key = String(b.cat || '5') + '|' + String(b.q || '') + '|' + ranking;
    const token = b.token;
    const nextPage = b.page + 1;
    b.loadingMore = true;
    if (state.view === 'browse') updateInfiniteFooter('browse-load-more', true, true);
    try {
      const data = await requestGameList({ cat: b.cat || '5', s: b.q || '', page: nextPage, size: b.pageSize || 24, ranking: ranking }, false);
      if (token !== b.token || key !== (String(b.cat || '5') + '|' + String(b.q || '') + '|' + normalizeRanking(b.ranking))) return;
      b.loadingMore = false;
      if (state.view !== 'browse') return;
      const existing = new Set(b.list.map(function (g) { return String(g.id); }));
      const newItems = (data.list || []).filter(function (g) { if (existing.has(String(g.id))) return false; existing.add(String(g.id)); return true; });
      newItems.forEach(function (g) { b.list.push(g); });
      b.page = nextPage;
      b.total = Number(data.Numberofarticlescount) || b.total;
      if (!newItems.length) b.total = b.list.length;
      const grid = document.querySelector('.browse-page .browse-body .game-grid');
      if (grid && newItems.length) grid.insertAdjacentHTML('beforeend', newItems.map(renderGameCard).join(''));
      updateInfiniteFooter('browse-load-more', false, b.list.length < b.total);
      if (newItems.length) scheduleCardWindowing(0);
      scheduleAutoFill();
    } catch (err) {
      if (token !== b.token) return;
      b.loadingMore = false;
      if (state.view === 'browse') {
        updateInfiniteFooter('browse-load-more', false, b.list.length < b.total);
        showToast('加载失败', 'error', 2600);
      }
    }
  }

  function submitGlobalSearch() {
    const input = document.getElementById('global-search');
    if (!input) return;
    const q = cleanInline(input.value);
    if (state.view === 'library') {
      state.library.query = q;
      updateLibraryGridOnly();
      input.blur();
      closeGlobalSearch(false);
      return;
    }
    if (!q) {
      if (state.view === 'browse' && state.browse.q) navigate(browseHash(state.browse.cat, '', state.ranking));
      else if (state.view !== 'store' && state.view !== 'browse' && state.view !== 'detail') navigate('/browse');
      closeGlobalSearch(false);
      return;
    }
    saveSearchHistory(q);
    input.blur();
    closeGlobalSearch(false);
    navigate(browseHash('5', q, state.ranking));
  }

  function openCategory(cat, keepSearch) {
    const q = keepSearch ? (state.browse.q || '') : '';
    navigate(browseHash(String(cat || '5'), q, state.ranking));
  }

  /* ---------- detail loading ---------- */
  function loadGameRoute(id, origin) {
    const token = ++state.detail.token;
    const existing = findGame(id) || null;
    state.detail = {
      mode: 'online', id: String(id), loading: true, error: '', game: existing, detail: null,
      packages: [], allPackages: [], omitted: 0, expanded: false, mediaIndex: 0, localId: null, local: null,
      token: token, origin: origin || 'store'
    };
    renderMain({ resetScroll: true });
    Promise.all([requestGameDetail(id), requestGamePackages(id)]).then(function (results) {
      if (state.detail.token !== token || state.view !== 'detail' || state.detail.mode !== 'online') return;
      const detail = results[0];
      const down = results[1];
      const merged = Object.assign({}, existing || {}, detail, { id: detail.id != null ? detail.id : id });
      rememberGame(merged);
      const all = down && Array.isArray(down.list) ? down.list : [];
      const valid = all.filter(isInstallablePackageRow);
      state.detail.loading = false;
      state.detail.game = merged;
      state.detail.detail = detail;
      state.detail.allPackages = all;
      state.detail.packages = valid;
      state.detail.omitted = all.length - valid.length;
      state.detail.error = '';
      const pendingScroll = state.pendingDetailScroll && String(state.pendingDetailScroll.id) === String(id) ? state.pendingDetailScroll : null;
      state.pendingDetailScroll = null;
      renderMain({ keepScroll: true, focusInitial: true });
      if (pendingScroll) {
        const main = document.getElementById('main');
        if (main) main.scrollTop = Math.max(0, Math.min(main.scrollHeight, Number(pendingScroll.scrollTop) || 0));
      }
      updateTopbarView();
    }).catch(function (err) {
      if (state.detail.token !== token) return;
      state.detail.loading = false;
      state.detail.error = humanError(err);
      state.pendingDetailScroll = null;
      if (state.view === 'detail') renderMain({ keepScroll: true });
    });
  }

  /* ---------- v1.9: local library health, repair, options, shortcuts & backup ---------- */
  function isAppBackground() {
    try {
      if (document.hidden) return true;
      const win = remote.getCurrentWindow();
      if (win && typeof win.isFocused === 'function' && !win.isFocused()) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  function refreshLibraryHealth() {
    const map = {};
    (state.library.items || []).forEach(function (item) { map[String(item.id)] = localHealthOf(item); });
    state.libraryHealth = map;
    return map;
  }

  function healthForLocal(local) {
    if (!local) return { ok: false, status: 'missing', label: '路径失效' };
    const id = String(local.id);
    return state.libraryHealth[id] || localHealthOf(local);
  }

  function invalidLocalItems() {
    return (state.library.items || []).filter(function (item) { return !healthForLocal(item).ok; });
  }

  function updateDiskUsageDom() {
    document.querySelectorAll('[data-disk-usage-id]').forEach(function (el) {
      el.textContent = diskUsageText(state.diskUsage[String(el.getAttribute('data-disk-usage-id'))]);
    });
  }

  async function ensureLocalDiskUsage(localId, force) {
    const id = String(localId);
    const local = findLocalById(localId) || (state.detail.local && String(state.detail.local.id) === id ? state.detail.local : null);
    if (!local) return null;
    const prev = state.diskUsage[id];
    if (!force && prev && (prev.loading || Date.now() - (Number(prev.at) || 0) < 60000)) return prev;
    const health = localHealthOf(local);
    if (!health.ok) {
      state.diskUsage[id] = { loading: false, bytes: null, files: 0, error: health.label, at: Date.now(), folder: gameFolderOf(local) };
      updateDiskUsageDom();
      return state.diskUsage[id];
    }
    const folder = gameFolderOf(local);
    state.diskUsage[id] = { loading: true, bytes: null, files: 0, error: '', at: 0, folder: folder };
    updateDiskUsageDom();
    try {
      const usage = await directoryUsageBytes(folder);
      state.diskUsage[id] = { loading: false, bytes: usage.bytes, files: usage.files, partial: usage.partial, error: '', at: Date.now(), folder: folder };
    } catch (e) {
      state.diskUsage[id] = { loading: false, bytes: null, files: 0, error: String(e && e.message || e), at: Date.now(), folder: folder };
    }
    updateDiskUsageDom();
    if (state.modal && state.modal.type === 'library-health') renderModal();
    return state.diskUsage[id];
  }

  function findExeInFolder(root, baseName, maxDepth) {
    if (!root || !nodeFs.existsSync(root)) return '';
    const wanted = String(baseName || '').toLowerCase();
    const skip = /^(redist|_commonredist|__installer|directx|support|vcredist|dotnet|installers?|unins\d*)$/i;
    const queue = [{ dir: root, depth: 0 }];
    let seen = 0;
    while (queue.length && seen < 6000) {
      const cur = queue.shift();
      let entries;
      try { entries = nodeFs.readdirSync(cur.dir, { withFileTypes: true }); } catch (e) { continue; }
      for (let i = 0; i < entries.length; i += 1) {
        const ent = entries[i]; seen += 1;
        const full = nodePath.join(cur.dir, ent.name);
        if (ent.isDirectory()) {
          if (cur.depth < (maxDepth || 2) && !skip.test(ent.name)) queue.push({ dir: full, depth: cur.depth + 1 });
        } else if (ent.isFile() && /\.exe$/i.test(ent.name)) {
          if (!wanted || ent.name.toLowerCase() === wanted) return full;
        }
      }
    }
    return '';
  }

  function openRepairLocalModal(localId) {
    refreshLibraryHealth();
    const local = findLocalById(localId) || (state.detail.local && String(state.detail.local.id) === String(localId) ? state.detail.local : null);
    if (!local) { showToast('找不到这条本地游戏记录', 'error'); return; }
    const health = healthForLocal(local);
    state.modal = {
      type: 'repair-local', token: ++state.modalToken, localId: String(local.id), title: local.title || local.taskname || '本地游戏',
      installpath: local.installpath || '', openPath: local.openPath || '', status: health.status, statusLabel: health.label, error: '', busy: false
    };
    renderModal();
  }

  function openLocalOptionsModal(localId) {
    refreshLibraryHealth();
    const local = findLocalById(localId) || (state.detail.local && String(state.detail.local.id) === String(localId) ? state.detail.local : null);
    if (!local) { showToast('找不到这条本地游戏记录', 'error'); return; }
    const prefs = gamePrefsFor(local);
    state.modal = {
      type: 'local-options', token: ++state.modalToken, localId: String(local.id), title: local.title || local.taskname || '本地游戏',
      args: prefs.args || '', shortcutPath: local.ShortcutKeyPath || prefs.shortcutPath || '', message: '', error: '', busy: false
    };
    renderModal();
  }

  function openLibraryHealthModal() {
    refreshLibraryHealth();
    state.modal = { type: 'library-health', token: ++state.modalToken, error: '' };
    renderModal();
  }

  function openCleanupInvalidModal(ids, returnToHealth) {
    refreshLibraryHealth();
    const all = invalidLocalItems();
    const wanted = (Array.isArray(ids) ? ids : [ids]).map(String);
    const items = all.filter(function (item) { return wanted.length && wanted.indexOf(String(item.id)) >= 0; });
    if (!items.length) { showToast('没有可清理的失效记录', 'info', 2400); return; }
    state.modal = { type: 'cleanup-invalid', token: ++state.modalToken, ids: items.map(function (i) { return String(i.id); }), titles: items.map(function (i) { return displayTitle(i.title || i.taskname || '本地游戏'); }), returnToHealth: !!returnToHealth, busy: false, error: '' };
    renderModal();
  }

  async function confirmCleanupInvalid() {
    const m = state.modal;
    if (!m || m.type !== 'cleanup-invalid' || m.busy) return;
    refreshLibraryHealth();
    const stillInvalid = invalidLocalItems().filter(function (item) { return m.ids.indexOf(String(item.id)) >= 0; });
    if (!stillInvalid.length) { closeModal(); showToast('记录已不存在或路径已恢复', 'info', 2400); return; }
    m.busy = true; m.error = '';
    renderModal();
    try {
      const res = await deleteLocalRecords(stillInvalid.map(function (i) { return Number(i.id); }));
      stillInvalid.forEach(function (i) { delete state.diskUsage[String(i.id)]; });
      state.library.items = (state.library.items || []).filter(function (item) { return !stillInvalid.some(function (i) { return String(i.id) === String(item.id); }); });
      refreshLibraryHealth();
      refreshAppStore();
      const removedDetail = state.view === 'detail' && state.detail.mode === 'local' && stillInvalid.some(function (i) { return String(i.id) === String(state.detail.localId); });
      if (removedDetail) {
        closeModal();
        navigate('/library');
        showToast('已清理 ' + (res.changes || stillInvalid.length) + ' 条失效记录', 'success', 2800);
        return;
      }
      if (m.returnToHealth) openLibraryHealthModal();
      else closeModal();
      if (state.view === 'library') renderMain({ keepScroll: true });
      showToast('已清理 ' + (res.changes || stillInvalid.length) + ' 条失效记录', 'success', 2800);
    } catch (e) {
      m.busy = false; m.error = '清理失败：' + String(e && e.message || e);
      renderModal();
    }
  }

  async function browseRepairFolder() {
    const m = state.modal;
    if (!m || m.type !== 'repair-local') return;
    try {
      const res = await remote.dialog.showOpenDialog(remote.getCurrentWindow(), { title: '选择游戏安装文件夹', properties: ['openDirectory'] });
      if (!res || res.canceled || !res.filePaths || !res.filePaths[0]) return;
      m.installpath = res.filePaths[0];
      const local = findLocalById(m.localId);
      const oldOpen = String((local && local.openPath) || m.openPath || '');
      const candidates = [];
      if (oldOpen) {
        if (!nodePath.isAbsolute(oldOpen)) candidates.push(nodePath.join(m.installpath, oldOpen));
        candidates.push(nodePath.join(m.installpath, nodePath.basename(oldOpen)));
      }
      let found = '';
      for (let i = 0; i < candidates.length; i += 1) { try { if (nodeFs.statSync(candidates[i]).isFile()) { found = candidates[i]; break; } } catch (e) { /* try next */ } }
      if (!found && oldOpen) found = findExeInFolder(m.installpath, nodePath.basename(oldOpen), 2);
      if (found) {
        m.openPath = nodePath.relative(m.installpath, found).replace(/\//g, '\\');
        m.error = '';
      } else {
        m.openPath = '';
        m.error = '未在该文件夹中找到 ' + (oldOpen ? nodePath.basename(oldOpen) : '启动程序') + '，请点击「选择启动程序」手动指定 exe。';
      }
      renderModal();
    } catch (e) { m.error = '选择文件夹失败：' + String(e && e.message || e); renderModal(); }
  }

  async function browseRepairExe() {
    const m = state.modal;
    if (!m || m.type !== 'repair-local') return;
    try {
      const res = await remote.dialog.showOpenDialog(remote.getCurrentWindow(), { title: '选择游戏启动程序', properties: ['openFile'], filters: [{ name: 'Windows 程序', extensions: ['exe', 'bat', 'cmd', 'lnk'] }] });
      if (!res || res.canceled || !res.filePaths || !res.filePaths[0]) return;
      const chosen = res.filePaths[0];
      m.installpath = nodePath.dirname(chosen);
      m.openPath = nodePath.basename(chosen);
      m.error = '';
      renderModal();
    } catch (e) { m.error = '选择启动程序失败：' + String(e && e.message || e); renderModal(); }
  }

  async function saveLocalRepair() {
    const m = state.modal;
    if (!m || m.type !== 'repair-local' || m.busy) return;
    const local = findLocalById(m.localId);
    if (!local) { m.error = '找不到这条本地游戏记录'; renderModal(); return; }
    const installInput = document.getElementById('repair-install-path');
    const openInput = document.getElementById('repair-open-path');
    let install = String(installInput ? installInput.value : m.installpath || '').trim();
    let open = String(openInput ? openInput.value : m.openPath || '').trim();
    if (!install || !nodePath.isAbsolute(install)) { m.error = '请填写完整的安装目录绝对路径'; renderModal(); return; }
    let exe = '';
    if (open) { try { exe = nodePath.resolve(install, open); } catch (e) { exe = ''; } }
    let stat = null;
    try { stat = exe ? nodeFs.statSync(exe) : null; } catch (e) { stat = null; }
    if (!stat || !stat.isFile()) { m.error = '找不到启动文件。请确认「启动程序」相对于安装目录正确，或点击「选择启动程序」指定 exe。'; renderModal(); return; }
    if (nodePath.isAbsolute(open)) {
      const rel = nodePath.relative(install, open);
      if (rel && !rel.startsWith('..') && !nodePath.isAbsolute(rel)) open = rel;
      else { install = nodePath.dirname(exe); open = nodePath.basename(exe); }
    }
    open = open.replace(/\//g, '\\');
    exe = nodePath.resolve(install, open);
    const oldKey = localExeKey(local);
    const newKey = exe.toLowerCase();
    m.busy = true; m.error = '';
    renderModal();
    try {
      const res = await updateLocalRecord(local.id, { installpath: install, openPath: open });
      if (!res.changes) throw new Error('没有更新到本地游戏记录');
      if (oldKey && oldKey !== newKey) {
        if (window.ReviewStore && typeof ReviewStore.moveKey === 'function') ReviewStore.moveKey(oldKey, newKey);
        if (window.PlaytimeTracker && typeof PlaytimeTracker.renameKey === 'function') PlaytimeTracker.renameKey(oldKey, newKey);
        migrateGamePrefsKey(oldKey, newKey);
      }
      local.installpath = install; local.openPath = open;
      if (state.detail.local && String(state.detail.local.id) === String(local.id)) state.detail.local = local;
      delete state.diskUsage[String(local.id)];
      m.busy = false;
      closeModal();
      refreshLibraryHealth();
      refreshAppStore();
      if (state.view === 'detail' && state.detail.mode === 'local') renderMain({ keepScroll: true });
      else if (state.view === 'library') renderMain({ keepScroll: true });
      showToast('路径已修复，可以重新启动游戏', 'success', 2800);
      if (local.ShortcutKeyPath) {
        rebuildLocalShortcut(local, gamePrefsFor(local).args).then(function () { refreshAppStore(); }).catch(function () { /* user can rebuild from options */ });
      }
    } catch (e) {
      m.busy = false; m.error = '保存失败：' + String(e && e.message || e);
      renderModal();
    }
  }

  async function saveLocalOptions(silent) {
    const m = state.modal;
    if (!m || m.type !== 'local-options') return false;
    const local = findLocalById(m.localId);
    if (!local) { m.error = '找不到这条本地游戏记录'; renderModal(); return false; }
    const input = document.getElementById('local-launch-args');
    const args = String(input ? input.value : m.args || '').replace(/[\r\n]/g, ' ').trim().slice(0, 2000);
    const ok = setGamePrefsFor(local, { args: args });
    m.args = args;
    if (!ok) { m.error = '启动参数保存失败，请检查用户数据目录写入权限。'; renderModal(); return false; }
    if (!silent) { closeModal(); showToast('启动参数已保存', 'success', 2400); if (state.view === 'detail' && state.detail.mode === 'local') renderMain({ keepScroll: true }); }
    return true;
  }

  async function rebuildShortcutFromOptions() {
    const m = state.modal;
    if (!m || m.type !== 'local-options' || m.busy) return;
    const local = findLocalById(m.localId);
    if (!local) return;
    const input = document.getElementById('local-launch-args');
    const args = String(input ? input.value : m.args || '').replace(/[\r\n]/g, ' ').trim().slice(0, 2000);
    setGamePrefsFor(local, { args: args });
    m.args = args; m.busy = true; m.error = ''; m.message = '正在重建快捷方式…';
    renderModal();
    try {
      const res = await rebuildLocalShortcut(local, args);
      m.busy = false; m.shortcutPath = res.path;
      m.message = '桌面快捷方式已重建：' + res.path + (res.dbUpdated ? '' : '（仅保存于本机设置）');
      renderModal();
      refreshAppStore();
      showToast('桌面快捷方式已重建', 'success', 2800);
    } catch (e) {
      m.busy = false; m.message = ''; m.error = '重建快捷方式失败：' + String(e && e.message || e);
      renderModal();
    }
  }

  function openSaveDirsModal(localId) {
    const local = findLocalById(localId) || (state.detail.local && String(state.detail.local.id) === String(localId) ? state.detail.local : null);
    state.modal = { type: 'save-dirs', token: ++state.modalToken, localId: local ? String(local.id) : '', title: local ? (local.title || local.taskname || '本地游戏') : '' };
    renderModal();
  }

  async function openSaveDirAction(kind) {
    const m = state.modal;
    const localId = m && m.type === 'save-dirs' ? m.localId : '';
    const local = localId ? findLocalById(localId) : null;
    const entries = saveDirectoryEntriesFor(local);
    const entry = entries.find(function (e) { return e.kind === kind; });
    if (!entry || !entry.path) { showToast('未找到对应目录', 'error', 2400); return; }
    if (!nodeFs.existsSync(entry.path)) { showToast('目录不存在：' + entry.path, 'error', 3200); return; }
    try {
      const err = await remote.shell.openPath(entry.path);
      if (err) showToast('打开失败：' + err, 'error', 3200);
    } catch (e) { showToast('打开失败：' + String(e && e.message || e), 'error', 3200); }
  }

  /* ---------- local data backup / restore ---------- */
  function backupDocumentPath() {
    const now = new Date();
    const p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    const stamp = now.getFullYear() + p2(now.getMonth() + 1) + p2(now.getDate()) + '-' + p2(now.getHours()) + p2(now.getMinutes());
    let docs = '';
    try { docs = remote.app.getPath('documents'); } catch (e) { docs = process.env.USERPROFILE || ''; }
    return nodePath.join(docs, 'ODE-GameCenter-Backup-' + stamp + '.json');
  }

  function backupCounts(backup) {
    const d = backup && backup.data || {};
    const pg = d.playtime && d.playtime.games && typeof d.playtime.games === 'object' ? d.playtime.games : {};
    const rv = d.reviews && d.reviews.games && typeof d.reviews.games === 'object' ? d.reviews.games : {};
    const fv = d.favorites && d.favorites.games && typeof d.favorites.games === 'object' ? d.favorites.games : {};
    const gp = d.gamePrefs && d.gamePrefs.games && typeof d.gamePrefs.games === 'object' ? d.gamePrefs.games : {};
    let seconds = 0;
    Object.keys(pg).forEach(function (k) { seconds += Math.max(0, Number(pg[k] && pg[k].totalSeconds) || 0); });
    return { playtimeGames: Object.keys(pg).length, playtimeSeconds: seconds, reviews: Object.keys(rv).length, favorites: Object.keys(fv).length, gameOptions: Object.keys(gp).length, searchHistory: Array.isArray(d.searchHistory) ? d.searchHistory.length : 0 };
  }

  async function collectBackupData() {
    if (window.PlaytimeTracker && typeof PlaytimeTracker.flush === 'function') { try { await PlaytimeTracker.flush(); } catch (e) { /* export current in-memory state anyway */ } }
    const dir = epicUserDataDir();
    let playtime = readJsonFileSafe(nodePath.join(dir, 'epic-ode-playtime.json'));
    if (!playtime || typeof playtime !== 'object') {
      const dbg = window.PlaytimeTracker ? PlaytimeTracker.debugState() : { games: {}, activeSessions: [] };
      playtime = { version: 1, games: dbg.games || {}, activeSessions: dbg.activeSessions || [] };
    }
    let reviews = readJsonFileSafe(nodePath.join(dir, 'epic-ode-reviews.json'));
    if (!reviews || typeof reviews !== 'object' || !reviews.games) {
      reviews = { version: 1, games: window.ReviewStore ? ReviewStore.all() : {} };
    }
    /* v2.2.0: favorites live next to the other local app data. */
    let favorites = readJsonFileSafe(nodePath.join(dir, 'epic-ode-favorites.json'));
    if (!favorites || typeof favorites !== 'object' || !favorites.games) {
      favorites = { version: 1, games: window.FavoriteStore ? FavoriteStore.all() : {} };
    }
    const gamePrefs = state.gamePrefs && state.gamePrefs.games ? state.gamePrefs : { version: 1, games: {} };
    let prefs = {};
    let history = [];
    try { prefs = JSON.parse(localStorage.getItem(EPIC_PREF_KEY) || '{}') || {}; } catch (e) { prefs = {}; }
    try { const h = JSON.parse(localStorage.getItem('epicOde.history.v1') || '[]'); history = Array.isArray(h) ? h.slice(0, 8) : []; } catch (e) { history = []; }
    const uiPrefs = readUiPrefs();
    return {
      format: 'ode-game-center-local-backup', version: 1, app: 'ODE Game Center',
      appVersion: (window.__ODE_GC_VERSION__ || {}).version || '',
      exportedAt: new Date().toISOString(),
      data: { playtime: { version: 1, games: playtime.games || {}, activeSessions: Array.isArray(playtime.activeSessions) ? playtime.activeSessions : [] }, reviews: { version: 1, games: reviews.games || {} }, favorites: { version: 1, games: favorites.games || {} }, uiPrefs: uiPrefs || {}, gamePrefs: cleanGamePrefs(gamePrefs), prefs: prefs, searchHistory: history }
    };
  }

  async function exportLocalBackupTo(filePath) {
    let target = String(filePath || '').trim();
    if (!target) throw new Error('未选择保存位置');
    if (!/\.json$/i.test(target)) target += '.json';
    const backup = await collectBackupData();
    writeJsonAtomic(target, backup);
    const counts = backupCounts(backup);
    return { path: target, bytes: nodeFs.statSync(target).size, counts: counts };
  }

  async function exportLocalBackup() {
    try {
      let res = null;
      try { res = await remote.dialog.showSaveDialog(remote.getCurrentWindow(), { title: '导出本地数据备份', defaultPath: backupDocumentPath(), filters: [{ name: 'JSON 备份', extensions: ['json'] }] }); }
      catch (e) { showToast('无法打开保存对话框：' + String(e && e.message || e), 'error', 3600); return; }
      if (!res || res.canceled || !res.filePath) return;
      const out = await exportLocalBackupTo(res.filePath);
      showToast('已导出本地备份：' + nodePath.basename(out.path) + '（' + out.counts.playtimeGames + ' 款游玩记录，' + out.counts.reviews + ' 条评价，' + out.counts.favorites + ' 款收藏）', 'success', 5200);
    } catch (e) { showToast('导出失败：' + String(e && e.message || e), 'error', 4200); }
  }

  function validateBackupObject(raw) {
    if (!raw || typeof raw !== 'object' || raw.format !== 'ode-game-center-local-backup' || Number(raw.version) !== 1 || !raw.data || typeof raw.data !== 'object') throw new Error('不是有效的 ODE Game Center 本地数据备份文件');
    const d = raw.data;
    const src = d.playtime && typeof d.playtime === 'object' && d.playtime.games && typeof d.playtime.games === 'object' ? d.playtime : null;
    const cleanPt = { version: 1, games: {}, activeSessions: [] };
    if (src) Object.keys(src.games).forEach(function (key) {
      if (!isSafeDataKey(key)) return;
      const e = src.games[key] || {};
      cleanPt.games[key] = { exeKey: key, title: String(e.title || '').slice(0, 300), taskName: String(e.taskName || '').slice(0, 300), totalSeconds: Math.max(0, Number(e.totalSeconds) || 0), playCount: Math.max(0, Number(e.playCount) || 0), lastPlayedAt: Math.max(0, Number(e.lastPlayedAt) || 0), sessions: Array.isArray(e.sessions) ? e.sessions.slice(-20) : [] };
    });
    const cleanRv = { version: 1, games: {} };
    if (d.reviews && d.reviews.games && typeof d.reviews.games === 'object') Object.keys(d.reviews.games).forEach(function (key) {
      if (!isSafeDataKey(key)) return;
      const e = d.reviews.games[key] || {}; const rating = Math.max(0, Math.min(5, Math.round(Number(e.rating) || 0))); const review = String(e.review == null ? '' : e.review).slice(0, 1000);
      if (rating || review.trim()) cleanRv.games[key] = { key: key, title: String(e.title || '').slice(0, 200), rating: rating, review: review, updatedAt: Number(e.updatedAt) || 0 };
    });
    /* Old backups have no favorites section: keep the local favorites untouched
       in that case instead of wiping them. */
    let cleanFv = null;
    if (d.favorites && typeof d.favorites === 'object' && d.favorites.games && typeof d.favorites.games === 'object') {
      cleanFv = { version: 1, games: {} };
      Object.keys(d.favorites.games).forEach(function (key) {
        if (!isSafeDataKey(key)) return;
        const e = d.favorites.games[key] || {};
        const title = String(e.title == null ? '' : e.title).trim().slice(0, 200);
        if (!title) return;
        cleanFv.games[key] = {
          id: String(e.id == null ? key : e.id).slice(0, 80), title: title,
          image: String(e.image == null ? '' : e.image).trim().slice(0, 1000),
          category: String(e.category == null ? '' : e.category).trim().slice(0, 120),
          addedAt: Math.max(0, Number(e.addedAt) || 0)
        };
      });
    }
    const cleanPrefs = (d.prefs && typeof d.prefs === 'object') ? { installPath: String(d.prefs.installPath || ''), downloadPath: String(d.prefs.downloadPath || ''), removeInstaller: d.prefs.removeInstaller !== false, createShortcut: d.prefs.createShortcut !== false } : null;
    const history = Array.isArray(d.searchHistory) ? d.searchHistory.filter(function (s) { return typeof s === 'string'; }).slice(0, 8) : [];
    const ui = (d.uiPrefs && typeof d.uiPrefs === 'object') ? { onboardingSeen: d.uiPrefs.onboardingSeen === true } : {};
    return { format: raw.format, version: 1, exportedAt: String(raw.exportedAt || ''), data: { playtime: cleanPt, reviews: cleanRv, favorites: cleanFv, gamePrefs: cleanGamePrefs(d.gamePrefs), prefs: cleanPrefs, searchHistory: history, uiPrefs: ui } };
  }

  async function stageImportBackupFrom(filePath) {
    const file = String(filePath || '').trim();
    if (!file) throw new Error('未选择备份文件');
    let stat;
    try { stat = nodeFs.statSync(file); } catch (e) { throw new Error('找不到备份文件'); }
    if (!stat.isFile()) throw new Error('所选路径不是文件');
    if (stat.size > 15 * 1024 * 1024) throw new Error('备份文件过大（超过 15 MB）');
    let raw;
    try { raw = JSON.parse(String(nodeFs.readFileSync(file, 'utf8')).replace(/^\uFEFF/, '')); } catch (e) { throw new Error('备份文件不是有效的 JSON'); }
    const backup = validateBackupObject(raw);
    state.modal = { type: 'backup-import', token: ++state.modalToken, path: file, backup: backup, preview: backupCounts(backup), error: '', busy: false };
    renderModal();
    return backupCounts(backup);
  }

  async function pickImportBackup() {
    try {
      let res = null;
      try { res = await remote.dialog.showOpenDialog(remote.getCurrentWindow(), { title: '导入本地数据备份', properties: ['openFile'], filters: [{ name: 'JSON 备份', extensions: ['json'] }] }); }
      catch (e) { showToast('无法打开文件对话框：' + String(e && e.message || e), 'error', 3600); return; }
      if (!res || res.canceled || !res.filePaths || !res.filePaths[0]) return;
      await stageImportBackupFrom(res.filePaths[0]);
    } catch (e) { showToast('导入失败：' + String(e && e.message || e), 'error', 4200); }
  }

  function confirmImportBackup() {
    const m = state.modal;
    if (!m || m.type !== 'backup-import' || m.busy) return;
    m.busy = true; m.error = '';
    try {
      const backup = validateBackupObject(m.backup);
      const data = backup.data;
      if (window.PlaytimeTracker && typeof PlaytimeTracker.replaceData === 'function') PlaytimeTracker.replaceData(data.playtime);
      if (window.ReviewStore && typeof ReviewStore.importData === 'function') ReviewStore.importData(data.reviews);
      if (window.FavoriteStore && typeof FavoriteStore.importData === 'function' && data.favorites) FavoriteStore.importData(data.favorites);
      state.gamePrefs = cleanGamePrefs(data.gamePrefs);
      saveGamePrefs();
      if (data.prefs) {
        state.prefs = Object.assign({}, state.prefs, {
          installPath: data.prefs.installPath || state.prefs.installPath,
          downloadPath: data.prefs.downloadPath || state.prefs.downloadPath,
          removeInstaller: data.prefs.removeInstaller !== false,
          createShortcut: data.prefs.createShortcut !== false
        });
        savePrefs();
      }
      if (data.searchHistory.length) {
        state.searchHistory = data.searchHistory.slice(0, 8);
        try { localStorage.setItem('epicOde.history.v1', JSON.stringify(state.searchHistory)); } catch (e) { /* ignore */ }
      }
      try {
        const existing = readUiPrefs();
        writeJsonAtomic(uiPrefsFile, Object.assign({}, existing, data.uiPrefs));
      } catch (e) { /* ignore */ }
      state.modal = null;
      renderModal();
      updateTopbarView();
      updateDock();
      if (state.view === 'detail' || state.view === 'library' || state.view === 'downloads' || state.view === 'favorites') renderMain({ keepScroll: true });
      const counts = backupCounts(backup);
      showToast('本地数据已恢复：' + counts.playtimeGames + ' 款游玩记录，' + counts.reviews + ' 条评价，' + counts.favorites + ' 款收藏，' + counts.gameOptions + ' 项游戏选项', 'success', 4600);
    } catch (e) {
      m.busy = false; m.error = '恢复失败：' + String(e && e.message || e);
      renderModal();
    }
  }

  function loadLocalRoute(localId) {
    const local = findLocalById(localId);
    state.detail = {
      mode: 'local', localId: String(localId), local: local, loading: false, error: '', token: ++state.detail.token, origin: 'library',
      game: null, detail: null, packages: [], allPackages: [], omitted: 0, mediaIndex: 0
    };
    renderMain({ resetScroll: true });
    if (local) resolveLocalMatch(local);
  }

  function refreshLocalMatchViews() {
    if (state.modal) return;
    if (state.view === 'library') {
      const active = document.activeElement;
      if (active && active.id === 'library-search') updateLibraryGridOnly();
      else renderMain({ keepScroll: true });
    } else if (state.view === 'detail' && state.detail.mode === 'local' && state.detail.local) {
      renderMain({ keepScroll: true });
    }
  }

  async function resolveLocalMatch(local, silent) {
    const id = String(local.id);
    if (Object.prototype.hasOwnProperty.call(state.localMatches, id)) return;
    state.localMatches[id] = undefined;
    const q = titleParts(local.title).main;
    try {
      const data = await requestGameList({ cat: ODE_TOPIC_GAMES, s: q, page: 1, size: 24 }, false);
      const keys = titleKeys(local.title);
      let hit = (data.list || []).find(function (g) { return keysIntersect(keys, titleKeys(g.post_title)); }) || null;
      if (!hit) hit = (data.list || []).find(function (g) { return titleParts(g.post_title).main === q; }) || null;
      state.localMatches[id] = hit;
    } catch (e) {
      state.localMatches[id] = null;
    }
    if (!silent && ((state.view === 'detail' && state.detail.mode === 'local' && String(state.detail.localId) === id) || state.view === 'library')) {
      refreshLocalMatchViews();
    }
  }

  async function preloadLocalMatches() {
    if (state.localMatchesPreloading) {
      state.localMatchesDirty = true;
      return;
    }
    state.localMatchesPreloading = true;
    try {
      do {
        state.localMatchesDirty = false;
        const items = state.library.items || [];
        const pending = items.filter(function (item) { return !Object.prototype.hasOwnProperty.call(state.localMatches, String(item.id)); });
        if (pending.length) {
          await Promise.all(pending.map(function (item) { return resolveLocalMatch(item, true); }));
          refreshLocalMatchViews();
        }
      } while (state.localMatchesDirty);
    } finally {
      state.localMatchesPreloading = false;
    }
  }

  function openGameById(gameId) {
    navigate('/game/' + encodeURIComponent(String(gameId)));
  }

  function openLocalDetail(localId) {
    navigate('/local/' + encodeURIComponent(String(localId)));
  }

  /* v2.2.0: a small display snapshot kept in the favorites file, so the
     收藏 page renders even before any store request finishes. */
  function favoriteEntryFor(game) {
    if (!game) return null;
    const id = game.id == null ? '' : String(game.id);
    const title = cleanInline(game.post_title || game.title || '');
    if (!id || !title) return null;
    return {
      id: id,
      title: title,
      image: gameVisual(game) || '',
      category: cleanInline(game.categories || game.category || ''),
      addedAt: Date.now()
    };
  }

  function retryDetail() {
    const d = state.detail;
    if (d.mode === 'local') loadLocalRoute(d.localId);
    else loadGameRoute(d.id, d.origin);
  }

  /* ---------- library actions ---------- */
  function refreshAppStore() {
    ipc.send('task', { type: 'getAppStoreList', search: '' });
  }

  function launchLocal(localId) {
    const item = findLocalById(localId);
    if (!item) { showToast('找不到这条本地游戏记录，请刷新游戏库。', 'error'); return; }
    const exe = nodePath.resolve(String(item.installpath || ''), String(item.openPath || ''));
    if (!item.openPath || !nodeFs.existsSync(exe)) {
      showToast('找不到游戏启动文件，请先修复路径：' + exe, 'error', 4200);
      openRepairLocalModal(localId);
      return;
    }
    if (item.driverPath != null && String(item.driverPath).trim() !== '') {
      showToast('这个游戏需要 ODE 的专用运行环境，请打开 ODE 原版界面启动。', 'warning', 5200);
      return;
    }
    prepareWindowForGameLaunch();
    if (window.PlaytimeTracker) {
      try { PlaytimeTracker.beginLaunch(item); } catch (e) { /* tracking is best-effort */ }
    }
    if (window.GamepadUI && typeof GamepadUI.refreshSuspension === 'function') GamepadUI.refreshSuspension();
    const launchArgs = gamePrefsFor(item).args;
    if (launchArgs) {
      const args = parseLaunchArgs(launchArgs);
      try {
        const child = nodeChild.spawn(exe, args, { cwd: nodePath.dirname(exe), detached: true, stdio: 'ignore', windowsHide: false });
        child.on('error', function (err) { showToast('启动失败：' + String(err && err.message || err), 'error', 4200); });
        child.unref();
        showToast('正在启动《' + displayTitle(item.title) + '》' + (args.length ? '（自定义参数）' : '') + '…', 'success', 2800);
      } catch (e) {
        showToast('启动失败：' + String(e && e.message || e), 'error', 4200);
      }
    } else {
      ipc.send('task', { type: 'openFilePath', filePath: exe, itemType: item.type || '' });
      showToast('正在通过 ODE 启动《' + displayTitle(item.title) + '》…', 'success', 2800);
    }
  }

  function onPlaytimeChanged(evt) {
    if (!evt) return;
    if (evt.type === 'end') {
      const title = displayTitle(evt.title || '本地游戏');
      const thisRun = window.PlaytimeTracker ? PlaytimeTracker.formatDuration(evt.seconds) : (evt.seconds + ' 秒');
      const total = window.PlaytimeTracker ? PlaytimeTracker.formatDuration(evt.totalSeconds) : '';
      showToast('《' + title + '》+' + thisRun + ' · 累计 ' + total, 'success', 4200);
    }
    if (state.modal) return;
    // Background/idle throttling: do not rebuild the UI while the ODE window
    // is hidden or unfocused; the focus handler below refreshes the view.
    if (isAppBackground() && !(evt.type === 'start' && evt.source === 'app')) return;
    if (state.view === 'library') {
      if (evt.type === 'start') resetLibraryHero();
      const active = document.activeElement;
      if (active && active.id === 'library-search') {
        const grid = document.getElementById('library-grid');
        if (grid) grid.innerHTML = renderLibraryGridHtml();
      } else {
        renderMain({ keepScroll: true });
      }
    } else if (state.view === 'detail' && (state.detail.mode === 'local' || (state.detail.mode === 'online' && !state.detail.loading))) {
      renderMain({ keepScroll: true });
    } else if (state.view === 'downloads' || state.view === 'favorites') {
      renderMain({ keepScroll: true });
    }
  }

  function refreshLivePlaytimeLabels() {
    if (isAppBackground()) return;
    const pt = window.PlaytimeTracker;
    if (!pt || !pt.runningCount()) return;
    document.querySelectorAll('[data-library-card]').forEach(function (card) {
      const item = findLocalById(card.getAttribute('data-local-id'));
      if (!item) return;
      const info = pt.summaryForLocal(item);
      if (!info.running) return;
      const node = card.querySelector('.lib-stats span');
      if (node) node.textContent = libraryPlaytimeLine(info);
    });
    if (state.view === 'library') {
      const heroItems = orderedLibraryItems();
      if (heroItems.length) {
        const heroItem = heroItems[Math.max(0, Math.min(Number(state.libHeroIndex) || 0, heroItems.length - 1))];
        const heroInfo = pt.summaryForLocal(heroItem);
        const heroLive = document.getElementById('hero-playtime-live');
        if (heroInfo.running && heroLive) heroLive.textContent = '正在游玩 · ' + pt.formatDuration(heroInfo.totalSeconds);
      }
    }
    document.querySelectorAll('.task-row[data-task-id]').forEach(function (row) {
      const task = findTaskById(row.getAttribute('data-task-id'));
      if (!task) return;
      const info = pt.summaryForLocal(findLocalByTask(task) || task);
      if (!info || !info.running) return;
      const node = row.querySelector('.task-playtime span');
      if (node) node.textContent = libraryPlaytimeLine(info);
    });
    if (state.view === 'detail' && state.detail.mode === 'local' && state.detail.local) {
      const info = pt.summaryForLocal(state.detail.local);
      const liveNode = document.getElementById('local-playtime-live');
      if (info.running && liveNode) liveNode.textContent = '正在游玩 · ' + pt.formatDuration(info.totalSeconds);
    }
  }

  function openFolderPath(folder, file) {
    if (file) {
      if (!nodeFs.existsSync(folder)) { showToast('目录不存在：' + folder, 'error'); return; }
      ipc.send('task', { type: 'openFolderPath', openFilePath: file });
    } else {
      if (!folder || !nodeFs.existsSync(folder)) { showToast('目录不存在：' + (folder || '未设置'), 'error'); return; }
      ipc.send('task', { type: 'openFolderPath', folderPath: folder });
    }
  }

  function openLocalFolder(localId) {
    const item = findLocalById(localId);
    if (!item) { showToast('找不到这条本地游戏记录', 'error'); return; }
    openFolderPath(String(item.installpath || '').trim());
  }

  function openTaskFolder(taskId) {
    const task = findTaskById(taskId);
    if (!task) { showToast('找不到这个下载任务', 'error'); return; }
    if (task.downloadEngine === undefined && !task.installpath) {
      const local = findLocalByTask(task);
      if (local) { openFolderPath(local.installpath); return; }
    }
    const local = findLocalByTask(task);
    const folder = String((local && local.installpath) || task.installpath || state.prefs.downloadPath || '').trim();
    openFolderPath(folder);
  }

  function searchLocalOnline(localId) {
    const local = findLocalById(localId);
    if (!local) return;
    navigate(browseHash('5', titleParts(local.title).main, state.ranking));
  }

  function openDownloadDir() {
    openFolderPath(state.prefs.downloadPath);
  }

  /* ---------- downloads ---------- */
  function requestDownloadsSync() {
    ipc.send('task', { type: 'syncDownlist' });
  }

  function refreshDownloads() {
    requestDownloadsSync();
    refreshAppStore();
    showToast('正在同步 ODE 下载任务状态…', 'info', 1800);
  }

  function pauseResumeTask(task) {
    if (!task) return;
    const stats = taskStats(task);
    if (stats.phase === 'active') {
      ipc.send('task', { type: 'stopDown', gid: task.gid || '', id: task.id, downloadEngine: task.downloadEngine || undefined, istask: true });
      showToast('已请求 ODE 暂停：' + displayTitle(task.title || task.taskname), 'info', 2200);
    } else if (stats.phase === 'paused' || stats.phase === 'error') {
      delete state.errorsNotified[String(task.id)];
      ipc.send('task', { type: 'continueDown', gid: task.gid || '', id: task.id, downloadEngine: task.downloadEngine || undefined, istask: true });
      showToast('已请求 ODE 继续任务：' + displayTitle(task.title || task.taskname), 'info', 2200);
    }
    setTimeout(requestDownloadsSync, 900);
  }

  function taskLabelOf(raw) {
    let label = cleanInline(raw).replace(/\s*[（(]\s*\d+(?:\.\d+)?\s*%\s*[)）]\s*$/, '').trim();
    if (!label) label = '等待中';
    if (KNOWN_TASK_LABELS.indexOf(label) < 0) return label;
    return label;
  }

  function handleDownlistPayload(payload) {
    const isArray = Array.isArray(payload);
    const incoming = isArray ? payload : ((payload && Array.isArray(payload.rows)) ? payload.rows : []);
    const before = new Map(state.downloads.tasks.map(function (t) { return [String(t.id), t]; }));
    const beforeCount = state.downloads.tasks.length;
    mergeDownloadPayload(payload, !isArray);
    const firstLoad = !state.downloads.initialized;
    state.downloads.initialized = true;
    const completedJust = [];
    const failedJust = [];
    let structural = state.downloads.tasks.length !== beforeCount;
    state.downloads.tasks.forEach(function (task) {
      const id = String(task.id);
      const prev = before.get(id);
      const now = taskStats(task);
      const nowLabel = taskLabelOf(task.downstate);
      const prevLabel = prev ? taskLabelOf(prev.downstate) : '';
      if (prevLabel !== nowLabel) structural = true;
      if (nowLabel === '已完成') {
        if (!state.completedNotified[id]) {
          state.completedNotified[id] = true;
          if (!firstLoad && (!prev || prevLabel !== '已完成')) completedJust.push(task);
        }
      }
      if (now.phase === 'error') {
        if (!state.errorsNotified[id]) {
          state.errorsNotified[id] = true;
          if (!firstLoad && (!prev || taskStats(prev).phase !== 'error')) failedJust.push(task);
        }
      } else if (now.phase === 'active') {
        delete state.errorsNotified[id];
      }
    });
    if (state.pendingTaskDeleteId && !state.downloads.tasks.some(function (t) { return String(t.id) === String(state.pendingTaskDeleteId); })) {
      state.pendingTaskDeleteId = '';
      showToast('已删除', 'success', 1600);
    }
    updateTopbarView();
    updateDock();
    updateCardStates();
    if ((state.view === 'downloads' || state.view === 'favorites') && !state.modal) {
      renderMain({ keepScroll: true });
    } else if (state.view === 'detail' && state.detail.mode === 'online' && structural && !state.modal) {
      renderMain({ keepScroll: true });
    } else if (state.view === 'store' && structural) {
      updateCardStates();
    }
    if (completedJust.length) {
      completedJust.forEach(function (task) {
        showToast('《' + displayTitle(task.title || task.taskname) + '》安装完成，已加入本地游戏库，可以启动。', 'success', 5000);
      });
      refreshAppStore();
      setTimeout(refreshAppStore, 1200);
    }
    if (failedJust.length) {
      failedJust.forEach(function (task) {
        const stats = taskStats(task);
        showToast('安装任务失败：' + displayTitle(task.title || task.taskname) + (stats.error ? ' — ' + stats.error : ''), 'error', 6500);
      });
    }
  }

  /* ---------- install flow ---------- */
  async function pickDirectory(current, title) {
    try {
      if (!remote || !remote.dialog) throw new Error('当前环境不支持目录选择器');
      const options = {
        title: title || '选择文件夹',
        defaultPath: current || undefined,
        properties: ['openDirectory', 'createDirectory']
      };
      const win = remote.getCurrentWindow ? remote.getCurrentWindow() : undefined;
      const result = await remote.dialog.showOpenDialog(win, options);
      if (!result || result.canceled) return '';
      return result.filePaths && result.filePaths[0] ? result.filePaths[0] : '';
    } catch (err) {
      showToast('无法打开目录选择器：' + humanError(err), 'error');
      return '';
    }
  }

  function openInstallModal(gameId, initialPkgName) {
    const game = findGame(gameId);
    if (!game) { showToast('无法定位这个游戏，请返回列表刷新后重试。', 'error'); return; }
    const token = ++state.modalToken;
    state.modal = {
      type: 'install', token: token, gameId: String(gameId), game: game,
      packages: [], allPackages: [], pkgIndex: 0, loading: true, error: '', busy: false,
      installPath: state.prefs.installPath, downloadPath: state.prefs.downloadPath,
      removeInstaller: !!state.prefs.removeInstaller, createShortcut: !!state.prefs.createShortcut
    };
    renderModal();
    Promise.all([requestGameDetail(gameId), requestGamePackages(gameId)]).then(function (results) {
      if (!state.modal || state.modal.token !== token) return;
      const detail = results[0];
      const down = results[1];
      const all = down && Array.isArray(down.list) ? down.list : [];
      const valid = all.filter(isInstallablePackageRow);
      const merged = Object.assign({}, game, detail, { id: game.id });
      rememberGame(merged);
      state.modal.game = merged;
      state.modal.detail = detail;
      state.modal.allPackages = all;
      state.modal.packages = valid;
      state.modal.loading = false;
      if (initialPkgName) {
        const idx = valid.findIndex(function (p) { return cleanInline(p.coName) === cleanInline(initialPkgName); });
        if (idx >= 0) state.modal.pkgIndex = idx;
      }
      if (!valid.length) state.modal.error = '这个游戏暂时没有可由 ODE 自动安装的下载包。';
      renderModal();
    }).catch(function (err) {
      if (!state.modal || state.modal.token !== token) return;
      state.modal.loading = false;
      state.modal.packages = [];
      state.modal.error = humanError(err);
      renderModal();
    });
  }

  async function browseInstallPath() {
    if (!state.modal || state.modal.type !== 'install' || state.modal.busy) return;
    const picked = await pickDirectory(state.modal.installPath, '选择游戏安装位置');
    if (!state.modal || state.modal.type !== 'install') return;
    if (picked) {
      state.modal.installPath = picked;
      state.modal.error = '';
      renderModal();
    }
  }

  async function startInstall(game, pkg, options) {
    if (!state.panUsers.length) {
      ipc.send('task', { type: 'getPanUserList' });
      await waitFor(function () { return state.panUsers.length > 0; }, 1600, 180);
    }
    const accounts = { yidong: activePanAccount('yidong'), tianyi: activePanAccount('tianyi') };
    if (!accounts.yidong && !accounts.tianyi) {
      throw new Error('ODE 中没有已登录的网盘账号。请在「设置 → 网盘账号」登录后再安装。');
    }
    const resolved = await resolveInstallSource(pkg, accounts);
    if (resolved.kind === 'yidong' && !accounts.yidong) throw new Error('未检测到可用的移动云盘账号，请先在「设置 → 网盘账号」登录移动云盘。');
    if (resolved.kind === 'tianyi' && !accounts.tianyi) throw new Error('未检测到可用的天翼云盘账号，请先在「设置 → 网盘账号」登录天翼云盘。');
    const installPath = validateInstallPath(options.installPath);
    const downloadPath = validateGenericPath(options.downloadPath, '下载缓存目录');
    const taskData = {
      taskType: 'installGame',
      GameId: game.id,
      openPath: pkg.openPath || '',
      driverPath: pkg.driverPath || '',
      installerName: pkg.coName || '',
      iconUrl: imageUrl(game.appIco) || imageUrl(game.thumbnail_img) || '',
      coSize: pkg.coSize || '',
      version: pkg.version || '默认版本',
      coID: pkg.coID || '',
      cloudFolderId: 0,
      helpCloudInstall: false,
      installPath: installPath,
      autoInstallationSwitch: 1,
      removeInstallationPackageSwitch: options.removeInstaller ? 1 : 0,
      helpUploadTianyiSwitch: 0,
      shortcutKeySwitch: options.createShortcut ? 1 : 0,
      title: game.post_title
    };
    const payload = {
      type: resolved.kind === 'tianyi' ? 'tianyiDown' : 'yidongDown',
      ShortUrl: resolved.shortUrl,
      pass: resolved.pass || '',
      list: JSON.stringify(resolved.files),
      downPath: downloadPath,
      internationalSwitch: false,
      isMkdirByPath: false,
      UseID: resolved.account.id,
      taskData: taskData
    };
    const beforeIds = new Set(state.downloads.tasks.map(function (t) { return String(t.id); }));
    const sentAt = Date.now();
    state.lastOdeAlert = '';
    state.lastOdeAlertTime = 0;
    ipc.send('task', payload);
    setTimeout(function () { ipc.send('task', { type: 'syncDownlist' }); }, 650);
    setTimeout(function () { ipc.send('task', { type: 'syncDownlist' }); }, 1900);
    const outcome = await new Promise(function (resolve) {
      const started = Date.now();
      const timer = setInterval(function () {
        const found = state.downloads.tasks.find(function (t) { return t.istask && !beforeIds.has(String(t.id)); });
        if (found) { clearInterval(timer); resolve({ task: found }); return; }
        if (state.lastOdeAlert && state.lastOdeAlertTime >= sentAt) {
          clearInterval(timer); resolve({ alert: state.lastOdeAlert }); return;
        }
        if (Date.now() - started > 11000) { clearInterval(timer); resolve({}); }
      }, 220);
    });
    if (outcome.alert) throw new Error(outcome.alert);
    if (!outcome.task) throw new Error('ODE 没有创建下载任务。请确认对应网盘账号仍然有效，或在「设置 → 网盘账号」重新登录后重试。');
    return outcome.task;
  }

  async function confirmInstall() {
    const m = state.modal;
    if (!m || m.type !== 'install' || m.busy) return;
    if (!m.packages || !m.packages.length) return;
    let installPath;
    let downloadPath;
    try {
      installPath = validateInstallPath(m.installPath);
      downloadPath = validateGenericPath(m.downloadPath || state.prefs.downloadPath, '下载缓存目录');
    } catch (err) {
      m.error = humanError(err);
      renderModal();
      return;
    }
    const pkg = m.packages[Math.min(Math.max(Number(m.pkgIndex) || 0, 0), m.packages.length - 1)];
    m.installPath = installPath;
    m.downloadPath = downloadPath;
    m.busy = true;
    m.error = '';
    renderModal();
    try {
      await startInstall(m.game, pkg, {
        installPath: installPath, downloadPath: downloadPath,
        removeInstaller: !!m.removeInstaller, createShortcut: !!m.createShortcut
      });
      state.prefs.installPath = installPath;
      state.prefs.downloadPath = downloadPath;
      state.prefs.removeInstaller = !!m.removeInstaller;
      state.prefs.createShortcut = !!m.createShortcut;
      savePrefs();
      if (state.modal === m) { state.modal = null; renderModal(); }
      showToast('已加入 ODE 下载队列，安装完成后会自动解压并加入本地游戏库。', 'success', 4200);
      updateTopbarView();
      updateDock();
      updateCardStates();
      if (state.view === 'detail' && state.detail.mode === 'online') renderMain({ keepScroll: true });
    } catch (err) {
      if (state.modal === m) {
        m.busy = false;
        let msg = humanError(err);
        if (isLoginRelatedError(msg) && msg.indexOf('重新登录') < 0) msg += ' 请在「设置 → 网盘账号」重新登录该网盘账号后重试。';
        m.error = msg;
        renderModal();
      }
    }
  }

  function closeModal() {
    if (state.modal && state.modal.type === 'install' && state.modal.busy) return;
    if (state.modal && state.modal.type === 'uninstall' && state.modal.step === 'progress') return;
    if (state.modal && state.modal.type === 'update' && window.UpdateCenter) {
      const us = UpdateCenter.getState();
      if (us.status === 'downloading' || us.status === 'installing') return;
    }
    const finishedUninstall = !!(state.modal && state.modal.type === 'uninstall' && state.modal.step === 'success');
    const closedPaths = !!(state.modal && state.modal.type === 'paths');
    if (state.modal && state.modal.type === 'onboarding') {
      markOnboardingSeen();
    }
    state.modal = null;
    renderModal();
    updateDock();
    if (closedPaths) {
      state.prefs.pathPrompt = false;
      savePrefs();
      setTimeout(maybeShowOnboarding, 220);
    }
    if (finishedUninstall) {
      refreshAppStore();
      navigate('/library');
    }
  }

  function cycleLightbox(delta) {
    const m = state.modal;
    if (!m || m.type !== 'lightbox') return;
    const images = Array.isArray(m.images) && m.images.length ? m.images : (m.url ? [m.url] : []);
    if (images.length <= 1) return;
    let index = Number(m.index);
    if (!Number.isFinite(index)) index = Math.max(0, images.indexOf(m.url));
    m.index = ((index + Number(delta || 0) + images.length) % images.length + images.length) % images.length;
    m.url = images[m.index];
    renderModal();
    setTimeout(scrollLightboxThumbIntoView, 0);
  }

  function selectLightbox(index) {
    const m = state.modal;
    if (!m || m.type !== 'lightbox') return;
    const images = Array.isArray(m.images) && m.images.length ? m.images : (m.url ? [m.url] : []);
    if (!images.length) return;
    const n = Number(index);
    if (!Number.isFinite(n)) return;
    m.index = ((n % images.length) + images.length) % images.length;
    m.url = images[m.index];
    renderModal();
    setTimeout(scrollLightboxThumbIntoView, 0);
  }

  function scrollLightboxThumbIntoView() {
    const m = state.modal;
    if (!m || m.type !== 'lightbox') return;
    const strip = document.querySelector('.lightbox-thumbs');
    if (!strip) return;
    const active = strip.querySelector('.lightbox-thumb.active');
    if (!active) return;
    const sr = strip.getBoundingClientRect();
    const ar = active.getBoundingClientRect();
    if (ar.left < sr.left || ar.right > sr.right) {
      strip.scrollLeft += (ar.left + ar.width / 2) - (sr.left + sr.width / 2);
    }
  }

  function handleLightboxWheel(event) {
    const m = state.modal;
    if (!m || m.type !== 'lightbox') return;
    const images = Array.isArray(m.images) ? m.images : [];
    if (images.length <= 1) return;
    if (!event.target || !event.target.closest || !event.target.closest('.lightbox-modal')) return;
    const dx = Number(event.deltaX) || 0;
    const dy = Number(event.deltaY) || 0;
    const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    if (Math.abs(delta) < 1) return;
    if (event.cancelable) event.preventDefault();
    const now = Date.now();
    if (now - lightboxWheelAt < 220) return;
    lightboxWheelAt = now;
    cycleLightbox(delta > 0 ? 1 : -1);
  }

  function handleLightboxTouchStart(event) {
    const m = state.modal;
    if (!m || m.type !== 'lightbox' || !event.touches || event.touches.length !== 1) { lightboxTouchStart = null; return; }
    lightboxTouchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY, at: Date.now() };
  }

  function handleLightboxTouchEnd(event) {
    const start = lightboxTouchStart;
    lightboxTouchStart = null;
    const m = state.modal;
    if (!start || !m || m.type !== 'lightbox') return;
    const touch = event.changedTouches && event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      if (event.cancelable) event.preventDefault();
      cycleLightbox(dx < 0 ? 1 : -1);
    }
  }

  /* ---------- settings ---------- */
  function openPathsModal() {
    state.modal = {
      type: 'paths',
      draft: { installPath: state.prefs.installPath, downloadPath: state.prefs.downloadPath },
      recommended: Object.assign({}, state.prefs.recommended || {}),
      error: ''
    };
    renderModal();
  }

  function maybeShowPathPrompt() {
    if (!state.prefs.pathPrompt || state.modal) return;
    openPathsModal();
  }

  function useRecommendedPaths() {
    const m = state.modal;
    if (!m || (m.type !== 'paths' && m.type !== 'settings')) return;
    const rec = m.type === 'paths' ? (m.recommended || state.prefs.recommended) : state.prefs.recommended;
    if (!rec || !rec.installPath) return;
    m.draft.installPath = rec.installPath;
    m.draft.downloadPath = rec.downloadPath || rec.installPath;
    m.error = '';
    renderModal();
  }

  async function choosePathsDir(kind) {
    const m = state.modal;
    if (!m || m.type !== 'paths') return;
    const current = kind === 'download' ? m.draft.downloadPath : m.draft.installPath;
    const picked = await pickDirectory(current, kind === 'download' ? '选择下载缓存目录' : '选择游戏安装目录');
    if (!state.modal || state.modal.type !== 'paths') return;
    if (picked) {
      if (kind === 'download') state.modal.draft.downloadPath = picked;
      else state.modal.draft.installPath = picked;
      state.modal.error = '';
      renderModal();
    }
  }

  function savePathsModal() {
    const m = state.modal;
    if (!m || m.type !== 'paths') return;
    try {
      const installPath = validateInstallPath(m.draft.installPath);
      const downloadPath = validateGenericPath(m.draft.downloadPath || installPath, '下载缓存目录');
      state.prefs.installPath = installPath;
      state.prefs.downloadPath = downloadPath;
      state.prefs.pathPrompt = false;
      state.prefs.pathSource = 'user';
      savePrefs();
      state.modal = null;
      renderModal();
      showToast('已保存游戏存放位置，可在「设置 → 位置」中修改。', 'success', 3000);
      setTimeout(maybeShowOnboarding, 220);
    } catch (err) {
      m.error = humanError(err);
      renderModal();
    }
  }

  function openPanAccountsModal() {
    state.modal = { type: 'pan-accounts', error: '', pending: state.panLoginPendingLabel || '' };
    renderModal();
    ipc.send('task', { type: 'getPanUserList' });
  }

  function refreshPanUsers() {
    ipc.send('task', { type: 'getPanUserList' });
    showToast('正在刷新网盘账号…', 'info', 1600);
  }

  function startPanLogin(providerKey) {
    const info = panProviderInfo(providerKey);
    if (!info) { showToast('不支持的网盘类型', 'error', 2400); return; }
    try {
      ipc.send('task', { type: info.task });
    } catch (e) {
      showToast('无法打开登录窗口：' + humanError(e), 'error', 3600);
      return;
    }
    state.panLoginPending = info.key;
    state.panLoginPendingLabel = info.label;
    if (state.modal && state.modal.type === 'pan-accounts') {
      state.modal.pending = info.label;
      state.modal.error = '';
      renderModal();
    }
    showToast('已打开' + info.label + '登录窗口，请在该窗口完成登录。', 'info', 4400);
  }

  function openSettingsModal() {
    state.modal = {
      type: 'settings',
      draft: {
        installPath: state.prefs.installPath, downloadPath: state.prefs.downloadPath,
        removeInstaller: !!state.prefs.removeInstaller, createShortcut: !!state.prefs.createShortcut
      },
      error: ''
    };
    renderModal();
  }

  async function chooseSettingsDir(kind) {
    const m = state.modal;
    if (!m || m.type !== 'settings') return;
    const current = kind === 'download' ? m.draft.downloadPath : m.draft.installPath;
    const picked = await pickDirectory(current, kind === 'download' ? '选择默认下载缓存目录' : '选择默认安装目录');
    if (!state.modal || state.modal.type !== 'settings') return;
    if (picked) {
      if (kind === 'download') state.modal.draft.downloadPath = picked;
      else state.modal.draft.installPath = picked;
      state.modal.error = '';
      renderModal();
    }
  }

  function saveSettingsModal() {
    const m = state.modal;
    if (!m || m.type !== 'settings') return;
    try {
      const installPath = validateInstallPath(m.draft.installPath);
      const downloadPath = validateGenericPath(m.draft.downloadPath, '下载缓存目录');
      state.prefs.installPath = installPath;
      state.prefs.downloadPath = downloadPath;
      state.prefs.removeInstaller = !!m.draft.removeInstaller;
      state.prefs.createShortcut = !!m.draft.createShortcut;
      savePrefs();
      state.modal = null;
      renderModal();
      showToast('设置已保存', 'success', 2200);
    } catch (err) {
      m.error = humanError(err);
      renderModal();
    }
  }

  function openLegacy(hashPath) {
    state.modal = null;
    renderModal();
    window.location.href = 'legacy.html#' + (hashPath || '/appList?topics=5&cat=5');
  }

  function maybeShowOnboarding() {
    if (state.modal || !state.panUsersLoaded) return;
    if (state.prefs.pathPrompt) return;
    if (onboardingSeen()) return;
    if (activePanAccount('yidong') || activePanAccount('tianyi')) {
      markOnboardingSeen();
      return;
    }
    state.modal = { type: 'onboarding' };
    renderModal();
  }

  const uiPrefsFile = nodePath.join(remote.app.getPath('userData'), 'epic-ode-ui.json');
  function readUiPrefs() {
    try { return JSON.parse(nodeFs.readFileSync(uiPrefsFile, 'utf8').replace(/^\uFEFF/, '')) || {}; } catch (e) { return {}; }
  }
  function markOnboardingSeen() {
    try {
      const prefs = readUiPrefs();
      prefs.onboardingSeen = true;
      nodeFs.writeFileSync(uiPrefsFile, JSON.stringify(prefs, null, 2), 'utf8');
    } catch (e) { /* profile may be read-only; the guide will simply show again */ }
  }
  function onboardingSeen() {
    if (readUiPrefs().onboardingSeen === true) return true;
    try { return localStorage.getItem('ode-gc-onboarding-done') === '1'; } catch (e) { return false; }
  }

  let lastUpdateToastKey = '';
  let updatePromptedVersion = '';

  function installUpdate() {
    if (!window.UpdateCenter) return;
    UpdateCenter.installAvailable();
  }

  /* v2.0: a check only reports. Installing is always an explicit click in the
     update modal, so the startup auto-check can never install silently. */
  function onUpdateState(event) {
    const s = event && event.detail ? event.detail : null;
    if (!s) return;
    const hint = document.getElementById('settings-update-hint');
    if (hint && window.UpdateCenter) hint.textContent = UpdateCenter.statusText();
    if (state.modal && state.modal.type === 'update' && s.available) renderModal();
    const key = s.status + '|' + (s.available && s.available.version || '') + '|' + (s.manual ? 'manual' : 'auto');
    if (key === lastUpdateToastKey) return;
    lastUpdateToastKey = key;
    if (s.status === 'disabled') {
      if (s.manual) showToast('未配置在线更新源，可用新版安装包升级。', 'info', 3600);
    } else if (s.status === 'checking') {
      if (s.manual) showToast('正在检查更新…', 'info', 1800);
    } else if (s.status === 'up-to-date') {
      if (s.manual) showToast('已是最新版本 v' + s.current.version, 'success', 2600);
    } else if (s.status === 'available') {
      if (!s.available) return;
      const kind = s.available.kind || 'patch';
      const proactive = s.manual || kind !== 'patch';
      const canOpen = !state.modal || state.modal.type === 'settings' || state.modal.type === 'update';
      if (!proactive) return;
      if (canOpen && (s.manual || updatePromptedVersion !== s.available.version)) {
        updatePromptedVersion = s.available.version;
        state.modal = { type: 'update' };
        renderModal();
      } else if (!canOpen) {
        showToast('发现新版本 v' + s.available.version + '，可在「设置 → 版本」中检查更新。', 'info', 5000);
      }
    } else if (s.status === 'downloading') {
      /* progress is shown inside the update modal */
    } else if (s.status === 'installing') {
      showToast('正在安装 v' + s.available.version + '，即将重启…', 'success', 4200);
    } else if (s.status === 'error') {
      const inUpdateModal = !!(state.modal && state.modal.type === 'update' && s.available);
      if (s.manual || !inUpdateModal) showToast('更新失败：' + (s.lastError || '未知错误'), 'error', 6200);
    }
  }

  function scheduleAutoUpdate(delay) {
    setTimeout(function () {
      if (window.UpdateCenter) UpdateCenter.autoCheck();
    }, delay);
  }

  function setOnlineRanking(value) {
    const next = normalizeRanking(value);
    if (next === state.ranking) return;
    state.ranking = next;
    if (state.view === 'browse') {
      navigate(browseHash(state.browse.cat, state.browse.q, next));
      return;
    }
    if (state.view === 'store') navigate(browseHash(state.browse.cat || '5', state.browse.q || '', next));
  }

  function cycleOnlineRanking(direction) {
    if (state.view !== 'browse' && state.view !== 'store') return '';
    const current = normalizeRanking(state.view === 'browse' ? state.browse.ranking : state.ranking);
    let index = RANKING_OPTIONS.findIndex(function (option) { return option.value === current; });
    if (index < 0) index = 0;
    const delta = Number(direction) < 0 ? -1 : 1;
    const next = RANKING_OPTIONS[(index + delta + RANKING_OPTIONS.length) % RANKING_OPTIONS.length];
    setOnlineRanking(next.value);
    return next.label || next.value;
  }

  function scrollGenreRail(direction) {
    const rail = document.querySelector('.genre-rail');
    if (!rail) return;
    const dir = Number(direction) < 0 ? -1 : 1;
    try {
      rail.scrollBy({ left: dir * Math.max(260, rail.clientWidth * 0.72), behavior: 'smooth' });
    } catch (e) { rail.scrollLeft += dir * Math.max(260, rail.clientWidth * 0.72); }
  }

  function cycleStoreGenre(direction) {
    if (state.view !== 'store' && state.view !== 'browse') return false;
    const tiles = Array.prototype.slice.call(document.querySelectorAll('.genre-rail .genre-tile[data-action="open-category"]')).filter(function (tile) {
      return !tile.disabled && tile.offsetParent !== null;
    });
    if (tiles.length < 2) return false;
    const delta = Number(direction) < 0 ? -1 : 1;
    let current = -1;
    for (let i = 0; i < tiles.length; i += 1) if (tiles[i].classList.contains('active')) current = i;
    const next = current < 0 ? (delta > 0 ? 0 : tiles.length - 1) : ((current + delta + tiles.length) % tiles.length);
    const tile = tiles[next];
    if (!tile) return false;
    tile.click();
    return String(tile.getAttribute('data-cat') || '5');
  }

  /* ---------- event handling ---------- */
  async function handleClick(event) {
    const actionEl = event.target.closest ? event.target.closest('[data-action]') : null;
    if (!actionEl) {
      const overlay = event.target.closest ? event.target.closest('[data-overlay]') : null;
      if (overlay && event.target === overlay) { closeModal(); return; }
      const card = event.target.closest ? event.target.closest('[data-game-card]') : null;
      if (card) { openGameById(card.getAttribute('data-game-id')); return; }
      const libraryCard = event.target.closest ? event.target.closest('[data-library-card]') : null;
      if (libraryCard) { openLocalDetail(libraryCard.getAttribute('data-local-id')); }
      return;
    }
    const action = actionEl.getAttribute('data-action');
    if (!action || action === 'noop') return;
    if (action === 'nav') {
      const nav = actionEl.getAttribute('data-nav');
      /* v2.2.0: top-level pages are hard switches (replace history). */
      if (nav === 'library') navigate('/library', { replace: true });
      else if (nav === 'downloads') navigate('/downloads', { replace: true });
      else if (nav === 'favorites') {
        if (state.view === 'detail' && state.detail && state.detail.mode === 'online' && state.detail.origin === 'favorites') {
          state.lastFavoritesDetail = null;
          navigate('/favorites', { replace: true });
        } else {
          state.pendingTabOrigin = 'favorites';
          navigate(lastFavoritesPath(), { replace: true });
        }
      }
      else if (state.view === 'browse' || state.view === 'store') navigate('/browse', { replace: true });
      else if (state.view === 'detail' && state.detail && state.detail.mode === 'online' && state.detail.origin === 'store') {
        state.lastStoreDetail = null;
        const listPath = String(state.lastBrowsePath || '');
        navigate(/^\/browse(?:\?|$)/.test(listPath) ? listPath : '/browse', { replace: true });
      }
      else {
        state.pendingTabOrigin = 'store';
        navigate(lastStorePath(), { replace: true });
      }
    } else if (action === 'nav-home') navigate(defaultHomePath(), { replace: true });
    else if (action === 'toggle-favorite') {
      const id = String(actionEl.getAttribute('data-id') || '');
      if (!id || !window.FavoriteStore) return;
      let game = null;
      if (state.view === 'detail' && state.detail && state.detail.mode === 'online' && String(state.detail.id) === id) game = state.detail.game;
      if (!game) game = findGame(id);
      const entry = game ? favoriteEntryFor(game) : null;
      if (FavoriteStore.has(id)) {
        if (!FavoriteStore.remove(id)) { showToast('取消收藏失败', 'error', 2600); return; }
        showToast('已取消收藏', 'info', 1800);
      } else if (entry) {
        if (!FavoriteStore.add(entry)) { showToast('收藏失败', 'error', 2600); return; }
        showToast('已加入收藏', 'success', 1800);
      } else {
        showToast('找不到这款游戏的收藏信息', 'error', 2600);
        return;
      }
      updateTopbarView();
      if (state.view === 'detail' || state.view === 'favorites') renderMain({ keepScroll: true });
    }
    else if (action === 'toggle-global-search') toggleGlobalSearch();
    else if (action === 'toggle-library-search') toggleLibrarySearch();
    else if (action === 'rate-task') rateTaskFromEl(actionEl);
    else if (action === 'edit-review') openReviewModal(actionEl.getAttribute('data-task-id'));
    else if (action === 'set-review-draft-rating') setReviewDraftRating(actionEl.getAttribute('data-rating'));
    else if (action === 'save-review') saveReviewModal();
    else if (action === 'delete-task') openDeleteTaskModal(actionEl.getAttribute('data-task-id'));
    else if (action === 'confirm-delete-task') confirmDeleteTask();
    else if (action === 'uninstall-local') openUninstallModal(actionEl.getAttribute('data-local-id'));
    else if (action === 'confirm-uninstall') confirmUninstall();
    else if (action === 'finish-uninstall') closeModal();
    else if (action === 'open-library-health') openLibraryHealthModal();
    else if (action === 'refresh-library-health') {
      refreshLibraryHealth();
      if (state.modal && state.modal.type === 'library-health') { state.modal.error = ''; renderModal(); }
      if (state.view === 'library') renderMain({ keepScroll: true });
      else if (state.view === 'detail' && state.detail.mode === 'local') renderMain({ keepScroll: true });
    }
    else if (action === 'repair-local') openRepairLocalModal(actionEl.getAttribute('data-local-id'));
    else if (action === 'repair-browse-folder') browseRepairFolder();
    else if (action === 'repair-browse-exe') browseRepairExe();
    else if (action === 'repair-save-local') saveLocalRepair();
    else if (action === 'cleanup-local-record') openCleanupInvalidModal([actionEl.getAttribute('data-local-id')], actionEl.getAttribute('data-from-health') === '1');
    else if (action === 'cleanup-invalid-all') openCleanupInvalidModal(invalidLocalItems().map(function (i) { return String(i.id); }), true);
    else if (action === 'confirm-cleanup-invalid') confirmCleanupInvalid();
    else if (action === 'open-local-options') openLocalOptionsModal(actionEl.getAttribute('data-local-id'));
    else if (action === 'save-local-options') saveLocalOptions(false);
    else if (action === 'rebuild-local-shortcut') rebuildShortcutFromOptions();
    else if (action === 'open-save-dirs') openSaveDirsModal(actionEl.getAttribute('data-local-id'));
    else if (action === 'open-save-dir') openSaveDirAction(actionEl.getAttribute('data-kind'));
    else if (action === 'refresh-local-disk') {
      const diskId = actionEl.getAttribute('data-local-id') || state.detail.localId;
      if (diskId != null) ensureLocalDiskUsage(diskId, true);
    }
    else if (action === 'export-local-backup') exportLocalBackup();
    else if (action === 'import-local-backup') pickImportBackup();
    else if (action === 'confirm-import-backup') confirmImportBackup();
    else if (action === 'go-store') navigate('/browse');
    else if (action === 'open-all') navigate(browseHash('5', '', state.ranking));
    else if (action === 'scroll-genre-rail') scrollGenreRail(actionEl.getAttribute('data-dir'));
    else if (action === 'set-online-ranking') setOnlineRanking(actionEl.getAttribute('data-ranking'));
    else if (action === 'open-category') openCategory(actionEl.getAttribute('data-cat'), actionEl.getAttribute('data-keep-search') === '1');
    else if (action === 'back') goBack();
    else if (action === 'refresh-home' || action === 'retry-home') loadBrowse(true, true);
    else if (action === 'refresh-browse') loadBrowse(true, true);
    else if (action === 'load-more-browse') loadMoreBrowse();
    else if (action === 'clear-browse-search') navigate(browseHash(state.browse.cat, '', state.ranking));
    else if (action === 'open-game') openGameById(actionEl.getAttribute('data-id'));
    else if (action === 'open-install') openInstallModal(actionEl.getAttribute('data-id'), actionEl.getAttribute('data-pkg-name') || '');
    else if (action === 'card-action') {
      const game = findGame(actionEl.getAttribute('data-id'));
      if (!game) return;
      const local = installedForGame(game);
      if (local) launchLocal(local.id);
      else if (activeTaskForGame(game)) navigate('/downloads');
      else openInstallModal(game.id);
    }
    else if (action === 'hero-dot') {
      const idx = Number(actionEl.getAttribute('data-index'));
      if (isFinite(idx) && idx >= 0) selectLibraryHero(idx);
    }
    else if (action === 'open-local-detail') openLocalDetail(actionEl.getAttribute('data-local-id'));
    else if (action === 'launch-local') launchLocal(actionEl.getAttribute('data-local-id'));
    else if (action === 'open-local-folder') openLocalFolder(actionEl.getAttribute('data-local-id'));
    else if (action === 'refresh-library') { refreshAppStore(); showToast('正在刷新 ODE 本地游戏库…', 'info', 1600); }
    else if (action === 'clear-library-search') {
      state.library.query = '';
      const gs = document.getElementById('global-search'); if (gs) gs.value = '';
      const localSearch = document.getElementById('library-search'); if (localSearch) localSearch.value = '';
      const cb = document.getElementById('search-clear-btn'); if (cb) cb.hidden = true;
      renderMain({ keepScroll: true });
      updateSearchToggleState();
      updateLibrarySearchToggleState();
    }
    else if (action === 'search-local-online') searchLocalOnline(actionEl.getAttribute('data-local-id'));
    else if (action === 'retry-detail') retryDetail();
    else if (action === 'toggle-description') { state.detail.expanded = !state.detail.expanded; renderMain({ keepScroll: true }); }
    else if (action === 'scroll-packages') { const target = document.getElementById('packages'); if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (action === 'play-detail-video') activateDetailVideo(actionEl.getAttribute('data-index'));
    else if (action === 'select-detail-media') selectDetailMedia(Number(actionEl.getAttribute('data-index')));
    else if (action === 'step-detail-media') stepDetailMedia(Number(actionEl.getAttribute('data-delta')));
    else if (action === 'open-external') {
      const targetUrl = safeExternalUrl(actionEl.getAttribute('data-url'));
      if (!targetUrl) { showToast('链接无效', 'error', 2400); return; }
      try {
        if (remote && remote.shell && typeof remote.shell.openExternal === 'function') {
          const opened = remote.shell.openExternal(targetUrl);
          if (opened && opened.catch) opened.catch(function () { showToast('无法打开链接', 'error', 3000); });
        } else {
          window.open(targetUrl, '_blank', 'noopener');
        }
      } catch (e) { showToast('无法打开链接', 'error', 3000); }
    }
    else if (action === 'open-lightbox') {
      const url = imageUrl(actionEl.getAttribute('data-url'));
      if (url) {
        let images = (state.detail && state.detail.mode !== 'local') ? detailGallery(state.detail.detail || {}, state.detail.game) : [];
        let index = images.indexOf(url);
        if (index < 0) {
          if (!images.length) images = [url];
          else { images = [url].concat(images); index = 0; }
        }
        state.modal = { type: 'lightbox', images: images.slice(), index: index, url: url };
        renderModal();
        setTimeout(scrollLightboxThumbIntoView, 0);
      }
    }
    else if (action === 'lightbox-prev') cycleLightbox(-1);
    else if (action === 'lightbox-next') cycleLightbox(1);
    else if (action === 'lightbox-select') selectLightbox(Number(actionEl.getAttribute('data-index')));
    else if (action === 'toggle-task') pauseResumeTask(findTaskById(actionEl.getAttribute('data-task-id')));
    else if (action === 'open-task-folder') openTaskFolder(actionEl.getAttribute('data-task-id'));
    else if (action === 'refresh-downloads') refreshDownloads();
    else if (action === 'open-download-dir') openDownloadDir();
    else if (action === 'open-settings') openSettingsModal();
    else if (action === 'save-paths') savePathsModal();
    else if (action === 'browse-paths-install') choosePathsDir('install');
    else if (action === 'browse-paths-download') choosePathsDir('download');
    else if (action === 'use-recommended-paths') useRecommendedPaths();
    else if (action === 'settings-recommended-paths') useRecommendedPaths();
    else if (action === 'open-pan-accounts') openPanAccountsModal();
    else if (action === 'refresh-pan-users') refreshPanUsers();
    else if (action === 'pan-login') startPanLogin(actionEl.getAttribute('data-provider'));
    else if (action === 'open-gamepad-help') { if (window.GamepadUI) window.GamepadUI.openHelp(); }
    else if (action === 'close-modal') closeModal();
    else if (action === 'browse-install-path') browseInstallPath();
    else if (action === 'confirm-install') confirmInstall();
    else if (action === 'browse-settings-download') chooseSettingsDir('download');
    else if (action === 'browse-settings-install') chooseSettingsDir('install');
    else if (action === 'save-settings') saveSettingsModal();
    else if (action === 'open-legacy') openLegacy('/appList?topics=5&cat=5');
    else if (action === 'open-legacy-account') openPanAccountsModal();
    else if (action === 'onboarding-login') {
      markOnboardingSeen();
      openPanAccountsModal();
    }
    else if (action === 'onboarding-skip') closeModal();
    else if (action === 'check-updates') { if (window.UpdateCenter) UpdateCenter.checkNow(); }
    else if (action === 'install-update') installUpdate();
    else if (action === 'clear-search') {
      const input = document.getElementById('global-search');
      if (state.view === 'library') {
        state.library.query = '';
        if (input) input.value = '';
        updateLibraryGridOnly();
        const localInput = document.getElementById('library-search'); if (localInput) localInput.value = '';
    } else if (state.view === 'browse' && state.browse.q) navigate(browseHash(state.browse.cat, '', state.ranking));
      else if (input) input.value = '';
      const clearBtn = document.getElementById('search-clear-btn');
      if (clearBtn) clearBtn.hidden = true;
      updateSearchToggleState();
      updateLibrarySearchToggleState();
      const panel = document.getElementById('top-search');
      if (panel && panel.classList.contains('open') && input) { try { input.focus(); } catch (e) { /* ignore */ } }
    }
    else if (action === 'minimize-window') ipc.send('task', { type: 'windowmin' });
    else if (action === 'maximize-window') {
      ipc.send('task', { type: 'windowmax' });
      setTimeout(function () { syncWindowStateFrom(getAppWindow()); }, 120);
    }
    else if (action === 'toggle-fullscreen') toggleFullScreen();
    else if (action === 'close-window') ipc.send('task', { type: 'closeWin' });
  }

  function handleInput(event) {
    const target = event.target;
    if (!target || !target.id) return;
    if (target.id === 'global-search') {
      if (state.view === 'library') {
        state.library.query = target.value || '';
        updateLibraryGridOnly();
        const localInput = document.getElementById('library-search');
        if (localInput) localInput.value = state.library.query;
        updateLibrarySearchToggleState();
      }
      const clearBtn = document.getElementById('search-clear-btn');
      if (clearBtn) clearBtn.hidden = !String(target.value || '').length;
      updateSearchToggleState();
    } else if (target.id === 'library-search') {
      state.library.query = target.value || '';
      updateLibraryGridOnly();
      const gs = document.getElementById('global-search');
      if (gs) gs.value = state.library.query;
      updateSearchToggleState();
      updateLibrarySearchToggleState();
    } else if (target.id === 'review-text-input' && state.modal && state.modal.type === 'review') {
      state.modal.draft.text = target.value || '';
      const count = document.getElementById('review-char-count');
      if (count) count.textContent = String(String(target.value || '').length);
    } else if (target.id === 'install-path-input' && state.modal && state.modal.type === 'install') {
      state.modal.installPath = target.value;
    } else if (target.id === 'paths-install-path' && state.modal && state.modal.type === 'paths') {
      state.modal.draft.installPath = target.value;
    } else if (target.id === 'paths-download-path' && state.modal && state.modal.type === 'paths') {
      state.modal.draft.downloadPath = target.value;
    } else if (target.id === 'settings-install-path' && state.modal && state.modal.type === 'settings') {
      state.modal.draft.installPath = target.value;
    } else if (target.id === 'settings-download-path' && state.modal && state.modal.type === 'settings') {
      state.modal.draft.downloadPath = target.value;
    }
  }

  function handleChange(event) {
    const target = event.target;
    if (!target || !target.id) return;
    if (target.id === 'install-pkg-select' && state.modal && state.modal.type === 'install') {
      state.modal.pkgIndex = Number(target.value) || 0;
      state.modal.error = '';
      renderModal();
    } else if (target.id === 'opt-shortcut' && state.modal && state.modal.type === 'install') {
      state.modal.createShortcut = !!target.checked;
    } else if (target.id === 'opt-remove-installer' && state.modal && state.modal.type === 'install') {
      state.modal.removeInstaller = !!target.checked;
    } else if (target.id === 'settings-opt-shortcut' && state.modal && state.modal.type === 'settings') {
      state.modal.draft.createShortcut = !!target.checked;
    } else if (target.id === 'settings-opt-remove' && state.modal && state.modal.type === 'settings') {
      state.modal.draft.removeInstaller = !!target.checked;
    }
  }

  function handleSubmit(event) {
    if (event.target && event.target.id === 'global-search-form') {
      event.preventDefault();
      submitGlobalSearch();
    }
  }

  function handleKeyDown(event) {
    const key = String(event.key || '');
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'k') {
      event.preventDefault();
      openGlobalSearch({ focus: true, select: true });
      return;
    }
    if (state.modal && state.modal.type === 'lightbox' && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      event.preventDefault();
      cycleLightbox(key === 'ArrowRight' ? 1 : -1);
      return;
    }
    if (key === 'F11') {
      event.preventDefault();
      toggleFullScreen();
      return;
    }
    if (key === 'Escape') {
      if (state.modal) {
        if (state.modal.type !== 'install' || !state.modal.busy) { event.preventDefault(); closeModal(); }
      } else if (document.getElementById('top-search') && document.getElementById('top-search').classList.contains('open')) {
        event.preventDefault(); closeGlobalSearch(true);
      } else if (document.getElementById('library-search-box') && document.getElementById('library-search-box').classList.contains('open')) {
        event.preventDefault(); closeLibrarySearch(true);
      } else if (state.view === 'detail') {
        event.preventDefault(); goBack();
      }
      return;
    }
    if (key === 'Enter' && event.target && event.target.id === 'global-search') {
      event.preventDefault();
      submitGlobalSearch();
    }
  }

  function bindDomEvents() {
    document.addEventListener('click', handleClick);
    document.addEventListener('input', handleInput);
    document.addEventListener('change', handleChange);
    document.addEventListener('submit', handleSubmit);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('wheel', handleLightboxWheel, { passive: false });
    document.addEventListener('touchstart', handleLightboxTouchStart, { passive: true });
    document.addEventListener('touchend', handleLightboxTouchEnd, { passive: false });
    document.addEventListener('dblclick', function (event) {
      if (!event.target.closest) return;
      if (state.windowFullScreen) return;
      if (event.target.closest('.topbar') && !event.target.closest('button,input,form,a')) {
        ipc.send('task', { type: 'windowmax' });
        setTimeout(function () { syncWindowStateFrom(getAppWindow()); }, 120);
      }
    });
    document.addEventListener('error', function (event) {
      const t = event.target;
      if (!t || t.tagName !== 'IMG') return;
      const fallback = t.getAttribute('data-fallback');
      if (fallback && !t.getAttribute('data-fallback-used')) {
        t.setAttribute('data-fallback-used', '1');
        if (fallback !== t.getAttribute('src')) { t.src = fallback; return; }
      }
      t.classList.add('img-broken');
    }, true);
    document.addEventListener('load', function (event) {
      const t = event.target;
      if (!t || t.tagName !== 'IMG' || !t.classList.contains('lib-art')) return;
      const w = t.naturalWidth || 0;
      const h = t.naturalHeight || 0;
      if (!w || !h || w / h >= 1.35) return;
      const wrap = t.closest('.lib-art-wrap');
      if (!wrap) return;
      wrap.classList.add('square-art');
      try { wrap.style.setProperty('--lib-art', 'url("' + String(t.currentSrc || t.src).replace(/["\\\n\r]/g, '') + '")'); } catch (e) { /* ignore */ }
    }, true);
    document.addEventListener('scroll', function (event) {
      if (event.target && event.target.classList && event.target.classList.contains('genre-rail')) updateGenreRailButtons();
    }, true);
    document.addEventListener('focusout', function (event) {
      const target = event.target;
      if (!target || target.id !== 'library-search') return;
      setTimeout(function () {
        if (state.view !== 'library' || state.modal) return;
        const box = document.getElementById('library-search-box');
        if (!box || !box.classList.contains('open')) return;
        if (document.getElementById('gp-vk-layer')) return;
        const active = document.activeElement;
        if (active && box.contains(active)) return;
        closeLibrarySearch(false);
      }, 220);
    });
    window.addEventListener('resize', function () {
      updateGenreRailButtons();
      scheduleAutoFill();
      if (!state.windowFullScreen) syncWindowStateFrom(getAppWindow());
      if (state.view === 'store' || state.view === 'browse') { restoreAllPrunedGameCards(); scheduleCardWindowing(40); }
    });
    const refreshAfterBackground = function () {
      if (!initialized || state.modal || document.hidden) return;
      if (state.view === 'library' || state.view === 'detail' || state.view === 'downloads' || state.view === 'favorites') {
        refreshLibraryHealth();
        const active = document.activeElement;
        if (state.view === 'library' && active && active.id === 'library-search') updateLibraryGridOnly();
        else renderMain({ keepScroll: true });
      }
    };
    window.addEventListener('focus', refreshAfterBackground);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshAfterBackground(); });
    const main = mainEl();
    if (main) main.addEventListener('scroll', function () {
      const topbar = document.getElementById('topbar');
      if (topbar && state.view === 'library') topbar.classList.toggle('scrolled', main.scrollTop > 20);
      if (state.view === 'store' || state.view === 'browse') scheduleCardWindowing(24);
      const nearBottom = main.scrollTop + main.clientHeight >= main.scrollHeight - 520;
      if (!nearBottom) return;
      if (state.view === 'store' && state.home && !state.homeLoading && !state.homeLoadingMore) {
        const list = state.home.list || [];
        if (list.length < (Number(state.homeTotal) || 0)) loadMoreHome();
      } else if (state.view === 'browse' && !state.browse.loading && !state.browse.loadingMore) {
        if (state.browse.list.length < state.browse.total) loadMoreBrowse();
      }
    }, { passive: true });
    window.addEventListener('hashchange', handleRouteChange);
  }

  function bindIpc() {
    ipc.on('panUserList', function (_event, data) {
      state.panUsers = Array.isArray(data) ? data : [];
      state.panUsersLoaded = true;
      updateTopbarView();
      updateCardStates();
      if (state.view === 'downloads' && !state.modal) renderMain({ keepScroll: true });
      if (state.modal && (state.modal.type === 'pan-accounts' || state.modal.type === 'settings')) renderModal();
      setTimeout(maybeShowOnboarding, 650);
    });
    ipc.on('appStoreList', function (_event, data) {
      const previousKey = (state.library.items || []).map(function (item) { return item.id + '|' + item.installpath + '|' + item.openPath; }).join(',');
      state.library.items = Array.isArray(data) ? data : [];
      state.libraryLoaded = true;
      refreshLibraryHealth();
      if (window.PlaytimeTracker && typeof PlaytimeTracker.setKnownGames === 'function') PlaytimeTracker.setKnownGames(state.library.items);
      if (state.view === 'detail' && state.detail.mode === 'local' && state.detail.localId != null) {
        const freshLocal = state.library.items.find(function (item) { return String(item.id) === String(state.detail.localId); });
        if (freshLocal) state.detail.local = freshLocal;
      }
      preloadLocalMatches();
      const nextKey = state.library.items.map(function (item) { return item.id + '|' + item.installpath + '|' + item.openPath; }).join(',');
      if (previousKey !== nextKey && state.view === 'library') resetLibraryHero();
      updateTopbarView();
      updateDock();
      if (pendingHomeWait) {
        pendingHomeWait = false;
      const bootApp = document.getElementById('app');
      if (bootApp) bootApp.classList.remove('booting');
      handleRouteChange();
      setTimeout(maybeShowPathPrompt, 0);
      return;
      }
      if (state.view === 'library') {
        const active = document.activeElement;
        if (active && active.id === 'library-search') updateLibraryGridOnly();
        else renderMain({ keepScroll: true });
      } else if ((state.view === 'downloads' || state.view === 'favorites') && !state.modal) {
        renderMain({ keepScroll: true });
      } else if (state.view === 'detail' && !state.modal) {
        renderMain({ keepScroll: true });
      } else if (state.view === 'store') {
        updateCardStates();
      } else {
        updateCardStates();
      }
    });
    ipc.on('downlist', function (_event, payload) {
      handleDownlistPayload(payload);
    });
    ipc.on('ode-launch-fullscreen', function () {
      applyLaunchFullscreen();
    });
    ipc.on('task', function (_event, message) {
      if (!message || typeof message !== 'object') return;
      if (message.type === 'windowState') {
        state.windowMaximized = !!message.maximized;
        updateTopbarView();
        return;
      }
      if (/LoginWindowClosed$/.test(String(message.type || ''))) {
        const justSucceeded = state.panLoginSuccessAt && (Date.now() - state.panLoginSuccessAt) < 6000;
        const closedLabel = state.panLoginPendingLabel;
        state.panLoginPending = '';
        state.panLoginPendingLabel = '';
        if (state.modal && state.modal.type === 'pan-accounts' && state.modal.pending) {
          state.modal.pending = '';
          renderModal();
        }
        setTimeout(function () { ipc.send('task', { type: 'getPanUserList' }); }, 450);
        if (closedLabel && !justSucceeded) showToast('已关闭' + closedLabel + '登录窗口。', 'info', 2600);
        return;
      }
      if (message.type === 'unloadResource') {
        const id = String(message.id);
        const m = state.modal;
        if (m && m.type === 'uninstall' && String(m.localId) === id) {
          if (message.state === 'progress' && m.step === 'progress') {
            m.percent = Math.max(0, Math.min(100, Number(message.percent) || 0));
            m.message = cleanInline(message.message || '正在卸载…');
            renderModal();
          } else if ((message.state === 'success' || message.state === 'warning') && m.step === 'progress') {
            m.step = 'success';
            m.percent = 100;
            m.message = cleanInline(message.message || '卸载完成');
            renderModal();
            refreshAppStore();
            setTimeout(refreshAppStore, 500);
            showToast('已卸载', 'success', 1600);
          } else if (message.state === 'error' && m.step === 'progress') {
            m.step = 'error';
            m.error = cleanInline(message.message || '卸载失败');
            renderModal();
            showToast('卸载失败', 'error', 3000);
          }
          return;
        }
        if (message.state === 'success' || message.state === 'warning') {
          refreshAppStore();
          showToast(cleanInline(message.message) || '卸载完成', 'success', 2600);
        } else if (message.state === 'error') {
          showToast(cleanInline(message.message) || '卸载失败', 'error', 3200);
        }
        return;
      }
      if (message.type === 'MessAgeAlert') {
        const text = cleanInline(message.message);
        if (message.task === 'addPanUserInfo') {
          const label = state.panLoginPendingLabel || panProviderLabel(message.panCategory);
          if (message.state === 'success') {
            state.panLoginSuccessAt = Date.now();
            state.panLoginPending = '';
            state.panLoginPendingLabel = '';
            if (state.modal && state.modal.type === 'pan-accounts') state.modal.pending = '';
            showToast(label + '登录成功，账号已保存。', 'success', 3800);
            ipc.send('task', { type: 'getPanUserList' });
            setTimeout(function () { ipc.send('task', { type: 'getPanUserList' }); }, 1200);
          } else if (message.state === 'error') {
            state.panLoginPending = '';
            state.panLoginPendingLabel = '';
            if (state.modal && state.modal.type === 'pan-accounts') {
              state.modal.pending = '';
              state.modal.error = text || (label + '登录失败');
              renderModal();
            }
            showToast(text || (label + '登录失败'), 'error', 5600);
          }
          return;
        }
        if (message.state === 'error' && text) {
          state.lastOdeAlert = text;
          state.lastOdeAlertTime = Date.now();
          if (message.task === 'deleteDownRecord' && state.pendingTaskDeleteId) {
            state.pendingTaskDeleteId = '';
            if (state.view === 'downloads' && !state.modal) renderMain({ keepScroll: true });
          }
          showToast(text, 'error', 5600);
        }
        return;
      }
      if (message.type === 'appStoreAdded' || message.type === 'appStoreRemoved') {
        refreshAppStore();
      }
    });
    ipc.on('yidongResourceListParset', function (_event, payload) {
      if (!payload || !state.pendingYidong[payload.requestId]) return;
      const pending = state.pendingYidong[payload.requestId];
      delete state.pendingYidong[payload.requestId];
      clearTimeout(pending.timer);
      pending.resolve(payload.data || { erron: 1, message: '解析失败', list: [] });
    });
    ipc.on('parseUrl', function (_event, payload) {
      if (!payload || payload.type !== 'TianYiListParset') return;
      const pending = state.pendingTianyi[payload.state];
      if (!pending) return;
      delete state.pendingTianyi[payload.state];
      clearTimeout(pending.timer);
      pending.resolve(payload.data || { erron: 1, message: '解析失败', list: [] });
    });
    ipc.on('RenewData', function (_event, payload) {
      if (payload && payload.data) state.config = payload.data;
    });
  }

  function initialize() {
    if (initialized) return;
    initialized = true;
    loadPrefs();
    buildTopbarShell();
    bindWindowStateEvents();
    bindIpc();
    bindDomEvents();
    if (window.PlaytimeTracker) PlaytimeTracker.setChangeHandler(onPlaytimeChanged);
    const app = document.getElementById('app');
    const initialRoute = parseHashRoute();
    const waitForLibrary = initialRoute.name === 'home';
    if (app && !waitForLibrary) app.classList.remove('booting');
    state.booted = true;
    ipc.send('task', { type: 'getPanUserList' });
    ipc.send('task', { type: 'getAppStoreList', search: '' });
    ipc.send('task', { type: 'syncDownlist' });
    handleRouteChange();
    if (!pendingHomeWait) maybeShowPathPrompt();
    if (launchArgRequestsFullscreen()) launchFullscreenPending = true;
    if (launchFullscreenPending) applyLaunchFullscreen();
    if (waitForLibrary) {
      setTimeout(function () {
        if (state.libraryLoaded) return;
        state.libraryLoaded = true;
        if (app) app.classList.remove('booting');
      if (pendingHomeWait) {
        pendingHomeWait = false;
        handleRouteChange();
        setTimeout(maybeShowPathPrompt, 0);
      }
      }, 1800);
    }
    window.dispatchEvent(new CustomEvent('ode-epic-ready'));
    window.addEventListener('ode-gc-update', onUpdateState);
    setTimeout(function () { if (state.panUsersLoaded) maybeShowOnboarding(); }, 2400);
    scheduleAutoUpdate(6000);
    setInterval(refreshLivePlaytimeLabels, 1000);
    // A small second nudge makes the first render robust if ODE's main process was still initializing.
    setTimeout(function () {
      if (!state.panUsers.length) ipc.send('task', { type: 'getPanUserList' });
      if (!state.downloads.initialized) ipc.send('task', { type: 'syncDownlist' });
    }, 1200);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
  else initialize();

  /* Test / maintenance surface: read-only state plus a few safe public calls. No credentials are stored here. */
  window.updateSearchToggleState = updateSearchToggleState;
  window.updateLibrarySearchToggleState = updateLibrarySearchToggleState;
  window.__epicOde = {
    state: state,
    navigate: navigate,
    loadHome: loadHome,
    loadBrowse: loadBrowse,
    loadMoreBrowse: loadMoreBrowse,
    openGlobalSearch: openGlobalSearch,
    closeGlobalSearch: closeGlobalSearch,
    toggleGlobalSearch: toggleGlobalSearch,
    openGameById: openGameById,
    openLocalDetail: openLocalDetail,
    selectLibraryHero: selectLibraryHero,
    cycleLibraryHero: cycleLibraryHero,
    cycleStoreGenre: cycleStoreGenre,
    cycleOnlineRanking: cycleOnlineRanking,
    toggleFullScreen: toggleFullScreen,
    maybeShowOnboarding: maybeShowOnboarding,
    openInstallModal: openInstallModal,
    openSettingsModal: openSettingsModal,
    confirmInstall: confirmInstall,
    cycleLightbox: cycleLightbox,
    selectLightbox: selectLightbox,
    selectDetailMedia: selectDetailMedia,
    stepDetailMedia: stepDetailMedia,
    launchLocal: launchLocal,
    refreshAppStore: refreshAppStore,
    requestDownloadsSync: requestDownloadsSync,
    requestGameList: requestGameList,
    requestGameDetail: requestGameDetail,
    requestGamePackages: requestGamePackages,
    resolveInstallSource: resolveInstallSource,
    startInstall: startInstall,
    taskStats: taskStats,
    getActiveTasks: getActiveTasks,
    getOngoingTasks: getOngoingTasks,
    showToast: showToast,
    refreshLibraryHealth: refreshLibraryHealth,
    openLibraryHealthModal: openLibraryHealthModal,
    openRepairLocalModal: openRepairLocalModal,
    openLocalOptionsModal: openLocalOptionsModal,
    openSaveDirsModal: openSaveDirsModal,
    ensureLocalDiskUsage: ensureLocalDiskUsage,
    exportLocalBackupTo: exportLocalBackupTo,
    collectBackupData: collectBackupData,
    stageImportBackupFrom: stageImportBackupFrom,
    confirmImportBackup: confirmImportBackup,
    pruneFarGameCards: pruneFarGameCards,
    restoreAllPrunedGameCards: restoreAllPrunedGameCards
  };
})();
