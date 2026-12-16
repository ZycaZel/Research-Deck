/* Research Deck visitor counter: tells the site's own Worker that a page was viewed. No cookies;
   the Worker stores only daily counts and a daily-salted hash, never IP addresses. Your own visits
   (when signed in) are counted separately so they don't inflate the numbers. */
(function () {
  try {
    if (navigator.webdriver || location.protocol === 'file:') return;
    var send = function (p) {
      var t = ''; try { t = localStorage.getItem('rd-token') || ''; } catch (e) {}
      var app = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
      var h = { 'content-type': 'application/json' }; if (t) h.authorization = 'Bearer ' + t;
      fetch('/api/hit', { method: 'POST', keepalive: true, headers: h, body: JSON.stringify({ p: p, r: document.referrer, app: app }) }).catch(function () {});
    };
    var inApp = !/\/reports\//.test(location.pathname);
    var page = function () { if (!inApp) return location.pathname; var h = decodeURIComponent(location.hash.slice(1)); return '/' + (h ? '#' + (h.indexOf('n-') === 0 ? 'note' : h.indexOf('f-') === 0 ? 'search' : h.indexOf('s-') === 0 ? 'sector' : h) : ''); };
    send(page());
    if (inApp) window.addEventListener('hashchange', function () { send(page()); });
  } catch (e) {}
})();
