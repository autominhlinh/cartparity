// USD only. All three rows must be explicit, in integer cents. Discounts are magnitudes.
const fields = ['total','shipping','discount'];
const valid = row => row?.currency === 'USD' &&
  fields.every(k => Number.isSafeInteger(row[k]) && row[k] >= 0);

export function compareUpdate({fixture, update, panel, settled, enabled, linked} = {}) {
  const report = (verdict, fields = []) => ({verdict, fields, paymentAuthorized:false});
  if (linked !== true || settled !== true || ![fixture,update,panel].every(valid))
    return report('REVIEW');
  const different = fields.filter(k => update[k] !== fixture[k] || panel[k] !== fixture[k]);
  if (different.length) return report('DIFF', different);
  return report(enabled === true ? 'MATCH' : enabled === false ? 'HOLD' : 'REVIEW');
}

// Pair a Playwright Response with the exact cart operation in this controlled shop.
// Pass the expected request fields from the test, never from the response.
// Only project three prices. Never log a request body, nonce or the full response.
export async function readUpdate(response, origin, op, expectedBody) {
  try {
    if (!['apply-coupon','update-item'].includes(op)) return null;
    const req = response.request();
    const url = new URL(response.url());
    if (url.origin !== origin || req.method() !== 'POST') return null;
    const path = '/wc/store/v1/cart/' + op;
    const request = req.postDataJSON();
    let body;
    let data = request;
    if (url.pathname === '/wp-json/wc/store/v1/batch' && response.status() === 207) {
      const {responses} = await response.json();
      if (!Array.isArray(request.requests) || !Array.isArray(responses) ||
          responses.length !== request.requests.length) return null;
      const matches = request.requests.map((q,i) =>
        q.method === 'POST' && q.path.split('?')[0] === path ? i : -1).filter(i => i >= 0);
      if (matches.length !== 1) return null;
      const [i] = matches;
      if (responses[i].status !== 200) return null;
      data = request.requests[i].body;
      body = responses[i].body;
    } else {
      if (url.pathname !== '/wp-json' + path || response.status() !== 200) return null;
      body = await response.json();
    }
    if (op === 'apply-coupon') {
      if (typeof expectedBody.code !== 'string' || !expectedBody.code || data.code !== expectedBody.code) return null;
    } else if (!Number.isSafeInteger(expectedBody.quantity) || expectedBody.quantity <= 0 ||
        data.quantity !== expectedBody.quantity || body.items.length !== 1 ||
        body.items[0].quantity !== expectedBody.quantity || !data.key || data.key !== body.items[0].key) return null;
    const t = body.totals;
    if (t.currency_code !== 'USD' || t.currency_minor_unit !== 2) return null;
    const cents = n => typeof n === 'string' && /^(0|[1-9]\d{0,12})$/.test(n) ? Number(n) : null;
    const row = {currency:'USD',total:cents(t.total_price),shipping:cents(t.total_shipping),discount:cents(t.total_discount)};
    return valid(row) ? row : null;
  } catch {
    return null;
  }
}
