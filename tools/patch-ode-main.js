'use strict';
/**
 * Shared, idempotent main-process patch used by both build.mjs (developer
 * drop-in build) and tools/patcher.js (installer/bootstrap overlay).
 *
 * The official ODE main window is created without an explicit icon. On
 * Windows its loading window, taskbar and Alt-Tab entry fall back to the
 * official executable's shield icon. Giving the BrowserWindow our own
 * controller .ico at creation time replaces that icon before the first paint,
 * without modifying or redistributing ODE binaries.
 */
function patchBackground(source) {
  const text = String(source || '');
  if (!text) throw new Error('ODE background.js is empty');
  if (text.includes('ode-game-center.ico')) return { code: text, changed: false };
  const pattern = /new r\.BrowserWindow\(\{width:1280,height:760,minWidth:1280,minHeight:760,transparent:!0,/;
  const matches = text.match(new RegExp(pattern.source, 'g')) || [];
  if (matches.length !== 1) throw new Error('ODE main window pattern not found exactly once (found ' + matches.length + ')');
  const code = text.replace(pattern, function (prefix) {
    return prefix + 'icon:__dirname+"/ode-game-center.ico",';
  });
  return { code: code, changed: true };
}

module.exports = { patchBackground };
