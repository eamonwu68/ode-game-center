/* ODE 游戏中心 · 本地评分与评价
 * Stored only in the ODE userData directory as epic-ode-reviews.json.
 * Keyed by the same normalized executable path used by PlaytimeTracker, so a
 * review/rating stays attached to the game across download-history refreshes.
 */
(function () {
  'use strict';

  const rvFs = require('fs');
  const rvPath = require('path');
  const FILE_NAME = 'epic-ode-reviews.json';
  const RV = { filePath: '', data: { version: 1, games: {} }, ready: false, lastError: '' };

  function userDataDir() {
    try { if (remote && remote.app) return remote.app.getPath('userData'); } catch (e) { /* ignore */ }
    return rvPath.join(process.env.APPDATA || '', 'ODE 多功能助手');
  }

  function exeKeyOf(obj) {
    if (!obj || !obj.openPath) return '';
    try {
      return rvPath.resolve(String(obj.installpath || ''), String(obj.openPath)).replace(/\//g, '\\').toLowerCase();
    } catch (e) {
      return String(obj.openPath || '').replace(/\//g, '\\').toLowerCase();
    }
  }

  function fallbackKey(task, local) {
    const title = (local && local.title) || (task && (task.title || task.taskname)) || '';
    return 'title:' + String(title).trim().toLowerCase();
  }

  function keyFor(task, local) {
    return exeKeyOf(local || task) || exeKeyOf(task) || fallbackKey(task, local);
  }

  function init() {
    if (RV.filePath) return;
    RV.filePath = rvPath.join(userDataDir(), FILE_NAME);
    try {
      if (rvFs.existsSync(RV.filePath)) {
        const rawText = String(rvFs.readFileSync(RV.filePath, 'utf8')).replace(/^\uFEFF/, '');
        const raw = rawText ? JSON.parse(rawText) : {};
        const games = {};
        if (raw && raw.games && typeof raw.games === 'object') {
          Object.keys(raw.games).forEach(function (key) {
            const e = raw.games[key] || {};
            const rating = Math.max(0, Math.min(5, Math.round(Number(e.rating) || 0)));
            const review = String(e.review == null ? '' : e.review).slice(0, 1000);
            if (rating || review.trim()) {
              games[key] = { key: key, title: String(e.title || '').slice(0, 200), rating: rating, review: review, updatedAt: Number(e.updatedAt) || 0 };
            }
          });
        }
        RV.data = { version: 1, games: games };
      }
    } catch (e) {
      RV.lastError = String(e.message || e);
      RV.data = { version: 1, games: {} };
    }
    RV.ready = true;
  }

  function persist() {
    init();
    try {
      const dir = rvPath.dirname(RV.filePath);
      if (!rvFs.existsSync(dir)) rvFs.mkdirSync(dir, { recursive: true });
      rvFs.writeFileSync(RV.filePath, JSON.stringify({ version: 1, updatedAt: Date.now(), games: RV.data.games }, null, 2), 'utf8');
      return true;
    } catch (e) {
      RV.lastError = String(e.message || e);
      return false;
    }
  }

  function get(key) {
    init();
    const e = key && RV.data.games[key];
    return e ? Object.assign({}, e) : { key: key || '', title: '', rating: 0, review: '', updatedAt: 0 };
  }

  function save(key, patch) {
    init();
    if (!key) return false;
    const prev = RV.data.games[key] || {};
    const p = patch || {};
    const next = {
      key: key,
      title: String((p.title == null ? prev.title : p.title) || '').slice(0, 200),
      rating: Math.max(0, Math.min(5, Math.round(Number(p.rating == null ? prev.rating : p.rating) || 0))),
      review: String(p.review == null ? (prev.review || '') : p.review).trim().slice(0, 1000),
      updatedAt: Date.now()
    };
    if (!next.rating && !next.review) delete RV.data.games[key];
    else RV.data.games[key] = next;
    return persist();
  }

  function moveKey(oldKey, newKey) {
    init();
    if (!oldKey || !newKey || oldKey === newKey) return false;
    const src = RV.data.games[oldKey];
    if (!src) return false;
    const dst = RV.data.games[newKey];
    RV.data.games[newKey] = Object.assign({}, src, { key: newKey });
    if (dst && (Number(dst.updatedAt) || 0) > (Number(src.updatedAt) || 0)) RV.data.games[newKey] = Object.assign({}, dst, { key: newKey });
    delete RV.data.games[oldKey];
    return persist();
  }

  function importData(raw) {
    const games = {};
    const source = raw && raw.games && typeof raw.games === 'object' ? raw.games : {};
    Object.keys(source).forEach(function (key) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return;
      const e = source[key] || {};
      const rating = Math.max(0, Math.min(5, Math.round(Number(e.rating) || 0)));
      const review = String(e.review == null ? '' : e.review).slice(0, 1000);
      if (rating || review.trim()) games[key] = { key: key, title: String(e.title || '').slice(0, 200), rating: rating, review: review, updatedAt: Number(e.updatedAt) || 0 };
    });
    RV.data = { version: 1, games: games };
    RV.ready = true;
    return persist();
  }

  window.ReviewStore = {
    init: init,
    keyFor: keyFor,
    get: get,
    save: save,
    moveKey: moveKey,
    importData: importData,
    all: function () { init(); return Object.assign({}, RV.data.games); },
    filePath: function () { init(); return RV.filePath; },
    debugState: function () { init(); return { ready: RV.ready, filePath: RV.filePath, games: RV.data.games, error: RV.lastError }; }
  };
})();
