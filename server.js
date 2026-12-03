const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const root = __dirname;
const routes = {
  '/api/health': './api/health.js',
  '/api/ai/chat': './api/ai/chat.js',
  '/api/ai/weekly-report': './api/ai/weekly-report.js',
  '/api/sync-user': './api/sync-user.js',
  '/api/sync-diet': './api/sync-diet.js',
  '/api/premium/checkout': './api/premium/checkout.js',
  '/api/premium/status': './api/premium/status.js',
  '/api/premium/webhook': './api/premium/webhook.js',
  '/api/premium/webhook_json': './api/premium/webhook_json.js',
  '/api/spotify/config': './api/spotify/config.js',
  '/api/spotify/playlist-tracks': './api/spotify/playlist-tracks.js',
  '/api/youtube/resolve': './api/youtube/resolve.js',
  '/api/youtube/stream': './api/youtube/stream.js'
};
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
function send(res, status, body, type = 'text/plain; charset=utf-8') { res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); }
function parseBody(req) { return new Promise(resolve => { let raw = ''; req.on('data', chunk => { raw += chunk; if (raw.length > 1024 * 1024) req.destroy(); }); req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve(null); } }); }); }
async function api(req, res, route) {
  res.req = req;
  if (req.method === 'POST') req.body = await parseBody(req);
  try { await require(path.join(root, route))(req, res); } catch (error) { console.error(error); if (!res.headersSent) send(res, 500, JSON.stringify({ ok: false, error: 'server_error' }), 'application/json; charset=utf-8'); }
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/healthz') return send(res, 200, 'ok\n');
  if (routes[url.pathname]) return api(req, res, routes[url.pathname]);
  let rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const file = path.resolve(root, '.' + rel);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, 'Not found\n');
  const ext = path.extname(file).toLowerCase();
  send(res, 200, fs.readFileSync(file), mime[ext] || 'application/octet-stream');
});
const port = Number(process.env.PORT || 3000);
server.listen(port, '0.0.0.0', () => console.log(`Volta preview listening on ${port}`));
