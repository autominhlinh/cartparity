// Read a fresh Spree checkout projection. Never log a checkout or return buyer data.
const id = value => typeof value === 'string' && value.trim() === value && value.length > 0;
function requireThat(ok) {
  if (!ok) throw new Error('Unsupported quote');
}
function identifiers(values) {
  requireThat(Array.isArray(values) && values.length && values.every(id));
  const set = new Set(values);
  requireThat(set.size === values.length);
  return set;
}
function covers(list, expected) {
  const actual = identifiers(list);
  requireThat(actual.size === expected.size && list.every(key => expected.has(key)));
}
function sum(...values) {
  return values.reduce((a,b) => {
    requireThat(Number.isSafeInteger(a+b));
    return a+b;
  }, 0);
}
function amounts(rows, currency, allowed) {
  requireThat(Array.isArray(rows));
  const result = new Map();
  for (const {type, amount, currency: unit} of rows) {
    requireThat(allowed.includes(type) && !result.has(type) && Number.isSafeInteger(amount));
    requireThat(unit === undefined || unit === currency);
    requireThat(type === 'discount' ? amount < 0 : amount >= 0);
    result.set(type,amount);
  }
  requireThat(result.has('total'));
  return result;
}
function rate(option, currency) {
  requireThat(option.currency === undefined || option.currency === currency);
  const rows = amounts(option.totals,currency,['fulfillment','tax','discount','total']);
  const base = rows.get('fulfillment') ?? 0;
  const credit = -(rows.get('discount') ?? 0) || 0;
  const tax = rows.get('tax') ?? 0;
  const total = rows.get('total');
  requireThat(credit <= base && (base > credit || !tax) && sum(base,-credit,tax) === total);
  return {base,credit,tax,total};
}

export function readSpree(quote, {currency, fresh} = {}) {
  const answer = (decision, parcels = []) => ({decision, parcels, paymentAuthorized:false});
  try {
    requireThat(fresh === true && ['USD','EUR'].includes(currency) && quote.currency === currency);
    requireThat(quote.ucp?.status === 'success' && quote.ucp.version === '2026-08-25');
    const messages = quote.messages === undefined ? [] : quote.messages;
    requireThat(Array.isArray(messages));
    const handoff = quote.status === 'requires_escalation' && messages.length === 1 &&
      messages[0].type === 'error' && messages[0].code === 'buyer_handoff' && messages[0].severity === 'requires_buyer_input';
    requireThat(handoff || (quote.status === 'ready_for_complete' && !messages.length));
    const lines = identifiers(quote.line_items.map(line => line.id));
    const merchandise = sum(...quote.line_items.map(line => {
      const prices = amounts(line.totals,currency,['subtotal','total']);
      requireThat(prices.has('subtotal') && prices.get('subtotal') === prices.get('total'));
      return prices.get('subtotal');
    }));
    const methods = quote.fulfillment.methods;
    requireThat(Array.isArray(methods) && methods.length === 1);
    const [method] = methods;
    requireThat(method.type === 'shipping' && method.id === 'shipping');
    covers(method.line_item_ids,lines);
    const groups = method.groups;
    identifiers(groups.map(group => group.id));
    covers(groups.flatMap(group => {
      identifiers(group.line_item_ids);
      return group.line_item_ids;
    }),lines);

    const parcels = groups.map(group => {
      const ids = identifiers(group.options.map(option => option.id));
      requireThat(ids.has(group.selected_option_id));
      const rates = group.options.map(option => rate(option,currency));
      return rates[group.options.findIndex(option => option.id === group.selected_option_id)];
    });
    const order = amounts(quote.totals,currency,['subtotal','discount','fulfillment','tax','fee','total']);
    const subtotal = order.get('subtotal');
    requireThat(subtotal === merchandise);
    const base = sum(...parcels.map(p => p.base));
    const credit = sum(...parcels.map(p => p.credit));
    const tax = order.get('tax') ?? 0;
    // Zero delivery rows can disappear on this producer. Require independent
    // evidence from every selected offer before accepting that omission.
    requireThat((order.get('fulfillment') ?? 0) === base);
    requireThat(tax >= sum(...parcels.map(p => p.tax)));
    requireThat(-(order.get('discount') ?? 0) === credit);
    requireThat(sum(subtotal,base,-credit,tax,order.get('fee') ?? 0) === order.get('total'));
    if (quote.discounts !== undefined) {
      requireThat(Array.isArray(quote.discounts.codes) && !quote.discounts.codes.length);
      const applied = quote.discounts.applied;
      requireThat(Array.isArray(applied) && applied.every(d => Number.isSafeInteger(d.amount) &&
        d.amount > 0 && !('allocations' in d) && !('provisional' in d)));
      requireThat(sum(...applied.map(d => d.amount)) === credit);
    }
    if (parcels.every(p => p.total === 0)) return answer(credit ? 'COVERED' : 'FREE_SELECTED',parcels);
    return answer(parcels.some(p => p.total === 0) ? 'MIXED' : 'PRICED',parcels);
  } catch {
    return answer('REVIEW');
  }
}
