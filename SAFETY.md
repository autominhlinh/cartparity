# Before you pay

Two blue cups cost $24 plus $3 delivery. A refreshed quote adds a $5 fee and a $5 discount. The buyer still owes $27. Explain both changes and pause.

[Try 20 cases](https://autominhlinh.github.io/cartparity/safety.html) or open docs/safety.html locally. Pick a scenario to see the amounts, the reason for the decision and the next step. First JSON and Current JSON save the two training snapshots. Save report exports a summary. Print / PDF uses the browser print dialog. These files can contain amounts. Keep reports private.

## Repeat the first case

From the v0.10.0 source, run Node 22 or later.

```sh
node safety-test.mjs
```

For a single replay, use this ES module next to the two training files in a project with cartparity@0.10.0 installed.

```js
import { readFileSync } from 'node:fs';
import { parseQuote } from 'cartparity';
import { preflight } from 'cartparity/safety';

const load = file => parseQuote(readFileSync(file, 'utf8'));
const result = preflight(load('before.json'), load('now.json'), 1800000000);
console.log(result.verdict, result.changes);
```

The sample uses a fixed clock. Only pass a third argument for deterministic testing. For a real check, obtain new snapshots, verify their origin independently, and use the system clock. Replaying old samples through the file picker, CLI, action or MCP should give REVIEW outside the fixture window. Never relabel an old observation as fresh.

```sh
cartparity --preflight first.json current.json
```

| Result | Exit | Next step |
| --- | ---: | --- |
| MATCH | 0 | Show the buyer the quote and ask for explicit confirmation. |
| DIFF | 1 | Stop. Explain the changed lines or stock shortage. Request a new quote. |
| REVIEW | 2 | Stop. Correct missing, stale or inconsistent evidence and check again. |

No result grants payment authority. A comparison cannot reserve stock, prevent a later update, verify a seller or enforce a stop in another application. Run it again after changes. The caller must enforce the decision.

## Snapshot contract

The two [first](docs/before.json) and [current](docs/now.json) fixtures show the exact fields. Build projections locally, using a stable anonymous SKU for a product line and a stable variant alias for its selected option. Use distinct aliases when the same product appears more than once. Supply a shared context as in [FORMAT](FORMAT.md). Keep the same market, buyer class, tax basis, currency and comparison window. Use a new terms alias for every material change to returns, recurring charges or price conditions. A changed promotion, delivery alias or terms alias triggers DIFF. CartParity cannot read fine print or infer equivalence across catalogs.

Every snapshot carries capturedAt and expiresAt as Unix seconds. Both must be unexpired with positive lifetime no longer than 24 hours. The current capture must follow or equal the first and be no older than 300 seconds. Capture the price, service and inventory together. Untrusted timestamps defeat this check. Use trusted evidence and a reliable clock.

- **checkpoint** wraps a normalized quote plus products. Each product has sku, variant, unit (integer minor units before discount) and stock (available units). Products must cover all quote lines exactly once. The sum of quantity times unit must equal items. A shortfall in the first quote is inconclusive. A new shortfall stops the checkout. A lower stock count that still covers the order is allowed. Line numbers follow first-quote order, then additions.
- **shopify-2026-04** uses a narrow projection of [Storefront Cart](https://shopify.dev/docs/api/storefront/2026-04/objects/Cart). Include both ends of pagination, one selected delivery option, exact [CartCost](https://shopify.dev/docs/api/storefront/2026-04/objects/CartCost) flags, MoneyV2 decimal strings and sellable quantity. Independently confirm the delivery estimate and supply explicit adjustments for fee, tax and discount. Use this mapping only when subtotal matches gross line pricing. Exclude duties, gift cards, subscriptions, split shipments and ambiguous discounts. Missing inventory access is a reason to stop.
- **acp-2026-04-17** uses selected fields from the [Agentic Commerce Protocol checkout schema](https://github.com/agentic-commerce-protocol/agentic-commerce-protocol/blob/main/spec/2026-04-17/openapi/openapi.agentic_checkout.yaml). Use ready_for_payment, lower-case currency, one selected shipping option covering all lines, and a separate trusted inventory mapping. Supply six unique totals, with a nonpositive discount and gross subtotal. Stop if the seller uses another sign convention or applies other adjustments. Do not discard an unrecognized charge to force this shape.

The two adapter profiles use exclusive tax. They consume stripped projections with additional evidence, not complete service responses. There is no live account connection or protocol certification. Never include IDs from real orders, raw carts, tokens, addresses or payment data. Explicit zero means confirmed absence. Shopify delivery cost is an estimate by design. If its final value cannot be confirmed independently, withhold the projection. Use compare_checkout_quotes for the older WooCommerce and UCP quote formats.

## Agent and CI

The read-only MCP tool check_checkout_changes takes before and current objects and uses server time. Treat a transport error, invalid input or missing result as a stop. Keep requests within 64 KiB including the envelope. Use local clients with appropriate retention. In GitHub Actions use the store input for the first snapshot and agent for the current one. Safety formats trigger the same time checks. Use synthetic fixtures only. Reproduce historical cases with the pinned test clock in safety-test.mjs instead of a live action.

The deterministic suite covers the 20 public cases, malformed input, line reordering, offsetting per-unit changes, removed lines and the three outcomes through CLI, MCP and Action. See the [local store trial](BENCHMARK.md).
