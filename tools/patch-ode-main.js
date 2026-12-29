'use strict';
/**
 * Shared, idempotent main-process patch used by both build.mjs (developer
 * drop-in build) and tools/patcher.js (installer/bootstrap overlay).
 *
 * 1. Controller icon: the official ODE main window is created without an
 *    explicit icon. On Windows its loading window, taskbar and Alt-Tab entry
 *    fall back to the official executable's shield icon. Giving the
 *    BrowserWindow our own controller .ico at creation time replaces that icon
 *    before the first paint, without modifying or redistributing ODE binaries.
 *
 * 2. Launcher activation (v1.14): when a second process is started with
 *    `--fullscreen` while ODE Game Center is already running, Electron's
 *    `second-instance` event receives the new process' argv. The original
 *    handler only focused the first window. We keep that behavior, and when
 *    `--fullscreen` is present we also show/restore the real main window and
 *    send `ode-launch-fullscreen` to its renderer, which enters the existing
 *    borderless fullscreen mode. Cold starts are handled in the renderer by
 *    reading the main-process argv (`remote.process.argv`).
 *
 * Both patches are applied independently, so an app.asar previously patched
 * with the icon only (up to v1.13) still receives the second-instance hook,
 * and running the patch again is a no-op.
 */
const ICON_MARKER = 'ode-game-center.ico';
const WINDOW_CREATE_PATTERN = /new r\.BrowserWindow\(\{width:1280,height:760,minWidth:1280,minHeight:760,transparent:!0,/;
const SECOND_INSTANCE_PATTERN = /r\.app\.on\("second-instance",\(e,t,a\)=>\{r\.BrowserWindow\.getAllWindows\(\)\.length>0&&"win32"===process\.platform&&r\.BrowserWindow\.getAllWindows\(\)\[0\]\.focus\(\)\}\)/;
const LAUNCH_MARKER = 'ode-launch-fullscreen';

function patchIcon(code) {
  if (code.includes(ICON_MARKER)) return code;
  const matches = code.match(new RegExp(WINDOW_CREATE_PATTERN.source, 'g')) || [];
  if (matches.length !== 1) throw new Error('ODE main window pattern not found exactly once (found ' + matches.length + ')');
  return code.replace(WINDOW_CREATE_PATTERN, function (prefix) {
    return prefix + 'icon:__dirname+"/ode-game-center.ico",';
  });
}

function patchSecondInstance(code) {
  if (code.includes(LAUNCH_MARKER)) return code;
  const matches = code.match(new RegExp(SECOND_INSTANCE_PATTERN.source, 'g')) || [];
  if (matches.length !== 1) throw new Error('ODE second-instance handler pattern not found exactly once (found ' + matches.length + ')');
  const replacement =
    'r.app.on("second-instance",(e,t,a)=>{' +
      'const fsReq=Array.isArray(t)&&t.indexOf("--fullscreen")>=0;' +
      'const w=(typeof Ja!=="undefined"&&Ja&&!Ja.isDestroyed())?Ja:r.BrowserWindow.getAllWindows()[0];' +
      'if(!w||w.isDestroyed())return;' +
      'if(!fsReq){if("win32"===process.platform)w.focus();return}' +
      'try{' +
        'if(w.isMinimized())w.restore();' +
        'w.show();w.focus();' +
        'const send=()=>{try{!w.isDestroyed()&&w.webContents.send("ode-launch-fullscreen")}catch(_){}};' +
        'w.webContents.isLoading()?w.webContents.once("did-finish-load",send):send();' +
      '}catch(_){}' +
    '})';
  return code.replace(SECOND_INSTANCE_PATTERN, replacement);
}

function patchBackground(source) {
  let code = String(source || '');
  if (!code) throw new Error('ODE background.js is empty');
  const before = code;
  code = patchIcon(code);
  code = patchSecondInstance(code);
  return { code: code, changed: code !== before };
}

module.exports = { patchBackground };
