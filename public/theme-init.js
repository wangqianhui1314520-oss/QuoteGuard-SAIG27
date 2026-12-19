(function () {
  try {
    var k = 'quoteguard-theme';
    var v = localStorage.getItem(k);
    if (v !== 'light' && v !== 'dark') {
      v = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.dataset.theme = v;
  } catch (e) {
    document.documentElement.dataset.theme = 'light';
  }
})();