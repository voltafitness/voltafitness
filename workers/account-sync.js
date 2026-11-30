const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MAX_BODY = 1024 * 1024;
let keyCache = { at: 0, keys: null };

function json(body, status = 200, origin = '') {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': origin || 'null',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'Authorization, Content-Type',
      'vary': 'Origin'
    }
  });
}
function allowedOrigin(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.APP_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
  return allowed.includes(origin) ? origin : '';
}
function b64url(value) {
  const pad = '='.repeat((4 - value.length % 4) % 4);
  const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/') + pad);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
function decodePart(value) {
  return JSON.parse(new TextDecoder().decode(b64url(value)));
}
async function jwks() {
  if (keyCache.keys && Date.now() - keyCache.at < 3600000) return keyCache.keys;
  const response = await fetch(JWKS_URL, { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!response.ok) throw new Error('jwks_unavailable');
  const payload = await response.json();
  keyCache = { at: Date.now(), keys: payload.keys || [] };
  return keyCache.keys;
}
async function authenticate(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) throw new Error('auth_required');
  const token = auth.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('invalid_token');
  const header = decodePart(parts[0]);
  const claims = decodePart(parts[1]);
  const now = Math.floor(Date.now() / 1000);
  const projectId = String(env.FIREBASE_PROJECT_ID || '');
  if (!projectId || header.alg !== 'RS256' || !header.kid || !claims.sub || claims.exp <= now || claims.iss !== `https://securetoken.google.com/${projectId}` || claims.aud !== projectId) throw new Error('invalid_token');
  const jwk = (await jwks()).find(key => key.kid === header.kid);
  if (!jwk) throw new Error('unknown_key');
  const cryptoKey = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, b64url(parts[2]), signed);
  if (!valid) throw new Error('invalid_token');
  return String(claims.sub);
}
async function readJson(request) {
  const length = Number(request.headers.get('content-length') || 0);
  if (length > MAX_BODY) throw new Error('payload_too_large');
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Error('payload_too_large');
  return JSON.parse(text || '{}');
}
export default {
  async fetch(request, env) {
    const origin = allowedOrigin(request, env);
    if (request.method === 'OPTIONS') return origin ? json({}, 204, origin) : new Response(null, { status: 403 });
    if (!origin) return json({ ok: false, error: 'origin_not_allowed' }, 403);
    if (!['GET', 'POST'].includes(request.method)) return json({ ok: false, error: 'method_not_allowed' }, 405, origin);
    if (!env.VOLTA_ACCOUNT_SYNC) return json({ ok: false, error: 'storage_not_configured' }, 503, origin);
    let uid;
    try { uid = await authenticate(request, env); } catch (error) { return json({ ok: false, error: error.message === 'auth_required' ? 'auth_required' : 'invalid_token' }, 401, origin); }
    const isDiet = new URL(request.url).pathname.endsWith('/sync-diet');
    const key = `volta:${isDiet ? 'diet' : 'user'}:${uid}`;
    try {
      if (request.method === 'GET') {
        const raw = await env.VOLTA_ACCOUNT_SYNC.get(key);
        if (!raw) return json({ ok: true, found: false }, 200, origin);
        const data = JSON.parse(raw);
        return isDiet ? json({ ok: true, found: true, log: Array.isArray(data.log) ? data.log : [], updatedAt: data.updatedAt || 0 }, 200, origin) : json({ ok: true, found: true, data }, 200, origin);
      }
      const body = await readJson(request);
      if (isDiet && (!body.data || !Array.isArray(body.data.log))) return json({ ok: false, error: 'invalid_diet_payload' }, 400, origin);
      if (!isDiet && (!body.data || typeof body.data !== 'object' || Array.isArray(body.data))) return json({ ok: false, error: 'invalid_user_payload' }, 400, origin);
      const data = isDiet ? { log: body.data.log.slice(-250), updatedAt: Date.now() } : { ...body.data, updatedAt: Date.now() };
      await env.VOLTA_ACCOUNT_SYNC.put(key, JSON.stringify(data));
      return json({ ok: true, storage: 'cloudflare-kv' }, 200, origin);
    } catch (error) {
      return json({ ok: false, error: error.message === 'payload_too_large' ? error.message : 'storage_error' }, error.message === 'payload_too_large' ? 413 : 502, origin);
    }
  }
};
