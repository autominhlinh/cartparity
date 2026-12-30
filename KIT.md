# Verify a checkout fix

A $100 basket costs $95. The buyer expected a $10 discount plus $5 shipping. Instead the discount shrank to $5 and delivery became free. An assertion on the total would approve both carts.

[Try the three retests](https://autominhlinh.github.io/cartparity/kit.html). The first still has the bug. The second restores both lines. The third has no tax evidence, so even a plausible total needs review.

## Start with a disposable folder

Use Node 22 or newer. The npm commands download the pinned package if needed. Once installed, the checks run offline. Use your own trusted checkout or an isolated test directory. Keep private reports and evidence out of version control.

```sh
npm install --save-dev --save-exact --ignore-scripts cartparity@0.11.0
npx --offline cartparity doctor --json
npx --offline cartparity init quote --dry-run
npx --offline cartparity init quote
node --test cartparity-quote/regression.test.mjs
npx --offline cartparity verify-fix cartparity-quote/evidence.json --html report.html
```

In an empty project doctor may return 2. No recognized framework is needed for the quote exercise. Use a new report name each time. The example already contains a failing observation and a corrected retest. This checks the fixture, without connecting to your shop.

To see a real test failure, replace the sample's `after` with a copy of `before`. The Node test should fail. Restore the original retest and remove just `after.values.tax`. The CLI should return REVIEW. Restore that value and run again.

Use `cartparity undo quote --dry-run` to preview removal and `cartparity undo quote` to remove an untouched starter. A modified file, extra entry or link blocks removal. These commands apply to the six kit starters below. The existing Playwright and QIT starters retain their own setup. Never run undo during another process's writes.

## Find the right adapter

Doctor looks for dependency names in package.json at the root, apps/storefront and storefront, known Playwright and Vitest config filenames, and the WooCommerce plugin marker. It checks local package resolution without loading project scripts. It does not read .env, contact a store, install packages or search all subdirectories. Run from a specific app if more than one platform appears. A signal is only a setup suggestion. Custom workspace layouts can be missed.

Use `cartparity init PLATFORM` to create a new folder containing a regression test, a stripped synthetic input, a guide and ignore rules. Nothing is added to your app or its test configuration. For your own case, replace the sample with independent observations of the same variant, buyer class, market, tax policy, currency, delivery, offer and time window. Confirm those conditions yourself for the single-field adapters.

| PLATFORM | Independent reference | Before and after, taken from the same surface |
| --- | --- | --- |
| medusa | `{"currency":"USD","calculated_amount":0}` | `{"currency":"USD","calculated_price_number":0}`. Only an independently confirmed missing price after settling may use `{"currency":"USD","visible":false,"settled":true}`. A null price alone is inconclusive. |
| saleor | `{"currency":"JPY","amount":500}` in major units | `{"currency":"JPY","minor":500}` from the Stripe Elements option. This covers positive charges in supported two-decimal currencies and JPY, VND and KRW. No charge is made. |
| vendure | `{"currency":"USD","amountWithTax":-500}` in cents | `{"currency":"USD","display":"-$5.00"}`. Use the en-US signed discount label with two decimals and no grouping. A second minus is a display difference. |
| hydrogen | A stripped [CartCost](https://shopify.dev/docs/api/storefront/latest/objects/CartCost) pair | `{"totalAmount":{"currencyCode":"USD","amount":"90.00"},"totalAmountEstimated":false}`. An estimated value needs review. Only compares totals. |
| woocommerce | A stripped WooCommerce Store API projection in [FORMAT.md](FORMAT.md) | Two comparable quotes, ideally prepared independently from the settled cart view. For browser collection see [WOO.md](WOO.md). |
| quote | An independent [CartParity quote](FORMAT.md) | Complete line items, context and all six monetary values. Use the same aliases in all three observations. |

Use integer JSON numbers for minor units and decimal strings such as `"19.99"` for fractional major units. Do not include customer details, raw responses, tokens or order IDs. Each input file has exactly four keys, `platform`, `expected`, `before` and `after`. Use a relative JSON path with plain filenames, no links, up to 64 KiB. Evidence is supplied by the caller. The checker cannot authenticate provenance.

## Read the verdict

| Exit | Verdict | Interpretation |
| --- | --- | --- |
| 0 | MATCH | A definite difference was reproduced and the retest agrees with the reference. |
| 1 | DIFF | The retest still differs. Inspect the fields, including offsetting differences. |
| 2 | REVIEW | Missing evidence, incompatible conditions, no demonstrated failure, invalid input or an output refusal. |

The default and `--json` outputs omit free-form input, identifiers and amounts. `--ci` prints the verdict and affected field names. Use the exit status as the gate. The local HTML report includes amounts. It has no scripts, remote assets or upload endpoint. A report can contain commercially sensitive values. Do not post it publicly.

## Use a real helper in your test runner

This example exercises the actual amount function in a Saleor checkout test. Import the helper using your local path. Keep the known failure and the reference fixed. The only value calculated by the code under test is the retest.

```js
import { expect, test } from 'vitest'
import { verifyFix } from 'cartparity/kit'
import { getCheckoutPayAmountInCents } from './checkout-pay-amount'

test('500 yen stays 500 in Elements', () => {
  const gross = { currency: 'JPY', amount: 500 }
  const minor = getCheckoutPayAmountInCents({ totalPrice: { gross } })
  const result = verifyFix({
    platform: 'saleor',
    expected: { currency: 'JPY', amount: 500 },
    before: { currency: 'JPY', minor: 50000 },
    after: { currency: 'JPY', minor }
  })
  expect(result.verdict).toBe('MATCH')
})
```

The same function works with Playwright Test's expect. For a browser observation wait for a settled view, then pass just the projected field. Keep the reference outside the implementation under test. Do not silently retry a difference or accept a failed capture.

## Agent handoff

Run doctor locally. Choose a supported boundary and record the old behavior on a synthetic case. Keep the reference unchanged. Ask the coding agent to inspect the named field, propose a minimal patch in an isolated copy and run the same observation there. Pass only those three stripped objects and the platform to the read-only MCP tool `verify_checkout_fix`. Use the JSON verdict and run the surrounding project tests independently. No tool here edits the storefront, proves the cause of a change or authorizes a payment.

## What we tested

We called the price helper in Medusa, rendered the Vendure order discount with surrounding providers stubbed, and exercised Saleor's Elements amount function. The [pinned lab](examples/merchants/README.md) shows the original versions. Its broad quote comparator treats a missing value or a double sign as ambiguous. The narrower kit checks can identify those specific display problems with explicit evidence.

These observations cover selected modules and local candidates, not complete shops or accepted upstream fixes. Hydrogen and WooCommerce kit inputs are synthetic controls. The lab retains its independent 0.10.0 dependency locks.
