 









































const crypto = require('crypto');
const durableStore = require('./_premium-store.js');
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'volta-692ae';
const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const MAX_REQUEST_BYTES = 900000;
const MAX_DOC_BYTES = 900000;
let certCache = { expires: 0, data: null };

function b64json(part) { try { return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')); } catch (e) { return null; } }
function constantTime(a,b) { try { const x=Buffer.from(String(a)); const y=Buffer.from(String(b)); return x.length===y.length && crypto.timingSafeEqual(x,y); } catch (e) { return false; } }
function uidHash(uid) { return crypto.createHash('sha256').update('volta_uid:' + String(uid || '')).digest('hex').slice(0,40); }
function legacyAccountHash(email) { return crypto.createHash('sha256').update('volta_user:' + String(email || '').trim().toLowerCase()).digest('hex').slice(0,40); }
async function firebaseCerts() {
  if (certCache.data && certCache.expires > Date.now()) return certCache.data;
  const r = await fetchT(CERTS_URL, { cache: 'no-store' }, 5000);
  if (!r.ok) throw new Error('Firebase certificate service unavailable');
  const data = await r.json();
  certCache = { data: data, expires: Date.now() + 3600000 };
  return data;
}
async function verifyBearer(req) {
  const h = req && req.headers || {};
  const auth = h.authorization || h.Authorization || '';
  const token = /^Bearer\s+(.+)$/i.exec(String(auth));
  if (!token) return null;
  const parts = token[1].split('.');
  if (parts.length !== 3) return null;
  const header = b64json(parts[0]), payload = b64json(parts[1]);
  if (!header || !payload || header.alg !== 'RS256' || !payload.sub) return null;
  const now = Math.floor(Date.now()/1000);
  if (payload.aud !== FIREBASE_PROJECT_ID || payload.iss !== 'https://securetoken.google.com/' + FIREBASE_PROJECT_ID || !payload.exp || payload.exp <= now || (payload.iat && payload.iat > now + 60)) return null;
  const certs = await firebaseCerts();
  const cert = certs[header.kid];
  if (!cert) return null;
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(parts[0] + '.' + parts[1]); verifier.end();
  if (!verifier.verify(cert, Buffer.from(parts[2], 'base64url'))) return null;
  return payload;
}
function allowedOrigin(origin) {
  const value = String(origin || '');
  if (!value) return true;
  if (value === 'null') return process.env.SYNC_ALLOW_FILE_ORIGIN === 'true';
  // Automatically allow Firebase Hosting domains
  if (/^https:\/\/([a-zA-Z0-9-]+\.)*web\.app$/i.test(value)) return true;
  if (/^https:\/\/([a-zA-Z0-9-]+\.)*firebaseapp\.com$/i.test(value)) return true;
  // Allow Vercel preview & production domains
  if (/^https:\/\/([a-zA-Z0-9-]+\.)*vercel\.app$/i.test(value)) return true;
  // Allow local development
  if (/^https?:\/\/localhost(:\d+)?$/i.test(value)) return true;
  if (/^https?:\/\/127\.0\.0\.1(:\d+)?$/i.test(value)) return true;

  const configured = String(process.env.SYNC_ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
  const vercel = process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL : '';
  const allowed = configured.concat([process.env.VOLTA_PUBLIC_ORIGIN || '', process.env.VOLTA_PUBLIC_URL || '', vercel, 'https://voltaapp-bepmbwpe.manus.space']).filter(Boolean);
  return allowed.length === 0 || allowed.indexOf(value) !== -1;
}
async function authorize(req, key, kind) {
  const origin = req && req.headers && (req.headers.origin || req.headers.Origin);
  if (origin && !allowedOrigin(origin)) return { error: 'origin_not_allowed', status: 403 };
  let user; try { user = await verifyBearer(req); } catch (e) { return { error: 'auth_unavailable', status: 503 }; }
  if (!user) return { error: 'authentication_required', status: 401 };
  const prefix = kind === 'diet' ? 'volta-d-' : 'volta-u-';
  const expected = [prefix + 'v2-' + uidHash(user.sub)];
  if (user.email) expected.push(prefix + 'v1-' + legacyAccountHash(user.email));
  if (!expected.some(function (candidate) { return constantTime(key, candidate); })) return { error: 'account_mismatch', status: 403 };
  return { user: user };
}

const KV_MS = 6000;       

function kvConfig() {
  return {
    url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '',
    token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || ''
  };
}
function hasKv() { const config = kvConfig(); return !!(config.url && config.token); }
function storageMode() { return durableStore.storageMode(); }

 
async function fetchT(url, opts, ms) {
  let ctrl = null;
  try { ctrl = new AbortController(); } catch (e) { ctrl = null; }
  const o = Object.assign({}, opts || {});
  let timer = null;
  if (ctrl) {
    o.signal = ctrl.signal;
    timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, ms);
  }
  try {
    return await fetch(url, o);
  } finally {
    if (ctrl && timer) clearTimeout(timer);
  }
}

 
const CORS_HEADERS = {
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '600'
};

function requestOrigin(req) { return req && req.headers && (req.headers.origin || req.headers.Origin) || ''; }
function sendJson(res, status, obj, request) {
  res.statusCode = status;
  const req = request || res.req || null;
  const origin = requestOrigin(req);
  const headers = Object.assign({}, CORS_HEADERS);
  if (origin && allowedOrigin(origin)) headers['Access-Control-Allow-Origin'] = origin;
  headers['Vary'] = 'Origin';
  for (const k in headers) res.setHeader(k, headers[k]);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

function preflight(req, res) {
  if (req.method !== 'OPTIONS') return false;
  const origin = requestOrigin(req);
  if (!origin || !allowedOrigin(origin)) {
    sendJson(res, 403, { ok: false, error: 'origin_not_allowed' }, req);
    return true;
  }
  res.statusCode = 204;
  const headers = Object.assign({}, CORS_HEADERS);
  headers['Access-Control-Allow-Origin'] = origin;
  headers['Vary'] = 'Origin';
  for (const k in headers) res.setHeader(k, headers[k]);
  res.end();
  return true;
}

 
function getBody(req) {
  let b = req.body;
  if (typeof b === 'string') {
    if (Buffer.byteLength(b, 'utf8') > MAX_REQUEST_BYTES) return null;
    try { b = JSON.parse(b); } catch (e) { return null; }
  }
  if (b && typeof b === 'object') {
    try { if (Buffer.byteLength(JSON.stringify(b), 'utf8') > MAX_REQUEST_BYTES) return null; } catch (e) { return null; }
  }
  return (b && typeof b === 'object') ? b : null;
}

 
function validKey(k) {
  return typeof k === 'string' && /^volta-[ud]-v(?:1|2)-[a-z0-9]{6,64}$/.test(k);
}

 
function StorageDownError(message) {
  const e = new Error(message || 'storage unreachable');
  e.name = 'StorageDownError';
  return e;
}
function isStorageDown(err) {
  return !!(err && err.name === 'StorageDownError');
}

 
async function kvGetRaw(key) {
  const config = kvConfig();
  if (!config.url || !config.token) throw StorageDownError('private KV is not configured');
  const r = await fetchT(config.url + '/get/' + encodeURIComponent(key), {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + config.token }
  }, KV_MS);
  if (!r.ok) return null;
  const j = await r.json().catch(function () { return null; });
  return (j && typeof j.result === 'string') ? j.result : null;
}

async function kvSetRaw(key, value) {
  const config = kvConfig();
  if (!config.url || !config.token) throw StorageDownError('private KV is not configured');
  const r = await fetchT(config.url + '/set/' + encodeURIComponent(key), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'text/plain' },
    body: value
  }, KV_MS);
  return r.ok;
}

 
 




async function readDoc(key) {
  if (!validKey(key)) return null;
  return durableStore.readSyncDoc(key);
}

 
 
async function writeDoc(key, obj) {
  if (!validKey(key)) return { ok: false, error: 'invalid key' };
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, error: 'data must be an object' };
  let raw;
  try {
    raw = JSON.stringify(obj);
  } catch (e) { return { ok: false, error: 'data not serializable' }; }
  if (Buffer.byteLength(raw, 'utf8') > MAX_DOC_BYTES) return { ok: false, error: 'payload too large' };

  return durableStore.writeSyncDoc(key, obj);
}

module.exports = {
  hasKv, storageMode, sendJson, preflight, getBody, validKey, authorize,
  readDoc, writeDoc, CORS_HEADERS, StorageDownError, isStorageDown
};
