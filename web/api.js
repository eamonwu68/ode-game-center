/* ODE 游戏中心 · 数据、图标与纯函数层（Electron 13 / Chromium 91 兼容） */
const nodeFs = require('fs');
const nodePath = require('path');
const nodeHttps = require('https');
const NodeURL = require('url').URL;
const nodeChild = require('child_process');
const nodeCrypto = require('crypto');
const electron = require('electron');
const ipc = electron.ipcRenderer;
const remote = electron.remote;

const ODE_API = 'https://www.uy5.net/wodown/resources/';
const ODE_TOPIC_GAMES = '5';
const ODE_CLIENT_VERSION = '1.7.0';
const EPIC_PREF_KEY = 'epicOde.prefs.v1';
const HTTPS_AGENT = new nodeHttps.Agent({ keepAlive: true, maxSockets: 8 });

const CATEGORY_META = {
  '456': { en: 'CASUAL & PUZZLE', icon: 'puzzle' },
  '523': { en: 'SPORTS & RACING', icon: 'flag' },
  '438': { en: 'ACTION & ADVENTURE', icon: 'sword' },
  '525': { en: 'REAL-TIME STRATEGY', icon: 'castle' },
  '471': { en: 'HORROR & SURVIVAL', icon: 'ghost' },
  '524': { en: 'SHOOTERS', icon: 'target' },
  '515': { en: 'SIMULATION', icon: 'plane' },
  '478': { en: 'MANAGEMENT', icon: 'briefcase' },
  '522': { en: 'STRATEGY', icon: 'chess' },
  '429': { en: 'ROLE-PLAYING', icon: 'user' }
};

const KNOWN_TASK_LABELS = ['已完成', '已暂停', '下载中', '等待中', '安装中', '正在识别', '整理文件', '下载失败', '已取消'];
const ACTIVE_TASK_LABELS = ['下载中', '等待中', '安装中', '正在识别', '整理文件'];
const INSTALL_TASK_LABELS = ['安装中', '正在识别', '整理文件'];

/* ---------- inline icons ---------- */
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
  star: '<path d="m12 3.6 2.6 5.3 5.8.86-4.2 4.1 1 5.8L12 16.9 6.8 19.66l1-5.8-4.2-4.1 5.8-.86L12 3.6Z"/>',
  message: '<path d="M4 5h16v11H9l-5 4V5Z"/><path d="M8 9h8M8 12h5"/>',
  trash: '<path d="M4 7h16M9.5 7V4h5v3M7 7l.9 13h8.2L17 7M10 11v5.5M14 11v5.5"/>',
  store: '<path d="M5 8h14l-1 11H6L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  library: '<rect x="3.5" y="4" width="7" height="7" rx="1.5"/><rect x="13.5" y="4" width="7" height="7" rx="1.5"/><rect x="3.5" y="14" width="7" height="6" rx="1.5"/><rect x="13.5" y="14" width="7" height="6" rx="1.5"/>',
  download: '<path d="M12 3v12m0 0 4.5-4.5M12 15l-4.5-4.5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  play: '<path d="M7 4.8v14.4L20 12 7 4.8Z" fill="currentColor" stroke="none"/>',
  settings: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  minimize: '<path d="M5 12h14"/>',
  maximize: '<rect x="5" y="5" width="14" height="14" rx="1.5"/>',
  restore: '<rect x="8" y="4" width="12" height="12" rx="1.5"/><rect x="4" y="8" width="12" height="12" rx="1.5"/>',
  fullscreen: '<path d="M9 4H4v5M15 4h5v5M20 15v5h-5M4 15v5h5"/>',
  'fullscreen-exit': '<path d="M4 9h5V4M20 9h-5V4M15 20v-5h5M9 20v-5H4"/>',
  folder: '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2H18a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2V7Z"/>',
  pause: '<rect x="7" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none"/>',
  refresh: '<path d="M20 7v5h-5"/><path d="M4.8 9a8 8 0 0 1 13-2L20 12"/><path d="M4 17v-5h5"/><path d="M19.2 15a8 8 0 0 1-13 2L4 12"/>',
  'chevron-left': '<path d="m14.5 5-7 7 7 7"/>',
  'chevron-right': '<path d="m9.5 5 7 7-7 7"/>',
  'chevron-down': '<path d="m5 9 7 7 7-7"/>',
  'arrow-right': '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  alert: '<path d="M12 3.8 21 20H3L12 3.8Z"/><path d="M12 9v5"/><circle cx="12" cy="17" r=".8" fill="currentColor" stroke="none"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.6" r=".9" fill="currentColor" stroke="none"/>',
  package: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4.3 7.6 7.7 4.5 7.7-4.5M12 12.1V21"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.6-7.9A5.5 5.5 0 0 1 17 8.7a3.8 3.8 0 0 1 1.1 7.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.3 2"/>',
  monitor: '<rect x="3" y="4.5" width="18" height="12.5" rx="2"/><path d="M8 21h8M12 17v4"/>',
  drive: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15h.01M11 15h.01"/><path d="M3 12h18"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>',
  shield: '<path d="M12 3 20 6v6c0 4.6-3 8.2-8 10-5-1.8-8-5.4-8-10V6l8-3Z"/><path d="m8.5 12 2.5 2.5 4.8-5"/>',
  external: '<path d="M13 5h6v6M19 5l-8 8"/><path d="M10 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>',
  puzzle: '<path d="M9.5 4.5a2 2 0 0 1 4 0V6H17a2 2 0 0 1 2 2v3.5h-1.5a2 2 0 0 0 0 4H19V19a2 2 0 0 1-2 2h-3.5v-1.5a2 2 0 0 0-4 0V21H6a2 2 0 0 1-2-2v-3.5h1.5a2 2 0 0 0 0-4H4V8a2 2 0 0 1 2-2h3.5V4.5Z"/>',
  flag: '<path d="M5 21V4m0 0c4-2.5 8 2.5 14 0v9c-6 2.5-10-2.5-14 0"/>',
  sword: '<path d="m14.5 17.5 5-5M3 21l2.5-.5L19 7V4h-3L2.5 17.5 3 21Z"/><path d="m5 15 4 4M15 5l4 4"/>',
  castle: '<path d="M4 21V8h3V5h3v3h4V5h3v3h3v13H4Z"/><path d="M9 21v-5h6v5M8 11h.01M16 11h.01"/>',
  ghost: '<path d="M5 20V10a7 7 0 0 1 14 0v10l-2.3-2-2.3 2-2.4-2-2.4 2L7.3 18 5 20Z"/><circle cx="9.5" cy="10.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.5" cy="10.5" r="1" fill="currentColor" stroke="none"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/>',
  plane: '<path d="m21 3-7 18-3.3-7.7L3 10l18-7Z"/><path d="m10.7 13.3 4.8-4.8"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2M3 12h18M10 12v2h4v-2"/>',
  chess: '<path d="M8 20h8M9 17h6l1-5h-2l2-5-4-3-4 3 2 5H8l1 5Z"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  gamepad: '<path d="M7.2 7.5h9.6a4.2 4.2 0 0 1 4.1 5l-.7 3.7a2.4 2.4 0 0 1-4.2 1.1l-1.9-2H9.9l-1.9 2a2.4 2.4 0 0 1-4.2-1.1L3.1 12.5a4.2 4.2 0 0 1 4.1-5Z"/><path d="M7.5 10.2v4.2M5.4 12.3h4.2"/><circle cx="15.4" cy="11" r=".85" fill="currentColor" stroke="none"/><circle cx="17.3" cy="13" r=".85" fill="currentColor" stroke="none"/>',
  fire: '<path d="M12 3c.8 4-2.2 5.3-3.7 7.6C6.4 13.2 6 15.2 6 17a6 6 0 0 0 12 0c0-2.2-1-4.3-2.6-6.1-.3 1.6-1.1 2.8-2.4 3.6.4-4.1-.3-8.3-1-11.5Z"/>'
};

