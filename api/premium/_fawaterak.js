'use strict';

const crypto = require('crypto');
const store = require('../_store.js');
const pstore = require('../_premium-store.js');
const pricing = require('../_pricing.js');

const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND', 'CLP', 'COP', 'IDR', 'HUF']);
const PROVIDER_CURRENCY = Object.freeze({
  USD: 'USD', EGP: 'EGP', SAR: 'SR', AED: 'AED', KWD: 'KWD', QAR: 'QAR', BHD: 'BHD'
});
const DEFAULT_PUBLIC_URL = 'https://volta-aimobile-github-io.vercel.app';
let accessTokenCache = null;

function tokenUrl() {
  const configured = String(process.env.FAWATERAK_TOKEN_URL || 'https://app.fawaterk.com/oauth/token').trim();
  const url = new URL(configured);
  if (url.protocol !== 'https:' || !/(^|\.)fawaterk\.com$/i.test(url.hostname) || url.pathname.replace(/\/$/, '') !== '/oauth/token' || url.username || url.password || url.search || url.hash) {
    throw new Error('Fawaterak token URL must be its HTTPS OAuth endpoint');
  }
  return url.toString();
}

function providerBase() {
  const configured = String(process.env.FAWATERAK_API_BASE_URL || new URL(tokenUrl()).origin).trim();
  const url = new URL(configured);
  if (url.protocol !== 'https:' || !/(^|\.)fawaterk\.com$/i.test(url.hostname) || url.username || url.password || url.search || url.hash) {
    throw new Error('Fawaterak API base URL must use its HTTPS host');
  }
  return url.origin + '/api/v3';
}

function resetTokenCache() { accessTokenCache = null; }

async function getAccessToken() {
  const clientId = String(process.env.FAWATERAK_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.FAWATERAK_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) throw new Error('Fawaterak OAuth is not configured');
  if (accessTokenCache && accessTokenCache.clientId === clientId && accessTokenCache.expiresAt > Date.now() + 30000) return accessTokenCache.value;
  const response = await fetchWithTimeout(tokenUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }).toString()
  }, 12000);
  if (!response.ok) throw new Error('Fawaterak token request failed with HTTP ' + response.status);
  const result = await response.json();
  if (!result || typeof result.access_token !== 'string' || !result.access_token) throw new Error('Fawaterak token response was invalid');
  const expiresIn = Number(result.expires_in);
  accessTokenCache = {
    clientId: clientId,
    value: result.access_token,
    expiresAt: Date.now() + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn * 1000 : 300000)
  };
  return accessTokenCache.value;
}

function publicBase() {
  const configured = String(process.env.VOLTA_PUBLIC_URL || DEFAULT_PUBLIC_URL).trim();
  const url = new URL(configured);
  if (url.protocol !== 'https:') throw new Error('Public URL must use HTTPS');
  return url.toString().replace(/\/$/, '');
}

function amountMajor(minor, currency) {
  return ZERO_DECIMAL.has(String(currency || '').toUpperCase()) ? Number(minor) : Number(minor) / 100;
}

function cleanText(value, max) {
  return String(value == null ? '' : value).trim().replace(/[<>\u0000-\u001f]/g, '').slice(0, max);
}

function pendingKey(invoiceKey) {
  return 'volta-p-v1-' + crypto.createHash('sha256').update('fawaterak:' + String(invoiceKey)).digest('hex').slice(0, 40);
}

function webhookMessage(body) {
  return 'InvoiceId=' + String(body.invoice_id) +
    '&InvoiceKey=' + String(body.invoice_key) +
    '&PaymentMethod=' + String(body.payment_method);
}

