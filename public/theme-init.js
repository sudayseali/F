(function () {
  try {
    var saved =
      localStorage.getItem('payvora_theme') || localStorage.getItem('theme');
    var isDark = saved === 'dark';
    var root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      root.dataset.theme = 'dark';
      root.style.colorScheme = 'dark';
      root.style.backgroundColor = '#0B1120';
    } else {
      root.classList.remove('dark');
      root.dataset.theme = 'light';
      root.style.colorScheme = 'light';
      root.style.backgroundColor = '#F5F8FF';
    }
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0B1120' : '#F5F8FF');
    }
    var metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaScheme) {
      metaScheme.setAttribute('content', isDark ? 'dark' : 'light');
    }
  } catch (e) {
    document.documentElement.classList.remove('dark');
    document.documentElement.dataset.theme = 'light';
  }
})();