function icon(name, size, cls) {
  const w = size || 18;
  return '<svg class="ico ' + (cls || '') + '" width="' + w + '" height="' + w + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.info) + '</svg>';
}

function logoMark(size) {
  const s = size || 30;
  return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 44 44" aria-hidden="true">' +
    '<defs><linearGradient id="ode-logo-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c8ff5a"/><stop offset=".55" stop-color="#8df08f"/><stop offset="1" stop-color="#4fe6cf"/></linearGradient></defs>' +
    '<path d="M12.2 11.5h19.6c5.1 0 9.1 3.7 10.1 8.7l1.4 7.7c.8 4.5-4.2 7.1-7.4 3.7l-3.6-4.1H11.7l-3.6 4.1c-3.2 3.4-8.2.8-7.4-3.7l1.4-7.7c1-5 5-8.7 10.1-8.7Z" fill="url(#ode-logo-g)"/>' +
    '<path d="M14.2 17.4v9M9.7 21.9h9" fill="none" stroke="#0b1017" stroke-width="3.4" stroke-linecap="round"/>' +
    '<circle cx="29.2" cy="18.8" r="2.1" fill="#0b1017"/><circle cx="33.5" cy="23.1" r="2.1" fill="#0b1017"/><circle cx="24.9" cy="23.1" r="2.1" fill="#0b1017"/>' +
    '</svg>';
}

/* Online ranking values understood by ODE's getAppList endpoint. Daily/monthly are intentionally not exposed. */
const RANKING_OPTIONS = [
  { value: '', label: '最新' },
  { value: 'views_week', label: '周热度' },
  { value: 'views_total', label: '全部热度' }
];
function normalizeRanking(value) {
  const v = String(value || '');
  return v === 'views_week' || v === 'views_total' ? v : '';
}
function rankingLabel(value) {
  const v = normalizeRanking(value);
  const hit = RANKING_OPTIONS.find(function (o) { return o.value === v; });
  return hit ? hit.label : '最新';
}

/* ---------- text / format / image helpers ---------- */
function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
  });
}

function decodeEntities(text) {
  const area = document.createElement('textarea');
  area.innerHTML = String(text == null ? '' : text);
  return area.value;
}

function cleanBlock(value) {
  let html = String(value == null ? '' : value);
  html = html.replace(/<\s*br\s*\/?\s*>/gi, '\n').replace(/<\/\s*p\s*>/gi, '\n\n').replace(/<[^>]*>/g, ' ');
  let text = decodeEntities(html).replace(/\r/g, '');
  text = text.replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return text;
}

function cleanInline(value) {
  let html = String(value == null ? '' : value).replace(/<[^>]*>/g, ' ');
  return decodeEntities(html).replace(/\s+/g, ' ').trim();
}

function titleParts(title) {
  const text = cleanInline(title);
  const slash = text.indexOf('/');
  if (slash > 0 && slash < text.length - 1) {
    return { main: text.slice(0, slash).trim(), sub: text.slice(slash + 1).trim(), full: text };
  }
  return { main: text, sub: '', full: text };
}

function displayTitle(title) {
  return titleParts(title).main || cleanInline(title) || '未命名游戏';
}

function normTitle(value) {
  return cleanInline(value).toLowerCase().replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim();
}

function titleKeys(title) {
  const parts = cleanInline(title).split('/').map(function (p) { return normTitle(p); }).filter(Boolean);
  const full = normTitle(title);
  const keys = [];
  [full].concat(parts).forEach(function (k) { if (k && keys.indexOf(k) < 0) keys.push(k); });
  return keys;
}

function keysIntersect(a, b) {
  const aa = Array.isArray(a) ? a : titleKeys(a);
  const bb = Array.isArray(b) ? b : titleKeys(b);
  for (let i = 0; i < aa.length; i += 1) if (bb.indexOf(aa[i]) >= 0) return true;
  return false;
}

