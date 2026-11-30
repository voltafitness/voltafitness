 
 




























const store = require('../_store.js');
const pricing = require('../_pricing.js');

 
function geoCountry(req) {
  const v = req.headers['x-vercel-ip-country'];
  return typeof v === 'string' && v ? v : null;
}

function priceResponse(res, geo, country, timezone) {
  try {
     
     
     
     
     
    const cc = geo || country || pricing.countryFromTimezone(timezone) || '';
    const price = pricing.priceForCountry(cc);
    return store.sendJson(res, 200, {
      ok: true,
      country: price.country,
      currency: price.currency,
      monthlyMinor: price.monthly,
      yearlyMinor: price.yearly,
      monthly: pricing.formatPrice(price.monthly, price.currency),
      yearly: pricing.formatPrice(price.yearly, price.currency),
      provider: 'fawaterak',
    });
  } catch (err) {
    return store.sendJson(res, 500, { ok: false, error: 'Could not resolve price' });
  }
}

module.exports = async (req, res) => {
  if (store.preflight(req, res)) return;

  const geo = geoCountry(req);

  if (req.method === 'GET') {
    const url = new URL(req.url, 'http://x');
    return priceResponse(res, geo, url.searchParams.get('country'), url.searchParams.get('timezone'));
  }

  if (req.method === 'POST') {
    let body = {};
    try {
      const b = store.getBody(req);
      if (b && typeof b === 'object') body = b;  
    } catch (err) {
      body = {};
    }
    return priceResponse(res, geo, body.country || null, body.timezone || null);
  }

  return store.sendJson(res, 405, { ok: false, error: 'GET or POST only' });
};

module.exports.maxDuration = 30;
