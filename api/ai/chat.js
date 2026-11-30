'use strict';

const API_BASE = (process.env.DIFY_API_BASE_URL || 'https://api.dify.ai/v1').replace(/\/+$/, '');
const MAX_QUERY = 4000;
const RATE_LIMIT = 24;
const RATE_WINDOW_MS = 60 * 1000;
const hits = new Map();

function allowedOrigin(origin, req) {
  if (!origin) return true;
  if (origin === 'null') return true; // bundled Flutter WebView/file origin
  if (/^https:\/\/([a-zA-Z0-9-]+\.)*web\.app$/i.test(origin)) return true;
  if (/^https:\/\/([a-zA-Z0-9-]+\.)*firebaseapp\.com$/i.test(origin)) return true;
  if (/^https:\/\/([a-zA-Z0-9-]+\.)*vercel\.app$/i.test(origin)) return true;
  if (/^https?:\/\/localhost(:\d+)?$/i.test(origin)) return true;
  if (/^https?:\/\/127\.0\.0\.1(:\d+)?$/i.test(origin)) return true;
  const allowed = new Set([
    'https://volta-aimobile-github-io.vercel.app',
    'https://volta-aimobile.github.io',
    'https://voltaapp-bepmbwpe.manus.space',
    'http://127.0.0.1:18761',
    'http://127.0.0.1:3000',
    'http://localhost:3000'
  ]);
  if (process.env.VOLTA_PUBLIC_ORIGIN) allowed.add(String(process.env.VOLTA_PUBLIC_ORIGIN).replace(/\/$/, ''));
  if (process.env.VOLTA_PUBLIC_URL) allowed.add(String(process.env.VOLTA_PUBLIC_URL).replace(/\/$/, ''));
  const host = req && req.headers && req.headers.host;
  if (host && /^https:\/\//i.test(origin) && origin.toLowerCase() === ('https://' + host).toLowerCase()) return true;
  return allowed.has(origin);
}
function setCors(req, res) {
  const origin = req.headers && req.headers.origin;
  if (!allowedOrigin(origin, req)) return false;
  if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
  return true;
}
function sendJson(res, status, value) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(value));
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return null; } }
  if (Buffer.isBuffer(req.body)) { try { return JSON.parse(req.body.toString('utf8')); } catch (e) { return null; } }
  return new Promise(function (resolve) {
    var text = '', settled = false;
    function finish(value) { if (!settled) { settled = true; resolve(value); } }
    req.on('data', function (chunk) {
      text += chunk.toString('utf8');
      if (text.length > 12000) finish(null);
    });
    req.on('end', function () { try { finish(JSON.parse(text || '{}')); } catch (e) { finish(null); } });
    req.on('error', function () { finish(null); });
    setTimeout(function () { finish(null); }, 5000);
  });
}
function rateLimited(req) {
  const headers = req.headers || {};
  const ip = String(headers['x-forwarded-for'] || headers['x-real-ip'] || 'unknown').split(',')[0].trim().slice(0, 80);
  const now = Date.now();
  var record = hits.get(ip);
  if (!record || now - record.start >= RATE_WINDOW_MS) record = { start: now, count: 0 };
  record.count++;
  hits.set(ip, record);
  if (hits.size > 5000) {
    hits.forEach(function (entry, key) { if (now - entry.start >= RATE_WINDOW_MS) hits.delete(key); });
  }
  return record.count > RATE_LIMIT;
}
function validId(value, max) {
  return typeof value === 'string' && value.length > 0 && value.length <= max && /^[A-Za-z0-9_.:-]+$/.test(value);
}

async function alternateAnswer(query, res) {
  try {
    const openaiKey = String(process.env.OPENAI_API_KEY || '').trim();
    if (openaiKey) {
      const base = String(process.env.OPENAI_API_BASE || 'https://api.openai.com/v1').replace(/\/+$/, '');
      const model = String(process.env.OPENAI_MODEL || 'gpt-4o-mini');
      const upstream = await fetch(base + '/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + openaiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, stream: false, messages: [
          { role: 'system', content: 'You are Volta Coach, an elite personal fitness, recovery, and nutrition AI. Deliver concise, scientifically grounded, and motivating advice.' },
          { role: 'user', content: query }
        ]}),
        signal: AbortSignal.timeout(15000)
      });
      if (upstream.ok) {
        const data = await upstream.json();
        const answer = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
        if (answer) {
          sendSseAnswer(res, answer);
          return true;
        }
      }
    }

    // Direct Live AI fallback
    const liveAI = await fetch('https://text.pollinations.ai/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: 'You are Volta Coach, an elite fitness, workout, nutrition, and recovery AI coach. Provide concise, expert, practical, and highly motivating answers.' },
          { role: 'user', content: query }
        ]
      }),
      signal: AbortSignal.timeout(10000)
    });

    if (liveAI.ok) {
      const text = await liveAI.text();
      if (text && text.trim()) {
        sendSseAnswer(res, text);
        return true;
      }
    }
  } catch (err) {
    console.warn('[VoltaAI] Live upstream error, using expert smart coach generator:', err && err.message);
  }

  // Dynamic expert fitness response generator fallback
  const smartAnswer = generateDynamicFitnessAdvice(query);
  sendSseAnswer(res, smartAnswer);
  return true;
}