function imageUrl(value) {
  const text = String(value == null ? '' : value).trim();
  if (!/^https?:\/\//i.test(text)) return '';
  try {
    const u = new NodeURL(text);
    return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : '';
  } catch (e) { return ''; }
}

function cssUrl(value) {
  const safe = imageUrl(value);
  if (!safe) return '';
  return safe.replace(/["'()\\\s]/g, function (ch) { return encodeURIComponent(ch); });
}

function bgStyle(value) {
  const url = cssUrl(value);
  return url ? "background-image:url('" + url + "')" : '';
}

function formatBytes(bytes) {
  let n = Number(bytes);
  if (!isFinite(n) || n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
  const digits = n >= 100 || i === 0 ? 0 : (n >= 10 ? 1 : 2);
  return n.toFixed(digits) + ' ' + units[i];
}

function formatSpeed(bytesPerSecond) {
  const n = Number(bytesPerSecond);
  if (!isFinite(n) || n <= 0) return '';
  return formatBytes(n) + '/s';
}

function pad2(n) { return (n < 10 ? '0' : '') + n; }

function formatDate(ts, withTime) {
  if (ts == null || ts === '') return '';
  let value = Number(ts);
  if (!isFinite(value) || value <= 0) return cleanInline(ts);
  if (value < 100000000000) value *= 1000;
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  const date = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  return withTime ? date + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) : date;
}

function formatCount(n) {
  const value = Number(n) || 0;
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function truncateText(text, max) {
  const value = String(text || '');
  return value.length > max ? value.slice(0, max - 1).trim() + '…' : value;
}

function humanError(err) {
  let msg = err && err.message ? err.message : (typeof err === 'string' ? err : '操作失败');
  msg = String(msg).replace(/^Error:\s*/i, '').trim();
  return msg || '操作失败';
}

/* ---------- app state ---------- */
const state = {
  view: 'store',
  homeLoading: true,
  homeError: '',
  home: null,
  homeRanking: '',
  homePage: 1,
  homeTotal: 0,
  homeLoadingMore: false,
  homeToken: 0,
  libHeroIndex: 0,
  ranking: '',
  libraryLoaded: false,
  browse: { cat: '5', q: '', ranking: '', page: 1, list: [], total: 0, pageSize: 24, parentList: [], loading: false, loadingMore: false, error: '', token: 0, loadedKey: '' },
  detail: { mode: 'online', id: null, loading: true, error: '', game: null, detail: null, packages: [], allPackages: [], omitted: 0, expanded: false, mediaIndex: 0, localId: null, local: null, token: 0, origin: 'store' },
  library: { items: [], query: '' },
  libraryHealth: {},
  diskUsage: {},
  gamePrefs: { version: 1, games: {} },
  localMatches: {},
  downloads: { tasks: [], rows: [], initialized: false },
  pendingTaskDeleteId: '',
  completedNotified: {},
  errorsNotified: {},
  panUsers: [],
  modal: null,
  modalToken: 0,
  windowMaximized: false,
  windowFullScreen: false,
  booted: false,
  config: {},
  prefs: { installPath: '', downloadPath: '', removeInstaller: true, createShortcut: true, pathPrompt: false, pathSource: 'auto', recommended: { installPath: '', downloadPath: '' } },
  lastOdeAlert: '',
  lastOdeAlertTime: 0,
  pendingYidong: {},
  pendingTianyi: {},
  gamesById: {},
  searchHistory: [],
  navCount: 0
};

/* ---------- preferences / ODE config ---------- */
function readOdeConfig() {
  try {
    const dir = remote && remote.app ? remote.app.getPath('userData') : nodePath.join(process.env.APPDATA || '', 'ODE 多功能助手');
    return JSON.parse(nodeFs.readFileSync(nodePath.join(dir, 'config.json'), 'utf8'));
  } catch (e) { return {}; }
}

/* ---------- v2.0: sane default game paths ---------- */
function pathIsUsable(dir, create) {
  const value = String(dir == null ? '' : dir).trim();
  if (!value) return false;
  let resolved = '';
  let root = '';
  try { resolved = nodePath.resolve(value); root = nodePath.parse(resolved).root; } catch (e) { return false; }
  if (!root || !nodeFs.existsSync(root)) return false;
  try {
    if (create && !nodeFs.existsSync(resolved)) nodeFs.mkdirSync(resolved, { recursive: true });
    nodeFs.accessSync(nodeFs.existsSync(resolved) ? resolved : root, nodeFs.constants.W_OK);
    return true;
  } catch (e) { return false; }
}

/* Best default for a new install: the writable local drive (D:..Z:) with the
   most free space, or a public folder on the system drive when only C: exists.
   E:\Games is still picked on machines that have E:, matching the old default. */
function autoInstallBaseDir() {
  let best = '';
  let bestFree = -1;
  const letters = 'DEFGHIJKLMNOPQRSTUVWXYZ';
  for (let i = 0; i < letters.length; i += 1) {
    const root = letters.charAt(i) + ':\\';
    if (!nodeFs.existsSync(root)) continue;
    try { nodeFs.accessSync(root, nodeFs.constants.W_OK); } catch (e) { continue; }
    let free = 0;
    try {
      if (typeof nodeFs.statfsSync === 'function') {
        const st = nodeFs.statfsSync(root);
        free = Number(st.bavail) * Number(st.bsize);
      }
    } catch (e) { free = 0; }
    if (free > bestFree) { bestFree = free; best = root; }
  }
  if (best) return nodePath.join(best, 'Games');
  const pub = process.env.PUBLIC || 'C:\\Users\\Public';
  return nodePath.join(pub, 'Games');
}

function uiPrefsFile() {
  try { return remote && remote.app ? nodePath.join(remote.app.getPath('userData'), 'epic-ode-ui.json') : ''; } catch (e) { return ''; }
}

function readUiPrefsFile() {
  const file = uiPrefsFile();
  if (!file) return {};
  try { return JSON.parse(String(nodeFs.readFileSync(file, 'utf8')).replace(/^\uFEFF/, '')) || {}; } catch (e) { return {}; }
}

function writeUiPrefsFile(patch) {
  const file = uiPrefsFile();
  if (!file) return;
  try {
    const current = readUiPrefsFile();
    const next = Object.assign({}, current, patch || {});
    nodeFs.mkdirSync(nodePath.dirname(file), { recursive: true });
    nodeFs.writeFileSync(file, JSON.stringify(next, null, 2), 'utf8');
  } catch (e) { /* profile may be read-only; localStorage still works in this session */ }
}

function loadPrefs() {
  state.config = readOdeConfig();
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(EPIC_PREF_KEY) || '{}') || {}; } catch (e) { saved = {}; }
  /* v2.0.1: also persist path preferences in a real file. localStorage is
     flushed by Chromium asynchronously, so an abrupt shutdown could lose a
     path chosen in the first-run dialog. Pick whichever copy is newer. */
  const savedInFile = readUiPrefsFile().prefs;
  if (savedInFile && typeof savedInFile === 'object' &&
      (Number(savedInFile.savedAt) || 0) >= (Number(saved.savedAt) || 0)) {
    saved = Object.assign({}, saved, savedInFile);
  }
  const setting = state.config.Setting || {};
  const savedInstall = String(saved.installPath || '').trim();
  const savedDownload = String(saved.downloadPath || '').trim();
  const settingInstall = String(setting.installPath || '').trim();
  const settingDown = String(setting.downPath || '').trim();
  const settingDowning = String(setting.downPathing || '').trim();
  const autoBase = autoInstallBaseDir();
  let installDefault = '';
  let pathSource = 'auto';
  if (pathIsUsable(savedInstall)) { installDefault = savedInstall; pathSource = 'saved'; }
  else if (pathIsUsable(settingInstall)) { installDefault = settingInstall; pathSource = 'ode'; }
  else if (pathIsUsable(settingDown)) { installDefault = settingDown; pathSource = 'ode'; }
  else installDefault = autoBase;
  let downloadDefault = '';
  if (pathIsUsable(savedDownload)) downloadDefault = savedDownload;
  else if (pathIsUsable(settingDown)) downloadDefault = settingDown;
  else if (pathIsUsable(settingDowning)) downloadDefault = settingDowning;
  else downloadDefault = installDefault;
  /* Only brand-new users (nothing saved and no usable ODE path) are asked once.
     Upgrading users with a working E:\\Games keep it without a prompt. */
  const existingPath = pathIsUsable(savedInstall) || pathIsUsable(settingInstall) || pathIsUsable(settingDown);
  state.prefs = {
    installPath: installDefault,
    downloadPath: downloadDefault,
    removeInstaller: saved.removeInstaller !== false,
    createShortcut: saved.createShortcut !== false,
    pathPrompt: !existingPath,
    pathSource: pathSource,
    recommended: { installPath: autoBase, downloadPath: autoBase }
  };
  let history = [];
  try { history = JSON.parse(localStorage.getItem('epicOde.history.v1') || '[]'); } catch (e) { history = []; }
  state.searchHistory = Array.isArray(history) ? history.slice(0, 8) : [];
  loadGamePrefs();
}

function savePrefs() {
  const payload = {
    installPath: state.prefs.installPath,
    downloadPath: state.prefs.downloadPath,
    removeInstaller: !!state.prefs.removeInstaller,
    createShortcut: !!state.prefs.createShortcut,
    savedAt: Date.now()
  };
  try {
    localStorage.setItem(EPIC_PREF_KEY, JSON.stringify(payload));
  } catch (e) { /* localStorage unavailable */ }
  writeUiPrefsFile({ prefs: payload });
}

function saveSearchHistory(keyword) {
  const q = cleanInline(keyword);
  if (!q) return;
  const list = [q].concat(state.searchHistory.filter(function (x) { return x !== q; })).slice(0, 8);
  state.searchHistory = list;
  try { localStorage.setItem('epicOde.history.v1', JSON.stringify(list)); } catch (e) { /* ignore */ }
}

function rememberGame(game) {
  if (game && game.id != null && game.post_title) state.gamesById[String(game.id)] = Object.assign({}, state.gamesById[String(game.id)] || {}, game);
}

function findGame(gameId) {
  const key = String(gameId);
  if (state.gamesById[key]) return state.gamesById[key];
  const lists = [];
  if (state.home && state.home.list) lists.push(state.home.list);
  if (state.browse && state.browse.list) lists.push(state.browse.list);
  for (let i = 0; i < lists.length; i += 1) {
    const hit = lists[i].find(function (g) { return String(g.id) === key; });
    if (hit) return hit;
  }
  return null;
}

/* ---------- HTTP / ODE online API ---------- */
function shiftLetters(text) {
  return String(text || '').replace(/[a-z]/gi, function (ch) {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode((ch.charCodeAt(0) - base + 3) % 26 + base);
  });
}

function httpJson(url, options) {
  const opts = options || {};
  return new Promise(function (resolve, reject) {
    let parsed;
    try { parsed = new NodeURL(url); } catch (e) { reject(new Error('地址无效')); return; }
    const body = opts.body == null ? null : String(opts.body);
    const headers = Object.assign({
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*'
    }, opts.headers || {});
    if (body != null) headers['Content-Length'] = Buffer.byteLength(body, 'utf8');
    const req = nodeHttps.request({
      protocol: parsed.protocol, hostname: parsed.hostname, port: parsed.port || 443,
      path: parsed.pathname + parsed.search, method: opts.method || 'GET', headers: headers, agent: HTTPS_AGENT
    }, function (res) {
      let chunks = '';
      res.setEncoding('utf8');
      res.on('data', function (chunk) { chunks += chunk; });
      res.on('end', function () {
        if (res.statusCode && res.statusCode >= 400) { reject(new Error('ODE 接口返回 HTTP ' + res.statusCode)); return; }
        try { resolve(JSON.parse(chunks)); } catch (e) { reject(new Error('ODE 接口返回了无法解析的数据')); }
      });
    });
    req.setTimeout(opts.timeout || 26000, function () { req.destroy(new Error('连接 ODE 在线服务超时')); });
    req.on('error', function (err) { reject(new Error('无法连接 ODE 在线服务：' + (err && err.message ? err.message : '网络错误'))); });
    if (body != null) req.write(body);
    req.end();
  });
}

function codeApi(actionText) {
  return httpJson(ODE_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ EData: shiftLetters(actionText) }),
    timeout: 26000
  });
}

