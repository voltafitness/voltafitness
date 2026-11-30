 












const store = require('./_store.js');

module.exports = async (req, res) => {
  if (store.preflight(req, res)) return;
   
  if (req.method === 'GET') {
    const url = new URL(req.url, 'http://x');
    const key = url.searchParams.get('key') || '';
    if (!store.validKey(key)) {
      return store.sendJson(res, 400, { ok: false, error: 'bad key' });
    }
    var auth = await store.authorize(req, key, 'diet');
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
    if (!doc) return store.sendJson(res, 200, { ok: true, found: false, log: [] });
    const d = doc.data;
    const log = (d && Array.isArray(d.log)) ? d.log : [];
    return store.sendJson(res, 200, {
      ok: true, found: true, log: log,
      updatedAt: d.updatedAt || 0, storage: doc.storage
    });
  }

   
  if (req.method === 'POST') {
    const body = store.getBody(req);
    if (!body) return store.sendJson(res, 400, { ok: false, error: 'JSON body required' });
    const key = body.key || '';
    const payload = body.data && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : body;
    const log = payload.log;
    if (!store.validKey(key)) {
      return store.sendJson(res, 400, { ok: false, error: 'bad key' });
    }
    var auth = await store.authorize(req, key, 'diet');
    if (auth.error) return store.sendJson(res, auth.status, { ok: false, error: auth.error });
    if (!Array.isArray(log)) {
      return store.sendJson(res, 400, { ok: false, error: 'log must be an array' });
    }
    const r = await store.writeDoc(key, { log: log.slice(-250), updatedAt: Date.now() });
    if (!r.ok) return store.sendJson(res, 502, { ok: false, error: r.error || 'storage unavailable' });
    return store.sendJson(res, 200, { ok: true, storage: r.storage });
  }

  return store.sendJson(res, 405, { ok: false, error: 'GET or POST only' });
};

 
module.exports.maxDuration = 30;
