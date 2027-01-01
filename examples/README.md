# Can I trust this cart?

A customer sees the total jump from $27.90 to $33.40. Shipping went up by $5 and tax by 50 cents. Can you tell if the page showed the shipping charge? A shopping agent gets a matching $28 basket. Can it quote a delivered price?

Try both questions with Node 22 or 24 from the CartParity checkout.

```sh
node examples/try.mjs
```

This runs 17 WooCommerce and 20 flower shop controls with no account, network or installation. The cases include a wrong shipping tax and two price errors that cancel out. An unexpected decision exits nonzero. The browser and upstream server runs below are separate.

For the npm package run `npm install --ignore-scripts --save-exact cartparity@0.11.0` in an empty project, then `node node_modules/cartparity/examples/try.mjs`. For a new browser test see [the WooCommerce starter](../WOO.md).

## Did the shop save my shipping choice?

A rose ships free. The second parcel has no selection yet. The checkout can still show a zero delivery row. Ask about the other parcel before promising free delivery.

Run `node examples/shipping-test.mjs` from the repository. For [the pinned UCP server](https://github.com/Universal-Commerce-Protocol/samples/tree/34c6ca8cbb03f42aeb1af40a5ca536580958c04b), use the Python setup below and run `"$PY" -IB "$CP/examples/checkout.py"` from its clean `rest/python/server` directory. The test seeds its own rates, reads back six updates and checks the previous selection after a rejection.

| Choices | Delivery rows in cents | Basket | Decision |
| --- | --- | --- | --- |
| Standard, undecided | 0 | $18 | REVIEW |
| Standard, Standard | 0, 0 | $18 | FREE_SELECTED |
| Standard, Express | 0, 1500 | $33 | MIXED |

Moving 100 cents from one row to the other keeps the sum. The test expects REVIEW. This sample emits rows in group order. Other providers may aggregate charges differently.

```js
import {readShipping} from './docs/shipping.mjs'
const result = readShipping(freshProjection, {source:'ucp-sample',currency:'USD'})
```

Supply a complete fresh projection and an independently known USD or EUR currency. The reader assumes additive rows for these two pinned producers. It cannot establish freshness or authorize payment.

### Shopware

The [Playwright test](cartparity.spec.ts) uses the [plugin acceptance suite](https://github.com/shopware/agentic-commerce/tree/f3bbcf7f870ccc7a31f9b8e0a6ea2204c2f74005/tests/acceptance) on a disposable Shopware 6.7.17.1 instance. It creates two EUR rates, selects the second, reads the saved checkout, submits an unavailable option and reads again. No order is submitted. The test checks gross totals before excluding included tax from the additive projection. Use the [shopware job](../.github/workflows/checks.yml) on a fresh Linux runner with Docker. The bootstrap installs a shop with throwaway credentials. Never point it at an existing installation.

The [first CI run](https://github.com/autominhlinh/cartparity/actions/runs/53085034583/job/164383341836) stopped before fulfillment because the plugin’s blocker review dates expired on 2026-12-31. This focused test runs the signer, shop setup and fulfillment specs separately. It does not certify the upstream release checklist.

For the smaller mapper test, use a separate Composer project with shopware/core 6.7.17.1, ucp-php-sdk/core 1.0.0-rc1 and phpunit/phpunit 11.5.58. Pass its directory and the pinned plugin checkout as absolute paths. The commands below use PHP 8.4 with intl and sodium enabled by the launcher. Browser mode needs Python Playwright and Chrome.

```sh
node examples/shopware-test.mjs "$DEPENDENCIES" "$PLUGIN"
python -IB examples/checkout.py --browser "$DEPENDENCIES" "$PLUGIN"
```

The mapper test uses fixed carts and a stub context. The browser intercepts all requests. Neither replaces the saved checkout test.

## WooCommerce and Playwright

Use a new guest context on a disposable English Cart Block store. Disable outgoing mail, external requests and payment. Set prices and displays to USD excluding tax. Use a single package with two taxable flat rates. Set the tax to 10% for both the discounted items and shipping.

- Add two units of one $12 variation with SKU `cup-blue` and option `Colour: Blue`. Apply fixed cart coupons `mugtest` ($2) and `second` ($1). Add an untaxed $1.50 fee named `Handling`.
- Select Ground, reload the cart, wait for recalculation and read the [Store API cart](https://developer.woocommerce.com/docs/apis/store-api/resources-endpoints/cart/) through the same browser context. Repeat for Express. Use your fixture's configured IDs in place of `flat_rate:1` and `flat_rate:2`.
- Keep the expected numbers independent of the response. [The reader](woo-shipping.mjs) checks the selected rate, shipping tax, component totals and grand total against the fixture. It reads the two visible amounts separately. The DOM check only recognizes a single visible English label and price for each row.

| Service | Shipping | Shipping tax | All tax | Estimated total |
| --- | ---: | ---: | ---: | ---: |
| Ground | $3.00 | $0.30 | $2.40 | $27.90 |
| Express | $8.00 | $0.80 | $2.90 | $33.40 |

```js
import assert from 'node:assert/strict';
import {checkShipping, fixture} from './examples/woo-shipping.mjs';

// In your guest test, after selecting Ground and waiting for a settled cart
const expected = fixture('Ground', 'flat_rate:1');
const result = await checkShipping(page, cartResponse, expected);
console.log(result);
assert.equal(result.api, 'MATCH');
assert.equal(result.total, 'MATCH');
assert.equal(result.shipping, 'MATCH', 'The buyer needs an itemized shipping amount');
```

**What we saw.** On WordPress 7.2 and WooCommerce 11.4.1, both API checks and both visible totals matched. The final assertion above failed. The Shipping wrapper had no children, even after adding a synthetic US shipping address. In each run the client store had two rates and one selection. We used a local copy with its own JS and CSS, blocked external requests and skipped fonts and images.

### Why the shipping row disappeared

Our cart used the [PHP fallback for an order summary without a subtotal block](https://github.com/woocommerce/woocommerce/blob/11.4.1/plugins/woocommerce/src/Blocks/BlockTypes/Cart.php#L186-L202). Its shipping wrapper had `data-block-name="woocommerce/cart-order-summary-shipping-form-block"`. The [registered block name](https://github.com/woocommerce/woocommerce/blob/11.4.1/plugins/woocommerce/client/blocks/assets/js/blocks/cart/inner-blocks/cart-order-summary-shipping/block.json) omits `-form`.

[probeFallback](woo-shipping-test.mjs) changes just that attribute in one intercepted HTML response. It then removes the route and reloads the unmodified page. This is a diagnostic for this fallback only. It makes no change to WordPress. Use a disposable local guest cart with the same test data, no payment gateways, no external access, service workers blocked and exactly one fallback marker. The test only accepts a local IPv4 loopback HTTP cart URL of the form `/?page_id=123`. Its readiness checks assume a quiet local store.

```js
import {probeFallback} from './examples/woo-shipping-test.mjs';

// Same page and fixture as above, in a separate test without the failing assertion
const {original,renamed,restored} = await probeFallback(page, cartResponse, expected);
assert.deepEqual([original.shipping,renamed.shipping,restored.shipping], ['REVIEW','MATCH','REVIEW']);
assert.ok([original,renamed,restored].every(x => x.api === 'MATCH' && x.total === 'MATCH'));
```

Both services showed that exact sequence. The middle load showed $3.00 or $8.00. The other two loads had no readable shipping amount. The API check used the same captured quote throughout each sequence. We did not test every template or a live store.

A different label, ambiguous markup or a missing amount returns `REVIEW`. A readable but incorrect charge returns `DIFF`. The example checks the displayed amount. It cannot establish the service name in the UI or detect visual occlusion. Adjust the selectors and amounts for your fixture. Never fill in a missing amount from the JavaScript store.

For a quick browser run with Playwright and Chromium already installed, save this as an `.mjs` file beside `examples/`. It uses a blank page. The seven cases include a wrong amount and a hidden row.

```js
import {chromium} from 'playwright';
import {browserControls} from './examples/woo-shipping-test.mjs';

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.context().setOffline(true);
  console.log(await browserControls(page));
} finally {
  await browser.close();
}
```

## UCP flower shop

Use a fresh checkout of the [UCP Python example server](https://github.com/Universal-Commerce-Protocol/samples/tree/34c6ca8cbb03f42aeb1af40a5ca536580958c04b/rest/python/server) (Apache-2.0). The [runner](ucp-run.py) uses its test setup and in-process HTTP client with a temporary database. It does not start a public server. No merchant account, checkout or credentials are needed.

Start in the CartParity checkout with Git, Node, Python 3.12 and uv available. This shell example places the sample source and environment in a fresh temporary directory. Review the pinned upstream code before running it.

```sh
CP="$PWD"
LAB=$(mktemp -d)
git clone https://github.com/Universal-Commerce-Protocol/samples.git "$LAB/samples"
cd "$LAB/samples"
git checkout --detach 34c6ca8cbb03f42aeb1af40a5ca536580958c04b
cd rest/python/server
uv venv --no-project --python 3.12 "$LAB/env"
PY="$LAB/env/bin/python"
uv pip install --python "$PY" --only-binary :all: \
  fastapi==0.170.3 'uvicorn[standard]==0.58.0' pydantic==2.14.4 \
  absl-py==2.5.1 sqlalchemy==2.1.10 aiosqlite==0.22.1 greenlet==3.5.6 \
  click==8.1.7 ucp-sdk==0.4.6 shortuuid==1.0.13 httpx==0.29.0 \
  cryptography==51.0.1 pytest==9.2.0 respx==0.23.1 http-message-signatures==2.0.1
"$PY" -B "$CP/examples/ucp-run.py"
```

On Windows the environment's interpreter is under `Scripts/python.exe`. The runner uses the sample's existing test helpers, so the install skips its optional code generation tooling. The sample must be clean and at the pinned revision.

| What the agent asked for | What the test received | Merchandise | Full handoff |
| --- | --- | --- | --- |
| Two roses and one tulip | $28.00, correct quantities | MATCH | REVIEW |
| Two roses with TEN | $18.00 after 10% off | MATCH | REVIEW |
| Two roses and one tulip | One rose and one tulip | DIFF on quantity | REVIEW |
| Two roses with TEN | Two roses at $20.00 | DIFF on discount | REVIEW |
| Two roses and one tulip | Totals removed after capture | REVIEW | REVIEW |

The first four rows use four actual `POST /carts` responses from the sample. The two differences are deliberate changes to the submitted request. Only the fifth row modifies the response. The [reader](ucp-basket.mjs) is specific to these two products, USD, version `2026-04-08` and the TEN offer. It compares by product ID and rejects ambiguous totals. The test covers this sample only. It cannot certify UCP conformance.

The basket can agree down to the cent while shipping, fees, tax and the buyer view remain unverified. The handoff stays in review. Every result has `paymentAuthorized: false`.

## Weekly compatibility check

[Open the last runs](https://github.com/autominhlinh/cartparity/actions/workflows/commerce-compatibility.yml) and select a run to see the three revisions in its summary. It runs on Tuesdays at 05:37 UTC. You can reproduce it with Python 3.11+ and Node 22+.

```sh
node examples/try.mjs
python3 -I -B examples/check-upstream-test.py
python3 -I -B examples/check-upstream.py
```

The first two commands run offline. The last reads public GitHub sources at resolved commits. It needs no account or token. It never imports or executes downloaded code.

| Finding | Next step |
| --- | --- |
| WooCommerce `KNOWN #72796` | The stable release or development branch still contains the [fallback mismatch](https://github.com/woocommerce/woocommerce/issues/72796). Keep the shipping row in review. |
| WooCommerce `REGISTERED NAME` | The fallback uses the registered name. Rerun the browser test on an untouched legacy cart to verify what shoppers see. |
| UCP `MATCH` | The sample still declares the expected protocol and cart capability, SDK range, test helpers, endpoint and flower prices. Use the pinned test above for actual HTTP behavior. |
| `REVIEW` | Check the named revision or retry if a download failed. Review changes before updating the fixture or pin. |

A green run means the observed source shapes are recognized. The known WooCommerce bug is reported separately. New or missing evidence fails the check. The workflow reads the latest stable WooCommerce release, WooCommerce trunk and the UCP sample's main branch. It never publishes packages, comments on issues or touches a store.

## Would the tests catch a wrong size or a lost penny?

[Run the Vitest and Jest comparisons](parity/README.md) against pinned selections from AgentryPoint and WCPOS. Try each suite with and without the extra checks, then inject a mistake into a temporary copy.

## Have a different result?

[Open an issue](https://github.com/autominhlinh/cartparity/issues/new) with the version, a tiny invented case and the expected and observed decisions. Leave out store URLs, screenshots of real orders, request bodies, addresses, tokens and session data.