function resourceForm(fields) {
  const body = new URLSearchParams();
  Object.keys(fields || {}).forEach(function (key) {
    const value = fields[key];
    body.append(key, value == null ? '' : String(value));
  });
  return httpJson(ODE_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
    body: body.toString(),
    timeout: 30000
  });
}

function getClientVersion() {
  return (state.config && state.config.version) || ODE_CLIENT_VERSION;
}

async function requestGameList(params, force) {
  const p = params || {};
  const cat = p.cat || ODE_TOPIC_GAMES;
  const page = Number(p.page) || 1;
  const size = Number(p.size) || 24;
  const search = p.s == null ? '' : String(p.s);
  const ranking = normalizeRanking(p.ranking);
  const key = cat + '|' + search + '|' + page + '|' + size + '|' + ranking;
  const cached = cache.list.get(key);
  if (!force && cached && Date.now() - cached.time < 120000) return cached.data;
  const enc = encodeURIComponent;
  const action = 'action=getAppList&cat=' + enc(cat) + '&newPage=' + enc(page) + '&ranking=' + enc(ranking) +
    '&s=' + enc(search) + '&numberposts=' + enc(size) + '&topicsId=' + enc(ODE_TOPIC_GAMES) +
    '&clientVersion=' + enc(getClientVersion());
  const data = await codeApi(action);
  if (!data || Number(data.erron) !== 0 || !Array.isArray(data.list)) {
    throw new Error((data && (data.msg || data.message)) || 'ODE 没有返回游戏列表');
  }
  if (cache.list.size > 40) cache.list.clear();
  cache.list.set(key, { time: Date.now(), data: data });
  (data.list || []).forEach(rememberGame);
  return data;
}

async function requestGameDetail(id, force) {
  const key = String(id);
  const cached = cache.detail.get(key);
  if (!force && cached && Date.now() - cached.time < 600000) return cached.data;
  const data = await codeApi('action=getPostArticle&id=' + encodeURIComponent(key));
  if (!data || (data.id == null && !data.post_title)) {
    throw new Error((data && (data.msg || data.message)) || '没有找到这款游戏的详情');
  }
  if (cache.detail.size > 80) cache.detail.delete(cache.detail.keys().next().value);
  cache.detail.set(key, { time: Date.now(), data: data });
  return data;
}

async function requestGamePackages(id, force) {
  const key = String(id);
  const cached = cache.packages.get(key);
  if (!force && cached && Date.now() - cached.time < 180000) return cached.data;
  const data = await codeApi('action=getAppDownList&id=' + encodeURIComponent(key) + '&path=null&version=2&clientVersion=' + encodeURIComponent(getClientVersion()));
  if (!data) throw new Error('ODE 没有返回可用安装包');
  if (Number(data.erron) !== 0) throw new Error(data.msg || data.message || '读取游戏安装包失败');
  if (cache.packages.size > 80) cache.packages.delete(cache.packages.keys().next().value);
  cache.packages.set(key, { time: Date.now(), data: data });
  return data;
}

const cache = { list: new Map(), detail: new Map(), packages: new Map() };

/* ---------- local library / task helpers ---------- */
function findLocalById(localId) {
  return state.library.items.find(function (item) { return String(item.id) === String(localId); }) || null;
}

function installedForGame(game) {
  if (!game || !game.post_title) return null;
  const keys = titleKeys(game.post_title);
  for (let i = 0; i < state.library.items.length; i += 1) {
    const item = state.library.items[i];
    if (keysIntersect(keys, titleKeys(item.title))) return item;
  }
  return null;
}

function activeTaskForGame(game) {
  if (!game || !game.post_title) return null;
  const keys = titleKeys(game.post_title);
  const tasks = state.downloads.tasks;
  for (let i = 0; i < tasks.length; i += 1) {
    const task = tasks[i];
    if (taskStats(task).phase === 'active' && keysIntersect(keys, titleKeys(task.title))) return task;
  }
  return null;
}

function findLocalByTask(task) {
  if (!task) return null;
  const items = state.library.items;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (task.taskname && item.taskname && task.taskname === item.taskname &&
        (String(task.openPath || '') === String(item.openPath || '') || (task.installpath && task.installpath === item.installpath))) return item;
    if (task.openPath && item.openPath && task.openPath === item.openPath && task.installpath === item.installpath) return item;
  }
  return null;
}

function findTaskById(taskId) {
  return state.downloads.tasks.find(function (task) { return String(task.id) === String(taskId); }) || null;
}

function getTaskFiles(taskId) {
  return state.downloads.rows.filter(function (row) { return !row.istask && row.source !== 'tasklist' && String(row.taskId) === String(taskId); });
}

function taskStats(task) {
  const raw = cleanInline(task && task.downstate);
  let label = raw.replace(/\s*[（(]\s*\d+(?:\.\d+)?\s*%\s*[)）]\s*$/, '').trim();
  if (!label) label = '等待中';
  const known = KNOWN_TASK_LABELS.indexOf(label) >= 0;
  let phase = 'idle';
  if (label === '已完成') phase = 'done';
  else if (label === '下载失败') phase = 'error';
  else if (label === '已暂停' || label === '已取消') phase = 'paused';
  else if (ACTIVE_TASK_LABELS.indexOf(label) >= 0) phase = 'active';
  else if (/失败|错误|Error|Exception|ENOENT|ECONN|ETIMEDOUT|HTTP\s*\d|没有|无效/i.test(raw)) { phase = 'error'; if (!known) label = '下载失败'; }
  else phase = 'idle';

  const files = getTaskFiles(task && task.id);
  let total = 0; let done = 0; let speed = 0;
  files.forEach(function (row) {
    const t = Number(row.totalLength) || 0;
    const c = Number(row.completedLength) || 0;
    total += t; done += Math.min(c, t || c);
    if (phase === 'active') speed += Math.max(0, Number(row.downspeed) || 0);
  });
  const sizePct = total > 0 ? Math.max(0, Math.min(100, done / total * 100)) : 0;
  const extRaw = Number(task && task.extractprogress);
  const ext = isFinite(extRaw) ? Math.max(0, Math.min(100, extRaw)) : 0;
  const auto = task && (task.autoInstallationSwitch === 1 || task.autoInstallationSwitch === '1' || task.autoInstallationSwitch === true);
  let progress = 0;
  if (phase === 'done') progress = 100;
  else if (INSTALL_TASK_LABELS.indexOf(label) >= 0) progress = auto ? Math.max(0, Math.min(100, 75 + ext * 0.25)) : ext;
  else if (total > 0) progress = auto ? Math.max(0, Math.min(100, sizePct * 0.75 + ext * 0.25)) : sizePct;
  else if (phase === 'paused' || phase === 'error') progress = auto ? Math.max(0, Math.min(100, ext * 0.25)) : 0;
  else progress = auto ? Math.max(0, Math.min(100, ext * 0.25)) : 0;
  const error = phase === 'error' ? cleanInline(task.erron || (known ? '' : raw)) || '任务执行失败' : '';
  return {
    raw: raw, label: label, phase: phase, files: files, total: total, done: done, speed: speed,
    sizePct: sizePct, extractPct: ext, progress: progress, autoInstall: !!auto, error: error
  };
}

