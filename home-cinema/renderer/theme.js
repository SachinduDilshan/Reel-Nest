// ============================================================
// theme.js
// Light / Dark / Auto (Auto follows Windows). This file is loaded first,
// in the <head>, so the right colours are used from the very first paint.
// ============================================================

(function () {
  const KEY = 'theme';                 // saved choice: 'light' | 'dark' | 'system'
  const DEFAULT = 'dark';
  const CHOICES = ['light', 'dark', 'system'];

  const root = document.documentElement;
  const systemDark = matchMedia('(prefers-color-scheme: dark)');

  const saved = () => {
    try {
      const t = localStorage.getItem(KEY);
      return CHOICES.includes(t) ? t : DEFAULT;
    } catch {
      return DEFAULT;
    }
  };

  // Puts the theme on the page (<html data-theme="light|dark">) and marks the
  // chosen button in the sidebar.
  function apply() {
    const pref = saved();

    root.dataset.theme = pref === 'system'
      ? (systemDark.matches ? 'dark' : 'light')
      : pref;

    root.dataset.themePref = pref;

    document.querySelectorAll('#theme button').forEach(b => {
      const on = b.dataset.t === pref;

      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  // Tells the main process, so the window frame (title bar, window colour at
  // start-up, scroll bars) matches the choice.
  function tell() {
    try {
      if (window.api && api.setTheme) api.setTheme(saved()).catch(() => {});
    } catch {}
  }

  window.setTheme = function (pref) {
    if (!CHOICES.includes(pref)) return;

    try {
      localStorage.setItem(KEY, pref);
    } catch {}

    apply();
    tell();
  };

  // In Auto, follow Windows when it switches between light and dark.
  systemDark.addEventListener('change', apply);

  apply();

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('#theme button').forEach(b => {
      b.addEventListener('click', () => window.setTheme(b.dataset.t));
    });

    apply();
    tell();
  });
})();