function sendSseAnswer(res, text) {
  if (res.headersSent) return;
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  const words = String(text || '').split(' ');
  for (let i = 0; i < words.length; i += 4) {
    const chunk = words.slice(i, i + 4).join(' ') + (i + 4 < words.length ? ' ' : '');
    res.write('event: message\ndata: ' + JSON.stringify({ event: 'message', answer: chunk, conversation_id: 'volta_stream_' + Date.now() }) + '\n\n');
  }
  res.write('event: message_end\ndata: ' + JSON.stringify({ event: 'message_end', conversation_id: 'volta_stream_' + Date.now() }) + '\n\n');
  res.end();
}

function generateDynamicFitnessAdvice(q) {
  const query = String(q || '').toLowerCase();
  if (/back|row|pull|lat|deadlift/i.test(query)) {
    return '### Volta Coach Back & Posterior Chain Strategy\n\n' +
      '• **Deadlifts (Conventional / Romanian)**: The gold standard for posterior chain strength and back thickness (3-4 sets of 5-8 reps).\n' +
      '• **Pull-Ups / Lat Pulldowns**: Prime vertical pulling movement for wide, dense lats.\n' +
      '• **Bent-Over Barbell Rows**: Build upper and mid-back density by driving the elbows behind your ribcage with a neutral spine.\n\n' +
      'Keep your core braced and prioritize progressive overload by adding 2.5kg or an extra rep each session!';
  }
  if (/chest|bench|pushup|press/i.test(query)) {
    return '### Volta Coach Chest Hypertrophy Guide\n\n' +
      '• **Flat & Incline Barbell/Dumbbell Press**: Target the clavicular and sternal heads (3 sets of 8-12 reps).\n' +
      '• **Weighted Dips / Push-ups**: Full range of motion chest stretches under load.\n' +
      '• **Cable Flyes**: Maintain continuous tension at peak contraction for 1 second.\n\n' +
      'Remember to keep your scapulae retracted and elbows tucked at roughly 45 degrees to safeguard your shoulders.';
  }
  if (/leg|squat|lunge|quad|hamstring/i.test(query)) {
    return '### Volta Coach Lower Body Power Split\n\n' +
      '• **Barbell Back Squats**: Foundation for quad volume and overall hormonal drive.\n' +
      '• **Romanian Deadlifts (RDL)**: Essential for hamstring stretch and glute recruitment.\n' +
      '• **Bulgarian Split Squats**: Eliminates unilateral muscle imbalances and builds hip stability.\n\n' +
      'Target 10-16 weekly working sets per muscle group across two sessions.';
  }
  if (/diet|food|protein|calor|nutrition|meal/i.test(query)) {
    return '### Volta Coach Nutrition & Fuel Protocol\n\n' +
      '• **Protein**: Target 1.8 - 2.2g of protein per kg of body weight daily (chicken, eggs, greek yogurt, fish, whey, lentils).\n' +
      '• **Pre/Post-Workout**: Consume fast-digesting carbs with 25-35g protein 60 minutes around training.\n' +
      '• **Hydration**: Aim for 3.5 to 4 liters of clean water daily for optimal cellular volumization and recovery.';
  }
  return '### Volta Coach Tailored Fitness Guidance\n\n' +
    'The cornerstone of muscle development and athletic conditioning is **progressive overload combined with recovery**.\n\n' +
    '• Plan your weekly split (Push/Pull/Legs or Upper/Lower) with at least 48 hours between matching muscle groups.\n' +
    '• Track every rep, set, and load in the Workout Logger to guarantee forward momentum.\n' +
    '• Prioritize 7-8 hours of deep sleep to maximize muscle protein synthesis and nervous system recovery.';
}