function getActiveTasks() {
  return state.downloads.tasks.filter(function (task) { return taskStats(task).phase === 'active'; })
    .sort(function (a, b) { return (Number(b.createtime) || Number(b.id) || 0) - (Number(a.createtime) || Number(a.id) || 0); });
}

function getOngoingTasks() {
  return state.downloads.tasks.filter(function (task) { const p = taskStats(task).phase; return p === 'active' || p === 'paused'; })
    .sort(function (a, b) { return (Number(b.createtime) || Number(b.id) || 0) - (Number(a.createtime) || Number(a.id) || 0); });
}

function getTaskAgent(task) {
  if (!task) return null;
  const local = findLocalByTask(task);
  const icon = imageUrl(local && local.iconPath) || imageUrl(task.iconPath);
  return {
    title: task.title || (local && local.title) || task.taskname || '未命名任务',
    titleParts: titleParts(task.title || (local && local.title) || task.taskname || '未命名任务'),
    icon: icon,
    local: local
  };
}

function mergeDownloadPayload(payload, isPatch) {
  const incoming = Array.isArray(payload) ? payload : ((payload && Array.isArray(payload.rows)) ? payload.rows : []);
  if (Array.isArray(payload)) {
    state.downloads.rows = incoming.map(function (row) { return Object.assign({}, row); });
  } else {
    const map = new Map(state.downloads.rows.map(function (row) { return [row.source + ':' + row.id, row]; }));
    incoming.forEach(function (row) { const key = row.source + ':' + row.id; map.set(key, Object.assign({}, map.get(key) || {}, row)); });
    state.downloads.rows = Array.from(map.values());
  }
  state.downloads.tasks = state.downloads.rows.filter(function (row) { return row.istask || row.source === 'tasklist'; })
    .sort(function (a, b) { return (Number(b.createtime) || 0) - (Number(a.createtime) || 0) || (Number(b.id) || 0) - (Number(a.id) || 0); });
}

function activePanAccount(category) {
  return state.panUsers.find(function (acc) { return acc && acc.panCategory === category && !acc.erron; }) || null;
}

/* v2.0: cloud-drive login providers supported by ODE's main process. Sending
   the task opens ODE's own login window; ODE then stores the credential locally. */
const PAN_LOGIN_PROVIDERS = [
  { key: 'yidong', label: '移动云盘', task: 'firingyidongLogin', recommended: true },
  { key: 'tianyi', label: '天翼云盘', task: 'firingTianYiLogin', recommended: true },
  { key: 'kuake', label: '夸克网盘', task: 'firingKuakeuLogin' },
  { key: 'baidu', label: '百度网盘', task: 'firingBaiduLogin' },
  { key: '123pan', label: '123云盘', task: 'firing123panLogin' },
  { key: 'xunlei', label: '迅雷云盘', task: 'firingXunleiLogin' },
  { key: 'guangya', label: '光鸭云盘', task: 'firingGuangyaLogin' },
  { key: 'pikpak', label: 'PikPak', task: 'firingPikpakLogin' },
  { key: 'liantong', label: '联通云盘', task: 'firingLiantongLogin' },
  { key: 'uc', label: 'UC 网盘', task: 'firingUcLogin' }
];
function panProviderInfo(key) {
  const wanted = String(key || '').toLowerCase();
  return PAN_LOGIN_PROVIDERS.find(function (p) { return p.key === wanted; }) || null;
}
function panProviderLabel(category) {
  const info = panProviderInfo(category);
  return info ? info.label : (String(category || '') || '网盘');
}

/* ---------- ODE package / source helpers ---------- */
function packageProviders(row) {
  if (!row) return [];
  const found = [];
  const seen = {};
  const add = function (type, extra) {
    if (seen[type]) return;
    seen[type] = true;
    found.push(Object.assign({ type: type, label: type === 'cloud' ? 'ODE 云盘' : (type === 'yidong' ? '移动云盘' : '天翼云盘') }, extra || {}));
  };
  const parts = String(row.coID == null ? '' : row.coID).split('*').map(function (s) { return s.trim(); }).filter(Boolean);
  parts.forEach(function (part) {
    const cloud = part.match(/^cloud:(\d+)$/i);
    if (cloud) { add('cloud', { folderId: Number(cloud[1]) }); return; }
    if (part.indexOf('cloud.189.cn') >= 0) { add('tianyi', { url: part }); return; }
    if (part.indexOf('yun.139.com') >= 0 || part.indexOf('caiyun.139.com') >= 0 || /u_user=\d+&path=/.test(part)) { add('yidong', { url: part }); }
  });
  const folderId = Number(row.cloudFolderId) || 0;
  if (folderId > 0 && (row.source === 'cloud' || row.helpCloudInstall)) add('cloud', { folderId: folderId });
  return ['cloud', 'yidong', 'tianyi'].map(function (type) { return found.find(function (p) { return p.type === type; }); }).filter(Boolean);
}

function isInstallablePackageRow(row) {
  if (!row || !cleanInline(row.coName)) return false;
  if (row.type === 'warehousing' || row.type === 'helpPending' || row.type === 'folder' || row.type === 'selectPan') return false;
  return packageProviders(row).length > 0;
}

function providerTagHtml(provider) {
  return '<span class="provider-tag ' + esc(provider.type) + '">' + esc(provider.label) + '</span>';
}

function packageKindSummary(provider) {
  if (provider.type === 'cloud') return '经 ODE 云盘解析，使用移动云通道下载';
  if (provider.type === 'yidong') return '使用移动云分享与本地已登录账号下载';
  return '使用天翼云分享与本地已登录账号下载';
}

/* ---------- IPC helpers for share listing ---------- */
function parseYidongShare(shortUrl, fileId, pass) {
  return new Promise(function (resolve) {
    const requestId = 'epic_' + Date.now() + '_' + Math.random().toString(16).slice(2);
    const timer = setTimeout(function () {
      delete state.pendingYidong[requestId];
      resolve({ erron: 1, message: '移动云分享解析超时', list: [] });
    }, 35000);
    state.pendingYidong[requestId] = { resolve: resolve, timer: timer };
    ipc.send('task', { type: 'yidongResourceListParset', requestId: requestId, ShortUrl: shortUrl, fileId: fileId || '', pass: pass || '' });
  });
}

function parseTianyiShare(shortUrl, fileId, pass) {
  return new Promise(function (resolve) {
    const requestId = 'epic_ty_' + Date.now() + '_' + Math.random().toString(16).slice(2);
    const timer = setTimeout(function () {
      delete state.pendingTianyi[requestId];
      resolve({ erron: 1, message: '天翼云分享解析超时', list: [] });
    }, 35000);
    state.pendingTianyi[requestId] = { resolve: resolve, timer: timer };
    ipc.send('task', { type: 'TianYiListParset', ShortUrl: shortUrl, pass: pass || '', fileId: fileId || '', state: requestId });
  });
}

