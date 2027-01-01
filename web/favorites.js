/* ODE 游戏中心 · 收藏
 * Stored only in the ODE userData directory as epic-ode-favorites.json.
 * Keyed by the online game id so reordering the store or refreshing the list
 * never loses a favorite. The file stores a small display snapshot (title,
 * cover, genre) so the favorites page does not depend on a store request.
 */
(function () {
  'use strict';

  const fvFs = require('fs');
  const fvPath = require('path');
  const FILE_NAME = 'epic-ode-favorites.json';
  const FV = { filePath: '', data: { version: 1, games: {} }, ready: false, lastError: '' };

  function userDataDir() {
    try { if (remote && remote.app) return remote.app.getPath('userData'); } catch (e) { /* ignore */ }
    return fvPath.join(process.env.APPDATA || '', 'ODE 多功能助手');
  }

  function cleanId(value) {
    const id = String(value == null ? '' : value).trim();
    if (!id || id === '__proto__' || id === 'constructor' || id === 'prototype') return '';
    return id.slice(0, 80);
  }

  function cleanEntry(id, raw) {
    const key = cleanId(id);
    if (!key) return null;
    const e = raw && typeof raw === 'object' ? raw : {};
    const title = String(e.title == null ? '' : e.title).trim().slice(0, 200);
    if (!title) return null;
    return {
      id: key,
      title: title,
      image: String(e.image == null ? '' : e.image).trim().slice(0, 1000),
      category: String(e.category == null ? '' : e.category).trim().slice(0, 120),
      addedAt: Math.max(0, Number(e.addedAt) || 0)
    };
  }

  function readGames(raw) {
    const games = {};
    const source = raw && raw.games && typeof raw.games === 'object' ? raw.games : {};
    Object.keys(source).forEach(function (key) {
      const entry = cleanEntry(key, source[key]);
      if (entry) games[entry.id] = entry;
    });
    return games;
  }

  function init() {
    if (FV.filePath) return;
    FV.filePath = fvPath.join(userDataDir(), FILE_NAME);
    try {
      if (fvFs.existsSync(FV.filePath)) {
        const rawText = String(fvFs.readFileSync(FV.filePath, 'utf8')).replace(/^\uFEFF/, '');
        const raw = rawText ? JSON.parse(rawText) : {};
        FV.data = { version: 1, games: readGames(raw) };
      }
    } catch (e) {
      FV.lastError = String(e.message || e);
      FV.data = { version: 1, games: {} };
    }
    FV.ready = true;
  }

  function persist() {
    init();
    try {
      const dir = fvPath.dirname(FV.filePath);
      if (!fvFs.existsSync(dir)) fvFs.mkdirSync(dir, { recursive: true });
      fvFs.writeFileSync(FV.filePath, JSON.stringify({ version: 1, updatedAt: Date.now(), games: FV.data.games }, null, 2), 'utf8');
      return true;
    } catch (e) {
      FV.lastError = String(e.message || e);
      return false;
    }
  }

  function list() {
    init();
    return Object.keys(FV.data.games).map(function (key) { return Object.assign({}, FV.data.games[key]); })
      .sort(function (a, b) { return (b.addedAt - a.addedAt) || String(a.title).localeCompare(String(b.title), 'zh-Hans-CN'); });
  }

  function has(id) {
    init();
    const key = cleanId(id);
    return !!(key && FV.data.games[key]);
  }

  function add(entry) {
    init();
    const clean = cleanEntry(entry && entry.id, entry);
    if (!clean) return false;
    const prev = FV.data.games[clean.id];
    if (prev && prev.addedAt) clean.addedAt = prev.addedAt;
    else if (!clean.addedAt) clean.addedAt = Date.now();
    FV.data.games[clean.id] = clean;
    return persist();
  }

  function remove(id) {
    init();
    const key = cleanId(id);
    if (!key || !FV.data.games[key]) return false;
    delete FV.data.games[key];
    return persist();
  }

  /* Returns true when the game is now a favorite, false when removed. */
  function toggle(entry) {
    init();
    const clean = cleanEntry(entry && entry.id, entry);
    if (!clean) return false;
    if (FV.data.games[clean.id]) {
      delete FV.data.games[clean.id];
      persist();
      return false;
    }
    if (!clean.addedAt) clean.addedAt = Date.now();
    FV.data.games[clean.id] = clean;
    persist();
    return true;
  }

  function importData(raw) {
    FV.data = { version: 1, games: readGames(raw) };
    FV.ready = true;
    return persist();
  }

  window.FavoriteStore = {
    init: init,
    list: list,
    has: has,
    add: add,
    remove: remove,
    toggle: toggle,
    importData: importData,
    all: function () { init(); return Object.keys(FV.data.games).reduce(function (out, key) { out[key] = Object.assign({}, FV.data.games[key]); return out; }, {}); },
    filePath: function () { init(); return FV.filePath; },
    debugState: function () { init(); return { ready: FV.ready, filePath: FV.filePath, games: FV.data.games, error: FV.lastError }; }
  };
})();
