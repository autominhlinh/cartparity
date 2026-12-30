// Load from test/cartparity.test.ts in Shopify's UCP CLI.
import { expect, it } from 'vitest';
import { compare, decimal } from 'cartparity';
import { startMockUcpShopping } from './fixtures/mock-ucp-shopping.js';

// A merchandise-only comparison within this fixture. Never infer delivery or tax.
const merchandise = (amount, quantity) => ({
  format: 'quote', currency: 'USD',
  context: { market: 'US', buyer: 'guest', delivery: 'items-only', promotion: 'none',
    window: 'fixture', policy: 'shared', taxMode: 'exclusive', expectedCurrency: 'USD' },
  lines: [{ sku: 'map', quantity }],
  values: { items: amount, shipping: 0, fee: 0, discount: 0, tax: 0, total: amount },
});

function check(variant, cart) {
  const line = cart.line_items?.[0];
  const cost = line?.cost?.total_amount;
  const single = type => cart.totals?.filter(row => row.type === type);
  const subtotal = single('subtotal');
  const total = single('total');
  const review = () => compare(null, null);
  if (!variant.id || variant.id !== line?.item?.id || cart.line_items.length !== 1 ||
      variant.price?.currency_code !== 'USD' || cost?.currency_code !== 'USD' ||
      cart.currency !== 'USD' || cart.totals?.length !== 2 || subtotal.length !== 1 ||
      total.length !== 1 || subtotal[0].amount !== total[0].amount) return review();
  try {
    if (decimal(cost.amount, 'USD') !== subtotal[0].amount) return review();
    return compare(merchandise(decimal(variant.price.amount, 'USD'), 1),
      merchandise(total[0].amount, line.quantity));
  } catch {
    return review();
  }
}

it('compares the catalog price with the local cart through the mock MCP route', async () => {
  const mock = await startMockUcpShopping();
  try {
    expect(mock.mcpEndpoint).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
    async function call(id, name, args) {
      const response = await fetch(mock.mcpEndpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3000),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call',
          params: { name, arguments: args } }),
      });
      expect(response.status).toBe(200);
      const rpc = await response.json();
      expect(rpc).toMatchObject({ jsonrpc: '2.0', id, result: { isError: false } });
      return JSON.parse(rpc.result.content[0].text);
    }

    const catalog = await call(1, 'search_catalog', { catalog: { query: 'map' } });
    const variant = catalog.products[0].variants[0];
    const cart = await call(2, 'create_cart', {
      cart: { line_items: [{ item: { id: variant.id }, quantity: 1 }] },
    });
    expect(check(variant, cart).verdict).toBe('MATCH');

    const changed = structuredClone(cart);
    changed.line_items[0].cost.total_amount.amount = '24.96';
    for (const row of changed.totals) row.amount = 2496;
    expect(check(variant, changed)).toMatchObject({ verdict: 'DIFF', payableDelta: 1 });

    const incomplete = structuredClone(cart);
    incomplete.totals.pop();
    expect(check(variant, incomplete).verdict).toBe('REVIEW');
    expect(check(variant, { ...cart, currency: 'CAD' }).verdict).toBe('REVIEW');
    expect(check(variant, { ...cart, line_items: [] }).verdict).toBe('REVIEW');
    expect(mock.rpcRequests.map(request => request.params?.name))
      .toEqual(['search_catalog', 'create_cart']);
  } finally {
    await mock.close();
  }
});
