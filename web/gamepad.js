/* ODE 游戏中心 · Xbox 布局手柄导航层
 * Standard-mapping / XInput gamepads via the browser Gamepad API.
 * Also provides a console-style on-screen keyboard and a controller help overlay.
 */
(function () {
  'use strict';

  const GP = {
    ready: false,
    connected: false,
    padIndex: -1,
    padSig: '',
    padId: '',
    padMapping: '',
    inputMode: 'keyboard',
    suspended: false,
    suspendReason: '',
    resumeNeedsNeutral: false,
    resumeGamepadMode: false,
    loopScheduled: false,
    loopMode: 'raf',
    loopDelay: 16,
    loopTimer: 0,
    lastTs: 0,
    lastInput: null,
    heldPrev: {},
    navDir: null,
    navNextAt: 0,
    typePrevHeld: false,
    typeNextHeld: false,
    heroMode: null,
    pendingGenreFocus: '',
    pageMemory: {},
    focusedEl: null,
    savedMainFocusKey: '',
    returnFocusKey: '',
    modalFocusKey: '',
    lastModalOpen: false,
    vk: null,
    vkFlag: false,
    helpOpen: false,
    helpReturn: null
  };

  const MODE_ORDER = ['abc', 'num', 'sym'];
  const VK_LAYOUTS = {
    abc: {
      label: '字母',
      rows: [
        ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
        ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', { action: 'backspace', label: '⌫', cls: 'action' }],
        ['Z', 'X', 'C', 'V', 'B', 'N', 'M', { action: 'space', label: '空格', span: 3, cls: 'action' }]
      ]
    },
    num: {
      label: '数字',
      rows: [
        ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
        ['-', '_', '.', '/', '\\', ':', ';', '(', ')', { action: 'backspace', label: '⌫', cls: 'action' }],
        ['+', '=', '~', '@', '#', '%', '&', '*', { action: 'space', label: '空格', span: 2, cls: 'action' }]
      ]
    },
    sym: {
      label: '符号',
      rows: [
        [':', '\\', '/', '.', '_', '-', '+', '=', '~', '@'],
        ['#', '$', '%', '^', '&', '*', '(', ')', '[', ']'],
        ['{', '}', '<', '>', '|', ';', '"', "'", ',', '?']
      ]
    }
  };

  const FOCUSABLE_SELECTOR = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [data-gp-focusable]:not([disabled]), [data-game-card], [data-library-card]';

  function toast(message, type, duration) {
    if (window.__epicOde && window.__epicOde.showToast) window.__epicOde.showToast(message, type, duration);
  }

  function shortPadName(id) {
    const text = String(id || 'Xbox 控制器');
    return text.split(' (STANDARD GAMEPAD')[0].split(' (XINPUT')[0].replace(/\s+/g, ' ').trim() || 'Xbox 控制器';
  }

  function controllerSvg() {
    return '<svg viewBox="0 0 330 205" role="img" aria-label="Xbox 布局手柄示意图">' +
      '<defs>' +
        '<linearGradient id="gpPadBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d4a51"/><stop offset="1" stop-color="#1a2127"/></linearGradient>' +
        '<linearGradient id="gpPadStick" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#61727b"/><stop offset="1" stop-color="#2d3940"/></linearGradient>' +
      '</defs>' +
      '<rect x="66" y="32" width="72" height="27" rx="10" fill="#252f36" stroke="rgba(255,255,255,.18)" stroke-width="1.5"/>' +
      '<text x="102" y="50" text-anchor="middle" fill="#c9d7d7" font-family="Segoe UI, sans-serif" font-size="11" font-weight="700">LT</text>' +
      '<rect x="192" y="32" width="72" height="27" rx="10" fill="#252f36" stroke="rgba(255,255,255,.18)" stroke-width="1.5"/>' +
      '<text x="228" y="50" text-anchor="middle" fill="#c9d7d7" font-family="Segoe UI, sans-serif" font-size="11" font-weight="700">RT</text>' +
      '<path d="M96 47c19-11 119-11 138 0 27 10 44 33 55 68 10 33 3 57-17 65-20 8-33-6-49-30l-17-25c-4-6-10-9-17-9h-69c-7 0-13 3-17 9l-17 25c-16 24-29 38-49 30-20-8-27-32-17-65 11-35 28-58 55-68Z" fill="url(#gpPadBody)" stroke="rgba(255,255,255,.22)" stroke-width="2"/>' +
      '<path d="M138 47c17-4 37-5 54 0" fill="none" stroke="rgba(255,255,255,.13)" stroke-width="2" stroke-linecap="round"/>' +
      '<circle cx="165" cy="64" r="12" fill="#10171b" stroke="rgba(166,255,102,.62)" stroke-width="2"/>' +
      '<path d="M159.5 64h11M165 58.5v11" stroke="#a6ff66" stroke-width="2.2" stroke-linecap="round"/>' +
      '<circle cx="140" cy="88" r="6.2" fill="#28343b" stroke="rgba(255,255,255,.2)"/><rect x="137" y="86" width="6" height="4" rx="1" fill="none" stroke="#c5d4d4" stroke-width="1"/>' +
      '<circle cx="190" cy="88" r="6.2" fill="#28343b" stroke="rgba(255,255,255,.2)"/><path d="M187 88h6M190 85v6" stroke="#c5d4d4" stroke-width="1.2" stroke-linecap="round"/>' +
      '<circle cx="108" cy="108" r="20" fill="#0e1418" stroke="rgba(255,255,255,.27)" stroke-width="2"/>' +
      '<circle cx="108" cy="108" r="12.5" fill="url(#gpPadStick)" stroke="rgba(255,255,255,.25)"/><circle cx="108" cy="108" r="5" fill="rgba(0,0,0,.25)"/>' +
      '<rect x="94" y="143" width="28" height="9" rx="2.5" fill="#5a6b73"/><rect x="103.5" y="133.5" width="9" height="28" rx="2.5" fill="#5a6b73"/>' +
      '<circle cx="108" cy="147.5" r="2.2" fill="#223038"/>' +
      '<circle cx="223" cy="145" r="20" fill="#0e1418" stroke="rgba(255,255,255,.27)" stroke-width="2"/>' +
      '<circle cx="223" cy="145" r="12.5" fill="url(#gpPadStick)" stroke="rgba(255,255,255,.25)"/><circle cx="223" cy="145" r="5" fill="rgba(0,0,0,.25)"/>' +
      '<g font-family="Segoe UI, sans-serif" font-size="10" font-weight="800" text-anchor="middle">' +
        '<circle cx="230" cy="82" r="10.5" fill="#f3c849"/><text x="230" y="86" fill="#17200d">Y</text>' +
        '<circle cx="214" cy="99" r="10.5" fill="#3f9cff"/><text x="214" y="103" fill="#fff">X</text>' +
        '<circle cx="246" cy="99" r="10.5" fill="#e4575d"/><text x="246" y="103" fill="#fff">B</text>' +
        '<circle cx="230" cy="116" r="10.5" fill="#7ccf4b"/><text x="230" y="120" fill="#0d1a08">A</text>' +
      '</g>' +
      '<path d="M20 188c42 10 74 5 112-5M198 183c42 10 74 5 112-5" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="2" stroke-linecap="round"/>' +
    '</svg>';
  }

  function glyphHtml(item) {
    return '<span class="gp-glyph ' + (item.cls || 'gp-pill') + '">' + esc(item.text) + '</span>';
  }

  /* ---------- focus system ---------- */
  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    if (el.hasAttribute('hidden') || el.closest('[hidden]')) return false;
    const style = window.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 1 && rect.height > 1;
  }

  function getCandidates(scope) {
    if (!scope) return [];
    return Array.from(scope.querySelectorAll(FOCUSABLE_SELECTOR)).filter(function (el) {
      if (el.closest('.game-quick, .lib-play, .search-clear, .hero-dot, [data-gp-skip]')) return false;
      if (el.disabled) return false;
      return isVisible(el);
    });
  }

  function enhanceScope(scope) {
    if (!scope) return;
    scope.querySelectorAll('[data-game-card], [data-library-card]').forEach(function (el) {
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
      if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
      if (!el.hasAttribute('aria-label')) {
        const titleEl = el.querySelector('.game-card-title, .lib-title');
        if (titleEl) el.setAttribute('aria-label', cleanInline(titleEl.textContent) + ' · 按 A 查看详情');
      }
    });
    scope.querySelectorAll('.toggle-row').forEach(function (label) {
      if (label.hasAttribute('data-gp-enhanced')) return;
      const input = label.querySelector('input[type="checkbox"]');
      if (!input) return;
      label.setAttribute('data-gp-enhanced', '1');
      label.setAttribute('tabindex', '0');
      label.setAttribute('role', 'switch');
      label.setAttribute('data-gp-focusable', '1');
      label.setAttribute('aria-checked', input.checked ? 'true' : 'false');
      input.setAttribute('data-gp-skip', '1');
      input.setAttribute('tabindex', '-1');
    });
    if (scope.classList && scope.classList.contains('modal') && !scope.hasAttribute('tabindex')) scope.setAttribute('tabindex', '-1');
  }

  function baseKeyFor(el) {
    if (el.id) return 'id:' + el.id;
    if (el.hasAttribute('data-game-card')) return 'game:' + (el.getAttribute('data-game-id') || '');
    if (el.hasAttribute('data-library-card')) return 'lib:' + (el.getAttribute('data-local-id') || '');
    if (el.classList.contains('toggle-row')) {
      const input = el.querySelector('input');
      if (input && input.id) return 'toggle:' + input.id;
    }
    const action = el.getAttribute('data-action');
    if (action) {
      const parts = ['act', action];
      ['nav', 'id', 'local-id', 'task-id', 'cat', 'index', 'pkg-name', 'url', 'route'].forEach(function (k) {
        const v = el.getAttribute('data-' + k);
        if (v != null && v !== '') parts.push(v.slice(0, 90));
      });
      return parts.join(':');
    }
    return 'el:' + el.tagName.toLowerCase() + ':' + cleanInline(el.textContent).slice(0, 28);
  }

  function assignKeys(scope) {
    if (!scope) return;
    scope.querySelectorAll('[data-gp-key]:not([data-gp-static-key])').forEach(function (el) { el.removeAttribute('data-gp-key'); });
    const candidates = getCandidates(scope);
    const used = {};
    candidates.forEach(function (el) {
      if (el.hasAttribute('data-gp-static-key')) used[el.getAttribute('data-gp-key')] = true;
    });
    candidates.forEach(function (el) {
      if (el.hasAttribute('data-gp-static-key')) return;
      let key = baseKeyFor(el) || 'el';
      if (used[key]) {
        let n = 2;
        while (used[key + '~' + n]) n += 1;
        key = key + '~' + n;
      }
      used[key] = true;
      el.setAttribute('data-gp-key', key);
    });
  }

  function findByKey(scope, key) {
    if (!scope || !key) return null;
    const candidates = getCandidates(scope);
    for (let i = 0; i < candidates.length; i += 1) {
      if (candidates[i].getAttribute('data-gp-key') === key) return candidates[i];
    }
    return null;
  }

  function currentScope() {
    if (GP.vkFlag) {
      const vk = document.querySelector('#gp-vk-layer .gp-modal');
      if (vk) return vk;
    }
    if (GP.helpOpen) {
      const help = document.querySelector('#gp-help-layer .gp-modal');
      if (help) return help;
    }
    if (state.modal) {
      const modal = document.querySelector('#modal-root .modal');
      if (modal) return modal;
    }
    return document.getElementById('main');
  }

  function chooseInitial(scope) {
    if (!scope) return null;
    if (scope.closest && scope.closest('#gp-vk-layer')) {
      return scope.querySelector('.vk-key') || getCandidates(scope)[0] || scope;
    }
    if (scope.closest && scope.closest('#gp-help-layer')) {
      return document.getElementById('gp-help-close') || getCandidates(scope)[0] || scope;
    }
    const candidates = getCandidates(scope);
    const set = new Set(candidates);
    const pick = function (list) {
      for (let i = 0; i < list.length; i += 1) if (list[i] && set.has(list[i])) return list[i];
      return null;
    };
    if (scope.classList && scope.classList.contains('modal')) {
      if (scope.classList.contains('install-modal')) return pick([document.getElementById('install-confirm')]) || scope;
      if (scope.classList.contains('settings-modal')) return pick([document.getElementById('settings-download-path'), document.getElementById('settings-install-path')]) || candidates[0] || scope;
      if (scope.classList.contains('onboarding-modal')) return pick([document.getElementById('onboarding-login-btn')]) || candidates[0] || scope;
      if (scope.classList.contains('review-modal')) return pick([document.getElementById('review-text-input')]) || candidates[0] || scope;
      if (scope.classList.contains('delete-task-modal')) return pick([document.getElementById('delete-task-cancel')]) || candidates[0] || scope;
      if (scope.classList.contains('uninstall-modal')) {
        if (state.modal && state.modal.step === 'confirm') return pick([document.getElementById('uninstall-cancel')]) || candidates[0] || scope;
        if (state.modal && state.modal.step === 'success') return pick([document.getElementById('uninstall-finish')]) || candidates[0] || scope;
        return pick(Array.from(scope.querySelectorAll('.modal-foot button'))) || candidates[0] || scope;
      }
      if (scope.classList.contains('repair-local-modal')) return pick([document.getElementById('repair-install-path')]) || candidates[0] || scope;
      if (scope.classList.contains('local-options-modal')) return pick([document.getElementById('local-launch-args'), document.getElementById('local-rebuild-shortcut')]) || candidates[0] || scope;
      if (scope.classList.contains('cleanup-invalid-modal')) return pick([document.getElementById('cleanup-invalid-cancel')]) || candidates[0] || scope;
      if (scope.classList.contains('backup-import-modal')) return pick([document.getElementById('import-backup-cancel')]) || candidates[0] || scope;
      if (scope.classList.contains('lightbox-modal')) return pick([scope.querySelector('.lightbox-close')]) || candidates[0] || scope;
      return candidates[0] || scope;
    }
    if (state.view === 'store') {
      return pick(Array.from(scope.querySelectorAll('.genre-tile, [data-game-card]')).concat(candidates)) || candidates[0] || scope;
    }
    if (state.view === 'browse') {
      const activeGenre = scope.querySelector('.genre-tile.active');
      if (activeGenre && !(state.browse && state.browse.q)) return activeGenre;
      return pick(Array.from(scope.querySelectorAll('[data-game-card]')).concat(Array.from(scope.querySelectorAll('.genre-tile')), candidates)) || candidates[0] || scope;
    }
    if (state.view === 'library') {
      return pick(Array.from(scope.querySelectorAll('#hero .hero-actions .btn-primary'))
        .concat(Array.from(scope.querySelectorAll('[data-library-card]')), Array.from(scope.querySelectorAll('.empty-state button')), candidates)) || candidates[0] || scope;
    }
    if (state.view === 'downloads') {
      return pick(Array.from(scope.querySelectorAll('.active-download-card [data-action="toggle-task"], .task-row [data-action="launch-local"], .task-row [data-action="toggle-task"]')).concat(candidates)) || candidates[0] || scope;
    }
    if (state.view === 'favorites') {
      return pick(Array.from(scope.querySelectorAll('.fav-row [data-action="open-game"]')).concat(candidates)) || candidates[0] || scope;
    }
    if (state.view === 'detail') {
      return pick(Array.from(scope.querySelectorAll('.detail-actions .btn-primary')))
        || pick(Array.from(scope.querySelectorAll('.detail-actions button, .detail-actions [data-action]')))
        || pick(Array.from(scope.querySelectorAll('.back-btn')))
        || candidates[0] || scope;
    }
    return candidates[0] || scope;
  }

  function clearFocusClasses() {
    document.querySelectorAll('.gp-focused').forEach(function (el) { el.classList.remove('gp-focused'); });
    GP.focusedEl = null;
  }

  function focusElement(el) {
    if (!el || !el.isConnected) return;
    if (GP.focusedEl && GP.focusedEl !== el) GP.focusedEl.classList.remove('gp-focused');
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (_) { /* ignore */ } }
    if (GP.focusedEl && GP.focusedEl !== el) GP.focusedEl.classList.remove('gp-focused');
    el.classList.add('gp-focused');
    GP.focusedEl = el;
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { try { el.scrollIntoView(false); } catch (_) { /* ignore */ } }
    const horizontalStrip = el.closest ? el.closest('.genre-rail, .cat-strip') : null;
    if (horizontalStrip) {
      const r = el.getBoundingClientRect();
      const sr = horizontalStrip.getBoundingClientRect();
      const guard = 14;
      let target = horizontalStrip.scrollLeft;
      if (r.right > sr.right - guard) target += (r.right - sr.right) + guard + 8;
      else if (r.left < sr.left + guard) target -= (sr.left - r.left) + guard + 8;
      const max = Math.max(0, horizontalStrip.scrollWidth - horizontalStrip.clientWidth);
      target = Math.max(0, Math.min(max, target));
      if (Math.abs(target - horizontalStrip.scrollLeft) > 1) {
        // Keep focus reveal synchronous: a CSS smooth-scroll animation can
        // outlive this call and fight the active-tab centering done afterwards.
        const previousBehavior = horizontalStrip.style.scrollBehavior;
        horizontalStrip.style.scrollBehavior = 'auto';
        horizontalStrip.scrollLeft = target;
        horizontalStrip.style.scrollBehavior = previousBehavior;
      }
    }
    updateHints();
  }

  /* v2.0.2: after LB/RB paging in the detail media box, put the gamepad focus
     on the action that matches the new item: play (without autoplay) for a
     video, or the lightbox button for an image. */
  function focusDetailMediaControl() {
    if (!GP.ready || GP.inputMode !== 'gamepad' || state.view !== 'detail' || state.modal) return false;
    const stage = document.querySelector('.detail-media-stage');
    if (!stage) return false;
    const target = stage.querySelector('.video-play-btn') || stage.querySelector('.detail-media-image');
    if (!target) return false;
    focusElement(target);
    return true;
  }

  function centerGenreTile(el) {
    const strip = el && el.closest ? el.closest('.genre-rail') : null;
    if (!strip) return;
    const sr = strip.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const max = Math.max(0, strip.scrollWidth - strip.clientWidth);
    const target = Math.max(0, Math.min(max, strip.scrollLeft + (r.left + r.width / 2) - (sr.left + sr.width / 2)));
    const previous = strip.style.scrollBehavior;
    strip.style.scrollBehavior = 'auto';
    strip.scrollLeft = target;
    strip.style.scrollBehavior = previous;
  }

  function focusInitialInScope(scope) {
    if (!scope) return;
    enhanceScope(scope);
    assignKeys(scope);
    const target = chooseInitial(scope) || scope;
    focusElement(target);
  }

  function ensureFocusInScope(force) {
    if (GP.inputMode !== 'gamepad') return;
    const scope = currentScope();
    if (!scope) return;
    enhanceScope(scope);
    assignKeys(scope);
    const active = document.activeElement;
    if (!force && active && active !== document.body && scope.contains(active) && active !== scope) {
      if (GP.focusedEl && GP.focusedEl !== active) GP.focusedEl.classList.remove('gp-focused');
      active.classList.add('gp-focused');
      GP.focusedEl = active;
      updateHints();
      return;
    }
    let target = null;
    if (active && active !== document.body && scope.contains(active) && active !== scope) target = active;
    if (!target) target = chooseInitial(scope);
    if (!target) target = scope;
    focusElement(target);
  }

  function afterHeroReplace() {
    if (!GP.ready || GP.inputMode !== 'gamepad' || GP.vkFlag || GP.helpOpen || state.modal) return;
    const scope = document.getElementById('main');
    if (!scope) return;
    enhanceScope(scope);
    assignKeys(scope);
    focusElement(chooseInitial(scope) || scope);
  }

  /* ---------- hooks called from the app's render functions ---------- */
  function beforeMainRender() {
    GP.savedMainFocusKey = '';
    if (!GP.ready || GP.inputMode !== 'gamepad' || GP.vkFlag || GP.helpOpen || state.modal) return;
    const active = document.activeElement;
    if (active && active.closest && active.closest('#main') && active.getAttribute('data-gp-key')) {
      GP.savedMainFocusKey = active.getAttribute('data-gp-key');
    }
  }

  function genrePageKey() {
    return String(state.browse.cat || '5') + '|' + String(state.browse.q || '') + '|' + String(normalizeRanking(state.browse.ranking));
  }

  function rememberCurrentGenrePage() {
    if (state.view !== 'browse') return '';
    const main = document.getElementById('main');
    const active = document.activeElement;
    const key = genrePageKey();
    let focusKey = '';
    let cardId = '';
    if (main && active && active !== document.body && main.contains(active)) {
      focusKey = active.getAttribute ? (active.getAttribute('data-gp-key') || '') : '';
      const card = active.closest ? active.closest('[data-game-card]') : null;
      if (card) cardId = card.getAttribute('data-game-id') || '';
    }
    GP.pageMemory[key] = { key: focusKey, cardId: cardId, scrollTop: main ? main.scrollTop : 0 };
    return key;
  }

  /* v2.0.3: the app calls this when it returns to a remembered store page
     (RT/LT, 顶栏「商城」, B back). afterMainRender will then wait for the list
     to load and restore the remembered game card and scrollTop. */
  function armBrowseRestore() {
    if (state.view !== 'browse') return false;
    const key = genrePageKey();
    if (!GP.pageMemory[key]) return false;
    GP.pendingGenreFocus = String(state.browse.cat || '5');
    return true;
  }

  function afterMainRender(options) {
    if (!GP.ready || GP.inputMode !== 'gamepad' || GP.vkFlag || GP.helpOpen || state.modal) return;
    const scope = document.getElementById('main');
    if (!scope) return;
    enhanceScope(scope);
    assignKeys(scope);
    if (state.view === 'browse' && GP.pendingGenreFocus) {
      const wanted = String(GP.pendingGenreFocus);
      const b = state.browse;
      const q = String(b.q || '');
      const routeKey = String(b.cat || '5') + '|' + q + '|' + normalizeRanking(b.ranking);
      const expectedLoadKey = String(b.cat || '5') + '|' + q + '|' + normalizeRanking(b.ranking);
      const loaded = !b.loading && String(b.loadedKey || '') === expectedLoadKey && b.list.length > 0;
      if (String(b.cat || '5') !== wanted) return;
      let genreTarget = null;
      Array.prototype.forEach.call(scope.querySelectorAll('.genre-tile'), function (tile) {
        if (!genreTarget && tile.getAttribute('data-cat') === wanted) genreTarget = tile;
      });
      GP.savedMainFocusKey = '';
      if (!loaded) {
        // The route is still loading (or this is the intermediate render before
        // loadBrowse clears the previous list). Keep the pending restore for the
        // final render, but focus the newly active tab meanwhile for visible focus.
        if (genreTarget) { focusElement(genreTarget); centerGenreTile(genreTarget); }
        return;
      }
      GP.pendingGenreFocus = '';
      const memory = GP.pageMemory[routeKey];
      if (memory) {
        let restored = null;
        if (memory.key) restored = findByKey(scope, memory.key);
        if (!restored && memory.cardId) {
          Array.prototype.forEach.call(scope.querySelectorAll('[data-game-card]'), function (card) {
            if (!restored && String(card.getAttribute('data-game-id')) === String(memory.cardId)) restored = card;
          });
        }
        if (restored) {
          scope.scrollTop = Math.max(0, Math.min(scope.scrollHeight, Number(memory.scrollTop) || 0));
          focusElement(restored);
          if (restored.classList && restored.classList.contains('genre-tile')) centerGenreTile(restored);
          updateHints();
          return;
        }
      }
      if (genreTarget) {
        focusElement(genreTarget);
        centerGenreTile(genreTarget);
        updateHints();
        return;
      }
    }
    let target = null;
    if (!(options && options.focusInitial) && GP.savedMainFocusKey) target = findByKey(scope, GP.savedMainFocusKey);
    GP.savedMainFocusKey = '';
    if (!target) target = chooseInitial(scope);
    if (!target) target = scope;
    focusElement(target);
  }

  function beforeModalRender() {
    GP.modalFocusKey = '';
    if (!GP.ready) return;
    const wasOpen = GP.lastModalOpen;
    const active = document.activeElement;
    if (!wasOpen && state.modal) {
      if (GP.inputMode === 'gamepad' && active && active.closest && active.closest('#main') && active.getAttribute('data-gp-key')) {
        GP.returnFocusKey = active.getAttribute('data-gp-key');
      }
    } else if (wasOpen && state.modal) {
      if (active && active.closest && active.closest('#modal-root') && active.getAttribute('data-gp-key')) {
        GP.modalFocusKey = active.getAttribute('data-gp-key');
      }
    }
  }

  function afterModalRender() {
    const isNowOpen = !!state.modal;
    if (!GP.ready || GP.inputMode !== 'gamepad' || GP.vkFlag || GP.helpOpen) {
      GP.lastModalOpen = isNowOpen;
      return;
    }
    if (isNowOpen) {
      const modal = document.querySelector('#modal-root .modal');
      if (!modal) { GP.lastModalOpen = true; return; }
      modal.setAttribute('tabindex', '-1');
      enhanceScope(modal);
      assignKeys(modal);
      let target = null;
      if (GP.modalFocusKey) target = findByKey(modal, GP.modalFocusKey);
      GP.modalFocusKey = '';
      if (!target) target = chooseInitial(modal);
      if (!target) target = modal;
      focusElement(target);
    } else {
      const scope = document.getElementById('main');
      if (scope) {
        enhanceScope(scope);
        assignKeys(scope);
        let target = null;
        if (GP.returnFocusKey) target = findByKey(scope, GP.returnFocusKey);
        GP.returnFocusKey = '';
        if (!target) target = chooseInitial(scope);
        if (!target) target = scope;
        focusElement(target);
      }
    }
    GP.lastModalOpen = isNowOpen;
    updateHints();
  }

  /* ---------- spatial navigation ---------- */
  function moveFocus(dir) {
    const scope = currentScope();
    if (!scope) return;
    enhanceScope(scope);
    assignKeys(scope);
    const candidates = getCandidates(scope);
    if (!candidates.length) { focusElement(scope); return; }
    let current = document.activeElement;
    if (!current || !scope.contains(current) || current === scope || candidates.indexOf(current) < 0) {
      focusElement(chooseInitial(scope) || scope);
      return;
    }
    const cur = current.getBoundingClientRect();
    const curCx = (cur.left + cur.right) / 2;
    const curCy = (cur.top + cur.bottom) / 2;
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < candidates.length; i += 1) {
      const el = candidates[i];
      if (el === current || current.contains(el) || el.contains(current)) continue;
      const r = el.getBoundingClientRect();
      const dx = (r.left + r.right) / 2 - curCx;
      const dy = (r.top + r.bottom) / 2 - curCy;
      let primary = 0; let perp = 0;
      if (dir === 'right') { if (dx <= 6) continue; primary = dx; perp = Math.abs(dy); }
      else if (dir === 'left') { if (dx >= -6) continue; primary = -dx; perp = Math.abs(dy); }
      else if (dir === 'down') { if (dy <= 6) continue; primary = dy; perp = Math.abs(dx); }
      else if (dir === 'up') { if (dy >= -6) continue; primary = -dy; perp = Math.abs(dx); }
      else continue;
      let overlap = 0;
      if (dir === 'left' || dir === 'right') overlap = Math.min(cur.bottom, r.bottom) - Math.max(cur.top, r.top);
      else overlap = Math.min(cur.right, r.right) - Math.max(cur.left, r.left);
      const sameBand = overlap > Math.min(cur.height || 1, r.height || 1) * 0.24;
      let score = primary + perp * (sameBand ? 1.65 : 4.5);
      if (!sameBand) score += 60;
      if (el.hasAttribute('disabled')) score += 100000;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) { focusElement(best); haptic('light'); }
  }

  /* ---------- gamepad input helpers ---------- */
  function findPad() {
    if (!navigator.getGamepads) return null;
    let pads;
    try { pads = navigator.getGamepads(); } catch (e) { return null; }
    if (!pads) return null;
    if (GP.padIndex >= 0 && pads[GP.padIndex] && pads[GP.padIndex].connected) return pads[GP.padIndex];
    for (let i = 0; i < pads.length; i += 1) if (pads[i] && pads[i].connected) return pads[i];
    return null;
  }

  function readPad(pad) {
    const b = function (i) {
      const raw = pad.buttons && pad.buttons[i];
      return { pressed: !!(raw && (raw.pressed || raw.value > 0.5)), value: raw ? Number(raw.value) || 0 : 0 };
    };
    const axes = pad.axes || [];
    const lx = Math.abs(axes[0] || 0) >= 0.55 ? Math.sign(axes[0]) : 0;
    const ly = Math.abs(axes[1] || 0) >= 0.55 ? Math.sign(axes[1]) : 0;
    const dleft = b(14).pressed; const dright = b(15).pressed; const dup = b(12).pressed; const ddown = b(13).pressed;
    const dirX = dright ? 1 : (dleft ? -1 : lx);
    const dirY = ddown ? 1 : (dup ? -1 : ly);
    return {
      a: b(0).pressed, b: b(1).pressed, x: b(2).pressed, y: b(3).pressed,
      lb: b(4).pressed, rb: b(5).pressed,
      lt: Math.max(b(6).value, b(6).pressed ? 1 : 0), rt: Math.max(b(7).value, b(7).pressed ? 1 : 0),
      // v1.13 controller remap: the physical shoulders and triggers swapped their
      // jobs. LT/RT are now the page/tab switchers (previous/next) and LB/RB are
      // the type/hero-cover switchers (previous/next) and page scrollers.
      // Keep the raw lb/rb/lt/rt fields above for activity/neutral detection only.
      pagePrev: (Math.max(b(6).value, b(6).pressed ? 1 : 0)) > 0.35,
      pageNext: (Math.max(b(7).value, b(7).pressed ? 1 : 0)) > 0.35,
      typePrev: b(4).pressed, typeNext: b(5).pressed,
      view: b(8).pressed, start: b(9).pressed, ls: b(10).pressed, rs: b(11).pressed,
      dirX: dirX, dirY: dirY, lx: axes[0] || 0, ly: axes[1] || 0, rx: axes[2] || 0, ry: axes[3] || 0
    };
  }

  function anyPadActivity(i) {
    if (!i) return false;
    return !!(i.a || i.b || i.x || i.y || i.lb || i.rb || i.view || i.start || i.dirX || i.dirY || i.lt > 0.3 || i.rt > 0.3 || Math.abs(i.rx) > 0.25 || Math.abs(i.ry) > 0.25);
  }

  function gameBusy() {
    try {
      if (window.PlaytimeTracker && typeof PlaytimeTracker.busyCount === 'function') return PlaytimeTracker.busyCount() > 0;
    } catch (e) { /* tracking is best-effort */ }
    return false;
  }

  function neutralInput(i) {
    if (!i) return true;
    return !(i.a || i.b || i.x || i.y || i.lb || i.rb || i.view || i.start || i.dirX || i.dirY || i.lt > 0.35 || i.rt > 0.35 || Math.abs(i.rx) > 0.4 || Math.abs(i.ry) > 0.4);
  }

  function resetInputTracking() {
    GP.heldPrev = {};
    GP.navDir = null;
    GP.navNextAt = 0;
    GP.typePrevHeld = false;
    GP.typeNextHeld = false;
    GP.lastInput = null;
  }

  function windowFocusedNow() {
    try {
      const win = remote.getCurrentWindow();
      if (win && typeof win.isFocused === 'function') return !!win.isFocused();
    } catch (e) { /* fall back to DOM focus */ }
    try { return document.hasFocus(); } catch (e) { return true; }
  }

  function suspensionReason() {
    // A local game launched by this UI owns the controller while it is running
    // (including the short launch-confirmation pending phase).
    if (gameBusy()) return 'game';
    if (!windowFocusedNow()) return 'blur';
    return '';
  }

  function refreshSuspension() {
    const reason = suspensionReason();
    if (reason) {
      const entered = !GP.suspended;
      GP.suspended = true;
      GP.suspendReason = reason;
      GP.resumeNeedsNeutral = true;
      if (entered) {
        GP.resumeGamepadMode = reason === 'game' && GP.inputMode === 'gamepad';
        resetInputTracking();
        if (GP.inputMode === 'gamepad') setInputMode('keyboard');
        else { updateStatusButton(); updateHints(); }
      }
      return true;
    }
    if (GP.suspended) {
      const restoreGamepad = GP.resumeGamepadMode && windowFocusedNow();
      GP.suspended = false;
      GP.suspendReason = '';
      GP.resumeGamepadMode = false;
      GP.resumeNeedsNeutral = true;
      resetInputTracking();
      GP.lastTs = performance.now();
      if (restoreGamepad) setInputMode('gamepad');
      else { updateStatusButton(); updateHints(); }
    }
    return false;
  }

  function haptic(kind) {
    if (!GP.connected) return;
    let pads;
    try { pads = navigator.getGamepads ? navigator.getGamepads() : null; } catch (e) { pads = null; }
    const pad = pads && GP.padIndex >= 0 ? pads[GP.padIndex] : null;
    if (!pad) return;
    try {
      const actuator = pad.vibrationActuator || (pad.hapticActuators && pad.hapticActuators[0]);
      if (!actuator || typeof actuator.playEffect !== 'function') return;
      const strong = kind === 'confirm' ? 0.22 : (kind === 'error' ? 0.45 : 0.06);
      const weak = kind === 'confirm' ? 0.16 : (kind === 'error' ? 0.3 : 0.1);
      const duration = kind === 'confirm' ? 28 : (kind === 'error' ? 80 : 10);
      const p = actuator.playEffect('dual-rumble', { startDelay: 0, duration: duration, strongMagnitude: strong, weakMagnitude: weak });
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) { /* haptics are best effort */ }
  }

  function readInput(input, name) {
    if (input[name] && !GP.heldPrev[name]) { GP.heldPrev[name] = true; return true; }
    if (!input[name]) GP.heldPrev[name] = false;
    return false;
  }

  function setInputMode(mode) {
    if (GP.inputMode === mode) {
      if (mode === 'gamepad') updateHints();
      return;
    }
    GP.inputMode = mode;
    document.body.classList.toggle('gamepad-mode', mode === 'gamepad');
    if (mode === 'gamepad') {
      GP.navDir = null;
      GP.navNextAt = 0;
      ensureFocusInScope(false);
      updateHints();
    } else {
      clearFocusClasses();
      updateHints();
    }
    updateStatusButton();
  }

  function onHumanPointer() { if (GP.suspended) GP.resumeGamepadMode = false; if (GP.ready && GP.inputMode === 'gamepad') setInputMode('keyboard'); }

  function syncPad(pad) {
    if (!pad) {
      if (GP.connected) {
        GP.connected = false;
        GP.padIndex = -1;
        GP.padSig = '';
        GP.padId = '';
        GP.padMapping = '';
        GP.lastInput = null;
        GP.heldPrev = {};
        GP.navDir = null;
        closeVkInternal();
        removeHelpLayer();
        setInputMode('keyboard');
        updateStatusButton();
        updateHints();
    toast('手柄已断开', 'info', 2400);
      }
      return false;
    }
    const sig = (pad.index || 0) + '|' + (pad.id || '') + '|' + (pad.mapping || '');
    if (!GP.connected || sig !== GP.padSig) {
      const firstConnect = !GP.connected;
      GP.connected = true;
      GP.padIndex = pad.index || 0;
      GP.padSig = sig;
      GP.padId = pad.id || 'Xbox 控制器';
      GP.padMapping = pad.mapping || '';
      GP.heldPrev = {};
      GP.navDir = null;
      GP.typePrevHeld = false;
      GP.typeNextHeld = false;
      GP.lastInput = null;
      updateStatusButton();
      setInputMode('gamepad');
      updateHints();
      const base = shortPadName(pad.id);
    toast((firstConnect ? '手柄已连接' : '已切换到手柄') + ' · ' + base, 'success', 2800);
    }
    return true;
  }

  /* ---------- page / overlay actions ---------- */
  function shouldPauseHeroRotation() {
    if (GP.suspended) return true;
    if (!GP.ready || GP.inputMode !== 'gamepad') return false;
    if (GP.vkFlag || GP.helpOpen) return true;
    const active = document.activeElement;
    return !!(active && active.closest && active.closest('#hero'));
  }

  function rotateHero(delta) {
    if (window.__epicOde && typeof window.__epicOde.cycleLibraryHero === 'function') {
      if (window.__epicOde.cycleLibraryHero(delta)) haptic('light');
      return;
    }
    const dots = document.querySelectorAll('#hero .hero-dot');
    if (dots.length < 2) return;
    let current = 0;
    for (let i = 0; i < dots.length; i += 1) if (dots[i].classList.contains('active')) current = i;
    const next = (current + delta + dots.length) % dots.length;
    dots[next].click();
    haptic('light');
  }

  function getScrollContainer() {
    if (GP.vkFlag) return document.querySelector('#gp-vk-layer .gp-modal');
    if (GP.helpOpen) return document.querySelector('#gp-help-layer .gp-modal');
    if (state.modal) return document.querySelector('#modal-root .modal-body') || null;
    return document.getElementById('main');
  }

  function quickActionInfo() {
    if (GP.vkFlag || GP.helpOpen || state.modal) return null;
    const active = document.activeElement;
    if (active && active.closest) {
      const card = active.closest('[data-game-card]');
      if (card) {
        const b = card.querySelector('.game-quick');
        if (!b) return null;
        return { label: b.classList.contains('installed') ? '启动' : (b.classList.contains('installing') ? '看进度' : '安装') };
      }
      const lib = active.closest('[data-library-card]');
      if (lib) return { label: '启动' };
      if (state.view === 'library' && active.closest('#hero')) return { label: '启动' };
    }
    if (state.view === 'detail') {
      const primary = document.querySelector('.detail-actions .btn-primary');
      if (primary) {
        const text = cleanInline(primary.innerText);
        return { label: text.indexOf('启动') >= 0 ? '启动' : (text.indexOf('安装中') >= 0 ? '看进度' : '安装') };
      }
    }
    if (state.view === 'downloads') {
      const activeCard = document.querySelector('.active-download-card');
      if (activeCard) {
        const btn = activeCard.querySelector('[data-action="toggle-task"]');
        if (btn) return { label: cleanInline(btn.innerText) || '暂停' };
      }
    }
    return null;
  }

  function pressA() {
    const scope = currentScope();
    if (!scope) return;
    const active = document.activeElement;
    if (!active || !scope.contains(active) || active === scope) {
      focusElement(chooseInitial(scope) || scope);
      return;
    }
    if (active.matches('textarea, input[type="text"], input:not([type])')) {
      haptic('confirm');
      openVkForInput(active.id);
      return;
    }
    if (active.matches('select')) {
      cycleSelect(active, 1);
      return;
    }
    haptic('confirm');
    try { active.click(); } catch (e) { /* ignore */ }
  }

  function pressB() {
    if (GP.vkFlag) { cancelVk(); return; }
    if (GP.helpOpen) { closeHelp(); return; }
    haptic('light');
    const active = document.activeElement;
    if (!state.modal && active && active.matches && active.matches('input, select') && active.closest && active.closest('#main')) {
      active.blur();
      ensureFocusInScope(true);
      return;
    }
    const topSearchOpen = !!(document.getElementById('top-search') && document.getElementById('top-search').classList.contains('open'));
    if (state.view === 'browse' && !state.modal) rememberCurrentGenrePage();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    if (topSearchOpen) return;
    if (state.view === 'browse' && !state.modal) {
      const storeNav = document.querySelector('.topnav-item[data-nav="store"]');
      if (storeNav) storeNav.click();
    }
  }

  function pressY() {
    if (GP.vkFlag) { cycleVkMode(1); return; }
    if (GP.helpOpen || state.modal) return;
    if (window.__epicOde && typeof window.__epicOde.cycleOnlineRanking === 'function') {
      const label = window.__epicOde.cycleOnlineRanking(1);
      if (!label) return;
      haptic('confirm');
      updateHints();
    }
  }

  function pressX() {
    if (GP.vkFlag) { vkBackspace(); return; }
    if (GP.helpOpen) return;
    if (state.modal) return;
    const active = document.activeElement;
    if (active && active.closest) {
      if (state.view === 'favorites') {
        const favRow = active.closest('.fav-row');
        if (favRow) {
          const removeBtn = favRow.querySelector('[data-action="toggle-favorite"]');
          if (removeBtn) { haptic('confirm'); removeBtn.click(); }
          return;
        }
      }
      const card = active.closest('[data-game-card]');
      if (card) {
        const quick = card.querySelector('.game-quick');
        if (quick) { haptic('confirm'); quick.click(); }
        return;
      }
      const lib = active.closest('[data-library-card]');
      if (lib) {
        const play = lib.querySelector('.lib-play');
        if (play) { haptic('confirm'); play.click(); }
        return;
      }
    }
    if (state.view === 'library' && active && active.closest && active.closest('#hero')) {
      const heroPrimary = document.querySelector('#hero .hero-actions .btn-primary');
      if (heroPrimary && !heroPrimary.disabled) { haptic('confirm'); heroPrimary.click(); }
      return;
    }
    if (state.view === 'detail') {
      const primary = document.querySelector('.detail-actions .btn-primary');
      if (primary && !primary.disabled) { haptic('confirm'); primary.click(); }
      return;
    }
    if (state.view === 'downloads') {
      const activeCard = document.querySelector('.active-download-card');
      if (activeCard) {
        const btn = activeCard.querySelector('[data-action="toggle-task"]');
        if (btn) { haptic('confirm'); btn.click(); }
      }
    }
  }

  function pressStart() {
    if (GP.vkFlag) { commitVk(); return; }
    if (GP.helpOpen) { closeHelp(); return; }
    if (state.modal) return;
    const btn = document.querySelector('.topbar [data-action="open-settings"]');
    if (btn) { haptic('confirm'); btn.click(); }
  }

  function pressView() {
    if (GP.vkFlag) return;
    if (GP.helpOpen) { closeHelp(); return; }
    if (window.__epicOde && typeof window.__epicOde.toggleFullScreen === 'function') {
      if (window.__epicOde.toggleFullScreen()) haptic('light');
      updateHints();
    }
  }

  function cycleTabs(dir) {
    if (GP.vkFlag) { cycleVkMode(dir); return; }
    if (GP.helpOpen) return;
    if (state.modal) {
      if (state.modal.type === 'install') {
        const select = document.getElementById('install-pkg-select');
        if (select) cycleSelect(select, dir);
      } else if (state.modal.type === 'lightbox') {
        if (window.__epicOde && typeof window.__epicOde.cycleLightbox === 'function') {
          haptic('light');
          window.__epicOde.cycleLightbox(dir);
        }
      }
      return;
    }
    const order = ['store', 'library', 'downloads', 'favorites'];
    let current = state.view;
    if (state.view === 'browse') current = 'store';
    if (state.view === 'detail') {
      const origin = state.detail && state.detail.origin;
      current = origin === 'library' ? 'library' : (origin === 'favorites' ? 'favorites' : 'store');
    }
    let index = order.indexOf(current);
    if (index < 0) index = 0;
    const next = order[(index + dir + order.length) % order.length];
    const btn = document.querySelector('[data-action="nav"][data-nav="' + next + '"]');
    if (btn) { haptic('confirm'); btn.click(); }
  }

  function cycleSelect(select, dir) {
    if (!select || !select.options || !select.options.length) return;
    const len = select.options.length;
    const next = (select.selectedIndex + dir + len) % len;
    select.selectedIndex = next;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    haptic('light');
  }

  function syncToggleAria(e) {
    const input = e.target;
    if (!input || !input.matches || !input.matches('.toggle-row input[type="checkbox"]')) return;
    const label = input.closest('.toggle-row');
    if (label) label.setAttribute('aria-checked', input.checked ? 'true' : 'false');
  }

  /* ---------- controller help overlay ---------- */
  function mapRow(keys, title, desc) {
    return '<div class="gp-map-row"><div class="gp-map-keys">' + keys.map(glyphHtml).join('') + '</div><div><b>' + esc(title) + '</b><span class="desc">' + esc(desc) + '</span></div></div>';
  }

  function helpMarkup() {
    const status = getStatus();
    const title = status.connected ? shortPadName(status.id) : '未连接手柄';
    const sub = status.connected ? ('已连接 · ' + (status.mapping === 'standard' ? '标准映射 / XInput' : (status.mapping || '通用映射'))) : '连接 Xbox 或类 Xbox 手柄后会自动启用';
    const rows = [
      mapRow([{ text: '✥', cls: 'gp-pill' }, { text: '左摇杆', cls: 'gp-pill' }], '移动焦点', '在按钮、卡片和键盘按键之间移动'),
      mapRow([{ text: 'A', cls: 'a' }], '确认 / 选择', '操作当前焦点；在输入框上呼出手柄键盘'),
      mapRow([{ text: 'B', cls: 'b' }], '返回 / 取消', '关闭弹窗、返回上一页；键盘打开时取消输入'),
      mapRow([{ text: 'X', cls: 'x' }], '快捷操作', '卡片快捷安装或启动；任务暂停 / 继续；键盘退格'),
      mapRow([{ text: 'Y', cls: 'y' }], '切换热度筛选', '商城与类型页在「最新 / 周热度 / 全部热度」之间循环；键盘打开时仍用于切换字符页'),
      mapRow([{ text: 'LB', cls: 'gp-pill' }, { text: 'RB', cls: 'gp-pill' }], '切换类型 / 封面', '商城与类型页切换游戏类型页面；本地库切换封面大图游戏；游戏详情页切换媒体（视频聚焦播放、图片聚焦查看大图）；其他页面按住整页滚动'),
      mapRow([{ text: 'LT', cls: 'gp-pill' }, { text: 'RT', cls: 'gp-pill' }], '切换页面', '商城 · 库 · 下载 · 收藏；安装弹窗内切换版本；键盘切页'),
      mapRow([{ text: '右摇杆', cls: 'gp-pill' }], '连续滚动', '上下滚动页面、详情或弹窗内容'),
      mapRow([{ text: '≡', cls: 'gp-pill' }], '菜单 / 设置', '打开设置与连接状态；键盘中为完成输入'),
      mapRow([{ text: '⧉', cls: 'gp-pill' }], '全屏 / 窗口', '切换无边框全屏模式与原来的窗口模式；本说明可在设置页中打开')
    ].join('');
    return '<div class="gp-layer" id="gp-help-layer" data-gp-overlay="help"><div class="gp-modal gp-help-modal" role="dialog" aria-modal="true" aria-label="手柄控制说明">' +
      '<div class="gp-modal-head"><div><div class="eyebrow">XBOX-STYLE GAMEPAD · CONTROLLER GUIDE</div><h2>手柄控制</h2>' +
        '<div class="gp-head-status"><i class="dot ' + (status.connected ? '' : 'muted') + '"></i>' + esc(status.connected ? '手柄已连接' : '等待手柄连接') + '</div></div>' +
        '<button type="button" class="gp-help-close" id="gp-help-close" data-gp-help-close="1" title="关闭说明">' + icon('close', 19) + '</button></div>' +
      '<div class="gp-help-body">' +
        '<div class="gp-help-figure">' + controllerSvg() +
          '<div class="gp-help-caption"><b>' + esc(title) + '</b>' + esc(sub) + '</div></div>' +
        '<div class="gp-map-grid">' + rows + '</div>' +
      '</div>' +
      '<div class="gp-help-tip"><b>启动页：</b>有本地游戏时进入本地库并聚焦最近游玩；没有本地游戏时进入商城「全部游戏」页。<b>本说明：</b>按 Start 打开设置，点击「手柄说明」即可随时查看。搜索可聚焦顶栏放大镜后按 A 打开键盘；键盘内 Y 与 LT / RT 仍可切换字符页。</div>' +
      '<div class="gp-help-foot"><span>支持标准映射（Xbox / XInput）手柄 · 左摇杆死区 0.55 · 方向首次 360ms / 连发 125ms</span>' +
        '<button type="button" class="btn btn-secondary btn-small" data-gp-help-close="1">关闭 (B)</button></div>' +
    '</div></div>';
  }

  function openHelp() {
    if (!GP.ready || GP.vkFlag) return;
    if (GP.helpOpen) return;
    const active = document.activeElement;
    GP.helpReturn = {
      el: active && active !== document.body ? active : null,
      key: active && active.getAttribute ? active.getAttribute('data-gp-key') : ''
    };
    GP.helpOpen = true;
    const root = document.getElementById('gp-overlay-root');
    if (root) root.insertAdjacentHTML('beforeend', helpMarkup());
    const scope = document.querySelector('#gp-help-layer .gp-modal');
    if (scope) {
      enhanceScope(scope);
      assignKeys(scope);
      if (GP.inputMode === 'gamepad') focusElement(chooseInitial(scope) || scope);
    }
    updateHints();
  }

  function removeHelpLayer() {
    const layer = document.getElementById('gp-help-layer');
    if (layer) layer.remove();
    GP.helpOpen = false;
  }

  function closeHelp() {
    if (!GP.helpOpen) return;
    const saved = GP.helpReturn;
    GP.helpReturn = null;
    removeHelpLayer();
    if (GP.inputMode === 'gamepad') {
      const scope = currentScope();
      let target = null;
      if (scope) {
        enhanceScope(scope);
        assignKeys(scope);
        if (saved && saved.key) target = findByKey(scope, saved.key);
        if (!target) target = chooseInitial(scope) || scope;
        focusElement(target);
      }
    } else if (saved && saved.el && saved.el.isConnected && isVisible(saved.el)) {
      try { saved.el.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    updateHints();
  }

  function toggleHelp() {
    if (GP.helpOpen) closeHelp(); else openHelp();
  }

  /* ---------- on-screen keyboard ---------- */
  function isSearchTarget(targetId) {
    return targetId === 'global-search' || targetId === 'library-search';
  }

  function vkTargetLabel(targetId) {
    if (targetId === 'global-search') return state.view === 'library' ? '筛选本地游戏库' : '搜索 ODE PC 游戏专区';
    if (targetId === 'library-search') return '筛选本地游戏库';
    if (targetId === 'install-path-input') return '修改游戏安装位置';
    if (targetId === 'settings-install-path') return '修改默认安装目录';
    if (targetId === 'settings-download-path') return '修改默认下载缓存目录';
    return '输入文字';
  }

  function vkSuggestions(targetId) {
    const out = [];
    const add = function (value) {
      const v = String(value == null ? '' : value).trim();
      if (!v || v.length > 180) return;
      if (out.indexOf(v) >= 0) return;
      out.push(v);
    };
    const prefs = state.prefs || {};
    if (isSearchTarget(targetId)) {
      (state.searchHistory || []).slice(0, 4).forEach(add);
      if (targetId === 'global-search' && state.view !== 'library') ['艾尔登法环', '黑神话', 'GTA', '双人成行', 'REANIMAL'].forEach(add);
      if (targetId === 'global-search' && state.view === 'library' && typeof orderedLibraryItems === 'function') {
        orderedLibraryItems().slice(0, 4).forEach(function (item) { add(titleParts(item.title).main); });
      }
      return out.slice(0, 7);
    }
    if (targetId === 'install-path-input') {
      add(prefs.installPath); add('E:\\EpicGames'); add('E:\\Games');
      if (state.modal && state.modal.type === 'install') add(state.modal.installPath);
    } else if (targetId === 'settings-install-path') {
      add(prefs.installPath); add('E:\\EpicGames'); add('E:\\Games');
    } else if (targetId === 'settings-download-path') {
      add(prefs.downloadPath); add('E:\\Games'); add('E:\\EpicGames');
    }
    return out.slice(0, 4);
  }

  function renderVkMarkup() {
    const vk = GP.vk;
    if (!vk) return '';
    const layout = VK_LAYOUTS[vk.mode] || VK_LAYOUTS.abc;
    const suggestions = vk.suggestions || [];
    let grid = '';
    layout.rows.forEach(function (row) {
      let rowHtml = '';
      row.forEach(function (key) {
        if (typeof key === 'string') {
          rowHtml += '<button type="button" class="vk-key gp-vk-key" data-vk-key="' + esc(key) + '" data-gp-key="vk:key:' + esc(vk.mode + ':' + key) + '" data-gp-static-key="1">' + esc(key) + '</button>';
        } else {
          const span = key.span || 1;
          rowHtml += '<button type="button" class="vk-key ' + (key.cls || '') + (span > 1 ? ' span-' + span : '') + '" data-vk-action="' + esc(key.action) + '" data-gp-key="vk:key:' + esc(vk.mode + ':' + key.action) + '" data-gp-static-key="1">' + esc(key.label) + '</button>';
        }
      });
      grid += '<div class="vk-row">' + rowHtml + '</div>';
    });
    const suggestHtml = suggestions.length ? '<div class="vk-suggestions"><span class="vk-suggestions-label">快捷输入</span>' + suggestions.map(function (value, index) {
      return '<button type="button" class="vk-suggestion" data-vk-suggestion="' + esc(value) + '" data-gp-key="vk:sug:' + index + '" data-gp-static-key="1" title="' + esc(value) + '">' + esc(value) + '</button>';
    }).join('') + '</div>' : '';
    const tabs = MODE_ORDER.map(function (mode) {
      return '<button type="button" class="vk-mode-tab' + (mode === vk.mode ? ' active' : '') + '" data-vk-mode="' + mode + '" data-gp-skip="1">' + esc(VK_LAYOUTS[mode].label) + '</button>';
    }).join('');
    const valueHtml = vk.value ? esc(vk.value) : '<span class="vk-placeholder">' + esc(vk.placeholder || '') + '</span>';
    return '<div class="gp-layer" id="gp-vk-layer" data-gp-overlay="vk"><div class="gp-modal gp-vk-modal" role="dialog" aria-modal="true" aria-label="手柄键盘">' +
      '<div class="gp-modal-head"><div><div class="eyebrow">ON-SCREEN KEYBOARD · A / B / X / Y</div><h2>手柄键盘</h2>' +
        '<div class="gp-head-status"><i class="dot"></i>' + esc(vkTargetLabel(vk.targetId)) + '</div></div>' +
        '<span class="online-pill">' + esc(vk.value ? vk.value.length + ' 个字符' : '等待输入') + '</span></div>' +
      '<div class="vk-display" id="vk-display"><span class="vk-value">' + valueHtml + '</span><span class="vk-caret"></span></div>' +
      '<div class="vk-toolbar"><div class="vk-modes">' + tabs + '</div><div class="vk-toolbar-note"><b>Y</b> 或 <b>LT / RT</b> 切换键盘页 · <b>Start</b> 完成</div></div>' +
      suggestHtml +
      '<div class="vk-keys">' + grid + '</div>' +
      '<div class="vk-actions">' +
        '<button type="button" class="vk-action" data-vk-action="backspace" data-gp-key="vk:btn:backspace" data-gp-static-key="1">退格 (X)</button>' +
        '<button type="button" class="vk-action danger" data-vk-action="clear" data-gp-key="vk:btn:clear" data-gp-static-key="1">清空</button>' +
        '<button type="button" class="vk-action" data-vk-action="cancel" data-gp-key="vk:btn:cancel" data-gp-static-key="1">取消 (B)</button>' +
        '<button type="button" class="vk-action primary" data-vk-action="done" data-gp-key="vk:btn:done" data-gp-static-key="1">完成 (Start)</button>' +
      '</div>' +
    '</div></div>';
  }

  function renderVk(focusMode) {
    if (!GP.vk) return;
    const root = document.getElementById('gp-overlay-root');
    if (!root) return;
    const existing = document.getElementById('gp-vk-layer');
    if (existing) existing.remove();
    root.insertAdjacentHTML('beforeend', renderVkMarkup());
    const scope = document.querySelector('#gp-vk-layer .gp-modal');
    if (scope) {
      enhanceScope(scope);
      assignKeys(scope);
      if (GP.inputMode === 'gamepad') {
        let target;
        if (focusMode === 'lastAction' && GP.vk.lastActionKey) target = scope.querySelector('[data-gp-key="' + GP.vk.lastActionKey.replace(/"/g, '') + '"]');
        if (!target) target = scope.querySelector('.vk-key') || scope.querySelector('[data-gp-key]') || scope;
        focusElement(target);
      }
    }
    updateHints();
  }

  function updateVkDisplay() {
    if (!GP.vk) return;
    const display = document.getElementById('vk-display');
    const valueNode = display && display.querySelector('.vk-value');
    if (valueNode) {
      if (GP.vk.value) valueNode.textContent = GP.vk.value;
      else {
        valueNode.innerHTML = '<span class="vk-placeholder">' + esc(GP.vk.placeholder || '') + '</span>';
      }
    }
    if (display) display.scrollLeft = display.scrollWidth;
  }

  function vkMaxLen() { return GP.vk && isSearchTarget(GP.vk.targetId) ? 160 : 260; }

  function vkInsert(text) {
    if (!GP.vk) return;
    const max = vkMaxLen();
    if (GP.vk.value.length >= max) { haptic('error'); return; }
    GP.vk.value = (GP.vk.value + text).slice(0, max);
    updateVkDisplay();
    haptic('light');
  }

  function vkBackspace() {
    if (!GP.vk || !GP.vk.value) return;
    GP.vk.value = GP.vk.value.slice(0, -1);
    updateVkDisplay();
    haptic('light');
  }

  function vkClear() {
    if (!GP.vk) return;
    GP.vk.value = '';
    updateVkDisplay();
    haptic('light');
  }

  function cycleVkMode(dir) {
    if (!GP.vk) return;
    const current = MODE_ORDER.indexOf(GP.vk.mode);
    GP.vk.mode = MODE_ORDER[(current + dir + MODE_ORDER.length) % MODE_ORDER.length];
    GP.vk.lastActionKey = '';
    renderVk();
  }

  function openVkForInput(targetId) {
    if (GP.vkFlag || GP.helpOpen) return;
    const input = document.getElementById(targetId);
    if (!input) return;
    const scope = currentScope();
    const active = document.activeElement;
    const search = isSearchTarget(targetId);
    const suggestions = vkSuggestions(targetId);
    GP.vk = {
      targetId: targetId,
      value: String(input.value || ''),
      mode: 'abc',
      placeholder: search ? (state.view === 'library' ? '输入关键词筛选本地库…' : '输入英文名称或选择快捷搜索词…') : '输入完整路径，例如 E:\\EpicGames',
      suggestions: suggestions,
      maxLen: search ? 160 : 260,
      returnKey: active && active.getAttribute ? active.getAttribute('data-gp-key') : '',
      fromModal: !!state.modal,
      lastActionKey: ''
    };
    GP.vkFlag = true;
    renderVk();
  }

  function closeVkInternal() {
    const layer = document.getElementById('gp-vk-layer');
    if (layer) layer.remove();
    if (GP.vk) GP.vkFlag = false;
    GP.vk = null;
    updateHints();
  }

  function restoreOverlayFocus(key) {
    if (GP.inputMode !== 'gamepad') return;
    const scope = currentScope();
    if (!scope) return;
    enhanceScope(scope);
    assignKeys(scope);
    let target = key ? findByKey(scope, key) : null;
    if (!target) target = chooseInitial(scope) || scope;
    focusElement(target);
  }

  function cancelVk() {
    if (!GP.vk) return;
    const returnKey = GP.vk.returnKey;
    closeVkInternal();
    haptic('light');
    restoreOverlayFocus(returnKey);
  }

  function commitVk() {
    if (!GP.vk) return;
    const vk = GP.vk;
    const targetId = vk.targetId;
    const value = vk.value;
    closeVkInternal();
    haptic('confirm');
    const target = document.getElementById(targetId);
    if (target) {
      target.value = value;
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (isSearchTarget(targetId)) {
      const gs = document.getElementById('global-search');
      if (gs && targetId !== 'global-search') {
        gs.value = value;
        gs.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const form = document.getElementById('global-search-form');
      if (state.view === 'library') {
        if (form) form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      } else if (form) {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
      setTimeout(function () {
        if (!GP.vkFlag && !GP.helpOpen && !state.modal && GP.inputMode === 'gamepad') ensureFocusInScope(false);
      }, 40);
    } else if (target && target.isConnected) {
      if (GP.inputMode === 'gamepad') focusElement(target);
      else { try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    } else {
      restoreOverlayFocus(vk.returnKey);
    }
  }

  /* ---------- hint bar ---------- */
  function hintsForContext() {
    const A = { text: 'A', cls: 'a' }, B = { text: 'B', cls: 'b' }, X = { text: 'X', cls: 'x' }, Y = { text: 'Y', cls: 'y' };
    const LB = { text: 'LB', cls: 'gp-pill' }, RB = { text: 'RB', cls: 'gp-pill' };
    const LT = { text: 'LT', cls: 'gp-pill' }, RT = { text: 'RT', cls: 'gp-pill' };
    const START = { text: '≡', cls: 'gp-pill' }, VIEW = { text: '⧉', cls: 'gp-pill' };
    const fullLabel = state.windowFullScreen ? '窗口' : '全屏';
    if (GP.vkFlag) {
      return [
        [A, '输入'], [X, '退格'], [Y, '切换键盘'], [LT, RT, '切换页'], [START, '完成'], [B, '取消']
      ];
    }
    if (GP.helpOpen) return [[A, '关闭'], [B, '关闭']];
    if (state.modal) {
      const modal = state.modal;
      if (modal.type === 'install') {
        const active = document.activeElement;
        const onSelect = active && active.id === 'install-pkg-select';
        return [[A, onSelect ? '切换版本' : '确认'], [LT, RT, '切换版本'], [B, '取消'], [VIEW, fullLabel]];
      }
      if (modal.type === 'settings') return [[A, '编辑 / 切换'], [B, '关闭'], [VIEW, fullLabel]];
      if (modal.type === 'lightbox') {
        const many = Array.isArray(modal.images) && modal.images.length > 1;
        return many ? [[LT, RT, '切换图片'], [A, '选择'], [B, '关闭']] : [[A, '关闭'], [B, '关闭']];
      }
      return [[A, '确认'], [B, '取消']];
    }
    const quick = quickActionInfo();
    const view = state.view;
    const focused = document.activeElement;
    const onCard = !!(focused && focused.closest && focused.closest('[data-game-card]'));
    const onLibCard = !!(focused && focused.closest && focused.closest('[data-library-card]'));
    const onGenre = !!(focused && focused.closest && focused.closest('.genre-tile'));
    const onChip = !!(focused && focused.closest && focused.closest('.cat-chip'));
    if (view === 'store') {
      const items = [];
      items.push([A, onCard ? '详情' : (onGenre ? '筛选' : '选择')]);
      if (quick) items.push([X, quick.label]);
      items.push([Y, '热度']);
      items.push([LT, RT, '切换']);
      items.push([LB, RB, '切换类型']);
      items.push([START, '设置']);
      items.push([VIEW, fullLabel]);
      return items;
    }
    if (view === 'browse') {
      const items = [[A, (onChip || onGenre) ? '筛选' : (onCard ? '详情' : '选择')]];
      if (quick) items.push([X, quick.label]);
      items.push([B, '返回'], [Y, '热度'], [LT, RT, '切换'], [LB, RB, '切换类型'], [VIEW, fullLabel]);
      return items;
    }
    if (view === 'library') {
      const main = document.getElementById('main');
      const top = !main || main.scrollTop < 80;
      const onHero = !!(focused && focused.closest && focused.closest('#hero'));
      const heroAction = focused && focused.getAttribute ? focused.getAttribute('data-action') : '';
      const aLabel = onHero ? (heroAction === 'launch-local' ? '启动' : (heroAction === 'open-local-detail' ? '详情' : '选择')) : (onLibCard ? '详情' : '选择');
      const items = [[A, aLabel]];
      if (quick && !(onHero && heroAction === 'launch-local' && quick.label === '启动')) items.push([X, quick.label]);
      items.push([LT, RT, '切换']);
      if (state.library.items.length > 1) items.push([LB, RB, '切换封面']);
      else items.push([LB, RB, '翻页']);
      items.push([START, '设置'], [VIEW, fullLabel]);
      return items;
    }
    if (view === 'downloads') {
      const items = [[A, '选择']];
      if (quick) items.push([X, quick.label]);
      items.push([LT, RT, '切换'], [START, '设置'], [VIEW, fullLabel]);
      return items;
    }
    if (view === 'favorites') {
      const onFavRow = !!(focused && focused.closest && focused.closest('.fav-row'));
      const onFavRemove = !!(onFavRow && focused.getAttribute && focused.getAttribute('data-action') === 'toggle-favorite');
      const items = [[A, onFavRemove ? '取消收藏' : '查看详情']];
      if (onFavRow && !onFavRemove) items.push([X, '取消收藏']);
      items.push([LT, RT, '切换'], [START, '设置'], [VIEW, fullLabel]);
      return items;
    }
    if (view === 'detail') {
      const playFocused = !!(focused && focused.classList && focused.classList.contains('video-play-btn'));
      const imageFocused = !!(focused && focused.classList && focused.classList.contains('detail-media-image'));
      const items = [[A, playFocused ? '播放' : (imageFocused ? '查看大图' : '选择')]];
      if (quick) items.push([X, quick.label]);
      items.push([B, '返回'], [LT, RT, '切换'], [VIEW, fullLabel]);
      if (document.querySelectorAll('.detail-media-thumb').length > 1) {
        items.splice(items.length - 1, 0, [LB, RB, '切换媒体']);
      }
      return items;
    }
    return [[A, '选择'], [B, '返回'], [VIEW, fullLabel]];
  }

  function updateHints() {
    const bar = document.getElementById('gp-hintbar');
    if (!bar) return;
    const show = GP.ready && GP.connected && GP.inputMode === 'gamepad' && !GP.suspended;
    if (!show) { bar.hidden = true; bar.innerHTML = ''; return; }
    const items = hintsForContext();
    let html = '';
    items.forEach(function (item) {
      const label = item[item.length - 1];
      const keys = item.slice(0, -1);
      html += '<span class="gp-hint">' + keys.map(glyphHtml).join('') + '<span>' + esc(label) + '</span></span>';
    });
    bar.innerHTML = html;
    bar.hidden = false;
  }

  function updateStatusButton() {
    const btn = document.getElementById('gp-status-btn');
    if (!btn) return;
    btn.classList.toggle('connected', GP.connected);
    btn.classList.toggle('controller-mode', GP.connected && GP.inputMode === 'gamepad' && !GP.suspended);
    const label = btn.querySelector('.gp-status-label');
    if (label) label.textContent = GP.connected ? (GP.suspended && GP.suspendReason === 'game' ? '已暂停' : '已连接') : '手柄';
    btn.title = GP.suspended && GP.suspendReason === 'game'
      ? '手柄输入已暂停：正在运行本地游戏，退出游戏并回到本窗口后恢复'
      : (GP.connected
        ? shortPadName(GP.padId) + ' · 点击查看手柄按键与虚拟键盘说明'
        : '手柄未连接 · 点击查看 Xbox 布局与虚拟键盘说明');
  }

  function getStatus() {
    return {
      connected: GP.connected,
      inputMode: GP.inputMode,
      id: GP.padId,
      name: GP.connected ? shortPadName(GP.padId) : '',
      mapping: GP.padMapping,
      suspended: GP.suspended,
      suspendReason: GP.suspendReason,
      resumeNeedsNeutral: GP.resumeNeedsNeutral,
      gameBusy: gameBusy(),
      windowFocused: windowFocusedNow(),
      hidden: !!document.hidden,
      loopMode: GP.loopMode,
      loopDelay: GP.loopDelay
    };
  }

  /* ---------- polling loop ---------- */
  function processDirections(input, now) {
    let dir = null;
    if (input.dirX || input.dirY) {
      if (input.dirX && input.dirY) {
        const ax = Math.abs(input.lx); const ay = Math.abs(input.ly);
        if (ax || ay) dir = ay >= ax ? (input.dirY > 0 ? 'down' : 'up') : (input.dirX > 0 ? 'right' : 'left');
        else dir = input.dirY > 0 ? 'down' : 'up';
      } else if (input.dirX) dir = input.dirX > 0 ? 'right' : 'left';
      else dir = input.dirY > 0 ? 'down' : 'up';
    }
    if (!dir) { GP.navDir = null; return; }
    if (GP.navDir !== dir) {
      GP.navDir = dir;
      GP.navNextAt = now + 360;
      moveFocus(dir);
    } else if (now >= GP.navNextAt) {
      GP.navNextAt = now + 125;
      moveFocus(dir);
    }
  }

  function processTriggers(input, dt) {
    const main = document.getElementById('main');
    const libraryMode = !GP.vkFlag && !GP.helpOpen && !state.modal && state.view === 'library' && state.library.items.length > 1;
    const storeMode = !GP.vkFlag && !GP.helpOpen && !state.modal && (state.view === 'store' || state.view === 'browse');
    const detailMediaMode = !GP.vkFlag && !GP.helpOpen && !state.modal && state.view === 'detail' && state.detail && state.detail.mode === 'online' && document.querySelectorAll('.detail-media-thumb').length > 1;
    // v1.13 remap: LB/RB now do what LT/RT used to do here (type pages, hero
    // covers, and scrolling other pages); LT/RT switch pages in processButtons.
    const nextEdge = !!input.typeNext && !GP.typeNextHeld;
    const prevEdge = !!input.typePrev && !GP.typePrevHeld;
    if (libraryMode) {
      if (nextEdge) rotateHero(1);
      if (prevEdge) rotateHero(-1);
    } else if (storeMode) {
      if (nextEdge && window.__epicOde && typeof window.__epicOde.cycleStoreGenre === 'function') {
        rememberCurrentGenrePage();
        const target = window.__epicOde.cycleStoreGenre(1);
        if (target) { GP.pendingGenreFocus = String(target); haptic('light'); }
      }
      if (prevEdge && window.__epicOde && typeof window.__epicOde.cycleStoreGenre === 'function') {
        rememberCurrentGenrePage();
        const target = window.__epicOde.cycleStoreGenre(-1);
        if (target) { GP.pendingGenreFocus = String(target); haptic('light'); }
      }
    } else if (detailMediaMode) {
      if (nextEdge && window.__epicOde && typeof window.__epicOde.stepDetailMedia === 'function') {
        if (window.__epicOde.stepDetailMedia(1)) { focusDetailMediaControl(); haptic('light'); }
      }
      if (prevEdge && window.__epicOde && typeof window.__epicOde.stepDetailMedia === 'function') {
        if (window.__epicOde.stepDetailMedia(-1)) { focusDetailMediaControl(); haptic('light'); }
      }
    } else {
      const target = getScrollContainer();
      if (target) {
        const amount = (input.typeNext ? 1 : 0) - (input.typePrev ? 1 : 0);
        if (Math.abs(amount) > 0.02) target.scrollTop += amount * 900 * dt;
      }
    }
    GP.typeNextHeld = !!input.typeNext;
    GP.typePrevHeld = !!input.typePrev;
  }

  function processAnalogScroll(input, dt) {
    const target = getScrollContainer();
    if (!target) return;
    const ry = Math.abs(input.ry) > 0.26 ? input.ry : 0;
    if (!ry) return;
    const mag = Math.min(1, Math.max(0.26, Math.abs(ry)));
    const speed = Math.pow((mag - 0.2) / 0.8, 1.5) * 950;
    target.scrollTop += Math.sign(ry) * speed * dt;
  }

  function processButtons(input) {
    if (readInput(input, 'view')) pressView();
    if (readInput(input, 'start')) pressStart();
    if (readInput(input, 'b')) pressB();
    if (readInput(input, 'y')) pressY();
    if (readInput(input, 'x')) pressX();
    if (readInput(input, 'a')) pressA();
    if (readInput(input, 'pagePrev')) cycleTabs(-1);
    if (readInput(input, 'pageNext')) cycleTabs(1);
  }

  function scheduleLoop() {
    if (!GP.ready || GP.loopScheduled) return;
    GP.loopScheduled = true;
    const lowPower = GP.suspended || document.hidden;
    if (lowPower) {
      // While a game owns the controller or the window is hidden/minimized,
      // polling drops from ~60fps to 2-3Hz: enough to notice focus/game-state
      // changes without burning CPU or touching the controller continuously.
      GP.loopMode = 'timer';
      GP.loopDelay = document.hidden ? 600 : 350;
      GP.loopTimer = window.setTimeout(function () {
        GP.loopScheduled = false; GP.loopTimer = 0;
        loop(performance.now());
      }, GP.loopDelay);
    } else {
      GP.loopMode = 'raf';
      GP.loopDelay = 16;
      GP.loopTimer = window.requestAnimationFrame(function (ts) {
        GP.loopScheduled = false; GP.loopTimer = 0;
        loop(ts);
      });
    }
  }

  function wakeLoop() {
    if (!GP.ready) return;
    if (GP.loopScheduled) {
      if (GP.loopMode === 'timer') window.clearTimeout(GP.loopTimer);
      else window.cancelAnimationFrame(GP.loopTimer);
      GP.loopScheduled = false;
      GP.loopTimer = 0;
    }
    scheduleLoop();
  }

  function loop(now) {
    if (!GP.ready) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - GP.lastTs) / 1000 || 0.016));
    GP.lastTs = now;
    // Never let the controller drive the UI while a launched game owns the pad
    // or while another window has focus. This is the critical guard against
    // game inputs clicking through the hidden game-center window.
    if (refreshSuspension()) {
      scheduleLoop();
      return;
    }
    if (GP.resumeNeedsNeutral) {
      const resumePad = findPad();
      if (!resumePad) {
        syncPad(null);
        scheduleLoop();
        return;
      }
      const resumeInput = readPad(resumePad);
      GP.lastInput = resumeInput;
      syncPad(resumePad);
      // A button still held from gameplay (or pressed while the window was in
      // the background) must be released before it can trigger anything.
      if (!neutralInput(resumeInput)) {
        scheduleLoop();
        return;
      }
      GP.resumeNeedsNeutral = false;
      resetInputTracking();
      GP.lastTs = now;
      scheduleLoop();
      return;
    }
    const pad = findPad();
    if (syncPad(pad)) {
      const input = readPad(pad);
      GP.lastInput = input;
      const activeNow = anyPadActivity(input);
      if (activeNow && GP.inputMode !== 'gamepad') {
        setInputMode('gamepad');
        ensureFocusInScope(false);
      }
      if (GP.inputMode === 'gamepad') {
        const main = document.getElementById('main');
        const heroMode = !GP.vkFlag && !GP.helpOpen && !state.modal && state.view === 'library' && state.library.items.length > 1;
        if (GP.heroMode !== heroMode) { GP.heroMode = heroMode; updateHints(); }
        processDirections(input, now);
        processTriggers(input, dt);
        processAnalogScroll(input, dt);
        processButtons(input);
      }
    }
    scheduleLoop();
  }

  /* ---------- overlay / pointer events ---------- */
  function handleOverlayClick(event) {
    const target = event.target;
    if (!target || !target.closest) return;
    const closeHelpEl = target.closest('[data-gp-help-close]');
    if (closeHelpEl) { closeHelp(); return; }
    const helpLayer = target.closest('#gp-help-layer');
    if (helpLayer && target === helpLayer) { closeHelp(); return; }
    const vkLayer = target.closest('#gp-vk-layer');
    if (vkLayer && target === vkLayer) { cancelVk(); return; }
    const modeBtn = target.closest('[data-vk-mode]');
    if (modeBtn && GP.vk) {
      GP.vk.mode = modeBtn.getAttribute('data-vk-mode');
      GP.vk.lastActionKey = '';
      renderVk();
      return;
    }
    if (!GP.vk) return;
    const suggestion = target.closest('[data-vk-suggestion]');
    if (suggestion) {
      GP.vk.value = suggestion.getAttribute('data-vk-suggestion') || '';
      updateVkDisplay();
      haptic('light');
      return;
    }
    const actionBtn = target.closest('[data-vk-action]');
    if (actionBtn) {
      const action = actionBtn.getAttribute('data-vk-action');
      const active = document.activeElement;
      if (active && active.hasAttribute && active.getAttribute('data-gp-key')) {
        GP.vk.lastActionKey = active.getAttribute('data-gp-key');
      }
      if (action === 'backspace') vkBackspace();
      else if (action === 'space') vkInsert(' ');
      else if (action === 'clear') vkClear();
      else if (action === 'done') commitVk();
      else if (action === 'cancel') cancelVk();
      return;
    }
    const keyBtn = target.closest('[data-vk-key]');
    if (keyBtn) {
      vkInsert(keyBtn.getAttribute('data-vk-key') || '');
    }
  }

  function init() {
    if (GP.ready) return;
    GP.ready = true;
    const app = document.getElementById('app') || document.body;
    const bar = document.createElement('div');
    bar.id = 'gp-hintbar';
    bar.className = 'gp-hintbar';
    bar.hidden = true;
    app.appendChild(bar);
    if (!document.getElementById('gp-overlay-root')) {
      const root = document.createElement('div');
      root.id = 'gp-overlay-root';
      app.appendChild(root);
    }
    document.addEventListener('focusin', function (e) {
      if (GP.inputMode !== 'gamepad') return;
      const scope = currentScope();
      if (!scope || !scope.contains(e.target)) return;
      if (GP.focusedEl && GP.focusedEl !== e.target) GP.focusedEl.classList.remove('gp-focused');
      e.target.classList.add('gp-focused');
      GP.focusedEl = e.target;
      updateHints();
    }, true);
    document.addEventListener('change', syncToggleAria, true);
    document.addEventListener('keydown', function (e) {
      if (e.isTrusted) {
        if (GP.inputMode === 'gamepad') setInputMode('keyboard');
      }
      if (e.key === 'Enter' || e.key === ' ') {
        const active = document.activeElement;
        if (active && active.matches && active.matches('[data-game-card], [data-library-card], .toggle-row')) {
          e.preventDefault();
          try { active.click(); } catch (err) { /* ignore */ }
        }
      }
    });
    window.addEventListener('pointermove', onHumanPointer, { passive: true });
    window.addEventListener('mousedown', onHumanPointer, { passive: true });
    window.addEventListener('wheel', onHumanPointer, { passive: true });
    window.addEventListener('touchstart', onHumanPointer, { passive: true });
    window.addEventListener('gamepadconnected', function (e) { if (e.gamepad) syncPad(e.gamepad); });
    window.addEventListener('gamepaddisconnected', function () { syncPad(findPad()); });
    window.addEventListener('blur', function () { if (GP.ready) { refreshSuspension(); wakeLoop(); } });
    window.addEventListener('focus', function () { if (GP.ready) { refreshSuspension(); wakeLoop(); } });
    document.addEventListener('visibilitychange', function () { if (GP.ready) { refreshSuspension(); wakeLoop(); } });
    try {
      const win = remote.getCurrentWindow();
      if (win && typeof win.on === 'function') {
        win.on('blur', function () { if (GP.ready) { refreshSuspension(); wakeLoop(); } });
        win.on('focus', function () { if (GP.ready) { refreshSuspension(); wakeLoop(); } });
        win.on('minimize', function () { if (GP.ready) { refreshSuspension(); wakeLoop(); } });
        win.on('restore', function () { if (GP.ready) { refreshSuspension(); wakeLoop(); } });
      }
    } catch (e) { /* remote window events are an enhancement; polling still works */ }
    const overlayRoot = document.getElementById('gp-overlay-root');
    if (overlayRoot) overlayRoot.addEventListener('click', handleOverlayClick);
    updateStatusButton();
    GP.lastTs = performance.now();
    scheduleLoop();
  }

  window.addEventListener('ode-epic-ready', function () { setTimeout(init, 0); });
  window.GamepadUI = {
    init: init,
    getStatus: getStatus,
    openHelp: openHelp,
    closeHelp: closeHelp,
    beforeMainRender: beforeMainRender,
    afterMainRender: afterMainRender,
    beforeModalRender: beforeModalRender,
    afterModalRender: afterModalRender,
    afterHeroReplace: afterHeroReplace,
    shouldPauseHeroRotation: shouldPauseHeroRotation,
    refreshSuspension: refreshSuspension,
    rememberBrowsePage: rememberCurrentGenrePage,
    armBrowseRestore: armBrowseRestore
  };
})();
