/* ODE 游戏中心 · 游玩时间记录
 * Tracks processes launched from the new UI. Persists playtime in ODE's local
 * userData directory (never uploaded). Works for games launched from Store,
 * Library, detail pages and download records because they all share launchLocal().
 */
(function () {
  'use strict';

  const ptFs = require('fs');
  const ptPath = require('path');
  const cp = require('child_process');

  const PT_FILE_NAME = 'epic-ode-playtime.json';
  const POLL_INTERVAL_MS = 900;
  const FOREGROUND_IDLE_POLL_MS = 1100;
  const BACKGROUND_IDLE_POLL_MS = 4000;
  const KNOWN_SCAN_ACTIVE_MS = 2500;
  const KNOWN_SCAN_BACKGROUND_MS = 8000;
  const LAUNCH_CONFIRM_TIMEOUT_MS = 30000;
  const MISS_TOLERANCE = 2;

  const PT = {
    ready: false,
    filePath: '',
    data: { version: 1, games: {}, activeSessions: [] },
    pending: new Map(),
    active: new Map(),
    knownGames: new Map(),
    lastKnownScan: 0,
    lastPollMode: 'idle',
    lastPollDelay: 1100,
    polling: false,
    lastActiveSave: 0,
    onChange: null,
    timer: null,
    lastError: ''
  };

  function userDataDir() {
    try {
      if (remote && remote.app) return remote.app.getPath('userData');
    } catch (e) { /* ignore */ }
    return ptPath.join(process.env.APPDATA || '', 'ODE 多功能助手');
  }

  function exePathOf(item) {
    if (!item) return '';
    if (!item.openPath) return '';
    try {
      return ptPath.resolve(String(item.installpath || ''), String(item.openPath)).replace(/\//g, '\\');
    } catch (e) { return String(item.openPath || ''); }
  }

  function keyForLocal(item) {
    const exe = exePathOf(item);
    return exe ? exe.toLowerCase() : '';
  }

  function entryFor(key) {
    if (!key) return null;
    let entry = PT.data.games[key];
    if (!entry) {
      entry = {
        exeKey: key, title: '', taskName: '', totalSeconds: 0, playCount: 0,
        lastPlayedAt: 0, sessions: []
      };
      PT.data.games[key] = entry;
    }
    return entry;
  }

  function cleanLoadedData(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    const games = data.games && typeof data.games === 'object' ? data.games : {};
    Object.keys(games).forEach(function (key) {
      const e = games[key] || {};
      e.exeKey = key;
      e.title = String(e.title || '');
      e.taskName = String(e.taskName || '');
      e.totalSeconds = Math.max(0, Number(e.totalSeconds) || 0);
      e.playCount = Math.max(0, Number(e.playCount) || 0);
      e.lastPlayedAt = Math.max(0, Number(e.lastPlayedAt) || 0);
      e.sessions = Array.isArray(e.sessions) ? e.sessions.slice(-20) : [];
      games[key] = e;
    });
    return { version: 1, games: games, activeSessions: Array.isArray(data.activeSessions) ? data.activeSessions : [] };
  }

  function load() {
    PT.filePath = ptPath.join(userDataDir(), PT_FILE_NAME);
    let raw = null;
    try {
      if (ptFs.existsSync(PT.filePath)) raw = JSON.parse(ptFs.readFileSync(PT.filePath, 'utf8'));
    } catch (e) {
      PT.lastError = e && e.message ? e.message : String(e);
      raw = null;
    }
    PT.data = cleanLoadedData(raw);
    // Crash recovery: close any sessions left open by a hard shutdown at the last heartbeat.
    if (PT.data.activeSessions.length) {
      PT.data.activeSessions.forEach(function (session) {
        try {
          const startedAt = Number(session.startedAt) || 0;
          const lastHeartbeat = Math.max(startedAt, Number(session.lastHeartbeat) || startedAt);
          if (!session.exeKey || !startedAt) return;
          const entry = entryFor(session.exeKey);
          const seconds = Math.max(0, Math.round((lastHeartbeat - startedAt) / 1000));
          entry.totalSeconds = (Number(entry.totalSeconds) || 0) + seconds;
          entry.playCount = (Number(entry.playCount) || 0) + (startedAt ? 1 : 0);
          entry.lastPlayedAt = Math.max(Number(entry.lastPlayedAt) || 0, startedAt);
          if (session.title) entry.title = session.title;
          if (session.taskName) entry.taskName = session.taskName;
          if (seconds > 0) entry.sessions = (entry.sessions || []).concat([{ startedAt: startedAt, endedAt: lastHeartbeat, seconds: seconds, recovered: true, source: session.source || 'app' }]).slice(-20);
        } catch (e) { /* ignore broken recovery record */ }
      });
      PT.data.activeSessions = [];
      save();
    }
    PT.ready = true;
  }

  function save() {
    if (!PT.filePath) return;
    try {
      const activeSessions = Array.from(PT.active.values()).map(function (s) {
        return {
          id: s.id, exeKey: s.exeKey, exePath: s.exePath, localId: s.localId,
          title: s.title, taskName: s.taskName, startedAt: s.startedAt, lastHeartbeat: s.lastHeartbeat, source: s.source || 'app'
        };
      });
      const payload = { version: 1, games: PT.data.games, activeSessions: activeSessions };
      const tmp = PT.filePath + '.tmp';
      ptFs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      ptFs.renameSync(tmp, PT.filePath);
      PT.lastActiveSave = Date.now();
    } catch (e) {
      PT.lastError = e && e.message ? e.message : String(e);
    }
  }

  function notify(event) {
    if (typeof PT.onChange === 'function') {
      try { PT.onChange(event); } catch (e) { /* UI callback must not break tracking */ }
    }
  }

  function formatDuration(seconds) {
    let sec = Math.max(0, Math.round(Number(seconds) || 0));
    if (sec < 60) return sec + ' 秒';
    const hours = Math.floor(sec / 3600);
    const minutes = Math.floor((sec % 3600) / 60);
    if (hours > 0) return minutes > 0 ? hours + ' 小时 ' + minutes + ' 分钟' : hours + ' 小时';
    return minutes + ' 分钟';
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function formatLastPlayed(ts) {
    const value = Number(ts) || 0;
    if (!value) return '尚未运行';
    const d = new Date(value);
    const now = new Date();
    const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    const hm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (sameDay) return '今天 ' + hm;
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    if (d.getFullYear() === yesterday.getFullYear() && d.getMonth() === yesterday.getMonth() && d.getDate() === yesterday.getDate()) return '昨天 ' + hm;
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function formatExact(ts) {
    const value = Number(ts) || 0;
    if (!value) return '尚未运行';
    const d = new Date(value);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /* Returns a complete snapshot for a localStore item. Live seconds are included while running. */
  function summaryForLocal(item) {
    const key = keyForLocal(item);
    const entry = key ? PT.data.games[key] : null;
    const active = key ? PT.active.get(key) : null;
    const now = Date.now();
    const baseSeconds = entry ? Number(entry.totalSeconds) || 0 : 0;
    if (active) {
      const live = Math.max(0, Math.floor((now - active.startedAt) / 1000));
      return {
        key: key, running: true, totalSeconds: baseSeconds + live, baseSeconds: baseSeconds,
        liveSeconds: live, lastPlayedAt: active.startedAt, playCount: entry ? Number(entry.playCount) || 0 : 0,
        sessionSeconds: live
      };
    }
    return {
      key: key, running: false, totalSeconds: baseSeconds, baseSeconds: baseSeconds, liveSeconds: 0,
      lastPlayedAt: entry ? Number(entry.lastPlayedAt) || 0 : 0,
      playCount: entry ? Number(entry.playCount) || 0 : 0, sessionSeconds: 0
    };
  }

  function isRunningLocal(item) {
    const key = keyForLocal(item);
    return !!(key && PT.active.has(key));
  }

  function runningCount() { return PT.active.size; }
  function busyCount() { return PT.active.size + PT.pending.size; }

  function isBackground() {
    try {
      if (document.hidden) return true;
      const win = remote && remote.getCurrentWindow ? remote.getCurrentWindow() : null;
      if (win && typeof win.isFocused === 'function' && !win.isFocused()) return true;
    } catch (e) { /* fall back to foreground */ }
    return false;
  }

  function setKnownGames(items) {
    PT.knownGames = new Map();
    (items || []).forEach(function (item) {
      const key = keyForLocal(item);
      if (!key) return;
      PT.knownGames.set(key, {
        key: key, exePath: exePathOf(item), localId: String(item.id),
        title: String(item.title || item.taskname || '本地游戏'), taskName: String(item.taskname || '')
      });
    });
    if (PT.ready) scheduleNext(120);
  }

  /* ---------- process polling (PowerShell CIM, exact executable path) ---------- */
  function listProcesses(exePath) {
    return new Promise(function (resolve) {
      if (!exePath) { resolve([]); return; }
      const env = Object.assign({}, process.env, {
        ODE_PT_EXE: exePath,
        ODE_PT_NAME: ptPath.basename(exePath)
      });
      const command = "$target=[IO.Path]::GetFullPath($env:ODE_PT_EXE).ToLowerInvariant(); @(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq $env:ODE_PT_NAME -and $_.ExecutablePath -and [IO.Path]::GetFullPath($_.ExecutablePath).ToLowerInvariant() -eq $target } | ForEach-Object { [pscustomobject]@{ pid=[int]$_.ProcessId; created=[string]$_.CreationDate } }) | ConvertTo-Json -Compress -Depth 3";
      cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
        windowsHide: true, timeout: 9000, env: env, maxBuffer: 1024 * 1024
      }, function (err, stdout) {
        if (err) { resolve(null); return; }
        const text = String(stdout || '').trim();
        if (!text) { resolve([]); return; }
        try {
          const parsed = JSON.parse(text);
          if (!parsed) { resolve([]); return; }
          resolve(Array.isArray(parsed) ? parsed : [parsed]);
        } catch (e) {
          resolve([]);
        }
      });
    });
  }

  function pidAlive(pid) {
    const n = Number(pid);
    if (!n || n <= 0) return false;
    try {
      process.kill(n, 0);
      return true;
    } catch (e) {
      return !!(e && e.code === 'EPERM');
    }
  }

  function listProcessesForTargets(exePaths) {
    return new Promise(function (resolve) {
      const targets = Array.from(new Set((exePaths || []).filter(Boolean).map(function (p) { return String(p).toLowerCase(); })));
      if (!targets.length) { resolve([]); return; }
      const env = Object.assign({}, process.env, { ODE_PT_TARGETS: targets.join('|') });
      const command = "$targets=@($env:ODE_PT_TARGETS -split '\\|'); @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and ($targets -contains ([IO.Path]::GetFullPath($_.ExecutablePath).ToLowerInvariant())) } | ForEach-Object { [pscustomobject]@{ pid=[int]$_.ProcessId; exe=[IO.Path]::GetFullPath($_.ExecutablePath).ToLowerInvariant() } }) | ConvertTo-Json -Compress -Depth 3";
      cp.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
        windowsHide: true, timeout: 9000, env: env, maxBuffer: 4 * 1024 * 1024
      }, function (err, stdout) {
        if (err) { resolve(null); return; }
        const text = String(stdout || '').trim();
        if (!text) { resolve([]); return; }
        try {
          const parsed = JSON.parse(text);
          resolve(Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []));
        } catch (e) { resolve([]); }
      });
    });
  }

  function startExternalSession(known, pids, now, source) {
    if (!known || PT.pending.has(known.key) || PT.active.has(known.key)) return false;
    const entry = entryFor(known.key);
    if (!entry.title) entry.title = known.title || '本地游戏';
    if (!entry.taskName) entry.taskName = known.taskName || '';
    entry.lastPlayedAt = Math.max(Number(entry.lastPlayedAt) || 0, now);
    const session = {
      id: known.key + ':' + now, key: known.key, exeKey: known.key, exePath: known.exePath, localId: known.localId,
      title: known.title || entry.title, taskName: known.taskName || entry.taskName,
      startedAt: now, lastHeartbeat: now, misses: 0, pids: (pids || []).slice(), source: source || 'external'
    };
    PT.active.set(known.key, session);
    notify({ type: 'start', key: known.key, localId: known.localId, title: session.title, startedAt: now, source: session.source });
    return true;
  }

  async function pollOnce() {
    if (PT.polling) return;
    const keys = Array.from(new Set([].concat(Array.from(PT.pending.keys()), Array.from(PT.active.keys()))));
    PT.polling = true;
    try {
      const now = Date.now();
      const checks = [];
      keys.forEach(function (key) {
        const pending = PT.pending.get(key);
        const active = PT.active.get(key);
        if (active) {
          checks.push({ key: key, kind: 'active', active: active });
        } else if (pending) {
          // While launching, probe for the PID with PowerShell; back off between probes.
          if (now < (pending.nextAttempt || 0)) {
            checks.push({ key: key, kind: 'wait', pending: pending });
          } else {
            pending.nextAttempt = now + 1200;
            checks.push({ key: key, kind: 'pending', pending: pending, exePath: pending.exePath });
          }
        }
      });
      const results = await Promise.all(checks.map(function (c) {
        if (c.kind === 'pending') return listProcesses(c.exePath);
        if (c.kind === 'active') return c.active.pids.some(pidAlive) ? [{ pid: c.active.pids[0] }] : [];
        return null;
      }));
      let changed = false;
      for (let i = 0; i < checks.length; i += 1) {
        const c = checks[i]; const procs = results[i];
        if (c.kind === 'wait' || procs === null) continue;
        if (c.kind === 'pending') {
          const pending = c.pending;
          if (procs.length > 0) {
            // Confirmed running: start counting at detection time.
            const entry = entryFor(c.key);
            entry.title = pending.title || entry.title;
            entry.taskName = pending.taskName || entry.taskName;
            const session = {
              id: c.key + ':' + now, key: c.key, exeKey: c.key, exePath: pending.exePath, localId: pending.localId,
              title: pending.title || entry.title, taskName: pending.taskName || '',
              startedAt: now, lastHeartbeat: now, misses: 0, pids: procs.map(function (p) { return p.pid; }), source: 'app'
            };
            entry.lastPlayedAt = Math.max(Number(entry.lastPlayedAt) || 0, now);
            PT.pending.delete(c.key);
            PT.active.set(c.key, session);
            changed = true;
            notify({ type: 'start', key: c.key, localId: pending.localId, title: session.title, startedAt: now, source: 'app' });
          } else if (now - pending.requestedAt > LAUNCH_CONFIRM_TIMEOUT_MS) {
            PT.pending.delete(c.key);
            notify({ type: 'launch-timeout', key: c.key, localId: pending.localId });
          }
        } else if (c.kind === 'active') {
          const active = c.active;
          if (procs.length > 0) {
            active.lastHeartbeat = now;
            active.misses = 0;
          } else {
            active.misses += 1;
            if (active.misses >= MISS_TOLERANCE) {
              const entry = entryFor(c.key);
              const endedAt = Math.min(Date.now(), Math.max(active.startedAt, (active.lastHeartbeat || now) + 700));
              const seconds = Math.max(0, Math.round((endedAt - active.startedAt) / 1000));
              entry.totalSeconds = (Number(entry.totalSeconds) || 0) + seconds;
              entry.playCount = (Number(entry.playCount) || 0) + 1;
              entry.lastPlayedAt = Math.max(Number(entry.lastPlayedAt) || 0, active.startedAt);
              entry.sessions = (entry.sessions || []).concat([{ startedAt: active.startedAt, endedAt: endedAt, seconds: seconds, source: active.source || 'app' }]).slice(-20);
              PT.active.delete(c.key);
              changed = true;
              notify({ type: 'end', key: c.key, localId: active.localId, title: active.title || entry.title, seconds: seconds, totalSeconds: entry.totalSeconds, source: active.source || 'app' });
            }
          }
        }
      }
      // Discover known local games that were started outside the game center
      // (desktop shortcut / Explorer / another launcher). Active and pending
      // sessions above keep their fast 900ms heartbeat; only this discovery
      // scan is throttled while the ODE window is in the background.
      if (PT.knownGames.size) {
        const background = isBackground();
        const scanEvery = background ? KNOWN_SCAN_BACKGROUND_MS : KNOWN_SCAN_ACTIVE_MS;
        if (now - PT.lastKnownScan >= scanEvery) {
          PT.lastKnownScan = now;
          const untracked = Array.from(PT.knownGames.values()).filter(function (g) {
            return !PT.pending.has(g.key) && !PT.active.has(g.key);
          });
          if (untracked.length) {
            const procs = await listProcessesForTargets(untracked.map(function (g) { return g.exePath; }));
            if (Array.isArray(procs) && procs.length) {
              const byExe = new Map();
              procs.forEach(function (p) {
                const exe = String(p && p.exe || '').toLowerCase();
                if (!exe) return;
                if (!byExe.has(exe)) byExe.set(exe, []);
                byExe.get(exe).push(Number(p.pid));
              });
              const startedAt = Date.now();
              untracked.forEach(function (g) {
                const pids = byExe.get(String(g.exePath || '').toLowerCase());
                if (pids && pids.length && startExternalSession(g, pids, startedAt, 'external')) changed = true;
              });
            }
          }
        }
      }
      if (changed || (PT.active.size > 0 && Date.now() - PT.lastActiveSave > 1600)) save();
    } catch (e) {
      PT.lastError = e && e.message ? e.message : String(e);
    } finally {
      PT.polling = false;
    }
  }

  function beginLaunch(item) {
    if (!PT.ready) load();
    const key = keyForLocal(item);
    if (!key) return false;
    if (PT.active.has(key) || PT.pending.has(key)) return false;
    const entry = entryFor(key);
    entry.title = cleanInline(item.title || item.taskname || '本地游戏');
    entry.taskName = cleanInline(item.taskname || '');
    PT.pending.set(key, {
      key: key, exePath: exePathOf(item), localId: String(item.id), title: entry.title,
      taskName: entry.taskName, requestedAt: Date.now(), nextAttempt: Date.now() + 450
    });
    scheduleNext(450);
    return true;
  }

  function finalizeAllNow(reason) {
    if (!PT.ready) return;
    let changed = false;
    const now = Date.now();
    PT.active.forEach(function (active, key) {
      const entry = entryFor(key);
      const endedAt = Math.max(active.startedAt, now);
      const seconds = Math.max(0, Math.round((endedAt - active.startedAt) / 1000));
      entry.totalSeconds = (Number(entry.totalSeconds) || 0) + seconds;
      entry.playCount = (Number(entry.playCount) || 0) + 1;
      entry.lastPlayedAt = Math.max(Number(entry.lastPlayedAt) || 0, active.startedAt);
      entry.sessions = (entry.sessions || []).concat([{ startedAt: active.startedAt, endedAt: endedAt, seconds: seconds, source: active.source || 'app', closedWithApp: reason === 'pagehide' || reason === 'window-close' }]).slice(-20);
      changed = true;
    });
    PT.active.clear();
    PT.pending.clear();
    if (changed) save();
  }

  function nextPollDelay() {
    if (PT.pending.size || PT.active.size) return POLL_INTERVAL_MS;
    return isBackground() ? BACKGROUND_IDLE_POLL_MS : FOREGROUND_IDLE_POLL_MS;
  }

  function scheduleNext(delay) {
    if (!PT.ready) return;
    if (PT.timer) clearTimeout(PT.timer);
    const wait = delay == null ? nextPollDelay() : delay;
    PT.lastPollDelay = wait;
    PT.timer = setTimeout(pollLoop, wait);
  }

  function kickPoll(delay) {
    if (!PT.ready) return;
    scheduleNext(delay == null ? 0 : delay);
  }

  function pollLoop() {
    PT.timer = null;
    if (!PT.ready) return;
    const tracking = PT.pending.size > 0 || PT.active.size > 0;
    PT.lastPollMode = tracking ? 'tracking' : (isBackground() ? 'background-idle' : 'foreground-idle');
    pollOnce().catch(function () {}).finally(function () { if (PT.ready) scheduleNext(); });
  }

  function replaceData(raw) {
    PT.pending.clear();
    PT.active.clear();
    PT.data = cleanLoadedData(raw);
    PT.lastKnownScan = 0;
    save();
    if (PT.ready) kickPoll(80);
    return true;
  }

  function renameKey(oldKey, newKey) {
    if (!oldKey || !newKey || oldKey === newKey) return false;
    const src = PT.data.games[oldKey];
    if (!src) return false;
    const dst = PT.data.games[newKey];
    if (dst) {
      dst.totalSeconds = (Number(dst.totalSeconds) || 0) + (Number(src.totalSeconds) || 0);
      dst.playCount = (Number(dst.playCount) || 0) + (Number(src.playCount) || 0);
      dst.lastPlayedAt = Math.max(Number(dst.lastPlayedAt) || 0, Number(src.lastPlayedAt) || 0);
      dst.sessions = (Array.isArray(dst.sessions) ? dst.sessions : []).concat(Array.isArray(src.sessions) ? src.sessions : []).sort(function (a, b) { return (Number(a.startedAt) || 0) - (Number(b.startedAt) || 0); }).slice(-20);
      if (!dst.title) dst.title = src.title || '';
      if (!dst.taskName) dst.taskName = src.taskName || '';
    } else {
      PT.data.games[newKey] = Object.assign({}, src, { exeKey: newKey });
    }
    delete PT.data.games[oldKey];
    const active = PT.active.get(oldKey);
    if (active) { PT.active.delete(oldKey); active.exeKey = newKey; active.key = newKey; PT.active.set(newKey, active); }
    const pending = PT.pending.get(oldKey);
    if (pending) { PT.pending.delete(oldKey); pending.key = newKey; PT.pending.set(newKey, pending); }
    save();
    return true;
  }

  function init() {
    load();
    if (PT.timer) { clearTimeout(PT.timer); PT.timer = null; }
    // pagehide fires on window close/reload without Chromium's beforeunload prompt semantics.
    window.addEventListener('pagehide', function () { finalizeAllNow('pagehide'); });
    // ODE's own window close path is the most reliable finalization point in Electron 13.
    try {
      const currentWindow = remote && remote.getCurrentWindow ? remote.getCurrentWindow() : null;
      if (currentWindow && typeof currentWindow.on === 'function') {
        currentWindow.on('close', function () { finalizeAllNow('window-close'); });
        currentWindow.on('focus', function () { kickPoll(0); });
        currentWindow.on('blur', function () { scheduleNext(); });
        currentWindow.on('restore', function () { kickPoll(0); });
      }
    } catch (e) { /* fall back to pagehide + heartbeat recovery */ }
    window.addEventListener('focus', function () { kickPoll(0); });
    window.addEventListener('blur', function () { scheduleNext(); });
    document.addEventListener('visibilitychange', function () { kickPoll(0); });
    PT.lastKnownScan = 0;
    scheduleNext(80);
  }

  window.PlaytimeTracker = {
    init: init,
    beginLaunch: beginLaunch,
    setKnownGames: setKnownGames,
    summaryForLocal: summaryForLocal,
    isRunningLocal: isRunningLocal,
    runningCount: runningCount,
    busyCount: busyCount,
    keyForLocal: keyForLocal,
    exePathOf: exePathOf,
    formatDuration: formatDuration,
    formatLastPlayed: formatLastPlayed,
    formatExact: formatExact,
    setChangeHandler: function (fn) { PT.onChange = fn; },
    flush: function () { return pollOnce(); },
    replaceData: replaceData,
    renameKey: renameKey,
    kickPoll: kickPoll,
    debugState: function () { return { ready: PT.ready, filePath: PT.filePath, pending: Array.from(PT.pending.keys()), active: Array.from(PT.active.keys()), activeSessions: Array.from(PT.active.values()).map(function (s) { return { key: s.key, source: s.source || 'app', startedAt: s.startedAt, pids: s.pids }; }), known: Array.from(PT.knownGames.keys()), lastKnownScan: PT.lastKnownScan, lastPollMode: PT.lastPollMode, lastPollDelay: PT.lastPollDelay, nextPollDelay: nextPollDelay(), background: isBackground(), games: PT.data.games, errors: PT.lastError }; }
  };

  init();
})();
