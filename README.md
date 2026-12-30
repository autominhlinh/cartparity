# CartParity

**Catch checkout changes that a total-only test misses.** [Try a $95 cart](https://autominhlinh.github.io/cartparity/kit.html) or [verify a fix in your project](KIT.md).

A shopper loses $5 in discounts and gets $5 off shipping. The total stays the same. Keep the original promise, reproduce the failure and check the retest against that same promise.

```sh
npx cartparity@0.11.0 doctor
npx cartparity@0.11.0 init quote
npx cartparity@0.11.0 verify-fix cartparity-quote/evidence.json --html report.html
```

Use Node 22+ and a fresh folder. Doctor may return 2 in an empty folder. The supplied example should return MATCH. Replace `quote` with `medusa`, `saleor`, `vendure`, `hydrogen` or `woocommerce` for a specific test. Preview with `init saleor --dry-run`. The starters use invented observations. For real coverage connect your own test helper as shown in the [guide](KIT.md).

## Explore a checkout

**[Try the cart regression playground](https://autominhlinh.github.io/cartparity/playground.html)** · 30 offline cases. Remove a cup, check the coupon, and keep the failing condition as a Playwright test. [Run the same shopping steps in a disposable WooCommerce shop](PLAYGROUND.md).

`npx cartparity@0.11.0 reproduce coupon-threshold` deliberately returns DIFF (exit 1). Export it with `npx cartparity@0.11.0 export playwright`.

**[Both carts cost $30. Where did the coupon go?](https://autominhlinh.github.io/cartparity/woo.html)** See how free shipping can conceal a missing discount. Compare the agreed price with the Store API and the Cart Block independently.

[Try CartParity in two existing Vitest suites](examples/stores/README.md). Catch a lost sale discount in Nuxt WooCommerce or compare a catalog and cart in Shopify UCP CLI's local mock.

[Reproduce three storefront bugs in the Merchant Compatibility Lab](examples/merchants/README.md). Trace a double minus in Vendure, a missing free price in Medusa and a 100-fold currency mismatch in Saleor.

Run `npx cartparity@0.11.0 demo` with Node 22 or later. Expect one match and two intentional differences. No store, source checkout or account needed.

[Start a Playwright test](WOO.md) with `npx cartparity@0.11.0 init playwright`. The [local QIT starter](WOO.md#prepare-a-local-qit-test-package) needs a disposable WooCommerce shop.

**[Where did the coupon go?](https://autominhlinh.github.io/cartparity/journey.html)** A buyer accepts $30, sees $33 after entering contact details, then sees $30 again. [Trace the first change](JOURNEY.md) with Playwright, the CLI, an Action or a read-only MCP tool. Try `node cli.mjs journey docs/journey.json` from this checkout. Exit 1 is the expected result.

**[Which cup changed?](https://autominhlinh.github.io/cartparity/handoff.html)** Two blue cups and one red become one blue and two red. The total stays at $34. Check the requested basket against the store response and the page the buyer actually sees.

[Try the agent kit](AGENT-KIT.md) · [Map a WooCommerce cart or custom theme](COMPATIBILITY.md) · [Compare with Playwright](BENCHMARK.md#one-cart-two-browser-checks)

A store and a shopping agent both quote **$13**. One has a $5 service fee and a $5 discount. Checking the total alone misses both.

**[Compare the two quotes](https://autominhlinh.github.io/cartparity/)** and choose **Hidden by a discount**. Open **Agent result** to see the two changed lines. Choose **Different delivery** to see why a higher total can be inconclusive.

## Try two real integrations

[Run the WooCommerce and UCP examples](examples/README.md). A shipping charge disappears from the Cart Block while the total stays right. A flower shop returns the expected $28 basket but leaves delivery unpriced. Start with `node examples/try.mjs` from this checkout.

## Test a shopping agent

[Open the practice store](https://autominhlinh.github.io/cartparity/storefront.html) and pick a buyer request. Build the cart, compare the final quote and decide whether to ask for confirmation, get a new quote or refresh missing evidence. All 16 missions use invented products. Nothing can be purchased.

To try the scripted examples in an empty project, use Node.js 22 or later.

```sh
npm install cartparity@0.11.0
npx --offline cartparity lab benchmark
```

The total-only rule misses 9 of 16 cases. The line-by-line rule gets all 16 right on this public exercise. [Read the benchmark limits](BENCHMARK.md) or [score your own agent's answers](STORE.md).

## Did the buyer agree to this cart?

[Try Before you pay](https://autominhlinh.github.io/cartparity/safety.html) · [Snapshot format](SAFETY.md) · [Local store trial](BENCHMARK.md)

Switch the cup from blue to red. The total stays at $27. CartParity flags the substitution. Remove the stock count and the result changes to REVIEW.

Use `cartparity --preflight first.json current.json` for fresh snapshots. The same check runs in the GitHub Action and the read-only MCP tool `check_checkout_changes`. No result authorizes payment.

## Test a checkout in 0.11.0

[Read a WooCommerce cart, call the MCP server or add a CI check](INTEGRATIONS.md). The classic cart trial covers a guest basket before and after a coupon. An independent storefront integration is still needed to validate other configurations.

[Download the release](https://github.com/autominhlinh/cartparity/releases/tag/v0.11.0) or use the browser. The local server and CLI require Node 22 or later. No global configuration is needed.

[Read the coupon field note](https://autominhlinh.github.io/cartparity/discount.html) · [Agent Skill](skills/cartparity-checkout/SKILL.md) · [MCP bundle](https://github.com/autominhlinh/cartparity/releases/download/v0.11.0/cartparity-0.11.0.mcpb)

The checkout skill includes its own two fixtures and a local comparison script. It works with Node 22+ and needs no server. The MCP bundle includes eleven read-only tools, including `verify_checkout_fix` for a three-way retest. Inspect the [manifest](manifest.json) before use.

## Use it offline

Download [index.html](https://raw.githubusercontent.com/autominhlinh/cartparity/main/docs/index.html) with **Save link as** and open the file locally. All the code is inside. No extension or account is needed. The hosted page makes a normal request to GitHub Pages when opened. The comparison runs in your tab. The app has no analytics, upload endpoint or persistent storage.

- **Enter amounts** lets you transcribe two receipts. Use the same products, delivery service, offer rules, buyer class, tax region and time window. Enter a positive discount and the actual payable amount. Confirm the conditions before comparing.
- **Import JSON** accepts two local projections. Try [store.json](docs/store.json) and [agent.json](docs/agent.json). Remove customer and order information before preparing a quote. Keep real data out of issues, CI and screenshots.
- **Download result** saves only the decision and relevant differences. The amounts themselves may still be confidential.

## Run the CLI

With Node.js 22 or later, clone or unzip this project and run the following from its directory. No runtime dependencies are needed.

```sh
node cli.mjs docs/store.json docs/agent.json
```

The sample intentionally exits **1**. Change the second path to `docs/store.json` for an identical pair.

| Exit | Decision | Next step |
| --- | --- | --- |
| 0 | MATCH | The six amounts agree in the supplied context. |
| 1 | DIFF | Inspect changed lines, including offsetting differences. |
| 2 | REVIEW | Fix the input or obtain equivalent quotes. |

No verdict approves an order. Two sources can agree and both be wrong.

## Integrate with a test or an agent

Use the npm package above, or run `npm pack --ignore-scripts` in this checkout to test local changes. The package includes TypeScript declarations. The same functions are available directly from `core.mjs` and `playwright.mjs` in this checkout.

```ts
import {compare, parseQuote, type Result} from 'cartparity';
import {compareLocators} from 'cartparity/playwright';

const result: Result = compare(parseQuote(storeText), parseQuote(agentText));
if (result.verdict === 'DIFF') console.table(result.changes);

// Each test element contains only one stripped quote as JSON text.
const current = await compareLocators(
  page.getByTestId('store-quote'), page.getByTestId('agent-quote')
);
expect(current.verdict).toBe('MATCH');
```

Catch parser exceptions as REVIEW. Use only trusted local fixture paths and test selectors. Never let an agent submit payment based on a comparison.

## Reproduce

```sh
node build.mjs
node test.mjs
node blocks-test.mjs
node verify.mjs
node safety-test.mjs
node shop-test.mjs
```

For the browser checks, install the Python Playwright package in an isolated environment and set `CHROME_BIN` to a local Chromium executable, or install Playwright's Chromium. Run `python browser.py` with assertions enabled. Set `CARTPARITY_RESULTS` to an empty output directory outside the checkout to retain screenshots and results. See [benchmark notes](BENCHMARK.md) for the locator trial.

## Boundaries

The quote comparator runs offline. The optional WooCommerce connector makes same-origin cart reads on an authorized test shop. The classic and blocks cart helpers read a test page and a supplied Store API snapshot. It cannot confirm product identity, calculate tax liability or process a payment. WooCommerce and UCP support covers the [specific stripped formats](FORMAT.md). Per-product price allocation, full protocol validation, live foreign exchange and tax rounding policies remain out of scope.

[Report a reproducible case](REPORT.md) · [Contribute](CONTRIBUTING.md) · [Release process](PUBLISHING.md) · [MIT license](LICENSE.txt)
