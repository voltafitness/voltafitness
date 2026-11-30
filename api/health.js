 









const store = require('./_store.js');

module.exports = async (req, res) => {
  if (store.preflight(req, res)) return;
  if (req.method !== 'GET') {
    return store.sendJson(res, 405, { ok: false, error: 'GET only' });
  }
  const secureSync = store.hasKv() && store.storageMode() === 'kv';
  store.sendJson(res, 200, {
    ok: true,
    storage: store.storageMode(),
    kv: store.hasKv(),
    auth: 'firebase-id-token',
    secureSync: secureSync,
    time: new Date().toISOString(),
    version: 'volta-api-2'
  });
};
