const { calculateOrderTotals } = require('./order-totals');
const { ORDER_MONEY_ORACLE } = require('@wcpos/sync-core/testing');

let compare;
beforeAll(async () => {
  ({ compare } = await import('cartparity'));
});

// Compare only the posted, display-precision GBP amounts in these two
// fixtures. Leave line precision and save-time reconciliation to WCPOS.
const context = {
  market: 'GB', buyer: 'guest', delivery: 'fixed', promotion: 'test',
  window: 'fixture', policy: 'shared', taxMode: 'exclusive', expectedCurrency: 'GBP',
};

function pence(value) {
  // Six-place server padding is fine. Never round away a real fraction.
  if (typeof value !== 'string' || !/^\d+(?:\.\d{1,2}0{0,4})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const amount = Number(whole + fraction.padEnd(2, '0').slice(0, 2));
  return Number.isSafeInteger(amount) ? amount : null;
}

function quote(quantity, values) {
  return { format: 'quote', currency: 'GBP', context, lines: [{ sku: 'widget', quantity }], values };
}

function posted(quantity, totals) {
  return quote(quantity, {
    items: pence(totals.subtotal), shipping: pence(totals.shipping_total),
    discount: pence(totals.discount_total), fee: pence(totals.fee_total),
    tax: pence(totals.total_tax), total: pence(totals.total),
  });
}

// One £100 line, tax-free, with a £10 discount and £5 delivery.
const reference = quote(1, { items: 10000, discount: 1000, shipping: 500, fee: 0, tax: 0, total: 9500 });
function basket(net, shipping) {
  return calculateOrderTotals({
    lineItems: [{ quantity: 1, subtotal: '100', total: net, taxes: [] }],
    shippingLines: [{ method_id: 'flat_rate', total: shipping, taxes: [] }],
    dp: 2, pricesIncludeTax: false,
  });
}

test('the current calculation preserves both the discount and delivery', () => {
  expect(compare(reference, posted(1, basket('90', '5')))).toMatchObject({ verdict: 'MATCH' });
});

test('a shipping midpoint survives even when the receipts both total £95', () => {
  // Two shipping lines, rounded individually. £1.005 becomes £1.01.
  // £1.01 + £3.98 = £4.99, one penny below the original delivery.
  const totals = calculateOrderTotals({
    lineItems: [{ quantity: 1, subtotal: '100', total: '90.01', taxes: [] }],
    shippingLines: ['1.005', '3.98'].map(total => ({ method_id: 'flat_rate', total, taxes: [] })),
    dp: 2, pricesIncludeTax: false,
  });
  const result = compare(reference, posted(1, totals));
  expect(result).toMatchObject({ verdict: 'DIFF', payableDelta: 0, exitCode: 1 });
  expect(result.changes.map(({ field, delta }) => [field, delta])).toEqual([
    ['shipping', -1], ['discount', -1],
  ]);
});

test('the two server formats agree with order math for the compound-tax fixture', () => {
  const { scenario, pos, server2dp, server6dp } = ORDER_MONEY_ORACLE;
  expect(scenario).toMatchObject({ currency: 'GBP', priceDecimals: 2, pricesIncludeTax: false });
  const totals = calculateOrderTotals({
    lineItems: pos.line_items, taxRates: scenario.rates, dp: scenario.priceDecimals,
    taxRoundAtSubtotal: scenario.taxRoundAtSubtotal, pricesIncludeTax: scenario.pricesIncludeTax,
  });
  const observed = posted(scenario.lines[0].quantity, totals);
  for (const server of [server2dp, server6dp]) {
    expect(server.currency).toBe('GBP');
    expect(server.line_items).toHaveLength(1);
    const line = server.line_items[0];
    const expected = quote(line.quantity, {
      items: pence(line.subtotal), discount: pence(server.discount_total),
      shipping: pence(server.shipping_total), fee: 0, // no fees in this oracle
      tax: pence(server.total_tax), total: pence(server.total),
    });
    expect(compare(expected, observed)).toMatchObject({ verdict: 'MATCH', exitCode: 0 });
  }
});

test.each([undefined, '0.001000', '4.999999'])('incomplete or sub-penny fees require review (%s)', fee => {
  const totals = basket('90', '5');
  expect(compare(reference, posted(1, { ...totals, fee_total: fee }))).toMatchObject({
    verdict: 'REVIEW', field: 'fee', exitCode: 2,
  });
});
