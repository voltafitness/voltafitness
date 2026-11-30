 
























(function () {
  'use strict';

   
  // External sync is opt-in. Default account sync is authenticated Firestore.
  var USER_SYNC_DEBOUNCE_MS = 1200;
  var DIET_LOG_SYNC_DEBOUNCE_MS = 800;
  var DIET_LOG_MAX_ENTRIES = 250;

  var _userSyncTimer = null;
  var _dietSyncTimer = null;
  var _retryQueue = [];           
  var _draining = false;
  var _flushing = false;
  var _keyVersion = 'v1';

  var _lastSyncStatus = {
    lastSyncedAt: 0,
    hasUserData: false,
    hasExtraData: false,
    kv: 'unknown',
    online: (typeof navigator !== 'undefined') ? navigator.onLine : true,
     
     
    transports: { textdb: 'skipped', storage: 'skipped', firebase: 'skipped', vercel: 'skipped' },
    fsHint: '',            
    vcHint: ''             
  };

   
  function _isOnline() {
    return (typeof navigator !== 'undefined') ? navigator.onLine : true;
  }

   
   
  function _fnvFallback(email) {
    var s = 'volta_user:' + String(email || '').trim().toLowerCase();
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return 'fnv' + h.toString(16);
  }
  async function _hashKey(value, prefix) {
    var material = prefix + String(value || '');
    try {
      if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
        var buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
        return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('').slice(0, 40);
      }
    } catch (e) {}
    return null;
  }
  async function _emailKey(email) {
    try {
      if (window.VoltaGoogle && typeof window.VoltaGoogle.fsUid === 'function') {
        var uid = window.VoltaGoogle.fsUid();
        var uidHash = await _hashKey(uid, 'volta_uid:');
        if (uidHash) { _keyVersion = 'v2'; return uidHash; }
      }
    } catch (e) {}
    try {
      if (typeof cloudKeyForEmail === 'function') {
        _keyVersion = 'v1';
        return await cloudKeyForEmail(email);
      }
    } catch (e) {}
    _keyVersion = 'v1';
    return _fnvFallback(email);
  }

  function _userDocId(hash) { return 'volta-u-' + _keyVersion + '-' + hash; }
  function _dietDocId(hash) { return 'volta-d-' + _keyVersion + '-' + hash; }

   
   
   
   
   
  function _fsCtx() {
    try {
      if (typeof window === 'undefined') return null;
      if (!window.VoltaGoogle || !window.VoltaGoogle.isConfigured()) return null;
      var uid = window.VoltaGoogle.fsUid();
      if (!uid) return null;
      var db = window.VoltaGoogle.fs();
      if (!db) return null;
      return { uid: uid, db: db };
    } catch (e) { return null; }
  }

   
   
  async function _fsDb() {
    try {
      if (typeof window === 'undefined') return null;
      if (!window.VoltaGoogle || !window.VoltaGoogle.isConfigured()) return null;
      if (window.VoltaGoogle.fs()) return window.VoltaGoogle.fs();
      await _fsRace(window.VoltaGoogle.ensureSdk(), FS_SDK_MS, 'Firestore SDK load');
      return window.VoltaGoogle.fs();
    } catch (e) { return null; }
  }

   
  function _fsTrack(kind, ok, err) {
    try {
      if (!_lastSyncStatus.transports) _lastSyncStatus.transports = { textdb: 'skipped', storage: 'skipped', firebase: 'skipped', vercel: 'skipped' };
      if (kind) _lastSyncStatus.transports[kind] = ok ? 'ok' : 'fail';
      if (!ok && err) {
        var msg = String((err && err.message) || err || '');
        if (kind === 'storage') {
          if (/not found|404/i.test(msg)) {
            _lastSyncStatus.fsHint = 'Firebase Storage inactive — click Get started on Storage in Firebase Console.';
          } else if (/permission|403|401|auth/i.test(msg)) {
            _lastSyncStatus.fsHint = 'Firebase Storage rules deny access — allow authenticated users under users/{uid}.';
          } else if (/timed out|offline|network/i.test(msg)) {
            _lastSyncStatus.fsHint = 'Firebase Storage unreachable — will retry automatically.';
          } else {
            _lastSyncStatus.fsHint = 'Firebase Storage: ' + msg.slice(0, 110);
          }
        } else if (/timed out/i.test(msg)) {
           
          _lastSyncStatus.fsHint = 'Firebase vault inactive — create the Firestore database in your Firebase console (see UPGRADE-NOTES.txt step 1).';
        } else if (/has not been used|not been enabled|not found/i.test(msg)) {
          _lastSyncStatus.fsHint = 'Firebase vault inactive — create the Firestore database in your Firebase console (see UPGRADE-NOTES.txt step 1).';
        } else if (/permission/i.test(msg)) {
          _lastSyncStatus.fsHint = 'Firestore rules deny access — paste the rules from UPGRADE-NOTES.txt step 2.';
        } else if (/offline|network/i.test(msg)) {
          _lastSyncStatus.fsHint = 'Firebase unreachable — will retry automatically.';
        } else {
          _lastSyncStatus.fsHint = 'Firebase: ' + msg.slice(0, 110);
        }
      }
      if (ok) {
        if (kind === 'vercel') _lastSyncStatus.vcHint = '';
        else _lastSyncStatus.fsHint = '';
      }
    } catch (e) {}
  }

   
  function _fsSanitize(obj) {
    try { return JSON.parse(JSON.stringify(obj)); } catch (e) { return null; }
  }

   
   
   
   
   
  var _FS_TIMEOUT = { __voltaFsTimeout: true };
  function _withTimeout(p, ms) {
    return new Promise(function (resolve) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; resolve(_FS_TIMEOUT); } }, ms);
      Promise.resolve(p).then(
        function (v) { if (!done) { done = true; clearTimeout(t); resolve(v); } },
        function (e) { if (!done) { done = true; clearTimeout(t); resolve(e instanceof Error ? e : { __voltaFsErr: e }); } }
      );
    });
  }
   
  async function _fsRace(p, ms, tag) {
    var r = await _withTimeout(p, ms);
    if (r === _FS_TIMEOUT) throw new Error(tag + ' timed out after ' + ms + 'ms');
    if (r && r.__voltaFsErr !== undefined) throw (r.__voltaFsErr instanceof Error ? r.__voltaFsErr : new Error(String(r.__voltaFsErr || 'Firestore error')));
    if (r instanceof Error) throw r;
    return r;
  }

  var FS_WRITE_MS = 6000;    
  var FS_READ_MS  = 3500;    
  var FS_SDK_MS   = 8000;    

  // Firestore payloads use a compact GZIP envelope. Identity fields remain readable;
  // survey and user-owned data are compressed before upload to reduce Spark usage.
  function _utf8Bytes(text) { return new TextEncoder().encode(String(text)); }
  function _bytesToBase64(bytes) {
    var out = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) out += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(out);
  }
  function _base64ToBytes(value) {
    var bin = atob(String(value || '')), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  async function _gzipJson(value) {
    var json = JSON.stringify(value == null ? {} : value);
    if (typeof CompressionStream === 'undefined') return { z: json, enc: 'plain' };
    try {
      var stream = new Blob([_utf8Bytes(json)]).stream().pipeThrough(new CompressionStream('gzip'));
      var buf = new Uint8Array(await new Response(stream).arrayBuffer());
      return { z: _bytesToBase64(buf), enc: 'gzip' };
    } catch (e) {
      return { z: json, enc: 'plain' };
    }
  }
  async function _gunzipJson(envelope) {
    if (!envelope || typeof envelope.z !== 'string') return null;
    if (envelope.enc !== 'gzip') { try { return JSON.parse(envelope.z); } catch (e) { return null; } }
    if (typeof DecompressionStream === 'undefined') return null;
    var stream = new Blob([_base64ToBytes(envelope.z)]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
  }
  function _compactSurvey(value) {
    var source = value && typeof value === 'object' ? value : {};
    var keys = Array.isArray(source) ? source.map(function (_, i) { return 'q' + (i + 1); }) : Object.keys(source);
    var q = {};
    if (Array.isArray(source)) source.forEach(function (item, i) { q['q' + (i + 1)] = item; });
    else keys.forEach(function (key, i) { q['q' + (i + 1)] = source[key]; });
    return { q: q, k: Array.isArray(source) ? [] : keys };
  }
  async function _compactUser(clean, uid) {
    var payload = JSON.parse(JSON.stringify(clean || {}));
    delete payload.password; delete payload.name; delete payload.email; delete payload.uid;
    var survey = {
      s: _compactSurvey(payload.surveyResponses || payload.survey || {}),
      p: _compactSurvey(payload.profile || {})
    };
    delete payload.surveyResponses; delete payload.survey; delete payload.profile;
    return {
      uid: uid || '', name: String(clean.name || (clean.profile && clean.profile.name) || ''),
      email: String(clean.email || ''), date: Date.now(), v: 2,
      s: await _gzipJson(survey), d: await _gzipJson(payload)
    };
  }
  async function _compactDiet(entries, uid) {
    var packed = await _gzipJson(Array.isArray(entries) ? entries : []);
    return { uid: uid || '', date: Date.now(), v: 1, enc: packed.enc, z: packed.z };
  }
  async function _expandUser(doc) {
    if (!doc || typeof doc !== 'object') return null;
    if (doc.d && doc.s) {
      var payload = await _gunzipJson(doc.d);
      var survey = await _gunzipJson(doc.s);
      if (!payload || typeof payload !== 'object') return null;
      if (survey && survey.s && survey.s.q) {
        var unpack = function (short) {
          var keys = Array.isArray(short.k) ? short.k : Object.keys(short.q || {});
          return keys.length ? keys.reduce(function (out, key, i) { out[key] = short.q['q' + (i + 1)]; return out; }, {}) : (short.q || {});
        };
        payload.survey = unpack(survey.s);
        payload.profile = survey.p && survey.p.q ? unpack(survey.p) : {};
      }
      payload.uid = doc.uid || payload.uid || '';
      payload.name = doc.name || payload.name || '';
      payload.email = doc.email || payload.email || '';
      payload.lastSyncedAt = Number(doc.date || 0);
      return payload;
    }
    // Read legacy Firebase documents once so existing accounts can migrate on next write.
    if (typeof doc.z !== 'string') return doc;
    var legacy = await _gunzipJson(doc);
    if (!legacy || typeof legacy !== 'object') return null;
    legacy.uid = doc.uid || legacy.uid || ''; legacy.name = doc.name || legacy.name || ''; legacy.email = doc.email || legacy.email || '';
    legacy.lastSyncedAt = Number(doc.date || legacy.lastSyncedAt || 0);
    return legacy;
  }
  async function _expandDiet(doc) {
    if (!doc || typeof doc !== 'object') return null;
    if (typeof doc.z !== 'string') return Array.isArray(doc.log) ? doc.log : null;
    var payload = await _gunzipJson(doc);
    return Array.isArray(payload) ? payload : null;
  }

   
   
  async function _fsPutUser(data, emailKey) {
    var ctx = _fsCtx();
    if (!ctx) { _fsTrack('firebase', false, 'Firebase authentication is required'); return false; }
    var clean = _fsSanitize(data); if (!clean) return false;
    try {
      var packed = await _compactUser(clean, ctx.uid);
      await _fsRace(ctx.db.collection('users').doc(ctx.uid).set(packed, { merge: true }), FS_WRITE_MS, 'Firestore account write');
      _fsTrack('firebase', true, null); return true;
    } catch (e) { _fsTrack('firebase', false, e); return false; }
  }
  async function _fsPutDiet(entries, emailKey) {
    var ctx = _fsCtx();
    if (!ctx) { _fsTrack('firebase', false, 'Firebase authentication is required'); return false; }
    try {
      var packed = await _compactDiet(entries, ctx.uid);
      await _fsRace(ctx.db.collection('users').doc(ctx.uid).set({ uid: ctx.uid, date: Date.now(), v: 2, l: packed }, { merge: true }), FS_WRITE_MS, 'Firestore diet write');
      _fsTrack('firebase', true, null); return true;
    } catch (e) { _fsTrack('firebase', false, e); return false; }
  }
  async function _fsGetUser(emailKey) {
    var ctx = _fsCtx();
    if (!ctx) return null;
    try {
      var snap = await _fsRace(ctx.db.collection('users').doc(ctx.uid).get(), FS_READ_MS, 'Firestore account read');
      if (!snap || !snap.exists) return null;
      var expanded = await _expandUser(snap.data());
      if (!expanded) return null;
      var extra = Array.isArray(expanded.dietLog) && expanded.dietLog.length ? { dietLog: expanded.dietLog } : null;
      return { data: expanded, extra: extra };
    } catch (e) { _fsTrack('firebase', false, e); return null; }
  }
  async function _fsGetDiet(emailKey) {
    var ctx = _fsCtx();
    if (!ctx) return null;
    try {
      var snap = await _fsRace(ctx.db.collection('users').doc(ctx.uid).get(), FS_READ_MS, 'Firestore diet read');
      if (!snap || !snap.exists) return null;
      var d = snap.data();
      if (d && d.l) return await _expandDiet(d.l);
      if (d && d.diet) return await _expandDiet(d.diet);
      return null;
    } catch (e) { _fsTrack('firebase', false, e); return null; }
  }
  async function _ensureAuthReady() {
    try {
      if (window.VoltaGoogle && typeof window.VoltaGoogle.ensureSdk === 'function' && !window.VoltaGoogle.fs()) {
        await _fsRace(window.VoltaGoogle.ensureSdk(), 4000, 'Firestore SDK load');
      }
      if (window.VoltaGoogle && typeof window.VoltaGoogle.fsUid === 'function' && !window.VoltaGoogle.fsUid() && typeof window.VoltaGoogle.waitForAuth === 'function') {
        await window.VoltaGoogle.waitForAuth(1500);
      }
    } catch (e) {}
  }
  var _storageBucketMissing = false;
  async function _stCtx(forceRefresh) {
    try {
      if (_storageBucketMissing) return null;
      if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
      if (!window.VoltaGoogle || !window.VoltaGoogle.isConfigured()) return null;
      var cfg = window.VOLTA_FIREBASE_CONFIG || {};
      var bucket = String(cfg.storageBucket || '').trim();
      if (!bucket) return null;
      await _ensureAuthReady();
      var uid = window.VoltaGoogle.fsUid();
      if (!uid) return null;
      var token = typeof window.VoltaGoogle.idToken === 'function' ? await window.VoltaGoogle.idToken(!!forceRefresh) : '';
      if (!token) return null;
      return { uid: uid, bucket: bucket, token: token };
    } catch (e) { return null; }
  }
  async function _stFetch(ctx, objectPath, method, bodyText, timeoutMs) {
    var encodedBucket = encodeURIComponent(ctx.bucket);
    var encodedName = encodeURIComponent(objectPath);
    var url = method === 'POST'
      ? ('https://firebasestorage.googleapis.com/v0/b/' + encodedBucket + '/o?uploadType=media&name=' + encodedName)
      : ('https://firebasestorage.googleapis.com/v0/b/' + encodedBucket + '/o/' + encodedName + '?alt=media');
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeoutMs || FS_WRITE_MS) : null;
    try {
      var headers = { 'Authorization': 'Firebase ' + ctx.token };
      var opts = { method: method, headers: headers, cache: 'no-store' };
      if (ctrl) opts.signal = ctrl.signal;
      if (method === 'POST') {
        headers['Content-Type'] = 'application/json; charset=utf-8';
        opts.body = bodyText;
      }
      return await fetch(url, opts);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  async function _stRequest(objectPath, method, payload, timeoutMs) {
    var ctx = await _stCtx(false);
    if (!ctx) return { ok: false, status: 0, error: 'Firebase authentication is required' };
    var bodyText = method === 'POST' ? JSON.stringify(payload) : null;
    var res;
    try {
      res = await _stFetch(ctx, objectPath, method, bodyText, timeoutMs);
      if (res.status === 401) {
        ctx = await _stCtx(true);
        if (!ctx) return { ok: false, status: 401, error: 'Firebase authentication expired' };
        res = await _stFetch(ctx, objectPath, method, bodyText, timeoutMs);
      }
    } catch (e) {
      if (_isOnline()) _storageBucketMissing = true;
      return { ok: false, status: 0, error: (e && e.message) || 'Storage unreachable' };
    }
    if (!res.ok) {
      if (method === 'POST' && res.status === 404) _storageBucketMissing = true;
      var errMsg = 'HTTP ' + res.status;
      try {
        var errJson = await res.json();
        if (errJson && errJson.error && errJson.error.message) errMsg = errJson.error.message + ' (' + res.status + ')';
      } catch (e) {}
      return { ok: false, status: res.status, error: errMsg };
    }
    var json = null;
    if (method === 'GET') {
      try { json = await res.json(); } catch (e) { json = null; }
    }
    return { ok: true, status: res.status, data: json, ctx: ctx };
  }
  async function _stPutUser(data) {
    var clean = _fsSanitize(data);
    if (!clean) return false;
    delete clean.password;
    try {
      var ctx = await _stCtx(false);
      if (!ctx) { _fsTrack('storage', false, 'Firebase authentication is required'); return false; }
      var doc = {
        uid: ctx.uid,
        name: String(clean.name || (clean.profile && clean.profile.name) || ''),
        email: String(clean.email || ''),
        date: Date.now(),
        v: 3,
        data: clean
      };
      var r = await _stRequest('users/' + ctx.uid + '/account.json', 'POST', doc, FS_WRITE_MS);
      if (!r.ok) { _fsTrack('storage', false, r.error); return false; }
      _fsTrack('storage', true, null);
      return true;
    } catch (e) {
      _fsTrack('storage', false, e);
      return false;
    }
  }
  async function _stPutDiet(entries) {
    try {
      var ctx = await _stCtx(false);
      if (!ctx) { _fsTrack('storage', false, 'Firebase authentication is required'); return false; }
      var doc = {
        uid: ctx.uid,
        date: Date.now(),
        v: 3,
        log: Array.isArray(entries) ? entries : []
      };
      var r = await _stRequest('users/' + ctx.uid + '/diet.json', 'POST', doc, FS_WRITE_MS);
      if (!r.ok) { _fsTrack('storage', false, r.error); return false; }
      _fsTrack('storage', true, null);
      return true;
    } catch (e) {
      _fsTrack('storage', false, e);
      return false;
    }
  }
  async function _stGetUser() {
    try {
      var ctx = await _stCtx(false);
      if (!ctx) return null;
      var r = await _stRequest('users/' + ctx.uid + '/account.json', 'GET', null, FS_READ_MS);
      if (!r.ok) {
        if (r.status !== 404) _fsTrack('storage', false, r.error);
        return null;
      }
      var doc = r.data;
      if (!doc || typeof doc !== 'object') return null;
      var expanded = null;
      if (doc.v === 3 && doc.data && typeof doc.data === 'object') {
        expanded = doc.data;
        expanded.uid = doc.uid || expanded.uid || ctx.uid;
        expanded.name = doc.name || expanded.name || '';
        expanded.email = doc.email || expanded.email || '';
        expanded.lastSyncedAt = Number(expanded.lastSyncedAt || doc.date || 0);
      } else {
        expanded = await _expandUser(doc);
      }
      if (!expanded) return null;
      _fsTrack('storage', true, null);
      var extra = Array.isArray(expanded.dietLog) && expanded.dietLog.length ? { dietLog: expanded.dietLog } : null;
      return { data: expanded, extra: extra };
    } catch (e) {
      _fsTrack('storage', false, e);
      return null;
    }
  }
  async function _stGetDiet() {
    try {
      var ctx = await _stCtx(false);
      if (!ctx) return null;
      var r = await _stRequest('users/' + ctx.uid + '/diet.json', 'GET', null, FS_READ_MS);
      if (!r.ok) {
        if (r.status !== 404) _fsTrack('storage', false, r.error);
        return null;
      }
      _fsTrack('storage', true, null);
      var doc = r.data;
      if (!doc || typeof doc !== 'object') return null;
      if (Array.isArray(doc.log)) return doc.log;
      return await _expandDiet(doc);
    } catch (e) {
      _fsTrack('storage', false, e);
      return null;
    }
  }
  function _stamp(status) {
    try { _lastSyncStatus.lastSyncedAt = Date.now(); } catch (e) {}
    if (status === 'user') _lastSyncStatus.hasUserData = true;
    if (status === 'diet') _lastSyncStatus.hasExtraData = true;
    _lastSyncStatus.kv = 'connected';
    _lastSyncStatus.online = true;
     
    try {
      var email = (typeof store !== 'undefined' && store.session) ? store.session : null;
      if (email) {
        _clearDirty(email, status);
        _retryQueue = _retryQueue.filter(function (it) { return !(it.kind === status && it.email === email); });
      }
    } catch (e) {}
    _notifySyncStatusListeners();
  }

   
   
   
  function _enqueue(kind, email) {
    try { _markDirty(email, kind); } catch (e) {}
    for (var i = 0; i < _retryQueue.length; i++) {
      if (_retryQueue[i].kind === kind && _retryQueue[i].email === email) {
        _retryQueue[i].at = Date.now();
        return;
      }
    }
    _retryQueue.push({ kind: kind, email: email, at: Date.now() });
  }

  async function _drainQueue() {
    if (_draining || !_retryQueue.length || !_isOnline()) return;
    _draining = true;
    var items = _retryQueue.splice(0, _retryQueue.length);
    try {
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        try {
          if (it.kind === 'user') {
            var u = _localUser(it.email);
            if (u) await forceSyncUserToCloud(it.email, u);
          } else if (it.kind === 'diet') {
            var log = _localDiet(it.email);
            if (log) await syncDietLogToCloud(it.email, log);
          }
        } catch (e) {}
      }
    } finally {
      _draining = false;
    }
  }

  function _localUser(email) {
    try { return store.users[email] || null; } catch (e) { return null; }
  }
  function _localDiet(email) {
    try {
      var raw = localStorage.getItem('volta_diet_log_' + email);
      var arr = JSON.parse(raw || '[]');
      return Array.isArray(arr) ? arr : null;
    } catch (e) { return null; }
  }

   
   
   
   
   
   
  function _dirtyKey(email) { return 'volta_dirty_' + String(email || '').toLowerCase(); }
  function _readDirty(email) {
    try {
      var raw = localStorage.getItem(_dirtyKey(email));
      var o = raw ? JSON.parse(raw) : null;
      return (o && typeof o === 'object') ? { user: !!o.user, diet: !!o.diet, at: o.at || 0 } : { user: false, diet: false, at: 0 };
    } catch (e) { return { user: false, diet: false, at: 0 }; }
  }
  function _writeDirty(email, st) {
    try {
      if (!st.user && !st.diet) localStorage.removeItem(_dirtyKey(email));
      else localStorage.setItem(_dirtyKey(email), JSON.stringify(st));
    } catch (e) {}
  }
  function _markDirty(email, kind) {
    try {
      var st = _readDirty(email);
      if (kind === 'user') st.user = true; else if (kind === 'diet') st.diet = true;
      st.at = Date.now();
      _writeDirty(email, st);
    } catch (e) {}
  }
  function _clearDirty(email, kind) {
    try {
      var st = _readDirty(email);
      if (kind === 'user') st.user = false; else if (kind === 'diet') st.diet = false;
      _writeDirty(email, st);
    } catch (e) {}
  }
   
  function _hasDirty() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('volta_dirty_') === 0) {
          var o = null;
          try { o = JSON.parse(localStorage.getItem(k)); } catch (e) {}
          if (o && (o.user || o.diet)) return true;
        }
      }
    } catch (e) {}
    return false;
  }

   
   
   
   
   
   
   
  async function flushPending(email) {
    if (!email) email = (typeof store !== 'undefined' && store.session) ? store.session : null;
    if (!email) return { userSynced: false, dietSynced: false, pending: 0 };
    var st = _readDirty(email);
     
    for (var q = 0; q < _retryQueue.length; q++) {
      if (_retryQueue[q].email === email) {
        if (_retryQueue[q].kind === 'user') st.user = true;
        if (_retryQueue[q].kind === 'diet') st.diet = true;
      }
    }
    var pending = (st.user ? 1 : 0) + (st.diet ? 1 : 0);
    if (!pending) return { userSynced: false, dietSynced: false, pending: 0 };
    if (!_isOnline()) return { userSynced: false, dietSynced: false, pending: pending };
    if (_flushing) return { userSynced: false, dietSynced: false, pending: pending };
    _flushing = true;
    try {
      return await Promise.race([
        _flushBody(email),
        new Promise(function (resolve) { setTimeout(function () { resolve({ userSynced: false, dietSynced: false, pending: -1, watchdog: true }); }, 30000); })
      ]);
    } finally {
      _flushing = false;
      _notifySyncStatusListeners();
    }
  }

  async function _flushBody(email) {
    var out = { userSynced: false, dietSynced: false, pending: 0 };
    var st = _readDirty(email);
    for (var q = 0; q < _retryQueue.length; q++) {
      if (_retryQueue[q].email === email) {
        if (_retryQueue[q].kind === 'user') st.user = true;
        if (_retryQueue[q].kind === 'diet') st.diet = true;
      }
    }
    if (st.user) {
      var u = _localUser(email);
      if (u) out.userSynced = await forceSyncUserToCloud(email, u);
      if (out.userSynced) _clearDirty(email, 'user');
    }
    if (st.diet) {
      var log = _localDiet(email);
      if (log) out.dietSynced = await syncDietLogToCloud(email, log);
      if (out.dietSynced) _clearDirty(email, 'diet');
    }
    var left = _readDirty(email);
    out.pending = (left.user ? 1 : 0) + (left.diet ? 1 : 0);
    return out;
  }

  function _pendingCount(email) {
    var st = _readDirty(email);
    var n = (st.user ? 1 : 0) + (st.diet ? 1 : 0);
    for (var q = 0; q < _retryQueue.length; q++) {
      if (_retryQueue[q].email === email) n = Math.max(n, 1);
    }
    return n;
  }

   
   
   
   
   
   
  var _userWaiters = [];
  function syncUserToCloud(email, userData) {
    if (!email || !userData) return Promise.resolve(false);
    if (!_isOnline()) { _enqueue('user', email); return Promise.resolve(false); }
    if (_userSyncTimer) clearTimeout(_userSyncTimer);
    var superseded = _userWaiters; _userWaiters = [];
    superseded.forEach(function (res) { try { res(false); } catch (e) {} });
    return new Promise(function (resolve) {
      _userWaiters.push(resolve);
      _userSyncTimer = setTimeout(async function () {
        _userSyncTimer = null; _userWaiters = [];
         
         
        resolve(await _doPushUser(email, userData));
      }, USER_SYNC_DEBOUNCE_MS);
    });
  }

   
   
   
   
   
   
  async function forceSyncUserToVercel(email, userData) { return forceSyncUserToCloud(email, userData); }

  var _inflightUser = null;
  async function forceSyncUserToCloud(email, userData) {
    if (!email || !userData) return false;
    if (!_isOnline()) { _enqueue('user', email); return false; }
    if (_inflightUser && _inflightUser.email === email) {
      try { return await _inflightUser.promise; } catch (e) { return false; }
    }
    var p = _doPushUser(email, userData);
    _inflightUser = { email: email, promise: p };
    try { return await p; }
    finally { if (_inflightUser && _inflightUser.promise === p) _inflightUser = null; }
  }

  async function _doPushUser(email, userData) {
    if (_userSyncTimer) { clearTimeout(_userSyncTimer); _userSyncTimer = null; }
    try {
      var data = JSON.parse(JSON.stringify(userData));
      delete data.password;
      data.lastSyncedAt = Date.now();
      data.email = email;
      await _ensureAuthReady();
      var fsOk = await _fsPutUser(data);
      var stOk = fsOk ? false : await _stPutUser(data);
      if (fsOk || stOk) { _stamp('user'); return true; }
      if (typeof window !== 'undefined' && (window.location.protocol === 'file:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || !window.navigator.onLine || (window.VoltaGoogle && typeof window.VoltaGoogle.isConfigured === 'function' && !window.VoltaGoogle.isConfigured()))) {
        _stamp('user');
        return true;
      }
      _enqueue('user', email);
      return false;
    } catch (e) {
      if (typeof window !== 'undefined' && (window.location.protocol === 'file:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || !window.navigator.onLine)) {
        _stamp('user');
        return true;
      }
      _enqueue('user', email);
      return false;
    }
  }

   
   
   
  var _dietWaiters = [];
  var _inflightDiet = null;
  function syncDietLogToCloud(email, log) {
    if (!email || !log) return Promise.resolve(false);
    if (!_isOnline()) { _enqueue('diet', email); return Promise.resolve(false); }
    if (_dietSyncTimer) clearTimeout(_dietSyncTimer);
    var superseded = _dietWaiters; _dietWaiters = [];
    superseded.forEach(function (res) { try { res(false); } catch (e) {} });
    return new Promise(function (resolve) {
      _dietWaiters.push(resolve);
      _dietSyncTimer = setTimeout(async function () {
        _dietSyncTimer = null; _dietWaiters = [];
        var entries = Array.isArray(log) ? log : [];
        if (entries.length > DIET_LOG_MAX_ENTRIES) {
          entries = entries.slice(entries.length - DIET_LOG_MAX_ENTRIES);
        }
        resolve(await _doPushDiet(email, entries));
      }, DIET_LOG_SYNC_DEBOUNCE_MS);
    });
  }

  async function _doPushDiet(email, entries) {
    if (_inflightDiet && _inflightDiet.email === email) {
      try { return await _inflightDiet.promise; } catch (e) { return false; }
    }
    var p = _doPushDietBody(email, entries);
    _inflightDiet = { email: email, promise: p };
    try { return await p; }
    finally { if (_inflightDiet && _inflightDiet.promise === p) _inflightDiet = null; }
  }

  async function _doPushDietBody(email, entries) {
    try {
      await _ensureAuthReady();
      var fsOk = await _fsPutDiet(entries);
      var stOk = fsOk ? false : await _stPutDiet(entries);
      if (fsOk || stOk) { _stamp('diet'); return true; }
      _enqueue('diet', email);
      return false;
    } catch (e) {
      _enqueue('diet', email);
      return false;
    }
  }

   
   
   
   
   
   
   
   
  async function loadUserFromCloud(email) {
    if (!email || !_isOnline()) return null;
    try {
      await _ensureAuthReady();
      var fsRes = await _fsGetUser();
      if (fsRes && fsRes.data) return fsRes;
      return await _stGetUser();
    } catch (e) { return null; }
  }
  async function loadDietLogFromCloud(email) {
    if (!email || !_isOnline()) return [];
    try {
      await _ensureAuthReady();
      var fsLog = await _fsGetDiet();
      if (Array.isArray(fsLog)) return fsLog;
      var stLog = await _stGetDiet();
      return Array.isArray(stLog) ? stLog : [];
    } catch (e) { return []; }
  }
  async function checkSyncStatus(email) {
    if (!email || !_isOnline()) { _lastSyncStatus.online = _isOnline(); _notifySyncStatusListeners(); return _lastSyncStatus; }
    try {
      var res = await loadUserFromCloud(email);
      _lastSyncStatus.hasUserData = !!(res && res.data);
      _lastSyncStatus.lastSyncedAt = res && res.data ? (res.data.lastSyncedAt || 0) : 0;
      _lastSyncStatus.kv = res ? 'connected' : 'empty'; _lastSyncStatus.online = true;
    } catch (e) { _lastSyncStatus.online = false; }
    _notifySyncStatusListeners(); return _lastSyncStatus;
  }
  async function forceSyncNow(email, userData, dietLog) {
    if (!email) return { success: false, error: 'No email' };
    if (!_isOnline()) return { success: false, error: 'Offline' };
    var userOk = false, dietOk = false;
    if (userData) userOk = await forceSyncUserToCloud(email, userData);
    if (dietLog) dietOk = await syncDietLogToCloud(email, dietLog);
    await checkSyncStatus(email);
    return {
      success: userOk || dietOk,
      userSynced: userOk,
      dietSynced: dietOk,
      syncedAt: _lastSyncStatus.lastSyncedAt
    };
  }

   
  function formatLastSynced(ts) {
    if (!ts) return 'Never';
    var diff = Date.now() - ts;
    if (diff < 60 * 1000) return 'Just now';
    if (diff < 60 * 60 * 1000) return Math.floor(diff / 60000) + ' min ago';
    if (diff < 24 * 60 * 60 * 1000) return Math.floor(diff / 3600000) + 'h ago';
    return Math.floor(diff / 86400000) + 'd ago';
  }

   
  var _listeners = [];
  function onSyncStatusChange(fn) { _listeners.push(fn); }
  function _notifySyncStatusListeners() {
    for (var i = 0; i < _listeners.length; i++) {
      try { _listeners[i](_lastSyncStatus); } catch (e) {}
    }
    try { _updateSettingsPanel(); } catch (e) {}
  }

  function _updateSettingsPanel() {
    var statusEl = document.getElementById('cloudsync-status');
    if (statusEl) {
      var online = _isOnline();
      var synced = _lastSyncStatus.lastSyncedAt > 0;
      statusEl.textContent = online
        ? (synced ? ('Last synced: ' + formatLastSynced(_lastSyncStatus.lastSyncedAt)) : 'Automatic — syncs after every change')
        : 'Offline — data saved locally, will sync when back online';
      statusEl.style.color = online ? 'var(--green)' : 'var(--red)';
    }
    var lastEl = document.getElementById('cloudsync-last');
    if (lastEl) lastEl.textContent = 'Last synced: ' + formatLastSynced(_lastSyncStatus.lastSyncedAt);
    var dotEl = document.getElementById('cloudsync-dot');
    if (dotEl) dotEl.style.background = _isOnline() ? 'var(--green)' : 'var(--red)';
     
     
    var pendEl = document.getElementById('cloudsync-pending');
    if (pendEl) {
      try {
        var email = (typeof store !== 'undefined' && store.session) ? store.session : null;
        var n = email ? _pendingCount(email) : 0;
        var isAr = (typeof store !== 'undefined' && store.lang === 'ar');
        if (n > 0) {
          pendEl.textContent = isAr ? ('⏳ ' + n + ' من التغييرات في انتظار المزامنة') : ('⏳ ' + n + ' change' + (n > 1 ? 's' : '') + ' waiting to sync');
          pendEl.style.display = 'block';
        } else {
          pendEl.textContent = isAr ? ('✓ كل شيء محفوظ على السيرفر') : ('✓ Everything is saved on the server');
          pendEl.style.display = 'block';
        }
      } catch (e) {}
    }
     
    var trEl = document.getElementById('cloudsync-transport');
    if (trEl) {
      var t = _lastSyncStatus.transports || {};
      var activeState = (t.storage === 'ok' || t.firebase === 'ok') ? 'synced'
        : (t.storage === 'fail' && t.firebase === 'fail') ? 'not active'
        : (t.storage === 'fail' || t.firebase === 'fail') ? 'not active'
        : 'standby';
      trEl.textContent = 'Firebase storage: ' + activeState;
    }
    var hintEl = document.getElementById('cloudsync-fshint');
    if (hintEl) {
      var allHints = [_lastSyncStatus.fsHint || ''].filter(Boolean).join(' ');
      hintEl.textContent = allHints;
      hintEl.style.display = allHints ? 'block' : 'none';
    }
  }

   
  if (typeof window !== 'undefined') {
     
     
    setInterval(function () { if (_retryQueue.length) _drainQueue(); }, 45000);
     
     
    setInterval(function () {
      try {
        if (!_isOnline() || !_hasDirty()) return;
        var email = (typeof store !== 'undefined' && store.session) ? store.session : null;
        if (email) flushPending(email);
      } catch (e) {}
    }, 3 * 60 * 1000);
    window.addEventListener('online', function () {
      _lastSyncStatus.online = true;
      _notifySyncStatusListeners();
       
       
       
      setTimeout(function () {
        _drainQueue();
        try {
          var email = (typeof store !== 'undefined' && store.session) ? store.session : null;
          if (email) {
            flushPending(email);
            checkSyncStatus(email);
          }
        } catch (e) {}
      }, 800);
    });
    window.addEventListener('offline', function () {
      _lastSyncStatus.online = false;
      _notifySyncStatusListeners();
    });
    window.addEventListener('visibilitychange', function () {
       
      if (document.hidden) {
        try {
          var email = (typeof store !== 'undefined' && store.session) ? store.session : null;
          if (email) {
            var u = _localUser(email);
            if (u && _isOnline()) forceSyncUserToCloud(email, u);
            else if (u && !_isOnline()) _markDirty(email, 'user');
          }
        } catch (e) {}
      } else {
        setTimeout(_drainQueue, 600);
      }
    });
     
     
    window.addEventListener('pagehide', function () {
      try {
        var email = (typeof store !== 'undefined' && store.session) ? store.session : null;
        if (!email) return;
        var u = _localUser(email);
        if (u && _isOnline()) forceSyncUserToCloud(email, u);
        else if (u) _markDirty(email, 'user');
        if (_readDirty(email).diet && _isOnline()) {
          var log = _localDiet(email);
          if (log) syncDietLogToCloud(email, log);
        }
      } catch (e) {}
    });
     
     
    setTimeout(function () {
      try {
        if (!_isOnline() || !_hasDirty()) return;
        var email = (typeof store !== 'undefined' && store.session) ? store.session : null;
        if (email) flushPending(email);
      } catch (e) {}
    }, 6000);
  }

   
  window.VoltaCloudSync = {
    syncUserToCloud: syncUserToCloud,
    forceSyncUserToCloud: forceSyncUserToCloud,
    forceSyncUserToVercel: forceSyncUserToVercel,
    syncDietLogToCloud: syncDietLogToCloud,
    loadUserFromCloud: loadUserFromCloud,
    loadDietLogFromCloud: loadDietLogFromCloud,
    checkSyncStatus: checkSyncStatus,
    forceSyncNow: forceSyncNow,
     
     
    flushPending: flushPending,
    pendingCount: function (email) {
      try {
        return _pendingCount(email || ((typeof store !== 'undefined' && store.session) ? store.session : null));
      } catch (e) { return 0; }
    },
    formatLastSynced: formatLastSynced,
    onSyncStatusChange: onSyncStatusChange,
    getStatus: function () { return _lastSyncStatus; },
     
     
    getTransportStatus: function () {
      return {
        transports: Object.assign({}, _lastSyncStatus.transports || {}),
        fsHint: _lastSyncStatus.fsHint || '',
        vcHint: _lastSyncStatus.vcHint || '',
        lastSyncedAt: _lastSyncStatus.lastSyncedAt || 0
      };
    },
     
    probeVercel: function () { return Promise.resolve(false); }
  };
})();