function verifyWebhookSignature(body, vendorKey) {
  if (!body || !vendorKey || !body.invoice_id || !body.invoice_key || !body.payment_method) return false;
  const received = String(body.hashKey || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(received)) return false;
  const expected = crypto.createHmac('sha256', vendorKey).update(webhookMessage(body), 'utf8').digest('hex');
  const a = Buffer.from(received, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function priceForRequest(req, timezone) {
  const geo = req && req.headers && (req.headers['x-vercel-ip-country'] || req.headers['X-Vercel-IP-Country']);
  const country = (typeof geo === 'string' && geo.trim()) ? geo.trim().toUpperCase() : pricing.countryFromTimezone(timezone);
  return pricing.priceForCountry(country);
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, timeoutMs || 12000);
  try {
    return await fetch(url, Object.assign({}, options, { signal: controller.signal }));
  } finally {
    clearTimeout(timer);
  }
}

function send(method, res, status, payload) {
  return store.sendJson(res, status, payload);
}

async function checkoutHandler(req, res) {
  if (store.preflight(req, res)) return;
  if (req.method !== 'POST') return send(req, res, 405, { ok: false, error: 'POST only' });

  const body = store.getBody(req) || {};
  const email = pstore.normalizeEmail(body.email);
  const plan = body.plan === 'yearly' ? 'yearly' : body.plan === 'monthly' ? 'monthly' : '';
  const firstName = cleanText(body.firstName, 60);
  const lastName = cleanText(body.lastName, 60);
  const phone = String(body.phone || '').replace(/[^0-9+]/g, '').slice(0, 20);
  if (!pstore.isValidEmail(email) || !plan || !firstName || !lastName) {
    return send(req, res, 400, { ok: false, error: 'Valid email, plan, first name, and last name are required.' });
  }

  if (!String(process.env.FAWATERAK_CLIENT_ID || '').trim() || !String(process.env.FAWATERAK_CLIENT_SECRET || '').trim()) {
    return send(req, res, 503, { ok: false, error: 'Payment service is not configured.' });
  }

  let price;
  let base;
  try {
    price = priceForRequest(req, body.timezone);
    base = publicBase();
  } catch (e) {
    return send(req, res, 500, { ok: false, error: 'Payment configuration is invalid.' });
  }

  const providerCurrency = PROVIDER_CURRENCY[price.currency];
  if (!providerCurrency) {
    return send(req, res, 422, {
      ok: false,
      error: 'The payment provider does not support this billing currency yet.'
    });
  }

  const minor = plan === 'yearly' ? price.yearly : price.monthly;
  const amount = amountMajor(minor, price.currency);
  const amountText = String(amount);
  const invoiceNumber = 'VOLTA-' + plan.toUpperCase() + '-' + Date.now();
  const payload = {
    cartTotal: amount,
    currency: providerCurrency,
    customer: {
      first_name: firstName,
      last_name: lastName,
      email: email
    },
    redirectionUrls: {
      successUrl: base + '/?volta_payment=success',
      failUrl: base + '/?volta_payment=failed',
      pendingUrl: base + '/?volta_payment=pending',
      backUrl: base + '/?volta_payment=cancelled',
      webhookUrl: base + '/api/premium/webhook_json'
    },
    invoice_number: invoiceNumber,
    cartItems: [{
      name: plan === 'yearly' ? 'VOLTA Premium — Yearly access' : 'VOLTA Premium — Monthly access',
      price: amount,
      quantity: 1
    }]
  };
  if (phone && /^\+?[0-9]{7,15}$/.test(phone)) payload.customer.phone = phone;

  let providerResponse;
  try {
    const accessToken = await getAccessToken();
    const response = await fetchWithTimeout(providerBase() + '/createEinvoice', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(payload)
    }, 12000);
    if (!response.ok) {
      console.error('[premium/checkout] Fawaterak returned HTTP', response.status);
      return send(req, res, 502, { ok: false, error: 'Could not create a secure payment link.' });
    }
    providerResponse = await response.json();
  } catch (e) {
    console.error('[premium/checkout] Fawaterak request failed:', e && e.name ? e.name : 'network error');
    return send(req, res, 502, { ok: false, error: 'Payment provider is temporarily unavailable.' });
  }

  const data = providerResponse && providerResponse.data;
  const checkoutUrl = data && typeof data.url === 'string' ? data.url : '';
  const invoiceKey = data && typeof data.invoiceKey === 'string' ? data.invoiceKey.trim() : '';
  const invoiceId = data && data.invoiceId != null ? String(data.invoiceId) : '';
  let safeCheckoutUrl;
  try {
    safeCheckoutUrl = new URL(checkoutUrl);
    if (safeCheckoutUrl.protocol !== 'https:' || !/(^|\.)fawaterk\.com$/i.test(safeCheckoutUrl.hostname)) {
      throw new Error('untrusted checkout URL');
    }
  } catch (e) {
    console.error('[premium/checkout] Provider returned an invalid checkout URL');
    return send(req, res, 502, { ok: false, error: 'Payment provider returned an invalid checkout link.' });
  }
  if (!invoiceKey || !invoiceId || String(providerResponse.status || '').toLowerCase() !== 'success') {
    console.error('[premium/checkout] Provider response did not contain invoice identifiers');
    return send(req, res, 502, { ok: false, error: 'Could not create a secure payment link.' });
  }

  const createdAt = new Date().toISOString();
  const pending = {
    provider: 'fawaterak',
    status: 'pending',
    invoiceId: invoiceId,
    email: email,
    plan: plan,
    country: price.country,
    currency: price.currency,
    providerCurrency: providerCurrency,
    amount: amount,
    createdAt: createdAt,
    expiresAt: new Date(Date.now() + 30 * 864e5).toISOString()
  };
  try {
    const saved = await pstore.writeDoc(pendingKey(invoiceKey), pending);
    if (!saved || !saved.ok) {
      console.error('[premium/checkout] Could not persist pending invoice mapping');
      return send(req, res, 502, { ok: false, error: 'Could not start checkout. Please try again.' });
    }
  } catch (e) {
    console.error('[premium/checkout] Pending invoice storage failed');
    return send(req, res, 502, { ok: false, error: 'Could not start checkout. Please try again.' });
  }

  return send(req, res, 200, {
    ok: true,
    checkoutUrl: safeCheckoutUrl.toString(),
    plan: plan,
    amount: amount,
    currency: price.currency
  });
}