function pickShareFiles(data) {
  const list = data && Array.isArray(data.list) ? data.list : [];
  return list.filter(function (item) { return Number(item.isdir) !== 1; });
}

function mapYidongFiles(list) {
  return (list || []).map(function (f) {
    return { id: String(f.id || ''), md5: f.md5 || '', server_filename: String(f.server_filename || f.name || f.fileName || ''), size: Number(f.size) || 0 };
  }).filter(function (f) { return f.id && f.server_filename; });
}

function mapTianyiFiles(list) {
  return (list || []).map(function (f) {
    return { id: String(f.id || ''), md5: f.md5 || '', server_filename: String(f.name || f.server_filename || ''), size: Number(f.size) || 0 };
  }).filter(function (f) { return f.id && f.server_filename; });
}

async function listYidongFiles(shortUrl, fileId, pass) {
  let data = await parseYidongShare(shortUrl, fileId, pass);
  if (!data || Number(data.erron) !== 0 && data.erron !== undefined) throw new Error((data && (data.message || data.msg)) || '移动云分享解析失败');
  let files = mapYidongFiles(pickShareFiles(data));
  let depth = 0;
  while (!files.length && depth < 2) {
    const folders = (data.list || []).filter(function (f) { return Number(f.isdir) === 1; });
    if (!folders.length) break;
    data = await parseYidongShare(shortUrl, String(folders[0].id), pass);
    if (!data || (data.erron !== undefined && Number(data.erron) !== 0)) throw new Error((data && (data.message || data.msg)) || '移动云分享子目录解析失败');
    files = mapYidongFiles(pickShareFiles(data));
    depth += 1;
  }
  if (!files.length) throw new Error((data && (data.message || data.msg)) || '移动云分享中没有可下载的安装包');
  return files;
}

async function listTianyiFiles(shortUrl, fileId, pass) {
  let data = await parseTianyiShare(shortUrl, fileId, pass);
  if (!data || Number(data.erron) !== 0) throw new Error((data && (data.message || data.msg)) || '天翼云分享解析失败');
  let files = mapTianyiFiles(pickShareFiles(data));
  let depth = 0;
  while (!files.length && depth < 2) {
    const folders = (data.list || []).filter(function (f) { return Number(f.isdir) === 1; });
    if (!folders.length) break;
    data = await parseTianyiShare(shortUrl, String(folders[0].id), pass);
    if (!data || Number(data.erron) !== 0) throw new Error((data && (data.message || data.msg)) || '天翼云分享子目录解析失败');
    files = mapTianyiFiles(pickShareFiles(data));
    depth += 1;
  }
  if (!files.length) throw new Error((data && (data.message || data.msg)) || '天翼云分享中没有可下载的安装包');
  return files;
}

