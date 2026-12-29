# CartParity

A store and a shopping agent both quote **$13**. The agent has added a $5 service fee and a $5 discount. Would your checkout test notice?

[Compare quotes in your browser](https://autominhlinh.github.io/cartparity/) · [Input guide](FORMAT.md) · [Benchmark](BENCHMARK.md)

Choose **Hidden by a discount**. Look at the two highlighted lines, then open **Agent result**. Switch to **Different delivery** to see why a higher total can be inconclusive.

## Test a checkout in 0.2.0

[Read a WooCommerce cart, call the MCP server or add a CI check](INTEGRATIONS.md). The classic cart trial covers a guest basket before and after a coupon. An independent storefront integration is still needed to validate other configurations.

[Download the release](https://github.com/autominhlinh/cartparity/releases/tag/v0.2.0) or use the browser. The local server and CLI require Node 22 or later. No global configuration is needed.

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

Run `npm pack --ignore-scripts` locally and install the resulting tarball into your test project. The package includes TypeScript declarations. The same functions are available directly from `core.mjs` and `playwright.mjs` in this checkout.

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
node verify.mjs
```

For the browser checks, install the Python Playwright package in an isolated environment and set `CHROME_BIN` to a local Chromium executable, or install Playwright's Chromium. Run `python browser.py` with assertions enabled. Set `CARTPARITY_RESULTS` to an empty output directory outside the checkout to retain screenshots and results. See [benchmark notes](BENCHMARK.md) for the locator trial.

## Boundaries

This is an offline comparator of declared amounts. The classic cart helper reads a test page and a supplied Store API snapshot. It cannot confirm product identity, calculate tax liability or process a payment. WooCommerce and UCP support covers the [specific stripped formats](FORMAT.md). Per-product price allocation, full protocol validation, live foreign exchange and tax rounding policies remain out of scope.

[Report a reproducible case](REPORT.md) · [MIT license](LICENSE.txt)
