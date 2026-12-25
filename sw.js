/* Service worker Japan Winter 2027
 * - App shell (HTML/JS/ikon) disimpan agar app terbuka instan & tanpa sinyal.
 * - Satu VERSION = satu set file yang utuh. Setiap rilis WAJIB menaikkan VERSION, karena file app hanya diambil saat pemasangan.
 * - Font Google disimpan saat pertama dipakai.
 * - Panggilan API Apps Script TIDAK pernah disimpan di sini (data trip, foto, dan PDF dikelola app di localStorage/IndexedDB). */
var VERSION = 'jp27-v2026.12.25-13';
var SHELL = ['./', './index.html', './app.js', './app.css', './interaktif.js', './interaktif.css', './layar.js', './layar.css',
  './pdfjs/pdf.min.js', './pdfjs/pdf.worker.min.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  var lama = false;
  e.waitUntil(caches.keys().then(function (keys) {
    var old = keys.filter(function (k) { return k !== VERSION && k.indexOf('jp27-') === 0; }); lama = old.length > 0;
    return Promise.all(old.map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }).then(function () { if (lama) return kabari(); }));
});

/* Beri tahu layar yang terbuka. Versi lama yang belum mengenal pesan ini dimuat ulang langsung dari sini. */
function kabari() {
  return self.clients.matchAll({ type: 'window' }).then(function (cs) {
    cs.forEach(function (c) {
      var ch = new MessageChannel(), t = setTimeout(function () {
        var u = new URL(c.url); u.searchParams.set('v', VERSION.slice(6));
        if (c.navigate) c.navigate(u.href).catch(function () {});
      }, 1500);
      ch.port1.onmessage = function () { clearTimeout(t); };
      c.postMessage({ t: 'jp27-baru', v: VERSION }, [ch.port2]);
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (/script\.google(usercontent)?\.com$/.test(url.hostname)) return; // API: selalu ke jaringan

  // Halaman app: dari cache versi ini (instan, tidak tercampur versi lain).
  if (req.mode === 'navigate' && url.origin === location.origin) {
    e.respondWith(caches.open(VERSION).then(function (c) {
      return c.match('./index.html').then(function (hit) {
        return hit || fetch(req).catch(function () { return new Response('Offline', { status: 503 }); });
      });
    }));
    return;
  }

  // File app sendiri: dari cache versi ini. Google Fonts: cache dulu, perbarui di belakang.
  if (url.origin === location.origin || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(VERSION).then(function (c) {
      return c.match(req).then(function (hit) {
        if (hit && url.origin === location.origin) return hit;
        var net = fetch(req).then(function (res) {
          if (res.ok || res.type === 'opaque') c.put(req, res.clone());
          return res;
        });
        if (hit) { net.catch(function () {}); return hit; }
        return net;
      });
    }));
  }
});
