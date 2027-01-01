/* ODE 游戏中心 · 视图模板层（所有在线数据在渲染前都经过转义与校验） */

function gameVisual(game) {
  if (!game) return '';
  return imageUrl(game.thumbnail_img) || imageUrl(game.appIco) || imageUrl(game.iconPath) || '';
}

function activeNavRoute() {
  if (state.view === 'store' || state.view === 'browse') return 'store';
  if (state.view === 'favorites') return 'favorites';
  if (state.view === 'detail') return state.detail && state.detail.origin === 'library' ? 'library' : (state.detail && state.detail.origin || 'store');
  return state.view;
}

function buildTopbarShell() {
  const el = document.getElementById('topbar');
  el.innerHTML =
    '<div class="topbar-left">' +
      '<button type="button" class="brand" data-action="nav-home" title="首页" aria-label="ODE 游戏中心首页">' +
        '<span class="brand-mark">' + logoMark(32) + '</span>' +
        '<span class="brand-word"><b>ODE</b></span>' +
      '</button>' +
      '<div class="topbar-nav-zone">' +
        '<nav class="topnav" aria-label="主导航">' +
          '<span class="gp-ctx-hint gp-page-key" aria-hidden="true"><span class="gp-glyph gp-pill">LT</span></span>' +
          '<button type="button" class="topnav-item" data-action="nav" data-nav="store" data-route="store">' + icon('store', 15) + '<span>商城</span></button>' +
          '<button type="button" class="topnav-item" data-action="nav" data-nav="library" data-route="library">' + icon('library', 15) + '<span>库</span> <span id="nav-library-count" class="topnav-count">0</span></button>' +
          '<span class="gp-ctx-hint gp-page-key" aria-hidden="true"><span class="gp-glyph gp-pill">RT</span></span>' +
        '</nav>' +
        '<div class="top-search" id="top-search">' +
          '<form id="global-search-form" class="search-box" role="search" autocomplete="off">' +
            '<input id="global-search" type="text" autocomplete="off" spellcheck="false" placeholder="搜索游戏…" aria-label="搜索游戏">' +
            '<button type="button" id="search-clear-btn" class="search-clear" data-action="clear-search" title="清除搜索" hidden>' + icon('close', 13) + '</button>' +
          '</form>' +
          '<button type="button" class="top-search-toggle icon-btn" id="top-search-toggle" data-action="toggle-global-search" title="搜索" aria-label="搜索" aria-expanded="false">' + icon('search', 18) + '<i class="search-active-dot" hidden></i></button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="topbar-right">' +
      '<button type="button" class="gp-status-btn" id="gp-status-btn" data-action="open-gamepad-help" title="手柄">' +
        icon('gamepad', 17) + '<i class="gp-status-dot"></i><span class="gp-status-label">手柄</span>' +
      '</button>' +
      '<button type="button" class="icon-btn downloads-btn" id="top-downloads-btn" data-action="nav" data-nav="downloads" title="下载">' +
        icon('download', 19) + '<span id="top-download-badge" class="icon-badge" hidden>0</span>' +
      '</button>' +
      '<button type="button" class="icon-btn favorites-btn" id="top-favorites-btn" data-action="nav" data-nav="favorites" title="收藏" aria-label="收藏">' +
        icon('star', 19) + '<span id="top-favorites-badge" class="icon-badge" hidden>0</span>' +
      '</button>' +
      '<button type="button" class="icon-btn" data-action="open-settings" title="设置">' + icon('settings', 19) + '</button>' +
      '<span class="topbar-sep"></span>' +
      '<div class="win-controls">' +
        '<button type="button" class="win-btn" data-action="minimize-window" title="最小化">' + icon('minimize', 15) + '</button>' +
        '<button type="button" class="win-btn" id="win-max-btn" data-action="maximize-window" title="最大化">' + icon('maximize', 14) + '</button>' +
        '<button type="button" class="win-btn" id="win-full-btn" data-action="toggle-fullscreen" title="全屏 (F11)" aria-label="全屏">' + icon('fullscreen', 14) + '</button>' +
        '<button type="button" class="win-btn close" data-action="close-window" title="关闭">' + icon('close', 15) + '</button>' +
      '</div>' +
    '</div>';
}

function updateTopbarView() {
  const topbar = document.getElementById('topbar');
  if (!topbar) return;
  const main = document.getElementById('main');
  const active = activeNavRoute();
  const heroHome = state.view === 'library' && state.library.items.length > 0;
  topbar.classList.toggle('overlay', heroHome);
  topbar.classList.toggle('scrolled', heroHome && !!main && main.scrollTop > 20);
  topbar.querySelectorAll('.topnav-item').forEach(function (btn) {
    btn.classList.toggle('active', btn.dataset.route === active);
  });
  const count = document.getElementById('nav-library-count');
  if (count) count.textContent = String(state.library.items.length);
  const activeTasks = getActiveTasks();
  const ongoingTasks = getOngoingTasks();
  const badge = document.getElementById('top-download-badge');
  if (badge) {
    badge.hidden = ongoingTasks.length === 0;
    badge.textContent = String(ongoingTasks.length);
  }
  const dlBtn = document.getElementById('top-downloads-btn');
  if (dlBtn) dlBtn.classList.toggle('active', state.view === 'downloads' || ongoingTasks.length > 0);
  const favorites = window.FavoriteStore && typeof FavoriteStore.list === 'function' ? FavoriteStore.list() : [];
  const favBadge = document.getElementById('top-favorites-badge');
  if (favBadge) {
    favBadge.hidden = favorites.length === 0;
    favBadge.textContent = String(favorites.length);
  }
  const favBtn = document.getElementById('top-favorites-btn');
  if (favBtn) {
    favBtn.classList.toggle('active', state.view === 'favorites' || (state.view === 'detail' && state.detail && state.detail.origin === 'favorites'));
  }
  const winBtn = document.getElementById('win-max-btn');
  if (winBtn) {
    winBtn.innerHTML = icon(state.windowMaximized ? 'restore' : 'maximize', 14);
    winBtn.title = state.windowMaximized ? '还原' : '最大化';
  }
  const fullBtn = document.getElementById('win-full-btn');
  if (fullBtn) {
    fullBtn.innerHTML = icon(state.windowFullScreen ? 'fullscreen-exit' : 'fullscreen', 14);
    fullBtn.title = state.windowFullScreen ? '退出全屏 (F11)' : '全屏 (F11)';
    fullBtn.setAttribute('aria-label', state.windowFullScreen ? '退出全屏' : '全屏');
    fullBtn.setAttribute('aria-pressed', state.windowFullScreen ? 'true' : 'false');
  }
  const appNode = document.getElementById('app');
  if (appNode) {
    appNode.classList.toggle('maximized', !!state.windowMaximized);
    appNode.classList.toggle('fullscreen', !!state.windowFullScreen);
  }
  const input = document.getElementById('global-search');
  const clearBtn = document.getElementById('search-clear-btn');
  if (input) {
    const isLibrary = state.view === 'library';
    const desired = state.view === 'browse' ? (state.browse.q || '') : (isLibrary ? (state.library.query || '') : '');
    if (document.activeElement !== input) input.value = desired;
    input.placeholder = isLibrary ? '筛选本地游戏…' : '搜索游戏…';
    if (clearBtn) clearBtn.hidden = !String(input.value || '').length;
  }
  if (typeof updateSearchToggleState === 'function') updateSearchToggleState();
  if (typeof updateLibrarySearchToggleState === 'function') updateLibrarySearchToggleState();
}

/* ---------- shared content pieces ---------- */
// Fixed Store category priority (blockbuster-heavy genres first). Unknown
// categories added by ODE later are kept after these, in ODE's original order.
const GENRE_PRIORITY = ['动作冒险', '角色扮演', '枪战射击', '恐怖惊悚', '策略战棋', '即时战略', '模拟经营', '体育竞速', '模拟机整合', '休闲益智'];
function orderedCategories(categories) {
  return (Array.isArray(categories) ? categories : []).map(function (cat, index) {
    return { cat: cat, index: index, rank: GENRE_PRIORITY.indexOf(cleanInline(cat && cat.name)) };
  }).sort(function (a, b) {
    if (a.rank >= 0 && b.rank >= 0) return a.rank - b.rank;
    if (a.rank >= 0) return -1;
    if (b.rank >= 0) return 1;
    return a.index - b.index;
  }).map(function (row) { return row.cat; });
}

function renderSkeletonCards(count) {
  let html = '';
  for (let i = 0; i < count; i += 1) {
    html += '<div class="skeleton-card"><div class="sk-art"></div><div class="sk-line"></div><div class="sk-line short"></div></div>';
  }
  return html;
}

function renderEmptyState(iconName, title, description, actionsHtml, compact) {
  return '<div class="empty-state' + (compact ? ' compact' : '') + '">' +
    '<div class="empty-icon">' + icon(iconName || 'info', 26) + '</div>' +
    '<h2>' + esc(title) + '</h2>' +
    (description ? '<p>' + esc(description) + '</p>' : '') +
    (actionsHtml ? '<div>' + actionsHtml + '</div>' : '') +
    '</div>';
}

function renderErrorState(title, description, action, actionLabel) {
  return renderEmptyState('alert', title, description || '请稍后重试。',
    action ? '<button type="button" class="btn btn-secondary" data-action="' + esc(action) + '">' + icon('refresh', 15) + ' ' + esc(actionLabel || '重试') + '</button>' : '');
}

function renderCategoryChips(categories, activeId, keepSearch) {
  const active = String(activeId || '5');
  const keep = keepSearch ? ' data-keep-search="1"' : '';
  let html = '<div class="cat-strip"><button type="button" class="cat-chip' + (active === '5' ? ' active' : '') + '" data-action="open-category" data-cat="5"' + keep + '>全部类型</button>';
  (categories || []).forEach(function (cat) {
    html += '<button type="button" class="cat-chip' + (String(cat.id) === active ? ' active' : '') + '" data-action="open-category" data-cat="' + esc(cat.id) + '"' + keep + '>' + esc(cat.name) + '</button>';
  });
  return html + '</div>';
}

function renderQuickState(game) {
  const local = installedForGame(game);
  if (local) return { type: 'installed', local: local, html: icon('play', 13) + '启动' };
  const task = activeTaskForGame(game);
  if (task) {
    const stats = taskStats(task);
    return { type: 'installing', task: task, html: '<span class="spin" style="width:11px;height:11px;border-width:2px"></span>' + Math.floor(stats.progress) + '%' };
  }
  return { type: 'install', html: icon('download', 13) + '安装' };
}

function renderGameCardBody(game) {
  if (!game) return '';
  const img = gameVisual(game);
  const parts = titleParts(game.post_title);
  const installed = installedForGame(game);
  const quick = renderQuickState(game);
  const genre = cleanInline(game.categories) || cleanInline(game.category);
  return '<div class="game-art-wrap">' +
      // Store/browse cards are rendered in batches (24) by the infinite grid. Load their artwork
      // eagerly instead of relying on Chromium's native lazy loader inside the #main scroller:
      // at large window sizes native lazy images could pop in late while scrolling or stay blank
      // until a window resize re-triggered layout. Eager batches decode ahead of the viewport.
      (img ? '<img class="game-art" src="' + esc(img) + '" alt="" decoding="async" draggable="false">' : '') +
      '<div class="game-art-shade"></div>' +
      (genre ? '<span class="game-genre-tag" title="' + esc(genre) + '">' + esc(genre) + '</span>' : '') +
      '<span class="game-installed-badge" title="已安装" aria-label="已安装"' + (installed ? '' : ' hidden') + '>' + icon('check', 12) + '</span>' +
      '<button type="button" class="game-quick ' + quick.type + '" data-action="card-action" data-id="' + esc(game.id) + '">' + quick.html + '</button>' +
    '</div>' +
    '<div class="game-card-title" title="' + esc(parts.full) + '">' + esc(parts.main) + '</div>' +
    ((parts.sub || cleanInline(game.Subtitle)) ? '<div class="game-card-meta">' + esc(parts.sub || cleanInline(game.Subtitle)) + '</div>' : '');
}

function renderGameCard(game) {
  if (!game) return '';
  return '<article class="game-card" data-game-card data-game-id="' + esc(game.id) + '" tabindex="0" role="button">' +
    renderGameCardBody(game) +
  '</article>';
}

function renderGameGrid(list) {
  return '<div class="game-grid">' + (list || []).map(renderGameCard).join('') + '</div>';
}

function renderInfiniteFooter(loading, hasMore, id) {
  const attr = id ? ' id="' + esc(id) + '"' : '';
  if (loading) return '<div' + attr + ' class="infinite-footer loading" aria-hidden="true"><span class="spin"></span></div>';
  if (hasMore) return '<div' + attr + ' class="infinite-footer" aria-hidden="true"><span class="scroll-more-dots"><i></i><i></i><i></i></span></div>';
  return '<div' + attr + ' class="infinite-footer done" aria-hidden="true"><span class="load-end-bar"></span></div>';
}

function renderGenreRail(categories, options) {
  const opts = options || {};
  const activeId = opts.activeId != null ? String(opts.activeId) : '';
  const keep = opts.keepSearch ? ' data-keep-search="1"' : '';
  let html = '<div class="genre-rail-wrap">' +
    '<span class="gp-ctx-hint gp-rail-key" aria-hidden="true"><span class="gp-glyph gp-pill">LB</span></span>' +
    '<button type="button" class="rail-btn prev" data-action="scroll-genre-rail" data-dir="-1" data-gp-skip="1" title="向左" aria-label="向左滚动类型">' + icon('chevron-left', 18) + '</button>' +
    '<div class="genre-rail' + (opts.activeId != null ? ' has-active' : '') + '" tabindex="-1"' + (opts.activeId != null ? ' data-center-active="1"' : '') + '>';
  if (opts.includeAll) {
    const allOn = !activeId || activeId === '5';
    html += '<button type="button" class="genre-tile genre-all genre-tone-0' + (allOn ? ' active' : '') + '" data-action="open-category" data-cat="5"' + keep + (allOn ? ' aria-current="true"' : '') + '>' +
      '<span class="genre-icon">' + icon('layers', 21) + '</span>' +
      '<span class="genre-name">全部类型</span>' +
    '</button>';
  }
  (categories || []).forEach(function (cat, index) {
    const meta = CATEGORY_META[String(cat.id)] || { en: 'PC GAMES', icon: 'layers' };
    const on = activeId && String(cat.id) === activeId;
    html += '<button type="button" class="genre-tile genre-tone-' + (index % 4) + (on ? ' active' : '') + '" data-action="open-category" data-cat="' + esc(cat.id) + '"' + keep + (on ? ' aria-current="true"' : '') + '>' +
      '<span class="genre-icon">' + icon(meta.icon, 21) + '</span>' +
      '<span class="genre-name">' + esc(cat.name) + '</span>' +
    '</button>';
  });
  return html + '</div>' +
    '<button type="button" class="rail-btn next" data-action="scroll-genre-rail" data-dir="1" data-gp-skip="1" title="向右" aria-label="向右滚动类型">' + icon('chevron-right', 18) + '</button>' +
    '<span class="gp-ctx-hint gp-rail-key" aria-hidden="true"><span class="gp-glyph gp-pill">RB</span></span></div>';
}

