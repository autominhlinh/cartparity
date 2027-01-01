# Is shipping actually free?

[Compare two $28 receipts](https://autominhlinh.github.io/cartparity/shipping.html). The same $5 can come off the flowers or pay for delivery. Both receipts have identical numeric totals. Inspect the allocation and the service chosen for each package.

From a source checkout on main with Node.js 22 or later, run the examples offline.

```sh
node examples/shipping-test.mjs
```

These are source examples. The published 0.11.0 package predates them.

## What changed when the total stayed at $80.40?

The first parcel costs $5 plus 40 cents in tax. The second has a $5 service with a $5 delivery discount. Before the buyer picks it, the second parcel still needs a decision. After selection the checkout total stays at $80.40. Check the selected rate on each parcel.

Run `node examples/spree-test.mjs` for isolated cases. The same checks run with the shipping examples in CI. From a test that already holds a synthetic Spree checkout, use this assertion for the two selected parcels above.

```js
import assert from 'node:assert/strict';
import {readSpree} from './examples/spree.mjs';

const result = readSpree(checkout, {currency:'USD', fresh:true});
assert.equal(result.decision, 'MIXED');
assert.deepEqual(result.parcels.map(p => p.total), [540, 0]);
```

Set `fresh` only after your test confirms the response belongs to the latest operation and contains the complete checkout. Supply the expected currency independently. The reader never requests a checkout or authorizes payment. Keep the full object out of logs.

| Decision | Delivery evidence |
| --- | --- |
| FREE_SELECTED | Every selected option explicitly totals zero with no delivery credit. |
| COVERED | All selected options total zero and at least one has a matching discount. |
| MIXED | Some selected options cost money and some total zero. |
| PRICED | All selected options cost money. |
| REVIEW | Refresh the checkout or inspect an unsupported or inconsistent response. |

This opt-in example targets [Spree's UCP projection](https://github.com/spree/spree/blob/79e3ed66b27f81499a91c7dea2937d075a206b34/packages/mcp/src/store/ucp.ts#L501-L565) and its [zero-row rule](https://github.com/spree/spree/blob/79e3ed66b27f81499a91c7dea2937d075a206b34/packages/mcp/src/store/ucp.ts#L879-L905). It supports USD and EUR on the 2026-08-25 schema, one shipping method, distinct lines per parcel, and delivery-only discounts. The only escalation it accepts is a buyer handoff for completion. A stale selection, another warning, a repeated line across parcels, coupon codes or a merchandise discount needs review. An omitted delivery row alone proves nothing. The reader checks the selected option totals, delivery cost, credits, tax floor, merchandise and order arithmetic. It cannot verify store policy, eligibility or how much tax applies to merchandise.

A second control uses the [Reactionary Express example](https://github.com/Solteq/reactionary/blob/dee19c96cabae70d2309b93d66436c321589aee9/packages/ucp/src/lib/reactionary-ucp-checkout-session.spec.ts#L403-L441). Change EUR 10 + 15 to EUR 11 + 14 while leaving the chosen service at EUR 15. The sample reader changes from PRICED to REVIEW. This checks the shared price fields only. Both examples use fictional inputs and run without upstream packages.

## What the buyer can be told

| Fictional case | What the evidence supports |
| --- | --- |
| cart, tax | No shipping price yet, even if the total happens to equal the subtotal. |
| offer | Standard is available for free. The buyer hasn't chosen it. |
| express | The order discount applies to the flowers. Express costs $5. |
| standard, both | Every group selected a zero-cost service. |
| split | One Standard and one Express. One package costs $5 to deliver. |
| credit | Express costs $5. A confirmed $5 credit specifically covers delivery. |
| partial | The second package still needs a selection, even though both groups have an option called standard. |

Try a small assertion first. If your fixture already guarantees a complete group with unique IDs and normalized prices, check the selected option in that group.

```js
import assert from 'node:assert/strict';
import {shippingCases, describeShipping} from './docs/shipping.mjs';

const {quote} = shippingCases().express;
const group = quote.fulfillment.methods[0].groups[0];
const selected = group.options.filter(o => o.id === group.selected_option_id);
assert.equal(selected.length, 1);
assert.deepEqual(selected[0].totals.filter(t => t.type === 'total'), [{type:'total',amount:500}]);

const partial = describeShipping(shippingCases().partial.quote);
assert.equal(partial.decision, 'INCOMPLETE');
assert.equal(partial.packages[1].freeOffered, true);
assert.equal(partial.packages[1].selectedCents, null);
```

Run that snippet as an ES module at the repository root. The helper returns a decision, an explanation and package facts. Use it on fresh, trusted projections only. It cannot tell if a response is current or whether your adapter dropped a whole method. It never authorizes payment.

[UCP #1339](https://github.com/Universal-Commerce-Protocol/ucp/issues/1339) is a proposal. The first seven cases follow its examples. The two extra cases cover an incomplete selection and a completed one. The invented fragments target the [shipping types](https://github.com/Universal-Commerce-Protocol/ucp/tree/803afbb8013d7bd93a8312d2f55ebdb3a98c7e8e/source/schemas/shopping/types) and [discount definition](https://github.com/Universal-Commerce-Protocol/ucp/blob/803afbb8013d7bd93a8312d2f55ebdb3a98c7e8e/source/schemas/shopping/discount.json) at that revision. For the actual flower shop cart, follow the [reference client instructions](README.md). A merchandise match leaves delivery open.

This exercise assumes USD cents, one shipping method, one group per line and at most one discount. A single shipment can qualify for COVERED only with one matching positive fulfillment charge, a confirmed full credit and the exact allocation path used in the example. It doesn't interpret arbitrary JSONPath, check full checkout conformance, or infer a zero from a missing amount. Other evidence may require manual review.

## Why compare three things?

Two $15 cups have a $30 subtotal. With $3 shipping and a $3 discount the total is still $30. Even a response and a page that both show $5 for each row would agree. Only a separate fixture catches the mistake.

The optional [browser rehearsal](rows-test.py) intercepts every request. It uses Python 3.12 with Playwright and Chromium, plus Node.js. In a disposable Python environment with Playwright installed, run the following. Use `--chrome` for an existing Chrome installation.

```sh
python examples/rows-test.py
```

It tries eight synthetic updates with default and reduced motion separately. Compare the fixture, matching update and visible settled rows. Missing, busy, hidden or unlinked evidence gives REVIEW. Wrong amounts give DIFF. A disabled action gives HOLD even with matching amounts. The observer records DOM changes, which cannot establish when a person saw the price.

### Connect a disposable WooCommerce Cart block

Use a one-item, English USD sample like the [coupon shop](../docs/coupon-blueprint.json). Keep the expected prices in the test. Never send a real order or copy a real response into an issue.

1. Listen before clicking. Match the origin, method, route and request fields. In a batch, locate the subrequest and use its response at the same index. A successful HTTP 207 alone proves nothing about that operation.
2. Use [readUpdate](rows.mjs) for the sample's direct or batched apply-coupon and update-item calls. Require a unique matching update in the action window. Reject failures, overlapping updates or missing evidence.
3. Read the settled visible rows independently. Use the existing [Woo checks](../WOO.md) for the rest of the cart and [shipping adapter](woo-shipping.mjs) for selected rates. Check native disabled state, aria-disabled, busy indicators and visibility separately. Do not treat a transient placeholder as zero.
4. Keep the below-minimum notice in the test. Verify the discount disappeared and check again after reload. Do not clear REVIEW just because the final amount looks right.

```js
import {compareUpdate, readUpdate} from './examples/rows.mjs';

const fixture = {currency:'USD', total:3000, shipping:300, discount:300};
const update = await readUpdate(response, origin, 'apply-coupon', {code:'pair3'});
const report = compareUpdate({fixture, update, panel, settled, enabled, linked});
```

Here the caller supplies the Playwright response, exact origin, three visible prices in the same format and explicit booleans. The helper doesn't click, wait, or authorize navigation. Only use linked=true after checking the full action window.

If you reproduce a different result, [share a synthetic case](https://github.com/autominhlinh/cartparity/issues/new) with the source revision, case name, expected decision and actual decision. Keep URLs of stores, customer details, traces, cookies, and order data out of the report.
