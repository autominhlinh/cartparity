# Did the right cart arrive?

An agent selected two blue cups. A fresh browser opens two red ones at the same price. Where did they change?

[Open the handoff lab](https://autominhlinh.github.io/cartparity/handoff.html) and choose **Wrong color**. Look across the three receipts. The first two agree. The third says red. Open **Inspect the agent decision** to see the field that changed. No account, URL or payment details are needed.

## Try it with Node 22 or newer

Use the v0.10.0 source for the following examples. With the installed package, use `cartparity handoff handoff.json`. No dependencies are needed for the comparison.

```sh
node handoff-test.mjs
node --input-type=module -e "import {sampleHandoff} from './handoff-demo.mjs'; console.log(JSON.stringify(sampleHandoff('variant')))" > handoff.json
node cli.mjs handoff handoff.json
node cli.mjs handoff handoff.json --markdown
```

The last two commands exit **1** on purpose. Expect `DIFF` at `view` with the field `variant`. For a passing control replace `variant` with `same` in the generator. For a hold, use `loading`. The demo also downloads a freshly dated sample. If it expires, save another one. Never change timestamps on real evidence to make it pass.

| Decision | Exit | What to do next |
| --- | ---: | --- |
| MATCH | 0 | The checked fields agree. Ask the buyer to confirm. |
| DIFF | 1 | Stop. Inspect the first disagreement and obtain a fresh quote. |
| REVIEW | 2 | Stop. Check the session, context or missing evidence and repeat. |

The comparison is read-only. It cannot authorize payment, place an order, prove delivery or confirm a completed purchase.

## Collect three independent observations

1. Record the **agent** selection before leaving the shopping agent.
2. Capture the **store** response. Check business status even on HTTP 200. For a WooCommerce cart the amount is an estimate.
3. In your own isolated test browser, open the continuation link from your trusted test store. Check the destination against your exact allowed origin before navigation and on redirects. Read the settled **view** in a fresh guest context. Never pass the link to CartParity. Stop before order submission.

Use an approved test shop with fictional products. Keep cookies, links, cart IDs, addresses, credentials, raw responses and browser traces out of reports, models and CI. Keep the three observations in memory or in one stripped, untracked UTF-8 JSON file under 64 KiB. This is an evidence comparison. If you copy the store snapshot into the view, the result says nothing about a buyer's browser.

### Evidence contract

See [the executable example](handoff-demo.mjs) and [the type definitions](handoff.d.mts). The envelope has exactly `agent`, `store` and `view`. Each ready observation contains the following fields.

| Field | Meaning |
| --- | --- |
| state | `ready` for a settled basket. A loading or unavailable page requires review. |
| capturedAt, expiresAt | Unix seconds. Capture in order, within five minutes, before expiration. Maximum lifetime is one day. Use the earliest applicable expiry. |
| basis | `estimate` or `final`. Never compare one with the other. |
| context | The [quote context](FORMAT.md) including market, buyer tier, delivery, promotion, window, policy, tax mode and expected currency. Use synthetic aliases. |
| currency | A supported currency matching the context. |
| lines | One to 100 distinct product and variant pairs with `sku`, `variant`, positive integer `quantity` and pre-discount `unit` in minor units. Line order is irrelevant. Variants of the same product can share a sku. |
| values | Non-negative integer `items`, `shipping`, `fee`, `discount`, `tax` and `total`. Line extensions must equal items. The [quote arithmetic](FORMAT.md) must balance. |

For component-level comparisons include a [breakdown](COMPATIBILITY.md) in all three observations. Omit it from empty views.

Only the view may be explicitly empty. Use state `empty`, basis, context and both timestamps, omitting lines, values and currency. Require positive evidence of an empty basket. A missing element or timeout is insufficient.

Changes to buyer, market, tax mode, time window or expected currency require review. Delivery and promotion are agreed selections. A difference in either stops the handoff. If the buyer intentionally changed either, start a new comparison. A proven store difference takes priority over any subsequent browser observation.

### Use the WooCommerce adapter

The [WooCommerce UCP API](https://developer.woocommerce.com/docs/apis/store-api/ucp/) in 11.4 uses UCP 2026-04-08. The helper below assumes that the caller has already validated the origin, the live response, the applicable policy and the page readiness signal. It never navigates or purchases. Provide a Playwright Page from your own test. No Playwright runtime is installed by CartParity.

```js
import {wooHandoff, checkHandoff} from './handoff.mjs';
import {readWooBasket} from './handoff-browser.mjs';

export async function audit(agent, cart, page, settings) {
  const store = wooHandoff(cart, settings);
  const view = await readWooBasket(page, settings);
  return checkHandoff({agent, store, view});
}
```

For the practice setup, build settings like this. The IDs are fictional. Map your test store's actual variation IDs to the same aliases used in the agent observation.

```js
const settings = {
  layout: 'blocks', // or 'classic'
  context: {
    market:'US-OR', buyer:'guest', window:'cup-a', delivery:'ground',
    promotion:'spring', expectedCurrency:'USD', policy:'shared', taxMode:'exclusive'
  },
  capturedAt: now, expiresAt: now + 180, // seconds at response capture
  products: [
    { id:'12', sku:'cup', variant:'blue', name:'Studio Cup', option:'Blue' },
    { id:'13', sku:'cup', variant:'red', name:'Studio Cup', option:'Red' }
  ],
  service:'Ground', coupon:'trial5', singleRate:true,
  noTax:true, noFees:true, requireUnitPrices:true, zeroOmissions:['fee']
};
```

The native browser reader supports multiple visible rows with independently checked unit and extended prices, one variation attribute per row, English USD labels, one shipping service, one coupon, tax disabled and no fees. It samples the page twice. This cannot prove the end of all asynchronous work. Wait for the store's own readiness signal before calling it. Browser observations use the supplied store context and expiry. Those facts are assumptions to verify separately. The UCP cart does not establish the selected delivery method from an amount alone. Only declare zero omissions when independently confirmed. Without requireUnitPrices the single-line reader may derive a missing unit from the subtotal. For localized labels, stacked coupons and custom themes, use the [marked theme reader](COMPATIBILITY.md). Multiple simultaneous shipping rates remain unsupported. Never relax the evidence checks to accommodate an unknown layout.

## Automate without sending raw carts

**Coding agents.** Run `node cli.mjs handoff handoff.json` from a reviewed checkout or use the [portable skill](skills/cartparity-checkout/SKILL.md). In an isolated stdio session, start `node mcp.mjs` and call `check_cart_handoff` with the stripped envelope as its arguments. No shared MCP installation is required. Read the verdict even if the tool call itself succeeded. An invalid request or process error is a stop condition.

**CI.** For a trusted checkout of this repository, generate a synthetic fixture in the workspace immediately before running the local action. Do not combine the handoff input with the two-quote inputs. Keep the workflow read-only. Do not put customer records or links in artifacts.

```yaml
- name: Compare the shopping agent with the buyer cart
  uses: ./
  with:
    handoff: handoff.json
```

The action reports only the verdict and changed field names. It exits nonzero for differences and review. Set up Node 22+ and run `node handoff-test.mjs` to exercise all three outcomes without a shop.

## Reproduce the field check

Use a disposable WooCommerce 11.4.0 shop with guest checkout and UCP enabled. Create a variable cup with two colors at $12 each. Add one $3 flat shipping method and one $5 fixed-cart coupon. Keep fees and tax disabled. Create a two-unit guest cart through the UCP carts endpoint. Use a new browser context for each case. Check Cart Blocks first, then a classic cart shortcode in the same guest session.

| Test | Expected first decision |
| --- | --- |
| Open the original blue cart | MATCH at the view |
| Open the cart page in a new session without the continuation parameter | DIFF at the empty view |
| Open the other color's valid link for the blue quote | DIFF at the view, variant |
| Request blue but give the comparison a red store response | DIFF at the store, variant |

Removing the session deliberately models a failure described in [WooCommerce PR 72582](https://github.com/woocommerce/woocommerce/pull/72582). That fix has merged. These are injected controls in a maintainer-owned lab. They are not a claim about a current production bug. Both this adapter and handwritten checks classified all eight layout observations correctly after a correction to the classic empty-cart reader. In separate layout controls, renaming the total label or removing the quantity selector required review. An early adapter read the basket while the root was still busy. The revised reader checks the root and its ancestors. A delayed page settled correctly on both layouts. An indefinitely busy cart required review. The comparison covers the cart before checkout, with an estimated total. It does not test a purchase or establish lower maintenance costs.

Already testing a checkout? [Share one minimal fictional reproduction](https://github.com/autominhlinh/cartparity/issues/new) with the layout, version, expected and actual field code. Omit store names, live links, logs, screenshots and customer data.