async function webhookHandler(req, res) {
  if (store.preflight(req, res)) return;
  if (req.method !== 'POST') return send(req, res, 405, { ok: false, error: 'POST only' });

  const body = store.getBody(req) || {};
  if (!String(process.env.FAWATERAK_CLIENT_ID || '').trim() || !String(process.env.FAWATERAK_CLIENT_SECRET || '').trim()) {
    return send(req, res, 503, { ok: false, error: 'Payment verification is not configured.' });
  }
  const invoiceKey = String(body.invoice_key || '').trim();
  const invoiceId = String(body.invoice_id || '').trim();
  const webhookKey = String(process.env.FAWATERAK_WEBHOOK_KEY || '').trim();
  if (!invoiceKey || !/^\d+$/.test(invoiceId)) return send(req, res, 400, { ok: false, error: 'Invoice identifiers are required.' });
  if (webhookKey && !verifyWebhookSignature(body, webhookKey)) return send(req, res, 401, { ok: false, error: 'Invalid webhook signature.' });
  if (String(body.invoice_status || '').toLowerCase() !== 'paid') {
    return send(req, res, 200, { ok: true, ignored: true });
  }

  let doc;
  try {
    doc = await pstore.readDoc(pendingKey(invoiceKey));
  } catch (e) {
    return send(req, res, 502, { ok: false, error: 'Payment record storage is unavailable.' });
  }
  const pending = doc && doc.data;
  if (!pending || pending.provider !== 'fawaterak' || String(pending.invoiceId) !== invoiceId) {
    return send(req, res, 404, { ok: false, error: 'No matching pending invoice.' });
  }
  let verifiedInvoice;
  try {
    const accessToken = await getAccessToken();
    const response = await fetchWithTimeout(providerBase() + '/invoice/get', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ invoice_id: Number(invoiceId) })
    }, 12000);
    if (!response.ok) throw new Error('Invoice verification failed with HTTP ' + response.status);
    const result = await response.json();
    if (!result || String(result.status || '').toLowerCase() !== 'success' || !result.data || typeof result.data !== 'object') {
      throw new Error('Invoice verification response was invalid');
    }
    verifiedInvoice = result.data.invoice && typeof result.data.invoice === 'object' ? result.data.invoice : result.data;
  } catch (e) {
    console.error('[premium/webhook] Fawaterak invoice verification failed:', e && e.name ? e.name : 'provider error');
    return send(req, res, 502, { ok: false, error: 'Could not verify the invoice with the payment provider.' });
  }
  const verifiedKey = String(verifiedInvoice.invoice_key || verifiedInvoice.invoiceKey || '').trim();
  const verifiedId = verifiedInvoice.invoice_id == null ? (verifiedInvoice.invoiceId == null ? '' : String(verifiedInvoice.invoiceId)) : String(verifiedInvoice.invoice_id);
  if ((verifiedKey && verifiedKey !== invoiceKey) || (verifiedId && verifiedId !== invoiceId)) {
    return send(req, res, 409, { ok: false, error: 'Provider invoice details did not match the callback.' });
  }
  const providerStatus = String(verifiedInvoice.invoice_status || verifiedInvoice.payment_status || verifiedInvoice.paymentStatus || verifiedInvoice.status || '').toLowerCase();
  if (providerStatus !== 'paid') return send(req, res, 200, { ok: true, ignored: true });

  if (!pstore.isValidEmail(pending.email) || !['monthly', 'yearly'].includes(pending.plan)) {
    return send(req, res, 409, { ok: false, error: 'Pending invoice record is invalid.' });
  }

  const invoiceHash = crypto.createHash('sha256').update(invoiceKey).digest('hex');
  let existing;
  try {
    existing = await pstore.readSub(pstore.hashEmail(pending.email));
  } catch (e) {
    return send(req, res, 502, { ok: false, error: 'Subscription storage is unavailable.' });
  }
  if (existing && existing.lastPaidInvoiceHash === invoiceHash) {
    if (pending.status !== 'paid') {
      pending.status = 'paid';
      pending.paidAt = new Date().toISOString();
      await pstore.writeDoc(pendingKey(invoiceKey), pending);
    }
    return send(req, res, 200, { ok: true, duplicate: true });
  }

  const now = new Date();
  const oldEnd = existing && existing.periodEnd ? new Date(existing.periodEnd) : null;
  const activeEnd = oldEnd && !isNaN(oldEnd.getTime()) && oldEnd > now ? oldEnd : now;
  const oldStart = existing && existing.periodStart ? new Date(existing.periodStart) : null;
  const periodStart = existing && oldEnd && oldEnd > now && oldStart && !isNaN(oldStart.getTime())
    ? oldStart.toISOString()
    : now.toISOString();
  const subscription = Object.assign({}, existing || {}, {
    email: pending.email,
    plan: pending.plan,
    status: 'active',
    provider: 'fawaterak',
    currency: pending.currency,
    amount: pending.amount,
    country: pending.country,
    periodStart: periodStart,
    periodEnd: pstore.addPeriod(pending.plan, activeEnd),
    cancelAtPeriodEnd: true,
    autoRenew: false,
    paymentMethod: cleanText(body.payment_method, 60),
    lastPaidInvoiceHash: invoiceHash,
    lastPaidAt: now.toISOString()
  });

  try {
    const saved = await pstore.writeSub(pstore.hashEmail(pending.email), subscription);
    if (!saved || !saved.ok) return send(req, res, 502, { ok: false, error: 'Could not save the paid subscription.' });
    pending.status = 'paid';
    pending.paidAt = now.toISOString();
    const marked = await pstore.writeDoc(pendingKey(invoiceKey), pending);
    if (!marked || !marked.ok) {
      console.error('[premium/webhook] Subscription saved but invoice marker could not be updated');
      return send(req, res, 502, { ok: false, error: 'Subscription saved; invoice confirmation will retry.' });
    }
  } catch (e) {
    return send(req, res, 502, { ok: false, error: 'Subscription storage is unavailable.' });
  }

  return send(req, res, 200, Object.assign({ ok: true }, pstore.subToJson(subscription)));
}

module.exports = {
  checkoutHandler,
  webhookHandler,
  pendingKey,
  webhookMessage,
  verifyWebhookSignature,
  providerBase,
  tokenUrl,
  getAccessToken,
  resetTokenCache,
  amountMajor,
  priceForRequest
};
