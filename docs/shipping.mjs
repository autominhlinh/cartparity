// The original USD examples and an opt-in USD/EUR reader for two pinned producers.
// This isn't a checkout validator. Call it on a fresh, complete projection only.
const target = '$.totals[?@.type == "fulfillment"]';
const cents = n => Number.isSafeInteger(n) && n >= 0;
const id = s => typeof s === 'string' && s.trim().length > 0;
const unique = a => Array.isArray(a) && a.length > 0 && a.every(id) && new Set(a).size === a.length;
const price = (type, amount) => ({type, amount});
const result = (decision, reason, packages = []) => ({
  decision, reason, packages, paymentAuthorized: false
});
const review = () => result('REVIEW', 'Refresh the quote and check each package again.');

function unpack(group) {
  if (!id(group.id) || !unique(group.line_item_ids) || !Array.isArray(group.options) ||
      !unique(group.options.map(o => o.id))) throw Error();
  const prices = new Map();
  for (const option of group.options) {
    const rows = option.totals.filter(row => row.type === 'total');
    if (rows.length !== 1 || !cents(rows[0].amount)) throw Error();
    prices.set(option.id, rows[0].amount);
  }
  const key = group.selected_option_id;
  if (key != null && !prices.has(key)) throw Error();
  return {freeOffered: [...prices.values()].includes(0), selectedCents: prices.get(key) ?? null};
}

export function describeShipping(quote) {
  return classify(quote, 'USD');
}

function classify(quote, expected) {
  try {
    const {currency, totals, fulfillment, discounts} = quote;
    if (currency !== expected || !Array.isArray(totals) || !unique(totals.map(r => r.type))) return review();
    const amounts = new Map();
    for (const {type, amount} of totals) {
      if (!['subtotal','fulfillment','discount','tax','total'].includes(type) ||
          !(type === 'discount' ? cents(-amount) && amount < 0 : cents(amount))) return review();
      amounts.set(type, amount);
    }
    const fee = amounts.get('fulfillment');
    const off = -(amounts.get('discount') ?? 0);
    const gross = amounts.get('subtotal') + (fee ?? 0) + (amounts.get('tax') ?? 0);
    if (!cents(gross) || gross - off !== amounts.get('total')) return review();
    const applied = discounts === undefined ? [] : discounts.applied;
    if (!Array.isArray(applied) || applied.length > 1 || (applied.length && applied[0].amount !== off)) return review();
    const credit = applied[0];
    if (credit && (!off || typeof credit.provisional !== 'boolean')) return review();
    const allocation = credit?.allocations;
    if (allocation !== undefined && (!Array.isArray(allocation) || allocation.length !== 1 ||
        !id(allocation[0].path) || allocation[0].amount !== off)) return review();
    const attributed = allocation?.[0]?.path === target;
    if (attributed && (fee === undefined || off > fee)) return review();
    if (fulfillment === undefined && fee === undefined)
      return result('NO_PRICE', 'The shop hasn’t quoted delivery yet. Ask for a shipping quote.');
    if (!Array.isArray(fulfillment.methods) || fulfillment.methods.length !== 1) return review();
    const method = fulfillment.methods[0];
    if (!id(method.id) || !unique(method.line_item_ids)) return review();
    if (method.type === 'pickup') return result('PICKUP', 'This is pickup. Ask about delivery separately.');
    const groups = method.groups;
    if (method.type !== 'shipping' || !Array.isArray(groups) || !unique(groups.map(g => g.id))) return review();
    const covered = groups.flatMap(g => g.line_item_ids);
    if (!unique(covered) || covered.length !== method.line_item_ids.length ||
        !covered.every(x => method.line_item_ids.includes(x))) return review();
    const packages = groups.map(unpack);
    if (packages.some(p => p.selectedCents === null)) {
      if (fee !== undefined) return review();
      if (packages.length === 1 && packages[0].freeOffered)
        return result('AVAILABLE', 'A free option is available. The buyer hasn’t selected it.', packages);
      return result('INCOMPLETE', 'Ask the buyer to choose a service for each remaining package.', packages);
    }
    if (packages.reduce((sum,p) => sum + p.selectedCents, 0) !== fee) return review();
    if (fee === 0) return result('FREE_SELECTED', 'Every package has a zero-cost service selected.', packages);
    if (packages.some(p => p.selectedCents === 0))
      return result('MIXED', 'One package ships free. Another has a delivery charge.', packages);
    if (packages.length === 1 && attributed && credit.provisional === false && off === fee)
      return result('COVERED', 'The selected service has a price. A confirmed delivery credit covers it in full.', packages);
    return result('PRICED', 'The selected service has a price. There’s no proof of full delivery credit.', packages);
  } catch {
    return review();
  }
}

