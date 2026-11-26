// Home-screen app support (PWA). Safe to load on every page.
// - registers the service worker (offline page only, no caching of content)
// - window.PWA tells pages how this device adds the site to the home screen
(function () {
  var deferred = null;
  var listeners = [];
  var ua = navigator.userAgent || '';
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/.test(ua);
  function standalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); // we show our own button at the right moment
    deferred = e;
    listeners.forEach(function (fn) { try { fn(); } catch (err) {} });
  });
  window.addEventListener('appinstalled', function () {
    deferred = null;
    listeners.forEach(function (fn) { try { fn(); } catch (err) {} });
  });

  window.PWA = {
    // 'installed' | 'prompt' (one-tap button) | 'ios' (Share → Add to Home Screen)
    // | 'menu' (Android browser menu) | 'none' (computer etc.: say nothing)
    mode: function () {
      if (standalone()) return 'installed';
      if (deferred) return 'prompt';
      if (isIOS) return 'ios';
      if (isAndroid) return 'menu';
      return 'none';
    },
    install: function () {
      if (!deferred) return Promise.resolve(false);
      var d = deferred; deferred = null;
      d.prompt();
      return d.userChoice.then(function (c) { return c && c.outcome === 'accepted'; }, function () { return false; });
    },
    onChange: function (fn) { listeners.push(fn); }
  };

  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {});
  });
})();
