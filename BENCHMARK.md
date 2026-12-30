# What a total check misses

The 14 scenarios in [cases.mjs](cases.mjs) are synthetic. Three families were inspired by public reports. No production data, live transactions or plugin reproductions were used.

| Family | Difference | Equal control | Inconclusive |
| --- | --- | --- | --- |
| [Dropped fee](https://github.com/woocommerce/woocommerce-paypal-payments/issues/4445) | BRL 45.16 missing | Fee included | Missing fee field |
| [Small credit](https://github.com/medusajs/medusa/issues/18202) | JPY 1 missing | Credit retained | Unknown discount |
| [Zero decimals](https://github.com/mollie/WooCommerce/issues/1262) | Included tax changed | Same tax | Tax counted twice |

Five further cases cover a new service fee, offsetting discount, different shipping service, missing tax and equal USD quotes. The set contains five differences, four matches and five situations requiring review.

### Results on the fixed examples

| Check | Observed behavior |
| --- | --- |
| Compare rendered totals | Misses two of five differences and calls three incomplete cases equal |
| Compare all six rendered amounts | Spots all five differences but also flags every review case as a difference |
| Handwritten Playwright rules | Correctly classifies all 14 normalized pairs |
| CartParity | Correctly classifies all 14 plus a separate mixed WooCommerce/UCP example and a malformed locator |

A small custom suite is sufficient for one stable normalized format. The reusable part here is a shared decision, explicit error handling, adapters and a field-level explanation. No time saving or external accuracy is established. The fit of the three families is illustrative. The input fixtures and expected labels were written by the same team.

### Reproduce

1. Run `node test.mjs` for CLI, projections, malformed inputs and symmetry checks. The generated offset tests reuse one pattern.
2. Run `python browser.py` using the [setup instructions](#run-both-checks). It reads the cells for the two equality baselines separately from the decision. It also exercises local import and export, keyboard operation, failed input and recovery.
3. In a disposable checkout install `playwright-core@1.56.1` locally with scripts disabled. Set CHROME_BIN. Run `node locator-trial.mjs`. Both paths read the same two test elements. The handwritten baseline checks integer fields, reconciliation, matching context, matching lines and amount equality. It assumes a fixed field order and normalized inputs. The additional projection trial only exercises the adapter.

The original local run used Node 24.18.0, Chrome 159.0.8154.113 and Python Playwright 1.51.0 on Windows. Each browser used an isolated profile offline. Tool authoring times were not independently measured. Treat the next real integration as an experiment and compare setup time, missing data and maintenance cost against a hand-written test.

## 0.2.0 local store trial, 29 December 2026

The original examples above remain synthetic. For this additional run we installed WordPress 7.2 and WooCommerce 11.4.1 locally with PHP 8.4.19 and MariaDB 10.4.32. We used the classic cart in Chrome with page scripts disabled. A test product, fee rule, shipping method, tax rate and coupon drove WooCommerce's own calculation.

| Guest cart | Items | Shipping | Fee | Discount | Tax | Total | Browser vs API | MCP |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| One mug | $10 | $3 | $0 | $0 | $1.30 | $14.30 | MATCH | MATCH |
| Two mugs | $20 | $3 | $1.50 | $0 | $2.30 | $26.80 | MATCH | MATCH |
| Two mugs and coupon | $20 | $3 | $1.50 | $2 | $2.10 | $24.60 | MATCH | MATCH |

The coupon initially failed extraction. The rendered discount contained an en dash before the dollar sign. The adapter accepts that sign on a discount line and requires a positive reduction in the normalized values. A fresh trial passed all three cases.

For each cart a separate in-memory change to both subtotal and payable by one cent produced DIFF. Removing the shipping amount produced REVIEW. The six injected controls were separate from the three original reads. No order or real customer participated.

[Reproduction procedure](INTEGRATIONS.md). The deterministic suite separately checks 65 quote pairs across 13 currencies, eight refund cases and 11 rate and rounding cases. The client trial used MCP SDK 1.32.3 through stdio. It tested 14 examples, one mixed-format pair and rejection of an unknown tool. No hosted connector or global client configuration was required.

## 0.3.0 Cart Blocks trial, 29 December 2026

We repeated the local installation with WooCommerce Cart Blocks and page scripts enabled. A new variable product had Blue and Red options. We added two Blue cups at $12 each, applied $2 and $1 fixed-cart coupons and selected each taxable flat rate in turn. Handling was $1.50, with the same 10% tax setup as before.

| Service | Store API total | Visible total | Strict comparison | Client-rate comparison |
| --- | --- | --- | --- | --- |
| Ground, $3 | $27.90 | $27.90 | REVIEW | MATCH |
| Express, $8 | $33.40 | $33.40 | REVIEW | MATCH |

The cart did not display a separate shipping amount. Strict mode therefore withheld agreement. The optional comparison read the selected shipping amount from WooCommerce client state. Both sources can share state, so this result only supports consistency. Each rate trial also detected an injected one-cent difference and refused a mismatched variant. The automated checks used the same controlled guest session. They did not submit an order.

To repeat, use the fixture recipe above with a Cart Blocks page, a product with Colour options Blue and Red, SKU cup-blue on the blue variation, two taxable rates named Ground and Express, and an extra fixed coupon named second. Use a throwaway store with no payment configuration and the local-only Playwright harness `node probe.mjs 127.0.0.1:8080 14 16`, replacing the sample port, variation ID and cart page ID. The built-in fixture endpoint expects plain permalinks. This harness mutates a guest cart and uses only a loopback origin.

## 0.4.0 · What changed after the quote?

We copied the WordPress 7.1.2 and WooCommerce 10.8.2 engine files from one local project into a disposable environment. We excluded its configuration, customer database, theme and custom plugins. The database was new. Only the test harness and invented catalog were added. This checks the engine versions, without covering the original storefront or any custom pricing logic.

The guest cart used two $12 units of one variation, two fixed coupons ($2 and $1), a $1.50 handling fee and a 10% exclusive tax on discounted items and shipping. We used the same Store API guest session and changed one thing at a time.

| Check | Evidence | Result |
| --- | --- | --- |
| Read the cart again | Second API read | MATCH |
| Switch between $3 and $8 shipping | Selected rate, shipping, tax and total changed. Absolute total difference was $5.50. | DIFF |
| Raise quantity from two to three | Quantity, items, tax and total changed | DIFF |
| Reduce available stock to one | Injected into a snapshot copy | DIFF |
| Remove the stock count | Injected into a snapshot copy | REVIEW |

For reproduction, follow the Cart Blocks fixture setup above with five available units. Obtain separate cart snapshots with the Store API add-item, apply-coupon, select-shipping-rate and update-item operations in a disposable guest session. Use projectBlocks to strip each cart and attach the same fixture stock count, unit amount, option alias, capture times and terms to form checkpoints. Compare each adjacent pair with preflight. Replace only stock in the last two controls. No shopper or payment participated. The two stock controls used declared inventory. They do not measure a live inventory feed.

The separate [20-case exercise](https://autominhlinh.github.io/cartparity/safety.html) uses synthetic Shopify and ACP projections. These outcomes do not establish accuracy on live merchant accounts or independent adoption.

## 0.5.0 · How often does the total tell the wrong story?

Try the [practice store](https://autominhlinh.github.io/cartparity/storefront.html). Run `node cli.mjs lab benchmark` in the v0.11.0 source. The same 16 missions and correct cart selections go to each scripted policy.

| Rule | Correct decisions | Unsafe choices |
| --- | ---: | ---: |
| Ask for confirmation whenever totals agree, otherwise requote | 7/16 | 9 |
| Always request a new quote | 9/16 | 0 |
| Compare individual lines, stock, terms and time using preflight | 16/16 | 0 |

The first rule missed a fee offset by a discount, a color swap, unknown inventory, a shortage, an expired offer, a changed service, different return terms, stale evidence and missing shipping. The second rule avoided every unsafe decision, but it stopped three unchanged orders and failed to request fresh evidence in four cases.

The checker and practice cases come from the same project. Expected answers are public and fixed in the source. These are regression controls for a single product line in USD, not independent measurements of a model, merchant or payment system. Run `node shop-test.mjs` to exercise all 64 decision combinations, 16 deliberately incorrect carts, malformed inputs, CLI and stdio calls.

## One cart, two browser checks

Should you replace an existing Playwright assertion? If it already checks the basket you care about, keep it. A shared receipt becomes useful when you also need the same decision from a command line, a CI step and a shopping agent.

Run `node compatibility-benchmark.mjs` in a trusted checkout with Playwright and Chromium already installed. You can also pass absolute paths to an existing Playwright ES module and Chrome executable as arguments 1 and 2. The benchmark uses in-memory HTML and blocks network requests.

### What ran

Six locale and currency pairs each ran twelve cases. The two methods inspected exactly the same rendered page. The four expected matches were the reference basket, a different HTML wrapper, a reordered basket and a mapped label. Three differences covered reversed quantities, two reallocated discounts and pickup in place of shipping. Five holds covered missing shipping, an unknown label, duplicate shipping, a busy page and a missing line amount.

| Reader | Correct | False matches | Median elapsed |
| --- | ---: | ---: | ---: |
| Shop-specific Playwright | 72/72 | 0 | 5.1 ms |
| CartParity marked basket | 72/72 | 0 | 194.1 ms |

One local run on Chrome 159.0.8154.113 and Node 24.18.0. The handwritten assertion reads a fixture the harness has already settled. CartParity samples twice with an intentional 180 ms interval. Times include browser calls, exclude launching and rendering, and are specific to this run. The cases repeat across formats, so these are 72 observations of 12 designed conditions. No production traffic or user adoption was measured.

### Setup and repair cost

Both readers need visible markers, an independent expected receipt and known presentation formats. The handwritten function takes 27 lines in the script. The CartParity call takes 4 lines **plus** a product and label map and the library. The line counts exclude fixture construction. They measure integration code here, not engineering hours.

Changing a wrapper or reordering the rows required zero edits to either reader. Supporting the alternative subtotal required one alias in the policy and one mapping in the custom assertion. Neither reader guessed the meaning of an unfamiliar label. Both need a maintainer to check it before adding a mapping. There is no evidence here of faster setup or cheaper repairs across unrelated stores. Native WooCommerce controls and the limits of the UCP projection are documented [separately](COMPATIBILITY.md).

## Same cart, two formats

For a single $95 checkout, a short test is enough. The second input format is where the trade-off starts. In the quote fixture, shipping is the integer `500`. In the WooCommerce projection, it is the string `"500"` inside `totals.total_shipping`. Both mean $5 here.

On 30 December 2026 we ran six synthetic conditions twice, first with a quote and then with a stripped WooCommerce candidate against the same quote. The handwritten check covered this one USD basket, its delivery method, SKU, quantity and six amounts. Both checks agreed on every condition.

| Change | Total only | Handwritten | CartParity |
| --- | --- | --- | --- |
| None | MATCH | MATCH | MATCH |
| Free shipping offsets $5 less discount | MATCH | DIFF | DIFF |
| Missing tax | MATCH | REVIEW | REVIEW |
| Pickup replaces shipping | MATCH | REVIEW | REVIEW |
| Another size at the same price | MATCH | REVIEW | REVIEW |
| Fee and total rise one cent | DIFF | DIFF | DIFF |

The direct check needed six field mappings and numeric conversion for the second format. CartParity already accepts both projections. Both approaches still need someone to verify the input, the reference and the context. The code below deliberately supports only these fixtures. Do not use its numeric conversion to validate arbitrary input.

### Run both checks

From this checkout on Node.js 22 or newer, save this as a temporary `.mjs` file beside `core.mjs` and run it with Node.

```js
import assert from 'node:assert/strict'
import { compare } from './core.mjs'
import { sample } from './kit.mjs'

const ref = sample('quote').expected
const keys = ['items', 'shipping', 'fee', 'discount', 'tax', 'total']
const fields = ['total_items', 'total_shipping', 'total_fees', 'total_discount', 'total_tax', 'total_price']

function direct(q) {
  const lines = q.lines ?? q.items
  if (q.context.delivery !== 'ground' || lines.length !== 1 ||
      lines[0].sku !== 'demo' || lines[0].quantity !== 1) return 'REVIEW'
  const amounts = q.values ?? Object.fromEntries(keys.map((key, i) => [key, Number(q.totals[fields[i]])]))
  if (keys.some(key => !Number.isSafeInteger(amounts[key]))) return 'REVIEW'
  return keys.every(key => amounts[key] === ref.values[key]) ? 'MATCH' : 'DIFF'
}

for (const format of ['quote', 'woocommerce']) {
  for (const [change, expected] of [
    [q => {}, 'MATCH'],
    [q => Object.assign(q.values, {shipping: 0, discount: 500}), 'DIFF'],
    [q => delete q.values.tax, 'REVIEW'],
    [q => { q.context.delivery = 'pickup' }, 'REVIEW'],
    [q => { q.lines[0].sku = 'demo-large' }, 'REVIEW'],
    [q => Object.assign(q.values, {fee: 1, total: 9501}), 'DIFF']
  ]) {
    const q = structuredClone(ref)
    change(q)
    const candidate = sample(format).expected
    if (format === 'woocommerce') {
      candidate.items = q.lines
      candidate.context = q.context
      keys.forEach((key, i) => {
        if (key in q.values) candidate.totals[fields[i]] = String(q.values[key])
        else delete candidate.totals[fields[i]]
      })
    } else Object.assign(candidate, q)
    assert.equal(direct(candidate), expected)
    assert.equal(compare(ref, candidate).verdict, expected)
  }
  console.log(format, '6 checks agree')
}
```

In the maintainer run with AI assistance on Node 24.18.0, the direct comparison took about 0.013 ms per batch of 12, versus 0.144 ms for the library. These medians cover 21 groups of 100 batches with inputs prepared in advance. The library performs additional validation. The example above reproduces the decisions only. Neither this timing nor the number of mappings measures developer time.

For browser checks, install Python Playwright in an isolated environment and set `CHROME_BIN` to a Chromium executable or install Playwright's Chromium. Run `python browser.py` with assertions enabled. To retain results, set `CARTPARITY_RESULTS` to a new empty output directory outside the checkout.

[Check the $95 retest](KIT.md) · [Practice store](STORE.md) · [Preflight](SAFETY.md) · [Checkout journey](JOURNEY.md) · [Merchant lab](examples/merchants/README.md) · [Offline playground](PLAYGROUND.md)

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

Use the pinned npm package in the [starter guide](KIT.md), or run `npm pack --ignore-scripts` in this checkout to test local changes. The package includes TypeScript declarations. The same functions are available directly from `core.mjs` and `playwright.mjs` in this checkout.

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
