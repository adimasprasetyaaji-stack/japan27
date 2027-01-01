/* Japan Winter 2027 · aplikasi keluarga (PWA, offline-first)
 * - Tidak ada data trip di file ini. Data rencana diambil dari Apps Script (Api.gs) yang membaca
 *   japan27-trip-data.json di Google Drive, lalu disimpan di HP agar tetap jalan tanpa sinyal.
 * - Perubahan dari HP (selesai, catatan, pengeluaran, foto, PDF) masuk antrean dan dikirim saat online.
 *   Bila HP lain mengubah item yang sama, aplikasi menanyakan versi mana yang dipakai.
 */
(function () {
  'use strict';
  var APP_VERSION = '2027.01.01-1';
  var K = { cfg: 'jp27_api_cfg_v1', dev: 'jp27_device_v1', trip: 'jp27_trip_v2', state: 'jp27_state_v2', queue: 'jp27_queue_v2', exp: 'jp27_expenses_v2', srvExp: 'jp27_srv_expenses_v2', expEd: 'jp27_exp_edit_v1', ui: 'jp27_ui_v2' };
  var TZ = 'Asia/Tokyo';
  var KAT = ['Hotel', 'Tiket & atraksi', 'Makan', 'Transport', 'Pesawat', 'Purchase', 'Data package', 'Clothing', 'Souvenir', 'Taxes'];
  var KATCOL = { Hotel: '#253A66', 'Tiket & atraksi': '#C8452D', Makan: '#E39A2D', Transport: '#1F7A8C', Pesawat: '#6B4FA0', Purchase: '#8A4B0F', 'Data package': '#4C8BD6', Clothing: '#2E7D5B', Souvenir: '#D46A9F', Taxes: '#7A8396', 'Lain-lain': '#B5BCCA' };
  var KAT_OLD = { Akomodasi: 'Hotel', 'Pesawat domestik': 'Pesawat', 'Belanja & oleh-oleh': 'Purchase' };
  var UNPLANNED = ['Purchase', 'Data package', 'Clothing', 'Souvenir', 'Taxes'];
  var SUMBER = [['cash', 'Cash/Suica/IC'], ['cc', 'Kartu kredit'], ['debit', 'Debit']];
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
  function dateIn(tz) { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  function zone() { var m = D && D.mds, id = 'Asia/Jakarta'; return m && m.length && (dateIn(id) < '2027-' + m[0] || dateIn(TZ) > '2027-' + m[m.length - 1]) ? id : TZ; }
  function tokyoMD() {
    var p = new Intl.DateTimeFormat('en-CA', { timeZone: zone(), year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    var o = {}; p.forEach(function (x) { o[x.type] = x.value; });
    return { iso: o.year + '-' + o.month + '-' + o.day, md: o.month + '-' + o.day };
  }
  function mdLabel(md) { var d = new Date(Date.UTC(2027, +md.slice(0, 2) - 1, +md.slice(3))); return WD[d.getUTCDay()] + ' ' + (+md.slice(3)) + ' ' + MON[d.getUTCMonth()]; }
  function toast(t, lbl, fn) { var el = $('#toast'); el.textContent = t; if (lbl) { var b = document.createElement('button'); b.className = 'tbtn'; b.textContent = lbl; b.onclick = function () { el.hidden = true; fn(); }; el.appendChild(b); } el.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(function () { el.hidden = true; }, lbl ? 6000 : 3200); }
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
  function readCode(s) { var m = String(s || '').replace(/\s+/g, '').match(/JP27-([A-Za-z0-9_-]+)/); if (!m) return null; try { var o = JSON.parse(unb64u(m[1])); return o.u && o.t ? { url: o.u, token: o.t } : null; } catch (e) { return null; } }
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
  /* entri yang bentuknya salah dianggap kosong; satu entri rusak tidak boleh menggagalkan layar */
  function rapi(st) {
    if (!st || typeof st !== 'object' || !st.items || typeof st.items !== 'object') return { items: {} };
    var obj = function (x) { return !!x && typeof x === 'object' && !Array.isArray(x); };
    Object.keys(st.items).forEach(function (p) {
      var e = st.items[p]; if (!obj(e)) { delete st.items[p]; return; }
      if (!e.value) return;
      if (/^(photos|pdfs)\//.test(p)) e.value = Array.isArray(e.value) ? e.value.filter(obj) : [];
      else if (/^(le|wd|xe|dev)\//.test(p) && !obj(e.value)) e.value = '';
    });
    return st;
  }
  /* tanda petik di depan = "ini teks" bagi Google Sheets; tidak ikut tampil dan tidak ikut terbaca */
  function teks(x) { x = String(x == null ? '' : x); return /^[\s]*[=+\-@'\d]/.test(x) ? "'" + x.trim() : x; }
  function catat(x) { x = String(x || ''); return /^\s*[=+\-@']/.test(x) ? '· ' + x.trim() : x; }
  var S = rapi(lsGet(K.state, { items: {} }));       // state server terakhir
  var Q = lsGet(K.queue, []);                  // antrean perubahan
  var EXP = lsGet(K.exp, []);                  // pengeluaran dari HP ini (synced:true setelah masuk Sheet)
  var SEXP = lsGet(K.srvExp, []);              // semua baris Pengeluaran dari Sheet
  /* Ubahan untuk catatan yang sudah (atau sedang) dikirim ke Sheet: { id: { set, at, hold, sent } }.
   * Hanya kolom yang diubah yang dikirim, supaya dua HP yang mengubah hal berbeda tidak saling menimpa.
   * Tetap dipakai di layar sampai daftar terbaru dari Sheet turun. */
  var ED = lsGet(K.expEd, {});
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
  function pending() { return Q.length + EXP.filter(function (e) { return !e.synced; }).length + Object.keys(ED).filter(function (k) { return !ED[k].sent; }).length; }
  function sync() {
    if (!cfg || net.busy) return Promise.resolve();
    if (!navigator.onLine) { renderBadge(); return Promise.resolve(); }
    net.busy = true; net.err = ''; renderBadge(); heartbeat(); var edErr = null;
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
      var rows = EXP.filter(function (e) { return !e.synced && !(e.hold > Date.now()); });
      if (!rows.length) return;
      rows.forEach(function (e) { e.sending = true; });
      return api(cfg, 'addExpense', { rows: rows.map(function (e) { return { id: e.id, tanggal: e.tanggal, item: teks(e.item), kategori: e.kategori, nominal: e.nominal, currency: e.currency, bayar: e.bayar, kota: teks(e.kota), catatan: (e.bayar === 'cc' ? '[CC] ' : e.bayar === 'debit' ? '[Debit] ' : '') + catat(e.catatan), key: e.key }; }) })
        .then(function (r) { (r.written || []).forEach(function (id) { EXP.forEach(function (e) { if (e.id === id) e.synced = true; }); }); EXP.forEach(function (e) { delete e.sending; }); lsSet(K.exp, EXP); }, function (er) { EXP.forEach(function (e) { delete e.sending; }); throw er; });
    });
    // 2b. ubahan catatan yang barisnya sudah ada di Sheet
    p = p.then(function () {
      var ids = Object.keys(ED).filter(function (k) { return !ED[k].del && !ED[k].sent && !(ED[k].hold > Date.now()) && !EXP.some(function (e) { return e.id === k && !e.synced; }); }), at = {};
      if (!ids.length) return;
      ids.forEach(function (k) { at[k] = ED[k].at; });
      return api(cfg, 'updateExpense', { rows: ids.map(function (k) { return { id: k, set: ED[k].set.item ? Object.assign({}, ED[k].set, { item: teks(ED[k].set.item) }) : ED[k].set }; }) }).then(function (r) {
        (r.written || []).forEach(function (k) { if (ED[k] && ED[k].at === at[k]) ED[k].sent = true; });
        var hilang = (r.missing || []).filter(function (k) { return ED[k]; }); hilang.forEach(function (k) { delete ED[k]; });
        lsSet(K.expEd, ED); if (hilang.length) toast('Barisnya sudah dihapus dari Sheet, jadi tidak ada yang diubah.');
      }, function (er) { if (er.code === 'auth' || /^(Offline|Waktu habis)/.test(er.message)) throw er; edErr = er; });
    });
    // 2c. catatan yang dihapus di HP: barisnya di Sheet dikosongkan
    p = p.then(function () {
      var ids = Object.keys(ED).filter(function (k) { return ED[k].del && !ED[k].sent && !(ED[k].hold > Date.now()) && !EXP.some(function (e) { return e.id === k && !e.synced; }); }), at = {};
      if (!ids.length) return;
      ids.forEach(function (k) { at[k] = ED[k].at; });
      return api(cfg, 'deleteExpense', { ids: ids }).then(function (r) {
        (r.deleted || []).concat(r.missing || []).forEach(function (k) { if (ED[k] && ED[k].at === at[k]) ED[k].sent = true; });
        (r.locked || []).forEach(function (k) { delete ED[k]; }); lsSet(K.expEd, ED);
        if ((r.locked || []).length) toast('Baris ini bukan dari aplikasi, jadi hanya bisa dihapus di Sheet.');
      }, function (er) { if (er.code === 'auth' || /^(Offline|Waktu habis)/.test(er.message)) throw er; edErr = er; });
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
        (r.conflicts || []).forEach(function (c) { done[c.change.id] = true; if (JSON.stringify(c.change.value) !== JSON.stringify(c.server.value)) conflicts.push(c); });
        S = r.state ? rapi(r.state) : S; lsSet(K.state, S);
        // diubah lagi selagi terkirim: tetap di antrean, berangkat dari versi server yang baru
        var sentAt = {}; send.forEach(function (c) { sentAt[c.id] = c.at; });
        Q = Q.filter(function (q) {
          if (!done[q.id]) return true; if (q.at === sentAt[q.id]) return false;
          var it = S.items && S.items[q.path]; q.id = uid(); q.base = it ? it.at : null; return true;
        }); lsSet(K.queue, Q);
      });
    });
    // kiriman yang ditolak server tidak boleh menahan data terbaru; galatnya tetap dilaporkan di akhir
    var late = null; p = p.catch(function (e) { if (e.code === 'auth' || /^(Offline|Waktu habis)/.test(e.message)) throw e; late = e; });
    // 4. ambil data terbaru
    p = p.then(function () {
      return api(cfg, 'getTripData', { since: T ? T.version : '' }, 45000).then(function (r) {
        if (!r.unchanged) { T = { version: r.version, trip: r.trip, at: nowISO() }; lsSet(K.trip, T); build(); }
        else if (T) { T.at = nowISO(); lsSet(K.trip, T); }
      });
    }).then(function () { return api(cfg, 'getState', {}).then(function (st) { S = st ? rapi(st) : S; lsSet(K.state, S); }); })
      .then(function () { return api(cfg, 'getExpenses', {}).then(function (r) { SEXP = r.rows || []; lsSet(K.srvExp, SEXP); EXP.forEach(function (e) { if (e.synced && SEXP.some(function (x) { return x.appId === e.id; })) e.inSheet = true; }); EXP = EXP.filter(function (e) { return !e.inSheet; }); lsSet(K.exp, EXP); Object.keys(ED).forEach(function (k) { if (ED[k].sent) delete ED[k]; }); lsSet(K.expEd, ED); }); });
    return p.then(function () { if (late || edErr) throw late || edErr; }).then(function () { IX.naik(); net.last = nowISO(); logSync('Berhasil'); }, function (e) {
      net.err = e.message; logSync('Gagal: ' + e.message); if (e.code === 'auth') openSetup('Token ditolak server. Tempel kode setup yang baru.');
    }).then(function () { net.busy = false; renderBadge(); prefetch(); if (conflicts.length) showConflict(); else render(); if (Q.some(function (q) { return q.type === 'state' && !Array.isArray(q.value); }) && !net.err) soon(); else if (!net.err && (EXP.some(function (e) { return !e.synced && !(e.hold > Date.now()); }) || Object.keys(ED).some(function (k) { return !ED[k].sent && !(ED[k].hold > Date.now()); }))) soon(); });
  }
  /* id Drive yang filenya sudah ada di HP ini */
  var HAVE = {};
  function loadHave() { return fall().then(function (files) { files.forEach(function (f) { if (f.rid && f.blob) HAVE[f.rid] = true; }); }).catch(function () {}); }
  /* unduh foto/PDF dari HP lain agar bisa dibuka offline */
  function prefetch() {
    if (!cfg || !navigator.onLine) return;
    var want = [];
    Object.keys(S.items || {}).forEach(function (p) { if (/^(photos|pdfs)\//.test(p)) (S.items[p].value || []).forEach(function (x) { if (x && x.rid) want.push(x); }); });
    (D && D.t.panduanPdf || []).forEach(function (x) { if (x.rid) want.push(x); });
    var bp = (D && D.t.bookingPdfs) || {}; Object.keys(bp).forEach(function (k) { bp[k].forEach(function (x) { if (x.rid) want.unshift(x); }); });
    fall().then(function (files) {
      var have = {}; files.forEach(function (f) { if (f.rid && f.blob) have[f.rid] = true; });
      HAVE = have;
      var todo = want.filter(function (x, i) { return !have[x.rid] && want.findIndex(function (y) { return y.rid === x.rid; }) === i; }).slice(0, 60);
      todo.reduce(function (pp, x) {
        return pp.then(function () { return api(cfg, 'getFile', { id: x.rid }, 120000); }).then(function (r) {
          return fput({ lid: x.lid || ('r-' + x.rid), rid: x.rid, name: r.name, mime: r.mime, blob: b64ToBlob(r.base64, r.mime), kind: /pdf/.test(r.mime) ? 'pdf' : 'photo' }).then(function () { HAVE[x.rid] = true; });
        }).catch(function () {});
      }, Promise.resolve()).then(function () { if (todo.length) { if (LY.isOpen()) LY.draw(); else if (location.hash.indexOf('#booking') === 0 && $('#modal').hidden) render(); } });
    });
  }
  function showConflict() {
    var c = conflicts[0]; if (!c) { render(); return; }
    var what = c.change.path.split('/')[0], key = c.change.path.split('/').slice(1).join('/');
    var p = D && D.byKey[key], label = { done: 'status selesai', note: 'catatan', photos: 'foto referensi', pdfs: 'PDF booking', pg: 'centang di panduan', ld: 'tanda selesai', lf: 'tanda suka', seen: 'tanda sudah dilihat', todo: 'daftar yang harus diurus', le: 'isi ide', kumpul: 'titik kumpul', ps: 'daftar tempat', kp: 'centang koper', kg: 'berat koper', lt: 'centang klip', star: 'bintang', mau: 'wahana pilihan', brg: 'daftar barang' }[what] || what;
    var show = function (v) { return /^(done|pg|ld|lf|seen|todo|ps|kp|lt|star|mau|brg)$/.test(what) ? (v ? 'Ya' : 'Tidak') : Array.isArray(v) ? v.length + ' file' : v && typeof v === 'object' ? (v.del ? '(dihapus)' : Object.keys(v).filter(function (k) { return typeof v[k] === 'string' && v[k]; }).map(function (k) { return v[k]; }).join(' · ').slice(0, 240)) : (v || '(kosong)'); };
    // foto: gabungan memakai urutan HP ini, lalu foto yang hanya ada di HP lain
    var fotos = what === 'photos' && Array.isArray(c.change.value) && Array.isArray(c.server.value), both = fotos || (what === 'note' && c.change.value && c.server.value);
    sheet('<div class="hd"><b>Dua HP mengubah ' + esc(label) + '</b></div>' +
      '<p class="sub">' + esc(p ? hotelize(p.n) : key) + '</p>' +
      '<div class="card" style="background:var(--bg)"><p class="lbl">Versi HP ini</p><p style="margin:0">' + esc(show(c.change.value)) + '</p></div>' +
      '<div class="card" style="background:var(--bg)"><p class="lbl">Versi ' + esc((sv('dev/' + c.server.by) || {}).name || 'HP lain') + '</p><p style="margin:0">' + esc(show(c.server.value)) + '</p></div>' +
      '<div class="grid2"><button class="btn" id="cfOther">Pakai versi HP lain</button><button class="btn pri" id="cfMine">Pakai versi saya</button></div>' + (both ? '<button class="btn" id="cfBoth">Gabungkan keduanya</button>' : ''), function (m) {
        var send = function (val) { conflicts.shift(); Q.push(Object.assign({}, c.change, { type: 'state', id: uid(), value: val, force: true, at: nowISO() })); lsSet(K.queue, Q); closeModal(); soon(); showConflict(); };
        if (both) $('#cfBoth', m).onclick = function () { var A = c.change.value, B = c.server.value; send(fotos ? A.concat(B.filter(function (y) { return !A.some(function (x) { return (x.rid && x.rid === y.rid) || (x.lid && x.lid === y.lid); }); })) : B + '\n' + A); };
        $('#cfOther', m).onclick = function () { conflicts.shift(); closeModal(); showConflict(); };
        $('#cfMine', m).onclick = function () { send(c.change.value); };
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

  /* ------------------------------------------------------------ ikon (Lucide, ISC) */
  var ICP = {
    check: '<path d="M20 6 9 17l-5-5"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    pin: '<path d="M20 10c0 4.99-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 14.99 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    nav: '<path d="m3 11 19-9-9 19-2-8-8-2z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    bed: '<path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    minus: '<path d="M5 12h14"/>',
    reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    edit: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/>',
    trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    star: '<path d="M11.53 2.3a.53.53 0 0 1 .95 0l2.31 4.68a2.12 2.12 0 0 0 1.6 1.16l5.17.76a.53.53 0 0 1 .29.9l-3.74 3.64a2.12 2.12 0 0 0-.61 1.88l.88 5.14a.53.53 0 0 1-.77.56l-4.62-2.43a2.12 2.12 0 0 0-1.97 0L6.4 21.01a.53.53 0 0 1-.77-.56l.88-5.14a2.12 2.12 0 0 0-.61-1.88L2.16 9.8a.53.53 0 0 1 .29-.9l5.17-.76a2.12 2.12 0 0 0 1.6-1.16z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    volume: '<path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"/><path d="M16 9a5 5 0 0 1 0 6M19.36 18.36a9 9 0 0 0 0-12.73"/>',
    expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
    smartphone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    map: '<path d="M14.1 4.6a2 2 0 0 0-1.79 0L8.89 6.3a2 2 0 0 1-1.79 0L3.72 4.62A1 1 0 0 0 2.27 5.5v12.76a1 1 0 0 0 .55.9l4.28 2.14a2 2 0 0 0 1.79 0l3.42-1.71a2 2 0 0 1 1.79 0l4.28 2.14a1 1 0 0 0 1.45-.9V7.98a1 1 0 0 0-.55-.9z"/><path d="M15 5.76v15M9 3.24v15"/>',
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>'
  };
  function ic(n, sz) { return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"' + (sz ? ' style="width:' + sz + 'px;height:' + sz + 'px"' : '') + '>' + (ICP[n] || '') + '</svg>'; }
  function gmap(q) { return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q); }
  function gdir(a, b) { return a && a.lat ? 'https://www.google.com/maps/dir/?api=1&origin=' + a.lat + ',' + a.lng + '&destination=' + b.lat + ',' + b.lng + '&travelmode=transit' : 'https://www.google.com/maps/search/?api=1&query=' + b.lat + ',' + b.lng; }
  function dayNo(md) { return D.mds.indexOf(md) + 1; }
  function nowHM() { var p = new Intl.DateTimeFormat('en-GB', { timeZone: zone(), hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()); return p.replace(/^24/, '00'); }
  /* status kegiatan: done | miss (jamnya lewat, belum dicentang) | todo */
  function stOf(p) {
    if (sv('done/' + p.key)) return 'done';
    var t = tokyoMD(), md = p.t.slice(0, 5);
    if (md < t.md || (md === t.md && p.t.slice(6) < nowHM())) return t.iso.slice(0, 4) >= '2027' ? 'miss' : 'todo';
    return 'todo';
  }
  function kmTxt(m) { return m == null ? '' : m < 1000 ? (Math.round(m / 10) * 10) + ' m' : (m < 10000 ? (m / 1000).toFixed(1).replace('.', ',') : Math.round(m / 1000).toLocaleString('id-ID')) + ' km'; }

  /* ------------------------------------------------------------ Jadwal */
  function supRows(md) {
    var out = [];
    (D.t.wc || []).forEach(function (x) { if (x.t && x.t.slice(0, 5) === md) out.push({ t: x.t, kind: 'wc', x: x }); });
    (D.t.mus || []).forEach(function (x) { if (x.t && x.t.slice(0, 5) === md) out.push({ t: x.t, kind: 'mus', x: x }); });
    return out;
  }
  function tlAct(p, prev) {
    var st = stOf(p), d = distM(prev, p), note = sv('note/' + p.key);
    return '<div class="tl ' + st + '"><span class="tm">' + esc(p.t.slice(6)) + '</span><span class="rail"><span class="dot2"></span></span>' +
      '<button class="body" data-act="detail" data-key="' + esc(p.key) + '"><span class="n">' + esc(hotelize(p.n)) + '</span><span class="meta">' +
      (p.k === 'idea' ? '<span class="pill p-opt">opsional</span>' : '') + (st === 'miss' ? '<span class="pill p-miss">terlewat</span>' : '') +
      (d != null && d >= 50 ? '<span class="d">± ' + kmTxt(d) + '</span>' : '') + (note ? '<span>· ada catatan</span>' : '') + (((sv('photos/' + p.key) || []).length) ? '<span>· ' + (sv('photos/' + p.key) || []).length + ' foto</span>' : '') +
      '</span></button><button class="ck" aria-pressed="' + (st === 'done') + '" aria-label="Tandai terlaksana" data-act="done" data-key="' + esc(p.key) + '">' + ic('check', 20) + '</button></div>';
  }
  function tlFac(s) {
    var x = s.x, w = s.kind === 'wc';
    return '<div class="tl fac"><span class="tm">' + esc(s.t.slice(6)) + '</span><span class="rail"><span class="dot2" style="background:' + (w ? 'var(--wc)' : 'var(--mus)') + '"></span></span>' +
      '<a class="fx" style="text-decoration:none;color:inherit" target="_blank" rel="noopener" href="' + gmap(x.q || x.n) + '"><span class="pill ' + (w ? 'p-wc' : 'p-mus') + '">' + (w ? 'WC' : 'Salat') + '</span><span style="font-size:12.5px;line-height:1.4"><b style="font-weight:600;color:var(--h)">' + esc(hotelize(x.n)) + '</b> <span style="color:var(--muted)">' + esc(hotelize(x.note || '')) + '</span></span></a></div>';
  }
  function dayBody(md, stf) {
    var acts = (D.days[md] || []), items = acts.filter(function (p) { return !stf || stOf(p) === stf; }).map(function (p) { return { t: p.t, kind: 'act', p: p }; });
    if (UI.sup && !stf) items = items.concat(supRows(md));
    items.sort(function (a, b) { return a.t === b.t ? (a.kind === 'act' ? -1 : 1) : a.t.localeCompare(b.t); });
    var hot = hotelOfDay(md), h = hot ? '<div class="hotel">' + ic('bed', 15) + '<span>Malam ini: <b>' + esc(hot.name) + '</b></span></div>' : '';
    h += items.map(function (it) {
      if (it.kind !== 'act') return tlFac(it);
      var i = acts.indexOf(it.p), prev = null; for (var j = i - 1; j >= 0; j--) if (acts[j].lat) { prev = acts[j]; break; }
      return tlAct(it.p, prev);
    }).join('');
    var rest = (D.t.rest || {})[md] || [];
    if (UI.sup && !stf && rest.length) h += '<div class="restbox"><p class="slbl" style="color:var(--muted);margin-bottom:4px">TEMPAT ISTIRAHAT KALAU ANAK CAPEK</p>' + rest.map(function (r) { return '<p><b style="color:var(--h)">' + esc(r[0]) + '</b> · ' + esc(r[1]) + ' <a href="' + gmap(r[0]) + '" target="_blank" rel="noopener">Maps</a></p>'; }).join('') + '</div>';
    return h;
  }
  /* kartu masuk ke panduan harian */
  function guideOf(md) { return (D && D.t.panduan && D.t.panduan[md]) || null; }
  function guideCard(md) {
    var g = guideOf(md); if (!g) return '';
    var n = svKeys('pg/' + md + '/d').filter(function (p) { return sv(p); }).length;
    return '<a class="gcard" href="#panduan/' + md + '"><span class="gi">' + ic('map', 20) + '</span><span class="gt"><b>Panduan ' + esc(g.title) + '</b><small>' + (n ? n + ' misi selesai · ketuk untuk lanjut' : esc(g.sub || '')) + '</small></span>' + ic('right', 18) + '</a>';
  }
  function vJadwal() {
    var nd = needData(); if (nd) return nd;
    var today = tokyoMD().md, inTrip = D.mds.indexOf(today) >= 0, scope = UI.filter === 'today' ? 'today' : 'all';
    var mds = scope === 'today' ? (inTrip ? [today] : []) : D.mds;
    var pool = []; mds.forEach(function (md) { pool = pool.concat(D.days[md] || []); });
    var n = { done: 0, todo: 0, miss: 0 }; pool.forEach(function (p) { n[stOf(p)]++; });
    var tot = pool.length, pct = tot ? Math.round(n.done / tot * 100) : 0, stf = UI.st || '';
    var h = hdr('Japan Winter 2027 · ' + mdLabel(D.mds[0]) + ' – ' + mdLabel(D.mds[D.mds.length - 1]), 'Jadwal').replace('class="hdr"', 'class="hdr lift"');
    h += '<div class="card lift-card"><div style="display:flex;gap:14px;align-items:center"><div class="ring" style="background:conic-gradient(var(--ok) ' + pct + '%,#E3E9F4 0)"><div><b>' + pct + '%</b><span>terlaksana</span></div></div>' +
      '<div style="flex:1;min-width:0"><p class="slbl" style="color:var(--muted)">' + (scope === 'today' ? 'HARI INI' + (inTrip ? ' · H' + dayNo(today) : '') : 'SELURUH TRIP · ' + D.mds.length + ' HARI') + '</p><p style="margin:6px 0 0;font:700 17px/1.25 var(--sg);color:var(--h)">' + n.done + ' dari ' + tot + ' kegiatan</p><p class="small" style="margin:4px 0 0">' + (n.miss ? n.miss + ' terlewat belum dicentang' : 'Ketuk kartu di bawah untuk filter') + '</p></div></div>' +
      '<div class="tiles3">' + [['done', 'Terlaksana', 'var(--ok)'], ['todo', 'Belum', 'var(--pri)'], ['miss', 'Terlewat', 'var(--bad)']].map(function (x) {
        var on = stf === x[0]; return '<button class="stile" data-act="stf" data-v="' + x[0] + '" aria-pressed="' + on + '" style="' + (on ? 'border-color:' + x[2] + ';background:#F7FAFF' : '') + '"><b style="color:' + x[2] + '">' + n[x[0]] + '</b><span>' + x[1] + '</span></button>';
      }).join('') + '</div>';
    if (scope === 'all') h += '<div class="strip" aria-label="Progres per hari">' + D.mds.map(function (md) {
      var a = D.days[md] || [], dn = a.filter(function (p) { return sv('done/' + p.key); }).length, ms = a.filter(function (p) { return stOf(p) === 'miss'; }).length, r = a.length ? dn / a.length : 0;
      return '<button class="dbar' + (md === today ? ' now' : '') + '" data-act="jump" data-md="' + md + '" aria-label="H' + dayNo(md) + ' ' + Math.round(r * 100) + '%"><span class="tr"><i style="height:' + Math.max(6, r * 100) + '%;background:' + (r === 1 ? 'var(--ok)' : ms ? 'var(--miss)' : r ? 'var(--pri)' : '#D2DAE8') + '"></i></span><small>' + dayNo(md) + '</small></button>';
    }).join('') + '</div>';
    h += '</div><div class="tbar"><div class="seg"><button data-act="filter" data-v="today" aria-pressed="' + (scope === 'today') + '">Hari ini</button><button data-act="filter" data-v="all" aria-pressed="' + (scope === 'all') + '">Semua hari</button></div>' +
      '<button class="facbtn" data-act="sup" aria-pressed="' + !!UI.sup + '">' + (UI.sup ? ic('check', 15) : '') + 'WC · salat</button></div><div class="wrap">';
    if (stf) h += '<div class="fpill"><span>Filter: ' + { done: 'Terlaksana', todo: 'Belum', miss: 'Terlewat' }[stf] + ' · ' + n[stf] + ' kegiatan</span><button data-act="stf" data-v="">Hapus filter</button></div>';
    if (!mds.length) h += '<div class="card"><p class="ti">Hari ini belum masuk masa trip</p><p class="sub">Trip ' + esc(mdLabel(D.mds[0])) + ' sampai ' + esc(mdLabel(D.mds[D.mds.length - 1])) + '. Pilih Semua hari untuk melihat jadwal lengkap.</p></div>';
    var shown = 0;
    mds.forEach(function (md) {
      var acts = D.days[md] || [], dn = acts.filter(function (p) { return sv('done/' + p.key); }).length, ms = acts.filter(function (p) { return stOf(p) === 'miss'; }).length;
      if (stf && !acts.some(function (p) { return stOf(p) === stf; })) return;
      shown++;
      var open = scope === 'today' || !!stf || (UI.open[md] != null ? UI.open[md] : md === today), r = acts.length ? dn / acts.length : 0, now = md === today;
      h += '<section class="dcard' + (open ? ' open' : '') + (now ? ' now' : '') + (r === 1 ? ' full' : '') + '" id="d-' + md + '"><button class="dhead" data-act="day" data-md="' + md + '" aria-expanded="' + open + '">' +
        '<span class="dbadge">' + (r === 1 ? ic('check', 20) : 'H' + dayNo(md)) + '</span><span class="dmain"><span style="display:flex;gap:6px;align-items:center"><b>' + esc(mdLabel(md)) + '</b>' + (now ? '<span class="nowtag">Hari ini</span>' : '') + '</span>' +
        '<span class="small" style="color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(hotelize((D.t.days.sub || {})[md] || '')) + '</span>' +
        '<span class="pbar"><span class="tr"><i style="width:' + (r * 100).toFixed(0) + '%;background:' + (r === 1 ? 'var(--ok)' : 'var(--pri)') + '"></i></span><span style="color:' + (ms ? 'var(--bad)' : 'var(--muted)') + '">' + dn + '/' + acts.length + (ms ? ' · ' + ms + ' terlewat' : '') + '</span></span></span>' +
        '<span class="chev">' + ic('down', 20) + '</span></button>' + (open ? (stf ? '' : guideCard(md)) + '<div class="tline">' + dayBody(md, stf) + '</div>' : '') + '</section>';
    });
    if (stf && !shown) h += '<div class="empty">Tidak ada kegiatan dengan status ini.</div>';
    return h + '</div>';
  }

  /* ------------------------------------------------------------ Detail (pop-up) */
  function prevOf(p) {
    var arr = D.days[p.t.slice(0, 5)] || [], i = arr.indexOf(p);
    for (var j = i - 1; j >= 0; j--) if (arr[j].lat) return arr[j];
    return null;
  }
  function seqAll() { var a = []; D.mds.forEach(function (md) { a = a.concat(D.days[md] || []); }); return a; }
  function expFor(key) {
    var list = SEXP.filter(function (x) { return x.key === key; }).map(function (x) { return { yen: x.yen, item: x.item, bayar: x.bayar }; });
    EXP.forEach(function (e) { if (e.key === key) list.push({ yen: e.currency === 'IDR' ? e.nominal / D.fx : e.nominal, item: e.item, pending: !e.synced }); });
    return list;
  }
  function detailHTML(key) {
    var p = D.byKey[key];
    if (!p) return '<div class="dtop"><div class="grab"></div><h2>Tidak ditemukan</h2></div><div class="in"><p class="sub">Kegiatan ini tidak ada lagi di data terbaru.</p><button class="btn" data-act="closedetail">Tutup</button></div>';
    var I = p.info || {}, md = p.t ? p.t.slice(0, 5) : '', st = stOf(p), done = st === 'done';
    var seq = seqAll(), si = seq.indexOf(p), pv = seq[si - 1], nx = seq[si + 1];
    var h = '<div class="dtop"><div class="grab"></div><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="eyebrow" style="font-size:12px;opacity:.85">H' + dayNo(md) + ' · ' + esc(mdLabel(md)) + ' · ' + esc(p.t.slice(6)) + '</span><button class="x2" data-act="closedetail" aria-label="Tutup">' + ic('x', 20) + '</button></div>' +
      '<h2>' + esc(hotelize(p.n)) + '</h2><div style="display:flex;gap:6px;flex-wrap:wrap">' + (p.k === 'idea' ? '<span class="pill p-opt">opsional</span>' : '') + (done ? '<span class="pill p-ok">Terlaksana</span>' : st === 'miss' ? '<span class="pill p-miss">Terlewat</span>' : '<span class="pill" style="background:rgba(255,255,255,.16);color:#fff">Belum</span>') + '</div></div><div class="in">';
    var prev = prevOf(p), mi = D.mds.indexOf(md), hot = (mi > 0 ? hotelOfDay(D.mds[mi - 1]) : null) || hotelOfDay(md);
    h += '<div class="btnrow"><button class="btn ' + (done ? '' : 'okfill') + '" data-act="done" data-key="' + esc(key) + '">' + ic(done ? 'reset' : 'check') + (done ? ' Batalkan' : ' Tandai terlaksana') + '</button><a class="btn" target="_blank" rel="noopener" href="' + (p.lat ? gdir(prev, p) : gmap(p.n)) + '">' + ic('nav') + ' Maps</a></div>';
    var d = distM(prev, p);
    h += '<div class="from"><span class="sq">' + ic('route', 18) + '</span><div style="flex:1;min-width:0"><p class="slbl" style="color:var(--pri);margin-bottom:4px">TRANSPORT</p><p style="margin:0;font-size:13.5px;color:var(--h);font-weight:600">Dari ' + esc(prev ? hotelize(prev.n) : (hot ? hot.name : 'titik sebelumnya')) + (d != null && d >= 50 ? ' · ± ' + kmTxt(d) : '') + '</p>' +
      (p.route ? '<p class="small" style="margin:4px 0 0;line-height:1.5">' + rich(hotelize(p.route)) + '</p>' : '') + (p.gwr ? '<p class="small" style="margin:6px 0 0;line-height:1.5;background:var(--bg);border-radius:8px;padding:6px 8px"><b>Google Maps ♿</b> (dicek 11 Nov): ' + rich(hotelize(p.gwr)) + '</p>' : '') + '</div></div>';
    var gp = (D.t.panduanPdf || []).map(function (x, i) { return { x: x, i: i }; }).filter(function (o) { return o.x.key === key; });
    h += guideCard(md);
    if (gp.length) h += '<div class="card"><p class="slbl" style="color:var(--bad)">PANDUAN PDF</p>' + gp.map(function (o) { return '<button class="pdf" data-act="guidepdf" data-i="' + o.i + '"><span class="ic">PDF</span><span class="nm">' + esc(o.x.name) + '</span><span class="of">' + (HAVE[o.x.rid] ? '✓ tersimpan' : 'ketuk untuk unduh') + '</span></button>'; }).join('') + '</div>';
    var note = gp.length && p.note ? p.note.replace(/<a [^>]*>[^<]*panduan PDF[^<]*<\/a>(<br>)?/i, '') : p.note;
    if (note) h += '<div class="card"><p class="slbl" style="color:var(--brown)">CATATAN</p><p style="margin:0;font-size:13.5px">' + rich(hotelize(note)) + '</p></div>';
    var secs = [['DESKRIPSI', 'var(--h)', I.d], ['FOTO IKONIK', 'var(--brown)', I.f], ['MUST SEE', 'var(--bad)', I.m], ['RUTE &amp; BIAYA', 'var(--pri)', I.r], ['AKSES STROLLER', 'var(--ok)', I.a], ['TIKET MASUK', 'var(--vio)', I.t]];
    var sh = secs.filter(function (s) { return s[2] && s[2] !== '—'; }).map(function (s) {
      var extra = s[0] === 'FOTO IKONIK' ? ' <a href="https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(p.n.replace(/\(.*?\)/g, '') + ' Japan') + '" target="_blank" rel="noopener">Lihat foto</a>' : '';
      return '<div class="sec"><h3 style="color:' + s[1] + '">' + s[0] + '</h3><p>' + rich(hotelize(s[2])) + extra + '</p></div>';
    }).join('');
    if (sh) h += '<div class="card" style="gap:0">' + sh + '<p class="small" style="margin:8px 0 0">Biaya per orang (dewasa / anak). ESTIMASI per Nov 2026 kecuali disebut sumbernya.</p></div>';
    var photos = sv('photos/' + key) || [];
    h += '<div class="card"><p class="slbl" style="color:var(--vio)">FOTO REFERENSI</p><div class="grid3">' +
      photos.map(function (x, i) { return '<button class="thumb" data-act="photo" data-key="' + esc(key) + '" data-i="' + i + '" data-lid="' + esc(x.lid || '') + '" data-rid="' + esc(x.rid || '') + '"><span>' + esc(x.note || x.name || 'Foto') + '</span></button>'; }).join('') +
      '<label class="add"><b>+</b>Upload foto<input type="file" accept="image/*" hidden data-act="addphoto" data-key="' + esc(key) + '"></label></div><p class="small" style="margin:0">Tersimpan di HP (bisa dibuka tanpa sinyal), lalu dikirim ke Drive dan HP lain saat ada sinyal.</p></div>';
    var c = p.planc || [0, 0, 0], ex = expFor(key), act = ex.reduce(function (s, x) { return s + (x.yen || 0); }, 0);
    h += '<div class="card"><p class="slbl" style="color:var(--muted)">CATATAN SAYA</p><textarea data-act="note" data-key="' + esc(key) + '" placeholder="Tulis catatan… (tersinkron ke semua HP)">' + esc(sv('note/' + key) || '') + '</textarea></div>';
    h += '<div class="card" style="gap:0"><div class="kv"><span class="k">Biaya plan</span><span class="v num">Transport ' + yen(c[0]) + ' · tiket ' + yen(c[1]) + ' · makan ' + yen(c[2]) + ' <span class="small">(keluarga, ESTIMASI)</span>' + ((D.t.plannote || {})[p.n] ? '<br><span class="small">' + esc(hotelize(D.t.plannote[p.n])) + '</span>' : '') + '</span></div>' +
      '<div class="kv"><span class="k">Aktual</span><span class="v num">' + (ex.length ? yen(act) + ' · ' + rp(act * D.fx) + ' · ' + ex.length + ' transaksi' + (ex.some(function (x) { return x.pending; }) ? ' (sebagian menunggu sinyal)' : '') : '<span class="small">Belum dicatat</span>') + '</span></div></div>';
    h += '<a class="btn pri" href="#budget/new/' + encodeURIComponent(key) + '">' + ic('wallet') + ' Catat pengeluaran</a>';
    h += '<div class="btnrow"><button class="btn nav2" ' + (pv ? 'data-act="detail" data-key="' + esc(pv.key) + '" aria-label="Sebelumnya: ' + esc(hotelize(pv.n)) + '"' : 'disabled') + '>' + ic('left') + ' Sebelumnya</button>' +
      '<button class="btn nav2" ' + (nx ? 'data-act="detail" data-key="' + esc(nx.key) + '" aria-label="Berikutnya: ' + esc(hotelize(nx.n)) + '"' : 'disabled') + '>Berikutnya ' + ic('right') + '</button></div>';
    return h + '</div>';
  }
  function openDetail(key) {
    var m = $('#modal'), old = $('.sheet', m), keepTop = old && old.getAttribute('data-key') === key ? old.scrollTop : 0;
    sheet(detailHTML(key), null, true, 'dsheet');
    var s = $('.sheet', m); s.setAttribute('data-key', key); s.scrollTop = keepTop;
    paintThumbs();
  }

  /* ------------------------------------------------------------ Peta */
  var MZ = { z: 1, cx: 0.5, cy: 0.5, sel: -1, key: '' };
  function durMin(p, prev) {
    var dd = distM(prev, p);
    if (dd != null && dd > 300000) { var dm = String(prev.n || '').match(/(\d\d):(\d\d)/); var tm = p.t ? toMin(p.t.slice(6)) : 0; if (dm && tm) { var x = tm - (+dm[1] * 60 + +dm[2]); if (x > 0 && x < 600) return x; } return Math.round(60 + dd / 1000 / 400 * 60); }
    var srcs = [p.route, /^(\d|jalan kaki)/i.test(String(p.gwr || '')) ? p.gwr : '', (p.info || {}).r];
    for (var i = 0; i < srcs.length; i++) {
      var s = plain(String(srcs[i] || '')); if (!s) continue;
      var m = 0, j = s.match(/(\d+(?:[.,]\d+)?)\s*jam/i), mm = s.match(/(\d+)(?:\s*[–-]\s*(\d+))?\s*(?:mnt|menit|min)\b/i);
      if (j) m += parseFloat(j[1].replace(',', '.')) * 60;
      if (mm) m += mm[2] ? (+mm[1] + +mm[2]) / 2 : +mm[1];
      if (m > 0 && m < 600) return Math.round(m);
    }
    var d = distM(prev, p); if (d == null) return 0; var km = d / 1000;
    return Math.round(km < 1.2 ? km / 4 * 60 : km < 30 ? 10 + km * 3 : 60 + km / 400 * 60);
  }
  function hm(min) { min = Math.round(min); var h = Math.floor(min / 60), m = min % 60; return h ? h + ' j' + (m ? ' ' + m + ' m' : '') : m + ' m'; }
  function toMin(t) { return +t.slice(0, 2) * 60 + +t.slice(3, 5); }
  function sunTimes(md, lat, lng) {
    var y = 2027, mo = +md.slice(0, 2), d = +md.slice(3), yy = y, mm = mo; if (mm <= 2) { yy -= 1; mm += 12; }
    var A = Math.floor(yy / 100), B = 2 - A + Math.floor(A / 4), J = Math.floor(365.25 * (yy + 4716)) + Math.floor(30.6001 * (mm + 1)) + d + B - 1524.5 - lng / 360;
    var Dd = J - 2451545, g = (357.529 + 0.98560028 * Dd) % 360 * Math.PI / 180, q = (280.459 + 0.98564736 * Dd) % 360;
    var L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) % 360 * Math.PI / 180, e = (23.439 - 0.00000036 * Dd) * Math.PI / 180;
    var RA = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) * 180 / Math.PI / 15, decl = Math.asin(Math.sin(e) * Math.sin(L));
    var EqT = q / 15 - ((RA % 24) + 24) % 24; EqT = ((EqT + 12) % 24 + 24) % 24 - 12;
    var noon = 12 + 9 - lng / 15 - EqT, phi = lat * Math.PI / 180;
    var T = function (a) { return Math.acos((-Math.sin(a * Math.PI / 180) - Math.sin(phi) * Math.sin(decl)) / (Math.cos(phi) * Math.cos(decl))) * 180 / Math.PI / 15; };
    var asr = function () { var a = Math.atan(1 / (1 + Math.tan(Math.abs(phi - decl)))); return Math.acos((Math.sin(a) - Math.sin(phi) * Math.sin(decl)) / (Math.cos(phi) * Math.cos(decl))) * 180 / Math.PI / 15; };
    var f = function (h) { var t = Math.round(h * 60); return ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + t % 60).slice(-2); };
    return { Subuh: f(noon - T(20) + 2 / 60), Terbit: f(noon - T(0.833)), Zuhur: f(noon + 2 / 60), Asar: f(noon + asr() + 2 / 60), Magrib: f(noon + T(0.833) + 2 / 60), Isya: f(noon + T(18) + 2 / 60) };
  }
  function qibla(lat, lng) { var k = [21.4225 * Math.PI / 180, 39.8262 * Math.PI / 180], p = lat * Math.PI / 180, l = lng * Math.PI / 180; var b = Math.atan2(Math.sin(k[1] - l), Math.cos(p) * Math.tan(k[0]) - Math.sin(p) * Math.cos(k[1] - l)); return (b * 180 / Math.PI + 360) % 360; }
  function anchorOf(md) { var a = D.t.days && D.t.days.anchor && D.t.days.anchor[md]; return a && D.t.anchors ? D.t.anchors[a] : null; }
  function dayStats(md) {
    var a = (D.days[md] || []).filter(function (p) { return p.lat; }), trav = 0;
    a.forEach(function (p, i) { if (i) trav += durMin(p, a[i - 1]); });
    var span = a.length > 1 ? toMin(a[a.length - 1].t.slice(6)) - toMin(a[0].t.slice(6)) : 0;
    return { a: a, trav: trav, span: Math.max(span, 0), first: a[0] ? a[0].t.slice(6) : '', last: a.length ? a[a.length - 1].t.slice(6) : '' };
  }
  function nearest(list, p) { var best = null, bd = 1e12; list.forEach(function (x) { if (!x.lat) return; var d = distM(p, x); if (d < bd) { bd = d; best = x; } }); return best ? { x: best, d: bd } : null; }
  function vPeta(arg) {
    var nd = needData(); if (nd) return nd;
    var today = tokyoMD().md, inTrip = D.mds.indexOf(today) >= 0, scope = arg === 'semua' ? 'all' : 'today';
    var md = arg && arg !== 'semua' ? arg : (inTrip ? today : D.mds[0]);
    var mk = scope + md; if (MZ.key !== mk) { MZ = { z: 1, cx: 0.5, cy: 0.5, sel: -1, key: mk }; }
    var pins = [], fac = [], hotelPin = null, far = [];
    if (scope === 'today') {
      var st = dayStats(md);
      pins = st.a.map(function (p, i) { return { lat: p.lat, lng: p.lng, lbl: String(i + 1), p: p, col: sv('done/' + p.key) ? 'var(--ok)' : 'var(--pri)' }; });
      if (UI.sup) supRows(md).forEach(function (s) { if (s.x.lat) fac.push({ lat: s.x.lat, lng: s.x.lng, kind: s.kind, x: s.x }); });
      var an = anchorOf(md); if (an && an.lat) hotelPin = { lat: an.lat, lng: an.lng, name: (hotelOfDay(md) || an).name };
    } else {
      D.mds.forEach(function (m) { var a = (D.days[m] || []).filter(function (p) { return p.lat; }); if (!a.length) return; var la = 0, ln = 0; a.forEach(function (p) { la += p.lat; ln += p.lng; }); pins.push({ lat: la / a.length, lng: ln / a.length, lbl: String(dayNo(m)), md: m, col: a.every(function (p) { return sv('done/' + p.key); }) ? 'var(--ok)' : m === today ? 'var(--pri)' : 'var(--navy)' }); });
    }
    pins.forEach(function (p, i) { if (i) { var d = distM(pins[i - 1], p); if (d > 300000) far.push([pins[i - 1], p, d]); } });
    var all = pins.concat(fac).concat(hotelPin ? [hotelPin] : []);
    var hdrT = scope === 'today' ? 'H' + dayNo(md) + ' · ' + mdLabel(md) + (md === today ? ' · hari ini' : inTrip ? '' : ' · hari pertama') : D.mds.length + ' hari · ' + pins.length + ' titik pusat harian';
    var h = hdr(hdrT, 'Peta', '<div class="seg"><button data-act="goto" data-v="#peta" aria-pressed="' + (scope === 'today') + '">Hari ini</button><button data-act="goto" data-v="#peta/semua" aria-pressed="' + (scope === 'all') + '">Semua</button></div>');
    // estimasi waktu
    var boxes;
    if (scope === 'today') {
      var s1 = dayStats(md), an2 = anchorOf(md) || s1.a[0] || { lat: 35.7, lng: 139.8 }, sun = sunTimes(md, an2.lat, an2.lng);
      boxes = [[s1.first ? s1.first + '–' + s1.last : '—', 'jam kegiatan'], [hm(s1.trav), 'di perjalanan'], [hm(Math.max(0, s1.span - s1.trav)), 'di lokasi'], [sun.Terbit + '–' + sun.Magrib, 'terang']];
    } else {
      var tt = 0, tl = 0, nn = 0; D.mds.forEach(function (m) { var s2 = dayStats(m); if (!s2.a.length) return; nn++; tt += s2.trav; tl += Math.max(0, s2.span - s2.trav); });
      boxes = [[D.mds.length + ' hari', mdLabel(D.mds[0]).slice(4) + ' – ' + mdLabel(D.mds[D.mds.length - 1]).slice(4)], [hm(tt), 'total perjalanan'], [hm(nn ? tl / nn : 0), 'rata-rata di lokasi/hari'], [hm(nn ? tt / nn : 0), 'rata-rata perjalanan/hari']];
    }
    h += '<div class="stats4">' + boxes.map(function (b) { return '<div><b>' + esc(b[0]) + '</b><span class="l">' + esc(b[1]) + '</span></div>'; }).join('') + '</div>' +
      '<p class="small" style="margin:6px 16px 0">ESTIMASI: durasi dari teks rute artifact; kalau kosong, dari jarak garis lurus.</p><div class="wrap">';
    if (!all.length) return h + '<div class="empty">Tidak ada titik berkoordinat.</div></div>';
    // proyeksi
    var la = all.map(function (p) { return p.lat; }), ln = all.map(function (p) { return p.lng; });
    var a0 = Math.min.apply(null, la), a1 = Math.max.apply(null, la), b0 = Math.min.apply(null, ln), b1 = Math.max.apply(null, ln);
    var W = Math.min(window.innerWidth || 380, 560) - 28, H = 330, kx = Math.cos((a0 + a1) / 2 * Math.PI / 180);
    var sx = Math.max((b1 - b0) * kx, 0.002), sy = Math.max(a1 - a0, 0.002), pad = 0.1;
    var sc = Math.min(W * (1 - 2 * pad) / sx, H * (1 - 2 * pad) / sy);
    var bx = function (p) { return (W / 2 + ((p.lng - (b0 + b1) / 2) * kx) * sc) / W; }, by = function (p) { return (H / 2 - (p.lat - (a0 + a1) / 2) * sc) / H; };
    var X = function (p) { return ((bx(p) - MZ.cx) * MZ.z + 0.5) * 100; }, Y = function (p) { return ((by(p) - MZ.cy) * MZ.z + 0.5) * 100; };
    var widthM = W / sc / kx * 111320 / MZ.z * kx, nice = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000].filter(function (v) { return v <= widthM * 0.3; }).pop() || 20;
    var svg = '<svg class="route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">';
    if (hotelPin && pins.length) svg += '<line x1="' + X(hotelPin) + '" y1="' + Y(hotelPin) + '" x2="' + X(pins[0]) + '" y2="' + Y(pins[0]) + '" stroke="#8E9AAD" stroke-width="1.5" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>';
    pins.forEach(function (p, i) { if (!i) return; var q = pins[i - 1], isFar = distM(q, p) > 300000; svg += '<line x1="' + X(q) + '" y1="' + Y(q) + '" x2="' + X(p) + '" y2="' + Y(p) + '" stroke="' + (isFar ? '#E0A040' : '#0069FF') + '" stroke-opacity=".7" stroke-width="' + (isFar ? 2 : 3) + '"' + (isFar ? ' stroke-dasharray="6 6"' : '') + ' vector-effect="non-scaling-stroke"/>'; });
    svg += '</svg>';
    var nextI = -1; if (scope === 'today') pins.some(function (p, i) { if (!sv('done/' + p.p.key)) { nextI = i; return true; } });
    var sel = MZ.sel >= 0 ? pins[MZ.sel] : null;
    var mp = '<div class="card" style="padding:0;gap:0;overflow:hidden"><div class="mapbox" id="mapbox">' + svg +
      fac.map(function (f) { return '<a class="fpin" style="left:' + X(f) + '%;top:' + Y(f) + '%;background:' + (f.kind === 'wc' ? 'var(--wc)' : 'var(--mus)') + '" target="_blank" rel="noopener" href="' + gmap(f.x.q || f.x.n) + '" aria-label="' + esc(f.x.n) + '">' + (f.kind === 'wc' ? 'WC' : 'S') + '</a>'; }).join('') +
      (hotelPin ? '<span class="hpin" style="left:calc(' + X(hotelPin) + '% + 12px);top:calc(' + Y(hotelPin) + '% - 12px)" title="' + esc(hotelPin.name) + '">' + ic('bed', 16) + '</span>' : '') +
      pins.map(function (p, i) { var s2 = MZ.sel === i, sz = s2 ? 38 : 30; return '<button class="pin' + (i === nextI ? ' pulse' : '') + '" data-act="msel" data-i="' + i + '" style="left:' + X(p) + '%;top:' + Y(p) + '%;width:' + sz + 'px;height:' + sz + 'px;background:' + (s2 ? 'var(--navy)' : p.col) + ';z-index:' + (s2 ? 8 : 5) + '" aria-label="Titik ' + p.lbl + '">' + p.lbl + '</button>'; }).join('') +
      (sel ? '<span class="bubble" style="left:' + X(sel) + '%;top:' + Y(sel) + '%">' + esc(sel.p ? hotelize(sel.p.n) : 'H' + sel.lbl + ' · ' + mdLabel(sel.md)) + '</span>' : '') +
      '<span class="zlbl">' + (MZ.z === 1 ? 'Semua titik' : MZ.z + '×') + '</span>' +
      '<div class="zoom"><button data-act="mz" data-v="+" aria-label="Perbesar">' + ic('plus', 20) + '</button><button data-act="mz" data-v="-" aria-label="Perkecil">' + ic('minus', 20) + '</button><button data-act="mz" data-v="0" aria-label="Tampilkan semua" style="border-bottom:0">' + ic('reset', 18) + '</button></div>' +
      '<div class="scale"><i style="width:' + (nice / widthM * W).toFixed(0) + 'px"></i>' + kmTxt(nice) + '</div></div>' +
      '<div class="layers"><span class="kchip" style="background:var(--prisoft);color:var(--pri)"><i style="background:var(--pri);border-radius:50%"></i>' + (scope === 'today' ? 'Kegiatan' : 'Pusat hari') + '</span>' +
      (scope === 'today' ? '<button class="kchip" data-act="sup" aria-pressed="' + !!UI.sup + '"><i style="background:var(--wc)"></i>WC · <i style="background:var(--mus)"></i>Salat</button>' + (hotelPin ? '<span class="kchip"><i style="background:var(--navy)"></i>Hotel</span>' : '') : '') + '</div>' +
      (far.length ? '<div class="farbox">' + ic('alert', 16) + '<span>' + far.map(function (f) { return '<b>' + esc(f[0].p ? hotelize(f[0].p.n) : 'H' + f[0].lbl) + ' → ' + esc(f[1].p ? hotelize(f[1].p.n) : 'H' + f[1].lbl) + '</b> ± ' + kmTxt(f[2]); }).join('; ') + ' (pesawat/shinkansen, garis putus-putus, tidak sesuai skala jalan).</span></div>' : '') + '</div>';
    h += mp;
    if (sel) {
      if (sel.p) {
        var p = sel.p, prv = MZ.sel > 0 ? pins[MZ.sel - 1].p : null, nw = nearest(D.t.wc || [], p), nm = nearest(D.t.mus || [], p), an3 = anchorOf(p.t.slice(0, 5));
        h += '<div class="card"><p class="slbl" style="color:var(--pri)">TITIK ' + sel.lbl + ' · ' + esc(p.t.slice(6)) + '</p><p class="ti" style="margin:0">' + esc(hotelize(p.n)) + '</p>' +
          (prv ? '<p class="small" style="margin:0">± ' + kmTxt(distM(prv, p)) + ' dari titik ' + MZ.sel + ' · ± ' + hm(durMin(p, prv)) + ' perjalanan (ESTIMASI)</p>' : '') +
          [[nw, 'WC', 'var(--wc)', 'Toilet terdekat'], [nm, 'S', 'var(--mus)', 'Musala terdekat']].filter(function (x) { return x[0]; }).map(function (x) { return '<a class="near" style="text-decoration:none;color:inherit" target="_blank" rel="noopener" href="' + gmap(x[0].x.q || x[0].x.n) + '"><span class="sq" style="background:' + x[2] + '">' + x[1] + '</span><span style="flex:1;min-width:0"><span class="small" style="display:block">' + x[3] + '</span><span style="display:block;font-weight:600;color:var(--h);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(hotelize(x[0].x.n)) + '</span></span><b>' + kmTxt(x[0].d) + '</b></a>'; }).join('') +
          (an3 && an3.lat ? '<div class="near"><span class="sq" style="background:var(--navy)">' + ic('bed', 14) + '</span><span style="flex:1;min-width:0"><span class="small" style="display:block">Ke hotel</span><span style="display:block;font-weight:600;color:var(--h)">' + esc((hotelOfDay(p.t.slice(0, 5)) || an3).name) + '</span></span><b>' + kmTxt(distM(p, an3)) + '</b></div>' : '') +
          '<div class="btnrow"><a class="btn pri" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + p.lat + ',' + p.lng + '&travelmode=transit">' + ic('nav') + ' Arahkan ke sini</a><button class="btn" data-act="detail" data-key="' + esc(p.key) + '">Detail</button></div></div>';
      } else {
        h += '<div class="card"><p class="slbl" style="color:var(--pri)">H' + sel.lbl + ' · ' + esc(mdLabel(sel.md)) + '</p><p class="sub" style="margin:0">' + esc(hotelize((D.t.days.sub || {})[sel.md] || '')) + '</p><a class="btn" href="#peta/' + sel.md + '">Buka peta hari ini</a></div>';
      }
    }
    // daftar rute
    h += '<div class="card" style="gap:8px;background:transparent;padding:0;box-shadow:none"><p class="slbl" style="color:var(--muted);margin:4px 2px">' + (scope === 'today' ? 'URUTAN RUTE' : 'PER HARI') + '</p>' + pins.map(function (p, i) {
      var q = i ? pins[i - 1] : null, d2 = q ? distM(q, p) : null;
      return '<button class="leg' + (MZ.sel === i ? ' sel' : '') + '" data-act="msel" data-i="' + i + '"><span class="no" style="background:' + p.col + '">' + p.lbl + '</span><span style="flex:1;min-width:0"><span style="display:block;font-weight:600;font-size:14px;color:var(--h);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(p.p ? hotelize(p.p.n) : mdLabel(p.md)) + '</span><span class="small" style="display:block">' + (p.p ? esc(p.p.t.slice(6)) + (q ? ' · ± ' + kmTxt(d2) + ' · ± ' + hm(durMin(p.p, q.p)) : ' · titik awal') : esc(hotelize((D.t.days.sub || {})[p.md] || '')).slice(0, 70)) + '</span></span></button>';
    }).join('') + '</div>';
    if (scope === 'today' && pins.length > 1) {
      var o = pins[0], dst = pins[pins.length - 1], wp = pins.slice(1, -1).slice(0, 8).map(function (x) { return x.lat + ',' + x.lng; }).join('|');
      h += '<a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&origin=' + o.lat + ',' + o.lng + '&destination=' + dst.lat + ',' + dst.lng + (wp ? '&waypoints=' + encodeURIComponent(wp) : '') + '&travelmode=transit">' + ic('map') + ' Semua titik di Google Maps</a>';
    }
    h += '<p class="small" style="text-align:center;margin:4px 0 0">Skema posisi, bukan peta jalan. Unduh peta offline kota di Google Maps sebelum berangkat.</p>';
    return h + '</div>';
  }

  /* ------------------------------------------------------------ Booking */
  /* PDF bawaan data trip (Drive) + PDF yang dilampirkan dari HP */
  function pdfsOf(bkey) { return ((D && D.t.bookingPdfs && D.t.bookingPdfs[bkey]) || []).concat(sv('pdfs/' + bkey) || []); }
  function pdfList(bkey) {
    var list = pdfsOf(bkey);
    return list.map(function (x, i) { return '<button class="pdf" data-act="openpdf" data-bkey="' + esc(bkey) + '" data-i="' + i + '"><span class="ic">' + (/pdf/i.test(x.mime || x.name) ? 'PDF' : 'IMG') + '</span><span class="nm">' + esc(x.name) + '</span><span class="of">' + (!x.rid ? 'menunggu sinyal' : x.lid || HAVE[x.rid] ? '✓ tersimpan' : 'ketuk untuk unduh') + '</span></button>'; }).join('') +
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
    (D.t.dokumen || []).forEach(function (a) {
      h += '<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span class="lbl">Dokumen perjalanan</span><span class="st go">' + esc(a.tag) + '</span></div><p class="ti">' + esc(a.title) + '</p><p class="sub">' + esc(a.sub) + '</p>' +
        a.fields.map(function (f) { return '<div class="kv"><span class="k">' + esc(f[0]) + '</span><span class="v">' + esc(f[1]) + '</span></div>'; }).join('') + pdfList('bk-' + hid(a.title)) + '</div>';
    });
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
  function planTotals(md) {
    var t = { Hotel: 0, 'Tiket & atraksi': 0, Makan: 0, Transport: 0, Pesawat: 0 };
    D.pts.forEach(function (p) {
      if (!p.t || p.k !== 'it' || !p.planc || (md && p.t.slice(0, 5) !== md)) return;
      if (/\((H0\d)\)\s*$/.test(p.n)) { t.Hotel += (+p.planc[0] || 0) + (+p.planc[1] || 0) + (+p.planc[2] || 0); return; }
      t.Transport += +p.planc[0] || 0; t['Tiket & atraksi'] += +p.planc[1] || 0; t.Makan += +p.planc[2] || 0;
    });
    if (md) return t;
    (D.t.fixed || []).forEach(function (f) { t.Hotel += +f[2] || 0; });
    ((D.t.bookings && D.t.bookings.anc) || []).forEach(function (a) { if (a.title.indexOf('✈') < 0) return; a.fields.forEach(function (f) { var m = f[0] === 'Biaya' && f[1].match(/≈\s*¥([\d.]+)/); if (m) t.Pesawat += +m[1].replace(/\./g, ''); }); });
    return t;
  }
  function allExpenses() {
    var rows = SEXP.map(function (x) { return { id: x.appId || '', tanggal: x.tanggal, item: x.item, kategori: x.kategori, yen: x.yen, nominal: x.nominal, currency: x.currency, target: x.target, bayar: x.bayar, catatan: x.catatan, key: x.key, sumber: x.sumber }; });
    EXP.forEach(function (e) { if (!rows.some(function (r) { return r.id && r.id === e.id; })) rows.push({ id: e.id, tanggal: e.tanggal, item: e.item, kategori: e.kategori, yen: e.currency === 'IDR' ? e.nominal / D.fx : e.nominal, nominal: e.nominal, currency: e.currency, target: true, bayar: ({ cash: 'Cash/Suica/IC', cc: 'Kartu kredit', debit: 'Debit', ic: 'Cash/Suica/IC', qr: 'Cash/Suica/IC' })[e.bayar], catatan: e.catatan, key: e.key, sumber: 'App', pending: !e.synced }); });
    rows.forEach(function (r) { if (r.bayar === 'Kartu kredit/debit') r.bayar = /\[Debit\]/.test(r.catatan) ? 'Debit' : 'Kartu kredit'; if (/^(Tunai|Cash|Suica\/IC|Suica|IC|QR)$/i.test(r.bayar || '')) r.bayar = 'Cash/Suica/IC'; r.catatan = String(r.catatan || '').replace(/\[(CC|Debit)\]\s*/, ''); var m = r.catatan.match(/\[kat:([^\]]+)\]/); if (m) { r.kategori = m[1]; r.catatan = r.catatan.replace(m[0], '').trim(); } if (KAT_OLD[r.kategori]) r.kategori = KAT_OLD[r.kategori]; if (KAT.indexOf(r.kategori) < 0) r.kategori = 'Lain-lain'; });
    rows = rows.filter(function (r) { return !(r.id && ED[r.id] && ED[r.id].del); });
    rows.forEach(function (r) {
      var u = r.id && ED[r.id] && ED[r.id].set; if (!u) return; if (!ED[r.id].sent) r.edited = true;
      ['tanggal', 'item', 'kategori'].forEach(function (k) { if (u[k]) r[k] = u[k]; });
      if (u.bayar) r.bayar = { cash: 'Cash/Suica/IC', cc: 'Kartu kredit', debit: 'Debit' }[u.bayar];
      if (u.nominal) { r.nominal = u.nominal; r.currency = u.currency; r.yen = u.currency === 'IDR' ? u.nominal / D.fx : u.nominal; }
    });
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
    if (un > 0 && room > 0) out.push([un > room ? 'bad' : un > room * .8 ? 'warn' : 'ok', 'Belanja tanpa plan sudah ' + rpBig(un) + ' = ' + Math.round(un / room * 100) + '% dari ruang bebas.' + (un > room * .8 ? ' Tahan belanja sampai hari terakhir supaya tidak dobel beli.' : '')]);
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
    var per = UI.bper === 'today' ? 'today' : 'trip', tk = tokyoMD(), tmd = D.mds.indexOf(tk.md) >= 0 ? tk.md : D.mds[0];
    var plan = planTotals(per === 'today' ? tmd : null), ex = allExpenses().filter(function (r) { return r.target !== false && (per === 'trip' || r.tanggal === '2027-' + tmd); });
    var tp = 0; Object.keys(plan).forEach(function (k) { tp += plan[k]; });
    var ta = ex.reduce(function (s, r) { return s + (r.yen || 0); }, 0), target = per === 'today' ? Math.round(1000000 / D.mds.length) : 1000000, kont = 0.1;
    var byK = {}; ex.forEach(function (r) { byK[r.kategori] = (byK[r.kategori] || 0) + r.yen; });
    var mode = UI.pie || (ta > 0 ? 'aktual' : 'plan'), src = mode === 'plan' ? plan : byK;
    var cats = KAT.concat(byK['Lain-lain'] ? ['Lain-lain'] : []), vals = cats.map(function (k) { return [k, src[k] || 0]; }), vt = 0; vals.forEach(function (v) { vt += v[1]; });
    var h = hdr('Budget keluarga · kurs Rp' + String(D.fx).replace('.', ',') + '/¥', 'Budget') + '<div class="wrap">';
    h += '<div class="tbar" style="padding:0"><div class="seg"><button data-act="bper" data-v="trip" aria-pressed="' + (per === 'trip') + '">Seluruh trip</button><button data-act="bper" data-v="today" aria-pressed="' + (per === 'today') + '">Hari ini · H' + dayNo(tmd) + '</button></div></div>';
    h += '<div class="card"><p class="lbl">Ringkasan' + (per === 'today' ? ' · ' + esc(mdLabel(tmd)) + ' (target = rata-rata harian)' : '') + '</p><div class="grid2"><div><p class="sub">Plan (ESTIMASI)</p><p class="big num">' + rpJt(tp) + '</p><p class="small num">' + rpBig(tp) + ' · ' + yen(tp) + '</p></div><div><p class="sub">Aktual</p><p class="big num">' + rpJt(ta) + '</p><p class="small num">' + rpBig(ta) + ' · ' + yen(ta) + '</p></div></div>' +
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

  /* ------------------------------------------------------------ Lainnya: papan ide (tambah / edit / hapus, sinkron per item) */
  function Lx() { return (D && D.t.lainnya) || {}; }
  function svKeys(prefix) {
    var o = {}; Object.keys(S.items || {}).forEach(function (p) { if (p.indexOf(prefix) === 0) o[p] = 1; });
    Q.forEach(function (q) { if (q.type === 'state' && q.path.indexOf(prefix) === 0) o[q.path] = 1; });
    return Object.keys(o);
  }
  function dayLbl(d) { return d && /^\d\d-\d\d$/.test(d) && D.mds.indexOf(d) >= 0 ? 'H' + dayNo(d) + ' · ' + mdLabel(d) : (d || 'Umum'); }
  function refLinks(x, q) {
    var own = String(x.refs || '').split(/\n+/).map(function (s) { return s.trim(); }).filter(function (s) { return /^https:\/\//.test(s); });
    var h = own.map(function (u) { var host = u.replace(/^https:\/\/(www\.)?/, '').split('/')[0]; return '<a class="reflink" target="_blank" rel="noopener" href="' + esc(u) + '">' + ic('link', 15) + '<span>' + esc(u.replace(/^https:\/\/(www\.)?/, '')) + '</span><small>' + esc(host) + '</small></a>'; }).join('');
    h += '<a class="reflink" style="background:var(--bg);color:var(--ink)" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '">' + ic('link', 15) + '<span>Cari contoh di YouTube</span></a>' +
      '<a class="reflink" style="background:var(--bg);color:var(--ink)" target="_blank" rel="noopener" href="https://www.tiktok.com/search?q=' + encodeURIComponent(q) + '">' + ic('link', 15) + '<span>Cari contoh di TikTok</span></a>';
    return '<p class="slbl" style="color:var(--vio)">REFERENSI</p>' + h;
  }
  var LB = {
    konten: { title: 'Ide Reels & Shorts', col: 'var(--bad)', soft: 'var(--badbg)', icon: 'image', desc: 'Tips sesuai itinerary dan hook keluarga',
      src: function (L) { return L.ideas || []; }, kind: function (x) { return x.kind || 'Tips'; },
      fields: [['day', 'Hari (MM-DD atau Umum)'], ['kind', 'Jenis (Tips / Hook keluarga)'], ['place', 'Tempat'], ['title', 'Judul'], ['hook', 'Hook (kalimat pembuka)', 1], ['how', 'Cara rekam', 1], ['refs', 'Link referensi, satu per baris (https://…)', 1]],
      head: function (x) { return x.title; }, sub: function (x) { return (x.place ? x.place + ' · ' : '') + (x.kind || ''); },
      body: function (x) { return (x.hook ? '<p class="bd" style="font-weight:600;color:var(--bad)">“' + esc(x.hook) + '”</p>' : '') + (x.how ? '<p class="bd">' + esc(x.how) + '</p>' : '') + refLinks(x, (x.title || '') + ' ' + (x.place || '') + ' japan'); } },
    vlog: { title: 'Video panjang', col: 'var(--pri)', soft: 'var(--prisoft)', icon: 'image', desc: 'Ide YouTube dan vlog IG',
      src: function (L) { return L.vlogs || []; }, kind: function (x) { return /YouTube/i.test(x.fmt || '') ? 'YouTube' : 'IG / lainnya'; },
      fields: [['day', 'Hari (MM-DD atau Umum)'], ['fmt', 'Format'], ['title', 'Judul'], ['outline', 'Alur', 1], ['footage', 'Footage yang harus diambil', 1], ['refs', 'Link referensi, satu per baris (https://…)', 1]],
      head: function (x) { return x.title; }, sub: function (x) { return x.fmt || ''; },
      body: function (x) { return (x.outline ? '<p class="bd">' + esc(x.outline) + '</p>' : '') + (x.footage ? '<p class="bd" style="font-weight:600;color:var(--ok)">Ambil footage: ' + esc(x.footage) + '</p>' : '') + refLinks(x, (x.title || '') + ' family vlog'); } },
    foto: { title: 'Foto X-T30 III', col: 'var(--brown)', soft: 'var(--warnbg)', icon: 'image', desc: 'Film simulation, setting, dan foto referensi',
      src: function (L) { return L.shots || []; }, kind: function (x) { return x.sim || 'Lainnya'; },
      fields: [['day', 'Hari (MM-DD atau Umum)'], ['spot', 'Spot'], ['sim', 'Film simulation'], ['look', 'Look'], ['setting', 'Setting kamera'], ['tip', 'Tips komposisi', 1]],
      head: function (x) { return x.spot; }, sub: function (x) { return [x.sim, x.look].filter(Boolean).join(' · '); },
      body: function (x, id) {
        var ph = sv('photos/lib-foto-' + id) || [];
        return (x.setting ? '<p class="bd" style="font-weight:600;font-family:var(--sg)">' + esc(x.setting) + '</p>' : '') + (x.tip ? '<p class="bd">' + esc(x.tip) + '</p>' : '') +
          '<p class="slbl" style="color:var(--vio)">FOTO REFERENSI</p><div class="grid3">' + ph.map(function (f, i) { return '<button class="thumb" data-act="lphoto" data-id="' + esc(id) + '" data-i="' + i + '" data-lid="' + esc(f.lid || '') + '" data-rid="' + esc(f.rid || '') + '"><span>' + esc(f.name || 'Foto') + '</span></button>'; }).join('') +
          '<label class="add"><b>+</b>Upload<input type="file" accept="image/*" hidden data-act="laddphoto" data-id="' + esc(id) + '"></label></div>';
      } },
    tips: { title: 'Tips & info grup FB', col: 'var(--ok)', soft: 'var(--okbg)', icon: 'info', desc: 'Dari artifact dan grup Backpacker International',
      src: function (L) { var a = []; (L.tips || []).forEach(function (g) { g.items.forEach(function (x) { a.push({ day: 'Umum', from: 'Tips trip', g: g.g, t: x.t, src: x.src || '' }); }); }); (L.fb || []).forEach(function (g) { g.items.forEach(function (x) { a.push({ day: 'Umum', from: 'Grup FB', g: g.g, t: x.t, src: x.src || '', v: x.v || '' }); }); }); return a; },
      kind: function (x) { return x.from || 'Tips trip'; }, nodays: true, group: 'g',
      fields: [['from', 'Sumber (Tips trip / Grup FB)'], ['g', 'Kelompok'], ['t', 'Isi tips', 1], ['src', 'Sumber / tautan']],
      head: function (x) { return x.t; }, sub: function (x) { return x.src || ''; }, long: true,
      body: function (x) { return x.v ? '<span class="pill ' + (x.v === 'go' ? 'p-ok' : x.v === 'no' ? 'p-miss' : 'p-opt') + '" style="align-self:flex-start">' + (x.v === 'go' ? 'Sesuai rencana' : x.v === 'no' ? 'Tidak dipakai' : 'Pertimbangkan') + '</span>' : ''; } },
    halal: { title: 'Halal & ibadah', col: 'var(--mus)', soft: 'var(--musbg)', icon: 'sun', desc: 'Makan halal per hari, musala, waktu salat, kiblat',
      src: function (L) { return L.food || []; }, kind: function (x) { return x.alt ? 'Alternatif' : 'Utama'; },
      fields: [['day', 'Hari (MM-DD)'], ['when', 'Jam'], ['n', 'Nama tempat'], ['note', 'Catatan', 1]],
      head: function (x) { return x.n; }, sub: function (x) { return (x.when ? x.when + ' · ' : '') + (x.alt ? 'alternatif' : 'pilihan utama'); },
      body: function (x) { return (x.note ? '<p class="bd">' + esc(hotelize(x.note)) + '</p>' : '') + '<a class="reflink" style="background:var(--musbg);color:var(--mus)" target="_blank" rel="noopener" href="' + gmap(x.n) + '">' + ic('pin', 15) + '<span>Buka di Google Maps</span></a>'; } },
    toilet: { title: 'Toilet & tempat istirahat', col: 'var(--wc)', soft: 'var(--wcbg)', icon: 'pin', desc: 'Toilet di rute, rest area, tombol washlet',
      src: function () { var a = []; (D.t.wc || []).forEach(function (x) { a.push({ day: x.t ? x.t.slice(0, 5) : 'Umum', kind: 'Toilet', t: x.t ? x.t.slice(6) : '', n: x.n, note: x.note || '', q: x.q || x.n }); }); Object.keys(D.t.rest || {}).forEach(function (md) { D.t.rest[md].forEach(function (r) { a.push({ day: md, kind: 'Istirahat', t: '', n: r[0], note: r[1], q: r[0] }); }); }); return a; },
      kind: function (x) { return x.kind || 'Toilet'; },
      fields: [['day', 'Hari (MM-DD)'], ['kind', 'Jenis (Toilet / Istirahat)'], ['t', 'Jam (opsional)'], ['n', 'Nama tempat'], ['note', 'Catatan', 1]],
      head: function (x) { return x.n; }, sub: function (x) { return (x.t ? x.t + ' · ' : '') + x.kind; },
      body: function (x) { return (x.note ? '<p class="bd">' + esc(hotelize(x.note)) + '</p>' : '') + '<a class="reflink" style="background:var(--wcbg);color:var(--wc)" target="_blank" rel="noopener" href="' + gmap(x.q || x.n) + '">' + ic('pin', 15) + '<span>Buka di Google Maps</span></a>'; } },
    koper: { title: 'Koper & checklist', col: 'var(--vio)', soft: 'var(--viobg)', icon: 'check', desc: 'Posisi koper A/B/C per hari dan tugas',
      src: function (L) { var a = [], td = (L.koper && L.koper.todo) || {}; Object.keys(td).sort().forEach(function (md) { td[md].forEach(function (t) { a.push({ day: md, t: t }); }); }); return a; },
      kind: null, fields: [['day', 'Hari (MM-DD)'], ['t', 'Tugas', 1]],
      head: function (x) { return hotelize(x.t); }, sub: function () { return ''; }, long: true, body: function () { return ''; } }
  };
  function lbItems(b) {
    var def = LB[b], base = def.src(Lx()), out = [];
    base.forEach(function (x, i) { var id = 'i' + i, e = sv('le/' + b + '/' + id); if (e && e.del) return; out.push({ id: id, x: e ? Object.assign({}, x, e) : x, base: true, edited: !!e }); });
    svKeys('le/' + b + '/n').forEach(function (p) { var e = sv(p), id = p.split('/')[2]; if (e && !e.del) out.push({ id: id, x: e, base: false }); });
    return out;
  }
  function lbFilter(b) { UI.lf = UI.lf || {}; return UI.lf[b] || (UI.lf[b] = { d: 'all', k: '' }); }
  function ctxDay(b) { var F = lbFilter(b), t = tokyoMD().md; return /^\d\d-\d\d$/.test(F.d) ? F.d : (D.mds.indexOf(t) >= 0 ? t : D.mds[0]); }
  function lbList(b) {
    var def = LB[b], F = lbFilter(b), all = lbItems(b), today = tokyoMD().md, inTrip = D.mds.indexOf(today) >= 0;
    var list = all.filter(function (it) {
      var d = it.x.day || 'Umum';
      if (F.d === 'today' && d !== (inTrip ? today : D.mds[0])) return false;
      if (F.d === 'fav' && !sv('lf/' + b + '/' + it.id)) return false;
      if (/^\d\d-\d\d$|^Umum$/.test(F.d) && d !== F.d) return false;
      if (F.k && def.kind && def.kind(it.x) !== F.k) return false;
      return true;
    });
    var dn = all.filter(function (it) { return sv('ld/' + b + '/' + it.id); }).length;
    var h = hdr('', def.title, '<div style="display:flex;justify-content:space-between;font-size:12px;opacity:.85;margin-top:4px"><span>' + dn + ' dari ' + all.length + ' selesai</span><span>' + list.length + ' tampil</span></div><div class="hprog"><i style="width:' + (all.length ? dn / all.length * 100 : 0).toFixed(0) + '%"></i></div>', ['#lainnya', 'Lainnya']);
    h += '<div class="wrap" style="gap:8px">';
    if (b === 'halal') h += halalTop(ctxDay(b));
    if (b === 'toilet') h += washletCard();
    if (b === 'koper') h += koperTop(ctxDay(b));
    if (b === 'foto' && Lx().shot_rule) h += '<div class="note"><b>Aturan musim dingin.</b> ' + esc(Lx().shot_rule) + '</div>';
    if (!def.nodays) {
      var ds = []; all.forEach(function (it) { var d = it.x.day || 'Umum'; if (ds.indexOf(d) < 0) ds.push(d); }); ds.sort();
      var cnt = function (d) { return all.filter(function (it) { return (it.x.day || 'Umum') === d; }).length; };
      h += '<div class="scx">' + [['all', 'Semua', all.length], ['today', 'Hari ini', ''], ['fav', '★ Favorit', all.filter(function (it) { return sv('lf/' + b + '/' + it.id); }).length]].concat(ds.map(function (d) { return [d, /^\d/.test(d) ? 'H' + dayNo(d) : d, cnt(d)]; })).map(function (c) {
        return '<button class="dchip" data-act="lfd" data-b="' + b + '" data-v="' + esc(c[0]) + '" aria-pressed="' + (F.d === c[0]) + '">' + esc(c[1]) + (c[2] !== '' ? '<small>' + c[2] + '</small>' : '') + '</button>';
      }).join('') + '</div>';
    } else h += '<div class="scx">' + [['all', 'Semua'], ['fav', '★ Favorit']].map(function (c) { return '<button class="dchip" data-act="lfd" data-b="' + b + '" data-v="' + c[0] + '" aria-pressed="' + (F.d === c[0]) + '">' + c[1] + '</button>'; }).join('') + '</div>';
    if (def.kind) {
      var ks = []; all.forEach(function (it) { var k = def.kind(it.x); if (ks.indexOf(k) < 0) ks.push(k); });
      if (ks.length > 1) h += '<div class="scx">' + [''].concat(ks).map(function (k) { var on = F.k === k; return '<button class="kc" data-act="lfk" data-b="' + b + '" data-v="' + esc(k) + '" style="' + (on ? 'background:' + def.col + ';color:#fff' : '') + '"><i style="background:' + (on ? '#fff' : def.col) + '"></i>' + esc(k || 'Semua jenis') + '</button>'; }).join('') + '</div>';
    }
    var ctxT = F.d === 'all' ? 'Semua hari' : F.d === 'today' ? 'Hari ini' : F.d === 'fav' ? 'Favorit' : dayLbl(F.d);
    h += '<div class="ctx"><span><b>' + esc(ctxT) + '</b><small>' + list.length + ' item' + (F.k ? ' · ' + esc(F.k) : '') + '</small></span><button class="addbtn" data-act="ladd" data-b="' + b + '">' + ic('plus', 16) + 'Tambah</button></div>';
    var lastG = null;
    h += list.map(function (it) {
      var g = def.group ? it.x[def.group] : null, gh = '';
      if (g && g !== lastG) { lastG = g; gh = '<p class="slbl" style="color:var(--muted);margin:8px 2px 0">' + esc(g).toUpperCase() + '</p>'; }
      return gh + lbCard(b, it);
    }).join('') || '<div class="empty">Belum ada item di filter ini. Ketuk Tambah untuk membuat.</div>';
    if (b === 'koper') h += koperMoves();
    return h + '</div>';
  }
  function lbCard(b, it) {
    var def = LB[b], x = it.x, id = it.id, key = b + '/' + id, open = !!(UI.lopen || {})[key], done = !!sv('ld/' + key), fav = !!sv('lf/' + key);
    var title = def.head(x) || '(tanpa judul)', sub = def.sub(x);
    return '<div class="icard' + (done ? ' done' : '') + '"><div class="ih"><button class="it" data-act="lopen" data-k="' + esc(key) + '" aria-expanded="' + open + '">' +
      '<span class="meta" style="display:flex;gap:6px;flex-wrap:wrap;font-size:11.5px;color:var(--muted)">' + (!def.nodays ? '<span class="pill" style="background:' + def.soft + ';color:' + def.col + '">' + esc(x.day && /^\d/.test(x.day) && D.mds.indexOf(x.day) >= 0 ? 'H' + dayNo(x.day) : (x.day || 'Umum')) + '</span>' : '') + (it.base ? (it.edited ? '<span>diedit</span>' : '') : '<span class="pill p-pri">baru</span>') + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</span>' +
      '<span class="t"' + (def.long && !open ? ' style="display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden"' : '') + '>' + esc(hotelize(title)) + '</span></button>' +
      '<button class="ib fav" data-act="lfav" data-k="' + esc(key) + '" aria-pressed="' + fav + '" aria-label="Favorit">' + ic('star', 20) + '</button>' +
      '<button class="ib dn" data-act="ldone" data-k="' + esc(key) + '" aria-pressed="' + done + '" aria-label="Tandai selesai">' + ic('check', 18) + '</button></div>' +
      (open ? '<div class="ib2">' + def.body(x, id) + '<div class="ebtns"><button class="e-ed" data-act="ledit" data-b="' + b + '" data-id="' + esc(id) + '">' + ic('edit', 15) + 'Edit</button><button class="e-del" data-act="ldel" data-b="' + b + '" data-id="' + esc(id) + '">' + ic('trash', 15) + 'Hapus</button></div></div>' : '') + '</div>';
  }
  function lbForm(b, id) {
    var def = LB[b], it = lbItems(b).filter(function (y) { return y.id === id; })[0], x = it ? it.x : { day: (function () { var F = lbFilter(b); return /^\d\d-\d\d$|^Umum$/.test(F.d) ? F.d : (F.d === 'today' ? ctxDay(b) : (def.nodays ? 'Umum' : '')); })(), kind: lbFilter(b).k || undefined, from: lbFilter(b).k || undefined };
    sheet('<div class="hd"><b>' + (it ? 'Edit' : 'Tambah') + ' · ' + esc(def.title) + '</b><button class="x" aria-label="Tutup" data-x>' + ic('x', 18) + '</button></div>' +
      def.fields.map(function (f) { var v = x[f[0]] == null ? '' : String(x[f[0]]); return '<label class="lbl">' + esc(f[1]) + (f[2] ? '<textarea data-f="' + f[0] + '" rows="3">' + esc(v) + '</textarea>' : '<input type="text" data-f="' + f[0] + '" value="' + esc(v) + '">') + '</label>'; }).join('') +
      '<p class="small" style="margin:0">Tersimpan di HP ini dan dikirim ke 3 HP lain saat ada sinyal.</p><div class="grid2"><button class="btn" data-x>Batal</button><button class="btn pri" data-save>Simpan</button></div>', function (m) {
        $$('[data-x]', m).forEach(function (e) { e.onclick = closeModal; });
        $('[data-save]', m).onclick = function () {
          var o = {}; $$('[data-f]', m).forEach(function (e) { o[e.getAttribute('data-f')] = e.value.trim(); });
          var main = def.fields.filter(function (f) { return f[0] !== 'day' && f[0] !== 'kind' && f[0] !== 'from'; })[0];
          if (main && !o[main[0]] && !o.t && !o.title && !o.n && !o.spot) { toast('Isi dulu kolom utama.'); return; }
          if (it) { var base = def.src(Lx())[+id.slice(1)], diff = {}; Object.keys(o).forEach(function (k) { if (!it.base || String(base && base[k] != null ? base[k] : '') !== o[k]) diff[k] = o[k]; }); setSv('le/' + b + '/' + id, it.base ? diff : Object.assign({}, it.x, o)); }
          else setSv('le/' + b + '/n' + uid(), o);
          closeModal(); toast('Tersimpan.'); render();
        };
      }, true);
  }

  /* bagian khusus beberapa papan */
  function halalTop(md) {
    var an = anchorOf(md) || { lat: 35.71, lng: 139.8, name: '' }, t = sunTimes(md, an.lat, an.lng), q = Math.round(qibla(an.lat, an.lng));
    var mus = (D.t.mus || []).filter(function (x) { return x.t && x.t.slice(0, 5) === md; });
    return '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><p class="slbl" style="color:var(--mus)">WAKTU SALAT · ' + esc(dayLbl(md)).toUpperCase() + '</p><span class="small">' + esc((hotelOfDay(md) || an).name || '') + '</span></div>' +
      '<div class="prayer">' + Object.keys(t).map(function (k) { return '<div' + (k === 'Terbit' ? ' class="sun"' : '') + '><span>' + k + '</span><b>' + t[k] + '</b></div>'; }).join('') + '</div>' +
      '<div style="display:flex;gap:12px;align-items:center"><span class="compass"><small>U</small><i style="transform:rotate(' + q + 'deg)"></i></span><p class="small" style="margin:0;line-height:1.45"><b style="color:var(--h)">Kiblat ± ' + q + '°</b> dari utara (barat laut). ESTIMASI astronomis (Subuh 20°, Isya 18°, Asar Syafi\'i) untuk lokasi hotel; cocokkan dengan aplikasi atau jadwal masjid setempat.</p></div>' +
      (mus.length ? '<p class="slbl" style="color:var(--muted)">MUSALA DI RUTE HARI INI</p>' + mus.map(function (x) { return '<a class="near" style="text-decoration:none;color:inherit" target="_blank" rel="noopener" href="' + gmap(x.q || x.n) + '"><span class="sq" style="background:var(--mus)">S</span><span style="flex:1;min-width:0"><span style="display:block;font-weight:600;color:var(--h)">' + esc(x.t.slice(6)) + ' · ' + esc(hotelize(x.n)) + '</span><span class="small" style="display:block">' + esc(hotelize(x.note || '')) + '</span></span></a>'; }).join('') : '<p class="small" style="margin:0">Musala belum ada di data hari ini. Salat di hotel atau ruang tenang (jamak/qasar sesuai keputusan keluarga).</p>') + '</div>';
  }
  function washletCard() {
    var w = Lx().washlet || [];
    return w.length ? '<div class="card"><p class="slbl" style="color:var(--wc)">TOMBOL WASHLET</p><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">' + w.map(function (x) { return '<div style="background:var(--wcbg);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:2px"><b lang="ja" style="font:700 20px \'Hiragino Sans\',\'Noto Sans JP\',sans-serif;color:var(--wc)">' + esc(x[0]) + '</b><span style="font-size:11px;font-weight:600;color:var(--h)">' + esc(x[1]) + '</span><span style="font-size:10.5px;color:var(--muted);line-height:1.3">' + esc(x[2]) + '</span></div>'; }).join('') + '</div></div>' : '';
  }
  function koperTop(md) {
    var pos = ((Lx().koper || {}).pos || {})[md] || [], cols = ['#0069FF', '#C148AC', '#1A7478'];
    return '<div class="card"><p class="slbl" style="color:var(--vio)">POSISI KOPER · ' + esc(dayLbl(md)).toUpperCase() + '</p><div class="bags">' + ['A', 'B', 'C'].map(function (k, i) {
      var p = hotelize(pos[i] || '—'), mv = /Yamato|→|Bagasi|bagasi|Kirim/.test(p);
      return '<div style="border-top-color:' + cols[i] + ';background:var(--bg)"><b style="color:' + cols[i] + '">' + k + '</b><span>' + esc(p) + '</span><small>' + (mv ? 'dalam pengiriman' : 'diam') + '</small></div>';
    }).join('') + '</div><p class="small" style="margin:0">A = baju winter, B = outfit Tokyo bagian 2, C = kecil (Kyoto–Osaka–Sapporo). Pilih hari di bawah untuk melihat posisi hari lain.</p></div>';
  }
  function koperMoves() {
    var mv = (Lx().koper || {}).moves || [], open = !!(UI.lopen || {})['koper/moves'];
    return '<div class="icard"><div class="ih"><button class="it" data-act="lopen" data-k="koper/moves" aria-expanded="' + open + '"><span class="t">Rencana perpindahan koper (' + mv.length + ' langkah)</span><span class="small">Dari artifact · ketuk untuk ' + (open ? 'tutup' : 'buka') + '</span></button></div>' +
      (open ? '<div class="ib2">' + mv.map(function (m) { return '<div style="border-top:1px solid #EEF2F8;padding-top:8px"><p class="bd"><b style="color:var(--h)">' + esc(m.when) + ' · ' + esc(m.who) + '</b></p><p class="bd">' + esc(hotelize(m.what)) + '</p>' + (m.cost ? '<p class="bd small">' + esc(hotelize(m.cost)) + '</p>' : '') + (m.note ? '<p class="bd small">' + esc(hotelize(m.note)) + '</p>' : '') + '</div>'; }).join('') + '</div>' : '') + '</div>';
  }

  /* ------------------------------------------------------------ Darurat */
  var KIDS = lsGet('jp27_kids_v1', { k: [{ n: '', a: '7' }, { n: '', a: '5' }], ayah: '', mami: '', sel: 0 });
  function vDarurat() {
    var today = tokyoMD().md, md = D.mds.indexOf(today) >= 0 ? today : D.mds[0], hot = hotelOfDay(md) || {}, kid = KIDS.k[KIDS.sel] || KIDS.k[0];
    var calls = [['110', 'Polisi', 'Kehilangan, kejahatan, anak hilang', 'var(--bad)'], ['119', 'Ambulans & pemadam', 'Sakit parah, kecelakaan, kebakaran', 'var(--bad)'], ['050-3816-2787', 'Japan Visitor Hotline (JNTO)', '24 jam, bahasa Inggris', 'var(--pri)'], ['+81-3-3441-4201', 'KBRI Tokyo', 'Paspor hilang, bantuan WNI · CEK sebelum berangkat', 'var(--vio)'], ['+81-6-6449-9898', 'KJRI Osaka', 'Saat di Kansai · CEK sebelum berangkat', 'var(--vio)']];
    var h = hdr('', 'Darurat', '<span class="meta">Semua tersedia offline</span>', ['#lainnya', 'Lainnya']) + '<div class="wrap">';
    h += calls.map(function (c) { return '<a class="call" href="tel:' + c[0].replace(/[^\d+]/g, '') + '"><span class="sq" style="background:' + c[3] + '">' + ic('phone', 20) + '</span><span style="flex:1"><b>' + c[0] + '</b><small>' + esc(c[1]) + ' · ' + esc(c[2]) + '</small></span></a>'; }).join('');
    h += '<div class="card"><p class="slbl" style="color:var(--muted)">HOTEL MALAM INI · ' + esc(dayLbl(md)).toUpperCase() + '</p><b style="font-size:15px;color:var(--h)">' + esc(hot.name || '—') + '</b>' + (hot.addr ? '<span lang="ja" style="font:600 17px/1.4 \'Hiragino Sans\',\'Noto Sans JP\',sans-serif;color:var(--h)">' + esc(hot.addr) + '</span>' : '') + '<span class="small">Tunjukkan alamat ini ke sopir taksi. Kartu lengkap ada di tab Booking.</span></div>';
    h += '<p class="slbl" style="color:var(--muted);margin:6px 2px 0">KARTU IDENTITAS ANAK</p><div class="seg" style="flex:none">' + KIDS.k.map(function (k, i) { return '<button data-act="kid" data-v="' + i + '" aria-pressed="' + (KIDS.sel === i) + '">Anak ' + (i + 1) + ' · ' + esc(k.a) + ' th</button>'; }).join('') + '</div>';
    h += '<div class="jpcard"><span class="jp" lang="ja">迷子です。保護者に連絡してください。</span><span class="small">Saya terpisah dari orang tua. Tolong hubungi orang tua saya.</span>' +
      '<div lang="ja" style="display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font:500 15px/1.45 \'Hiragino Sans\',\'Noto Sans JP\',sans-serif;color:var(--h);padding-top:6px;border-top:1px solid var(--line)"><span style="color:var(--muted)">名前</span><span>' + esc(kid.n || '[isi nama]') + '</span><span style="color:var(--muted)">年齢</span><span>' + esc(kid.a) + '歳</span><span style="color:var(--muted)">国籍</span><span>インドネシア</span><span style="color:var(--muted)">父</span><span>' + esc(KIDS.ayah || '[No. HP Ayah]') + '</span><span style="color:var(--muted)">母</span><span>' + esc(KIDS.mami || '[No. HP Mami]') + '</span><span style="color:var(--muted)">ホテル</span><span>' + esc((hot.name || '') + ' ' + (hot.addr || '')) + '</span></div></div>';
    h += '<details class="card"><summary style="font-weight:600;color:var(--pri);min-height:32px">Isi nama & nomor HP (hanya di HP ini)</summary><label class="lbl">Nama anak ' + (KIDS.sel + 1) + ' (huruf latin)<input type="text" data-act="kidf" data-f="n" value="' + esc(kid.n) + '"></label><label class="lbl">Umur<input type="text" inputmode="numeric" data-act="kidf" data-f="a" value="' + esc(kid.a) + '"></label><label class="lbl">No. HP Ayah (+62…)<input type="tel" data-act="kidf" data-f="ayah" value="' + esc(KIDS.ayah) + '"></label><label class="lbl">No. HP Mami (+62…)<input type="tel" data-act="kidf" data-f="mami" value="' + esc(KIDS.mami) + '"></label><p class="small" style="margin:0">Data ini tidak dikirim ke server atau repo. Isi di tiap HP. Cetak juga dan selipkan di jaket anak.</p></details>';
    var kp = sv('kumpul/' + md) || '';
    h += '<div class="card"><p class="slbl" style="color:var(--muted)">KALAU TERPISAH</p><p class="bd" style="margin:0;font-size:13.5px;line-height:1.55">1. Anak berhenti di tempat, cari petugas berseragam atau kasir toko, tunjukkan kartu ini.<br>2. Orang tua lapor ke petugas terdekat atau 110, sebutkan pakaian anak.<br>3. Titik kumpul hari ini (tersinkron ke semua HP):</p><input type="text" data-act="kumpul" data-md="' + md + '" value="' + esc(kp) + '" placeholder="mis. pintu utama, lantai 1"></div>';
    return h + '</div>';
  }

  /* ------------------------------------------------------------ Frasa */
  function vFrasa() {
    var P = Lx().phrases || [], F = lbFilter('frasa'), cats = P.map(function (g) { return g.cat; });
    var h = hdr('', 'Frasa penting', '<span class="meta">Ketuk frasa untuk mode tunjuk (layar penuh + suara)</span>', ['#lainnya', 'Lainnya']) + '<div class="wrap" style="gap:8px">';
    var quick = []; P.forEach(function (g, gi) { g.items.forEach(function (x, i) { if (sv('lf/frasa/' + gi + '-' + i)) quick.push([gi, i, x]); }); });
    if (!quick.length) P.slice(0, 1).forEach(function (g) { g.items.slice(0, 4).forEach(function (x, i) { quick.push([0, i, x]); }); });
    h += '<p class="slbl" style="color:var(--muted);margin:2px">' + (P.some(function (g, gi) { return g.items.some(function (x, i) { return sv('lf/frasa/' + gi + '-' + i); }); }) ? 'FAVORIT' : 'CEPAT') + '</p><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">' +
      quick.slice(0, 6).map(function (q) { return '<button class="card" style="text-align:left;gap:2px;padding:10px 12px;border:0" data-act="phrase" data-g="' + q[0] + '" data-i="' + q[1] + '"><span lang="ja" style="font:700 17px/1.3 \'Hiragino Sans\',\'Noto Sans JP\',sans-serif;color:var(--h)">' + esc(q[2].jp) + '</span><span class="small">' + esc(q[2].id) + '</span></button>'; }).join('') + '</div>';
    h += '<div class="scx">' + [['all', 'Semua'], ['fav', '★ Favorit']].concat(cats.map(function (c, i) { return [String(i), c]; })).map(function (c) { return '<button class="dchip" data-act="lfd" data-b="frasa" data-v="' + esc(c[0]) + '" aria-pressed="' + (F.d === c[0]) + '">' + esc(c[1]) + '</button>'; }).join('') + '</div>';
    P.forEach(function (g, gi) {
      var items = g.items.map(function (x, i) { return [x, i]; }).filter(function (y) { return F.d === 'all' || F.d === String(gi) || (F.d === 'fav' && sv('lf/frasa/' + gi + '-' + y[1])); });
      if (!items.length) return;
      h += '<div class="card" style="gap:0;padding:6px 6px 6px 14px"><p class="slbl" style="color:var(--ok);margin:8px 0 4px">' + esc(g.cat).toUpperCase() + '</p>' + items.map(function (y) {
        var x = y[0], fav = !!sv('lf/frasa/' + gi + '-' + y[1]);
        return '<div style="display:flex;align-items:center;border-top:1px solid #EEF2F8"><button style="flex:1;min-width:0;background:none;border:0;text-align:left;padding:8px 0;display:flex;flex-direction:column;gap:1px" data-act="phrase" data-g="' + gi + '" data-i="' + y[1] + '"><span style="font-weight:600;font-size:13.5px;color:var(--h)">' + esc(x.id) + '</span><span lang="ja" style="font-size:16px;color:var(--ink)">' + esc(x.jp) + '</span><span class="small">' + esc(x.ro) + '</span></button><button class="ib fav" data-act="lfav" data-k="frasa/' + gi + '-' + y[1] + '" aria-pressed="' + fav + '" aria-label="Favorit">' + ic('star', 20) + '</button></div>';
      }).join('') + '</div>';
    });
    return h + '</div>';
  }
  function showPhrase(gi, i) {
    var P = Lx().phrases || [], x = P[gi] && P[gi].items[i]; if (!x) return;
    var el = document.createElement('div'); el.className = 'show'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><span style="font-size:13px;opacity:.8">' + esc(P[gi].cat) + '</span><button class="x2" data-close aria-label="Tutup" style="width:44px;height:44px;border-radius:50%;border:0;background:rgba(255,255,255,.14);color:#fff;display:flex;align-items:center;justify-content:center">' + ic('x', 22) + '</button></div>' +
      '<p class="jp" lang="ja">' + esc(x.jp) + '</p><p style="text-align:center;margin:0;font-size:18px;opacity:.85">' + esc(x.ro) + '</p><p style="text-align:center;margin:0 0 12px;font-size:14px;opacity:.7">' + esc(x.id) + '</p>' +
      '<button class="btn" data-say>' + ic('volume') + ' Putar suara (Jepang)</button>';
    document.body.appendChild(el);
    $('[data-close]', el).onclick = function () { try { speechSynthesis.cancel(); } catch (e) {} el.remove(); };
    $('[data-say]', el).onclick = function () {
      if (!('speechSynthesis' in window)) { toast('HP ini tidak mendukung suara.'); return; }
      var u = new SpeechSynthesisUtterance(x.jp); u.lang = 'ja-JP'; u.rate = 0.85; var v = speechSynthesis.getVoices().filter(function (y) { return /^ja/i.test(y.lang); })[0]; if (v) u.voice = v; speechSynthesis.cancel(); speechSynthesis.speak(u);
    };
  }

  /* ------------------------------------------------------------ Lainnya (indeks) */
  function vLainnya(sub) {
    if (sub === 'sinkron') return vSinkron();
    var nd = needData(); if (nd) return nd;
    if (LB[sub]) return lbList(sub);
    if (sub === 'darurat') return vDarurat();
    if (sub === 'frasa') return vFrasa();
    return null; // indeks digambar oleh interaktif.js (lihat render)
  }

  /* ------------------------------------------------------------ Sinkron */
  var LOG = lsGet('jp27_log_v1', []);
  function logSync(t) { LOG.unshift({ at: nowISO(), t: t }); LOG = LOG.slice(0, 15); lsSet('jp27_log_v1', LOG); }
  function devInfo() { return { name: dev.name, at: nowISO(), v: APP_VERSION, data: T && T.trip ? T.trip.generated_at : '', layar: !!(D && D.t.layar), app: !!(navigator.standalone || matchMedia('(display-mode: standalone)').matches) }; }
  function heartbeat() {
    var last = (sv('dev/' + dev.id) || {}).at;
    if (last && Date.now() - new Date(last).getTime() < 10 * 60000 && (sv('dev/' + dev.id) || {}).name === dev.name && (sv('dev/' + dev.id) || {}).v === APP_VERSION && (sv('dev/' + dev.id) || {}).data === devInfo().data) return;
    var ex = null; Q.forEach(function (q) { if (q.path === 'dev/' + dev.id) ex = q; });
    if (ex) { ex.value = devInfo(); ex.at = nowISO(); lsSet(K.queue, Q); return; }
    Q.push({ type: 'state', id: uid(), path: 'dev/' + dev.id, value: devInfo(), base: S.items && S.items['dev/' + dev.id] ? S.items['dev/' + dev.id].at : null, by: dev.id, byName: dev.name, at: nowISO(), force: true });
    lsSet(K.queue, Q);
  }
  function ago(iso) { if (!iso) return '—'; var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); return m < 1 ? 'baru saja' : m < 60 ? m + ' menit lalu' : m < 1440 ? Math.round(m / 60) + ' jam lalu' : new Date(iso).toLocaleDateString('id-ID'); }
  function vSinkron() {
    var h = hdr('', 'Sinkron 4 HP', '<span class="meta">Versi app ' + APP_VERSION + ' · ' + (navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'mode app' : 'mode browser') + '</span>', ['#lainnya', 'Lainnya']) + '<div class="wrap">';
    h += '<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><p class="slbl" style="color:var(--muted)">STATUS</p>' + badge().replace('class="badge', 'style="color:var(--h);background:var(--bg)" class="badge') + '</div>' +
      '<div class="kv"><span class="k">Data trip</span><span class="v">' + (T ? 'diambil ' + esc(ago(T.at)) : 'belum ada') + '</span></div>' +
      '<div class="kv"><span class="k">Menunggu</span><span class="v">' + pending() + ' perubahan</span></div>' +
      '<div class="kv"><span class="k">Terakhir sinkron</span><span class="v">' + esc(ago(net.last)) + (net.err ? '<br><span style="color:var(--bad)">' + esc(net.err) + '</span>' : '') + '</span></div>' +
      '<button class="btn pri" data-act="sync">' + ic('refresh') + ' Sinkron sekarang</button></div>';
    var devs = svKeys('dev/').map(function (p) { return Object.assign({ id: p.slice(4) }, sv(p) || {}); }).filter(function (d) { return d.name; });
    if (!devs.some(function (d) { return d.id === dev.id; })) devs.unshift({ id: dev.id, name: dev.name, at: net.last });
    devs.sort(function (a, b) { return a.id === dev.id ? -1 : b.id === dev.id ? 1 : String(a.name).localeCompare(String(b.name)); });
    h += '<div class="card" style="gap:0"><p class="slbl" style="color:var(--muted);margin-bottom:6px">HP TERDAFTAR (' + devs.length + ' dari 4)</p>' + devs.map(function (d) {
      var on = d.at && Date.now() - new Date(d.at).getTime() < 20 * 60000;
      return '<div class="dev"><span class="av">' + ic('smartphone', 20) + '</span><span style="flex:1;min-width:0"><b style="display:block;color:var(--h);font-size:14px">' + esc(d.name) + (d.id === dev.id ? ' (HP ini)' : '') + '</b><span class="small"><span class="on" style="background:' + (on ? 'var(--ok)' : 'var(--warn)') + '"></span>' + (on ? 'aktif ' : 'terakhir ') + esc(ago(d.at)) + (d.v ? ' · v' + esc(d.v) : '') + '</span></span></div>';
    }).join('') + '<p class="small" style="margin:8px 0 0">Tiap HP melapor saat sinkron (paling sering 10 menit sekali). Perubahan yang bentrok ditanyakan ke pengguna.</p></div>';
    h += '<div class="card"><p class="slbl" style="color:var(--muted)">NAMA HP INI</p><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px">' + ['HP Ayah 1', 'HP Ayah 2', 'HP Mami 1', 'HP Mami 2'].map(function (n) { return '<button class="chip" style="justify-content:center" data-act="devpick" data-v="' + n + '" aria-pressed="' + (dev.name === n) + '">' + n + '</button>'; }).join('') + '</div><input type="text" data-act="devname" value="' + esc(dev.name) + '" aria-label="Nama HP"></div>';
    var qs = Q.slice(-12).reverse();
    h += '<div class="card" style="gap:0"><p class="slbl" style="color:var(--muted);margin-bottom:6px">ANTREAN (' + Q.length + ')</p>' + (qs.length ? qs.map(function (q) { var w = q.path.split('/')[0]; return '<div class="kv"><span class="k">' + esc({ done: 'Centang', note: 'Catatan', photos: 'Foto', pdfs: 'PDF', le: 'Edit ide', ld: 'Selesai ide', lf: 'Favorit', dev: 'Lapor HP', kumpul: 'Titik kumpul', pg: 'Centang panduan' }[w] || w) + '</span><span class="v small">' + esc(ago(q.at)) + '</span></div>'; }).join('') : '<p class="sub" style="margin:0">Kosong. Semua perubahan sudah terkirim.</p>') + '</div>';
    h += '<div class="card" style="gap:0"><p class="slbl" style="color:var(--muted);margin-bottom:6px">LOG SINKRON</p>' + (LOG.length ? LOG.slice(0, 8).map(function (l) { return '<div class="kv"><span class="k small">' + esc(new Date(l.at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })) + '</span><span class="v small">' + esc(l.t) + '</span></div>'; }).join('') : '<p class="sub" style="margin:0">Belum ada.</p>') + '</div>';
    h += '<div class="card"><p class="slbl" style="color:var(--muted)">PASANG DI HP LAIN</p><p class="sub" style="margin:0">Buka Koneksi, salin kode JP27-…, kirim lewat WhatsApp ke HP keluarga. Kode berisi token: jangan dibagikan ke orang lain.</p><button class="btn" data-act="setup">' + ic('copy') + (cfg ? ' Koneksi & kode setup' : ' Sambungkan') + '</button></div>';
    return h + '</div>';
  }

  /* ------------------------------------------------------------ modal */
  function sheet(html, bind, tall, cls) {
    var m = $('#modal'); m.innerHTML = '<div class="sheet' + (tall ? ' tall' : '') + (cls ? ' ' + cls : '') + '" role="dialog" aria-modal="true">' + (cls ? '' : '<div class="grab"></div>') + html + '</div>'; m.hidden = false;
    m.onclick = function (e) { if (e.target === m) closeModal(); };
    if (bind) bind(m);
  }
  function closeModal(silent) { var m = $('#modal'); m.hidden = true; m.innerHTML = ''; if (silent !== true && /^#detail\//.test(location.hash) && !LY.ready('Main')) { location.hash = '#jadwal'; } if (closeModal._url) { URL.revokeObjectURL(closeModal._url); closeModal._url = null; } }
  /* halaman PDF dalam kotak yang bisa digulir; z = lebar halaman dibanding lebar kotak */
  function zoomPdf(box, m, x, f, url) {
    var z = 1, inn = document.createElement('div'), two = null, tap = 0, tx = 0, ty = 0; inn.className = 'zv-i';
    var set = function (n, cx, cy) {
      n = Math.max(1, Math.min(7, n)); var r = box.getBoundingClientRect(), k = n / z; if (cx == null) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
      var px = cx - r.left, py = cy - r.top, l = (box.scrollLeft + px) * k - px, t = (box.scrollTop + py) * k - py; z = n; inn.style.width = z * 100 + '%'; box.scrollLeft = l; box.scrollTop = t;
    };
    var far = function (t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); };
    box.addEventListener('touchstart', function (e) { if (e.touches.length === 2) two = { d: far(e.touches), z: z }; }, { passive: true });
    box.addEventListener('touchmove', function (e) { if (!two || e.touches.length !== 2) return; e.preventDefault(); set(two.z * far(e.touches) / two.d, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2); }, { passive: false });
    box.addEventListener('touchend', function (e) { if (e.touches.length < 2) two = null; }, { passive: true });
    box.addEventListener('click', function (e) { var n = Date.now(); if (n - tap < 350 && Math.hypot(e.clientX - tx, e.clientY - ty) < 30) { tap = 0; set(z > 1.5 ? 1 : 3.2, e.clientX, e.clientY); } else { tap = n; tx = e.clientX; ty = e.clientY; } });
    $('[data-zb]', m).onclick = function () { set(z * 1.6); }; $('[data-zk]', m).onclick = function () { set(z / 1.6); };
    pdfPages({ lid: f.lid, rid: f.rid || x.rid, name: f.name }).then(function (p) {
      var i = 0; return (function next() {
        if (!box.isConnected || i >= p.n) return; return p.page(i++, true).then(function (g) { var im = new Image(); im.alt = 'Halaman ' + i; im.style.aspectRatio = '1/' + g.r; im.src = g.src; if (i === 1) { box.textContent = ''; box.appendChild(inn); } inn.appendChild(im); return next(); });
      })();
    }).catch(function () { if (!box.isConnected || inn.childNodes.length) return; var fr = document.createElement('iframe'); fr.className = 'viewer'; fr.src = url; fr.title = f.name; $('.zv-b', m).remove(); box.replaceWith(fr); });
  }
  function openFile(x, title) {
    var find = x.lid ? fget(x.lid) : Promise.resolve(null);
    find.then(function (f) {
      if (f && f.blob) return f;
      return fall().then(function (all) { return all.filter(function (y) { return x.rid && y.rid === x.rid && y.blob; })[0]; }).then(function (g) {
        if (g) return g;
        if (!cfg || !navigator.onLine || !x.rid) return null;
        toast('Mengunduh file…');
        return api(cfg, 'getFile', { id: x.rid }, 120000).then(function (r) { var rec = { lid: x.lid || ('r-' + x.rid), rid: x.rid, name: r.name, mime: r.mime, blob: b64ToBlob(r.base64, r.mime), kind: /pdf/.test(r.mime) ? 'pdf' : 'photo' }; return fput(rec).then(function (z) { HAVE[x.rid] = true; return z; }); });
      });
    }).then(function (f) {
      if (!f) { toast('File belum ada di HP ini. Buka lagi saat ada sinyal.'); return; }
      var url = URL.createObjectURL(f.blob); closeModal._url = url;
      var isImg = /^image\//.test(f.mime);
      sheet('<div class="hd"><span class="pdf" style="width:auto;border:0;padding:0;min-height:0"><span class="ic">' + (isImg ? 'IMG' : 'PDF') + '</span></span><b>' + esc(title || f.name) + '</b><button class="x" aria-label="Tutup" data-x>✕</button></div>' +
        (isImg ? '<img class="viewer img" src="' + url + '" alt="' + esc(f.name) + '">' : '<div class="viewer zv" data-zv tabindex="0" aria-label="' + esc(f.name) + '"><p class="zv-t">Menyiapkan halaman…</p></div><div class="zv-b"><span>Cubit atau ketuk dua kali untuk memperbesar</span><button class="btn" data-zk aria-label="Perkecil">−</button><button class="btn" data-zb aria-label="Perbesar">+</button></div>') +
        '<p class="small" style="margin:0;color:var(--ok)">✓ Tersimpan di HP · bisa dibuka tanpa sinyal</p>' +
        '<div class="grid2"><a class="btn" href="' + url + '" target="_blank" rel="noopener">Layar penuh</a><button class="btn pri" data-share>Bagikan / simpan</button></div>', function (m) {
          $('[data-x]', m).onclick = closeModal;
          var zv = $('[data-zv]', m); if (zv) zoomPdf(zv, m, x, f, url);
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
        $('#suCode', m).oninput = function () { var c2 = readCode(this.value); if (c2) { if (validUrl(c2.url)) $('#suUrl', m).value = c2.url; $('#suTok', m).value = c2.token; } };
        $('#suSave', m).onclick = function () {
          var rc = readCode($('#suCode', m).value), fu = $('#suUrl', m).value.trim(), c2 = { url: rc && validUrl(rc.url) ? rc.url : fu, token: rc ? rc.token : $('#suTok', m).value.trim() };
          if (!validUrl(c2.url)) { say(rc && /\/dev$/.test(rc.url) ? 'Kode setup berisi URL /dev. Tempel URL Web App (…/exec) dari Deploy → Manage deployments di kolom URL.' : 'URL harus URL Web App Apps Script yang diakhiri /exec.'); return; }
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

  /* ------------------------------------------------------------ layar interaktif (interaktif.js) */
  var IX = window.JP27IX({
    sv: sv, setSv: setSv, keys: svKeys, items: lbItems, hotelize: hotelize, openFile: openFile, badge: renderBadge,
    trip: function () { return D.t; }, guides: function () { return D.t.panduan || {}; }, days: function () { return D.mds; },
    today: function () { return tokyoMD().md; }, dayLabel: function (md) { return mdLabel(md); },
    pdfs: function (md) { return (D.t.panduanPdf || []).filter(function (x) { return x.md === md; }); },
    backTo: function (md) { UI.open[md] = true; lsSet(K.ui, UI); location.hash = '#jadwal'; setTimeout(function () { var el = $('#d-' + md); if (el) el.scrollIntoView({ block: 'start' }); }, 80); }
  });

  /* ------------------------------------------------------------ router & event */
  /* ------------------------------------------------------------ layar interaktif (layar.js) */
  var SCR = {}, FROM = '#jadwal', LY_POP = /^#(detail\/|booking\/pdf|budget\/new)/, FILES = {}, PDFS = {}, SIZE = { at: 0, v: { data: 0, pdf: 0, foto: 0, nPdf: 0, nFoto: 0, want: 0 } };
  function fileRec(x) {
    return (x.lid ? fget(x.lid) : Promise.resolve(null)).then(function (f) {
      if (f && f.blob) return f;
      return fall().then(function (a) { return a.filter(function (y) { return x.rid && y.rid === x.rid && y.blob; })[0] || null; });
    });
  }
  /* berkas dari HP ini, kalau belum ada diunduh dari Drive */
  function fileGet(x) {
    return fileRec(x).then(function (f) {
      if (f) return f; if (!x.rid) throw new Error('Berkas ini masih di HP yang mengunggahnya. Tunggu HP itu tersinkron.');
      if (!cfg || !navigator.onLine) throw new Error('PDF belum ada di HP ini. Buka lagi saat ada sinyal.');
      return api(cfg, 'getFile', { id: x.rid }, 120000).then(function (r) { return fput({ lid: x.lid || ('r-' + x.rid), rid: x.rid, name: r.name, mime: r.mime, blob: b64ToBlob(r.base64, r.mime), kind: /pdf/.test(r.mime) ? 'pdf' : 'photo' }).then(function (z) { HAVE[x.rid] = true; return z; }); });
    });
  }
  function script(src) { return PDFS[src] || (PDFS[src] = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { delete PDFS[src]; no(new Error('Pembaca PDF belum tersimpan di HP. Buka lagi saat ada sinyal.')); }; document.head.appendChild(s); })); }
  /* halaman PDF jadi gambar + letak teksnya (pecahan dari lebar halaman), semuanya di HP */
  function pdfPages(x) {
    return fileGet(x).then(function (f) {
      if (/^image\//.test(f.mime)) { var u = URL.createObjectURL(f.blob); return new Promise(function (ok, no) { var im = new Image(); im.onload = function () { ok({ n: 1, text: [[]], page: function () { return Promise.resolve({ src: u, r: im.naturalHeight / im.naturalWidth }); } }); }; im.onerror = function () { no(new Error('Gambar tidak bisa dibuka.')); }; im.src = u; }); }
      return Promise.all([f.blob.arrayBuffer(), script('pdfjs/pdf.min.js')]).then(function (a) {
        var P = window.pdfjsLib; P.GlobalWorkerOptions.workerSrc = 'pdfjs/pdf.worker.min.js';
        return P.getDocument({ data: new Uint8Array(a[0]), verbosity: 0, isEvalSupported: false }).promise;
      }).then(function (doc) {
        var idx = []; for (var i = 1; i <= doc.numPages; i++) idx.push(i);
        return Promise.all(idx.map(function (n) {
          return doc.getPage(n).then(function (pg) {
            var v = pg.getViewport({ scale: 1 });
            return pg.getTextContent().then(function (t) {
              return t.items.filter(function (i) { return i.str && i.str.trim(); }).map(function (i) { var m = window.pdfjsLib.Util.transform(v.transform, i.transform), h = Math.sqrt(m[2] * m[2] + m[3] * m[3]); return { s: i.str, x: m[4] / v.width, y: (m[5] - h) / v.width, w: i.width / v.width, h: h / v.width }; });
            }, function () { return []; });
          });
        })).then(function (text) {
          return { n: doc.numPages, text: text, page: function (i, besar) {
            return doc.getPage(i + 1).then(function (pg) {
              var v0 = pg.getViewport({ scale: 1 }), lb = besar && v0.width > v0.height ? 3200 : 1500, v = pg.getViewport({ scale: lb / v0.width }), c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
              return pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise.then(function () { return new Promise(function (ok) { c.toBlob(ok, lb > 1500 ? 'image/jpeg' : 'image/png', .9); }); }).then(function (b) { c.width = c.height = 0; return { src: URL.createObjectURL(b), r: v0.height / v0.width }; });
            });
          } };
        });
      }).catch(function (e) { throw new Error(/^Pembaca/.test(e && e.message) ? e.message : 'PDF ini tidak bisa digambar di sini. Pakai tombol Buka berkas asli.'); });
    });
  }
  function actName(k) {
    var p = D && D.byKey[k]; if (p) return hotelize(p.n);
    var o = null; ((D && D.t.layar && D.t.layar.Main) || []).some(function (d) { return d.it.some(function (x) { if (x.id === k) o = x; return !!o; }); }); return o ? o.n : '';
  }
  /* satu baris yang bisa dibaca untuk tiap perubahan */
  function descr(path, v) {
    var a = path.split('/'), w = a[0], k = a.slice(1).join('/'), LBN = { konten: 'Reels', vlog: 'Video panjang', foto: 'Foto', tips: 'Tips', halal: 'Halal', toilet: 'Toilet', koper: 'Koper', frasa: 'Frasa' };
    if (w === 'done') return ['done', (v ? 'Selesai: ' : 'Batal selesai: ') + (actName(k) || 'kegiatan')];
    if (w === 'note') return ['note', (v ? 'Catatan: ' : 'Catatan dihapus: ') + (actName(k) || 'kegiatan')];
    if (w === 'star') return v ? ['done', 'Bintang ' + v + ': ' + (actName(k) || 'kegiatan')] : null;
    if (w === 'photos') return ['foto', 'Foto: ' + (actName(k) || 'ide foto')];
    if (w === 'pdfs') return ['lain', 'PDF booking dilampirkan'];
    if (w === 'wd') return v && v.y ? ['exp', 'Tarik tunai ' + yen(v.y)] : null;
    if (w === 'xp') return v && v.n ? ['exp', 'Belanja: ' + v.n + ' ' + yen(v.y)] : null;
    if (w === 'xe') return v && v.n ? ['exp', (v.del ? 'Catatan dihapus: ' : 'Catatan diubah: ') + v.n + ' ' + yen(v.y)] : null;
    if (w === 'pg') return v ? ['done', 'Panduan ' + mdLabel(a[1])] : null;
    if (w === 'seen') return v ? ['done', 'Sudah dilihat: ' + (actName(a[1].split('-')[0]) || 'tempat')] : null;
    if (w === 'todo') return v ? ['done', 'Urusan booking selesai'] : null;
    if (w === 'le') return ['ide', (v && v.del ? 'Dihapus dari ' : 'Diubah di ') + (LBN[a[1]] || a[1])];
    if (w === 'ld') return v ? ['done', 'Dicentang di ' + (LBN[a[1]] || a[1])] : null;
    if (w === 'brg') return v && v !== 'x' ? ['done', 'Daftar barang diperbarui'] : null;
    if (w === 'mau') return v ? ['ide', 'Wahana dipilih, ' + mdLabel(a[1])] : null;
    if (w === 'lf') return v ? ['ide', 'Favorit di ' + (LBN[a[1]] || a[1])] : null;
    if (w === 'lt') return v ? ['done', 'Klip terekam di Video panjang'] : null;
    if (w === 'kumpul') return v ? ['lain', 'Titik kumpul ' + mdLabel(a[1]) + ': ' + v] : null;
    if (w === 'ps' || w === 'kp' || w === 'kg') return v ? ['done', w === 'ps' ? 'Tempat dikunjungi' : 'Koper diperbarui'] : null;
    return null;
  }
  function syncInfo() {
    var devs = svKeys('dev/').map(function (p) { var x = sv(p) || {}; return { id: p.slice(4), name: x.name, at: x.at, v: x.v }; }).filter(function (d) { return d.name; }), nm = {};
    if (!devs.some(function (d) { return d.id === dev.id; })) devs.push({ id: dev.id, name: dev.name, at: net.last });
    devs.forEach(function (d) { d.me = d.id === dev.id; if (d.me) d.name = dev.name; d.ago = ago(d.at); nm[d.id] = d.name; });
    var log = [], wait = {};
    var put = function (path, v, by, at, w) { var x = descr(path, v); if (x) log.push({ k: x[0], t: x[1], by: by, at: at, w: ago(at), who: nm[by] || 'HP lain', wait: w }); };
    Q.forEach(function (q) { if (q.type === 'state') { wait[q.path] = 1; put(q.path, q.value, dev.id, q.at, true); } });
    Object.keys(S.items || {}).forEach(function (p) { if (!wait[p] && p.indexOf('dev/') !== 0) { var it = S.items[p]; put(p, it.value, it.by, it.at, false); } });
    log.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    return { cfg: !!cfg, online: navigator.onLine, busy: net.busy, err: net.err, pend: pending(), last: ago(net.last), tripAgo: T ? ago(T.at) : '', ver: APP_VERSION, devs: devs, log: log };
  }
  function storageInfo(cb) {
    if (Date.now() - SIZE.at > 15000) {
      SIZE.at = Date.now();
      fall().then(function (fs) {
        var v = { data: 0, pdf: 0, foto: 0, nPdf: 0, nFoto: 0, want: 0 }, rid = {};
        fs.forEach(function (f) { if (!f.blob) return; if (/^image\//.test(f.mime)) { v.foto += f.blob.size; v.nFoto++; } else { v.pdf += f.blob.size; v.nPdf++; if (f.rid) rid[f.rid] = 1; } });
        var bp = (D && D.t.bookingPdfs) || {}, all = (D && D.t.panduanPdf || []).slice(); Object.keys(bp).forEach(function (k) { all = all.concat(bp[k]); }); svKeys('pdfs/').forEach(function (p) { all = all.concat(sv(p) || []); });
        v.want = Math.max(v.nPdf, all.length); [K.trip, K.state, K.srvExp].forEach(function (k) { v.data += (localStorage.getItem(k) || '').length; }); SIZE.v = v; cb();
      }).catch(function () {});
    }
    return SIZE.v;
  }
  function addFiles(path, kind, files) {
    files = files.filter(function (f) { if (f.size > 25 * 1024 * 1024) { toast('File terlalu besar (maks 25 MB).'); return false; } return true; });
    return Promise.all(files.map(function (file) { var lid = 'l-' + uid(); return fput({ lid: lid, name: file.name, mime: file.type || (kind === 'pdf' ? 'application/pdf' : 'image/jpeg'), blob: file, kind: kind }).then(function () { return { lid: lid, name: file.name, mime: file.type, by: dev.name, at: nowISO() }; }); })).then(function (rows) {
      if (!rows.length) return; setSv(path, (sv(path) || []).concat(rows)); toast(kind === 'pdf' ? 'PDF tersimpan di HP.' : rows.length + ' foto tersimpan di HP.'); LY.draw();
    }, function () { toast('Gagal menyimpan file di HP.'); });
  }
  var LY = window.JP27LY({
    trip: function () { return T && T.trip; }, days: function () { return D ? D.mds : []; }, today: tokyoMD, now: function () { return toMin(nowHM()); }, fx: function () { return D ? D.fx : 112.84; },
    sv: sv, setSv: setSv, keys: svKeys, toast: toast, hotel: hotelOfDay, lbItems: lbItems, sun: sunTimes, anchor: anchorOf,
    kids: function (v) { if (v) { KIDS = v; lsSet('jp27_kids_v1', KIDS); } return KIDS; },
    go: function (h, rp) { if (rp) location.replace(h); else location.hash = h; }, back: function (h) { location.replace(FROM && !LY_POP.test(FROM) ? FROM : h); },
    openFile: openFile, guidePdf: function (k, n) { var x = (D.t.panduanPdf || []).filter(function (o) { return o.key === k; })[n || 0]; if (x) openFile(x, x.name); else toast('PDF panduan belum ada di data HP.'); },
    blob: function (x) { var id = x.rid || x.lid; if (FILES[id] == null) { FILES[id] = ''; fileRec(x).then(function (f) { if (f) { FILES[id] = URL.createObjectURL(f.blob); LY.draw(); } else setTimeout(function () { delete FILES[id]; }, 8000); }); } return FILES[id]; },
    addPhotos: function (path, files) { return addFiles(path, 'photo', files); }, addPdf: function (el, bk) { var f = Array.prototype.slice.call(el.files || []); el.value = ''; return addFiles('pdfs/' + bk, 'pdf', f); },
    pdfs: pdfsOf, have: function (x) { return !!(x.lid || HAVE[x.rid]); }, pages: pdfPages,
    share: function (x) { return fileGet(x).then(function (f) { var file = new File([f.blob], f.name, { type: f.mime }); if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: f.name }).then(function () { return ''; }, function () { return ''; }); var a = document.createElement('a'), u = URL.createObjectURL(f.blob); a.href = u; a.download = f.name; a.click(); setTimeout(function () { URL.revokeObjectURL(u); }, 20000); return 'Berkas diunduh'; }, function (e) { return e.message; }); },
    /* tarik tunai: uang pindah ke dompet, jadi tidak ditulis ke tab Pengeluaran */
    tarikan: function () { return svKeys('wd/').map(function (p) { var v = sv(p); return v && v.y ? Object.assign({ id: p.slice(3) }, v) : null; }).filter(Boolean).sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); }); },
    addTarik: function (r) { var id = uid(); setSv('wd/' + id, { d: r.d >= 0 ? '2027-' + D.mds[r.d] : tokyoMD().iso, y: r.y, s: r.s, f: r.f || '', at: nowISO() }); return id; },
    delTarik: function (id) { var old = sv('wd/' + id) || ''; setSv('wd/' + id, ''); return function () { setSv('wd/' + id, old); }; },
    expenses: allExpenses, dateText: function () { return mdLabel(tokyoMD().md); },
    addExp: function (r, p) {
      var id = uid(), t = tokyoMD(); EXP.push({ id: id, tanggal: r.d >= 0 ? '2027-' + D.mds[r.d] : t.iso, item: r.n, kategori: r.c, nominal: Math.round(r.nom), currency: r.cu === 'rp' ? 'IDR' : 'JPY', bayar: { c: 'cash', k: 'cc', d: 'debit' }[r.s], kota: '', catatan: '', key: p ? p.id : '', at: nowISO(), synced: false, hold: Date.now() + 6500 });
      lsSet(K.exp, EXP); setSv('xp/' + id, { n: r.n, y: Math.round(r.y) }); setTimeout(sync, 7000); return id;
    },
    /* hapus catatan. Yang belum terkirim cukup dibuang dari antrean; yang sudah di Sheet dikosongkan barisnya setelah waktu "Urungkan" lewat. Balasannya fungsi untuk membatalkan */
    delExp: function (ids) {
      var back = [];
      ids.forEach(function (id) {
        var e = EXP.filter(function (x) { return x.id === id && !x.synced && !x.sending; })[0];
        if (e) { EXP = EXP.filter(function (x) { return x !== e; }); var lg = sv('xp/' + id) || ''; setSv('xp/' + id, ''); back.push(function () { EXP.push(e); setSv('xp/' + id, lg); }); return; }
        var r = allExpenses().filter(function (x) { return x.id === id; })[0], was = ED[id] || null, lp = 'xe/' + id + '-' + dev.id, log = sv(lp) || ''; if (!r) return;
        ED[id] = { del: true, set: {}, at: nowISO() + uid(), hold: Date.now() + 6500 }; setSv(lp, { n: r.item || r.kategori, y: Math.round(r.yen), del: 1 }); setTimeout(sync, 7000);
        back.push(function () { if (was) ED[id] = Object.assign(was, { sent: false, at: nowISO() + uid() }); else delete ED[id]; setSv(lp, log); });
      });
      var save = function () { lsSet(K.exp, EXP); lsSet(K.expEd, ED); renderBadge(); }; save();
      return function () { back.forEach(function (f) { f(); }); save(); soon(); };
    },
    /* ubah satu catatan; balasannya fungsi untuk membatalkan. o = { n, c, s, d, nom, cu }, hanya yang berubah */
    editExp: function (id, o, now) {
      var t = tokyoMD(), md0 = '2027-' + D.mds[0], u = {}, lp = 'xe/' + id + '-' + dev.id;
      if (o.n) u.item = o.n; if (o.c) u.kategori = o.c; if (o.s) u.bayar = { c: 'cash', k: 'cc', d: 'debit' }[o.s];
      if (o.nom) { u.nominal = Math.round(o.nom); u.currency = o.cu === 'rp' ? 'IDR' : 'JPY'; }
      if (o.d != null) u.tanggal = o.d >= 0 ? '2027-' + D.mds[o.d] : t.iso < md0 ? t.iso : new Date(Date.parse(md0 + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
      var e = EXP.filter(function (x) { return x.id === id && !x.synced && !x.sending; })[0], was, hold = Date.now() + 6500, log = sv(lp) || '';
      if (e) { was = Object.assign({}, e); Object.assign(e, u, { hold: hold }); lsSet(K.exp, EXP); }
      else { was = ED[id] ? JSON.parse(JSON.stringify(ED[id])) : null; ED[id] = { set: Object.assign({}, was && was.set, u), at: nowISO() + uid(), hold: hold }; lsSet(K.expEd, ED); }
      setSv(lp, { n: now.n, y: Math.round(now.y) }); setTimeout(sync, 7000); renderBadge();
      return function () {
        if (e) { Object.keys(u).forEach(function (k) { e[k] = was[k]; }); lsSet(K.exp, EXP); }
        else { if (was) ED[id] = Object.assign(was, { sent: false, at: nowISO() + uid() }); else delete ED[id]; lsSet(K.expEd, ED); }
        setSv(lp, log); renderBadge();
      };
    },
    putExp: function (rows) { rows.forEach(function (e) { EXP.push(e); setSv('xp/' + e.id, { n: e.item, y: Math.round(e.currency === 'IDR' ? e.nominal / D.fx : e.nominal) }); }); lsSet(K.exp, EXP); soon(); },
    sync: syncInfo, syncNow: sync, storage: storageInfo, setup: function () { openSetup(); }, setDev: function (n) { dev.name = n; lsSet(K.dev, dev); heartbeat(); soon(); }
  });
  /* alamat -> papan interaktif; null = pakai layar lama (data trip versi baru belum turun) */
  var LYB = { konten: 'Konten', vlog: 'Vlog', reels: 'Konten', yt: 'Vlog', foto: 'Foto', frasa: 'Frasa', tips: 'Tips', halal: 'Halal', toilet: 'Toilet', koper: 'Koper', darurat: 'Darurat', sinkron: 'Sinkron' };
  function layar(r, app) {
    var bk = null, prep = null, go = '';
    if (r.name === 'lainnya') { var sl = r.arg.indexOf('/'); bk = LYB[sl < 0 ? r.arg : r.arg.slice(0, sl)]; if (!bk || (!D && bk !== 'Sinkron')) return null; go = sl < 0 ? '' : r.arg.slice(sl + 1); }
    else if (!D) return null;
    else if (r.name === 'peta') { bk = 'Peta'; go = r.arg; }
    else if (r.name === 'booking') { if (r.arg.indexOf('pdf/') === 0) { bk = 'BookingPdf'; prep = function (c) { c.at(r.arg.slice(4)); }; } else { bk = 'Booking'; go = r.arg; } }
    else if (r.name === 'budget') { bk = 'Budget'; var nw = r.arg.indexOf('new') === 0; go = nw ? '' : r.arg; prep = function (c) { c.pull(); c.at(nw, r.arg.slice(4)); }; }
    else if (r.name === 'detail') { bk = 'Main'; prep = function (c) { if (!c.at(r.arg)) { toast('Kegiatan ini tidak ada lagi di data terbaru.'); location.replace('#jadwal'); } }; }
    else if (r.name !== 'panduan') { bk = 'Main'; go = r.arg; prep = function (c) { c.at(null); }; }
    if (!bk || !LY.ready(bk)) return null;
    return function () {
      IX.leave(); LY.open(app, bk, function (c, fresh) {
        if (prep) prep(c, fresh);
        // tujuan tombol penghubung dibuka sekali; menggambar ulang tidak mengubah pilihan orang
        if (LNK.at !== location.hash) { LNK.at = location.hash; LNK.key = go && c.ln && !LNK.back ? c.ln(go) : ''; LNK.go = !!LNK.key; }
      });
    };
  }
  /* tombol penghubung (a[data-ln]): ingat asalnya, sorot tujuannya, sediakan jalan kembali */
  var LNK = { at: null, usap: false, key: '', go: false, back: false }, RET = [];
  function retName(h) {
    var p = decodeURIComponent(h.slice(1)).split('/'), n = p[0] === 'lainnya' ? { konten: 'Reels', vlog: 'Video', foto: 'Foto', frasa: 'Frasa', tips: 'Tips', halal: 'Halal', toilet: 'Toilet', koper: 'Koper' }[p[1]] || 'Lainnya' : { detail: 'kegiatan', peta: 'Peta', booking: 'Booking', budget: 'Budget' }[p[0]] || 'Jadwal';
    return 'Kembali ke ' + n;
  }
  function pill() {
    var b = $('#balik'), t = RET[RET.length - 1], on = !!t && !LY_POP.test(location.hash);
    if (!b) { if (!on) return; b = document.createElement('button'); b.id = 'balik'; b.type = 'button'; b.onclick = function () { var q = RET[RET.length - 1]; if (q) location.replace(q.h); }; document.body.appendChild(b); }
    b.hidden = !on; if (on) { b.innerHTML = ic('left', 18) + '<span></span>'; b.lastChild.textContent = retName(t.h); }
  }
  function sorot(k) {
    var find = function () { return $$('#app [data-a]').filter(function (e) { return e.getAttribute('data-a') === k; })[0] || null; };
    var ke = function () { var e = find(); if (e) e.scrollIntoView({ block: 'start' }); return e; }, h = location.hash; LNK.usap = false;
    // layar yang sudah terbuka digambar pada bingkai berikutnya
    var n = 0, coba = function () {
      if (location.hash !== h) return; if (!ke()) { if (n++ < 20) requestAnimationFrame(coba); return; }
      setTimeout(function () { if (location.hash !== h) return; if (!LNK.usap) ke(); var e = find(); if (e) { e.classList.remove('kena'); void e.offsetWidth; e.classList.add('kena'); } }, 420);
    };
    coba();
  }
  ['touchmove', 'wheel'].forEach(function (n) { window.addEventListener(n, function () { LNK.usap = true; }, { passive: true }); });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a'); if (!a) return;
    if (a.closest('#tabs')) { RET = []; pill(); return; }
    if (!a.hasAttribute('data-ln')) return;
    var h = a.getAttribute('href') || ''; if (h.charAt(0) !== '#') return;
    if (h === location.hash) { e.preventDefault(); LNK.at = null; render(); return; }
    RET.push({ h: location.hash || '#jadwal', y: window.scrollY, f: FROM }); if (RET.length > 6) RET.shift();
  }, true);
  function route() { var h = decodeURIComponent((location.hash || '#jadwal').slice(1)); var parts = h.split('/'); return { name: parts[0] || 'jadwal', arg: parts.slice(1).join('/') }; }
  function render() {
    var r = route(), app = $('#app'), y = window.scrollY, base = function (x) { return String(x || '').replace(/^#detail\/.*/, '#jadwal').replace(/^#?$/, '#jadwal'); }, same = render._last != null && base(render._last) === base(location.hash), html, posKey = null;
    var tab = { detail: 'jadwal', panduan: 'jadwal', budget: 'budget' }[r.name] || r.name, live = layar(r, app), top = RET[RET.length - 1], bal = null;
    if (top && top.h === (location.hash || '#jadwal') && render._last !== location.hash) { bal = RET.pop(); LNK.back = true; }
    if (render._last != null) SCR[render._last] = y; if (r.name !== 'detail') FROM = location.hash || '#jadwal'; else if (bal) FROM = bal.f;
    if (!same && LY_POP.test(render._last || '') && SCR[location.hash] != null) { same = true; y = SCR[location.hash]; }
    if (live) html = '';
    else if (r.name === 'detail') html = vJadwal();
    else if (r.name === 'peta') html = vPeta(r.arg);
    else if (r.name === 'booking') html = vBooking();
    else if (r.name === 'budget') html = r.arg.indexOf('new') === 0 ? vBudgetNew(r.arg.slice(4)) : vBudget();
    else if (r.name === 'lainnya') { html = vLainnya(r.arg.split('/')[0]); if (html == null) live = function () { LY.leave(); return IX.hub(app); }; }
    else if (r.name === 'panduan') { html = needData(); if (!html && guideOf(r.arg.split('/')[0])) live = function () { LY.leave(); return IX.guide(app, r.arg); }; else if (!html) html = hdr('', 'Panduan', '', ['#jadwal', 'Jadwal']) + '<div class="wrap"><div class="card"><p class="sub">Panduan hari ini belum ada di data HP. Sambungkan ke internet lalu sinkron.</p><button class="btn pri" data-act="sync">Sinkron sekarang</button></div></div>'; }
    else { html = vJadwal(); tab = 'jadwal'; }
    var active = document.activeElement, keep = active && active.getAttribute && active.getAttribute('data-act') === 'note' ? active.getAttribute('data-key') : null;
    if (live) live(); else { IX.leave(); LY.leave(); app.innerHTML = html; }
    $$('#tabs a').forEach(function (a) { if (a.getAttribute('data-tab') === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    window.scrollTo(0, bal ? bal.y : same ? y : 0); render._last = location.hash; LNK.back = false; pill();
    if (LNK.go) { LNK.go = false; sorot(LNK.key); }
    if (!same && r.name === 'jadwal' && UI.filter !== 'today') { var td = $('.dcard.now'); if (td) td.scrollIntoView({ block: 'start' }); }
    if (r.name === 'detail' && D && !LY.ready('Main')) openDetail(r.arg);
    if (keep) { var ta = $('textarea[data-key="' + keep + '"]'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }
    paintThumbs();
  }
  window.addEventListener('hashchange', function () { if (!/^#budget\/new/.test(location.hash)) calc = null; if (!$('#modal').hidden && !conflicts.length && cfg) closeModal(true); $$('.show').forEach(function (e) { e.parentNode.removeChild(e); }); render(); });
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
    if (a === 'guidepdf') { var gx = (D.t.panduanPdf || [])[+b.getAttribute('data-i')]; if (gx) openFile(gx, gx.name); return; }
    if (a === 'openpdf') { var l2 = pdfsOf(b.getAttribute('data-bkey')), y = l2[+b.getAttribute('data-i')]; if (y) openFile(y, y.name); return; }
    if (a === 'phrase') { showPhrase(+b.getAttribute('data-g'), +b.getAttribute('data-i')); return; }
    if (a === 'goto') { location.hash = v; return; }
    if (a === 'detail') { location.hash = '#detail/' + encodeURIComponent(b.getAttribute('data-key')); return; }
    if (a === 'closedetail') { closeModal(); return; }
    if (a === 'stf') { UI.st = UI.st === v ? '' : v; lsSet(K.ui, UI); render(); return; }
    if (a === 'jump') { var jm = b.getAttribute('data-md'); UI.open[jm] = true; lsSet(K.ui, UI); render(); var el = $('#d-' + jm); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (a === 'mz') { if (v === '0') { MZ.z = 1; MZ.cx = 0.5; MZ.cy = 0.5; } else { MZ.z = Math.max(1, Math.min(16, v === '+' ? MZ.z * 2 : MZ.z / 2)); if (MZ.z === 1) { MZ.cx = 0.5; MZ.cy = 0.5; } else if (MZ.sel >= 0) { var sp = $$('.pin')[MZ.sel]; if (sp) { var oz = v === '+' ? MZ.z / 2 : MZ.z * 2; MZ.cx += (parseFloat(sp.style.left) / 100 - 0.5) / oz; MZ.cy += (parseFloat(sp.style.top) / 100 - 0.5) / oz; } } } render(); return; }
    if (a === 'msel') {
      var mi = +b.getAttribute('data-i'); MZ.sel = MZ.sel === mi ? -1 : mi;
      var pin = $$('.pin')[mi];
      if (MZ.sel >= 0 && pin && MZ.z > 1) { MZ.cx += (parseFloat(pin.style.left) / 100 - 0.5) / MZ.z; MZ.cy += (parseFloat(pin.style.top) / 100 - 0.5) / MZ.z; }
      render(); if (b.classList.contains('leg')) { var mb = $('#mapbox'); if (mb) mb.scrollIntoView({ block: 'center', behavior: 'smooth' }); } return;
    }
    if (a === 'lfd') { var F1 = lbFilter(b.getAttribute('data-b')); F1.d = v; lsSet(K.ui, UI); render(); return; }
    if (a === 'lfk') { var F2 = lbFilter(b.getAttribute('data-b')); F2.k = v; lsSet(K.ui, UI); render(); return; }
    if (a === 'lopen') { UI.lopen = UI.lopen || {}; var lk = b.getAttribute('data-k'); if (UI.lopen[lk]) delete UI.lopen[lk]; else UI.lopen[lk] = 1; lsSet(K.ui, UI); render(); return; }
    if (a === 'lfav') { var fk = 'lf/' + b.getAttribute('data-k'); setSv(fk, !sv(fk)); render(); return; }
    if (a === 'ldone') { var dk = 'ld/' + b.getAttribute('data-k'); setSv(dk, !sv(dk)); render(); return; }
    if (a === 'ladd') { lbForm(b.getAttribute('data-b'), null); return; }
    if (a === 'ledit') { lbForm(b.getAttribute('data-b'), b.getAttribute('data-id')); return; }
    if (a === 'ldel') {
      var lb = b.getAttribute('data-b'), lid = b.getAttribute('data-id'), path = 'le/' + lb + '/' + lid, before = sv(path);
      setSv(path, { del: true }); render();
      toast('Item dihapus.', 'Urungkan', function () { setSv(path, before == null ? null : before); render(); }); return;
    }
    if (a === 'lphoto') { var lp = sv('photos/lib-foto-' + b.getAttribute('data-id')) || [], lx2 = lp[+b.getAttribute('data-i')]; if (lx2) openFile(lx2, lx2.name); return; }
    if (a === 'kid') { KIDS.sel = +v; lsSet('jp27_kids_v1', KIDS); render(); return; }
    if (a === 'devpick') { dev.name = v; lsSet(K.dev, dev); heartbeat(); soon(); render(); return; }
    if (a === 'bper') { UI.bper = v; lsSet(K.ui, UI); render(); return; }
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
    if (a === 'laddphoto') addFile(t, 'photo', 'photos/lib-foto-' + t.getAttribute('data-id'));
    if (a === 'kidf') { var f = t.getAttribute('data-f'); if (f === 'ayah' || f === 'mami') KIDS[f] = t.value.trim(); else KIDS.k[KIDS.sel][f] = t.value.trim(); lsSet('jp27_kids_v1', KIDS); render(); }
    if (a === 'kumpul') setSv('kumpul/' + t.getAttribute('data-md'), t.value.trim());
    if (a === 'addpdf') addFile(t, 'pdf', 'pdfs/' + t.getAttribute('data-bkey'));
    if (a === 'f') { calc[t.getAttribute('data-f')] = t.value; if (t.getAttribute('data-f') === 'key') { var p = D.byKey[t.value]; if (p && !calc.item) calc.item = hotelize(p.n); } render(); }
    if (a === 'devname') { dev.name = t.value.trim() || dev.name; lsSet(K.dev, dev); heartbeat(); soon(); }
    if (a === 'note') setSv('note/' + t.getAttribute('data-key'), t.value);
  });
  document.addEventListener('input', function (e) { var t = e.target; if (t.getAttribute('data-act') === 'f' && calc) calc[t.getAttribute('data-f')] = t.value; });

  /* Versi baru: sw.js memberi kabar setelah semua file barunya tersimpan. Layar dimuat ulang sendiri kalau belum
   * disentuh; kalau sedang dipakai, tunggu sampai app ditinggal, atau ketuk tombol di pesan. */
  if (/[?&]v=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
  if ('serviceWorker' in navigator) (function () {
    var used = false, fresh = false, reg = null, seen = 0;
    ['pointerdown', 'keydown'].forEach(function (n) { window.addEventListener(n, function () { used = true; }, true); });
    var load = function () { fresh = false; location.reload(); };
    var ready = function () {
      if (net.busy) { setTimeout(function () { if (fresh) ready(); }, 1000); return; }
      if (!used || document.hidden) load(); else toast('Versi baru siap', 'Muat', load);
    };
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (!e.data || e.data.t !== 'jp27-baru') return;
      if (e.ports && e.ports[0]) e.ports[0].postMessage('ok');
      if (e.data.v === 'jp27-v' + APP_VERSION) return;
      fresh = true; ready();
    });
    var check = function () { if (!reg || !navigator.onLine || Date.now() - seen < 60000) return; seen = Date.now(); reg.update().catch(function () {}); };
    document.addEventListener('visibilitychange', function () { if (document.hidden) { if (fresh && !net.busy) load(); } else { used = false; check(); } });
    window.addEventListener('online', check);
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (r) { reg = r; seen = Date.now(); }).catch(function () {}); });
  })();
  build(); render();
  loadHave().then(function () { if (location.hash.indexOf('#booking') === 0 && $('#modal').hidden) render(); });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  if (!cfg) openSetup(); else sync();
})();
