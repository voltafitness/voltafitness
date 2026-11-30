'use strict';
const store = require('../_store.js');
module.exports = async (req, res) => {
  if (store.preflight(req, res)) return;
  if (req.method !== 'POST') return store.sendJson(res, 405, { ok: false, error: 'POST only' });
  return store.sendJson(res, 410, { ok: false, error: 'Fawaterak plans are one-time purchases; there is no automatic renewal to cancel.' });
};
module.exports.maxDuration = 30;