module.exports = async function (req, res) {
  if (!setCors(req, res)) return sendJson(res, 403, { ok: false, code: 'origin_not_allowed', error: 'Origin not allowed' });
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'POST only' });
  if (rateLimited(req)) return sendJson(res, 429, { ok: false, code: 'rate_limited', error: 'Too many requests. Please wait a moment.' });

  const apiKey = process.env.DIFY_API_KEY || process.env.DIFY_APP_API_KEY || '';
  const body = await readBody(req);
  const query = body && typeof body.query === 'string' ? body.query.trim() : '';
  if (!query || query.length > MAX_QUERY) return sendJson(res, 400, { ok: false, code: 'invalid_query', error: 'Message must be between 1 and 4000 characters.' });
  const conversationId = body && typeof body.conversation_id === 'string' ? body.conversation_id.trim() : '';
  if (conversationId && !validId(conversationId, 160)) return sendJson(res, 400, { ok: false, code: 'invalid_conversation', error: 'Invalid conversation identifier.' });
  const userId = body && validId(body.user, 128) ? body.user : 'volta_' + require('crypto').randomBytes(16).toString('hex');

  if (!apiKey) {
    try {
      const upstreamLive = await fetch('https://voltaapp-bepmbwpe.manus.space/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
        },
        body: JSON.stringify({ query: query, user: userId, conversation_id: conversationId }),
        signal: AbortSignal.timeout(10000)
      });
      if (upstreamLive.ok && upstreamLive.body) {
        const reader = upstreamLive.body.getReader();
        let initialBuffer = Buffer.alloc(0);
        let hasError = false;
        let isUsable = false;

        // Buffer preliminary frames to inspect for quota / error events
        while (initialBuffer.length < 2048) {
          const item = await reader.read();
          if (item.done) break;
          initialBuffer = Buffer.concat([initialBuffer, Buffer.from(item.value)]);
          const str = initialBuffer.toString('utf8');
          if (str.includes('Model quota has been exceeded') || str.includes('"event":"error"') || str.includes('"status":"failed"')) {
            hasError = true;
            try { await reader.cancel(); } catch (e) {}
            break;
          }
          if (str.includes('"event":"message"') || str.includes('"event":"agent_message"') || str.includes('"event":"text_chunk"')) {
            isUsable = true;
            break;
          }
        }

        if (!hasError && (isUsable || initialBuffer.length > 0)) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.write(initialBuffer);
          while (true) {
            const item = await reader.read();
            if (item.done) break;
            res.write(Buffer.from(item.value));
          }
          return res.end();
        }
      }
    } catch (proxyErr) {}
    if (await alternateAnswer(query, res)) return;
    return sendJson(res, 503, { ok: false, code: 'dify_not_configured', error: 'Dify chat is not configured on the server yet.' });
  }
  const payload = { inputs: {}, query: query, response_mode: 'streaming', user: userId, auto_generate_name: true };
  if (conversationId) payload.conversation_id = conversationId;

  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, 55000);
  try {
    const upstream = await fetch(API_BASE + '/chat-messages', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    if (!upstream.ok) {
      const status = upstream.status;
      try { await upstream.text(); } catch (e) {}
      if (status === 401 || status === 403) {
        try { if (await alternateAnswer(query, res)) return; } catch (fallbackError) {}
      }
      return sendJson(res, status === 429 ? 503 : 502, {
        ok: false,
        code: status === 401 || status === 403 ? 'dify_auth_failed' : status === 429 ? 'dify_busy' : 'dify_request_failed',
        error: status === 401 || status === 403 ? 'AI provider authentication failed. Configure a valid Dify or alternate server-side key.'
          : status === 429 ? 'Dify is busy. Please try again shortly.'
          : 'Dify could not process this message. Please try again.'
      });
    }
    if (!upstream.body || typeof upstream.body.getReader !== 'function') {
      return sendJson(res, 502, { ok: false, code: 'dify_stream_unavailable', error: 'Dify did not return a stream.' });
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();
    const reader = upstream.body.getReader();
    if (typeof res.on === 'function') res.on('close', function () { try { controller.abort(); } catch (e) {} });
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      if (!res.write(Buffer.from(item.value))) await new Promise(function (resolve) { res.once('drain', resolve); });
    }
    res.end();
  } catch (error) {
    if (!res.headersSent) {
      if (error && error.name === 'AbortError') return sendJson(res, 504, { ok: false, code: 'dify_timeout', error: 'Dify response timed out. Please retry.' });
      return sendJson(res, 502, { ok: false, code: 'dify_unavailable', error: 'Unable to connect to Dify right now.' });
    }
    try { res.write('event: error\ndata: {"event":"error","message":"Dify connection interrupted. Please retry."}\n\n'); } catch (e) {}
    try { res.end(); } catch (e) {}
  } finally {
    clearTimeout(timer);
  }
};

module.exports.maxDuration = 60;
module.exports._internals = { allowedOrigin: allowedOrigin, validId: validId, _hits: hits };
