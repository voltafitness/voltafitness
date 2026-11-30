 
 






























const pstore = require('../_premium-store.js');

 
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400'
};

function jsonHeaders() {
  return Object.assign({}, CORS_HEADERS, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
}

 



function json(obj, status) {
  const body = JSON.stringify(obj == null ? { ok: false } : obj);
  const headers = jsonHeaders();
  if (typeof Response === 'function') {
    try {
      return new Response(body, { status: status || 200, headers: headers });
    } catch (e) {   }
  }
  return { __voltaJson: true, status: status || 200, headers: headers, body: body };
}

 
async function respond(res, r) {
  if (!r) return;
  if (r.__voltaJson) {
    res.statusCode = r.status || 200;
    for (const k in r.headers) res.setHeader(k, r.headers[k]);
    res.end(r.body);
    return;
  }
  res.statusCode = (r && r.status) || 200;
  try {
    if (r.headers && typeof r.headers.forEach === 'function') {
      r.headers.forEach(function (v, k) { res.setHeader(k, v); });
    }
  } catch (e) {   }
  if (typeof r.text === 'function') {
    const t = await r.text().catch(function () { return ''; });
    res.end(t);
  } else {
    res.end();
  }
}

function sendJson(res, status, obj) {
  res.statusCode = status;
  const h = jsonHeaders();
  for (const k in h) res.setHeader(k, h[k]);
  res.end(JSON.stringify(obj));
}

function preflight(req, res) {
  if (req.method !== 'OPTIONS') return false;
  res.statusCode = 204;
  for (const k in CORS_HEADERS) res.setHeader(k, CORS_HEADERS[k]);
  res.end();
  return true;
}

 
 
const MAX_BODY_BYTES = 12 * 1024 * 1024;  

function collectRaw(req) {
  return new Promise(function (resolve) {
    let data = '';
    let done = false;
    const finish = function () { if (!done) { done = true; resolve(data); } };
    try {
      req.on('data', function (c) {
        data += c.toString('utf8');
        if (data.length > MAX_BODY_BYTES) { try { req.destroy(); } catch (e) {} finish(); }
      });
      req.on('end', finish);
      req.on('error', finish);
      setTimeout(finish, 3000);
    } catch (e) {
      finish();
    }
  });
}

async function readJsonBody(req) {
  let b = req.body;
  if (typeof b === 'string' && b) {
    try { b = JSON.parse(b); } catch (e) { return null; }
  }
  if (b && typeof b === 'object') return b;
  if (b != null) return null;  
  const raw = await collectRaw(req);
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    return (p && typeof p === 'object') ? p : null;
  } catch (e) {
    return null;
  }
}

 
 




async function premiumGate(emailRaw) {
  const email = pstore.normalizeEmail(emailRaw);
  if (!email || !pstore.isValidEmail(email)) {
    return json({ ok: false, error: 'A valid email is required', premiumRequired: true }, 401);
  }
  let sub = null;
  try {
    sub = await pstore.readSub(pstore.hashEmail(email));
  } catch (err) {
    return json({ ok: false, error: 'storage unavailable' }, 502);
  }
  const view = (sub && typeof sub === 'object') ? pstore.subToJson(sub) : null;
  if (view && view.premium) return null;
  return json({ ok: false, error: 'This feature requires Volta Premium', premiumRequired: true }, 402);
}

 
 
function extractJson(text) {
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try { return JSON.parse(candidate.slice(start, end + 1)); } catch (e) { return null; }
}

 
async function fetchT(url, opts, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, ms);
  try {
    return await fetch(url, Object.assign({}, opts, { signal: ctrl.signal }));
  } finally {
    clearTimeout(timer);
  }
}

const AI_MS = 45000;      
const TOTAL_MS = 50000;   

function geminiKey() {
   
   
   
   
   
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY || '';
}
function openaiKey() {
  return process.env.OPENAI_API_KEY || '';
}

 
function unconfiguredError() {
  const e = new Error('AI backend not configured yet — add GEMINI_API_KEY (free at aistudio.google.com) in your Vercel project environment variables, then redeploy.');
  e.status = 501;
  e.code = 'unconfigured';
  return e;
}

function aiTimeoutError() {
  const e = new Error('ai-timeout');
  e.code = 'ai-timeout';
  return e;
}

function wrapAbort(err) {
  if (err && err.name === 'AbortError') return aiTimeoutError();
  return err;
}

 
function parseDataUrl(dataUrl) {
  const m = String(dataUrl).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/);
  if (!m) return null;
  return { mime: m[1], b64: m[2] };
}

 
function toGeminiPart(part) {
  if (part && typeof part.text === 'string') return { text: part.text };
  if (part && typeof part.image === 'string') {
    const img = parseDataUrl(part.image);
    if (!img) throw new Error('bad image data url');
    return { inline_data: { mime_type: img.mime, data: img.b64 } };
  }
  throw new Error('bad AI part');
}

 
function toOpenAIPart(part) {
  if (part && typeof part.text === 'string') return { type: 'text', text: part.text };
  if (part && typeof part.image === 'string') {
    return { type: 'image_url', image_url: { url: part.image } };
  }
  throw new Error('bad AI part');
}

 
 
 
const GEMINI_MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite'];

 