function parseYidongPart(url) {
  let short = '';
  let m = String(url || '').match(/\/w\/i\/([A-Za-z0-9]+)/i) || String(url || '').match(/\/m\/i\?([A-Za-z0-9]+)/i) || String(url || '').match(/\/i\/([A-Za-z0-9]+)/i);
  if (m) short = m[1];
  if (!short && /^[A-Za-z0-9_-]{6,}$/.test(String(url || '').trim())) short = String(url).trim();
  if (!short) throw new Error('无法从 ODE 安装包中识别移动云分享链接');
  let pass = ''; let fileId = '';
  const parts = String(url || '').split('&');
  parts.forEach(function (part) {
    const pm = part.match(/(?:^|[?&])(pwd|pass|password)=([^&#]+)/i);
    if (pm) pass = decodeURIComponent(pm[2]);
    const fm = part.match(/(?:^|[?&])(path|fileId)=([^&#]+)/i);
    if (fm) fileId = decodeURIComponent(fm[2]);
  });
  return { shortUrl: short, pass: pass, fileId: fileId };
}

function parseTianyiPart(url) {
  let parsed;
  try { parsed = new NodeURL(String(url || '')); } catch (e) { throw new Error('无法从 ODE 安装包中识别天翼云分享链接'); }
  const pathMatch = parsed.pathname.match(/\/t\/([A-Za-z0-9]{6,})/i);
  const code = parsed.searchParams.get('code') || (pathMatch && pathMatch[1]) || '';
  if (!code) throw new Error('无法从 ODE 安装包中识别天翼云分享码');
  const pass = parsed.searchParams.get('pwd') || parsed.searchParams.get('pass') || '';
  const fileId = parsed.searchParams.get('fileId') || parsed.searchParams.get('file') || '';
  return { shortUrl: code, pass: pass, fileId: fileId };
}

async function resolveInstallSource(pkg, accounts) {
  const providers = packageProviders(pkg);
  if (!providers.length) throw new Error('这个安装包没有可用的 ODE 下载线路');
  let lastError = null;
  for (let i = 0; i < providers.length; i += 1) {
    const provider = providers[i];
    try {
      if (provider.type === 'cloud') {
        const account = accounts.yidong;
        if (!account) throw new Error('未检测到可用的移动云盘账号，请先在「设置 → 网盘账号」登录移动云盘');
        const share = await resourceForm({ action: 'getPanAccountShare', folderId: provider.folderId });
        if (Number(share.erron) !== 0 || !share.download_id) throw new Error(share.msg || 'ODE 云盘暂时没有生成下载分享');
        const folder = await resourceForm({ action: 'getPanFolderFiles', folderId: provider.folderId });
        if (Number(folder.erron) !== 0) throw new Error(folder.msg || '读取 ODE 云盘安装文件失败');
        const files = (folder.files || []).map(function (f) {
          return { id: String(f.fileId || f.id || ''), server_filename: String(f.name || f.server_filename || ''), size: Number(f.size) || 0 };
        }).filter(function (f) { return f.id && f.server_filename; });
        if (!files.length) throw new Error('安装包目录为空，可能仍在 ODE 端打包中');
        return { kind: 'yidong', provider: provider.type, shortUrl: String(share.download_id), pass: String(share.pass || ''), files: files, account: account };
      }
      if (provider.type === 'yidong') {
        const account = accounts.yidong;
        if (!account) throw new Error('未检测到可用的移动云盘账号，请先在「设置 → 网盘账号」登录移动云盘');
        const part = parseYidongPart(provider.url);
        const files = await listYidongFiles(part.shortUrl, part.fileId, part.pass);
        return { kind: 'yidong', provider: provider.type, shortUrl: part.shortUrl, pass: part.pass, files: files, account: account };
      }
      if (provider.type === 'tianyi') {
        const account = accounts.tianyi;
        if (!account) throw new Error('未检测到可用的天翼云盘账号，请先在「设置 → 网盘账号」登录天翼云盘');
        const part = parseTianyiPart(provider.url);
        const files = await listTianyiFiles(part.shortUrl, part.fileId, part.pass);
        return { kind: 'tianyi', provider: provider.type, shortUrl: part.shortUrl, pass: part.pass, files: files, account: account };
      }
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('没有可用的 ODE 下载线路');
}

/* ---------- misc async ---------- */
function waitFor(predicate, timeoutMs, intervalMs) {
  return new Promise(function (resolve) {
    const started = Date.now();
    const step = intervalMs || 250;
    (function check() {
      let value = null;
      try { value = predicate(); } catch (e) { value = null; }
      if (value) { resolve(value); return; }
      if (Date.now() - started >= timeoutMs) { resolve(null); return; }
      setTimeout(check, step);
    })();
  });
}

function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

function ensureDir(dir) {
  if (!dir) throw new Error('路径不能为空');
  if (!nodePath.isAbsolute(dir)) throw new Error('请输入完整的绝对路径，例如 E:\\EpicGames');
  nodeFs.mkdirSync(dir, { recursive: true });
  return dir;
}

function validateInstallPath(dir) {
  const value = String(dir || '').trim();
  if (!value) throw new Error('请填写安装位置');
  if (/[\u4e00-\u9fff]/.test(value)) throw new Error('安装位置不能包含中文字符（ODE 安装器的兼容性限制）');
  return ensureDir(value);
}

function validateGenericPath(dir, label) {
  const value = String(dir || '').trim();
  if (!value) throw new Error('请填写' + label);
  return ensureDir(value);
}

/* ---------- v1.9: local-library health, launch options, shortcuts and backups ---------- */
function epicUserDataDir() {
  try { if (remote && remote.app) return remote.app.getPath('userData'); } catch (e) { /* ignore */ }
  return nodePath.join(process.env.APPDATA || '', 'ODE 多功能助手');
}

function isSafeDataKey(key) {
  return typeof key === 'string' && key.length > 0 && key.length < 520 && key !== '__proto__' && key !== 'constructor' && key !== 'prototype';
}

function cleanPlainMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  Object.keys(raw).forEach(function (key) {
    if (isSafeDataKey(key) && raw[key] && typeof raw[key] === 'object' && !Array.isArray(raw[key])) out[key] = raw[key];
  });
  return out;
}

function readJsonFileSafe(file) {
  try {
    if (!nodeFs.existsSync(file)) return null;
    return JSON.parse(String(nodeFs.readFileSync(file, 'utf8')).replace(/^\uFEFF/, ''));
  } catch (e) { return null; }
}

function writeJsonAtomic(file, data) {
  const dir = nodePath.dirname(file);
  if (!nodeFs.existsSync(dir)) nodeFs.mkdirSync(dir, { recursive: true });
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
  nodeFs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  nodeFs.renameSync(tmp, file);
}

function cleanGamePrefs(raw) {
  const src = raw && typeof raw === 'object' && raw.games ? raw.games : {};
  const games = {};
  Object.keys(src).forEach(function (key) {
    if (!isSafeDataKey(key)) return;
    const e = src[key] && typeof src[key] === 'object' ? src[key] : {};
    games[key] = {
      args: String(e.args == null ? '' : e.args).replace(/[\r\n]/g, ' ').slice(0, 2000),
      shortcutPath: String(e.shortcutPath == null ? '' : e.shortcutPath).slice(0, 1000)
    };
  });
  return { version: 1, games: games };
}

function loadGamePrefs() {
  state.gamePrefs = cleanGamePrefs(readJsonFileSafe(nodePath.join(epicUserDataDir(), 'epic-ode-game-prefs.json')));
  return state.gamePrefs;
}

function saveGamePrefs() {
  try {
    writeJsonAtomic(nodePath.join(epicUserDataDir(), 'epic-ode-game-prefs.json'), state.gamePrefs);
    return true;
  } catch (e) { return false; }
}

function localExePath(item) {
  if (!item || !item.openPath) return '';
  try { return nodePath.resolve(String(item.installpath || ''), String(item.openPath)).replace(/\//g, '\\'); }
  catch (e) { return String(item.openPath || ''); }
}

function localExeKey(item) { return localExePath(item).toLowerCase(); }

function gamePrefsFor(item) {
  const key = localExeKey(item);
  const e = (key && state.gamePrefs && state.gamePrefs.games[key]) || {};
  return { args: String(e.args || ''), shortcutPath: String(e.shortcutPath || '') };
}

function setGamePrefsFor(item, patch) {
  const key = localExeKey(item);
  if (!key) return false;
  const prev = gamePrefsFor(item);
  const next = { args: patch && patch.args != null ? String(patch.args).replace(/[\r\n]/g, ' ').slice(0, 2000) : prev.args, shortcutPath: patch && patch.shortcutPath != null ? String(patch.shortcutPath).slice(0, 1000) : prev.shortcutPath };
  state.gamePrefs.games[key] = next;
  return saveGamePrefs();
}

function migrateGamePrefsKey(oldKey, newKey) {
  if (!oldKey || !newKey || oldKey === newKey) return;
  if (state.gamePrefs && state.gamePrefs.games && state.gamePrefs.games[oldKey]) {
    state.gamePrefs.games[newKey] = state.gamePrefs.games[oldKey];
    delete state.gamePrefs.games[oldKey];
    saveGamePrefs();
  }
}

function localHealthOf(item) {
  const install = String(item && item.installpath || '').trim();
  const open = String(item && item.openPath || '').trim();
  const exe = localExePath(item);
  let installExists = false;
  let exeExists = false;
  try { if (install) installExists = nodeFs.statSync(install).isDirectory(); } catch (e) { installExists = false; }
  try { if (exe) exeExists = nodeFs.statSync(exe).isFile(); } catch (e) { exeExists = false; }
  let status = 'ok';
  let label = '文件正常';
  if (!install || !installExists) {
    status = 'missing-folder';
    label = '路径失效 · 安装目录不存在';
  } else if (!open || !exeExists) {
    status = 'missing-exe';
    label = open ? '路径失效 · 启动文件不存在' : '路径失效 · 未设置启动程序';
  } else if (String(item.type || '').toLowerCase() === 'steam') {
    label = '入库记录';
  }
  return { ok: status === 'ok', status: status, label: label, install: install, open: open, exe: exe, installExists: installExists, exeExists: exeExists, checkedAt: Date.now() };
}

function gameFolderOf(item) {
  const install = String(item && item.installpath || '').trim();
  const open = String(item && item.openPath || '').replace(/\\/g, '/');
  const parts = open.split('/').filter(Boolean);
  if (install && parts.length > 1 && !/\.[a-z0-9]{2,6}$/i.test(parts[0])) return nodePath.resolve(install, parts[0]);
  const exe = localExePath(item);
  if (exe && item && item.installpath) return nodePath.dirname(exe);
  return install;
}

function saveDirectoryEntriesFor(local) {
  let home = '';
  let docs = '';
  try { home = remote.app.getPath('home'); docs = remote.app.getPath('documents'); } catch (e) {
    home = process.env.USERPROFILE || '';
    docs = nodePath.join(home, 'Documents');
  }
  const appData = process.env.APPDATA || nodePath.join(home, 'AppData', 'Roaming');
  const localApp = process.env.LOCALAPPDATA || nodePath.join(home, 'AppData', 'Local');
  const entries = [
    { kind: 'documents', label: '文档目录', hint: 'Documents', path: docs },
    { kind: 'mygames', label: 'My Games', hint: 'Documents\\My Games', path: nodePath.join(docs, 'My Games') },
    { kind: 'savedgames', label: 'Saved Games', hint: '用户目录\\Saved Games', path: nodePath.join(home, 'Saved Games') },
    { kind: 'roaming', label: 'AppData · Roaming', hint: '多数游戏配置/存档', path: appData },
    { kind: 'local', label: 'AppData · Local', hint: '本地缓存/存档', path: localApp }
  ];
  if (local) entries.push({ kind: 'game', label: '游戏安装目录', hint: gameFolderOf(local) || '', path: gameFolderOf(local) || String(local.installpath || '') });
  return entries.map(function (e) { const exists = !!e.path && nodeFs.existsSync(e.path); return Object.assign({}, e, { exists: exists }); });
}

function localDbRun(sql, params) {
  return new Promise(function (resolve, reject) {
    let sqlite3;
    try { sqlite3 = remote.require('sqlite3'); } catch (e) { reject(e); return; }
    const dbFile = nodePath.join(epicUserDataDir(), 'ODE.db');
    if (!nodeFs.existsSync(dbFile)) { reject(new Error('找不到 ODE 本地数据库')); return; }
    let db;
    try { db = new sqlite3.Database(dbFile, sqlite3.OPEN_READWRITE, function (err) { if (err) { reject(err); return; } }); }
    catch (e) { reject(e); return; }
    try { db.configure('busyTimeout', 6000); } catch (e) { /* ignore */ }
    db.run(sql, params || [], function (runErr) {
      if (runErr) { db.close(function () { reject(runErr); }); return; }
      // Depending on the sqlite3 build, the run callback's `this.changes` can be
      // absent; SELECT changes() on the same connection always reports the
      // affected-row count of the statement we just executed.
      db.get('SELECT changes() AS c', [], function (getErr, row) {
        const changes = Number(row && row.c) || 0;
        db.close(function () { resolve({ changes: changes }); });
      });
    });
  });
}

function updateLocalRecord(id, fields) {
  const allowed = ['installpath', 'openPath', 'ShortcutKeyPath'];
  const keys = Object.keys(fields || {}).filter(function (k) { return allowed.indexOf(k) >= 0; });
  if (!keys.length) return Promise.reject(new Error('没有可更新的字段'));
  const numericId = Number(id);
  if (!Number.isFinite(numericId)) return Promise.reject(new Error('无效的本地记录编号'));
  const sql = 'UPDATE localStore SET ' + keys.map(function (k) { return k + ' = ?'; }).join(', ') + ' WHERE id = ?';
  return localDbRun(sql, keys.map(function (k) { return String(fields[k] == null ? '' : fields[k]); }).concat([numericId]));
}

function deleteLocalRecords(ids) {
  const list = (Array.isArray(ids) ? ids : [ids]).map(Number).filter(function (n) { return Number.isFinite(n); });
  if (!list.length) return Promise.resolve({ changes: 0 });
  return localDbRun('DELETE FROM localStore WHERE id IN (' + list.map(function () { return '?'; }).join(',') + ')', list);
}

function parseLaunchArgs(raw) {
  const text = String(raw == null ? '' : raw).replace(/[\r\n]/g, ' ').trim();
  if (!text) return [];
  const out = [];
  let cur = '';
  let inQuotes = false;
  let hasToken = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (ch === '"') {
      if (inQuotes && text.charAt(i + 1) === '"') { cur += '"'; i += 1; } else inQuotes = !inQuotes;
      hasToken = true;
    } else if (!inQuotes && /\s/.test(ch)) {
      if (hasToken) { out.push(cur); cur = ''; hasToken = false; }
    } else { cur += ch; hasToken = true; }
  }
  if (hasToken) out.push(cur);
  return out;
}

function psSingleQuote(value) {
  // PowerShell also treats Unicode smart apostrophes as string delimiters, so
  // normalize them to ASCII ' before doubling for single-quoted PS strings.
  return "'" + String(value == null ? '' : value).replace(/[’‘‚‛]/g, "'").replace(/[\r\n]/g, ' ').replace(/'/g, "''") + "'";
}

function defaultShortcutPathFor(item) {
  let desktop = '';
  try { desktop = remote.app.getPath('desktop'); } catch (e) { desktop = nodePath.join(process.env.USERPROFILE || '', 'Desktop'); }
  const title = displayTitle ? displayTitle(item.title || item.taskname || '本地游戏') : String(item.title || item.taskname || '本地游戏').split('/')[0];
  const safe = String(title).replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/g, '').trim().slice(0, 60) || ('ODE Game ' + item.id);
  return nodePath.join(desktop, safe + '.lnk');
}

function runPowerShell(script, timeout) {
  return new Promise(function (resolve, reject) {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    nodeChild.execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { windowsHide: true, timeout: timeout || 15000, maxBuffer: 256 * 1024 }, function (err, stdout, stderr) {
      if (err) reject(new Error(String(stderr || err.message || err).trim())); else resolve(String(stdout || ''));
    });
  });
}

async function rebuildLocalShortcut(item, args) {
  const exe = localExePath(item);
  if (!item || !exe || !nodeFs.existsSync(exe)) throw new Error('启动文件不存在，请先修复路径');
  const prefs = gamePrefsFor(item);
  let shortcutPath = String(item.ShortcutKeyPath || prefs.shortcutPath || '').trim();
  if (!shortcutPath || !/\.lnk$/i.test(shortcutPath)) shortcutPath = defaultShortcutPathFor(item);
  const dir = nodePath.dirname(shortcutPath);
  if (!nodeFs.existsSync(dir)) nodeFs.mkdirSync(dir, { recursive: true });
  const iconPath = (item.iconPath && nodeFs.existsSync(String(item.iconPath)) && /\.(ico|exe)$/i.test(String(item.iconPath))) ? String(item.iconPath) : exe;
  const workingDir = nodePath.dirname(exe);
  const desc = String(item.title || item.taskname || '本地游戏').slice(0, 180);
  const script = '$ErrorActionPreference="Stop"; $w=New-Object -ComObject WScript.Shell; $s=$w.CreateShortcut(' + psSingleQuote(shortcutPath) + '); $s.TargetPath=' + psSingleQuote(exe) + '; $s.WorkingDirectory=' + psSingleQuote(workingDir) + '; $s.Arguments=' + psSingleQuote(args || '') + '; $s.IconLocation=' + psSingleQuote(iconPath + ',0') + '; $s.Description=' + psSingleQuote(desc) + '; $s.Save(); Write-Output "OK"';
  await runPowerShell(script, 20000);
  if (!nodeFs.existsSync(shortcutPath)) throw new Error('快捷方式未能创建：' + shortcutPath);
  let dbUpdated = false;
  try {
    const res = await updateLocalRecord(item.id, { ShortcutKeyPath: shortcutPath });
    if (res.changes > 0) { item.ShortcutKeyPath = shortcutPath; dbUpdated = true; }
  } catch (e) { /* database update is best-effort; table ShortcutKeyPath may not exist in old schemas */ }
  setGamePrefsFor(item, { shortcutPath: shortcutPath });
  return { path: shortcutPath, dbUpdated: dbUpdated };
}

async function directoryUsageBytes(dir, maxEntries) {
  const result = { bytes: 0, files: 0, dirs: 0, partial: false };
  if (!dir) return result;
  const stack = [dir];
  const limit = maxEntries || 300000;
  let seen = 0;
  while (stack.length) {
    const cur = stack.pop();
    let entries;
    try { entries = await nodeFs.promises.readdir(cur, { withFileTypes: true }); } catch (e) { continue; }
    result.dirs += 1;
    for (let i = 0; i < entries.length; i += 1) {
      const ent = entries[i];
      const full = nodePath.join(cur, ent.name);
      if (ent.isSymbolicLink()) continue;
      if (ent.isDirectory()) stack.push(full);
      else if (ent.isFile()) {
        try { const st = await nodeFs.promises.stat(full); result.bytes += Number(st.size) || 0; result.files += 1; } catch (e) { /* skip locked/missing */ }
        seen += 1;
        if (seen >= limit) { result.partial = true; stack.length = 0; break; }
      }
    }
  }
  return result;
}

function diskUsageText(entry) {
  if (!entry) return '计算中…';
  if (entry.loading) return '计算中…';
  if (entry.error || entry.bytes == null) return '—';
  return formatBytes(entry.bytes) + (entry.partial ? '+' : '') + (entry.files ? ' · ' + Number(entry.files).toLocaleString('zh-CN') + ' 个文件' : '');
}