// Invented fragments, with a separate line per package. Amounts are cents.
function make(title, choices, fee, off = 0, tax = 0, deliveryCredit = false) {
  const q = {currency: 'USD', totals: [price('subtotal', 2800)]};
  if (choices) {
    const groups = choices.map((choice, index) => {
      const group = {
        id: 'parcel-' + index, line_item_ids: ['line-' + index],
        options: ['standard','express'].map((id,i) => ({
          id, title: i ? 'Express' : 'Standard', totals: [price('total', i * 500)]
        }))
      };
      if (choice) group.selected_option_id = choice;
      return group;
    });
    q.fulfillment = {methods: [{id:'delivery', type:'shipping', groups,
      line_item_ids:groups.flatMap(g => g.line_item_ids)}]};
  }
  if (fee !== null) q.totals.push(price('fulfillment', fee));
  if (off) {
    q.totals.push(price('discount', -off));
    q.discounts = {applied: [{
      title: deliveryCredit ? 'Delivery credit' : 'Spring offer',
      amount: off, provisional: false,
      allocations: [{path: deliveryCredit ? target : '$.line_items[0]', amount:off}]
    }]};
  }
  if (tax) q.totals.push(price('tax', tax));
  q.totals.push(price('total', 2800 + (fee ?? 0) - off + tax));
  return {title, quote:q};
}

export function shippingCases() {
  return {
    cart: make('Cart without an address', null, null),
    offer: make('Standard offered', [null], null),
    express: make('Express with an order discount', ['express'], 500, 500),
    standard: make('Standard selected', ['standard'], 0),
    tax: make('Tax without a shipping quote', null, null, 0, 200),
    split: make('Two different services', ['standard','express'], 500, 500),
    credit: make('Express with delivery credit', ['express'], 500, 500, 0, true),
    partial: make('Second package undecided', ['standard',null], null),
    both: make('Both packages on Standard', ['standard','standard'], 0)
  };
}

// Call only for a complete projection with a known producer and currency.
// Repeated delivery rows are ordered by selected group in the pinned sample.
export function readShipping(quote, {source, currency} = {}) {
  try {
    if (!['ucp-sample','shopware'].includes(source) ||
        !['USD','EUR'].includes(currency) || quote.currency !== currency ||
        (quote.messages !== undefined && (!Array.isArray(quote.messages) || quote.messages.length)) ||
        quote.ucp?.status === 'error') return review();
    const rows = quote.totals;
    const fees = rows.filter(r => r.type === 'fulfillment');
    const other = rows.filter(r => r.type !== 'fulfillment');
    if (rows.some(r => r.currency !== undefined && r.currency !== currency) ||
        !unique(other.map(r => r.type))) return review();
    const method = quote.fulfillment.methods[0];
    if (quote.fulfillment.methods.length !== 1 || method.type !== 'shipping') return review();
    if (method.groups.some(g => g.options.some(o =>
        (o.currency !== undefined && o.currency !== currency) ||
        o.totals.some(r => r.currency !== undefined && r.currency !== currency)))) return review();
    for (const group of method.groups) for (const option of group.options) {
      const prices = option.totals;
      if (prices.length === 1 && prices[0].type === 'total') continue;
      if (source !== 'ucp-sample' || prices.length !== 2 ||
          prices[0].type !== 'subtotal' || prices[1].type !== 'total' ||
          prices[0].amount !== prices[1].amount) return review();
    }
    const groups = method.groups.map(unpack);
    const picked = groups.filter(p => p.selectedCents !== null);
    if (source === 'shopware' && groups.length !== 1) return review();
    let totals = rows;
    if (source === 'ucp-sample') {
      if ((fees.length && fees.length !== picked.length) ||
          fees.some((r,i) => r.amount !== picked[i].selectedCents) ||
          (fees.length && picked.length !== groups.length)) return review();
      if (fees.length > 1) {
        if (quote.discounts?.applied?.length || other.some(r => r.type === 'discount')) return review();
        totals = [...other,price('fulfillment',fees.reduce((a,r) => a+r.amount,0))];
      }
    }
    let discounts = quote.discounts;
    if (source === 'shopware' && other.some(r => r.type === 'discount')) return review();
    const item = other.find(r => r.type === 'items_discount');
    if (item) {
      // Merchandise reductions never prove a shipping credit.
      if (source !== 'shopware' || !cents(-item.amount) || item.amount >= 0 ||
          other.some(r => r.type === 'discount')) return review();
      if (discounts !== undefined) {
        const applied = discounts.applied;
        if (!Array.isArray(applied) || applied.length !== 1 ||
            applied[0].amount !== -item.amount || applied[0].provisional !== false ||
            (applied[0].allocations !== undefined && (!Array.isArray(applied[0].allocations) || applied[0].allocations.length))) return review();
      }
      totals = rows.map(r => r === item ? price('discount',r.amount) : r);
      discounts = undefined;
    }
    return classify({...quote, totals, discounts},currency);
  } catch {
    return review();
  }
}
