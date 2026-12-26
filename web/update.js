/* ODE Game Center updates: version metadata, optional HTTPS update feed, verified installer.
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
  const UC = {
    current: APP,
    checking: false,
    status: 'idle',
    manual: false,
    feedUrl: '',
    lastCheckedAt: 0,
    lastError: '',
    available: null,
    feed: null
  };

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
      feed: UC.feed
    };
  }

  function readUpdateConfig() {
    const cfg = { feedUrl: String(APP.updateFeedUrl || '').trim(), autoCheck: true };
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
    switch (UC.status) {
      case 'checking': return '正在检查更新…';
      case 'up-to-date': return '已是最新版本';
      case 'disabled': return '未配置在线更新源；可用新版安装包升级。';
      case 'available': return '发现 v' + (UC.available && UC.available.version);
      case 'downloading': return '正在下载 v' + (UC.available && UC.available.version) + '…';
      case 'installing': return '正在安装 v' + (UC.available && UC.available.version) + '…';
      case 'error': return '更新失败：' + (UC.lastError || '未知错误');
      default: return 'v' + v + (readUpdateConfig().feedUrl ? ' · 已配置更新源' : ' · 未配置在线更新源');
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

  function fetchBuffer(urlStr, redirects) {
    const left = redirects === undefined ? 5 : redirects;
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
      const req = lib.get(u, { headers: { 'User-Agent': 'ODE-Game-Center/' + APP.version, 'Cache-Control': 'no-cache' } }, function (res) {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          if (left <= 0) { reject(new Error('重定向次数过多')); return; }
          let nextUrl; try { nextUrl = new NodeURL(res.headers.location, u).toString(); } catch (e) { reject(e); return; }
          fetchBuffer(nextUrl, left - 1).then(resolve, reject);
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

  function downloadToFile(urlStr, destPath, redirects) {
    const left = redirects === undefined ? 5 : redirects;
    return new Promise(function (resolve, reject) {
      let u;
      try { u = new NodeURL(urlStr); } catch (e) { reject(new Error('安装包地址无效')); return; }
      if (u.protocol === 'file:') {
        try { fs.copyFileSync(decodeURIComponent(u.pathname.replace(/^\/([A-Za-z]:)/, '$1')), destPath); resolve(); } catch (e) { reject(e); }
        return;
      }
      if (u.protocol !== 'https:' && u.protocol !== 'http:') { reject(new Error('仅支持 https / http 更新源')); return; }
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.get(u, { headers: { 'User-Agent': 'ODE-Game-Center/' + APP.version } }, function (res) {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          if (left <= 0) { reject(new Error('重定向次数过多')); return; }
          let nextUrl; try { nextUrl = new NodeURL(res.headers.location, u).toString(); } catch (e) { reject(e); return; }
          downloadToFile(nextUrl, destPath, left - 1).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) { res.resume(); reject(new Error('安装包地址返回 HTTP ' + res.statusCode)); return; }
        const out = fs.createWriteStream(destPath);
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
      try { require('electron').ipcRenderer.send('task', { type: 'closeWin' }); } catch (e) { /* app is already closing */ }
    }, 1400);
  }

  async function checkInternal(manual) {
    if (UC.checking || UC.status === 'installing') return false;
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
      const feedBuf = await fetchBuffer(cfg.feedUrl);
      let feed;
      try { feed = JSON.parse(feedBuf.toString('utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new Error('更新清单不是有效的 JSON'); }
      UC.feed = feed;
      UC.lastCheckedAt = Date.now();
      if (!feed || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(String(feed.version || ''))) throw new Error('更新清单缺少有效的 version');
      if (compareVersions(feed.version, APP.version) <= 0) {
        UC.status = 'up-to-date';
        UC.available = null;
        return true;
      }
      if (!feed.sha256 || !/^[a-fA-F0-9]{64}$/.test(String(feed.sha256))) throw new Error('更新清单缺少 SHA-256 校验值');
      if (!feed.setupUrl) throw new Error('更新清单缺少 installer 地址');
      const setupUrl = new NodeURL(String(feed.setupUrl), cfg.feedUrl).toString();
      UC.available = { version: feed.version, notes: feed.notes || '', setupUrl: setupUrl, sha256: String(feed.sha256).toLowerCase(), size: Number(feed.size) || 0, releasedAt: feed.releasedAt || '' };
      UC.status = 'available';
      emit();
      UC.status = 'downloading';
      emit();
      const setupPath = path.join(os.tmpdir(), 'ODEGameCenter-Setup-' + feed.version + '-' + Date.now() + '.exe');
      try {
        await downloadToFile(setupUrl, setupPath);
        const st = fs.statSync(setupPath);
        if (UC.available.size && st.size !== UC.available.size) throw new Error('安装包大小不匹配（应为 ' + UC.available.size + ' 字节）');
        const actual = sha256File(setupPath);
        if (actual !== UC.available.sha256) throw new Error('安装包 SHA-256 校验失败');
        UC.status = 'installing';
        UC.available.setupPath = setupPath;
        emit();
        runInstaller(setupPath);
        return true;
      } catch (e) {
        try { if (fs.existsSync(setupPath)) fs.unlinkSync(setupPath); } catch (e2) { /* ignore */ }
        throw e;
      }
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

  window.UpdateCenter = {
    getState: getState,
    statusText: statusText,
    compareVersions: compareVersions,
    checkNow: function () { return checkInternal(true); },
    autoCheck: function () { var cfg = readUpdateConfig(); UC.feedUrl = cfg.feedUrl; if (!cfg.feedUrl || cfg.autoCheck === false) return Promise.resolve(false); return checkInternal(false); },
    readUpdateConfig: readUpdateConfig
  };
})();
