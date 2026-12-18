// ============================================================
// main/theme.js
// Remembers the Light / Dark / Auto choice so the window frame
// (title bar, window colour while starting) matches the app.
// ============================================================

const path = require('path');
const fsp = require('fs/promises');
const { app, ipcMain, nativeTheme } = require('electron');

const THEMES = ['light', 'dark', 'system'];
const DEFAULT = 'dark';

const themeFile = () => path.join(app.getPath('userData'), 'theme.json');

async function loadTheme() {
  try {
    const saved = JSON.parse(await fsp.readFile(themeFile(), 'utf8')).theme;

    return THEMES.includes(saved) ? saved : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

// Called once at start-up, before the window is created.
async function applySavedTheme() {
  nativeTheme.themeSource = await loadTheme();
}

// Called when the user picks a theme in the sidebar.
async function saveTheme(theme) {
  if (!THEMES.includes(theme)) return false;

  nativeTheme.themeSource = theme;

  await fsp.writeFile(themeFile(), JSON.stringify({ theme }));

  return true;
}

// The "theme:set" request from the window. Safe to call even if another file
// already registered it.
function registerThemeIpc() {
  ipcMain.removeHandler('theme:set');
  ipcMain.handle('theme:set', (_event, theme) => saveTheme(theme));
}

// The window's colour while the page is still loading.
const windowBackground = () =>
  nativeTheme.shouldUseDarkColors ? '#0e0e11' : '#f6f6f8';

module.exports = { applySavedTheme, saveTheme, registerThemeIpc, windowBackground };