function renderRankingTabs() {
  const active = normalizeRanking(state.ranking);
  return '<div class="rank-tabs" role="group" aria-label="排序">' +
    '<span class="gp-ctx-hint gp-rank-hint" aria-hidden="true"><span class="gp-glyph y">Y</span></span>' + RANKING_OPTIONS.map(function (o) {
    const on = o.value === active;
    return '<button type="button" class="rank-tab' + (on ? ' active' : '') + (o.value ? ' hot' : '') + '" data-action="set-online-ranking" data-ranking="' + esc(o.value) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
      (o.value ? icon('fire', 12) : '') + esc(o.label) + '</button>';
  }).join('') + '</div>';
}

function localMatchedGame(item) {
  if (!item) return null;
  const value = state.localMatches[String(item.id)];
  return value && typeof value === 'object' ? value : null;
}

// Library artwork must use the exact same high-resolution cover the Store uses.
// `undefined` = match still resolving (placeholder instead of the square icon);
// `null` = no online match was found (graceful fallback to the local icon).
function localVisual(item) {
  if (!item) return '';
  const id = String(item.id);
  if (!Object.prototype.hasOwnProperty.call(state.localMatches, id)) return '';
  const match = state.localMatches[id];
  if (match === undefined) return '';
  if (match) return gameVisual(match) || imageUrl(item.iconPath);
  return imageUrl(item.iconPath);
}

function renderLibraryHero(items, index) {
  if (!items || !items.length) return '';
  const i = Math.max(0, Math.min(Number(index) || 0, items.length - 1));
  const item = items[i];
  const parts = titleParts(item.title);
  const img = localVisual(item);
  const pt = window.PlaytimeTracker ? PlaytimeTracker.summaryForLocal(item) : null;
  const running = !!(pt && pt.running);
  const played = !!(pt && (pt.running || pt.lastPlayedAt || pt.totalSeconds > 0));
  const health = state.libraryHealth[String(item.id)] || localHealthOf(item);
  const broken = !health.ok;
  const playLine = window.PlaytimeTracker ? libraryPlaytimeLine(pt) : '未玩';
  const stateLabel = broken ? '路径失效' : (running ? '正在游玩' : (i === 0 ? (played ? '最近游玩' : '最新安装') : '本地游戏'));
  let dots = '';
  for (let d = 0; d < items.length; d += 1) {
    dots += '<button type="button" class="hero-dot' + (d === i ? ' active' : '') + '" data-action="hero-dot" data-index="' + d + '" aria-label="' + esc(displayTitle(items[d].title)) + '" title="' + esc(displayTitle(items[d].title)) + '"></button>';
  }
  return '<section id="hero" class="hero library-hero" data-hero-local-id="' + esc(item.id) + '">' +
    '<div class="hero-backdrop local ' + (img ? '' : 'empty') + '" style="' + bgStyle(img) + '"></div>' +
    '<div class="hero-vignette"></div>' +
    '<div class="hero-content">' +
      '<div class="hero-kicker"><span class="hero-state' + (broken ? ' invalid' : '') + '"><i class="dot ' + (broken ? 'red' : (running ? '' : 'blue')) + '"></i>' + esc(stateLabel) + '</span>' +
        (i > 0 ? '<span class="hero-count">' + (i + 1) + ' / ' + items.length + '</span>' : '') + '</div>' +
      '<h1 class="hero-title">' + esc(parts.main) + '</h1>' +
      (parts.sub ? '<div class="hero-subtitle">' + esc(parts.sub) + '</div>' : '') +
      (played ? '<div class="hero-meta"><span class="hero-playtime">' + icon('clock', 13) + '<span id="hero-playtime-live">' + esc(playLine) + '</span></span></div>' : '') +
      '<div class="hero-actions">' +
        '<button type="button" class="btn btn-primary btn-lg" data-action="launch-local" data-local-id="' + esc(item.id) + '">' + icon('play', 17) + '启动</button>' +
        '<button type="button" class="btn btn-glass btn-lg" data-action="open-local-detail" data-local-id="' + esc(item.id) + '">' + icon('info', 16) + '详情</button>' +
      '</div>' +
    '</div>' +
    (img ? '<div class="lib-hero-art"><img src="' + esc(img) + '" alt="" draggable="false"></div>' : '') +
    '<div class="hero-dots">' + dots + '</div>' +
    '<div class="hero-edge"></div>' +
  '</section>';
}

function renderStoreSkeleton() {
  return '<div class="store-page">' +
    '<div class="store-body">' +
      '<section class="store-section">' +
        '<div class="game-grid">' + renderSkeletonCards(8) + '</div>' +
      '</section>' +
    '</div>' +
  '</div>';
}

function renderStorePage() {
  if (state.homeLoading && !state.home) return renderStoreSkeleton();
  if (state.homeError && !state.home) {
    return '<div class="store-page"><div class="store-body"><section class="store-section">' +
      renderErrorState('加载失败', state.homeError, 'retry-home', '重试') + '</section></div></div>';
  }
  const home = state.home;
  if (!home) return renderStoreSkeleton();
  const list = home.list || [];
  const categories = orderedCategories(home.parentList || state.categories || []);
  const total = home.Numberofarticlescount || list.length;
  const hasMoreHome = list.length < (Number(state.homeTotal) || Number(total) || list.length);
  return '<div class="store-page">' +
    '<div class="store-body">' +
      '<section class="store-section">' +
        '<div class="section-head"><h2>按类型</h2></div>' +
        renderGenreRail(categories) +
      '</section>' +
      '<section class="store-section" id="home-games">' +
        '<div class="section-head"><h2>在线游戏</h2>' +
          '<div class="section-tools"><span class="store-count" title="在线游戏数量"><i class="dot blue"></i>' + formatCount(total) + '</span>' + renderRankingTabs() +
          '<button type="button" class="icon-btn" data-action="refresh-home" title="刷新">' + icon('refresh', 17) + '</button></div></div>' +
        renderGameGrid(list) +
        renderInfiniteFooter(!!state.homeLoadingMore, hasMoreHome, 'home-load-more') +
      '</section>' +
    '</div>' +
  '</div>';
}

/* ---------- browse ---------- */
function browseHash(cat, q, rank) {
  const params = [];
  if (cat && String(cat) !== '5') params.push('cat=' + encodeURIComponent(String(cat)));
  if (q) params.push('q=' + encodeURIComponent(String(q)));
  const r = normalizeRanking(rank);
  if (r) params.push('rank=' + encodeURIComponent(r));
  return '/browse' + (params.length ? '?' + params.join('&') : '');
}

function browseCategoryName(cat) {
  const cats = (state.browse.parentList && state.browse.parentList.length ? state.browse.parentList : (state.home && state.home.parentList) || []);
  const hit = cats.find(function (c) { return String(c.id) === String(cat); });
  return hit ? hit.name : '全部游戏';
}

function renderBrowsePage() {
  const b = state.browse;
  const title = b.q ? '“' + b.q + '”' : (b.cat && String(b.cat) !== '5' ? browseCategoryName(b.cat) : '全部游戏');
  const cats = orderedCategories(b.parentList && b.parentList.length ? b.parentList : (state.home && state.home.parentList) || state.categories || []);
  let body = '';
  if (b.loading && !b.list.length) {
    body = '<div class="game-grid">' + renderSkeletonCards(12) + '</div>';
  } else if (b.error && !b.list.length) {
    body = renderErrorState('加载失败', b.error, 'refresh-browse', '重试');
  } else if (!b.list.length) {
    body = renderEmptyState('search', '没有结果', '换个关键词或筛选条件试试。',
      '<button type="button" class="btn btn-secondary" data-action="go-store" style="margin-right:8px">返回商店</button>' +
      (b.q ? '<button type="button" class="btn btn-secondary" data-action="clear-browse-search">清除搜索</button>' : ''));
  } else {
    const more = renderInfiniteFooter(!!b.loadingMore, b.list.length < b.total, 'browse-load-more');
    body = '<div class="game-grid">' + b.list.map(renderGameCard).join('') + '</div>' + more;
  }
  return '<div class="browse-page">' +
    '<div class="browse-head">' +
      renderGenreRail(cats, { activeId: b.cat || '5', includeAll: true, keepSearch: true }) +
      '<div class="browse-sort-row browse-title-sort-row">' +
        '<div class="browse-title-row"><h1>' + esc(title) + '</h1>' + (!b.loading ? '<span class="result-count">' + formatCount(b.total) + '</span>' : '') + '</div>' +
        renderRankingTabs() +
      '</div>' +
    '</div>' +
    '<div class="browse-body">' +
      body +
    '</div>' +
  '</div>';
}

/* ---------- library ---------- */
function filteredLibraryItems() {
  const q = cleanInline(state.library.query).toLowerCase();
  const items = orderedLibraryItems();
  if (!q) return items;
  return items.filter(function (item) {
    return [item.title, item.taskname, item.installpath, item.openPath].join('\n').toLowerCase().indexOf(q) >= 0;
  });
}

function orderedLibraryItems() {
  const items = (state.library.items || []).slice();
  const pt = window.PlaytimeTracker;
  if (!pt) return items.sort(function (a, b) { return (Number(b.createtime) || 0) - (Number(a.createtime) || 0); });
  return items.sort(function (a, b) {
    const pa = pt.summaryForLocal(a);
    const pb = pt.summaryForLocal(b);
    if (pa.running !== pb.running) return pa.running ? -1 : 1;
    if (pa.lastPlayedAt !== pb.lastPlayedAt) return pb.lastPlayedAt - pa.lastPlayedAt;
    return (Number(b.createtime) || 0) - (Number(a.createtime) || 0);
  });
}

function libraryPlaytimeLine(pt) {
  if (!pt) return '未玩';
  if (pt.running) return '正在游玩 · ' + PlaytimeTracker.formatDuration(pt.totalSeconds);
  if (pt.lastPlayedAt || pt.totalSeconds > 0) return '已玩 ' + PlaytimeTracker.formatDuration(pt.totalSeconds);
  return '未玩';
}

function renderLibraryCard(item, index) {
  const parts = titleParts(item.title);
  const img = localVisual(item);
  const installedAt = formatDate(Number(item.createtime));
  const pt = window.PlaytimeTracker ? PlaytimeTracker.summaryForLocal(item) : null;
  const running = !!(pt && pt.running);
  const played = !!(pt && (pt.running || pt.lastPlayedAt || pt.totalSeconds > 0));
  const recent = index === 0 && played && !running;
  const health = state.libraryHealth[String(item.id)] || localHealthOf(item);
  return '<div class="lib-card' + (running ? ' is-running' : '') + (index === 0 ? ' is-top' : '') + (health.ok ? '' : ' is-invalid') + '" data-library-card data-local-id="' + esc(item.id) + '" title="' + esc((health.ok ? '' : health.label + ' · ') + (installedAt ? '安装于 ' + installedAt + ' · ' : '') + (item.installpath || '')) + '">' +
    '<div class="lib-art-wrap">' +
      (img ? '<img class="lib-art" src="' + esc(img) + '" alt="" decoding="async" draggable="false">' : '<span class="lib-art-placeholder">' + icon('gamepad', 36) + '</span>') +
      '<div class="lib-shade"></div>' +
      (!health.ok ? '<span class="lib-status lib-invalid" title="' + esc(health.label) + '">' + icon('alert', 11) + '路径失效</span>' : (running ? '<span class="lib-status lib-running" title="运行中"><i class="dot"></i>正在游玩</span>' : (recent ? '<span class="lib-status lib-recent"><i class="dot"></i>最近游玩</span>' : ''))) +
      '<div class="lib-info"><div class="lib-title" title="' + esc(parts.full) + '">' + esc(parts.main) + '</div>' +
        (played ? '<div class="lib-stats' + (running ? ' running' : '') + '">' + icon('clock', 12) + '<span>' + esc(libraryPlaytimeLine(pt)) + '</span></div>' : '') + '</div>' +
      '<button type="button" class="lib-play" data-action="launch-local" data-local-id="' + esc(item.id) + '" title="启动游戏">' + icon('play', 17) + '</button>' +
    '</div>' +
  '</div>';
}

function renderLibraryGridHtml() {
  const items = filteredLibraryItems();
  if (!state.library.items.length) {
    return '<div style="grid-column:1/-1">' + renderEmptyState('layers', '没有本地游戏', '去商店安装一款游戏。',
      '<button type="button" class="btn btn-primary" data-action="nav" data-nav="store">前往商店</button>') + '</div>';
  }
  if (!items.length) {
    return '<div style="grid-column:1/-1">' + renderEmptyState('search', '没有匹配的游戏', '',
      '<button type="button" class="btn btn-secondary" data-action="clear-library-search">清空筛选</button>', true) + '</div>';
  }
  return items.map(renderLibraryCard).join('');
}

function renderLibraryPage() {
  const count = state.library.items.length;
  const ordered = orderedLibraryItems();
  const heroIndex = ordered.length ? Math.max(0, Math.min(Number(state.libHeroIndex) || 0, ordered.length - 1)) : 0;
  const hasHero = ordered.length > 0;
  const invalidCount = (state.library.items || []).filter(function (item) { return !(state.libraryHealth[String(item.id)] || localHealthOf(item)).ok; }).length;
  return '<div class="library-page' + (hasHero ? ' has-hero' : ' no-hero') + '">' +
    (hasHero ? renderLibraryHero(ordered, heroIndex) : '') +
    '<div class="library-head">' +
      '<div><h1>本地游戏 <span>' + count + '</span></h1></div>' +
      '<div class="library-toolbar">' +
        '<div class="library-search" id="library-search-box">' +
          '<input id="library-search" type="text" placeholder="筛选本地游戏" value="' + esc(state.library.query) + '" autocomplete="off" spellcheck="false" aria-label="筛选本地游戏">' +
          '<button type="button" class="library-search-toggle" id="library-search-toggle" data-action="toggle-library-search" title="筛选本地游戏" aria-label="筛选本地游戏" aria-expanded="false">' + icon('search', 18) + '<i class="search-active-dot library-filter-dot" hidden></i></button>' +
        '</div>' +
        '<button type="button" class="btn btn-secondary btn-small library-health-btn' + (invalidCount ? ' has-invalid' : '') + '" data-action="open-library-health" title="本地游戏库体检与路径修复">' + icon('monitor', 15) + '<span>库管理</span>' + (invalidCount ? '<b class="library-health-badge">' + invalidCount + '</b>' : '') + '</button>' +
        '<button type="button" class="icon-btn" data-action="refresh-library" title="刷新">' + icon('refresh', 17) + '</button>' +
      '</div>' +
    '</div>' +
    '<div class="library-body">' +
      '<div id="library-grid" class="library-grid">' + renderLibraryGridHtml() + '</div>' +
    '</div>' +
  '</div>';
}

