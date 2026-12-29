(function () {
  try {
    var pref = localStorage.getItem('bokhyllan_theme') || 'system';
    var isDark =
      pref === 'dark' ||
      (pref === 'system' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (isDark) {
      document.documentElement.classList.add('dark');
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', '#131816');
    }
  } catch (e) {}
})();
