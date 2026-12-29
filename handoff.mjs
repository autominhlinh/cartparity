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
  const detailed = !empty && Object.hasOwn(point,'breakdown');
  keys(point, 'state capturedAt expiresAt basis context' + (empty ? '' : ' lines values currency') +
    (detailed ? ' breakdown' : ''));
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
  const seen = new Set();
  const lines = point.lines.map((line,index) => {
    keys(line, 'sku variant quantity unit');
    requireEvidence(alias(line.sku) && alias(line.variant) && integer(line.unit), 'lines');
    const pair = line.sku + '/' + line.variant;
    requireEvidence(!seen.has(pair), 'lines');
    seen.add(pair);
    // The quote validator expects a unique key per row. Identities are checked above.
    return {sku:'row'+index, quantity:line.quantity};
  });
  const checked = inspect({format:'quote', context, lines, currency:point.currency, values:point.values});
  requireEvidence(checked.ok, 'quote');
  const sum = point.lines.reduce((s,l) => s + l.quantity * l.unit, 0);
  requireEvidence(integer(sum) && sum === point.values.items, 'subtotal');
  if (detailed) {
    keys(point.breakdown,'coupons fees taxes');
    for (const [group,field] of Object.entries(groups)) {
      const rows = point.breakdown[group];
      requireEvidence(Array.isArray(rows) && rows.length <= 100, 'breakdown');
      const codes = new Set();
      let total = 0;
      for (const row of rows) {
        keys(row,'code amount');
        requireEvidence(alias(row.code) && !codes.has(row.code) && integer(row.amount),'breakdown');
        codes.add(row.code);
        total += row.amount;
      }
      requireEvidence(point.values[field] === total, 'breakdown');
    }
  }
}
const groups = {coupons:'discount', fees:'fee', taxes:'tax'};
function keyed(rows, key, value) {
  return JSON.stringify(rows.map(row => [key(row),value(row)]).sort(([a],[b]) => a<b ? -1 : a>b ? 1 : 0));
}

function compareStep(first, next, stage) {
  if (first.basis !== next.basis) return review(stage, 'basis');
  for (const key of ['market','buyer','window','policy','taxMode','expectedCurrency']) {
    if (first.context[key] !== next.context[key]) return review(stage, 'context');
  }
  if (next.state === 'empty') return result('DIFF', stage, ['empty']);
  const changed = [];
  if (!!first.breakdown !== !!next.breakdown) return review(stage,'breakdown');
  const products = p => JSON.stringify(p.lines.map(row => row.sku).sort());
  const identity = row => row.sku + '/' + row.variant;
  if (products(first) !== products(next)) changed.push('basket');
  else if (keyed(first.lines,identity,()=>0) !== keyed(next.lines,identity,()=>0)) changed.push('variant');
  const prior = new Map(first.lines.map(row => [identity(row),row]));
  for (const field of ['quantity','unit']) {
    if (next.lines.some(row => prior.has(identity(row)) && prior.get(identity(row))[field] !== row[field]))
      changed.push(field);
  }
  if (first.breakdown) for (const group of Object.keys(groups)) {
    const signature = p => keyed(p.breakdown[group],row=>row.code,row=>row.amount);
    if (signature(first) !== signature(next)) changed.push(group);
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
    const reason = ['shape','unsettled','freshness','basis','lines','quote','subtotal','breakdown'].includes(err?.message)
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
    let breakdown;
    if (Object.hasOwn(policy,'coupons')) {
      // A codebook maps raw store codes to local aliases. Never return unmapped codes.
      requireEvidence(coupon === undefined && Array.isArray(policy.coupons));
      const applied = cart.discounts === undefined ? [] : cart.discounts.applied;
      requireEvidence(Array.isArray(applied) && applied.length <= 100);
      const coupons = applied.map(row => {
        const matches = policy.coupons.filter(m => typeof m.raw === 'string' && m.raw && m.raw === row.code);
        requireEvidence(matches.length === 1);
        return {code:matches[0].code,amount:row.amount};
      });
      // UCP exposes aggregate fee and tax totals. Never infer itemized allocations.
      const aggregate = field => values[field] ? [{code:'aggregate',amount:values[field]}] : [];
      breakdown = {coupons,fees:aggregate('fee'),taxes:aggregate('tax')};
    } else if (values.discount) {
      const applied = cart.discounts?.applied;
      requireEvidence(typeof coupon === 'string' && coupon.length && Array.isArray(applied) &&
        applied.length === 1 && applied[0].code === coupon && applied[0].amount === values.discount);
    } else requireEvidence(coupon === null && cart.discounts === undefined);
    const ends = Date.parse(cart.expires_at);
    requireEvidence(Number.isFinite(ends) && integer(expiresAt));
    const point = {state:'ready',basis:'estimate',capturedAt,expiresAt:Math.min(expiresAt,Math.floor(ends/1000)),
      context, lines, currency:cart.currency, values};
    if (breakdown) point.breakdown = breakdown;
    checkpoint(point,capturedAt,1,'store');
    return point;
  } catch { return {state:'unavailable'}; }
}