/* ---------- downloads ---------- */
function renderActiveCard(task, stats) {
  const agent = getTaskAgent(task);
  const displayTitleText = agent.titleParts.main || agent.title;
  const sub = agent.titleParts.sub;
  const percent = Math.max(0, Math.min(100, stats.progress));
  const phaseText = stats.label + (stats.autoInstall && stats.files.length && stats.sizePct >= 99.5 && stats.extractPct > 0 && stats.phase === 'active' ? ' · 解压 ' + Math.floor(stats.extractPct) + '%' : '');
  const sizeLine = stats.total > 0 ? formatBytes(stats.done) + ' / ' + formatBytes(stats.total) + (stats.speed > 0 ? ' · ' + formatSpeed(stats.speed) : '') : '正在获取文件信息…';
  const paused = stats.phase === 'paused';
  const deleting = String(state.pendingTaskDeleteId || '') === String(task.id);
  const chipClass = paused ? 'state-chip paused' : 'state-chip';
  const fillClass = paused ? 'progress-fill paused' : 'progress-fill';
  return '<div class="active-download-card" data-active-task="' + esc(task.id) + '">' +
    '<div class="active-thumb">' + (agent.icon ? '<img src="' + esc(agent.icon) + '" alt="" draggable="false">' : icon('package', 26)) + '</div>' +
    '<div class="active-info">' +
      '<div class="' + chipClass + '">' + icon(paused ? 'pause' : 'download', 13) + ' ' + esc(phaseText) + '</div>' +
      '<div class="active-title" title="' + esc(agent.title) + '">' + esc(displayTitleText) + '</div>' +
      '<div class="active-sub">' + esc(sub || task.taskname || 'ODE 安装任务') + '</div>' +
      '<div class="progress-track"><div class="' + fillClass + '" style="width:' + percent.toFixed(1) + '%"></div></div>' +
      '<div class="progress-meta"><b>' + Math.floor(percent) + '%</b><span>' + esc(sizeLine) + '</span></div>' +
      (stats.error ? '<div class="active-error">' + esc(stats.error) + '</div>' : '') +
    '</div>' +
    '<div class="active-actions">' +
      '<button type="button" class="btn btn-secondary btn-small" data-action="toggle-task" data-task-id="' + esc(task.id) + '">' + icon(paused ? 'play' : 'pause', 14) + (paused ? '继续' : '暂停') + '</button>' +
      '<button type="button" class="icon-btn" data-action="open-task-folder" data-task-id="' + esc(task.id) + '" title="打开安装位置">' + icon('folder', 18) + '</button>' +
      '<button type="button" class="icon-btn task-delete-btn" data-action="delete-task" data-task-id="' + esc(task.id) + '" title="删除任务" aria-label="删除任务"' + (deleting ? ' disabled' : '') + '>' + icon(deleting ? 'refresh' : 'trash', 17) + '</button>' +
    '</div>' +
  '</div>';
}

function renderTaskStars(review) {
  let html = '';
  for (let n = 1; n <= 5; n += 1) {
    html += '<button type="button" class="star-btn' + (review && review.rating >= n ? ' active' : '') + '" data-action="rate-task" data-review-key="' + esc(review.key) + '" data-rating="' + n + '" data-title="' + esc(review.title || '') + '" title="' + n + ' 星" aria-label="' + n + ' 星">' + icon('star', 13) + '</button>';
  }
  return html;
}

function renderTaskRating(task, local, review) {
  return '<div class="task-rating">' +
    '<div class="rating-stars" role="group" aria-label="我的评分">' + renderTaskStars(review) + '</div>' +
    '<button type="button" class="review-btn' + (review && review.review ? ' has-review' : '') + '" data-action="edit-review" data-task-id="' + esc(task.id) + '" title="' + esc(review && review.review ? review.review : '写评价') + '">' + icon('message', 12) + '<span>' + (review && review.review ? '评价' : '写评价') + '</span></button>' +
  '</div>';
}

function renderTaskRow(task, stats) {
  const agent = getTaskAgent(task);
  const local = agent.local;
  const isActive = stats.phase === 'active';
  const isError = stats.phase === 'error';
  const isPaused = stats.phase === 'paused';
  const stateClass = stats.phase === 'done' ? 'done' : (isError ? 'error' : (isActive ? 'active' : (isPaused ? 'paused' : '')));
  const stateText = stats.phase === 'done' ? '已完成' : (isError ? '下载失败' : (isPaused ? stats.label : stats.label));
  const date = formatDate(Number(task.createtime), true);
  let subHtml = '<div class="task-sub">' + [(stats.total > 0 ? formatBytes(stats.total) : ''), date, task.installpath || ''].filter(Boolean).map(esc).join(' · ') + '</div>';
  if (isError && stats.error) subHtml = '<div class="task-sub error" title="' + esc(stats.error) + '">' + esc(stats.error) + '</div>';
  const pt = window.PlaytimeTracker ? PlaytimeTracker.summaryForLocal(local || task) : null;
  const played = !!(pt && (pt.running || pt.lastPlayedAt || pt.totalSeconds > 0));
  const reviewKey = window.ReviewStore ? ReviewStore.keyFor(task, local) : '';
  const review = window.ReviewStore && reviewKey ? ReviewStore.get(reviewKey) : { key: reviewKey, rating: 0, review: '', title: '' };
  review.key = reviewKey;
  review.title = (local && local.title) || task.title || task.taskname || review.title || '';
  let metaHtml = '';
  if (played || stats.phase === 'done') {
    metaHtml = '<div class="task-meta">' +
      (played ? '<span class="task-playtime" data-task-playtime="' + esc(task.id) + '">' + icon('clock', 12) + '<span>' + esc(libraryPlaytimeLine(pt)) + '</span></span>' : '') +
      (stats.phase === 'done' ? renderTaskRating(task, local, review) : '') +
    '</div>';
    if (review && review.review) metaHtml += '<div class="task-review-excerpt" title="' + esc(review.review) + '">' + icon('message', 12) + '<span>' + esc(review.review) + '</span></div>';
  }
  const deleting = String(state.pendingTaskDeleteId || '') === String(task.id);
  let actions = '';
  if (stats.phase === 'done' && local) {
    actions += '<button type="button" class="btn btn-secondary btn-small" data-action="launch-local" data-local-id="' + esc(local.id) + '">' + icon('play', 12) + '启动</button>';
  }
  if (isActive || isPaused || isError) {
    actions += '<button type="button" class="icon-btn" data-action="toggle-task" data-task-id="' + esc(task.id) + '" title="' + (isActive ? '暂停任务' : '继续任务') + '">' + icon(isActive ? 'pause' : 'refresh', 16) + '</button>';
  }
  actions += '<button type="button" class="icon-btn" data-action="open-task-folder" data-task-id="' + esc(task.id) + '" title="打开所在文件夹">' + icon('folder', 16) + '</button>';
  actions += '<button type="button" class="icon-btn task-delete-btn" data-action="delete-task" data-task-id="' + esc(task.id) + '" title="删除记录" aria-label="删除记录"' + (deleting ? ' disabled' : '') + '>' + icon(deleting ? 'refresh' : 'trash', 16) + '</button>';
  return '<div class="task-row" data-task-id="' + esc(task.id) + '">' +
    '<div class="task-thumb">' + (agent.icon ? '<img src="' + esc(agent.icon) + '" alt="" draggable="false">' : icon('package', 22)) + '</div>' +
    '<div class="task-main"><div class="task-title" title="' + esc(agent.title) + '">' + esc(agent.titleParts.main || agent.title) + '</div>' + subHtml + metaHtml + '</div>' +
    '<div class="task-state ' + stateClass + '"><i class="dot ' + (stats.phase === 'done' ? '' : (isError ? 'red' : (isPaused ? 'yellow' : (isActive ? 'blue' : 'muted')))) + '"></i>' + esc(stateText) + '</div>' +
    '<div class="task-actions">' + actions + '</div>' +
  '</div>';
}

function renderDownloadsSide() {
  const yd = activePanAccount('yidong');
  const ty = activePanAccount('tianyi');
  const active = getOngoingTasks().length;
  return '<aside class="downloads-side">' +
    '<div class="side-card"><h3>保存位置</h3>' +
      '<div class="side-path">' + icon('drive', 16) + '<span>' + esc(state.prefs.downloadPath || '未设置') + '</span></div>' +
      '<button type="button" class="link-btn" data-action="open-download-dir">' + icon('folder', 14) + '打开目录</button>' +
    '</div>' +
    '<div class="side-card"><h3>状态</h3>' +
      '<div class="status-line"><i class="dot"></i><span>下载服务</span><span>' + (active ? '工作中' : '就绪') + '</span></div>' +
      '<div class="status-line"><i class="dot ' + (yd ? '' : 'muted') + '"></i><span>移动云盘</span><span>' + (yd ? '已登录' : '未登录') + '</span></div>' +
      '<div class="status-line"><i class="dot ' + (ty ? '' : 'muted') + '"></i><span>天翼云盘</span><span>' + (ty ? '已配置' : '未登录') + '</span></div>' +
    '</div>' +
    '<div class="side-card"><div class="side-links">' +
      '<button type="button" class="link-btn" data-action="refresh-downloads">' + icon('refresh', 14) + '刷新</button>' +
      '<button type="button" class="link-btn" data-action="open-pan-accounts">' + icon('user', 14) + '网盘账号</button>' +
    '</div>' +
  '</aside>';
}

/* ---------- favorites (v2.2.0) ---------- */
function renderFavoriteRow(entry) {
  const id = String(entry.id);
  const title = displayTitle(entry.title || '');
  const game = { id: entry.id, post_title: entry.title, thumbnail_img: entry.image, categories: entry.category };
  const installed = installedForGame(game);
  const task = activeTaskForGame(game);
  const img = imageUrl(entry.image);
  const added = formatDate(Number(entry.addedAt), true);
  const meta = [cleanInline(entry.category || ''), added ? '收藏于 ' + added : ''].filter(Boolean).map(esc).join(' · ');
  let stateHtml;
  if (installed) stateHtml = '<span class="task-state done"><i class="dot"></i>已安装</span>';
  else if (task) stateHtml = '<span class="task-state active"><i class="dot blue"></i>安装中</span>';
  else stateHtml = '<span class="task-state"><i class="dot muted"></i>未安装</span>';
  return '<div class="task-row fav-row" data-favorite-id="' + esc(id) + '">' +
    '<button type="button" class="fav-open" data-action="open-game" data-id="' + esc(id) + '" title="' + esc(title) + ' · 查看详情">' +
      '<span class="task-thumb">' + (img ? '<img src="' + esc(img) + '" alt="" decoding="async" draggable="false">' : icon('star', 22)) + '</span>' +
      '<span class="task-main"><span class="task-title">' + esc(title) + '</span><span class="task-sub">' + meta + '</span></span>' +
    '</button>' +
    stateHtml +
    '<div class="task-actions">' +
      '<button type="button" class="btn btn-secondary btn-small" data-action="open-game" data-id="' + esc(id) + '">查看详情</button>' +
      '<button type="button" class="icon-btn fav-remove" data-action="toggle-favorite" data-id="' + esc(id) + '" title="取消收藏" aria-label="取消收藏">' + icon('star', 16) + '</button>' +
    '</div>' +
  '</div>';
}

function renderFavoritesSide() {
  const count = window.FavoriteStore && typeof FavoriteStore.list === 'function' ? FavoriteStore.list().length : 0;
  return '<aside class="downloads-side favorites-side">' +
    '<div class="side-card"><h3>收藏</h3>' +
      '<div class="side-note">在游戏详情页点击「收藏」，喜欢的游戏就会出现在这里。收藏只保存在本机，升级或卸载不会清除，本地数据备份会一并导出。</div>' +
      '<div class="status-line" style="margin-top:13px"><i class="dot"></i><span>已收藏</span><span>' + count + ' 款</span></div>' +
      '<div class="status-line"><i class="dot muted"></i><span>排序</span><span>最近收藏优先</span></div>' +
    '</div>' +
    '<div class="side-card"><h3>操作</h3><div class="side-links">' +
      '<button type="button" class="link-btn" data-action="nav" data-nav="store">' + icon('store', 14) + '去商城逛逛</button>' +
      '<button type="button" class="link-btn" data-action="nav" data-nav="downloads">' + icon('download', 14) + '查看下载</button>' +
    '</div></div>' +
  '</aside>';
}

function renderFavoritesPage() {
  const items = window.FavoriteStore && typeof FavoriteStore.list === 'function' ? FavoriteStore.list() : [];
  const listHtml = items.length
    ? '<div class="task-list fav-list">' + items.map(renderFavoriteRow).join('') + '</div>'
    : renderEmptyState('star', '还没有收藏', '在游戏详情页点击「收藏」按钮，喜欢的游戏就会出现在这里。',
        '<button type="button" class="btn btn-primary" data-action="nav" data-nav="store">前往商城</button>');
  return '<div class="downloads-page favorites-page">' +
    '<div class="view-head"><div class="browse-title-row"><h1>收藏</h1></div><p>把喜欢的游戏收藏起来，随时回到它们的详情页。</p></div>' +
    '<div class="downloads-layout">' +
      '<div class="downloads-main">' +
        '<div class="dl-section-label"><h2>我收藏的游戏</h2><span>' + items.length + '</span></div>' +
        listHtml +
      '</div>' +
      renderFavoritesSide() +
    '</div>' +
  '</div>';
}

function renderDownloadsPage() {
  const tasks = state.downloads.tasks || [];
  const active = [];
  const rest = [];
  tasks.forEach(function (task) {
    const stats = taskStats(task);
    const pair = { task: task, stats: stats };
    if (stats.phase === 'active' || stats.phase === 'paused') active.push(pair); else rest.push(pair);
  });
  let activeHtml;
  if (active.length) {
    activeHtml = '<div class="active-list">' + active.map(function (p) { return renderActiveCard(p.task, p.stats); }).join('') + '</div>';
  } else {
    activeHtml = '<div class="idle-card"><div class="idle-ico">' + icon('check', 18) + '</div><div><b>暂无下载</b></div></div>';
  }
  const restHtml = rest.length ? '<div class="task-list">' + rest.map(function (p) { return renderTaskRow(p.task, p.stats); }).join('') + '</div>' :
    renderEmptyState('package', '暂无任务', '',
      '<button type="button" class="btn btn-primary" data-action="nav" data-nav="store">前往商店</button>', true);
  return '<div class="downloads-page">' +
    '<div class="view-head"><div class="browse-title-row"><h1>下载</h1></div></div>' +
    '<div class="downloads-layout">' +
      '<div class="downloads-main">' +
        '<div class="dl-section-label"><h2>进行中</h2><span>' + active.length + '</span></div>' +
        activeHtml +
        '<div class="dl-section-label"><h2>历史</h2><span>' + rest.length + '</span></div>' +
        restHtml +
      '</div>' +
      renderDownloadsSide() +
    '</div>' +
  '</div>';
}

/* ---------- game detail ---------- */
function detailDescription(detail) {
  if (!detail) return '';
  return cleanBlock(detail.GameIntroduction || detail.content || detail.get_content || '');
}

function detailGallery(detail, game) {
  const out = [];
  const add = function (u) { const v = imageUrl(u); if (v && out.indexOf(v) < 0) out.push(v); };
  if (detail && Array.isArray(detail.carousel)) detail.carousel.forEach(add);
  if (!out.length) {
    if (detail) add(detail.thumbnail_img);
    if (game) add(game.thumbnail_img);
  }
  return out.slice(0, 40);
}

function safeExternalUrl(raw) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text) return '';
  try {
    const u = new NodeURL(text);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.toString();
  } catch (e) { return ''; }
}

function detailVideoItems(detail, game) {
  const info = (detail && detail.carouselVideoInfo) || (game && game.carouselVideoInfo) || {};
  const rawUrls = info.videoUrl == null ? [] : (Array.isArray(info.videoUrl) ? info.videoUrl : [info.videoUrl]);
  const rawCovers = info.videoCoverUrl == null ? [] : (Array.isArray(info.videoCoverUrl) ? info.videoCoverUrl : [info.videoCoverUrl]);
  const out = [];
  rawUrls.forEach(function (raw, i) {
    const url = safeExternalUrl(raw);
    if (!url || out.some(function (v) { return v.url === url; })) return;
    out.push({ url: url, cover: imageUrl(rawCovers[i] || '') || '' });
  });
  return out.slice(0, 8);
}

