# Did the shopper get the discount?

A $30 cup ships for $3. The customer has a $3 coupon. The total is $30. Lose the coupon and display free shipping by mistake and the same $30 still looks right.

## Run a test without a shop

Use Node 22 or newer in an empty directory. The first command runs three local controls. Expect MATCH, DIFF and DIFF. Exit 0 means all three controls behaved as expected. Downloading a package or browser needs network access.

```sh
npx cartparity@0.11.0 demo
npx cartparity@0.11.0 init playwright
cd cartparity-playwright
npm install --ignore-scripts
npx playwright install chromium
npx cartparity doctor
npm test
```

Read the starter before installing. Each init command creates a new folder or refuses an existing path. Doctor checks Node and resolves packages from the current directory without starting a browser. Exit 2 means prerequisites are missing. The CTRF reporter is optional outside QIT.

The test intercepts every request. It checks the agreed prices, changes only the rendered discount and shipping, then hides a shipping row. The sequence is MATCH, DIFF and REVIEW. Inspect the attached cart.html in a local Playwright report. To see the failure from a real regression, change the second assertion to expect MATCH in this disposable example. Revert that edit afterwards.

## Use a disposable WooCommerce shop

Use a new guest context on your own test installation. Disable service workers, traces, screenshots and videos. Provision the fixture separately and wait for the Cart Block to finish recalculating. The connector does not create products, change the cart, navigate, place orders or make a payment. It reads the rendered page and performs two same-origin GET requests to [the current cart](https://developer.woocommerce.com/docs/apis/store-api/resources-endpoints/cart/). The browser sends its guest cookies. A store may update its session. Never run on a live shop.

```js
import {test, expect} from '@playwright/test';
import {checkWoo, wooReport} from 'cartparity/woo';

export async function checkSampleCart(page) {
  const expected = {
    product: 'Sample cup', sku: 'demo-cup', quantity: 1,
    items: 3000, shipping: 300, fee: 150, discount: 300, tax: 0, total: 3150,
    coupon: 'test30', service: 'Ground', feeLabel: 'Handling'
  };
  const result = await checkWoo(page, {
    origin: 'http://127.0.0.1:8080', environment: 'local', expected
  });
  await test.info().attach('cart.html', {body: wooReport(result), contentType: 'text/html'});
  expect(result.verdict).toBe('MATCH');
}
```

The origin is a fixed test setting. Never derive it from the open tab. For an explicitly authorized HTTPS staging origin set `environment: 'staging', authorized: true` and use a test account without real shopper data. This is a declaration by the caller. The tool cannot verify ownership. Reject unexpected redirects in your browser setup.

Use an English Cart Block at a root installation, USD cents, tax-exclusive prices, one simple product and at most one coupon, fee and selected paid rate. Set absent labels to null and amounts to zero. A paid rate must have its own visible row labeled with the service name. A zero tax with no tax row is allowed. Variants, mixed baskets, tax-inclusive themes, localized labels and other shipping layouts need a custom projection. Use [the integration guide](COMPATIBILITY.md) for those. Two matching samples reduce timing errors. They cannot prove the absence of an earlier transient change.

| Outcome | Meaning | Next step |
| --- | --- | --- |
| MATCH | Both samples agree with the fixture | Keep the check. Stop before payment. |
| DIFF | An observed field differs | Compare the api and page lists. Inspect the first wrong value locally. |
| REVIEW | Missing, unsupported or changing evidence | Check readiness, the fixture and the visible labels. Never accept this as a pass. |

The report contains fixed labels and field names. It omits prices, coupon codes, names, addresses, responses and URLs. Keep Playwright output, exception logs, identifiers and credentials private. The generic test runner can record paths and failure details separately.

## Prepare a local QIT test package

```sh
npx cartparity@0.11.0 init qit
cd cartparity-qit
npm install --ignore-scripts
npx playwright install chromium
```

1. On a loopback-only test shop enable coupons, pretty permalinks and the Cart Block at /cart/. Set the default guest location to your store base, USD and no tax. Enable one $3 flat rate named Ground for that location. Provide one non-taxable $1.50 Handling fee with your test extension.
2. Create a physical Sample cup with SKU demo-cup for $30. Create a fixed-cart test30 coupon worth $3 with a $30 minimum. Record the product ID locally.
3. Set QIT_SITE_URL to the exact loopback HTTP origin with port, CARTPARITY_PRODUCT_ID to the positive product ID and CARTPARITY_LAB to disposable. In the generated folder run `npm test`. A fresh guest session adds one cup and applies the coupon using the Store API. The test expects $31.50. Discard the test store after use.
4. Check results/ctrf.json and results/blob. For a [QIT test package](https://qit.woo.com/docs/test-packages/), substitute your own extension namespace, provision the same fixture in the isolated environment and make those settings available to the runner. The manifest runs npm test with external networking disabled. This starter does not install or seed WordPress. Do not upload the package or results by default.

Local verification used WooCommerce 11.4.1, WordPress 7.2 and Chromium-based Chrome. The manifest was checked against [QIT CLI schema edd9df5](https://github.com/woocommerce/qit-cli/blob/edd9df5e21ecf278a0cd95d1e26f24f14331a4b3/src/src/PreCommand/Schemas/test-package-manifest-schema.json). The Playwright command and both report formats were exercised locally. The QIT CLI, Docker orchestration and hosted service remain unverified.

## Give a coding agent one job

> Reproduce this in the disposable cart. Keep the agreed fixture fixed. Show which side first differs and which fields changed. If the evidence is incomplete, stop and list the missing observation. Propose the smallest fix in a test branch. Rerun the original control and the failing case. Do not change prices, remove assertions, approve an order, deploy or share raw records.

Start with [the agent guide](AGENT-KIT.md). To report a result, [open a technical issue](https://github.com/autominhlinh/cartparity/issues) with the version, outcome and a fictional reproduction. Say whether this was your first or a repeat run. Leave out store names, URLs, recordings and customer details.
