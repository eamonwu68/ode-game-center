/* ODE Game Center updates: GitHub Releases feed (latest.json), opt-in download and a verified installer.
   Runs in the renderer with Node integration (same model as the rest of the shell). */
(function () {
  const fs = require('fs');
  const path = require('path');
  const os = require('os');
  const crypto = require('crypto');
  const cp = require('child_process');
  const http = require('http');
  const https = require('https');
  const NodeURL = require('url').URL;
  const remote = require('electron').remote;

  const APP = window.__ODE_GC_VERSION__ || { version: '0.0.0', build: 0, appName: 'ODE Game Center', updateFeedUrl: '' };
  /* GitHub's API + asset redirect hosts are reachable on networks where the
     plain github.com release page is blocked; keep the static latest.json as a
     fallback for API rate limits or other outages. Both shapes are accepted. */
  const DEFAULT_FEED_URL = 'https://api.github.com/repos/eamonwu68/ode-game-center/releases/latest';
  const FALLBACK_FEED_URL = 'https://github.com/eamonwu68/ode-game-center/releases/latest/download/latest.json';
  const UC = {
    current: APP,
    checking: false,
    status: 'idle',
    manual: false,
    feedUrl: '',
    lastCheckedAt: 0,
    lastError: '',
    available: null,
    feed: null,
    downloaded: 0,
    total: 0
  };
  let installInFlight = false;
  let lastProgressEmit = 0;

  function emit() {
    try {
      window.dispatchEvent(new CustomEvent('ode-gc-update', { detail: getState() }));
    } catch (e) { /* old environments */ }
  }

  function getState() {
    return {
      current: UC.current,
      checking: UC.checking,
      status: UC.status,
      manual: UC.manual,
      feedUrl: UC.feedUrl,
      lastCheckedAt: UC.lastCheckedAt,
      lastError: UC.lastError,
      lastErrorStack: UC.lastErrorStack || '',
      available: UC.available,
      feed: UC.feed,
      downloaded: UC.downloaded,
      total: UC.total
    };
  }

  function readUpdateConfig() {
    const cfg = { feedUrl: String(APP.updateFeedUrl || '').trim() || DEFAULT_FEED_URL, autoCheck: true };
    try {
      const exeDir = path.dirname(remote.app.getPath('exe'));
      const candidates = [path.join(exeDir, 'update-config.json'), path.join(exeDir, '..', 'update-config.json')];
      for (let i = 0; i < candidates.length; i += 1) {
        if (!fs.existsSync(candidates[i])) continue;
        const disk = JSON.parse(fs.readFileSync(candidates[i], 'utf8'));
        if (disk && typeof disk === 'object') {
          if (disk.feedUrl !== undefined) cfg.feedUrl = String(disk.feedUrl || '').trim();
          if (disk.autoCheck !== undefined) cfg.autoCheck = !!disk.autoCheck;
        }
        break;
      }
    } catch (e) { /* fall back to build-time config */ }
    return cfg;
  }

  function statusText() {
    const v = APP.version;
    const a = UC.available;
    switch (UC.status) {
      case 'checking': return '正在检查更新…';
      case 'up-to-date': return '已是最新版本（v' + v + '）';
      case 'disabled': return '未配置在线更新源；可用新版安装包升级。';
      case 'available': return (a && a.kind === 'patch' ? '发现小版本 v' : '发现新版本 v') + (a && a.version) + '（当前 v' + v + '）';
      case 'downloading': {
        const pct = UC.total > 0 ? Math.min(100, Math.round((UC.downloaded / UC.total) * 100)) : 0;
        return '正在下载 v' + (a && a.version) + (pct ? ' · ' + pct + '%' : '…');
      }
      case 'installing': return '正在安装 v' + (a && a.version) + '，应用即将重启…';
      case 'error': return '更新失败：' + (UC.lastError || '未知错误');
      default: return '当前版本 v' + v + ' · 在线检查已就绪';
    }
  }

  function compareVersions(a, b) {
    const pa = String(a || '0').split('-')[0].split('.').map(function (x) { return parseInt(x, 10) || 0; });
    const pb = String(b || '0').split('-')[0].split('.').map(function (x) { return parseInt(x, 10) || 0; });
    const len = Math.max(pa.length, pb.length, 3);
    for (let i = 0; i < len; i += 1) {
      const x = pa[i] || 0; const y = pb[i] || 0;
      if (x > y) return 1;
      if (x < y) return -1;
    }
    return 0;
  }

  /* v2.0.2 notification policy: only minor/major releases are pushed
     proactively by the startup check; patch releases stay silent until the
     user clicks 检查更新. */
  function updateKind(nextVersion) {
    const cur = String(APP.version || '0').split('-')[0].split('.').map(function (x) { return parseInt(x, 10) || 0; });
    const next = String(nextVersion || '0').split('-')[0].split('.').map(function (x) { return parseInt(x, 10) || 0; });
    if ((next[0] || 0) > (cur[0] || 0)) return 'major';
    if ((next[0] || 0) === (cur[0] || 0) && (next[1] || 0) > (cur[1] || 0)) return 'minor';
    return 'patch';
  }

  function fetchBuffer(urlStr, redirects, headers) {
    const left = redirects === undefined ? 5 : redirects;
    const reqHeaders = Object.assign({ 'User-Agent': 'ODE-Game-Center/' + APP.version, 'Cache-Control': 'no-cache' }, headers || {});
    return new Promise(function (resolve, reject) {
      let u;
      try { u = new NodeURL(urlStr); } catch (e) { reject(new Error('更新地址无效')); return; }
      if (u.protocol === 'file:') {
        try {
          const filePath = decodeURIComponent(u.pathname.replace(/^\/([A-Za-z]:)/, '$1'));
          resolve(fs.readFileSync(filePath));
        } catch (e) { reject(e); }
        return;
      }
      if (u.protocol !== 'https:' && u.protocol !== 'http:') { reject(new Error('仅支持 https / http 更新源')); return; }
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.get(u, { headers: reqHeaders }, function (res) {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          if (left <= 0) { reject(new Error('重定向次数过多')); return; }
          let nextUrl; try { nextUrl = new NodeURL(res.headers.location, u).toString(); } catch (e) { reject(e); return; }
          fetchBuffer(nextUrl, left - 1, headers).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) { res.resume(); reject(new Error('更新源返回 HTTP ' + res.statusCode)); return; }
        const chunks = [];
        res.on('data', function (c) { chunks.push(c); });
        res.on('end', function () { resolve(Buffer.concat(chunks)); });
        res.on('error', reject);
      });
      req.setTimeout(20000, function () { req.destroy(new Error('连接更新源超时')); });
      req.on('error', reject);
    });
  }

  function downloadToFile(urlStr, destPath, redirects, onProgress) {
    const left = redirects === undefined ? 5 : redirects;
    return new Promise(function (resolve, reject) {
      let u;
      try { u = new NodeURL(urlStr); } catch (e) { reject(new Error('安装包地址无效')); return; }
      if (u.protocol === 'file:') {
        try {
          fs.copyFileSync(decodeURIComponent(u.pathname.replace(/^\/([A-Za-z]:)/, '$1')), destPath);
          const size = fs.statSync(destPath).size;
          if (onProgress) onProgress(size, size);
          resolve();
        } catch (e) { reject(e); }
        return;
      }
      if (u.protocol !== 'https:' && u.protocol !== 'http:') { reject(new Error('仅支持 https / http 更新源')); return; }
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.get(u, { headers: { 'User-Agent': 'ODE-Game-Center/' + APP.version, 'Accept': 'application/octet-stream' } }, function (res) {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          if (left <= 0) { reject(new Error('重定向次数过多')); return; }
          let nextUrl; try { nextUrl = new NodeURL(res.headers.location, u).toString(); } catch (e) { reject(e); return; }
          downloadToFile(nextUrl, destPath, left - 1, onProgress).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) { res.resume(); reject(new Error('安装包地址返回 HTTP ' + res.statusCode)); return; }
        const total = Number(res.headers['content-length']) || 0;
        let received = 0;
        const out = fs.createWriteStream(destPath);
        res.on('data', function (chunk) {
          received += chunk.length;
          if (onProgress) onProgress(received, total);
        });
        res.pipe(out);
        out.on('finish', function () { out.close(function () { resolve(); }); });
        out.on('error', reject);
        res.on('error', reject);
      });
      req.setTimeout(60000, function () { req.destroy(new Error('下载安装包超时')); });
      req.on('error', reject);
    });
  }

  function sha256File(file) {
    const hash = crypto.createHash('sha256');
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(1024 * 512);
      let n;
      while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.slice(0, n));
    } finally { fs.closeSync(fd); }
    return hash.digest('hex');
  }

  function runInstaller(setupPath) {
    const env = Object.assign({}, process.env);
    delete env.ELECTRON_RUN_AS_NODE;
    env.ODE_GC_RESTART = '1';
    const child = cp.spawn(setupPath, ['/S', '/Upgrade=1'], {
      detached: true, stdio: 'ignore', windowsHide: true, env: env
    });
    child.unref();
    setTimeout(function () {
      let electron = null;
      try { electron = require('electron'); electron.ipcRenderer.send('task', { type: 'closeWin' }); } catch (e) { /* app is already closing */ }
      /* Graceful close can be vetoed (for example by a pending dialog or a
         harness-attached page); never leave the running exe locked while the
         NSIS installer tries to replace it. Ask the app to quit, then hard-exit. */
      setTimeout(function () {
        try { if (electron && electron.remote && electron.remote.app) electron.remote.app.quit(); } catch (e) { /* ignore */ }
        setTimeout(function () {
          try { if (electron && electron.remote && electron.remote.app) electron.remote.app.exit(0); } catch (e) { /* ignore */ }
        }, 700);
      }, 600);
    }, 1400);
  }

  /* Accept both the GitHub Releases API object and our static latest.json, so
     the API remains the default while a configured feed or fallback still works. */
  async function normalizeFeed(rawFeed, feedUrl) {
    if (!rawFeed || typeof rawFeed !== 'object') throw new Error('更新清单无效');
    if (Array.isArray(rawFeed.assets) && rawFeed.tag_name !== undefined) {
      const assets = rawFeed.assets.filter(function (a) { return a && a.name; });
      const setup = assets.find(function (a) { return /^ODEGameCenter-Setup-.*\.exe$/i.test(a.name); }) || assets.find(function (a) { return /\.exe$/i.test(a.name); });
      if (!setup) throw new Error('GitHub Release 中没有找到安装包资产');
      let notes = String(rawFeed.body || '');
      let sha = '';
      if (setup.digest && /^sha256:/i.test(String(setup.digest))) sha = String(setup.digest).slice(7);
      if (!sha || !notes) {
        const meta = assets.find(function (a) { return /^latest\.json$/i.test(a.name); });
        if (meta && meta.url) {
          try {
            const mb = await fetchBuffer(meta.url, 5, { Accept: 'application/octet-stream' });
            const parsed = JSON.parse(mb.toString('utf8').replace(/^\uFEFF/, ''));
            if (!sha && parsed && parsed.sha256) sha = String(parsed.sha256);
            if (!notes && parsed && parsed.notes) notes = String(parsed.notes);
          } catch (e) { /* fall back to validation error when no digest is available */ }
        }
      }
      return {
        version: String(rawFeed.tag_name || '').replace(/^v/i, ''),
        notes: notes,
        setupUrl: setup.url || setup.browser_download_url || '',
        sha256: sha,
        size: Number(setup.size) || 0,
        releasedAt: rawFeed.published_at || rawFeed.created_at || ''
      };
    }
    return {
      version: rawFeed.version,
      notes: rawFeed.notes || '',
      setupUrl: rawFeed.setupUrl,
      sha256: rawFeed.sha256,
      size: Number(rawFeed.size) || 0,
      releasedAt: rawFeed.releasedAt || ''
    };
  }

  /* Check only: fetch the feed and validate it. Downloading/installing is always
     a separate, explicit user action (installAvailable), never a side effect of
     the automatic startup check. */
  async function checkInternal(manual) {
    if (UC.checking || installInFlight) return false;
    const cfg = readUpdateConfig();
    UC.feedUrl = cfg.feedUrl;
    UC.manual = !!manual;
    UC.lastError = '';
    if (!cfg.feedUrl) {
      UC.status = 'disabled';
      emit();
      return false;
    }
    UC.checking = true;
    UC.status = 'checking';
    emit();
    try {
      const candidates = [cfg.feedUrl];
      if (cfg.feedUrl === DEFAULT_FEED_URL) candidates.push(FALLBACK_FEED_URL);
      let rawFeed = null;
      let usedUrl = cfg.feedUrl;
      let lastError = null;
      for (let i = 0; i < candidates.length; i += 1) {
        try {
          const apiLike = /api\.github\.com/i.test(candidates[i]);
          const buf = await fetchBuffer(candidates[i], 5, apiLike ? { Accept: 'application/vnd.github+json' } : {});
          try { rawFeed = JSON.parse(buf.toString('utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new Error('更新清单不是有效的 JSON'); }
          usedUrl = candidates[i];
          break;
        } catch (e) { lastError = e; }
      }
      if (!rawFeed) throw (lastError || new Error('无法读取更新清单'));
      UC.feedUrl = usedUrl;
      UC.feed = rawFeed;
      UC.lastCheckedAt = Date.now();
      const feed = await normalizeFeed(rawFeed, usedUrl);
      if (!feed || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(String(feed.version || ''))) throw new Error('更新清单缺少有效的 version');
      if (compareVersions(feed.version, APP.version) <= 0) {
        UC.status = 'up-to-date';
        UC.available = null;
        return true;
      }
      if (!feed.sha256 || !/^[a-fA-F0-9]{64}$/.test(String(feed.sha256))) throw new Error('更新清单缺少 SHA-256 校验值');
      if (!feed.setupUrl) throw new Error('更新清单缺少 installer 地址');
      let setupUrl;
      try { setupUrl = new NodeURL(String(feed.setupUrl), usedUrl).toString(); } catch (e) { throw new Error('更新清单的 installer 地址无效'); }
      UC.available = { version: feed.version, kind: updateKind(feed.version), notes: feed.notes || '', setupUrl: setupUrl, sha256: String(feed.sha256).toLowerCase(), size: Number(feed.size) || 0, releasedAt: feed.releasedAt || '' };
      UC.downloaded = 0;
      UC.total = Number(feed.size) || 0;
      UC.status = 'available';
      return true;
    } catch (err) {
      UC.lastError = (err && err.message) || String(err);
      UC.lastErrorStack = (err && err.stack) || '';
      UC.status = 'error';
      return false;
    } finally {
      UC.checking = false;
      emit();
    }
  }

  async function installAvailable() {
    if (installInFlight || UC.checking) return false;
    const a = UC.available;
    if (!a || !a.setupUrl) return false;
    installInFlight = true;
    UC.lastError = '';
    UC.downloaded = 0;
    UC.total = a.size || 0;
    UC.status = 'downloading';
    emit();
    const setupPath = path.join(os.tmpdir(), 'ODEGameCenter-Setup-' + a.version + '-' + Date.now() + '.exe');
    try {
      await downloadToFile(a.setupUrl, setupPath, 5, function (received, total) {
        UC.downloaded = received;
        if (total) UC.total = total;
        const now = Date.now();
        if (now - lastProgressEmit > 400) { lastProgressEmit = now; emit(); }
      });
      const st = fs.statSync(setupPath);
      if (a.size && st.size !== a.size) throw new Error('安装包大小不匹配（应为 ' + a.size + ' 字节）');
      const actual = sha256File(setupPath);
      if (actual !== a.sha256) throw new Error('安装包 SHA-256 校验失败');
      UC.status = 'installing';
      a.setupPath = setupPath;
      emit();
      runInstaller(setupPath);
      return true;
    } catch (err) {
      UC.lastError = (err && err.message) || String(err);
      UC.lastErrorStack = (err && err.stack) || '';
      UC.status = 'error';
      try { if (fs.existsSync(setupPath)) fs.unlinkSync(setupPath); } catch (e2) { /* ignore */ }
      emit();
      return false;
    } finally {
      installInFlight = false;
    }
  }

  window.UpdateCenter = {
    getState: getState,
    statusText: statusText,
    compareVersions: compareVersions,
    updateKind: updateKind,
    checkNow: function () { return checkInternal(true); },
    installAvailable: installAvailable,
    autoCheck: function () {
      var cfg = readUpdateConfig();
      UC.feedUrl = cfg.feedUrl;
      if (!cfg.feedUrl || cfg.autoCheck === false) return Promise.resolve(false);
      return checkInternal(false);
    },
    readUpdateConfig: readUpdateConfig,
    defaultFeedUrl: DEFAULT_FEED_URL
  };
})();
