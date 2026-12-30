# Check a cart before checkout

Start with the local [browser comparison](docs/index.html) or the two [example files](docs/). Use only invented data in shared workspaces. The tools compare quotes. They never approve, place or refund an order.

## Run a test with an external project

- [WooCommerce and Playwright](examples/README.md#woocommerce-and-playwright) checks a selected rate, shipping tax and visible amounts separately. Change one fallback marker in a local HTML response and watch the shipping row return.
- [UCP flower shop](examples/README.md#ucp-flower-shop) checks four cart responses from the pinned sample server. Find a missing coupon before handing the basket back to a shopper.

## Read a WooCommerce classic cart

The Playwright helper reads a rendered, English classic cart. Supply the Store API response from the same browser context. The following example assumes a disposable local store, one flat-rate service, a taxable blue mug, one fee and one coupon. Set fee and coupon counts independently from your test setup. A confirmed absence is represented by zero. An expected row missing from either side requires review.

```js
import {compareCart} from './checkout.mjs';

const settings = {
  context: {
    market: 'US-CA', buyer: 'guest', delivery: 'ground', promotion: 'promo',
    window: 'run-1', policy: 'shared', taxMode: 'exclusive', expectedCurrency: 'USD'
  },
  aliases: {'mug-blue': 'fixture'},
  method: 'flat_rate', fees: 1, coupons: 1
};

// page is an existing Playwright page from your isolated test.
const origin = new URL(page.url()).origin;
if (!/^http:\/\/127[.]0[.]0[.]1:\d+$/.test(origin)) throw Error('Expected local fixture');
const response = await page.context().request.get(
  origin + '/?rest_route=/wc/store/v1/cart', {maxRedirects: 0}
);
if (!response.ok()) throw Error('Cart unavailable');
const decision = await compareCart(page, await response.json(), settings);
if (decision.verdict !== 'MATCH') throw Error(decision.verdict);
```

The caller controls navigation and credentials. Never use an untrusted page or remote store. A failed request, timeout or parse error must stop the check. Never log the raw response. The helper drops addresses and raw product IDs. Use anonymous aliases unique to the comparison. The caller must verify product identity, shipping instance, coupon identity, buyer eligibility, region, quote age and tax rules. The adapter cannot establish these conditions from totals.

This first adapter is limited to USD with a dollar sign and two decimals, a single shipping package and flat rate, simple products, explicit exclusive tax, and at most one fee and one coupon. The classic reader does not handle blocks, locale guessing, variable products or payment screens. Use the [projection format](FORMAT.md) for other cases. Generic conversion and refund helpers are separate.

### Reproduce the local store trial

Use an empty, disposable WordPress 7.2 installation and WooCommerce 11.4.1 on IPv4 loopback. Use a guest cart with no login, a California store base, tax based on the store address, exclusive USD prices, a single 10% rate including shipping and one $3 taxable flat rate. Create one simple $10 taxable product with SKU mug-blue. Add a $1.50 non-taxable handling fee only when the count reaches two. Create a fixed-cart $2 coupon named mugtest. Use a page containing the classic woocommerce_cart shortcode. Block outgoing mail and remote requests. Keep the site private and disable all payment methods.

Install playwright-core 1.56.1 in the disposable test checkout. Set CHROME_BIN to a local Chromium executable. Run the test with the host, product ID and cart page ID from your fixture.

```sh
node integration.mjs 127.0.0.1:8080 10 12
```

The trial adds products and applies a coupon in temporary guest sessions. It reads the cart HTML and Store API in the same session. It compares amounts, modifies copies in memory to test two failure paths, and pipes the stripped projections into the local MCP process. It stops at the cart. See [observations](BENCHMARK.md).

## Read Cart Blocks

Use the separate blocks adapter with a settled local guest cart. Use the same local origin and response checks as the classic example. The settings below expect two independent fixed coupons, a known variation and one of two flat rates. Obtain the actual rate ID from the fixture setup.

```js
import {compareBlocks} from './blocks.mjs';
const options = {
  context: {market:'US-CA', buyer:'guest', delivery:'ground', promotion:'two',
    window:'run-1', policy:'shared', taxMode:'exclusive', expectedCurrency:'USD'},
  products: [{sku:'cup-blue', alias:'item-a', name:'Ceramic cup', options:['Colour: Blue']}],
  coupons: ['mugtest','second'], fees: ['Handling'],
  service: 'Ground', rateId: 'flat_rate:1', allowClientRate: false
};
const result = await compareBlocks(page, await response.json(), options);
```

Use exact labels and anonymous variant aliases unique within the pair. Distinct attribute sets and quantities must match. The adapter checks the selected rate ID and name against WooCommerce client state and the supplied API snapshot. One shipping package, up to ten distinct fees and up to ten coupons are supported. The comparison covers the aggregate discount. It does not verify how the merchant allocated each coupon.

The default is REVIEW when shipping is missing from the rendered breakdown. Only set allowClientRate to true when explicitly testing client-state consistency. A shippingSource of client-rate means the amount came from WooCommerce's browser data store. The browser and API can share that data. This cannot prove what a customer saw for shipping. For buyer-visible audits keep the default. Use the English USD layout, exclusive tax and a settled page. Unsupported themes, missing labels, changing quantities or delivery mismatches require review.

## Install the agent skill or MCP bundle

Download the versioned archives from [Releases](https://github.com/autominhlinh/cartparity/releases/tag/v0.11.0) and verify SHA-256 first. Extract the skill in a private test directory and follow SKILL.md. Enable it through your client's project-level skill mechanism only if intended. It includes an offline script and synthetic examples. No automatic hooks are installed.

For a compatible desktop host, review manifest.json before importing the MCPB file. The compressed bundle contains the stdio entry point, comparison core, license and manifest. The server uses Node 22+ and accepts stripped objects only. The MCP client controls whether tool inputs are retained. Use the unpacked MCPB or a trusted local checkout.

## Check the last cart before confirmation

See [Before you pay](SAFETY.md) for time limits, explicit inventory evidence and the additional read-only tool check_checkout_changes.

## Practice with an agent

Use `check_cart_handoff` for [three stripped observations](HANDOFF.md). Start with practice_checkout and a catalog request. Keep training snapshots separate from live checks. See the [store guide](STORE.md).

## Use the MCP tool

Start `node mcp.mjs` from a trusted local checkout with Node 22 or newer. This standalone server speaks MCP 2025-11-25 over stdio. A compatible client launches it as a child process. The following is an example for a project-scoped client that supports this format. Replace the path locally.

```json
{"mcpServers":{"cartparity":{"command":"node","args":["/absolute/path/to/cartparity/mcp.mjs"]}}}
```

After initialization, call **compare_checkout_quotes** with two object arguments named store and agent. Use the contents of [store.json](docs/store.json) and [agent.json](docs/agent.json), never filenames or URLs. Expect DIFF with payableDelta 0 and changes to fee and discount. The tool returns structuredContent and equivalent JSON text. Limit requests to 64 KiB per UTF-8 line, including the JSON-RPC envelope. Use integer amounts. The tool does not fetch, write, store or execute user input. A client may retain transcripts. Keep sensitive data out of the client.

For an agent instruction, use the following.

> Compare only the stripped checkout quotes. If the decision is REVIEW, ask for comparable evidence. If it is DIFF, explain each changed line. If it is MATCH, report the scope of agreement. Stop before any transaction.

## Check a pull request

Keep only synthetic fixtures in Git. Use a read-only job. The two files can be different shapes. Pin the action to a reviewed commit in production.

```yaml
permissions:
  contents: read
jobs:
  quotes:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          persist-credentials: false
      - uses: autominhlinh/cartparity@v0.11.0
        with:
          store: fixtures/store.json
          agent: fixtures/agent.json
```

Both paths must be relative JSON filenames inside the checked-out workspace. Hidden paths and links are rejected. MATCH passes. DIFF and REVIEW fail the step. Outputs are verdict and fields. Logs omit amounts. No external token or dependency install is required by the action.

## Currency and refund examples

```js
import {convert, refunds} from './international.mjs';

convert(125, 'USD', 'JPY', 150, 1, 'half-even'); // 188 yen
const a = {scope: 'A1', currency: 'EUR', paid: 1000, previous: 400, requested: 600};
refunds(a, {...a, requested: 599}); // DIFF, delta -1
refunds(a, {...a, requested: 601}); // REVIEW, over the remaining balance
```

Supply a frozen positive rate as a numerator and denominator in major units. The helper uses exact integer arithmetic and rounds once, using half-up or half-even. Unsupported values throw. It does not fetch rates or account for spread, fees or per-line allocation. The main comparison still rejects differing currencies. Refunds require the same anonymous scope, paid amount, previous refunds and currency. The helper checks arithmetic only.

## Test an agent handoff

Run the [offline agent kit](AGENT-KIT.md) in a disposable checkout. The same three observations go through the CLI, Action and stdio tool. See [custom themes](COMPATIBILITY.md) for Playwright integration.
