// Load from tests/unit/cartparity.test.ts in the Nuxt storefront.
import { expect, it } from 'vitest';
import { compare, decimal } from 'cartparity';
import { parsePrice, formatMoney } from '~/utils/price';
import { productSchema } from '~/utils/productSchema';

// One fictional USD pickup order. Tax, shipping and fees are explicitly zero.
const expected = {
  format: 'quote', currency: 'USD',
  context: { market: 'US', buyer: 'guest', delivery: 'pickup', promotion: 'sale',
    window: 'today', policy: 'shared', taxMode: 'exclusive', expectedCurrency: 'USD' },
  lines: [{ sku: 'lamp', quantity: 2 }],
  values: { items: 279900, discount: 200, shipping: 0, fee: 0, tax: 0, total: 279700 },
};
const lamp = {
  databaseId: 1, name: 'Lamp', slug: 'lamp', type: 'SIMPLE',
  price: '$1,398.50', regularPrice: '$1,399.50', salePrice: '$1,398.50', onSale: true,
};

function check(product) {
  const offer = productSchema(product, 'USD', 'https://example.invalid/lamp').offers;
  const regular = parsePrice(product.regularPrice);
  const current = parsePrice(product.salePrice);
  if (regular == null || current == null || current !== offer?.price ||
      offer.priceCurrency !== 'USD') return compare(expected, null);

  // The offer publishes a unit price. The quote includes two units.
  try {
    const items = decimal(String(regular), 'USD') * 2;
    const total = decimal(String(offer.price), 'USD') * 2;
    return compare(expected, {
      ...expected,
      values: { items, discount: items - total, shipping: 0, fee: 0, tax: 0, total },
    });
  } catch {
    return compare(expected, null);
  }
}

it('checks a grouped sale price from offer markup to a two-item pickup', () => {
  expect(formatMoney(parsePrice(lamp.salePrice), 'USD', 'en-US')).toBe('$1,398.50');
  expect(check(lamp).verdict).toBe('MATCH');
});

it('catches a missing discount even when the amount due stays the same', () => {
  const result = check({ ...lamp, regularPrice: lamp.salePrice });
  expect(result).toMatchObject({ verdict: 'DIFF', payableDelta: 0 });
  expect(result.changes.map(change => change.field)).toEqual(['items', 'discount']);
});

it('requires review when the sale price is absent', () => {
  expect(check({ ...lamp, salePrice: null }).verdict).toBe('REVIEW');
});
