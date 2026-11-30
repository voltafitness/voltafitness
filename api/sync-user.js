 

















const store = require('./_store.js');

module.exports = async (req, res) => {
  if (store.preflight(req, res)) return;
   
  if (req.method === 'GET') {
    const url = new URL(req.url, 'http://x');
    const key = url.searchParams.get('key') || '';
    if (!store.validKey(key)) {
      return store.sendJson(res, 400, { ok: false, error: 'bad key' });
    }
    var auth = await store.authorize(req, key, 'user');
    if (auth.error) return store.sendJson(res, auth.status, { ok: false, error: auth.error });
    let doc;
    try {
      doc = await store.readDoc(key);
    } catch (err) {
      if (store.isStorageDown(err)) {
        return store.sendJson(res, 502, { ok: false, error: 'storage unavailable' });
      }
      throw err;
    }
    if (!doc) return store.sendJson(res, 200, { ok: true, found: false });
    return store.sendJson(res, 200, { ok: true, found: true, data: doc.data, storage: doc.storage });
  }

   
  if (req.method === 'POST') {
    const body = store.getBody(req);
    if (!body) return store.sendJson(res, 400, { ok: false, error: 'JSON body required' });
    const key = body.key || '';
    const data = body.data;
    if (!store.validKey(key)) {
      return store.sendJson(res, 400, { ok: false, error: 'bad key' });
    }
    var auth = await store.authorize(req, key, 'user');
    if (auth.error) return store.sendJson(res, auth.status, { ok: false, error: auth.error });
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return store.sendJson(res, 400, { ok: false, error: 'data must be an object' });
    }
    const r = await store.writeDoc(key, data);
    if (!r.ok) return store.sendJson(res, 502, { ok: false, error: r.error || 'storage unavailable' });
    return store.sendJson(res, 200, { ok: true, storage: r.storage });
  }

  return store.sendJson(res, 405, { ok: false, error: 'GET or POST only' });
};

 
module.exports.maxDuration = 30;
