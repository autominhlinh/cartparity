import {inspect, amounts} from './core.mjs';

// Reports contain only fixed labels. Never echo a cart, link, amount or identifier.
const followUp = {
  MATCH: 'ask_buyer_to_confirm',
  DIFF: 'stop_and_requote',
  REVIEW: 'refresh_evidence'
};
function result(verdict, stage, fields) {
  return {verdict, exitCode: ['MATCH','DIFF','REVIEW'].indexOf(verdict), stage,
    fields, action: followUp[verdict], paymentAuthorized: false};
}
const review = (stage, reason) => result('REVIEW', stage, [reason]);
function requireEvidence(ok, reason = 'shape') {
  if (!ok) throw new Error(reason);
}
function keys(value, list) {
  const fields = list.split(' ');
  requireEvidence(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(k => Object.hasOwn(value,k)));
}
const alias = x => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,47}$/.test(x) &&
  !/^(unknown|null|undefined|pending|n-a|unset|tbd|none)$/i.test(x);
const integer = n => Number.isSafeInteger(n) && n >= 0 && n <= 1e12;

function checkpoint(point, now, previous, stage) {
  const empty = point?.state === 'empty' && stage === 'view';
  requireEvidence(empty || point?.state === 'ready', 'unsettled');
  keys(point, 'state capturedAt expiresAt basis context' + (empty ? '' : ' lines values currency'));
  const {capturedAt, expiresAt, context} = point;
  requireEvidence(integer(now) && now > 0 && integer(capturedAt) && integer(expiresAt) &&
    capturedAt >= previous && capturedAt <= now && now - capturedAt <= 300 &&
    expiresAt > now && expiresAt <= capturedAt + 86400, 'freshness');
  requireEvidence(['estimate','final'].includes(point.basis), 'basis');
  if (empty) {
    keys(context, 'market buyer delivery promotion window policy taxMode expectedCurrency');
    return;
  }
  requireEvidence(Array.isArray(point.lines) && point.lines.length <= 100, 'lines');
  const lines = point.lines.map(line => {
    keys(line, 'sku variant quantity unit');
    requireEvidence(alias(line.sku) && alias(line.variant) && integer(line.unit), 'lines');
    return {sku:line.sku, quantity:line.quantity};
  });
  const checked = inspect({format:'quote', context, lines, currency:point.currency, values:point.values});
  requireEvidence(checked.ok, 'quote');
  const sum = point.lines.reduce((s,l) => s + l.quantity * l.unit, 0);
  requireEvidence(integer(sum) && sum === point.values.items, 'subtotal');
}

function compareStep(first, next, stage) {
  if (first.basis !== next.basis) return review(stage, 'basis');
  for (const key of ['market','buyer','window','policy','taxMode','expectedCurrency']) {
    if (first.context[key] !== next.context[key]) return review(stage, 'context');
  }
  if (next.state === 'empty') return result('DIFF', stage, ['empty']);
  const changed = [];
  const bySku = p => new Map(p.lines.map(line => [line.sku,line]));
  const a = bySku(first), b = bySku(next);
  if (a.size !== b.size || [...a.keys()].some(k => !b.has(k))) changed.push('basket');
  for (const field of ['variant','quantity','unit']) {
    if ([...a].some(([k,v]) => b.has(k) && b.get(k)[field] !== v[field])) changed.push(field);
  }
  for (const field of ['delivery','promotion']) {
    if (first.context[field] !== next.context[field]) changed.push(field);
  }
  for (const field of amounts) {
    if (first.values[field] !== next.values[field]) changed.push(field);
  }
  return changed.length ? result('DIFF', stage, changed) : null;
}

// Stop at the first proven disagreement. A later observation is never a repair.
export function checkHandoff(input, now = Math.floor(Date.now()/1000)) {
  let stage = 'input';
  try {
    keys(input,'agent store view');
    stage = 'agent';
    checkpoint(input.agent, now, 1, stage);
    stage = 'store';
    checkpoint(input.store, now, input.agent.capturedAt, stage);
    const mismatch = compareStep(input.agent, input.store, stage);
    if (mismatch) return mismatch;
    stage = 'view';
    checkpoint(input.view, now, input.store.capturedAt, stage);
    return compareStep(input.store, input.view, stage) || result('MATCH','view',[]);
  } catch (err) {
    const reason = ['shape','unsettled','freshness','basis','lines','quote','subtotal'].includes(err?.message)
      ? err.message : 'input';
    return review(stage, reason);
  }
}

export function handoffMarkdown(input, now) {
  const r = checkHandoff(input, now);
  return ['## CartParity handoff · ' + r.verdict, '', 'First decision at **' + r.stage + '**.',
    'Fields: ' + (r.fields.join(', ') || 'No differences in the checked fields') + '.',
    'Next step: ' + r.action.replaceAll('_',' ') + '.', '', 'Payment is never authorized by this check.'].join('\n');
}

// Local projection of WooCommerce 11.4 UCP carts. Caller supplies the verified store policy.
// Never give this raw response to a CLI, an LLM, or an MCP tool.
export function wooHandoff(cart, policy) {
  try {
    const {context, capturedAt, expiresAt, products, zeroOmissions, coupon} = policy;
    requireEvidence(cart.ucp.version === '2026-04-08' && cart.ucp.status === 'success');
    requireEvidence(cart.messages === undefined || (Array.isArray(cart.messages) && !cart.messages.length));
    requireEvidence(Array.isArray(cart.line_items) && cart.line_items.length > 0 && cart.line_items.length <= 100);
    const lines = cart.line_items.map(row => {
      const matches = products.filter(p => p.id === row.item.id && typeof p.id === 'string');
      requireEvidence(matches.length === 1 && Number.isSafeInteger(row.quantity) && row.quantity > 0);
      const [{sku,variant}] = matches;
      const subtotals = row.totals.filter(t => t.type === 'subtotal');
      requireEvidence(subtotals.length === 1 && integer(subtotals[0].amount));
      return {sku,variant,quantity:row.quantity,unit:subtotals[0].amount/row.quantity};
    });
    const values = {};
    const map = {subtotal:'items',fulfillment:'shipping',fee:'fee',discount:'discount',tax:'tax',total:'total'};
    requireEvidence(Array.isArray(cart.totals));
    for (const entry of cart.totals) {
      requireEvidence(typeof entry.type === 'string' && Object.hasOwn(map,entry.type));
      const field = map[entry.type];
      requireEvidence(!Object.hasOwn(values,field));
      requireEvidence(field !== 'discount' || (Number.isSafeInteger(entry.amount) && entry.amount < 0));
      values[field] = field === 'discount' ? -entry.amount : entry.amount;
    }
    for (const field of ['fee','discount','shipping']) {
      if (!Object.hasOwn(values,field)) {
        requireEvidence(Array.isArray(zeroOmissions) && zeroOmissions.includes(field));
        values[field] = 0;
      }
    }
    if (values.discount) {
      const applied = cart.discounts?.applied;
      requireEvidence(typeof coupon === 'string' && coupon.length && Array.isArray(applied) &&
        applied.length === 1 && applied[0].code === coupon && applied[0].amount === values.discount);
    } else requireEvidence(coupon === null && cart.discounts === undefined);
    const ends = Date.parse(cart.expires_at);
    requireEvidence(Number.isFinite(ends) && integer(expiresAt));
    const point = {state:'ready',basis:'estimate',capturedAt,expiresAt:Math.min(expiresAt,Math.floor(ends/1000)),
      context, lines, currency:cart.currency, values};
    checkpoint(point,capturedAt,1,'store');
    return point;
  } catch { return {state:'unavailable'}; }
}