function detailLinks(detail, game) {
  const candidates = [];
  const add = function (raw) { const u = safeExternalUrl(raw); if (u && candidates.indexOf(u) < 0) candidates.push(u); };
  add(detail && detail.offcialUrl);
  add(game && game.offcialUrl);
  add(game && game.gfurl);
  const isSteam = function (u) { return /^https?:\/\/(?:store\.steampowered\.com|steamcommunity\.com)\//i.test(u || ''); };
  const steamId = String((detail && detail.steamAppId) || (game && game.steamAppId) || '').trim();
  let steamUrl = candidates.find(isSteam) || '';
  if (!steamUrl && /^\d+$/.test(steamId)) steamUrl = 'https://store.steampowered.com/app/' + steamId + '/';
  const officialUrl = candidates.find(function (u) { return !isSteam(u); }) || '';
  const out = [];
  if (officialUrl) out.push({ label: '官网', url: officialUrl, kind: 'web' });
  if (steamUrl) out.push({ label: 'Steam', url: steamUrl, kind: 'steam' });
  return out;
}

function parseRequirements(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch (e) { return null; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const rows = Object.keys(obj).map(function (k) { return { label: cleanInline(k), value: cleanInline(obj[k]) }; })
    .filter(function (r) { return r.label && r.value; });
  return rows.length ? rows : null;
}

function renderRequirementCard(title, raw) {
  const rows = parseRequirements(raw);
  if (!rows) return '';
  return '<div class="req-card"><h3>' + esc(title) + '</h3><dl class="req-list">' + rows.map(function (row) {
    return '<div class="req-row"><dt>' + esc(row.label) + '</dt><dd>' + esc(row.value) + '</dd></div>';
  }).join('') + '</dl></div>';
}

/* v2.2.0: favorite toggle sits at the right end of the detail action row. */
function renderDetailFavoriteButton(game) {
  const id = game && game.id != null ? String(game.id) : '';
  if (!id) return '';
  const fav = !!(window.FavoriteStore && FavoriteStore.has(id));
  return '<button type="button" class="btn btn-glass btn-lg fav-btn' + (fav ? ' active' : '') + '" data-action="toggle-favorite" data-id="' + esc(id) + '" aria-pressed="' + (fav ? 'true' : 'false') + '" title="' + (fav ? '取消收藏' : '收藏这款游戏') + '">' +
    icon('star', 17) + '<span>' + (fav ? '已收藏' : '收藏') + '</span></button>';
}

function renderDetailActions(game, installed, activeTask, packagesLoaded, packages) {
  let html = '';
  if (activeTask) {
    const stats = taskStats(activeTask);
    html = '<button type="button" class="btn btn-primary btn-lg" data-action="nav" data-nav="downloads">' + icon('download', 17) + '安装中 · ' + Math.floor(stats.progress) + '%</button>' +
      '<button type="button" class="btn btn-glass btn-lg" data-action="open-task-folder" data-task-id="' + esc(activeTask.id) + '">' + icon('folder', 16) + '安装位置</button>';
  } else if (installed) {
    html = '<button type="button" class="btn btn-primary btn-lg" data-action="launch-local" data-local-id="' + esc(installed.id) + '">' + icon('play', 17) + '启动游戏</button>' +
      '<button type="button" class="btn btn-glass" data-action="open-local-folder" data-local-id="' + esc(installed.id) + '">' + icon('folder', 16) + '打开文件夹</button>' +
      '<button type="button" class="btn btn-glass" data-action="open-install" data-id="' + esc(game.id) + '">' + icon('layers', 16) + '安装其他版本</button>';
  } else {
    const none = packagesLoaded && (!packages || !packages.length);
    html = '<button type="button" class="btn btn-primary btn-lg" data-action="' + (none ? 'noop' : 'open-install') + '" data-id="' + esc(game.id) + '"' + (none ? ' disabled' : '') + '>' + icon('download', 17) + (none ? '暂无可安装版本' : '安装游戏') + '</button>' +
      (packagesLoaded && packages && packages.length ? '<button type="button" class="btn btn-glass btn-lg" data-action="scroll-packages">' + icon('package', 16) + '查看 ' + packages.length + ' 个安装包</button>' : '');
  }
  return html + renderDetailFavoriteButton(game);
}

function renderPackageRow(game, pkg) {
  const providers = packageProviders(pkg);
  const pkgName = cleanInline(pkg.coName) || '未命名安装包';
  return '<div class="package-row">' +
    '<div class="package-glyph">' + icon('package', 19) + '</div>' +
    '<div class="package-main">' +
      '<div class="package-name" title="' + esc(pkgName) + '">' + esc(pkgName) + '</div>' +
      '<div class="package-meta"><span>' + esc(cleanInline(pkg.coSize) || '大小未知') + '</span><span>' + esc(cleanInline(pkg.udTime) || '日期未知') + '</span>' +
        providers.map(providerTagHtml).join('') +
      '</div>' +
    '</div>' +
    '<button type="button" class="btn btn-secondary btn-small" data-action="open-install" data-id="' + esc(game.id) + '" data-pkg-name="' + esc(pkgName) + '">' + icon('download', 13) + '安装</button>' +
  '</div>';
}

function detailMediaItems(videos, gallery) {
  const items = [];
  (videos || []).forEach(function (video, i) { items.push({ kind: 'video', videoIndex: i, video: video }); });
  (gallery || []).forEach(function (url, i) { items.push({ kind: 'image', imageIndex: i, url: url }); });
  return items;
}

function normalizeDetailMediaIndex(raw, total) {
  const n = Number(raw);
  if (!total || !Number.isFinite(n) || n < 0 || n >= total) return 0;
  return Math.floor(n);
}

/* v2.0: one media box with a main stage and a thumbnail strip; the description
   section follows below it in the same main column. Videos come first. */
function renderDetailMediaBox(videos, gallery, selectedIndex) {
  const items = detailMediaItems(videos, gallery);
  if (!items.length) return '';
  const active = normalizeDetailMediaIndex(selectedIndex, items.length);
  const current = items[active];
  let stage = '';
  if (current.kind === 'video') {
    const video = current.video;
    const hls = /\.m3u8(?:[?#]|$)/i.test(video.url);
    stage = '<div class="media-video detail-media-video" data-video-index="' + current.videoIndex + '">' +
      '<video class="detail-video" controls playsinline preload="none" poster="' + esc(video.cover) + '" data-video-index="' + current.videoIndex + '" data-gp-skip="1"' + (hls ? ' data-hls-src="' + esc(video.url) + '"' : ' src="' + esc(video.url) + '"') + '></video>' +
      '<button type="button" class="video-play-btn" data-action="play-detail-video" data-index="' + current.videoIndex + '" aria-label="播放预告片">' + icon('play', 30) + '</button>' +
    '</div>';
  } else {
    stage = '<button type="button" class="detail-media-image" data-action="open-lightbox" data-url="' + esc(current.url) + '" title="查看大图">' +
      '<img src="' + esc(current.url) + '" alt="" decoding="async" draggable="false">' +
      '<span class="detail-media-zoom">' + icon('search', 14) + '查看大图</span>' +
    '</button>';
  }
  const nav = items.length > 1
    ? '<button type="button" class="detail-media-nav prev" data-action="step-detail-media" data-delta="-1" aria-label="上一项">' + icon('chevron-left', 20) + '</button>' +
      '<button type="button" class="detail-media-nav next" data-action="step-detail-media" data-delta="1" aria-label="下一项">' + icon('chevron-right', 20) + '</button>'
    : '';
  const thumbs = items.map(function (item, i) {
    const activeCls = i === active ? ' active' : '';
    if (item.kind === 'video') {
      return '<button type="button" class="detail-media-thumb video' + activeCls + (item.video.cover ? '' : ' no-cover') + '" data-action="select-detail-media" data-index="' + i + '" aria-label="预告片 ' + (item.videoIndex + 1) + '" aria-pressed="' + (i === active ? 'true' : 'false') + '" title="预告片 ' + (item.videoIndex + 1) + '">' +
        (item.video.cover ? '<img src="' + esc(item.video.cover) + '" alt="" decoding="async" draggable="false">' : '') +
        '<span class="detail-media-badge">' + icon('play', 13) + '</span>' +
      '</button>';
    }
    return '<button type="button" class="detail-media-thumb image' + activeCls + '" data-action="select-detail-media" data-index="' + i + '" aria-label="截图 ' + (item.imageIndex + 1) + '" aria-pressed="' + (i === active ? 'true' : 'false') + '" title="截图 ' + (item.imageIndex + 1) + '">' +
      '<img src="' + esc(item.url) + '" alt="" decoding="async" draggable="false">' +
    '</button>';
  }).join('');
  return '<section class="content-section media-section detail-media-section">' +
    '<div class="detail-media-head"><h2>预告与画面</h2><span class="detail-media-count">' + items.length + ' 项</span></div>' +
    '<div class="detail-media-frame">' +
      '<div class="detail-media-stage">' + stage + nav + '</div>' +
      '<div class="detail-media-thumbs" role="tablist" aria-label="预告片与截图">' + thumbs + '</div>' +
    '</div>' +
  '</section>';
}

function renderGameDetailPage() {
  const d = state.detail;
  if (d.mode === 'local') return renderLocalDetailPage();
  if (d.loading) {
    return '<div class="detail-page"><div class="detail-loading"><span class="spin lg"></span><div>加载中…</div></div></div>';
  }
  if (d.error) {
    return '<div class="browse-page"><div class="browse-head"><button type="button" class="back-btn" data-action="back" style="color:#eef2fa;background:rgba(255,255,255,.07)">' + icon('chevron-left', 16) + '返回</button>' +
      '<div class="browse-title-row" style="margin-top:26px"><h1>游戏详情</h1></div></div>' +
      '<div class="browse-body">' + renderErrorState('加载失败', d.error, 'retry-detail', '重试') + '</div></div>';
  }
  const game = d.game;
  const detail = d.detail || {};
  if (!game) return '<div class="detail-page"><div class="detail-loading">未找到游戏</div></div>';
  const parts = titleParts(game.post_title);
  const installed = installedForGame(game);
  const activeTask = activeTaskForGame(game);
  const description = detailDescription(detail);
  const descLong = description.length > 1050;
  const shownDesc = descLong && !d.expanded ? description.slice(0, 1050).trim() + '…' : description;
  const gallery = detailGallery(detail, game);
  const videos = detailVideoItems(detail, game);
  const externalLinks = detailLinks(detail, game);
  const backdrop = gallery[0] || gameVisual(game);
  const iconSrc = imageUrl(detail.appIco) || imageUrl(game.appIco) || backdrop;
  const category = cleanInline(game.categories) || 'PC 游戏';
  const packages = d.packages || [];
  const allCount = (d.allPackages || []).length;
  const minReq = detail.MinimumConfiguration;
  const recReq = detail.recommendConfiguration;
  let packagesHtml = '';
  if (packages.length) {
    packagesHtml = '<div class="package-list">' + packages.map(function (pkg) { return renderPackageRow(game, pkg); }).join('') + '</div>';
  } else {
    packagesHtml = '<div class="inline-alert info">' + icon('info', 16) + '<div>暂无可安装的版本。</div></div>';
  }
  if (d.omitted > 0) {
    packagesHtml += '<div class="packages-note">另有 ' + d.omitted + ' 个条目请在 ODE 原版中处理。</div>';
  }
  let infoItems = [
    ['游戏类型', category],
    ['收录日期', formatDate(detail.datetime) || '—'],
    ['当前状态', installed ? '已安装 · 本地库' : (activeTask ? '安装中' : '未安装'), installed || activeTask ? 'accent' : ''],
  ];
  if (installed && window.PlaytimeTracker) {
    const installedPt = PlaytimeTracker.summaryForLocal(installed);
    const played = installedPt.running || installedPt.lastPlayedAt || installedPt.totalSeconds > 0;
    infoItems.push(['游玩时间', installedPt.running ? '正在游玩 · 累计 ' + PlaytimeTracker.formatDuration(installedPt.totalSeconds) : (played ? '已游玩 ' + PlaytimeTracker.formatDuration(installedPt.totalSeconds) : '尚未游玩'), installedPt.running ? 'accent' : '']);
  }
  const infoHtml = infoItems.map(function (it) {
    return '<div class="info-item"><dt>' + esc(it[0]) + '</dt><dd' + (it[2] === 'accent' ? ' class="accent"' : '') + '>' + esc(it[1]) + '</dd></div>';
  }).join('');
  return '<div class="detail-page">' +
    '<button type="button" class="back-btn detail-back-btn" data-action="back" title="返回上一页">' + icon('chevron-left', 16) + '返回</button>' +
    '<section class="detail-hero">' +
      '<div class="detail-backdrop ' + (backdrop ? '' : 'empty') + '" style="' + bgStyle(backdrop) + '"></div>' +
      '<div class="detail-hero-shade"></div>' +
      '<div class="detail-hero-inner">' +
        '<div class="detail-back-spacer" aria-hidden="true"></div>' +
        '<div>' +
          '<div class="detail-headline">' +
            (iconSrc ? '<img class="detail-icon" src="' + esc(iconSrc) + '" data-fallback="' + esc(gameVisual(game) || backdrop) + '" alt="" draggable="false">' : '') +
            '<div class="detail-titles"><div class="detail-kicker">' + esc(category) + (installed ? ' · 已安装' : '') + '</div>' +
              '<h1>' + esc(parts.main) + '</h1>' + (parts.sub ? '<div class="detail-subtitle">' + esc(parts.sub) + '</div>' : '') + '</div>' +
          '</div>' +
          '<div class="detail-actions" style="margin-top:22px">' + renderDetailActions(game, installed, activeTask, d.packagesLoaded !== false, packages) + '</div>' +
          (externalLinks.length ? '<div class="detail-links">' + externalLinks.map(function (link) {
            return '<button type="button" class="detail-link-btn" data-action="open-external" data-url="' + esc(link.url) + '" title="' + esc(link.url) + '">' + icon('external', 14) + '<span>' + esc(link.label) + '</span>' + icon('arrow-right', 12) + '</button>';
          }).join('') + '</div>' : '') +
        '</div>' +
      '</div>' +
    '</section>' +
    '<div class="detail-body"><div class="detail-grid">' +
      '<div class="detail-main-col">' +
        renderDetailMediaBox(videos, gallery, d.mediaIndex) +
        '<section class="content-section"><h2>关于这款游戏</h2>' +
          '<div class="prose">' + (shownDesc ? esc(shownDesc) : '<span style="color:var(--text-3)">暂无介绍。</span>') + '</div>' +
          (descLong ? '<div class="prose-more"><button type="button" class="link-btn" data-action="toggle-description">' + (d.expanded ? '收起' : '展开') + ' ' + icon('chevron-down', 14) + '</button></div>' : '') +
        '</section>' +
      '</div>' +
      '<aside class="detail-side-col">' +
        '<section class="content-section install-packages-card" id="packages"><h2>安装包' + (packages.length ? ' <span class="count">' + packages.length + '</span>' : '') + '</h2>' +
          packagesHtml +
        '</section>' +
        '<div class="info-card"><h3>游戏信息</h3><dl class="info-list">' + infoHtml + '</dl></div>' +
        renderRequirementCard('最低配置', minReq) +
        renderRequirementCard('推荐配置', recReq) +
        (installed ? '<div class="side-card"><h3>已安装</h3><div class="side-note" title="' + esc(installed.installpath || '') + '">' + esc(installed.installpath || '') + '</div>' +
          '<div class="side-links" style="margin-top:12px"><button type="button" class="link-btn" data-action="launch-local" data-local-id="' + esc(installed.id) + '">' + icon('play', 14) + '启动</button>' +
          '<button type="button" class="link-btn" data-action="open-local-folder" data-local-id="' + esc(installed.id) + '">' + icon('folder', 14) + '打开目录</button></div></div>' : '') +
      '</aside>' +
    '</div></div>' +
  '</div>';
}

function renderLocalDetailPage() {
  const d = state.detail;
  const local = d.local || findLocalById(d.localId);
  if (!local) {
    return '<div class="browse-page"><div class="browse-head"><button type="button" class="back-btn" data-action="back">' + icon('chevron-left', 16) + '返回</button>' +
      '<div class="browse-title-row" style="margin-top:26px"><h1>本地游戏</h1></div></div>' +
      '<div class="browse-body">' + renderEmptyState('layers', '记录不存在', '', '<button type="button" class="btn btn-secondary" data-action="nav" data-nav="library">返回游戏库</button>') + '</div></div>';
  }
  const parts = titleParts(local.title);
  const img = localVisual(local);
  const id = String(local.id);
  const match = Object.prototype.hasOwnProperty.call(state.localMatches, id) ? state.localMatches[id] : undefined;
  const shortcut = local.ShortcutKeyPath ? '已创建 · ' + local.ShortcutKeyPath : '未创建';
  const localPt = window.PlaytimeTracker ? PlaytimeTracker.summaryForLocal(local) : null;
  const localRunning = !!(localPt && localPt.running);
  const localPlayed = !!(localPt && (localPt.running || localPt.lastPlayedAt || localPt.totalSeconds > 0));
  const uninstallDisabled = localRunning ? ' disabled title="请先退出游戏后再卸载"' : '';
  const health = state.libraryHealth[id] || localHealthOf(local);
  const disk = state.diskUsage[id] || null;
  const localPrefs = gamePrefsFor(local);
  const shortcutPath = local.ShortcutKeyPath || localPrefs.shortcutPath || '';
  let matchHtml = '';
  if (match === undefined) {
    matchHtml = '<div class="local-match-card"><div class="side-note" style="display:flex;align-items:center;gap:9px"><span class="spin"></span>匹配中…</div></div>';
  } else if (match) {
    const mp = titleParts(match.post_title);
    const mimg = gameVisual(match);
    matchHtml = '<div class="local-match-card">' +
      (mimg ? '<img src="' + esc(mimg) + '" alt="" draggable="false">' : '') +
      '<div style="flex:1;min-width:0"><h4>' + esc(mp.main) + '</h4><p>' + esc([cleanInline(match.categories), cleanInline(match.Subtitle)].filter(Boolean).join(' · ')) + '</p>' +
      '<button type="button" class="btn btn-secondary btn-small" data-action="open-game" data-id="' + esc(match.id) + '">商店详情 ' + icon('arrow-right', 13) + '</button></div>' +
    '</div>';
  } else {
    matchHtml = '<div class="inline-alert info" style="margin-top:4px">' + icon('info', 16) + '<div>未找到匹配条目。</div></div>' +
      '<button type="button" class="btn btn-secondary btn-small" data-action="search-local-online" data-local-id="' + esc(local.id) + '" style="margin-top:12px">搜索此游戏</button>';
  }
  return '<div class="detail-page">' +
    '<button type="button" class="back-btn detail-back-btn" data-action="back" title="返回游戏库">' + icon('chevron-left', 16) + '返回游戏库</button>' +
    '<section class="detail-hero">' +
      '<div class="detail-backdrop local ' + (img ? '' : 'empty') + '" style="' + bgStyle(img) + '"></div>' +
      '<div class="detail-hero-shade"></div>' +
      '<div class="detail-hero-inner">' +
        '<div class="detail-back-spacer" aria-hidden="true"></div>' +
        '<div>' +
          '<div class="detail-headline">' +
            (img ? '<img class="detail-icon" src="' + esc(img) + '" alt="" draggable="false">' : '') +
            '<div class="detail-titles"><div class="detail-kicker">本地游戏' + (localRunning ? ' · 运行中' : '') + '</div>' +
              '<h1>' + esc(parts.main) + '</h1>' + (parts.sub ? '<div class="detail-subtitle">' + esc(parts.sub) + '</div>' : '<div class="detail-subtitle">' + esc(cleanInline(local.taskname)) + '</div>') + '</div>' +
          '</div>' +
          '<div class="detail-actions" style="margin-top:22px">' +
            '<button type="button" class="btn btn-primary btn-lg" data-action="launch-local" data-local-id="' + esc(local.id) + '">' + icon('play', 17) + '启动游戏</button>' +
            '<button type="button" class="btn btn-glass btn-lg" data-action="open-local-folder" data-local-id="' + esc(local.id) + '">' + icon('folder', 16) + '打开目录</button>' +
            '<button type="button" class="btn btn-glass btn-lg" data-action="open-local-options" data-local-id="' + esc(local.id) + '">' + icon('settings', 16) + '游戏选项</button>' +
            '<button type="button" class="btn btn-glass btn-lg btn-uninstall" data-action="uninstall-local" data-local-id="' + esc(local.id) + '"' + uninstallDisabled + '>' + icon('trash', 16) + '卸载游戏</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</section>' +
    '<div class="detail-body">' +
      (!health.ok ? '<div class="inline-alert error local-health-alert">' + icon('alert', 18) + '<div><b>' + esc(health.label) + '</b><small>' + esc(health.exe || health.install || '') + '</small></div><div class="local-health-actions"><button type="button" class="btn btn-secondary btn-small" data-action="open-repair-local" data-local-id="' + esc(local.id) + '">' + icon('settings', 14) + '修复路径</button></div></div>' : '') +
      '<div class="detail-grid">' +
      '<div class="detail-main-col">' +
        '<section class="content-section"><h2>安装信息</h2>' +
          '<div class="local-grid">' +
            '<div class="local-tile"><small>安装目录</small><b>' + esc(local.installpath || '—') + '</b></div>' +
            '<div class="local-tile"><small>启动程序</small><b>' + esc(local.openPath || '—') + '</b></div>' +
            '<div class="local-tile"><small>文件状态</small><b class="' + (health.ok ? 'local-health-ok' : 'local-health-bad') + '">' + (health.ok ? '文件正常' : '路径失效') + '</b></div>' +
            '<div class="local-tile"><small>实际占用 <button type="button" class="local-disk-refresh" data-action="refresh-local-disk" data-local-id="' + esc(local.id) + '" title="重新计算占用">' + icon('refresh', 11) + '</button></small><b data-disk-usage-id="' + esc(local.id) + '">' + esc(diskUsageText(disk)) + '</b></div>' +
            '<div class="local-tile"><small>启动参数</small><b title="' + esc(localPrefs.args || '') + '">' + esc(localPrefs.args || '—') + '</b></div>' +
            '<div class="local-tile"><small>桌面快捷方式</small><b title="' + esc(shortcutPath || '') + '">' + esc(shortcutPath || '未创建') + '</b></div>' +
            '<div class="local-tile"><small>入库时间</small><b>' + esc(formatDate(Number(local.createtime), true) || '—') + '</b></div>' +
            '<div class="local-tile highlight"><small>累计游玩时间</small><b id="local-playtime-live">' + esc(localPt ? (localRunning ? '正在游玩 · ' + PlaytimeTracker.formatDuration(localPt.totalSeconds) : (localPlayed ? '已玩 ' + PlaytimeTracker.formatDuration(localPt.totalSeconds) : '未玩')) : '—') + '</b></div>' +
            '<div class="local-tile"><small>最近运行</small><b>' + esc(localPt ? PlaytimeTracker.formatExact(localPt.lastPlayedAt) : '—') + '</b></div>' +
            '<div class="local-tile"><small>启动次数</small><b>' + esc(localPt ? localPt.playCount + ' 次' : '—') + '</b></div>' +
          '</div>' +
        '</section>' +
        '<section class="content-section"><h2>商城详情</h2>' + matchHtml + '</section>' +
      '</div>' +
      '<aside class="detail-side-col">' +
        '<div class="side-card"><h3>操作</h3><div class="side-links">' +
          '<button type="button" class="link-btn" data-action="launch-local" data-local-id="' + esc(local.id) + '">' + icon('play', 14) + '启动游戏</button>' +
          '<button type="button" class="link-btn" data-action="open-local-folder" data-local-id="' + esc(local.id) + '">' + icon('folder', 14) + '打开目录</button>' +
          '<button type="button" class="link-btn" data-action="open-local-options" data-local-id="' + esc(local.id) + '">' + icon('settings', 14) + '游戏选项</button>' +
          '<button type="button" class="link-btn" data-action="open-save-dirs" data-local-id="' + esc(local.id) + '">' + icon('drive', 14) + '存档 / 配置目录</button>' +
          '<button type="button" class="link-btn" data-action="search-local-online" data-local-id="' + esc(local.id) + '">' + icon('search', 14) + '在商店搜索</button>' +
          '<button type="button" class="link-btn link-danger" data-action="uninstall-local" data-local-id="' + esc(local.id) + '"' + uninstallDisabled + '>' + icon('trash', 14) + '卸载游戏</button>' +
        '</div></div>' +
      '</aside>' +
    '</div></div>' +
  '</div>';
}

function renderDetailPage() {
  return renderGameDetailPage();
}

/* ---------- modals ---------- */
function installProviderWarning(providers) {
  if (!providers.length) return '<div class="inline-alert warning">' + icon('alert', 16) + '<div>缺少可用下载地址。</div></div>';
  const types = providers.map(function (p) { return p.type; });
  if (types.indexOf('cloud') < 0 && types.indexOf('yidong') < 0 && types.indexOf('tianyi') >= 0) {
    return '<div class="inline-alert warning">' + icon('alert', 16) + '<div>需要有效的天翼云账号会话。 <button type="button" class="link-btn" data-action="open-pan-accounts">登录网盘账号</button></div></div>';
  }
  if (types.indexOf('tianyi') < 0 && !activePanAccount('yidong')) {
    return '<div class="inline-alert warning">' + icon('alert', 16) + '<div>请先登录移动云盘。 <button type="button" class="link-btn" data-action="open-pan-accounts">登录网盘账号</button></div></div>';
  }
  if (types.indexOf('cloud') < 0 && types.indexOf('yidong') < 0 && !activePanAccount('tianyi')) {
    return '<div class="inline-alert warning">' + icon('alert', 16) + '<div>请先登录网盘账号。 <button type="button" class="link-btn" data-action="open-pan-accounts">登录网盘账号</button></div></div>';
  }
  return '';
}

function isLoginRelatedError(message) {
  return /盘户|账号|登录|失效|身份|凭据|cookie|会话/i.test(String(message || ''));
}

function renderInstallModalHtml(m) {
  let body = '';
  let footer = '';
  if (m.loading) {
    body = '<div class="install-loading"><span class="spin lg"></span><div>加载中…</div></div>';
    footer = '<div class="foot-note"></div><div class="actions"><button type="button" class="btn btn-secondary" data-action="close-modal">取消</button></div>';
  } else if (!m.packages || !m.packages.length) {
    body = '<div class="install-loading">' +
      '<div class="empty-icon" style="margin-bottom:0">' + icon('package', 26) + '</div>' +
      '<b style="color:var(--text);font-size:15px">' + esc(m.error || '这个游戏暂时没有可安装的版本') + '</b>' +
      '<div>可尝试在 ODE 原版中处理。</div>' +
      '<button type="button" class="btn btn-secondary btn-small" data-action="open-legacy">' + icon('external', 14) + '打开原版</button>' +
    '</div>';
    footer = '<div class="foot-note"></div><div class="actions"><button type="button" class="btn btn-secondary" data-action="close-modal">关闭</button></div>';
  } else {
    const pkg = m.packages[Math.min(Math.max(Number(m.pkgIndex) || 0, 0), m.packages.length - 1)];
    const providers = packageProviders(pkg);
    const img = gameVisual(m.game);
    const parts = titleParts(m.game.post_title);
    const options = m.packages.map(function (p, i) {
      return '<option value="' + i + '"' + (i === Number(m.pkgIndex) ? ' selected' : '') + '>' + esc(cleanInline(p.coName)) + ' · ' + esc(cleanInline(p.coSize) || '大小未知') + '</option>';
    }).join('');
    const tags = providers.map(providerTagHtml).join('') + (pkg.version && cleanInline(pkg.version) !== '默认版本' ? '<span class="provider-tag">' + esc(cleanInline(pkg.version)) + '</span>' : '');
    const errorHtml = m.error ? '<div class="inline-alert error">' + icon('alert', 16) + '<div>' + esc(m.error) +
      (isLoginRelatedError(m.error) ? ' <button type="button" class="link-btn" data-action="open-pan-accounts">登录网盘账号</button>' : '') + '</div></div>' : '';
    body = '<div class="install-top">' +
        (img ? '<img class="install-art" src="' + esc(img) + '" data-fallback="' + esc(imageUrl(m.game.thumbnail_img) || imageUrl(m.game.appIco) || '') + '" alt="" draggable="false">' : '<div class="install-art"></div>') +
        '<div class="install-info"><h3>' + esc(parts.main) + (parts.sub ? '<span>' + esc(parts.sub) + '</span>' : '') + '</h3>' +
          '<div class="install-tags">' + (tags || '<span class="provider-tag">ODE 安装包</span>') + '</div>' +
          '<label class="field-label" for="install-pkg-select">版本 · ' + m.packages.length + '</label>' +
          '<div class="select-wrap"><select id="install-pkg-select"' + (m.busy ? ' disabled' : '') + '>' + options + '</select></div>' +
          '<div class="pkg-hint">' + esc(providers.length ? packageKindSummary(providers[0]) : '') + (pkg.coSize ? ' · ' + esc(cleanInline(pkg.coSize)) : '') + (pkg.udTime ? ' · ' + esc(cleanInline(pkg.udTime)) : '') + '</div>' +
        '</div>' +
      '</div>' +
        '<div class="field-group"><label class="field-label" for="install-path-input">位置</label>' +
        '<div class="path-field"><input id="install-path-input" type="text" value="' + esc(m.installPath) + '" spellcheck="false" autocomplete="off" placeholder="例如 D:\\Games">' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="browse-install-path"' + (m.busy ? ' disabled' : '') + '>' + icon('folder', 14) + '浏览</button></div>' +
        '<div class="field-hint" title="缓存：' + esc(m.downloadPath || state.prefs.downloadPath) + '">不支持中文路径</div>' +
      '</div>' +
      '<div class="install-options">' +
        '<label class="toggle-row"><div><b>桌面快捷方式</b></div>' +
          '<input id="opt-shortcut" type="checkbox"' + (m.createShortcut ? ' checked' : '') + (m.busy ? ' disabled' : '') + '><span class="switch"></span></label>' +
        '<label class="toggle-row"><div><b>安装后删除安装包</b></div>' +
          '<input id="opt-remove-installer" type="checkbox"' + (m.removeInstaller ? ' checked' : '') + (m.busy ? ' disabled' : '') + '><span class="switch"></span></label>' +
      '</div>' +
      installProviderWarning(providers) +
      errorHtml;
    footer = '<div class="foot-note"></div>' +
      '<div class="actions"><button type="button" class="btn btn-secondary" data-action="close-modal"' + (m.busy ? ' disabled' : '') + '>取消</button>' +
      '<button type="button" class="btn btn-primary" id="install-confirm" data-action="confirm-install"' + (m.busy ? ' disabled' : '') + '>' +
        (m.busy ? '<span class="spin" style="width:14px;height:14px"></span> 准备中…' : icon('download', 16) + '安装') + '</button></div>';
  }
  return '<div class="modal-layer" data-overlay="install"><div class="modal install-modal" role="dialog" aria-modal="true" aria-label="安装游戏">' +
    '<div class="modal-head"><div><h2>安装</h2></div>' +
      '<button type="button" class="icon-btn" data-action="close-modal"' + (m.busy ? ' disabled' : '') + ' title="关闭">' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body">' + body + '</div>' +
    '<div class="modal-foot">' + footer + '</div>' +
  '</div></div>';
}

function renderPanAccountListHtml(compact) {
  const accounts = Array.isArray(state.panUsers) ? state.panUsers : [];
  if (!accounts.length) {
    return '<div class="pan-accounts-empty">' + icon('cloud', 16) + '<span>' + (state.panUsersLoaded ? '还没有登录网盘账号。' : '正在读取网盘账号…') + '</span></div>';
  }
  return '<div class="pan-account-list' + (compact ? ' compact' : '') + '">' + accounts.map(function (acc) {
    const key = String(acc && acc.panCategory || '').toLowerCase();
    const label = panProviderLabel(key);
    const name = cleanInline(acc && acc.UserName) || '未命名账号';
    const broken = !!(acc && acc.erron);
    return '<div class="pan-account-row' + (broken ? ' broken' : '') + '">' +
      '<span class="pan-account-avatar fallback">' + icon('cloud', 16) + '</span>' +
      '<div class="pan-account-main"><b title="' + esc(name) + '">' + esc(name) + '</b><small>' + esc(label) + (broken ? ' · ' + esc(cleanInline(acc.erron)) : '') + '</small></div>' +
      (broken ? '<span class="pan-account-badge bad">已失效</span>' : '<span class="pan-account-badge ok">可用</span>') +
    '</div>';
  }).join('') + '</div>';
}

function renderPanAccountsModalHtml(m) {
  const providers = PAN_LOGIN_PROVIDERS.map(function (p) {
    return '<button type="button" class="pan-provider' + (p.recommended ? ' recommended' : '') + '" data-action="pan-login" data-provider="' + esc(p.key) + '">' +
      '<span class="pan-provider-icon">' + icon('cloud', 18) + '</span>' +
      '<span class="pan-provider-text"><b>' + esc(p.label) + '</b><small>' + (p.recommended ? '用于安装游戏' : '打开登录窗口') + '</small></span>' +
      (p.recommended ? '<span class="pan-provider-star">推荐</span>' : '') +
    '</button>';
  }).join('');
  return '<div class="modal-layer" data-overlay="pan-accounts"><div class="modal pan-accounts-modal" role="dialog" aria-modal="true" aria-label="网盘账号">' +
    '<div class="modal-head"><div><h2>网盘账号</h2></div>' +
      '<button type="button" class="icon-btn" data-action="close-modal" title="关闭">' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body">' +
      '<div class="pan-section-title"><b>已登录账号</b><button type="button" class="link-btn" data-action="refresh-pan-users">' + icon('refresh', 13) + '刷新</button></div>' +
      renderPanAccountListHtml(false) +
      (m.error ? '<div class="inline-alert error" style="margin-top:10px">' + icon('alert', 16) + '<div>' + esc(m.error) + '</div></div>' : '') +
      (m.pending ? '<div class="inline-alert info" style="margin-top:10px">' + icon('user', 16) + '<div>已打开 <b>' + esc(m.pending) + '</b> 登录窗口，请在该窗口完成登录；成功后这里会自动刷新。</div></div>' : '') +
      '<div class="pan-section-title" style="margin-top:18px"><b>登录新账号</b><span class="field-hint" style="margin:0">登录窗口由 ODE 直接打开</span></div>' +
      '<div class="pan-provider-grid">' + providers + '</div>' +
      '<div class="field-hint" style="margin-top:12px">游戏安装使用移动云盘或天翼云盘；凭据只保存在本机，不会上传。登录后无需返回原版界面。</div>' +
    '</div>' +
    '<div class="modal-foot"><div class="foot-note">登录窗口会自动抓取登录凭证，完成后账号出现在上方。</div>' +
      '<div class="actions"><button type="button" class="btn btn-primary" data-action="close-modal">完成</button></div></div>' +
  '</div></div>';
}

function renderPathsModalHtml(m) {
  const d = m.draft || {};
  const rec = m.recommended || state.prefs.recommended || {};
  const differs = !!(rec.installPath && rec.installPath !== d.installPath);
  return '<div class="modal-layer" data-overlay="paths"><div class="modal paths-modal" role="dialog" aria-modal="true" aria-label="选择游戏存放位置">' +
    '<div class="modal-head"><div><h2>选择游戏存放位置</h2></div>' +
      '<button type="button" class="icon-btn" data-action="close-modal" title="关闭">' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body">' +
      '<div class="onboarding-steps" style="margin-bottom:16px"><div class="onboarding-step"><b><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS.drive + '</svg></b><div><h4>已根据你的电脑自动选择位置</h4><p>可以直接使用，也可以改成其他磁盘位置；之后可在「设置 → 位置」中修改。</p></div></div></div>' +
      '<div class="settings-field"><label class="field-label" for="paths-install-path">游戏安装目录</label>' +
        '<div class="path-field"><input id="paths-install-path" type="text" value="' + esc(d.installPath || '') + '" spellcheck="false" autocomplete="off">' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="browse-paths-install">' + icon('folder', 14) + '浏览</button></div>' +
        '<div class="field-hint">游戏本体安装到这里；不支持中文路径。</div></div>' +
      '<div class="settings-field"><label class="field-label" for="paths-download-path">下载缓存目录</label>' +
        '<div class="path-field"><input id="paths-download-path" type="text" value="' + esc(d.downloadPath || '') + '" spellcheck="false" autocomplete="off">' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="browse-paths-download">' + icon('folder', 14) + '浏览</button></div>' +
        '<div class="field-hint">下载安装包时的缓存位置，安装完成后可以清理。</div></div>' +
      (differs ? '<div class="inline-alert info" style="margin-top:14px">' + icon('info', 16) + '<div>检测到的推荐位置：<b>' + esc(rec.installPath) + '</b> <button type="button" class="link-btn" data-action="use-recommended-paths">使用推荐</button></div></div>' : '') +
      (m.error ? '<div class="inline-alert error" style="margin-top:12px">' + icon('alert', 16) + '<div>' + esc(m.error) + '</div></div>' : '') +
    '</div>' +
    '<div class="modal-foot"><div class="foot-note">保存后即可开始选择游戏。</div>' +
      '<div class="actions"><button type="button" class="btn btn-secondary" data-action="use-recommended-paths">使用推荐位置</button>' +
      '<button type="button" class="btn btn-primary" data-action="save-paths">' + icon('check', 15) + '保存并继续</button></div></div>' +
  '</div></div>';
}

function renderUpdateModalHtml(m) {
  const s = window.UpdateCenter ? window.UpdateCenter.getState() : null;
  if (!s || !s.available) return '';
  const a = s.available;
  const busy = s.status === 'downloading' || s.status === 'installing';
  const failed = s.status === 'error';
  const pct = s.total > 0 ? Math.max(0, Math.min(100, Math.round((s.downloaded / s.total) * 100))) : 0;
  const notes = cleanBlock(a.notes || '');
  const isGithub = /github\.com/i.test(String(s.feedUrl || ''));
  const releaseUrl = isGithub ? 'https://github.com/eamonwu68/ode-game-center/releases/tag/v' + encodeURIComponent(a.version) : '';
  return '<div class="modal-layer" data-overlay="update"><div class="modal update-modal" role="dialog" aria-modal="true" aria-label="发现新版本">' +
    '<div class="modal-head"><div><h2>发现新版本</h2></div>' +
      '<button type="button" class="icon-btn" data-action="close-modal"' + (busy ? ' disabled' : '') + ' title="关闭">' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body">' +
      '<div class="update-versions"><div><small>当前版本</small><b>v' + esc(s.current.version) + '</b></div>' +
        '<span class="update-arrow">' + icon('arrow-right', 18) + '</span>' +
        '<div class="update-new"><small>新版本</small><b>v' + esc(a.version) + '</b></div></div>' +
      (notes ? '<div class="update-notes"><h3>更新内容</h3><div class="prose">' + esc(notes) + '</div></div>' : '') +
      '<div class="update-status">' + esc(window.UpdateCenter.statusText()) + '</div>' +
      (busy ? '<div class="update-progress"><span style="width:' + (s.status === 'installing' ? 100 : pct).toFixed(1) + '%"></span></div>' : '') +
      (failed ? '<div class="inline-alert error">' + icon('alert', 16) + '<div>' + esc(s.lastError || '更新失败') + '</div></div>' : '') +
      '<div class="field-hint">安装包会从 GitHub Releases 下载并校验 SHA-256，随后静默覆盖升级；账号、游戏库与存档不会被清除。</div>' +
    '</div>' +
    '<div class="modal-foot">' +
      '<div class="foot-note">' + (releaseUrl ? '<button type="button" class="link-btn" data-action="open-external" data-url="' + esc(releaseUrl) + '">' + icon('external', 13) + '查看发布页</button>' : '') + '</div>' +
      '<div class="actions"><button type="button" class="btn btn-secondary" data-action="close-modal"' + (busy ? ' disabled' : '') + '>' + (busy ? '更新中…' : '稍后') + '</button>' +
        '<button type="button" class="btn btn-primary" data-action="install-update"' + (busy ? ' disabled' : '') + '>' +
          (busy ? '<span class="spin" style="width:14px;height:14px"></span> ' + (s.status === 'installing' ? '正在安装…' : '正在下载…') : icon('download', 15) + (failed ? '重试下载' : '下载并安装')) +
        '</button></div></div>' +
  '</div></div>';
}

function renderSettingsModalHtml(m) {
  const d = m.draft || {};
  const yd = activePanAccount('yidong');
  const ty = activePanAccount('tianyi');
  const active = getOngoingTasks().length;
  const appMeta = window.__ODE_GC_VERSION__ || { version: '0.0.0', build: 0, odeVersion: '1.7.0' };
  const updateStatus = window.UpdateCenter ? window.UpdateCenter.statusText() : '更新组件未加载';
  const gpStatus = window.GamepadUI ? window.GamepadUI.getStatus() : { connected: false, inputMode: 'keyboard' };
  const tiles = [
    ['在线商城', (state.homeError ? '连接异常' : 'ODE PC 游戏专区'), state.homeError ? 'red' : 'blue', false],
    ['本地游戏库', state.library.items.length + ' 款已安装', 'green', false],
    ['移动云盘', yd ? '已登录' : '未登录', yd ? 'green' : 'muted', !yd],
    ['天翼云盘', ty ? '已配置' : '未登录', ty ? 'yellow' : 'muted', !ty],
    ['下载引擎', active ? '处理任务中' : '就绪', active ? 'blue' : 'green', false],
    ['手柄', gpStatus.connected ? '已连接' : '未连接', gpStatus.connected ? 'green' : 'muted', !gpStatus.connected]
  ];
  return '<div class="modal-layer" data-overlay="settings"><div class="modal settings-modal" role="dialog" aria-modal="true" aria-label="设置">' +
    '<div class="modal-head"><div><h2>设置</h2></div>' +
      '<button type="button" class="icon-btn" data-action="close-modal" title="关闭">' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body">' +
      '<div class="settings-group"><h3>位置</h3>' +
        '<div class="settings-field"><label class="field-label" for="settings-download-path">下载目录</label>' +
          '<div class="path-field"><input id="settings-download-path" type="text" value="' + esc(d.downloadPath || '') + '" spellcheck="false">' +
            '<button type="button" class="btn btn-secondary btn-small" data-action="browse-settings-download">' + icon('folder', 14) + '浏览</button></div></div>' +
        '<div class="settings-field"><label class="field-label" for="settings-install-path">安装目录</label>' +
          '<div class="path-field"><input id="settings-install-path" type="text" value="' + esc(d.installPath || '') + '" spellcheck="false">' +
            '<button type="button" class="btn btn-secondary btn-small" data-action="browse-settings-install">' + icon('folder', 14) + '浏览</button></div>' +
          '<div class="field-hint">不支持中文路径</div></div>' +
        '<div class="field-hint" style="margin-top:6px">自动检测到的推荐位置：' + esc((state.prefs.recommended || {}).installPath || '—') +
          ' <button type="button" class="link-btn" data-action="settings-recommended-paths">使用推荐</button></div>' +
        '<div class="install-options" style="margin-top:9px">' +
          '<label class="toggle-row"><div><b>桌面快捷方式</b></div>' +
            '<input id="settings-opt-shortcut" type="checkbox"' + (d.createShortcut ? ' checked' : '') + '><span class="switch"></span></label>' +
          '<label class="toggle-row"><div><b>安装后删除安装包</b></div>' +
            '<input id="settings-opt-remove" type="checkbox"' + (d.removeInstaller ? ' checked' : '') + '><span class="switch"></span></label>' +
        '</div>' +
      '</div>' +
      '<div class="settings-group"><h3>网盘账号</h3>' +
        renderPanAccountListHtml(true) +
        '<div class="settings-actions" style="margin-top:10px">' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="open-pan-accounts">' + icon('user', 14) + '登录 / 管理网盘账号</button>' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="refresh-pan-users">' + icon('refresh', 14) + '刷新</button>' +
        '</div>' +
        '<div class="field-hint">登录窗口由 ODE 直接打开，凭据仅保存在本机。安装游戏使用移动云盘或天翼云盘。</div>' +
      '</div>' +
      '<div class="settings-group"><h3>状态</h3><div class="status-grid">' +
        tiles.map(function (t) {
          return '<div class="status-tile' + (t[3] ? ' muted' : '') + '"><small><i class="dot ' + t[2] + '"></i>' + esc(t[0]) + '</small><b>' + esc(t[1]) + '</b></div>';
        }).join('') +
      '</div>' +
        '<div class="settings-actions" style="margin-top:12px">' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="open-gamepad-help">' + icon('gamepad', 15) + '手柄按键说明</button>' +
        '</div>' +
      '</div>' +
      '<div class="settings-group"><h3>本地数据备份</h3>' +
        '<div class="settings-about">导出一份 JSON 备份，可在重装或换电脑后恢复本机的游玩时间、评分评价、收藏、搜索历史、启动参数、快捷方式路径与偏好设置。</div>' +
        '<div class="settings-actions" style="margin-top:12px">' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="export-local-backup">' + icon('download', 14) + '导出备份</button>' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="import-local-backup">' + icon('refresh', 14) + '导入备份</button>' +
        '</div>' +
        '<div class="field-hint">备份不包含 ODE/网盘账号登录、已安装游戏文件、本地库记录、下载任务或游戏存档。</div>' +
      '</div>' +
      '<div class="settings-group"><h3>版本</h3>' +
        '<div class="settings-about"><b>ODE Game Center v' + esc(appMeta.version) + '</b> <span class="version-build">' + esc(String(appMeta.build || 1)) + '</span>' +
        '<div class="version-sub">新版安装包会自动覆盖升级，保留账号与记录。</div></div>' +
        '<div class="field-hint" id="settings-update-hint" style="margin-top:11px">' + esc(updateStatus) + '</div>' +
        '<div class="field-hint" style="margin-top:6px">小版本更新仅在你点击「检查更新」后提示；中版本或大版本会在启动后主动提示。</div>' +
        '<div class="settings-actions" style="margin-top:12px">' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="check-updates">' + icon('refresh', 14) + '检查更新</button>' +
        '</div>' +
      '</div>' +
      '<div class="settings-group"><h3>关于</h3>' +
        '<div class="settings-about"><b>ODE Game Center</b> <span class="version-build">ODE ' + esc(getClientVersion()) + '</span></div>' +
        '<div class="settings-actions" style="margin-top:14px">' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="open-legacy">' + icon('external', 14) + '打开原版</button>' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="open-pan-accounts">' + icon('user', 14) + '网盘账号</button>' +
        '</div>' +
      '</div>' +
      (m.error ? '<div class="inline-alert error">' + icon('alert', 16) + '<div>' + esc(m.error) + '</div></div>' : '') +
    '</div>' +
    '<div class="modal-foot"><div class="foot-note"></div>' +
      '<div class="actions"><button type="button" class="btn btn-secondary" data-action="close-modal">取消</button>' +
      '<button type="button" class="btn btn-primary" data-action="save-settings">' + icon('check', 15) + '保存</button></div></div>' +
  '</div></div>';
}

function renderOnboardingModalHtml(m) {
  return '<div class="modal-layer" data-overlay="onboarding"><div class="modal onboarding-modal" role="dialog" aria-modal="true" aria-label="首次使用引导">' +
    '<div class="modal-head"><div><h2>登录网盘账号</h2></div>' +
      '<button type="button" class="icon-btn" data-action="onboarding-skip" title="关闭">' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body">' +
      '<div class="onboarding-steps">' +
        '<div class="onboarding-step"><b>1</b><div><h4>选择网盘</h4><p>点击「登录网盘账号」，选择移动云盘或天翼云盘；这两个网盘可用于下载 ODE 游戏资源。</p></div></div>' +
        '<div class="onboarding-step"><b>2</b><div><h4>在弹出窗口登录</h4><p>登录窗口会直接打开，完成登录后凭证自动保存，只存在本机。</p></div></div>' +
        '<div class="onboarding-step"><b>3</b><div><h4>开始使用</h4><p>账号保存成功后即可安装和游玩，不再需要回到原版界面。</p></div></div>' +
      '</div>' +
    '</div>' +
    '<div class="modal-foot"><div class="foot-note"></div>' +
      '<div class="actions"><button type="button" class="btn btn-secondary" data-action="onboarding-skip">稍后</button>' +
      '<button type="button" class="btn btn-primary" id="onboarding-login-btn" data-action="onboarding-login">' + icon('user', 15) + '登录网盘账号</button></div></div>' +
  '</div></div>';
}

function renderLibraryHealthModalHtml(m) {
  const items = state.library.items || [];
  const healthMap = state.libraryHealth || {};
  const valid = [];
  const invalid = [];
  items.forEach(function (item) { const h = healthMap[String(item.id)] || localHealthOf(item); (h.ok ? valid : invalid).push({ item: item, h: h }); });
  const sorted = invalid.concat(valid);
  let rows = '';
  if (!items.length) rows = '<div class="health-empty">本地游戏库为空。</div>';
  else rows = sorted.map(function (row) {
    const item = row.item; const h = row.h; const id = String(item.id);
    const disk = state.diskUsage[id] || null;
    const prefs = gamePrefsFor(item);
    const title = displayTitle(item.title || item.taskname || '本地游戏');
    return '<div class="health-row' + (h.ok ? '' : ' invalid') + '">' +
      '<div class="health-row-main"><div class="health-row-title"><b title="' + esc(item.title || '') + '">' + esc(title) + '</b><span class="health-pill ' + (h.ok ? 'ok' : 'bad') + '">' + (h.ok ? '文件正常' : '路径失效') + '</span></div>' +
        '<div class="health-row-sub">' + esc(h.ok ? (h.label + ' · ' + (item.installpath || '')) : h.label) + '</div>' +
        (!h.ok ? '<div class="health-row-path">' + esc(h.exe || h.install || '未设置路径') + '</div>' : '') +
        '<div class="health-row-meta">' + (disk ? esc('占用 ' + diskUsageText(disk)) : '') + (prefs.args ? ' · 参数 ' + esc(prefs.args) : '') + '</div></div>' +
      '<div class="health-row-actions">' +
        (!h.ok ? '<button type="button" class="btn btn-secondary btn-small" data-action="repair-local" data-local-id="' + esc(id) + '">' + icon('settings', 13) + '修复路径</button>' : '<button type="button" class="btn btn-secondary btn-small" data-action="open-local-options" data-local-id="' + esc(id) + '">' + icon('settings', 13) + '选项</button>') +
        (!h.ok ? '<button type="button" class="btn btn-secondary btn-small btn-danger-ghost" data-action="cleanup-local-record" data-local-id="' + esc(id) + '" data-from-health="1">' + icon('trash', 13) + '清理</button>' : '<button type="button" class="btn btn-secondary btn-small" data-action="refresh-local-disk" data-local-id="' + esc(id) + '">' + icon('drive', 13) + (disk ? '重算占用' : '计算占用') + '</button>') +
      '</div></div>';
  }).join('');
  return '<div class="modal-layer" data-overlay="library-health"><div class="modal library-health-modal" role="dialog" aria-modal="true" aria-label="本地游戏库管理">' +
    '<div class="modal-head"><div><h2>本地游戏库管理</h2></div><button type="button" class="icon-btn" data-action="close-modal" title="关闭">' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body">' +
      '<div class="health-summary"><span><b>' + items.length + '</b> 款记录</span><span class="ok"><i class="dot green"></i>正常 ' + valid.length + '</span><span class="' + (invalid.length ? 'bad' : 'ok') + '"><i class="dot ' + (invalid.length ? 'red' : 'green') + '"></i>路径失效 ' + invalid.length + '</span></div>' +
      (m.error ? '<div class="inline-alert error">' + icon('alert', 16) + '<div>' + esc(m.error) + '</div></div>' : '') +
      '<div class="health-list">' + rows + '</div>' +
      '<p class="health-note">「清理失效记录」只会从 ODE 的本地游戏库移除记录，<b>不会删除任何磁盘文件</b>；下载历史、游玩时间、评分评价与启动参数会保留。如果游戏文件还在，请先用「修复路径」重新定位。</p>' +
    '</div>' +
    '<div class="modal-foot"><div class="foot-note"></div><div class="actions">' +
      '<button type="button" class="btn btn-secondary btn-small" data-action="refresh-library-health">' + icon('refresh', 14) + '重新检测</button>' +
      (invalid.length ? '<button type="button" class="btn btn-danger btn-small" data-action="cleanup-invalid-all">' + icon('trash', 14) + '清理全部失效（' + invalid.length + '）</button>' : '') +
      '<button type="button" class="btn btn-primary btn-small" data-action="close-modal">完成</button>' +
    '</div></div></div></div>';
}

function renderRepairLocalModalHtml(m) {
  const busy = !!m.busy;
  return '<div class="modal-layer" data-overlay="repair-local"><div class="modal repair-local-modal" role="dialog" aria-modal="true" aria-label="修复游戏路径">' +
    '<div class="modal-head"><div><h2>修复游戏路径</h2></div><button type="button" class="icon-btn" data-action="close-modal" title="关闭">' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body">' +
      '<div class="repair-game-name">' + icon('settings', 18) + '<span title="' + esc(m.title || '') + '">' + esc(displayTitle(m.title || '本地游戏')) + '</span></div>' +
      '<div class="repair-status ' + (m.status === 'ok' ? 'ok' : 'bad') + '">' + esc(m.status === 'ok' ? '路径当前正常' : (m.statusLabel || '路径失效')) + '</div>' +
      '<div class="settings-field"><label class="field-label" for="repair-install-path">安装目录（完整绝对路径）</label><div class="path-field">' +
        '<input id="repair-install-path" type="text" value="' + esc(m.installpath || '') + '" spellcheck="false"' + (busy ? ' disabled' : '') + '>' +
        '<button type="button" class="btn btn-secondary btn-small" data-action="repair-browse-folder"' + (busy ? ' disabled' : '') + '>' + icon('folder', 14) + '选择文件夹</button></div></div>' +
      '<div class="settings-field"><label class="field-label" for="repair-open-path">启动程序（相对安装目录，或直接填完整路径）</label><div class="path-field">' +
        '<input id="repair-open-path" type="text" value="' + esc(m.openPath || '') + '" spellcheck="false"' + (busy ? ' disabled' : '') + '>' +
        '<button type="button" class="btn btn-secondary btn-small" data-action="repair-browse-exe"' + (busy ? ' disabled' : '') + '>' + icon('play', 14) + '选择 exe</button></div>' +
        '<div class="field-hint">选择文件夹时会自动查找原来的 exe；找不到时可用「选择 exe」指定。</div></div>' +
      '<p class="repair-note">修复只更新 ODE 本地记录中的安装目录与启动路径，并同步迁移该游戏的游玩时间、评分评价和启动参数；<b>不会移动或删除任何文件</b>。若已有桌面快捷方式，会自动重建指向新位置。</p>' +
      (m.error ? '<div class="inline-alert error">' + icon('alert', 16) + '<div>' + esc(m.error) + '</div></div>' : '') +
    '</div>' +
    '<div class="modal-foot"><div class="foot-note"></div><div class="actions">' +
      '<button type="button" class="btn btn-secondary" data-action="close-modal"' + (busy ? ' disabled' : '') + '>取消</button>' +
      '<button type="button" class="btn btn-primary" id="repair-local-save" data-action="repair-save-local"' + (busy ? ' disabled' : '') + '>' + icon('check', 15) + (busy ? '保存中…' : '保存修复') + '</button>' +
    '</div></div></div></div>';
}

function renderLocalOptionsModalHtml(m) {
  const local = findLocalById(m.localId) || (state.detail.local && String(state.detail.local.id) === String(m.localId) ? state.detail.local : null);
  const health = local ? (state.libraryHealth[String(local.id)] || localHealthOf(local)) : { ok: false, label: '路径失效' };
  const shortcutPath = m.shortcutPath || '';
  const shortcutExists = !!shortcutPath && nodeFs.existsSync(shortcutPath);
  const busy = !!m.busy;
  return '<div class="modal-layer" data-overlay="local-options"><div class="modal local-options-modal" role="dialog" aria-modal="true" aria-label="游戏选项">' +
    '<div class="modal-head"><div><h2>游戏选项</h2></div><button type="button" class="icon-btn" data-action="close-modal" title="关闭">' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body">' +
      '<div class="repair-game-name">' + icon('gamepad', 18) + '<span title="' + esc(m.title || '') + '">' + esc(displayTitle(m.title || '本地游戏')) + '</span></div>' +
      (!health.ok ? '<div class="inline-alert error">' + icon('alert', 16) + '<div>' + esc(health.label) + '。请先在本地详情中修复路径，或使用下方按钮。</div></div>' : '') +
      '<div class="settings-field"><label class="field-label" for="local-launch-args">启动参数</label>' +
        '<div class="path-field"><input id="local-launch-args" type="text" value="' + esc(m.args || '') + '" placeholder="例如 --windowed --lang=zh-CN" autocomplete="off" spellcheck="false"' + (busy ? ' disabled' : '') + '></div>' +
        '<div class="field-hint">仅当通过游戏中心启动或使用下方重建后的桌面快捷方式时生效；留空即默认方式启动。参数支持双引号，例如 <code>--name "My Save"</code>。</div></div>' +
      '<div class="settings-field"><div class="field-label">桌面快捷方式</div>' +
        '<div class="local-option-path"><span>' + (shortcutPath ? esc(shortcutPath) : '尚未设置快捷方式路径') + '</span>' + (shortcutPath ? '<button type="button" class="btn btn-secondary btn-small" data-action="open-save-dirs" data-local-id="' + esc(m.localId) + '">' + icon('folder', 13) + '打开存档/配置目录</button>' : '') + '</div>' +
        '<div class="field-hint">' + (shortcutPath ? (shortcutExists ? '快捷方式当前存在，会保留该路径并用当前启动参数覆盖。' : '快捷方式当前不存在，点击重建会在该路径重新创建。') : '点击重建会在桌面创建快捷方式。') + '</div>' +
        '<div class="settings-actions" style="margin-top:10px">' +
          '<button type="button" class="btn btn-secondary btn-small" id="local-rebuild-shortcut" data-action="rebuild-local-shortcut"' + (busy ? ' disabled' : '') + '>' + icon('external', 14) + '重建桌面快捷方式</button>' +
          '<button type="button" class="btn btn-secondary btn-small" data-action="open-save-dirs" data-local-id="' + esc(m.localId) + '">' + icon('drive', 14) + '存档 / 配置目录</button>' +
          (!health.ok ? '<button type="button" class="btn btn-secondary btn-small" data-action="repair-local" data-local-id="' + esc(m.localId) + '">' + icon('settings', 14) + '修复路径</button>' : '') +
        '</div></div>' +
      (m.message ? '<div class="inline-alert info">' + icon('check', 16) + '<div>' + esc(m.message) + '</div></div>' : '') +
      (m.error ? '<div class="inline-alert error">' + icon('alert', 16) + '<div>' + esc(m.error) + '</div></div>' : '') +
    '</div>' +
    '<div class="modal-foot"><div class="foot-note">快捷键：Enter / 手柄 A 确认，Esc / B 取消</div><div class="actions">' +
      '<button type="button" class="btn btn-secondary" data-action="close-modal"' + (busy ? ' disabled' : '') + '>取消</button>' +
      '<button type="button" class="btn btn-primary" id="local-options-save" data-action="save-local-options"' + (busy ? ' disabled' : '') + '>' + icon('check', 15) + '保存参数</button>' +
    '</div></div></div></div>';
}

function renderSaveDirsModalHtml(m) {
  const local = m.localId ? findLocalById(m.localId) : null;
  const entries = saveDirectoryEntriesFor(local);
  const rows = entries.map(function (e) {
    return '<button type="button" class="save-dir-row' + (e.exists ? '' : ' missing') + '" data-action="open-save-dir" data-kind="' + esc(e.kind) + '"' + (e.exists ? '' : ' disabled') + '>' +
      icon(e.kind === 'game' ? 'gamepad' : 'folder', 17) +
      '<span class="save-dir-main"><b>' + esc(e.label) + '</b><small>' + esc(e.path || '未设置') + '</small></span>' +
      '<span class="save-dir-hint">' + esc(e.exists ? '打开' : '不存在') + '</span></button>';
  }).join('');
  return '<div class="modal-layer" data-overlay="save-dirs"><div class="modal save-dirs-modal" role="dialog" aria-modal="true" aria-label="存档与配置目录">' +
    '<div class="modal-head"><div><h2>存档 / 配置目录</h2>' + (m.title ? '<div class="review-game-title">' + esc(displayTitle(m.title)) + '</div>' : '') + '</div><button type="button" class="icon-btn" data-action="close-modal" title="关闭">' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body"><p class="save-dirs-note">不同游戏的存档/配置位置各不相同，通常位于以下目录之一。点击目录即可在资源管理器中打开：</p><div class="save-dirs-list">' + rows + '</div></div>' +
    '<div class="modal-foot"><div class="foot-note"></div><div class="actions"><button type="button" class="btn btn-primary btn-small" data-action="close-modal">关闭</button></div></div></div></div>';
}

function renderCleanupInvalidModalHtml(m) {
  const busy = !!m.busy;
  return '<div class="modal-layer" data-overlay="cleanup-invalid"><div class="modal cleanup-invalid-modal" role="dialog" aria-modal="true" aria-label="清理失效记录">' +
    '<div class="modal-head"><div><h2>清理失效记录？</h2></div><button type="button" class="icon-btn" data-action="close-modal" title="关闭"' + (busy ? ' disabled' : '') + '>' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body"><div class="repair-game-name">' + icon('trash', 18) + '<span>将移除 ' + (m.titles || []).length + ' 条本地游戏库记录</span></div>' +
      '<ul class="cleanup-list">' + (m.titles || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
      '<div class="uninstall-after"><b>只删除 ODE 本地游戏库中的记录</b>，不会删除任何磁盘文件，也不会卸载或修改游戏安装目录；下载历史、游玩时间、评分评价、启动参数、存档均保留。</div>' +
      (m.error ? '<div class="inline-alert error">' + icon('alert', 16) + '<div>' + esc(m.error) + '</div></div>' : '') +
    '</div><div class="modal-foot"><div class="foot-note"></div><div class="actions">' +
      '<button type="button" class="btn btn-secondary" id="cleanup-invalid-cancel" data-action="close-modal"' + (busy ? ' disabled' : '') + '>取消</button>' +
      '<button type="button" class="btn btn-danger" id="cleanup-invalid-confirm" data-action="confirm-cleanup-invalid"' + (busy ? ' disabled' : '') + '>' + icon('trash', 15) + (busy ? '清理中…' : '清理记录') + '</button>' +
    '</div></div></div></div>';
}

function renderBackupImportModalHtml(m) {
  const p = m.preview || {};
  const busy = !!m.busy;
  return '<div class="modal-layer" data-overlay="backup-import"><div class="modal backup-import-modal" role="dialog" aria-modal="true" aria-label="恢复本地数据">' +
    '<div class="modal-head"><div><h2>恢复本地数据？</h2><div class="review-game-title">' + esc(nodePath.basename(m.path || 'backup.json')) + '</div></div><button type="button" class="icon-btn" data-action="close-modal" title="关闭"' + (busy ? ' disabled' : '') + '>' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body"><div class="backup-preview-grid">' +
      '<div class="backup-preview-tile"><small>游玩记录</small><b>' + (p.playtimeGames || 0) + ' 款</b><span>' + esc(window.PlaytimeTracker ? PlaytimeTracker.formatDuration(p.playtimeSeconds || 0) : ((p.playtimeSeconds || 0) + ' 秒')) + '</span></div>' +
      '<div class="backup-preview-tile"><small>评分评价</small><b>' + (p.reviews || 0) + ' 条</b></div>' +
      '<div class="backup-preview-tile"><small>收藏</small><b>' + (p.favorites || 0) + ' 款</b></div>' +
      '<div class="backup-preview-tile"><small>游戏选项</small><b>' + (p.gameOptions || 0) + ' 项</b></div>' +
      '<div class="backup-preview-tile"><small>搜索历史</small><b>' + (p.searchHistory || 0) + ' 条</b></div>' +
    '</div><div class="uninstall-after"><b>将覆盖本机当前的游玩时间、评分评价、收藏、启动参数、快捷方式路径及偏好设置。</b><br>不会修改 ODE 账号/网盘登录、已安装游戏文件、本地游戏库记录、下载任务或存档。导入后如正在统计游戏，会自动重新检测进程。</div>' +
      (m.error ? '<div class="inline-alert error">' + icon('alert', 16) + '<div>' + esc(m.error) + '</div></div>' : '') +
    '</div><div class="modal-foot"><div class="foot-note"></div><div class="actions">' +
      '<button type="button" class="btn btn-secondary" id="import-backup-cancel" data-action="close-modal"' + (busy ? ' disabled' : '') + '>取消</button>' +
      '<button type="button" class="btn btn-primary" id="import-backup-confirm" data-action="confirm-import-backup"' + (busy ? ' disabled' : '') + '>' + icon('check', 15) + (busy ? '恢复中…' : '确认恢复') + '</button>' +
    '</div></div></div></div>';
}

function renderUninstallModalHtml(m) {
  const step = m.step || 'confirm';
  const title = m.title || '本地游戏';
  const heading = step === 'confirm' ? '卸载游戏？' : (step === 'progress' ? '正在卸载' : (step === 'error' ? '卸载失败' : '卸载完成'));
  let body = '';
  let footer = '';
  if (step === 'confirm') {
    body = '<div class="uninstall-game-name">' + icon('trash', 19) + '<span title="' + esc(title) + '">' + esc(title) + '</span></div>' +
      '<ul class="uninstall-points">' +
        '<li>将删除该游戏的<strong>安装文件夹</strong>和桌面快捷方式，并从本地游戏库移除。</li>' +
        '<li><strong>下载页的下载记录会保留</strong>；要删除历史记录，请之后到下载页单独删除。</li>' +
        '<li>本地累计<strong>游玩时间、评分和评价不会删除</strong>。</li>' +
      '</ul>';
    footer = '<div class="modal-foot"><div class="foot-note"></div><div class="actions">' +
      '<button type="button" class="btn btn-secondary" id="uninstall-cancel" data-action="close-modal">取消</button>' +
      '<button type="button" class="btn btn-danger" id="uninstall-confirm" data-action="confirm-uninstall">' + icon('trash', 15) + '确认卸载</button>' +
    '</div></div>';
  } else if (step === 'progress') {
    const pct = Math.max(0, Math.min(100, Math.floor(Number(m.percent) || 0)));
    body = '<div class="uninstall-game-name">' + icon('package', 19) + '<span title="' + esc(title) + '">' + esc(title) + '</span></div>' +
      '<div class="uninstall-progress-track"><div class="uninstall-progress-fill" style="width:' + pct.toFixed(1) + '%"></div></div>' +
      '<div class="uninstall-progress-meta"><span>' + esc(m.message || '正在准备卸载…') + '</span><b>' + pct + '%</b></div>' +
      '<div class="uninstall-note">正在执行 ODE 原版卸载，请不要关闭程序或手动操作安装文件夹…</div>';
  } else if (step === 'error') {
    body = '<div class="uninstall-result error">' + icon('alert', 28) +
        '<div><h3>卸载失败</h3><p>' + esc(m.error || m.message || '卸载未完成') + '</p></div></div>' +
      '<p class="delete-task-note subtle">本地游戏库记录与下载历史仍然保留；请先关闭游戏或检查文件占用后再试。</p>';
    footer = '<div class="modal-foot"><div class="foot-note"></div><div class="actions">' +
      '<button type="button" class="btn btn-secondary" data-action="close-modal">关闭</button></div></div>';
  } else {
    const successText = cleanInline(m.message || '');
    body = '<div class="uninstall-result success">' + icon('check', 28) +
        '<div><h3>卸载完成</h3><p>' + esc(successText && successText !== '卸载完成' ? successText : '已从本地游戏库移除该游戏。') + '</p></div></div>' +
      '<div class="uninstall-after">下载记录已保留；游玩时间、评分和评价仍保留在本机。需要删除下载历史请到下载页单独操作。</div>';
    footer = '<div class="modal-foot"><div class="foot-note"></div><div class="actions">' +
      '<button type="button" class="btn btn-primary" id="uninstall-finish" data-action="finish-uninstall">' + icon('check', 15) + '完成</button></div></div>';
  }
  return '<div class="modal-layer" data-overlay="uninstall"><div class="modal uninstall-modal" role="dialog" aria-modal="true" aria-label="卸载游戏">' +
    '<div class="modal-head"><div><h2>' + heading + '</h2></div>' +
      (step === 'progress' ? '' : '<button type="button" class="icon-btn" data-action="close-modal" title="关闭">' + icon('close', 18) + '</button>') +
    '</div>' +
    '<div class="modal-body">' + body + '</div>' + footer +
  '</div></div>';
}

function renderDeleteTaskModalHtml(m) {
  const unfinished = !!m.unfinished;
  return '<div class="modal-layer" data-overlay="delete-task"><div class="modal delete-task-modal" role="dialog" aria-modal="true" aria-label="删除下载记录">' +
    '<div class="modal-head"><div><h2>' + (unfinished ? '删除未完成下载？' : '删除下载记录？') + '</h2></div>' +
      '<button type="button" class="icon-btn" data-action="close-modal" title="关闭">' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body">' +
      '<div class="delete-task-name">' + icon(unfinished ? 'download' : 'trash', 19) + '<span title="' + esc(m.title || '') + '">' + esc(m.title || '') + '</span></div>' +
      '<p class="delete-task-note">' + (unfinished ? '将停止并移除这个下载任务及其记录。' : '只会移除 ODE 中的这条下载任务/历史记录。') + '</p>' +
      '<p class="delete-task-note subtle">不会卸载已安装的游戏，也不会删除本地游玩时间、评分或评价。</p>' +
    '</div>' +
    '<div class="modal-foot"><div class="foot-note"></div><div class="actions">' +
      '<button type="button" class="btn btn-secondary" id="delete-task-cancel" data-action="close-modal">取消</button>' +
      '<button type="button" class="btn btn-danger" id="delete-task-confirm" data-action="confirm-delete-task">' + icon('trash', 15) + '删除</button>' +
    '</div></div>' +
  '</div></div>';
}

function renderReviewModalHtml(m) {
  const draft = m.draft || { rating: 0, text: '' };
  let stars = '';
  for (let n = 1; n <= 5; n += 1) {
    stars += '<button type="button" class="star-btn review-star' + (draft.rating >= n ? ' active' : '') + '" data-action="set-review-draft-rating" data-rating="' + n + '" title="' + n + ' 星" aria-label="' + n + ' 星">' + icon('star', 22) + '</button>';
  }
  const text = String(draft.text || '');
  return '<div class="modal-layer" data-overlay="review"><div class="modal review-modal" role="dialog" aria-modal="true" aria-label="游戏评价">' +
    '<div class="modal-head"><div><h2>写评价</h2><div class="review-game-title" title="' + esc(m.title || '') + '">' + esc(m.title || '') + '</div></div>' +
      '<button type="button" class="icon-btn" data-action="close-modal" title="关闭">' + icon('close', 18) + '</button></div>' +
    '<div class="modal-body">' +
      '<div class="review-stars-row"><div class="rating-stars review-stars" role="group" aria-label="我的评分">' + stars + '</div>' +
        '<span class="review-rating-label" id="review-rating-label">' + (draft.rating ? '已评分 ' + draft.rating + ' / 5' : '点击星星评分') + '</span></div>' +
      '<textarea id="review-text-input" class="review-textarea" maxlength="500" rows="5" placeholder="写下你对这款游戏的评价…" spellcheck="false">' + esc(text) + '</textarea>' +
      '<div class="review-count">仅保存在本机 · <span id="review-char-count">' + text.length + '</span>/500</div>' +
    '</div>' +
    '<div class="modal-foot"><div class="foot-note"></div><div class="actions">' +
      '<button type="button" class="btn btn-secondary" data-action="close-modal">取消</button>' +
      '<button type="button" class="btn btn-primary" id="review-save-btn" data-action="save-review">' + icon('check', 15) + '保存</button>' +
    '</div></div>' +
  '</div></div>';
}

function renderLightboxHtml(m) {
  const images = Array.isArray(m.images) && m.images.length ? m.images : (m.url ? [m.url] : []);
  if (!images.length) return '';
  let index = Number(m.index);
  if (!Number.isFinite(index)) index = Math.max(0, images.indexOf(m.url));
  index = ((index % images.length) + images.length) % images.length;
  const url = images[index] || m.url || '';
  const many = images.length > 1;
  return '<div class="modal-layer lightbox-layer" data-overlay="lightbox"><div class="lightbox-modal" role="dialog" aria-modal="true" aria-label="图片预览">' +
    '<img class="lightbox-main-img" src="' + esc(url) + '" alt="" draggable="false" data-lightbox-image="1">' +
    (many ? '<button type="button" class="lightbox-nav lightbox-prev" data-action="lightbox-prev" title="上一张（←）" aria-label="上一张">' + icon('chevron-left', 24) + '</button>' +
      '<button type="button" class="lightbox-nav lightbox-next" data-action="lightbox-next" title="下一张（→）" aria-label="下一张">' + icon('chevron-right', 24) + '</button>' : '') +
    '<div class="lightbox-counter" data-lightbox-counter="1">' + (index + 1) + ' / ' + images.length + '</div>' +
    '<button type="button" class="lightbox-close" data-action="close-modal" title="关闭">' + icon('close', 17) + '</button>' +
    (many ? '<div class="lightbox-thumbs" role="tablist" aria-label="截图缩略图">' + images.map(function (u, i) {
      return '<button type="button" class="lightbox-thumb' + (i === index ? ' active' : '') + '" data-action="lightbox-select" data-index="' + i + '" role="tab" aria-selected="' + (i === index ? 'true' : 'false') + '" title="第 ' + (i + 1) + ' 张"><img src="' + esc(u) + '" alt="" draggable="false"></button>';
    }).join('') + '</div>' : '') +
    '</div></div>';
}

function renderModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  if (window.GamepadUI) window.GamepadUI.beforeModalRender();
  if (!state.modal) { root.innerHTML = ''; if (window.GamepadUI) window.GamepadUI.afterModalRender(); return; }
  if (state.modal.type === 'install') root.innerHTML = renderInstallModalHtml(state.modal);
  else if (state.modal.type === 'settings') root.innerHTML = renderSettingsModalHtml(state.modal);
  else if (state.modal.type === 'onboarding') root.innerHTML = renderOnboardingModalHtml(state.modal);
  else if (state.modal.type === 'paths') root.innerHTML = renderPathsModalHtml(state.modal);
  else if (state.modal.type === 'pan-accounts') root.innerHTML = renderPanAccountsModalHtml(state.modal);
  else if (state.modal.type === 'update') root.innerHTML = renderUpdateModalHtml(state.modal);
  else if (state.modal.type === 'uninstall') root.innerHTML = renderUninstallModalHtml(state.modal);
  else if (state.modal.type === 'library-health') root.innerHTML = renderLibraryHealthModalHtml(state.modal);
  else if (state.modal.type === 'repair-local') root.innerHTML = renderRepairLocalModalHtml(state.modal);
  else if (state.modal.type === 'local-options') root.innerHTML = renderLocalOptionsModalHtml(state.modal);
  else if (state.modal.type === 'save-dirs') root.innerHTML = renderSaveDirsModalHtml(state.modal);
  else if (state.modal.type === 'cleanup-invalid') root.innerHTML = renderCleanupInvalidModalHtml(state.modal);
  else if (state.modal.type === 'backup-import') root.innerHTML = renderBackupImportModalHtml(state.modal);
  else if (state.modal.type === 'delete-task') root.innerHTML = renderDeleteTaskModalHtml(state.modal);
  else if (state.modal.type === 'review') root.innerHTML = renderReviewModalHtml(state.modal);
  else if (state.modal.type === 'lightbox') root.innerHTML = renderLightboxHtml(state.modal);
  else root.innerHTML = '';
  if (window.GamepadUI) window.GamepadUI.afterModalRender();
}

function renderDockHtml() {
  const active = getOngoingTasks();
  if (!active.length || state.view === 'downloads') return '';
  const task = active[0];
  const stats = taskStats(task);
  const agent = getTaskAgent(task);
  const pct = Math.max(0, Math.min(100, stats.progress));
  const more = active.length > 1 ? ' · 另有 ' + (active.length - 1) + ' 项' : '';
  return '<div class="dock-card" data-action="nav" data-nav="downloads" title="点击查看下载任务">' +
    '<div class="dock-thumb">' + (agent.icon ? '<img src="' + esc(agent.icon) + '" alt="" draggable="false">' : icon('download', 21)) + '</div>' +
    '<div class="dock-info"><div class="dock-title">' + esc(agent.titleParts.main || agent.title) + '</div>' +
      '<div class="dock-meta"><span>' + esc(stats.label) + more + '</span><b>' + Math.floor(pct) + '%</b></div>' +
      '<div class="dock-track"><span style="width:' + pct.toFixed(1) + '%"></span></div></div>' +
    '<span class="dock-chevron">' + icon('chevron-right', 18) + '</span>' +
  '</div>';
}
