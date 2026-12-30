import { describe, expect, test } from 'vitest';
import { compare } from 'cartparity';
import { shopifyCart, wooCart } from './cart.ts';

// The demo exposes an item-only basket in pence. Neither surface has
// calculated delivery yet. Never apply this policy to a live checkout.
const context = {
  market: 'GB', buyer: 'guest', delivery: 'items-only', promotion: 'none',
  window: 'demo', policy: 'shared', taxMode: 'exclusive', expectedCurrency: 'GBP',
};
const tee = (size, quantity) => ({ handle: 'blue-cotton-t-shirt', size, quantity });
const lines = [tee('M', 2), tee('L', 1), { handle: 'red-canvas-cap', size: 'One size', quantity: 1 }];
const basket = [
  { sku: 'BCT-M', quantity: 2 }, { sku: 'BCT-L', quantity: 1 }, { sku: 'RCC-ONESIZE', quantity: 1 },
];
const expected = {
  format: 'quote', context, currency: 'GBP', lines: basket,
  values: { items: 6800, discount: 0, fee: 0, tax: 0, shipping: 0, total: 6800 },
};
const identity = ({ sku, quantity }) => ({ sku, quantity });

function shopify(cart) {
  // The three zeroes are explicit constraints of this one demo scenario.
  return {
    format: 'quote', context, currency: cart.currency, lines: cart.items.map(identity),
    values: {
      items: cart.original_total_price, discount: cart.total_discount,
      shipping: 0, fee: 0, tax: 0, total: cart.total_price,
    },
  };
}

function woo(cart) {
  const keys = ['currency_code', 'currency_minor_unit', 'total_items', 'total_shipping',
    'total_fees', 'total_discount', 'total_tax', 'total_price'];
  return {
    format: 'woo', context, items: cart.items.map(identity),
    totals: Object.fromEntries(keys.map(key => [key, cart.totals[key]])),
  };
}

describe('the same four items through two demo APIs', () => {
  test('both match the requested variants and price, regardless of row order', () => {
    const ajax = shopify(shopifyCart(lines, ''));
    const store = woo(wooCart([...lines].reverse(), ''));
    for (const actual of [ajax, store]) {
      expect(compare(expected, actual)).toMatchObject({ verdict: 'MATCH', exitCode: 0 });
    }
  });

  test('a size swap preserves both item count and price but invalidates the comparison', () => {
    const ajax = shopifyCart(lines, '');
    const swapped = wooCart([tee('M', 1), tee('L', 2), lines[2]], '');
    expect(swapped.items_count).toBe(ajax.item_count);
    expect(swapped.totals.total_price).toBe(String(ajax.total_price));
    expect(compare(shopify(ajax), woo(swapped))).toMatchObject({
      verdict: 'REVIEW', field: 'basket', reason: 'different', exitCode: 2,
    });
  });

  test('a balanced fee and discount still change the breakdown', () => {
    const store = woo(wooCart(lines, ''));
    store.totals.total_fees = '10';
    store.totals.total_discount = '10';
    const result = compare(shopify(shopifyCart(lines, '')), store);
    expect(result).toMatchObject({ verdict: 'DIFF', payableDelta: 0, exitCode: 1 });
    expect(result.changes.map(c => c.field)).toEqual(['fee', 'discount']);
  });

  test('an absent tax row is not a zero', () => {
    const cart = wooCart(lines, '');
    delete cart.totals.total_tax;
    expect(compare(expected, woo(cart))).toMatchObject({ verdict: 'REVIEW', field: 'tax' });
  });
});
