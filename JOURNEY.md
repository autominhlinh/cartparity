# Where did the coupon go?

A shopper agrees to $30. They enter their contact details and the price jumps to $33. By the time they reach the final screen it is $30 again. What did the shopper see in between?

[Replay the checkout](https://autominhlinh.github.io/cartparity/journey.html) or run these commands from the 0.11.0 source or extracted distribution with Node 22+.

```sh
node cli.mjs journey docs/stable.json
node cli.mjs journey docs/journey.json
```

The first command exits 0. The second exits 1 with `first: 2`. Step two loses the coupon. Step three has `recovered: true`. A recovery never erases the earlier difference. The browser's **Save test JSON** button exports the selected fictional case for replay. With the published package, run `npx cartparity@0.11.0 journey checkout-1.json` on that download.

## What to record

Start a new journey after an independently verified offer has been accepted. For example, apply the coupon before starting the comparison. Capture the same buyer, basket, currency, delivery terms, tax basis, eligibility rules and price window at each settled step. Use a fresh journey for a deliberate change to the contract. If the context differs inside a journey, collect comparable evidence before drawing conclusions.

The input is an object with exactly one key, `steps`. Use 2–24 ordered observations. Each observation has exactly these fields.

| Field | Meaning |
| --- | --- |
| `step` | Consecutive integers starting at 1 |
| `event` | `accepted` first, then `contact`, `address`, `shipping`, `refresh`, `retry` or `confirm` |
| `settled` | True only after an independent readiness check |
| `quote` | One [stripped quote](FORMAT.md) with all six amounts in currency minor units |
| `coupons` | Complete allocation of the discount. Use an empty array for a verified zero. At most 16 entries. |

Assign a stable integer alias from 1 to 999 to each coupon. Keep the lookup local. Each entry has exactly `id` and `amount`, both positive integers. The entries must sum to the discount. When only an aggregate discount is available, flag the observation for review. Never invent coupon identities. A swap of equal-value coupons matters. List order does not.

The CLI and Action accept local JSON files up to 64 KiB. Leave space for the JSON-RPC envelope when using MCP. Never share customer data, real coupon codes, session headers, payment data, URLs or full store responses. Use fictional fixtures in public CI.

## Interpret a result

Each row compares the step to the accepted quote. When adjacent observations are comparable, `changed` lists differences from the preceding one. An incomplete step breaks that link. The first invalid baseline ends the comparison. The summary retains earlier differences even when a later observation needs review.

| Decision | Exit | Next step |
| --- | --- | --- |
| MATCH | 0 | The observed amounts and allocations agree. Confirm with the buyer separately. |
| DIFF | 1 | Inspect the first flagged step and request a fresh quote. |
| REVIEW | 2 | Resolve missing evidence, invalid input or context changes. Check earlier flags too. |

A journey cannot prove freshness, eligibility, the cause of a change or what happened between observations. The supplied accepted price might itself be wrong. Use an independent expected price in the test. No decision authorizes payment.

## Capture steps with Playwright

To exercise the included page offline, install Playwright with Chromium in an isolated development checkout and run `node journey-test.mjs --browser`. This clicks all four steps in each of the 12 examples and compares the capture result with the displayed decision. Set `CHROME_BIN` to an existing Chromium executable if needed.

Install `cartparity@0.11.0` in your test project. The helper accepts an existing page. It performs no navigation or network requests. In this example the test shop publishes one stripped snapshot in a test-only element after the checkout settles. Replace the selector and the contact update with your application's test controls.

```js
import { test, expect } from '@playwright/test';
import { createJourney } from 'cartparity/journey';

test('the discount survives a contact update', async ({ page }) => {
  await page.goto('/fixtures/discounted-cart');
  const run = createJourney();
  const read = async page => {
    const state = page.getByTestId('quote');
    await expect(state).toHaveAttribute('data-ready', 'true');
    return JSON.parse(await state.textContent());
  };
  await run.capture(page, 'accepted', read);
  await page.getByRole('button', { name: 'Use test contact' }).click();
  await expect(page.getByTestId('quote')).toHaveAttribute('data-step', 'contact');
  await run.capture(page, 'contact', read);
  expect(run.result().verdict).toBe('MATCH');
});
```

Return only `{settled, quote, coupons}` from the projection. Await every capture in order. A failed projection throws and leaves a review marker. Check the visible cart independently when the projection comes from an API.

## Use a GitHub Action or an agent

Copy [the unchanged fixture](docs/stable.json) into your checkout under `fixtures/cart.json`. Add this step after checkout. Replace it with a generated, synthetic journey once the control passes.

```yaml
- name: Catch checkout changes
  uses: autominhlinh/cartparity@v0.11.0
  with:
    journey: fixtures/cart.json
```

Use `journey` alone. The Action reports only a verdict and field names. An unexpected DIFF or REVIEW fails the job. Prefer a reviewed full commit SHA for a pinned dependency. [Our CI](.github/workflows/checks.yml) exercises both outcomes.

The read-only MCP tool is `check_checkout_journey`. Pass the contents of the fixture directly as tool arguments. For JavaScript, import `checkJourney` from `cartparity/journey` and pass the same object. The tool returns step numbers and field names without quoting the input. Keep the model input synthetic.

## Reproduce the benchmark

Run `node journey-test.mjs`. The baseline compares only the first and last payable total. It gets the expected decision in 2 of 12 authored examples. The journey check agrees in 12 of 12. The examples deliberately stress transient failures. These counts measure coverage of this exercise only.

| Case | Total only | Journey | First flag |
| --- | --- | --- | --- |
| Coupon disappears and returns | MATCH | DIFF | 2 |
| No change | MATCH | MATCH | — |
| Delivery offsets coupon loss | MATCH | DIFF | 3 |
| Coupon replaced at equal value | MATCH | DIFF | 3 |
| Tax changes by a cent | MATCH | DIFF | 3 |
| Loading | MATCH | REVIEW | 3 |
| Region changes | MATCH | REVIEW | 3 |
| Allocation missing | MATCH | REVIEW | 2 |
| Fee and extra discount cancel | MATCH | DIFF | 2 |
| Discount missing at confirmation | DIFF | DIFF | 4 |
| Two coupon amounts switch | MATCH | DIFF | 3 |
| Tax changes with region | MATCH | REVIEW | 3 |

The tests also exercise a fixed $3 coupon at $29.99, $30 and $30.01 of merchandise, including an injected loss. The minimum is evaluated on merchandise before the coupon in this example. Other stores may apply different rules.

### Separate local WooCommerce check

On WooCommerce 11.4.1, a fictional $30 item and one selected $3 flat rate produced $30, $30, $33, $30 and $30 after applying a $3 coupon, refreshing, deliberately removing the coupon, reapplying it and refreshing. The first difference was step three. The next step showed recovery. A virtual item with a null shipping amount returned REVIEW. No order was placed.

The [Medusa report](https://github.com/medusajs/medusa/issues/17359) and [Saleor report](https://github.com/saleor/saleor/issues/20052) inspired the recalculation cases. We did not run those platforms or validate their fixes.
