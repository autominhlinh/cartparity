import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { compare, decimal } from 'cartparity';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import path from 'node:path';

const project = process.argv[2];
const fixed = process.argv.includes('--expect-fixed');
const root = path.resolve('source');
const bundled = path.resolve('fixture.mjs');

// Compile only the selected public modules. Stub the surrounding layout in the
// Vendure order view, keeping OrderDetail, Price and locale mapping intact.
async function fixture(entry) {
  const vendure = project === 'vendure';
  const imports = {
    '@/features/pricing/price': 'src/features/pricing/price.tsx',
    '@/platform/i18n/locale-utils': 'src/platform/i18n/locale-utils.ts',
    '@lib/util/inventory': 'apps/storefront/src/lib/util/inventory.ts',
  };
  await build({
    stdin: { contents: entry, resolveDir: root }, bundle: true, platform: 'node',
    format: 'esm', jsx: 'automatic', outfile: bundled, external: ['react', 'react/*'],
    plugins: [{ name: 'merchant-fixture', setup(api) {
      api.onResolve({ filter: /.*/ }, ({ path: key }) => {
        if (Object.hasOwn(imports, key)) return { path: path.join(root, imports[key]) };
        if (vendure && !key.startsWith('.') && key !== 'react/jsx-runtime')
          return { path: key, namespace: 'layout' };
      });
      api.onLoad({ filter: /.*/, namespace: 'layout' }, () => ({ contents: `
        export const use = data => data;
        export const useLocale = () => 'en';
        export const useTranslations = () => key => key;
        export const formatDate = () => 'fixture';
        const Wrap = ({children}) => children ?? null;
        export default Wrap;
        export { Wrap as ChevronLeft, Wrap as Button, Wrap as Card, Wrap as CardContent,
          Wrap as CardHeader, Wrap as CardTitle, Wrap as Badge, Wrap as Separator,
          Wrap as Link, Wrap as OrderStatusBadge };
      ` }));
    }}],
  });
  return import('./fixture.mjs');
}

function quote(currency, items, discount = 0) {
  return {
    format: 'quote', currency, lines: [{ sku: 'fixture', quantity: 1 }],
    context: { market: 'sample', buyer: 'guest', delivery: 'pickup', promotion: 'fixture',
      window: 'demo', policy: 'shared', taxMode: 'exclusive', expectedCurrency: currency },
    values: { items, discount, total: items - discount, shipping: 0, tax: 0, fee: 0 },
  };
}

let checks = 0;
function expect(label, left, right, expected, delta) {
  const result = compare(left, right);
  assert.equal(result.verdict, expected, label);
  if (delta !== undefined) assert.equal(result.payableDelta, delta, label);
  console.log(label, result.verdict);
  checks++;
}

async function vendure() {
  const { OrderDetail } = await fixture(
    "export {OrderDetail} from './src/features/account/routes/orders/[code]/order-detail.tsx';"
  );
  function shown(discount) {
    const order = { code: 'fixture', state: 'Delivered', currencyCode: 'USD', lines: [],
      subTotalWithTax: 2000, shippingWithTax: 0, totalWithTax: 2000 + discount,
      discounts: [{ description: 'Coupon', amountWithTax: discount }] };
    const html = renderToStaticMarkup(React.createElement(OrderDetail, {
      orderPromise: { data: { orderByCode: order } },
    }));
    return html.replace(/<[^>]*>/g, '').split('Coupon')[1]?.split('total')[0];
  }
  const read = text => /^-\$\d+\.\d{2}$/.test(text)
    ? quote('USD', 2000, decimal(text.slice(2), 'USD')) : null;
  const reference = quote('USD', 2000, 500);
  const observed = shown(-500);
  assert.equal(observed, fixed ? '-$5.00' : '--$5.00', 'Recheck the signed discount when updating Vendure');
  expect('Rendered order discount', reference, read(observed), fixed ? 'MATCH' : 'REVIEW', fixed ? 0 : undefined);
  expect('Control with one minus', reference, read('-$5.00'), 'MATCH', 0);
  expect('Control with a smaller discount', reference, read('-$4.99'), 'DIFF', 1);
}

async function medusa() {
  const { getProductPrice, toUcpProduct } = await fixture(`
    export {getProductPrice} from './apps/storefront/src/lib/util/get-product-price.ts';
    export {toUcpProduct} from './apps/storefront/src/lib/ucp/ucp.ts';
  `);
  function prices(amount) {
    const variant = { id: 'one', calculated_price: { calculated_amount: amount,
      original_amount: 25, currency_code: 'usd', calculated_price: { price_list_type: 'sale' } } };
    const product = { id: 'demo', variants: [variant] };
    const catalog = toUcpProduct(product, 'usd', 'https://example.invalid/demo');
    const display = getProductPrice({ product, variantId: 'one' }).variantPrice;
    const price = catalog.variants[0]?.price;
    assert.equal(price.currency, 'USD');
    assert.equal(catalog.variants[0].id, variant.id);
    const amountShown = display?.calculated_price_number;
    return [quote('USD', price.amount), amountShown == null ? null :
      quote('USD', decimal(String(amountShown), 'USD'))];
  }
  const [free, missing] = prices(0);
  assert.equal(free.values.total, 0);
  if (!fixed) assert.equal(missing, null, 'Recheck free variant display when updating Medusa');
  expect('Free variant display vs UCP', free, missing, fixed ? 'MATCH' : 'REVIEW', fixed ? 0 : undefined);
  const [catalog, display] = prices(19.99);
  expect('Sale price from product page and UCP', catalog, display, 'MATCH', 0);
  expect('Control with a one-cent change', catalog, quote('USD', 2000), 'DIFF', 1);
}

async function saleor() {
  const { getCheckoutPayAmountInCents: convert } = await fixture(
    "export {getCheckoutPayAmountInCents} from './src/checkout/lib/payment/checkout-pay-amount.ts';"
  );
  for (const [currency, major, minor] of [['JPY', 500, 500], ['VND', 35000, 35000],
    ['KRW', 1200, 1200], ['USD', 42.5, 4250]]) {
    const actual = convert({ totalPrice: { gross: { currency, amount: major } } });
    const changed = !fixed && currency !== 'USD';
    expect('Elements option ' + currency, quote(currency, minor), quote(currency, actual),
      changed ? 'DIFF' : 'MATCH', changed ? minor * 99 : 0);
  }
  assert.equal(convert({ totalPrice: { gross: null } }), null);
  expect('Missing checkout total', quote('USD', 4250), null, 'REVIEW');
}

const suites = { vendure, medusa, saleor };
assert.ok(Object.hasOwn(suites, project));
await suites[project]();
console.log(project, checks, 'expectations met');
