// Runs synchronously in <head> before React mounts to avoid theme/accent flash (CSP-safe external script)
(function () {
  try {
    var theme = localStorage.getItem('proton_vpn_theme_pref') || 'dark';
    var resolved =
      theme === 'system'
        ? window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
          ? 'light'
          : 'dark'
        : theme;
    if (resolved !== 'dark' && resolved !== 'light' && resolved !== 'amoled') {
      resolved = 'dark';
    }
    var root = document.documentElement;
    root.setAttribute('data-theme', resolved);

    var accent = localStorage.getItem('proton_vpn_accent_pref');
    if (accent && /^#[0-9a-f]{6}$/i.test(accent)) {
      root.style.setProperty('--accent', accent);
    }
  } catch (_) {
    // Non-fatal in restricted contexts
  }
})();