async function callGemini(apiKey, contents, opts, ms) {
  const t0 = Date.now();
  const body = {
    contents: contents,
    generationConfig: {
      temperature: (opts && opts.temperature != null) ? opts.temperature : 0.2,
      maxOutputTokens: (opts && opts.maxTokens) || 800,
    }
  };
  if (opts && opts.jsonMode) body.generationConfig.responseMimeType = 'application/json';

  let lastErr = null;
  for (let i = 0; i < GEMINI_MODELS.length; i++) {
    const left = Math.max(3000, ms - (Date.now() - t0));
    const r = await fetchT(
      'https://generativelanguage.googleapis.com/v1beta/models/' + GEMINI_MODELS[i] + ':generateContent?key=' + encodeURIComponent(apiKey),
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
      left
    ).catch(function (err) { throw wrapAbort(err); });

    const j = await r.json().catch(function () { return null; });
    if (!r.ok) {
      if (r.status === 503 || r.status === 429) throw new Error('AI provider busy — please try again in a moment');
      const msg = (j && j.error && j.error.message) || ('Gemini HTTP ' + r.status);
       
      if (r.status === 404 && i < GEMINI_MODELS.length - 1) { lastErr = new Error(msg); continue; }
      throw new Error(msg);
    }
    const parts = (j && j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
    const text = parts.map(function (p) { return p.text || ''; }).join('');
    if (!text) throw new Error('Gemini returned an empty response');
    return text;
  }
  throw (lastErr || new Error('Gemini models unavailable'));
}

 
async function callOpenAI(apiKey, messages, opts, ms) {
  const body = {
    model: 'gpt-4o-mini',
    temperature: (opts && opts.temperature != null) ? opts.temperature : 0.2,
    max_tokens: (opts && opts.maxTokens) || 800,
    messages: messages,
  };
  const r = await fetchT('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
    body: JSON.stringify(body),
  }, ms).catch(function (err) { throw wrapAbort(err); });

  const j = await r.json().catch(function () { return null; });
  if (!r.ok) {
    const msg = (j && j.error && j.error.message) || ('OpenAI HTTP ' + r.status);
    throw new Error(msg);
  }
  const text = (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  if (!text) throw new Error('OpenAI returned an empty response');
  return text;
}

 















async function geminiVision(parts, systemHint, opts) {
  opts = opts || {};
  const t0 = Date.now();
  const items = Array.isArray(parts) ? parts : (parts ? [parts] : []);
  const hint = systemHint ? String(systemHint) : '';

  const GEM = geminiKey();
  const OAI = openaiKey();
  if (!GEM && !OAI) throw unconfiguredError();

   
   
  let geminiContents;
  let openaiMessages;
  if (Array.isArray(opts.messages) && opts.messages.length) {
    geminiContents = opts.messages.map(function (m) {
      return {
        role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(m.content || '') }],
      };
    });
    openaiMessages = [];
    if (hint) openaiMessages.push({ role: 'system', content: hint });
    for (let i = 0; i < opts.messages.length; i++) {
      openaiMessages.push({
        role: opts.messages[i].role === 'assistant' ? 'assistant' : 'user',
        content: String(opts.messages[i].content || ''),
      });
    }
  } else {
    const gemParts = [];
    const oaiContent = [];
    if (hint) { gemParts.push({ text: hint }); oaiContent.push({ type: 'text', text: hint }); }
    for (let i = 0; i < items.length; i++) {
      gemParts.push(toGeminiPart(items[i]));
      oaiContent.push(toOpenAIPart(items[i]));
    }
    geminiContents = [{ role: 'user', parts: gemParts }];
    openaiMessages = [{ role: 'user', content: oaiContent }];
  }

  if (GEM) {
    const remaining = Math.max(3000, TOTAL_MS - (Date.now() - t0));
    try {
      return await callGemini(GEM, geminiContents, opts, Math.min(AI_MS, remaining));
    } catch (err) {
      if (!OAI) throw err;
       
    }
  }
  const remaining2 = Math.max(3000, TOTAL_MS - (Date.now() - t0));
  return callOpenAI(OAI, openaiMessages, opts, Math.min(AI_MS, remaining2));
}

module.exports = {
  CORS_HEADERS, json, respond, sendJson, preflight,
  readJsonBody, premiumGate, extractJson, geminiVision,
};
