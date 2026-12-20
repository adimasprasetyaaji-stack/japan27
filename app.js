/* Japan Winter 2027 · aplikasi keluarga (PWA, offline-first)
 * - Tidak ada data trip di file ini. Data rencana diambil dari Apps Script (Api.gs) yang membaca
 *   japan27-trip-data.json di Google Drive, lalu disimpan di HP agar tetap jalan tanpa sinyal.
 * - Perubahan dari HP (selesai, catatan, pengeluaran, foto, PDF) masuk antrean dan dikirim saat online.
 *   Bila HP lain mengubah item yang sama, aplikasi menanyakan versi mana yang dipakai.
 */
(function () {
  'use strict';
  var APP_VERSION = '2026.12.20-1';
  var K = { cfg: 'jp27_api_cfg_v1', dev: 'jp27_device_v1', trip: 'jp27_trip_v2', state: 'jp27_state_v2', queue: 'jp27_queue_v2', exp: 'jp27_expenses_v2', srvExp: 'jp27_srv_expenses_v2', ui: 'jp27_ui_v2' };
  var TZ = 'Asia/Tokyo';
  var KAT = ['Hotel', 'Tiket & atraksi', 'Makan', 'Transport', 'Pesawat', 'Purchase', 'Data package', 'Clothing', 'Souvenir', 'Taxes'];
  var KATCOL = { Hotel: '#253A66', 'Tiket & atraksi': '#C8452D', Makan: '#E39A2D', Transport: '#1F7A8C', Pesawat: '#6B4FA0', Purchase: '#8A4B0F', 'Data package': '#4C8BD6', Clothing: '#2E7D5B', Souvenir: '#D46A9F', Taxes: '#7A8396', 'Lain-lain': '#B5BCCA' };
  var KAT_OLD = { Akomodasi: 'Hotel', 'Pesawat domestik': 'Pesawat', 'Belanja & oleh-oleh': 'Purchase' };
  var UNPLANNED = ['Purchase', 'Data package', 'Clothing', 'Souvenir', 'Taxes'];
  var SUMBER = [['cash', 'Cash'], ['cc', 'Kartu kredit'], ['debit', 'Debit'], ['ic', 'Suica/IC'], ['qr', 'QR']];
  var WD = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  /* ------------------------------------------------------------ util */
  function lsGet(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('Memori HP penuh: sebagian data tidak tersimpan.'); return false; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function yen(n) { return '¥' + Math.round(n || 0).toLocaleString('id-ID'); }
  function rp(n) { return 'Rp' + (Math.round((n || 0) / 1000) * 1000).toLocaleString('id-ID'); }
  function distM(a, b) { if (!a || !b || !a.lat || !b.lat) return null; var R = 6371000, r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lng - a.lng) * r; var x = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) * Math.sin(dn / 2); return 2 * R * Math.asin(Math.sqrt(x)); }
  function distTxt(a, b) { var d = distM(a, b); if (d == null) return ''; return '± ' + (d < 1000 ? (Math.round(d / 10) * 10) + ' m' : (d < 10000 ? (d / 1000).toFixed(1).replace('.', ',') : Math.round(d / 1000).toLocaleString('id-ID')) + ' km') + ' dari lokasi sebelumnya'; }
  function hid(s) { var x = 5381; for (var i = 0; i < s.length; i++) { var c = s.codePointAt(i); if (c > 0xffff) i++; x = ((x << 5) + x + c) >>> 0; } return 'b' + x.toString(36); }
  function nowISO() { return new Date().toISOString(); }
  function tokyoMD() {
    var p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    var o = {}; p.forEach(function (x) { o[x.type] = x.value; });
    return { iso: o.year + '-' + o.month + '-' + o.day, md: o.month + '-' + o.day };
  }
  function mdLabel(md) { var d = new Date(Date.UTC(2027, +md.slice(0, 2) - 1, +md.slice(3))); return WD[d.getUTCDay()] + ' ' + (+md.slice(3)) + ' ' + MON[d.getUTCMonth()]; }
  function toast(t) { var el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(function () { el.hidden = true; }, 3200); }
  var CHK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4L19 7.5"/></svg>';
  var CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

  /* Teks dari artifact boleh berisi <a>/<b>; selain itu dibuang. Tautan hanya https. */
  function rich(html) {
    var doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
    function walk(n) {
      var out = '';
      n.childNodes.forEach(function (c) {
        if (c.nodeType === 3) { out += esc(c.nodeValue); return; }
        if (c.nodeType !== 1) return;
        var tag = c.tagName.toLowerCase(), inner = walk(c);
        if (tag === 'a') { var h = c.getAttribute('href') || ''; out += /^https:\/\//i.test(h) ? '<a href="' + esc(h) + '" target="_blank" rel="noopener">' + inner + '</a>' : inner; }
        else if (tag === 'b' || tag === 'strong') out += '<b>' + inner + '</b>';
        else if (tag === 'br') out += '<br>';
        else out += inner;
      });
      return out;
    }
    return walk(doc.body.firstChild);
  }
  function plain(html) { var d = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html'); return d.body.textContent || ''; }

  /* ------------------------------------------------------------ penyimpanan file (IndexedDB) */
  var idb = null;
  function db() {
    if (idb) return idb;
    idb = new Promise(function (res, rej) {
      var r = indexedDB.open('jp27', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('files', { keyPath: 'lid' }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return idb;
  }
  function fput(rec) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction('files', 'readwrite'); t.objectStore('files').put(rec); t.oncomplete = function () { res(rec); }; t.onerror = function () { rej(t.error); }; }); }); }
  function fget(lid) { return db().then(function (d) { return new Promise(function (res) { var q = d.transaction('files').objectStore('files').get(lid); q.onsuccess = function () { res(q.result || null); }; q.onerror = function () { res(null); }; }); }); }
  function fall() { return db().then(function (d) { return new Promise(function (res) { var q = d.transaction('files').objectStore('files').getAll(); q.onsuccess = function () { res(q.result || []); }; q.onerror = function () { res([]); }; }); }); }
  function b64ToBlob(b64, mime) { var bin = atob(b64), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: mime }); }
  function blobToB64(blob) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(',')[1] || ''); }; r.onerror = rej; r.readAsDataURL(blob); }); }

  /* ------------------------------------------------------------ konfigurasi & API */
  var cfg = lsGet(K.cfg, null); if (cfg && !(cfg.url && cfg.token)) cfg = null;
  var dev = lsGet(K.dev, null); if (!dev) { dev = { id: uid(), name: 'HP ' + Math.random().toString(36).slice(2, 5).toUpperCase() }; lsSet(K.dev, dev); }
  function b64u(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64u(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return decodeURIComponent(escape(atob(s))); }
  function makeCode(c) { return 'JP27-' + b64u(JSON.stringify({ u: c.url, t: c.token })); }
  function readCode(s) { var m = String(s || '').trim().match(/JP27-([A-Za-z0-9_-]+)/); if (!m) return null; try { var o = JSON.parse(unb64u(m[1])); return o.u && o.t ? { url: o.u, token: o.t } : null; } catch (e) { return null; } }
  function validUrl(u) { return /^https:\/\/script\.google(usercontent)?\.com\/.+\/exec(\?.*)?$/.test(String(u || '').trim()); }
  function api(c, fn, args, ms) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 30000);
    return fetch(c.url, { method: 'POST', redirect: 'follow', cache: 'no-store', signal: ctl ? ctl.signal : undefined,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: c.token, fn: fn, args: args || {} })
    }).then(function (r) { clearTimeout(timer); if (!r.ok) throw new Error('Server ' + r.status); return r.text(); })
      .then(function (txt) {
        var d; try { d = JSON.parse(txt); } catch (e) { throw new Error('Balasan bukan JSON: cek deployment "Who has access: Anyone".'); }
        if (!d.ok) { var er = new Error(d.error || 'Gagal'); er.code = d.code; throw er; }
        return d.result;
      }, function (e) { clearTimeout(timer); throw new Error(e && e.name === 'AbortError' ? 'Waktu habis (sinyal lemah?)' : 'Offline / tidak tersambung'); });
  }

  /* ------------------------------------------------------------ data */
  var T = lsGet(K.trip, null);                 // { version, trip, at }
  var S = lsGet(K.state, { items: {} });       // state server terakhir
  var Q = lsGet(K.queue, []);                  // antrean perubahan
  var EXP = lsGet(K.exp, []);                  // pengeluaran dari HP ini (synced:true setelah masuk Sheet)
  var SEXP = lsGet(K.srvExp, []);              // semua baris Pengeluaran dari Sheet
  var UI = lsGet(K.ui, { filter: 'all', sup: true, open: {} });
  var net = { busy: false, last: null, err: '' };
  var conflicts = [];
  var D = null;                                // indeks turunan dari trip

  function build() {
    if (!T || !T.trip) { D = null; return; }
    var t = T.trip, pts = t.points || [];
    var byKey = {}, days = {};
    pts.forEach(function (p) { if (!p.key) p.key = hid(p.n); byKey[p.key] = p; if (p.t) (days[p.t.slice(0, 5)] = days[p.t.slice(0, 5)] || []).push(p); });
    var mds = Object.keys((t.days && t.days.sub) || {}).concat(Object.keys(days)).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort();
    mds.forEach(function (md) { (days[md] = days[md] || []).sort(function (a, b) { return a.t.localeCompare(b.t); }); });
    // nama hotel per kode, dari kartu booking artifact
    var hotels = {};
    ((t.bookings && t.bookings.anc) || []).forEach(function (a) {
      var m = a.title.match(/H0\d/); if (!m || a.title.indexOf('⚓') < 0) return;
      var jp = a.jp || '', cut = jp.search(/[\u3000-\u9fff]/);
      hotels[m[0]] = { code: m[0], name: cut > 0 ? jp.slice(0, cut).trim() : jp, addr: cut > 0 ? jp.slice(cut).trim() : '', city: a.title.replace('⚓', '').split('·')[0].trim(), fields: a.fields, tag: a.tag, title: a.title };
    });
    var anchorHotel = {}; Object.keys(t.anchors || {}).forEach(function (k) { var nm = t.anchors[k].name; Object.keys(hotels).forEach(function (c) { if (hotels[c].name.indexOf(nm.split(' ')[0]) >= 0 && (nm.indexOf('APA') < 0 || hotels[c].name.indexOf('APA') >= 0)) anchorHotel[k] = hotels[c]; }); if (!anchorHotel[k]) anchorHotel[k] = { name: nm, addr: '', fields: [] }; });
    D = { t: t, pts: pts, byKey: byKey, days: days, mds: mds, hotels: hotels, anchorHotel: anchorHotel, fx: t.fx_rate || 112.84 };
  }
  /* Tampilkan nama hotel, bukan kode H0x */
  function hotelize(s) {
    s = String(s || '');
    if (!D) return s;
    return s.replace(/\bH0(\d)\b\s*/g, function (m, d) {
      var h = D.hotels['H0' + d]; if (!h) return '';
      var first = h.name.split(' ')[0];
      var rest = s.slice(s.indexOf(m) + m.length);
      return rest.indexOf(first) === 0 || rest.indexOf(first.slice(0, 4)) === 0 ? '' : h.name + ' ';
    }).replace(/\(\s*\)/g, '').trim();
  }
  function hotelOfDay(md) { var a = D && D.t.days && D.t.days.anchor && D.t.days.anchor[md]; return a ? D.anchorHotel[a] : null; }

  /* nilai efektif = antrean lokal (belum terkirim) di atas state server */
  function sv(path) {
    for (var i = Q.length - 1; i >= 0; i--) if (Q[i].type === 'state' && Q[i].path === path) return Q[i].value;
    var it = S.items && S.items[path]; return it ? it.value : undefined;
  }
  function setSv(path, value) {
    var base = S.items && S.items[path] ? S.items[path].at : null;
    var ex = null; Q.forEach(function (q) { if (q.type === 'state' && q.path === path) ex = q; });
    if (ex) { ex.value = value; ex.at = nowISO(); }
    else Q.push({ type: 'state', id: uid(), path: path, value: value, base: base, by: dev.id, byName: dev.name, at: nowISO() });
    lsSet(K.queue, Q); soon();
  }

  /* ------------------------------------------------------------ sinkron */
  var soonT = null;
  function soon() { clearTimeout(soonT); soonT = setTimeout(sync, 1500); renderBadge(); }
  function pending() { return Q.length + EXP.filter(function (e) { return !e.synced; }).length; }
  function sync() {
    if (!cfg || net.busy) return Promise.resolve();
    if (!navigator.onLine) { renderBadge(); return Promise.resolve(); }
    net.busy = true; net.err = ''; renderBadge();
    var p = Promise.resolve();
    // 1. upload file baru
    p = p.then(function () { return fall(); }).then(function (files) {
      return files.filter(function (f) { return !f.rid && f.blob; }).reduce(function (pp, f) {
        return pp.then(function () { return blobToB64(f.blob); }).then(function (b64) {
          return api(cfg, 'uploadFile', { name: f.name, mime: f.mime, base64: b64, kind: f.kind }, 120000);
        }).then(function (r) { f.rid = r.id; return fput(f); });
      }, Promise.resolve());
    });
    // 2. pengeluaran
    p = p.then(function () {
      var rows = EXP.filter(function (e) { return !e.synced; });
      if (!rows.length) return;
      return api(cfg, 'addExpense', { rows: rows.map(function (e) { return { id: e.id, tanggal: e.tanggal, item: e.item, kategori: e.kategori, nominal: e.nominal, currency: e.currency, bayar: e.bayar, kota: e.kota, catatan: (e.bayar === 'cc' ? '[CC] ' : e.bayar === 'debit' ? '[Debit] ' : '') + (e.catatan || ''), key: e.key }; }) })
        .then(function (r) { (r.written || []).forEach(function (id) { EXP.forEach(function (e) { if (e.id === id) e.synced = true; }); }); lsSet(K.exp, EXP); });
    });
    // 3. perubahan state (lid foto/PDF diganti id Drive)
    p = p.then(function () { return fall(); }).then(function (files) {
      var rid = {}; files.forEach(function (f) { if (f.rid) rid[f.lid] = f.rid; });
      var send = [];
      Q.forEach(function (q) {
        if (q.type !== 'state') return;
        var v = q.value, ok = true;
        if (Array.isArray(v)) v = v.map(function (x) { if (x && x.lid && !x.rid) { if (rid[x.lid]) return Object.assign({}, x, { rid: rid[x.lid] }); ok = false; } return x; });
        if (ok) send.push({ id: q.id, path: q.path, value: v, base: q.base, by: q.by, byName: q.byName, at: q.at, force: !!q.force });
      });
      if (!send.length) return;
      return api(cfg, 'setState', { changes: send }).then(function (r) {
        var done = {}; (r.applied || []).forEach(function (id) { done[id] = true; });
        (r.conflicts || []).forEach(function (c) { done[c.change.id] = true; conflicts.push(c); });
        Q = Q.filter(function (q) { return !done[q.id]; }); lsSet(K.queue, Q);
        S = r.state || S; lsSet(K.state, S);
      });
    });
    // 4. ambil data terbaru
    p = p.then(function () {
      return api(cfg, 'getTripData', { since: T ? T.version : '' }, 45000).then(function (r) {
        if (!r.unchanged) { T = { version: r.version, trip: r.trip, at: nowISO() }; lsSet(K.trip, T); build(); }
        else if (T) { T.at = nowISO(); lsSet(K.trip, T); }
      });
    }).then(function () { return api(cfg, 'getState', {}).then(function (st) { S = st || S; lsSet(K.state, S); }); })
      .then(function () { return api(cfg, 'getExpenses', {}).then(function (r) { SEXP = r.rows || []; lsSet(K.srvExp, SEXP); EXP.forEach(function (e) { if (e.synced && SEXP.some(function (x) { return x.appId === e.id; })) e.inSheet = true; }); EXP = EXP.filter(function (e) { return !e.inSheet; }); lsSet(K.exp, EXP); }); });
    return p.then(function () { net.last = nowISO(); }, function (e) {
      net.err = e.message; if (e.code === 'auth') openSetup('Token ditolak server. Tempel kode setup yang baru.');
    }).then(function () { net.busy = false; renderBadge(); prefetch(); if (conflicts.length) showConflict(); else render(); });
  }
  /* unduh foto/PDF dari HP lain agar bisa dibuka offline */
  function prefetch() {
    if (!cfg || !navigator.onLine) return;
    var want = [];
    Object.keys(S.items || {}).forEach(function (p) { if (/^(photos|pdfs)\//.test(p)) (S.items[p].value || []).forEach(function (x) { if (x && x.rid) want.push(x); }); });
    fall().then(function (files) {
      var have = {}; files.forEach(function (f) { if (f.rid && f.blob) have[f.rid] = true; });
      want.filter(function (x) { return !have[x.rid]; }).slice(0, 6).reduce(function (pp, x) {
        return pp.then(function () { return api(cfg, 'getFile', { id: x.rid }, 120000); }).then(function (r) {
          return fput({ lid: x.lid || ('r-' + x.rid), rid: x.rid, name: r.name, mime: r.mime, blob: b64ToBlob(r.base64, r.mime), kind: /pdf/.test(r.mime) ? 'pdf' : 'photo' });
        }).catch(function () {});
      }, Promise.resolve());
    });
  }
  function showConflict() {
    var c = conflicts[0]; if (!c) { render(); return; }
    var what = c.change.path.split('/')[0], key = c.change.path.split('/').slice(1).join('/');
    var p = D && D.byKey[key], label = { done: 'status selesai', note: 'catatan', photos: 'foto referensi', pdfs: 'PDF booking' }[what] || what;
    var show = function (v) { return what === 'done' ? (v ? 'Selesai' : 'Belum') : Array.isArray(v) ? v.length + ' file' : (v || '(kosong)'); };
    sheet('<div class="hd"><b>Dua HP mengubah ' + esc(label) + '</b></div>' +
      '<p class="sub">' + esc(p ? hotelize(p.n) : key) + '</p>' +
      '<div class="card" style="background:var(--bg)"><p class="lbl">Versi HP ini</p><p style="margin:0">' + esc(show(c.change.value)) + '</p></div>' +
      '<div class="card" style="background:var(--bg)"><p class="lbl">Versi ' + esc(c.server.byName || 'HP lain') + '</p><p style="margin:0">' + esc(show(c.server.value)) + '</p></div>' +
      '<div class="grid2"><button class="btn" id="cfOther">Pakai versi HP lain</button><button class="btn pri" id="cfMine">Pakai versi saya</button></div>', function (m) {
        $('#cfOther', m).onclick = function () { conflicts.shift(); closeModal(); showConflict(); };
        $('#cfMine', m).onclick = function () { conflicts.shift(); Q.push(Object.assign({}, c.change, { type: 'state', id: uid(), force: true, at: nowISO() })); lsSet(K.queue, Q); closeModal(); soon(); showConflict(); };
      });
  }

  /* ------------------------------------------------------------ kerangka layar */
  function badge() {
    if (!cfg) return '<span class="badge b-off">Belum tersambung</span>';
    if (net.busy) return '<span class="badge b-sync">Menyinkron…</span>';
    var n = pending();
    if (!navigator.onLine) return '<span class="badge b-off">Offline' + (n ? ' · ' + n + ' menunggu' : '') + '</span>';
    if (net.err) return '<button class="badge b-off" data-act="sync">Gagal sinkron · ulangi</button>';
    return '<button class="badge b-ok" data-act="sync">' + (n ? n + ' menunggu' : 'Online · tersinkron') + '</button>';
  }
  function renderBadge() { $$('.js-badge').forEach(function (el) { el.innerHTML = badge(); }); }
  function hdr(eyebrow, title, extra, back) {
    return '<header class="hdr"><div class="top">' + (back ? '<a class="back" href="' + back[0] + '">‹ ' + esc(back[1]) + '</a>' : '<span class="eyebrow">' + esc(eyebrow) + '</span>') + '<span class="js-badge">' + badge() + '</span></div><h1>' + esc(title) + '</h1>' + (extra || '') + '</header>';
  }
  function needData() {
    if (D) return '';
    if (!cfg) return hdr('Japan Winter 2027', 'Selamat datang') + '<div class="wrap"><div class="card"><p class="ti">Sambungkan aplikasi dulu</p><p class="sub">Tempel kode setup JP27-… dari Apps Script atau dari HP pasangan. Data trip tidak disimpan di website ini.</p><button class="btn pri" data-act="setup">Sambungkan</button></div></div>';
    return hdr('Japan Winter 2027', 'Memuat data…') + '<div class="wrap"><div class="card"><p class="sub">' + (net.err ? esc(net.err) : 'Mengambil data trip pertama kali. Setelah ini aplikasi bisa dibuka tanpa sinyal.') + '</p><button class="btn" data-act="sync">Coba lagi</button></div></div>';
  }

  /* ------------------------------------------------------------ Jadwal */
  function supRows(md) {
    var out = [];
    (D.t.wc || []).forEach(function (x) { if (x.t && x.t.slice(0, 5) === md) out.push({ t: x.t, kind: 'wc', x: x }); });
    (D.t.mus || []).forEach(function (x) { if (x.t && x.t.slice(0, 5) === md) out.push({ t: x.t, kind: 'mus', x: x }); });
    return out;
  }
  function actRow(p, prev) {
    var done = !!sv('done/' + p.key), dt = distTxt(prev, p);
    return '<div class="row' + (done ? ' done' : '') + '"><span class="t">' + esc(p.t.slice(6)) + '</span><a class="c" href="#detail/' + encodeURIComponent(p.key) + '" style="text-decoration:none;color:inherit"><span class="n">' + esc(hotelize(p.n)) + (p.k === 'idea' ? ' (opsional)' : '') + '</span>' + (dt ? '<span class="s dist">' + dt + '</span>' : '') +
      (sv('note/' + p.key) ? '<span class="s">Catatan: ' + esc(sv('note/' + p.key)) + '</span>' : '') + '</a>' +
      '<button class="chk" aria-pressed="' + done + '" aria-label="Tandai selesai" data-act="done" data-key="' + esc(p.key) + '">' + CHK + '</button></div>';
  }
  function dayBody(md) {
    var items = (D.days[md] || []).map(function (p) { return { t: p.t, kind: 'act', p: p }; });
    if (UI.sup) items = items.concat(supRows(md));
    items.sort(function (a, b) { return a.t === b.t ? (a.kind === 'act' ? -1 : 1) : a.t.localeCompare(b.t); });
    var last = null;
    var h = items.map(function (it) {
      if (it.kind === 'act') { var r = actRow(it.p, last); if (it.p.lat) last = it.p; return r; }
      var x = it.x;
      return '<div class="sup"><span class="t">' + esc(it.t.slice(6)) + '</span><span class="tag ' + it.kind + '">' + (it.kind === 'wc' ? 'WC' : 'Salat') + '</span><span style="flex:1"><span class="n" style="display:block;font-size:13.5px;font-weight:500">' + esc(hotelize(x.n)) + '</span><span class="s" style="display:block;font-size:12px;color:var(--muted)">' + esc(hotelize(x.note)) + ' · ' + esc(x.v || '') + '</span>' +
        '<a href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(x.q || x.n) + '" target="_blank" rel="noopener" style="font-size:12px;font-weight:600">Maps ↗</a></span></div>';
    }).join('');
    var rest = (D.t.rest || {})[md] || [];
    if (UI.sup && rest.length) h += '<div class="rest"><p class="lbl">Tempat istirahat kalau anak capek</p><ul>' + rest.map(function (r) { return '<li><b>' + esc(r[0]) + '</b> · ' + esc(r[1]) + ' <a href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(r[0]) + '" target="_blank" rel="noopener">Maps ↗</a></li>'; }).join('') + '</ul></div>';
    if (UI.sup && !supRows(md).some(function (s) { return s.kind === 'mus'; })) h += '<p class="small" style="margin:6px 0 4px">Musala belum ada di data hari ini.</p>';
    return h;
  }
  function vJadwal() {
    var nd = needData(); if (nd) return nd;
    var today = tokyoMD().md, inTrip = D.mds.indexOf(today) >= 0;
    var mds = UI.filter === 'today' ? (inTrip ? [today] : []) : D.mds;
    var h = hdr('Japan Winter 2027 · ' + mdLabel(D.mds[0]) + '–' + mdLabel(D.mds[D.mds.length - 1]), 'Jadwal');
    h += '<div class="chips"><button class="chip" data-act="filter" data-v="today" aria-pressed="' + (UI.filter === 'today') + '">Hari ini</button><button class="chip" data-act="filter" data-v="all" aria-pressed="' + (UI.filter !== 'today') + '">All</button><button class="chip sup" data-act="sup" aria-pressed="' + !!UI.sup + '">' + (UI.sup ? '✓ ' : '') + 'Toilet · musala · istirahat</button></div><div class="wrap">';
    if (!mds.length) h += '<div class="card"><p class="ti">Hari ini belum masuk masa trip</p><p class="sub">Trip ' + esc(mdLabel(D.mds[0])) + ' sampai ' + esc(mdLabel(D.mds[D.mds.length - 1])) + '. Pilih All untuk melihat semua hari.</p></div>';
    mds.forEach(function (md) {
      var i = D.mds.indexOf(md), acts = D.days[md] || [], doneN = acts.filter(function (p) { return sv('done/' + p.key); }).length;
      var open = md === today || UI.filter === 'today' || UI.open[md];
      var hot = hotelOfDay(md), w = supRows(md), nWc = w.filter(function (x) { return x.kind === 'wc'; }).length;
      h += '<section class="day' + (open ? ' open' : '') + (md === today ? ' today' : '') + '"><button class="dayh" data-act="day" data-md="' + md + '" aria-expanded="' + !!open + '"><span class="no">H' + (i + 1) + '</span><span class="body"><span class="ti" style="display:block">' + esc(mdLabel(md)) + (md === today ? ' · hari ini' : '') + '</span>' +
        '<span class="sub" style="display:block">' + acts.length + ' kegiatan' + (doneN ? ' · ' + doneN + ' selesai' : '') + ' · ' + nWc + ' toilet · ' + (w.length - nWc) + ' musala · ' + ((D.t.rest || {})[md] || []).length + ' tempat istirahat</span>' +
        (open ? (hot ? '<span class="sub" style="display:block">Malam ini: ' + esc(hot.name) + '</span>' : '') : '<span class="sub" style="display:block;color:var(--ink)">' + esc(hotelize((D.t.days.sub || {})[md] || '')) + '</span>') + '</span>' + CHEV + '</button>' +
        (open ? '<div class="acts">' + dayBody(md) + '</div>' : '') + '</section>';
    });
    return h + '</div>';
  }

  /* ------------------------------------------------------------ Detail */
  function prevOf(p) {
    var arr = D.days[p.t.slice(0, 5)] || [], i = arr.indexOf(p);
    return i > 0 ? arr[i - 1] : null;
  }
  function expFor(key) {
    var list = SEXP.filter(function (x) { return x.key === key; }).map(function (x) { return { yen: x.yen, item: x.item, bayar: x.bayar }; });
    EXP.forEach(function (e) { if (e.key === key) list.push({ yen: e.currency === 'IDR' ? e.nominal / D.fx : e.nominal, item: e.item, pending: !e.synced }); });
    return list;
  }
  function vDetail(key) {
    var nd = needData(); if (nd) return nd;
    var p = D.byKey[key]; if (!p) return hdr('', 'Tidak ditemukan', '', ['#jadwal', 'Jadwal']) + '<div class="empty">Kegiatan ini tidak ada lagi di data terbaru.</div>';
    var I = p.info || {}, md = p.t ? p.t.slice(0, 5) : '';
    var h = hdr('', hotelize(p.n), '<span class="meta">' + esc(md ? mdLabel(md) + ' · ' + p.t.slice(6) : '') + (p.k === 'idea' ? ' · opsional' : '') + '</span>', ['#jadwal', 'Jadwal']) + '<div class="wrap">';
    if (p.note) h += '<div class="card"><p class="lbl">Catatan</p><p style="margin:0">' + rich(hotelize(p.note)) + '</p></div>';
    var secs = [['DESKRIPSI', '#253A66', I.d], ['FOTO IKONIK', '#8A4B0F', I.f], ['MUST SEE', '#9B2C1C', I.m], ['RUTE &amp; BIAYA', '#1F5C99', I.r], ['AKSES STROLLER', '#2E7D5B', I.a], ['TIKET MASUK', '#5B3A8C', I.t]];
    var sh = secs.filter(function (s) { return s[2] && s[2] !== '—'; }).map(function (s) {
      var extra = '';
      if (s[0] === 'FOTO IKONIK') extra = ' <a href="https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(p.n.replace(/\(.*?\)/g, '') + ' Japan') + '" target="_blank" rel="noopener">Lihat foto ↗</a>';
      if (s[0] === 'AKSES STROLLER' && p.gwr) extra = '<span style="display:block;margin-top:6px;background:#F3F6FB;border-radius:8px;padding:6px 8px;font-size:13px"><b>Google Maps ♿</b> (dicek 11 Nov dari titik sebelumnya atau hotel): ' + rich(hotelize(p.gwr)) + '</span>';
      return '<div class="sec"><h3 style="color:' + s[1] + '">' + s[0] + '</h3><p>' + rich(hotelize(s[2])) + extra + '</p></div>';
    }).join('');
    if (p.route) sh += '<div class="sec"><h3 style="color:#1F5C99">RUTE DARI TITIK SEBELUMNYA</h3><p>' + rich(hotelize(p.route)) + '</p></div>';
    if (sh) h += '<div class="card" style="gap:0">' + sh + '<p class="small" style="margin:8px 0 0">Biaya per orang (dewasa / anak). ESTIMASI per Nov 2026 kecuali disebut sumbernya.</p></div>';
    // foto referensi
    var photos = sv('photos/' + key) || [];
    h += '<div class="card"><p class="lbl">Foto referensi (untuk ditiru)</p><div class="grid3" id="refgrid">' +
      photos.map(function (x, i) { return '<button class="thumb" data-act="photo" data-key="' + esc(key) + '" data-i="' + i + '" data-lid="' + esc(x.lid || '') + '" data-rid="' + esc(x.rid || '') + '"><span>' + esc(x.note || x.name || 'Foto') + '</span></button>'; }).join('') +
      '<label class="add"><b>+</b>Upload foto<input type="file" accept="image/*" hidden data-act="addphoto" data-key="' + esc(key) + '"></label></div>' +
      '<p class="small" style="margin:0">Foto disimpan di HP (bisa dilihat tanpa sinyal), lalu dikirim ke Drive dan HP kedua saat ada sinyal.</p></div>';
    // data perjalanan
    var prev = prevOf(p), hot = hotelOfDay(md), c = p.planc || [0, 0, 0], ex = expFor(key), act = ex.reduce(function (s, x) { return s + (x.yen || 0); }, 0);
    h += '<div class="card" style="gap:0">' +
      '<div class="kv"><span class="k">Dari</span><span class="v">' + esc(prev ? hotelize(prev.n) + ' (' + prev.t.slice(6) + ')' : (hot ? 'Hotel: ' + hot.name : '—')) + '</span></div>' +
      '<div class="kv"><span class="k">Biaya plan</span><span class="v num">Transport ' + yen(c[0]) + ' · tiket ' + yen(c[1]) + ' · makan ' + yen(c[2]) + ' <span class="small">(keluarga, ESTIMASI)</span>' + ((D.t.plannote || {})[p.n] ? '<br><span class="small">' + esc(hotelize(D.t.plannote[p.n])) + '</span>' : '') + '</span></div>' +
      '<div class="kv"><span class="k">Aktual</span><span class="v num">' + (ex.length ? yen(act) + ' · ' + ex.length + ' transaksi' + (ex.some(function (x) { return x.pending; }) ? ' (sebagian menunggu sinyal)' : '') : '<span class="small">Belum dicatat</span>') + '</span></div>' +
      '<div class="kv" style="flex-direction:column;gap:6px"><span class="k">Catatan saya</span><textarea data-act="note" data-key="' + esc(key) + '" placeholder="Tulis catatan…">' + esc(sv('note/' + key) || '') + '</textarea></div></div>';
    var done = !!sv('done/' + key);
    h += '<div class="grid2"><a class="btn" target="_blank" rel="noopener" href="' + (prev && prev.lat ? 'https://www.google.com/maps/dir/?api=1&origin=' + prev.lat + ',' + prev.lng + '&destination=' + p.lat + ',' + p.lng + '&travelmode=transit' : 'https://www.google.com/maps/search/?api=1&query=' + p.lat + ',' + p.lng) + '">Buka Maps</a>' +
      '<button class="btn ' + (done ? '' : 'ok') + '" data-act="done" data-key="' + esc(key) + '">' + (done ? 'Batalkan selesai' : 'Tandai selesai') + '</button></div>' +
      '<a class="btn pri" href="#budget/new/' + encodeURIComponent(key) + '">+ Catat pengeluaran untuk kegiatan ini</a></div>';
    return h;
  }

  /* ------------------------------------------------------------ Peta */
  function vPeta(arg) {
    var nd = needData(); if (nd) return nd;
    var today = tokyoMD().md, md = arg || (D.mds.indexOf(today) >= 0 ? today : D.mds[0]);
    var pts = (D.days[md] || []).filter(function (p) { return p.lat; }), sup = UI.sup ? supRows(md).map(function (s) { return s.x; }).filter(function (x) { return x.lat; }) : [];
    var all = pts.concat(sup), h = hdr('H' + (D.mds.indexOf(md) + 1) + ' · ' + mdLabel(md), 'Peta hari ini');
    h += '<div class="chips scroll">' + D.mds.map(function (m, i) { return '<a class="chip" style="text-decoration:none;color:inherit" href="#peta/' + m + '" aria-pressed="' + (m === md) + '">H' + (i + 1) + '</a>'; }).join('') + '</div><div class="wrap">';
    if (all.length) {
      var la = all.map(function (p) { return p.lat; }), ln = all.map(function (p) { return p.lng; });
      var a0 = Math.min.apply(null, la), a1 = Math.max.apply(null, la), b0 = Math.min.apply(null, ln), b1 = Math.max.apply(null, ln);
      var W = 340, H = 240, pad = 24, kx = Math.cos((a0 + a1) / 2 * Math.PI / 180);
      var sx = (b1 - b0) * kx || 0.01, sy = (a1 - a0) || 0.01, s = Math.min((W - 2 * pad) / sx, (H - 2 * pad) / sy);
      var X = function (p) { return pad + ((p.lng - b0) * kx) * s + ((W - 2 * pad) - sx * s) / 2; }, Y = function (p) { return H - pad - (p.lat - a0) * s - ((H - 2 * pad) - sy * s) / 2; };
      var svg = '<svg class="map" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Sebaran titik hari ini">';
      if (pts.length > 1) svg += '<polyline fill="none" stroke="#9AA6BC" stroke-width="1.5" stroke-dasharray="4 3" points="' + pts.map(function (p) { return X(p).toFixed(1) + ',' + Y(p).toFixed(1); }).join(' ') + '"/>';
      sup.forEach(function (x) { svg += '<rect x="' + (X(x) - 4) + '" y="' + (Y(x) - 4) + '" width="8" height="8" rx="2" fill="' + (/Toilet|WC/i.test(x.n) ? '#1F5C99' : '#2E7D5B') + '"/>'; });
      pts.forEach(function (p, i) { svg += '<circle cx="' + X(p).toFixed(1) + '" cy="' + Y(p).toFixed(1) + '" r="11" fill="' + (sv('done/' + p.key) ? '#2E7D5B' : '#253A66') + '" stroke="#fff" stroke-width="2"/><text x="' + X(p).toFixed(1) + '" y="' + (Y(p) + 4).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">' + (i + 1) + '</text>'; });
      h += '<div class="card">' + svg + '</svg><p class="small" style="margin:0">Skema posisi (bukan peta jalan). Navigasi lewat tombol Rute di Google Maps; unduh peta offline kota di Google Maps sebelum berangkat.</p></div>';
    }
    h += '<div class="card" style="gap:0">' + pts.map(function (p, i) {
      var prev = i > 0 ? pts[i - 1] : null;
      var url = prev ? 'https://www.google.com/maps/dir/?api=1&origin=' + prev.lat + ',' + prev.lng + '&destination=' + p.lat + ',' + p.lng + '&travelmode=transit' : 'https://www.google.com/maps/search/?api=1&query=' + p.lat + ',' + p.lng;
      return '<div class="row"><span class="t">' + (i + 1) + '</span><a class="c" href="#detail/' + encodeURIComponent(p.key) + '" style="text-decoration:none;color:inherit"><span class="n">' + esc(hotelize(p.n)) + '</span><span class="s">' + esc(p.t.slice(6)) + (prev ? ' · ' + distTxt(prev, p) : ' · titik awal hari') + '</span></a><a class="btn" style="min-height:40px" target="_blank" rel="noopener" href="' + url + '">Rute</a></div>';
    }).join('') + (pts.length ? '' : '<div class="empty">Tidak ada titik berkoordinat di hari ini.</div>') + '</div></div>';
    return h;
  }

  /* ------------------------------------------------------------ Booking */
  function pdfList(bkey) {
    var list = sv('pdfs/' + bkey) || [];
    return list.map(function (x, i) { return '<button class="pdf" data-act="openpdf" data-bkey="' + esc(bkey) + '" data-i="' + i + '"><span class="ic">' + (/pdf/i.test(x.mime || x.name) ? 'PDF' : 'IMG') + '</span><span class="nm">' + esc(x.name) + '</span><span class="of">' + (x.rid ? '✓ tersimpan' : 'menunggu sinyal') + '</span></button>'; }).join('') +
      '<label class="pdf" style="justify-content:center;color:var(--navy);font-weight:700;font-size:13px">+ Lampirkan PDF<input type="file" accept="application/pdf,image/*" hidden data-act="addpdf" data-bkey="' + esc(bkey) + '"></label>';
  }
  function vBooking() {
    var nd = needData(); if (nd) return nd;
    var today = tokyoMD().md, md = D.mds.indexOf(today) >= 0 ? today : D.mds[0], hot = hotelOfDay(md);
    var h = hdr('Booking & hotel', 'Booking') + '<div class="wrap">';
    if (hot) {
      var tel = (hot.fields || []).filter(function (f) { return f[0] === 'Telp'; })[0], jam = (hot.fields || []).filter(function (f) { return f[0] === 'Jam'; })[0];
      h += '<div class="taxi"><span class="lbl" style="color:#fff;opacity:.8">Tunjukkan ke sopir taksi · malam ' + esc(mdLabel(md)) + '</span><p class="jp" lang="ja">' + esc(hot.name) + (hot.addr ? '<br><span style="font-size:20px">' + esc(hot.addr) + '</span>' : '') + '</p>' + (jam ? '<p class="sub" style="color:#fff;opacity:.85">' + esc(jam[1]) + '</p>' : '') +
        '<div class="grid2">' + (tel ? '<a class="btn" href="tel:' + esc(tel[1].replace(/[^\d+]/g, '')) + '">Telepon hotel</a>' : '<span></span>') + '<a class="btn ghost" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(hot.addr || hot.name) + '">Buka peta</a></div>' +
        (hot.code ? pdfList('bk-' + hid(hot.title)) : '') + '</div>';
    }
    var B = D.t.bookings || {};
    (B.anc || []).forEach(function (a) {
      var isHotel = a.title.indexOf('⚓') >= 0, code = (a.title.match(/H0\d/) || [''])[0], nm = isHotel && D.hotels[code] ? D.hotels[code].name : '';
      var title = isHotel ? a.title.replace('⚓', '').split('·')[0].trim() + ' · ' + nm : a.title.replace(/^✈\s*/, '');
      h += '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span class="lbl">' + (isHotel ? 'Hotel' : 'Penerbangan') + '</span><span class="st go">' + esc(a.tag) + '</span></div><p class="ti">' + esc(hotelize(title)) + '</p>' +
        (isHotel && D.hotels[code] && D.hotels[code].addr ? '<p class="sub" lang="ja">' + esc(D.hotels[code].addr) + '</p>' : '<p class="sub">' + esc(a.jp) + '</p>') +
        a.fields.map(function (f) { return '<div class="kv"><span class="k">' + esc(f[0]) + '</span><span class="v">' + esc(hotelize(f[1])) + '</span></div>'; }).join('') + pdfList('bk-' + hid(a.title)) + '</div>';
    });
    var rows = (B.booktable || []), tickets = rows.filter(function (r) { return /^(PAID|Dipesan|CEK|Belum|BOOKED)$/i.test(r[3]); }), bags = rows.filter(function (r) { return tickets.indexOf(r) < 0; });
    h += '<p class="lbl" style="margin:6px 2px 0">Tiket & reservasi</p>';
    tickets.forEach(function (r) {
      var cls = /PAID|Dipesan|BOOKED/i.test(r[3]) ? 'go' : 'no';
      h += '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span class="lbl">' + esc(r[0]) + '</span><span class="st ' + cls + '">' + esc(r[3]) + '</span></div><p class="ti">' + esc(hotelize(r[1])) + '</p>' + (r[2] && r[2] !== '—' ? '<p class="sub">' + esc(r[2].replace('📄 voucher', '')) + '</p>' : '') + '<p class="sub">' + esc(hotelize(r[4])) + '</p>' + pdfList('bk-' + hid(r[1])) + '</div>';
    });
    if (bags.length) h += '<p class="lbl" style="margin:6px 2px 0">Koper</p>' + bags.map(function (r) { return '<div class="card"><span class="lbl">' + esc(r[0]) + ' · koper ' + esc(r[1]) + '</span><p style="margin:0;font-size:14px">' + esc(hotelize(r[2])) + '</p><p class="sub">' + esc(hotelize(r[3])) + (r[4] && r[4] !== '—' ? ' · ' + esc(hotelize(r[4])) : '') + '</p></div>'; }).join('');
    return h + '</div>';
  }

  /* ------------------------------------------------------------ Budget */
  function planTotals() {
    var t = { Hotel: 0, 'Tiket & atraksi': 0, Makan: 0, Transport: 0, Pesawat: 0 };
    D.pts.forEach(function (p) {
      if (!p.t || p.k !== 'it' || !p.planc) return;
      if (/\((H0\d)\)\s*$/.test(p.n)) { t.Hotel += (+p.planc[0] || 0) + (+p.planc[1] || 0) + (+p.planc[2] || 0); return; }
      t.Transport += +p.planc[0] || 0; t['Tiket & atraksi'] += +p.planc[1] || 0; t.Makan += +p.planc[2] || 0;
    });
    (D.t.fixed || []).forEach(function (f) { t.Hotel += +f[2] || 0; });
    ((D.t.bookings && D.t.bookings.anc) || []).forEach(function (a) { if (a.title.indexOf('✈') < 0) return; a.fields.forEach(function (f) { var m = f[0] === 'Biaya' && f[1].match(/≈\s*¥([\d.]+)/); if (m) t.Pesawat += +m[1].replace(/\./g, ''); }); });
    return t;
  }
  function allExpenses() {
    var rows = SEXP.map(function (x) { return { id: x.appId || '', tanggal: x.tanggal, item: x.item, kategori: x.kategori, yen: x.yen, target: x.target, bayar: x.bayar, catatan: x.catatan, key: x.key, sumber: x.sumber }; });
    EXP.forEach(function (e) { if (!rows.some(function (r) { return r.id && r.id === e.id; })) rows.push({ id: e.id, tanggal: e.tanggal, item: e.item, kategori: e.kategori, yen: e.currency === 'IDR' ? e.nominal / D.fx : e.nominal, target: true, bayar: ({ cash: 'Tunai', cc: 'Kartu kredit', debit: 'Debit', ic: 'Suica/IC', qr: 'QR' })[e.bayar], catatan: e.catatan, key: e.key, sumber: 'App', pending: !e.synced }); });
    rows.forEach(function (r) { if (r.bayar === 'Kartu kredit/debit') r.bayar = /\[Debit\]/.test(r.catatan) ? 'Debit' : 'Kartu kredit'; r.catatan = String(r.catatan || '').replace(/\[(CC|Debit)\]\s*/, ''); var m = r.catatan.match(/\[kat:([^\]]+)\]/); if (m) { r.kategori = m[1]; r.catatan = r.catatan.replace(m[0], '').trim(); } if (KAT_OLD[r.kategori]) r.kategori = KAT_OLD[r.kategori]; if (KAT.indexOf(r.kategori) < 0) r.kategori = 'Lain-lain'; });
    return rows;
  }
  function rpBig(y) { return rp((y || 0) * D.fx); }
  function rpJt(y) { var v = (y || 0) * D.fx; return v >= 1e6 ? 'Rp' + (v / 1e6).toFixed(1).replace('.', ',') + ' jt' : rp(v); }
  function pie(vals) {
    var tot = 0; vals.forEach(function (v) { tot += v[1]; });
    var r = 54, C = 2 * Math.PI * r, off = 0, svg = '<svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label="Pie chart pengeluaran per kategori"><circle cx="70" cy="70" r="' + r + '" fill="none" stroke="#EEF1F6" stroke-width="26"/>';
    if (tot > 0) vals.forEach(function (v) { var L = v[1] / tot * C; if (L <= 0) return; svg += '<circle cx="70" cy="70" r="' + r + '" fill="none" stroke="' + (KATCOL[v[0]] || '#B5BCCA') + '" stroke-width="26" stroke-dasharray="' + L.toFixed(2) + ' ' + (C - L).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 70 70)"/>'; off += L; });
    return svg + '</svg>';
  }
  function insights(plan, ex, tp, ta, target) {
    var out = [], today = tokyoMD().md, n = D.mds.length, idx = D.mds.indexOf(today), started = idx >= 0 || today > D.mds[n - 1];
    var el = idx >= 0 ? idx + 1 : (today > D.mds[n - 1] ? n : 0), left = n - el;
    var byK = {}; ex.forEach(function (r) { byK[r.kategori] = (byK[r.kategori] || 0) + r.yen; });
    var room = Math.max(0, target - tp * 1.1);
    if (tp * 1.1 > target) out.push(['bad', 'Plan + kontingensi 10% (' + rpBig(tp * 1.1) + ') sudah melewati target ' + rpBig(target) + '. Kurangi pos tiket/atraksi opsional sebelum berangkat.']);
    else out.push(['ok', 'Plan + kontingensi 10% = ' + rpBig(tp * 1.1) + '. Ruang bebas di bawah target ' + rpBig(target) + ' tinggal ' + rpBig(room) + ' (' + yen(room) + ') untuk Purchase, Clothing, Souvenir, Data package dan Taxes, yang belum punya plan di artifact.']);
    if (room > 0) out.push(['info', 'Usulan amplop (ESTIMASI, silakan ubah): Souvenir 35% ' + rpBig(room * .35) + ' · Clothing 25% ' + rpBig(room * .25) + ' · Purchase 25% ' + rpBig(room * .25) + ' · Data package 5% ' + rpBig(room * .05) + ' · Taxes 10% ' + rpBig(room * .10) + '.']);
    var un = 0; UNPLANNED.forEach(function (k) { un += byK[k] || 0; });
    if (un > 0 && room > 0) out.push([un > room ? 'bad' : un > room * .8 ? 'warn' : 'ok', 'Belanja tanpa plan sudah ' + rpBig(un) + ' = ' + Math.round(un / room * 100) + '% dari ruang bebas.' + (un > room * .8 ? ' Tahan belanja sampai hari terakhir (Akihabara/Ginza 7 Feb) supaya tidak dobel beli.' : '')]);
    KAT.forEach(function (k) { var p = plan[k] || 0, a = byK[k] || 0; if (p && a > p) out.push(['bad', k + ' sudah ' + rpBig(a) + ', lewat plan ' + rpBig(p) + ' (+' + Math.round((a / p - 1) * 100) + '%).']); else if (p && a > p * .85) out.push(['warn', k + ' sudah ' + Math.round(a / p * 100) + '% dari plan.']); });
    var vp = (plan.Transport || 0) + (plan['Tiket & atraksi'] || 0) + (plan.Makan || 0), va = (byK.Transport || 0) + (byK['Tiket & atraksi'] || 0) + (byK.Makan || 0);
    if (el > 0) {
      var pd = vp / n, ad = va / el;
      out.push([ad > pd * 1.1 ? 'warn' : 'ok', 'Rata-rata harian transport + tiket + makan ' + rpBig(ad) + '/hari vs plan ' + rpBig(pd) + '/hari.' + (ad > pd * 1.1 && left > 0 ? ' Untuk ' + left + ' hari sisa, batasi ±' + rpBig(Math.max(0, (vp - va) / left)) + '/hari.' : '')]);
      if (left > 0) out.push(['info', 'Sisa target ' + rpBig(target - ta) + ' untuk ' + left + ' hari = ' + rpBig((target - ta) / left) + '/hari (termasuk semua kategori).']);
    } else if (!started) out.push(['info', 'Trip belum mulai. Saat di Jepang, catat pengeluaran setiap malam di hotel supaya insight harian akurat.']);
    var cc = ex.filter(function (r) { return r.bayar === 'Kartu kredit'; }).reduce(function (s, r) { return s + r.yen; }, 0);
    if (ta > 0 && cc / ta > .5) out.push(['info', 'Lebih dari separuh pengeluaran pakai kartu kredit. Kurs kartu dan biaya bank bisa berbeda dari kurs acuan Rp' + String(D.fx).replace('.', ',') + ' (ASUMSI selisih ±1–3%). Bayar dalam yen, jangan pilih konversi rupiah (DCC) di mesin EDC.']);
    if ((byK.Purchase || 0) + (byK.Clothing || 0) + (byK.Souvenir || 0) > 0 || !started) out.push(['info', 'Tax-free sejak 1 Nov 2026 memakai sistem refund: bayar harga penuh termasuk pajak 10%, refund setelah barang dicek bea cukai saat keluar dari Haneda 10 Feb. Simpan struk, bawa paspor saat belanja, dan jangan buka barang consumable sebelum pulang. Sumber: JNTO japan.travel.']);
    return out;
  }
  function vBudget() {
    var nd = needData(); if (nd) return nd;
    var plan = planTotals(), ex = allExpenses().filter(function (r) { return r.target !== false; });
    var tp = 0; Object.keys(plan).forEach(function (k) { tp += plan[k]; });
    var ta = ex.reduce(function (s, r) { return s + (r.yen || 0); }, 0), target = 1000000, kont = 0.1;
    var byK = {}; ex.forEach(function (r) { byK[r.kategori] = (byK[r.kategori] || 0) + r.yen; });
    var mode = UI.pie || (ta > 0 ? 'aktual' : 'plan'), src = mode === 'plan' ? plan : byK;
    var cats = KAT.concat(byK['Lain-lain'] ? ['Lain-lain'] : []), vals = cats.map(function (k) { return [k, src[k] || 0]; }), vt = 0; vals.forEach(function (v) { vt += v[1]; });
    var h = hdr('Budget keluarga · kurs Rp' + String(D.fx).replace('.', ',') + '/¥', 'Budget') + '<div class="wrap">';
    h += '<div class="card"><p class="lbl">Ringkasan</p><div class="grid2"><div><p class="sub">Plan (ESTIMASI)</p><p class="big num">' + rpJt(tp) + '</p><p class="small num">' + rpBig(tp) + ' · ' + yen(tp) + '</p></div><div><p class="sub">Aktual</p><p class="big num">' + rpJt(ta) + '</p><p class="small num">' + rpBig(ta) + ' · ' + yen(ta) + '</p></div></div>' +
      '<div class="bar"><i class="' + (ta > target ? 'over' : '') + '" style="width:' + Math.min(100, ta / target * 100).toFixed(1) + '%"></i></div>' +
      '<p class="sub num">Target ' + rpBig(target) + ' (' + yen(target) + ') · plan + kontingensi 10% = ' + rpBig(tp * (1 + kont)) + ' · sisa target ' + rpBig(target - ta) + '</p>' +
      '<p class="small">Plan = biaya per kegiatan dari artifact + hotel + pesawat domestik. Tiket pesawat Indonesia di luar target.</p></div>';
    h += '<a class="btn pri" href="#budget/new/">+ Catat pengeluaran</a>';
    h += '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><p class="lbl">Komposisi per kategori</p><span style="display:flex;gap:6px"><button class="chip" style="min-height:34px;padding:4px 12px" data-act="pie" data-v="plan" aria-pressed="' + (mode === 'plan') + '">Plan</button><button class="chip" style="min-height:34px;padding:4px 12px" data-act="pie" data-v="aktual" aria-pressed="' + (mode === 'aktual') + '">Aktual</button></span></div>' +
      '<div class="piewrap">' + pie(vals) + '<div class="legend">' + (vt ? vals.filter(function (v) { return v[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }).map(function (v) { return '<div><i style="background:' + (KATCOL[v[0]] || '#B5BCCA') + '"></i><span>' + esc(v[0]) + '</span><b class="num">' + Math.round(v[1] / vt * 100) + '%</b></div>'; }).join('') : '<p class="sub">Belum ada transaksi. Pilih Plan untuk melihat komposisi rencana.</p>') + '</div></div></div>';
    h += '<div class="card"><p class="lbl">Per kategori (aktual / plan)</p>' + cats.map(function (k) {
      var p = plan[k] || 0, a = byK[k] || 0;
      return '<div style="display:flex;justify-content:space-between;gap:8px;font-size:14px;align-items:baseline"><span><i class="dot" style="background:' + KATCOL[k] + '"></i>' + esc(k) + '</span><span class="num" style="text-align:right">' + rpBig(a) + ' / ' + (p ? rpBig(p) : '<span class="small">tanpa plan</span>') + '<br><span class="small">' + yen(a) + (p ? ' / ' + yen(p) : '') + '</span></span></div><div class="bar"><i class="' + (a > p && p ? 'over' : '') + '" style="width:' + (p ? Math.min(100, a / p * 100) : (a ? 100 : 0)).toFixed(1) + '%"></i></div>';
    }).join('') + '</div>';
    h += '<div class="card"><p class="lbl">Insight & rekomendasi</p>' + insights(plan, ex, tp, ta, target).map(function (x) { return '<div class="ins ' + x[0] + '">' + esc(x[1]) + '</div>'; }).join('') + '<p class="small">Dihitung otomatis dari plan dan transaksi di app. Angka plan = ESTIMASI dari artifact.</p></div>';
    var bySrc = {}; ex.forEach(function (r) { var k = r.bayar || 'Lainnya'; bySrc[k] = (bySrc[k] || 0) + r.yen; });
    h += '<div class="card"><p class="lbl">Sumber dana</p>' + (Object.keys(bySrc).length ? Object.keys(bySrc).map(function (k) { return '<div class="kv"><span class="k">' + esc(k) + '</span><span class="v num">' + rpBig(bySrc[k]) + ' · ' + yen(bySrc[k]) + '</span></div>'; }).join('') : '<p class="sub">Belum ada transaksi.</p>') + '</div>';
    var list = allExpenses().slice().sort(function (a, b) { return String(b.tanggal).localeCompare(String(a.tanggal)); }).slice(0, 40);
    h += '<div class="card" style="gap:0"><p class="lbl" style="margin-bottom:4px">Transaksi terakhir</p>' + (list.length ? list.map(function (r) {
      var p = r.key && D.byKey[r.key];
      return '<div class="row"><span class="t" style="font-size:12px">' + esc(r.tanggal ? r.tanggal.slice(8) + '/' + r.tanggal.slice(5, 7) : '—') + '</span><span class="c"><span class="n">' + esc(hotelize(r.item)) + '</span><span class="s">' + esc(r.kategori || '') + ' · ' + esc(r.bayar || '') + (p ? ' · ' + esc(hotelize(p.n)) : '') + (r.catatan ? ' · ' + esc(r.catatan) : '') + (r.pending ? ' · menunggu sinyal' : '') + (r.target === false ? ' · di luar target' : '') + '</span></span><span class="num" style="font-weight:700;text-align:right">' + rpBig(r.yen) + '<br><span class="small" style="font-weight:400">' + yen(r.yen) + '</span></span></div>';
    }).join('') : '<p class="sub">Belum ada transaksi.</p>') + '</div></div>';
    return h;
  }
  var calc = null;
  function vBudgetNew(key) {
    var nd = needData(); if (nd) return nd;
    var today = tokyoMD();
    if (!calc || calc.key !== key) {
      var p = key && D.byKey[key];
      calc = { key: key || '', expr: '', cur: 'JPY', kat: p && p.planc ? (['Transport', 'Tiket & atraksi', 'Makan'][p.planc.indexOf(Math.max.apply(null, p.planc))] || 'Purchase') : 'Makan', bayar: 'cash', catatan: '', tanggal: p && p.t ? '2027-' + p.t.slice(0, 5) : today.iso, item: p ? hotelize(p.n) : '' };
    }
    var v = evalExpr(calc.expr), other = calc.cur === 'JPY' ? rp(v * D.fx) : yen(v / D.fx);
    var md = calc.tanggal.slice(5), opts = (D.days[md] || []).map(function (p) { return '<option value="' + esc(p.key) + '"' + (p.key === calc.key ? ' selected' : '') + '>' + esc(p.t.slice(6) + ' ' + hotelize(p.n)) + '</option>'; }).join('');
    var h = hdr('', 'Catat pengeluaran', '', [key ? '#detail/' + encodeURIComponent(key) : '#budget', key ? 'Kegiatan' : 'Budget']) + '<div class="wrap">';
    h += '<div class="disp"><div class="expr">' + esc(calc.expr || ' ') + '</div><div class="val num">' + (calc.cur === 'JPY' ? yen(v) : 'Rp' + Math.round(v).toLocaleString('id-ID')) + '</div><div class="small">≈ ' + other + '</div></div>';
    h += '<div class="chips" style="padding:0"><button class="chip" data-act="cur" data-v="JPY" aria-pressed="' + (calc.cur === 'JPY') + '">¥ Yen</button><button class="chip" data-act="cur" data-v="IDR" aria-pressed="' + (calc.cur === 'IDR') + '">Rp Rupiah</button></div>';
    h += '<div class="keypad">' + ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '00', '0', '⌫', '+', 'C', '(', ')', '='].map(function (k) { return '<button data-act="key" data-v="' + k + '" class="' + ('÷×−+()'.indexOf(k) >= 0 ? 'op' : k === '=' ? 'eq' : '') + '" aria-label="' + (k === '⌫' ? 'Hapus' : k) + '">' + k + '</button>'; }).join('') + '</div>';
    h += '<div class="card"><label class="lbl">Tanggal<input type="date" data-act="f" data-f="tanggal" value="' + esc(calc.tanggal) + '"></label>' +
      '<label class="lbl">Kegiatan terkait<select data-act="f" data-f="key"><option value="">— tidak terkait —</option>' + opts + '</select></label>' +
      '<label class="lbl">Item<input type="text" data-act="f" data-f="item" value="' + esc(calc.item) + '" placeholder="mis. Tiket subway"></label>' +
      '<p class="lbl">Kategori</p><div class="chips" style="padding:0">' + KAT.map(function (k) { return '<button class="chip" data-act="kat" data-v="' + esc(k) + '" aria-pressed="' + (calc.kat === k) + '">' + esc(k) + '</button>'; }).join('') + '</div>' +
      '<p class="lbl">Sumber dana</p><div class="chips" style="padding:0">' + SUMBER.map(function (s) { return '<button class="chip" data-act="src" data-v="' + s[0] + '" aria-pressed="' + (calc.bayar === s[0]) + '">' + s[1] + '</button>'; }).join('') + '</div>' +
      '<label class="lbl">Catatan<input type="text" data-act="f" data-f="catatan" value="' + esc(calc.catatan) + '"></label></div>';
    h += '<button class="btn pri" data-act="saveexp">Simpan</button></div>';
    return h;
  }
  function evalExpr(e) {
    var s = String(e || '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
    if (!s || /[^\d+\-*/(). ]/.test(s)) return 0;
    var pos = 0;
    function num() { var m = s.slice(pos).match(/^\s*(\d+(\.\d+)?)/); if (!m) return null; pos += m[0].length; return +m[1]; }
    function peek() { while (s[pos] === ' ') pos++; return s[pos]; }
    function factor() { var c = peek(); if (c === '(') { pos++; var v = expr(); if (peek() === ')') pos++; return v; } if (c === '-') { pos++; return -factor(); } var n = num(); return n == null ? 0 : n; }
    function term() { var v = factor(); for (;;) { var c = peek(); if (c === '*') { pos++; v *= factor(); } else if (c === '/') { pos++; var d = factor(); v = d ? v / d : 0; } else return v; } }
    function expr() { var v = term(); for (;;) { var c = peek(); if (c === '+') { pos++; v += term(); } else if (c === '-') { pos++; v -= term(); } else return v; } }
    try { var r = expr(); return isFinite(r) ? Math.max(0, Math.round(r)) : 0; } catch (x) { return 0; }
  }

  /* ------------------------------------------------------------ Lainnya */
  function vLainnya(sub) {
    var nd = needData(); if (nd && sub !== 'sinkron') return nd;
    var L = D ? (D.t.lainnya || {}) : {};
    if (sub === 'konten') {
      var ide = L.ideas || [];
      return hdr('', 'Ide Reels & Shorts', '', ['#lainnya', 'Lainnya']) + '<div class="wrap">' + ['Tips', 'Hook keluarga'].map(function (kind) {
        return '<p class="lbl" style="margin:4px 2px 0">' + (kind === 'Tips' ? 'Tips & trick (sesuai itinerary)' : 'Hook keluarga (potensi viral)') + '</p>' + ide.filter(function (x) { return x.kind === kind; }).map(function (x) {
          return '<div class="card"><span class="small">' + esc(x.day) + '</span><p class="ti">' + esc(x.title) + '</p><p style="margin:0;font-weight:600;color:#C8452D">Hook: “' + esc(x.hook) + '”</p><p class="sub">' + esc(x.how) + '</p></div>';
        }).join('');
      }).join('') + '</div>';
    }
    if (sub === 'vlog') return hdr('', 'Video panjang', '', ['#lainnya', 'Lainnya']) + '<div class="wrap">' + (L.vlogs || []).map(function (x) { return '<div class="card"><span class="st" style="align-self:flex-start">' + esc(x.fmt) + '</span><p class="ti">' + esc(x.title) + '</p><p class="sub">' + esc(x.outline) + '</p><p style="margin:0;font-size:13px;font-weight:600;color:var(--ok)">Ambil footage: ' + esc(x.footage) + '</p></div>'; }).join('') + '</div>';
    if (sub === 'foto') return hdr('', 'Foto Fujifilm X-T30 III', '', ['#lainnya', 'Lainnya']) + '<div class="wrap">' + (L.shot_rule ? '<div class="note"><b>Aturan musim dingin.</b> ' + esc(L.shot_rule) + '</div>' : '') + (L.shots || []).map(function (x) { return '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><span class="small">' + esc(x.day) + '</span><span class="st no">' + esc(x.sim) + '</span></div><p class="ti">' + esc(x.spot) + '</p><p style="margin:0;font-size:13px;font-weight:600">' + esc(x.setting) + '</p><p class="sub">' + esc(x.tip) + '</p></div>'; }).join('') + '</div>';
    if (sub === 'frasa') return hdr('', 'Frasa penting', '<span class="meta">Ketuk frasa untuk ditampilkan besar ke petugas</span>', ['#lainnya', 'Lainnya']) + '<div class="wrap">' + (L.phrases || []).map(function (g, gi) {
      return '<div class="card" style="gap:0"><p class="lbl">' + esc(g.cat) + '</p>' + g.items.map(function (x, i) { return '<button class="row" style="background:none;border:0;border-top:1px solid #EEF1F6;text-align:left;width:100%" data-act="phrase" data-g="' + gi + '" data-i="' + i + '"><span class="c"><span class="n">' + esc(x.id) + '</span><span class="s" lang="ja" style="color:var(--ink);font-size:15px">' + esc(x.jp) + '</span><span class="s">' + esc(x.ro) + '</span></span></button>'; }).join('') + '</div>';
    }).join('') + '<div class="card"><p class="lbl">Darurat</p><div class="grid2"><a class="btn bad" href="tel:110">Polisi 110</a><a class="btn bad" href="tel:119">Ambulans 119</a></div></div></div>';
    if (sub === 'sinkron') return vSinkron();
    var tile = function (href, title, desc, col, ic) { return '<a class="card tile" href="' + href + '"><span class="sq" style="background:' + col + '">' + ic + '</span><span style="flex:1"><span class="ti" style="display:block">' + esc(title) + '</span><span class="sub" style="display:block">' + esc(desc) + '</span></span>' + '</a>'; };
    return hdr('Japan Winter 2027', 'Lainnya') + '<div class="wrap">' +
      tile('#lainnya/konten', 'Ide Reels & Shorts', 'Tips sesuai itinerary dan hook keluarga', '#C8452D', '▶') +
      tile('#lainnya/vlog', 'Video panjang', 'Ide YouTube dan IG vlog', '#253A66', '◼') +
      tile('#lainnya/foto', 'Foto X-T30 III', 'Film simulation dan shot list per spot', '#8A4B0F', '◎') +
      tile('#lainnya/frasa', 'Frasa penting', 'Dari artifact, per kategori', '#2E7D5B', 'あ') +
      tile('#lainnya/sinkron', 'Sinkron & pengaturan', pending() + ' perubahan menunggu · ' + dev.name, '#566074', '⟳') + '</div>';
  }
  function vSinkron() {
    var h = hdr('', 'Sinkron & pengaturan', '', ['#lainnya', 'Lainnya']) + '<div class="wrap">';
    h += '<div class="card"><p class="lbl">Status</p><div class="kv"><span class="k">Data trip</span><span class="v">' + (T ? 'diambil ' + esc(new Date(T.at).toLocaleString('id-ID')) : 'belum ada') + '</span></div>' +
      '<div class="kv"><span class="k">Menunggu</span><span class="v">' + pending() + ' perubahan</span></div>' +
      '<div class="kv"><span class="k">Terakhir</span><span class="v">' + (net.last ? esc(new Date(net.last).toLocaleString('id-ID')) : '—') + (net.err ? '<br><span style="color:var(--bad)">' + esc(net.err) + '</span>' : '') + '</span></div>' +
      '<button class="btn pri" data-act="sync">Sinkron sekarang</button></div>';
    h += '<div class="card"><label class="lbl">Nama HP ini (tampil saat bentrok)<input type="text" data-act="devname" value="' + esc(dev.name) + '"></label></div>';
    h += '<div class="card"><p class="lbl">Koneksi</p><button class="btn" data-act="setup">' + (cfg ? 'Ubah koneksi / bagikan ke HP lain' : 'Sambungkan') + '</button></div>';
    h += '<p class="small" style="text-align:center">Versi app ' + APP_VERSION + ' · ' + (navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'mode app' : 'mode browser') + '</p></div>';
    return h;
  }

  /* ------------------------------------------------------------ modal */
  function sheet(html, bind, tall) {
    var m = $('#modal'); m.innerHTML = '<div class="sheet' + (tall ? ' tall' : '') + '" role="dialog" aria-modal="true"><div class="grab"></div>' + html + '</div>'; m.hidden = false;
    m.onclick = function (e) { if (e.target === m) closeModal(); };
    if (bind) bind(m);
  }
  function closeModal() { var m = $('#modal'); m.hidden = true; m.innerHTML = ''; if (closeModal._url) { URL.revokeObjectURL(closeModal._url); closeModal._url = null; } }
  function openFile(x, title) {
    var find = x.lid ? fget(x.lid) : Promise.resolve(null);
    find.then(function (f) {
      if (f && f.blob) return f;
      return fall().then(function (all) { return all.filter(function (y) { return x.rid && y.rid === x.rid && y.blob; })[0]; }).then(function (g) {
        if (g) return g;
        if (!cfg || !navigator.onLine || !x.rid) return null;
        toast('Mengunduh file…');
        return api(cfg, 'getFile', { id: x.rid }, 120000).then(function (r) { var rec = { lid: x.lid || ('r-' + x.rid), rid: x.rid, name: r.name, mime: r.mime, blob: b64ToBlob(r.base64, r.mime), kind: /pdf/.test(r.mime) ? 'pdf' : 'photo' }; return fput(rec); });
      });
    }).then(function (f) {
      if (!f) { toast('File belum ada di HP ini. Buka lagi saat ada sinyal.'); return; }
      var url = URL.createObjectURL(f.blob); closeModal._url = url;
      var isImg = /^image\//.test(f.mime);
      sheet('<div class="hd"><span class="pdf" style="width:auto;border:0;padding:0;min-height:0"><span class="ic">' + (isImg ? 'IMG' : 'PDF') + '</span></span><b>' + esc(title || f.name) + '</b><button class="x" aria-label="Tutup" data-x>✕</button></div>' +
        (isImg ? '<img class="viewer img" src="' + url + '" alt="' + esc(f.name) + '">' : '<iframe class="viewer" src="' + url + '" title="' + esc(f.name) + '"></iframe>') +
        '<p class="small" style="margin:0;color:var(--ok)">✓ Tersimpan di HP · bisa dibuka tanpa sinyal</p>' +
        '<div class="grid2"><a class="btn" href="' + url + '" target="_blank" rel="noopener">Layar penuh</a><button class="btn pri" data-share>Bagikan / simpan</button></div>', function (m) {
          $('[data-x]', m).onclick = closeModal;
          $('[data-share]', m).onclick = function () {
            var file = new File([f.blob], f.name, { type: f.mime });
            if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: f.name }).catch(function () {});
            else { var a = document.createElement('a'); a.href = url; a.download = f.name; a.click(); }
          };
        }, true);
    });
  }
  function addFile(input, kind, path) {
    var file = input.files && input.files[0]; if (!file) return;
    if (file.size > 25 * 1024 * 1024) { toast('File terlalu besar (maks 25 MB).'); return; }
    var lid = 'l-' + uid();
    fput({ lid: lid, name: file.name, mime: file.type || (kind === 'pdf' ? 'application/pdf' : 'image/jpeg'), blob: file, kind: kind }).then(function () {
      var list = (sv(path) || []).slice(); list.push({ lid: lid, name: file.name, mime: file.type, by: dev.name, at: nowISO() });
      setSv(path, list); toast(kind === 'pdf' ? 'PDF tersimpan di HP.' : 'Foto tersimpan di HP.'); render();
    }, function () { toast('Gagal menyimpan file di HP.'); });
  }
  function paintThumbs() {
    $$('.thumb[data-lid],.thumb[data-rid]').forEach(function (b) {
      var lid = b.getAttribute('data-lid'), rid = b.getAttribute('data-rid');
      (lid ? fget(lid) : Promise.resolve(null)).then(function (f) {
        if (f && f.blob) return f;
        return fall().then(function (a) { return a.filter(function (y) { return rid && y.rid === rid && y.blob; })[0]; });
      }).then(function (f) { if (f && f.blob) { var u = URL.createObjectURL(f.blob); b.style.backgroundImage = 'url("' + u + '")'; } });
    });
  }

  /* ------------------------------------------------------------ setup */
  function openSetup(msg) {
    var c = cfg || { url: '', token: '' };
    sheet('<div class="hd"><b>' + (cfg ? 'Koneksi' : 'Sambungkan ke Apps Script') + '</b>' + (cfg ? '<button class="x" aria-label="Tutup" data-x>✕</button>' : '') + '</div>' +
      '<p class="sub">Data trip tidak disimpan di website ini. Tempel kode setup JP27-… (dari fungsi kodeSetup di Apps Script atau dari HP pasangan).</p>' +
      (msg ? '<div class="err">' + esc(msg) + '</div>' : '') + '<div class="err" id="suMsg" hidden></div>' +
      '<label class="lbl">Kode setup<textarea id="suCode" placeholder="JP27-…" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea></label>' +
      '<label class="lbl">atau URL Web App (…/exec)<input type="text" id="suUrl" inputmode="url" autocapitalize="off" value="' + esc(c.url) + '"></label>' +
      '<label class="lbl">Token<input type="text" id="suTok" autocapitalize="off" value="' + esc(c.token) + '"></label>' +
      '<button class="btn pri" id="suSave">Tes & simpan</button>' +
      (cfg ? '<div class="card" style="background:var(--bg)"><p class="lbl">Pasang di HP lain</p><p class="sub">Kirim kode ini lewat WhatsApp ke pasangan. Kode berisi token: jangan dibagikan ke orang lain.</p><textarea readonly id="suShare">' + esc(makeCode(cfg)) + '</textarea><button class="btn" id="suCopy">Salin kode</button></div>' +
        '<button class="btn bad" id="suWipe">Hapus semua data di HP ini</button>' : ''), function (m) {
        var say = function (t) { var e = $('#suMsg', m); e.hidden = false; e.textContent = t; };
        if ($('[data-x]', m)) $('[data-x]', m).onclick = closeModal;
        $('#suCode', m).oninput = function () { var c2 = readCode(this.value); if (c2) { $('#suUrl', m).value = c2.url; $('#suTok', m).value = c2.token; } };
        $('#suSave', m).onclick = function () {
          var c2 = readCode($('#suCode', m).value) || { url: $('#suUrl', m).value.trim(), token: $('#suTok', m).value.trim() };
          if (!validUrl(c2.url)) { say('URL harus URL Web App Apps Script yang diakhiri /exec.'); return; }
          if (!c2.token) { say('Token wajib diisi.'); return; }
          var b = this; b.disabled = true; b.textContent = 'Menghubungi…';
          api(c2, 'ping').then(function () { cfg = { url: c2.url, token: c2.token, saved_at: nowISO() }; lsSet(K.cfg, cfg); closeModal(); toast('Tersambung. Mengambil data…'); sync(); },
            function (e) { b.disabled = false; b.textContent = 'Tes & simpan'; say('Gagal: ' + e.message); });
        };
        if ($('#suCopy', m)) $('#suCopy', m).onclick = function () { var t = $('#suShare', m); (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(function () { toast('Kode disalin.'); }, function () { t.select(); }); };
        if ($('#suWipe', m)) $('#suWipe', m).onclick = function () {
          var b = this;
          if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = (pending() ? pending() + ' perubahan belum terkirim akan hilang. ' : '') + 'Ketuk lagi untuk menghapus'; return; }
          Object.keys(K).forEach(function (k) { localStorage.removeItem(K[k]); });
          try { indexedDB.deleteDatabase('jp27'); } catch (e) {}
          location.reload();
        };
      });
  }

  /* ------------------------------------------------------------ router & event */
  function route() { var h = decodeURIComponent((location.hash || '#jadwal').slice(1)); var parts = h.split('/'); return { name: parts[0] || 'jadwal', arg: parts.slice(1).join('/') }; }
  function render() {
    var r = route(), app = $('#app'), y = window.scrollY, same = render._last === location.hash, html;
    var tab = { detail: 'jadwal', budget: 'budget' }[r.name] || r.name;
    if (r.name === 'detail') html = vDetail(r.arg);
    else if (r.name === 'peta') html = vPeta(r.arg);
    else if (r.name === 'booking') html = vBooking();
    else if (r.name === 'budget') html = r.arg.indexOf('new') === 0 ? vBudgetNew(r.arg.slice(4)) : vBudget();
    else if (r.name === 'lainnya') html = vLainnya(r.arg);
    else { html = vJadwal(); tab = 'jadwal'; }
    var active = document.activeElement, keep = active && active.getAttribute && active.getAttribute('data-act') === 'note' ? active.getAttribute('data-key') : null;
    app.innerHTML = html;
    $$('#tabs a').forEach(function (a) { if (a.getAttribute('data-tab') === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    window.scrollTo(0, same ? y : 0); render._last = location.hash;
    if (!same && r.name === 'jadwal' && UI.filter !== 'today') { var td = $('.day.today'); if (td) td.scrollIntoView({ block: 'start' }); }
    if (keep) { var ta = $('textarea[data-key="' + keep + '"]'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }
    paintThumbs();
  }
  window.addEventListener('hashchange', function () { if (!/^#budget\/new/.test(location.hash)) calc = null; if (!$('#modal').hidden && !conflicts.length && cfg) closeModal(); render(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('#modal').hidden && !conflicts.length && cfg) closeModal(); });
  window.addEventListener('online', function () { renderBadge(); sync(); });
  window.addEventListener('offline', renderBadge);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) sync(); });
  setInterval(function () { if (!document.hidden && pending()) sync(); }, 60000);

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return;
    var a = b.getAttribute('data-act'), v = b.getAttribute('data-v');
    if (a === 'sync') { sync(); return; }
    if (a === 'setup') { openSetup(); return; }
    if (a === 'filter') { UI.filter = v; lsSet(K.ui, UI); render(); return; }
    if (a === 'pie') { UI.pie = v; lsSet(K.ui, UI); render(); return; }
    if (a === 'sup') { UI.sup = !UI.sup; lsSet(K.ui, UI); render(); return; }
    if (a === 'day') { var md = b.getAttribute('data-md'); UI.open[md] = !(b.getAttribute('aria-expanded') === 'true'); lsSet(K.ui, UI); render(); return; }
    if (a === 'done') { var k = b.getAttribute('data-key'); setSv('done/' + k, !sv('done/' + k)); render(); return; }
    if (a === 'photo') { var list = sv('photos/' + b.getAttribute('data-key')) || [], x = list[+b.getAttribute('data-i')]; if (x) openFile(x, x.note || x.name); return; }
    if (a === 'openpdf') { var l2 = sv('pdfs/' + b.getAttribute('data-bkey')) || [], y = l2[+b.getAttribute('data-i')]; if (y) openFile(y, y.name); return; }
    if (a === 'phrase') { var g = D.t.lainnya.phrases[+b.getAttribute('data-g')].items[+b.getAttribute('data-i')]; sheet('<div class="hd"><b>' + esc(g.id) + '</b><button class="x" aria-label="Tutup" data-x>✕</button></div><p class="phrase" lang="ja">' + esc(g.jp) + '</p><p class="sub" style="text-align:center">' + esc(g.ro) + '</p>', function (m) { $('[data-x]', m).onclick = closeModal; }, true); return; }
    if (a === 'cur') { calc.cur = v; render(); return; }
    if (a === 'kat') { calc.kat = v; render(); return; }
    if (a === 'src') { calc.bayar = v; render(); return; }
    if (a === 'key') {
      if (v === 'C') calc.expr = ''; else if (v === '⌫') calc.expr = calc.expr.slice(0, -1);
      else if (v === '=') calc.expr = String(evalExpr(calc.expr) || ''); else calc.expr += v;
      render(); return;
    }
    if (a === 'saveexp') {
      var n = evalExpr(calc.expr); if (!n) { toast('Isi nominal dulu.'); return; }
      var p = calc.key && D.byKey[calc.key];
      EXP.push({ id: uid(), tanggal: calc.tanggal, item: calc.item || (p ? hotelize(p.n) : calc.kat), kategori: calc.kat, nominal: n, currency: calc.cur, bayar: calc.bayar, kota: '', catatan: calc.catatan, key: calc.key, at: nowISO(), synced: false });
      lsSet(K.exp, EXP); var back = calc.key ? '#detail/' + encodeURIComponent(calc.key) : '#budget'; calc = null; toast('Tersimpan. Dikirim ke Sheet saat ada sinyal.'); location.hash = back; soon(); return;
    }
  });
  document.addEventListener('change', function (e) {
    var t = e.target, a = t.getAttribute('data-act'); if (!a) return;
    if (a === 'addphoto') addFile(t, 'photo', 'photos/' + t.getAttribute('data-key'));
    if (a === 'addpdf') addFile(t, 'pdf', 'pdfs/' + t.getAttribute('data-bkey'));
    if (a === 'f') { calc[t.getAttribute('data-f')] = t.value; if (t.getAttribute('data-f') === 'key') { var p = D.byKey[t.value]; if (p && !calc.item) calc.item = hotelize(p.n); } render(); }
    if (a === 'devname') { dev.name = t.value.trim() || dev.name; lsSet(K.dev, dev); }
    if (a === 'note') setSv('note/' + t.getAttribute('data-key'), t.value);
  });
  document.addEventListener('input', function (e) { var t = e.target; if (t.getAttribute('data-act') === 'f' && calc) calc[t.getAttribute('data-f')] = t.value; });

  if ('serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  build(); render();
  if (!cfg) openSetup(); else sync();
})();
