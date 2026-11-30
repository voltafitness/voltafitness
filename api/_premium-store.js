 
 






























const crypto = require('crypto');

const KV_MS = 6000;       

function kvConfig() {
  return {
    url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '',
    token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || ''
  };
}
function hasKv() { const config = kvConfig(); return !!(config.url && config.token); }
function storageMode() { return hasKv() ? 'kv' : 'unconfigured'; }

 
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
  if (!config.url || !config.token) throw StorageDownError('Vercel KV is not configured');
  const r = await fetchT(config.url + '/get/' + encodeURIComponent(key), {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + config.token }
  }, KV_MS);
  if (r.status === 404) return null;
  if (!r.ok) throw StorageDownError('Vercel KV read failed (HTTP ' + r.status + ')');
  const j = await r.json().catch(function () { throw StorageDownError('Vercel KV returned an unreadable response'); });
  if (!j || !Object.prototype.hasOwnProperty.call(j, 'result')) throw StorageDownError('Vercel KV returned an invalid response');
  return (j && typeof j.result === 'string') ? j.result : null;
}

async function kvSetRaw(key, value) {
  const config = kvConfig();
  if (!config.url || !config.token) throw StorageDownError('Vercel KV is not configured');
  const r = await fetchT(config.url + '/set/' + encodeURIComponent(key), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'text/plain' },
    body: value
  }, KV_MS);
  return r.ok;
}

 
 




function validKey(k) {
  return typeof k === 'string' && /^volta-[ps]-v1-[a-z0-9]{6,64}$/.test(k);
}

function validSyncKey(k) {
  return typeof k === 'string' && /^volta-[ud]-v(?:1|2)-[a-z0-9]{6,64}$/.test(k);
}

 
 
 
async function readStoredDoc(key) {
  if (!hasKv()) throw StorageDownError('Vercel KV is not configured');
  const raw = await kvGetRaw(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw StorageDownError('Stored Vercel KV record is invalid');
    return { data: parsed, storage: 'kv' };
  } catch (e) {
    if (isStorageDown(e)) throw e;
    throw StorageDownError('Stored Vercel KV record is unreadable');
  }
}

async function readDoc(key) {
  if (!validKey(key)) return null;
  return readStoredDoc(key);
}

async function readSyncDoc(key) {
  if (!validSyncKey(key)) return null;
  return readStoredDoc(key);
}

 
 
async function writeStoredDoc(key, obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, error: 'data must be an object' };
  if (!hasKv()) return { ok: false, error: 'Vercel KV is not configured' };
  let raw;
  try {
    raw = JSON.stringify(obj);
  } catch (e) { return { ok: false, error: 'data not serializable' }; }
  if (raw.length > 1000000) return { ok: false, error: 'payload too large' };

  try {
    const saved = await kvSetRaw(key, raw);
    return saved ? { ok: true, storage: 'kv' } : { ok: false, error: 'Vercel KV write failed' };
  } catch (e) { return { ok: false, error: 'Vercel KV unavailable' }; }
}

async function writeDoc(key, obj) {
  if (!validKey(key)) return { ok: false, error: 'invalid key' };
  return writeStoredDoc(key, obj);
}

async function writeSyncDoc(key, obj) {
  if (!validSyncKey(key)) return { ok: false, error: 'invalid key' };
  return writeStoredDoc(key, obj);
}

 
function normalizeEmail(email) {
  return String(email == null ? '' : email).trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email || ''));
}

 




function hashEmail(email) {
  const normalized = normalizeEmail(email);
  return crypto.createHash('sha256').update('volta_user:' + normalized, 'utf8').digest('hex').slice(0, 32);
}

 
function emailHashFrom(value) {
  const s = String(value == null ? '' : value);
  if (s.indexOf('@') !== -1) return hashEmail(s);
  return normalizeEmail(s);
}

function subKeyFor(emailHashed) {
  const hash = emailHashFrom(emailHashed);
  return hash ? 'volta-p-v1-' + hash : '';
}
function sessionsKeyFor(emailHashed) {
  const hash = emailHashFrom(emailHashed);
  return hash ? 'volta-s-v1-' + hash : '';
}

 
 





function addPeriod(plan, from) {
  let base = from;
  if (!(base instanceof Date)) base = new Date(base || Date.now());
  if (isNaN(base.getTime())) base = new Date();
  const y = base.getUTCFullYear();
  const m = base.getUTCMonth();
  const d = base.getUTCDate();
  let ny = y;
  let nm = m;
  if (plan === 'yearly') { ny += 1; } else { nm += 1; }
  const daysInTarget = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  const nd = Math.min(d, daysInTarget);
  return new Date(Date.UTC(ny, nm, nd, base.getUTCHours(), base.getUTCMinutes(), base.getUTCSeconds(), base.getUTCMilliseconds())).toISOString();
}

 
function toIso(v, fallback) {
  if (v instanceof Date) return isNaN(v.getTime()) ? fallback : v.toISOString();
  const d = new Date(v);
  return isNaN(d.getTime()) ? fallback : d.toISOString();
}

 







function subToJson(sub) {
  const now = Date.now();
  const end = sub && sub.periodEnd ? new Date(sub.periodEnd).getTime() : 0;
  const msLeft = Number.isFinite(end) ? Math.max(0, end - now) : 0;
  const active = Number.isFinite(end) && end > now && sub.status !== 'canceled';
  return {
    email: (sub && sub.email) || '',
    premium: !!active,
    plan: (sub && sub.plan) || 'monthly',
    status: (sub && sub.status) || 'active',
    currency: (sub && sub.currency) || 'USD',
    amount: (sub && typeof sub.amount === 'number') ? sub.amount : 499,
    country: (sub && sub.country) || '',
    provider: (sub && sub.provider) || 'fawaterak',
    periodStart: toIso(sub && sub.periodStart, toIso(now, '')),
    periodEnd: toIso(sub && sub.periodEnd, toIso(now, '')),
    cancelAtPeriodEnd: !!(sub && sub.cancelAtPeriodEnd === true),
    canceledAt: (sub && sub.canceledAt) ? toIso(sub.canceledAt, null) : null,
    daysLeft: Math.ceil(msLeft / 86400000),
    msLeft: msLeft,
  };
}

 




async function readSub(emailHashed) {
  const key = subKeyFor(emailHashed);
  if (!key) return null;
  const doc = await readDoc(key);
  if (!doc || !doc.data || typeof doc.data !== 'object') return null;
  return doc.data;
}

 




async function writeSub(emailHashed, sub) {
  const key = subKeyFor(emailHashed);
  if (!key) return { ok: false, error: 'invalid email hash' };
  if (!sub || typeof sub !== 'object') return { ok: false, error: 'subscription must be an object' };
  const nowIso = new Date().toISOString();
  if (!sub.createdAt) sub.createdAt = nowIso;
  sub.updatedAt = nowIso;
  return writeDoc(key, sub);
}

module.exports = {
  hasKv, storageMode, StorageDownError, isStorageDown,
  validKey, readDoc, writeDoc, validSyncKey, readSyncDoc, writeSyncDoc,
  normalizeEmail, isValidEmail, hashEmail, emailHashFrom,
  subKeyFor, sessionsKeyFor,
  addPeriod, subToJson, readSub, writeSub,
};
