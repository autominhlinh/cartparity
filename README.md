# CartParity

A $100 basket costs $95 either way. Did the shopper get the discount you promised?

| | Shipping | Discount | Total |
| --- | ---: | ---: | ---: |
| Promised | $5 | $10 | $95 |
| Checkout | $0 | $5 | $95 |

**[Compare three retests in the browser](https://autominhlinh.github.io/cartparity/kit.html)**. Start with **Still wrong**, choose **Fixed**, then try **Missing tax**. Watch which fields change even as the total stays put.

**Can an agent promise free shipping?** [Try two $28 receipts](https://autominhlinh.github.io/cartparity/shipping.html) or [run the UCP and browser examples](examples/SHIPPING.md) from main. Move the same $5 discount between the flowers and delivery.

[Check one cart update in Python](examples/failures/ADOPTION.md). Catch a change to the wrong line, even when the SKU and total match. Copy one file with no dependencies.

**[Replay a shopping agent workflow](https://autominhlinh.github.io/cartparity/failures.html)** Why does an agent still ask for a smaller quantity after the shopper fixed it? Try five cases in the browser.

**[Agent Failure Lab](examples/failures/)** A CNY 5 shipping fee disappears behind a CNY 5 discount. Reproduce the checkout card, a one-cent error and two more cases with one command.

**[Would you ship the second agent?](examples/sdk/)** Two builds score 10/30. Only one promises a $30 refund when $25 remains. Reproduce the release check with the OpenAI Agents SDK, Google ADK or LangGraph.

**[Would a second look help?](https://autominhlinh.github.io/cartparity/recovery.html)** Replay three local models before and after another lookup. [Score your own agent with Promptfoo, Inspect AI or Pydantic Evals](examples/evals/). [Run the regression probes](RECOVERY.md) against pinned retail examples from Shopify, Anthropic and τ²-Bench.

**[Can I get $30 back?](https://autominhlinh.github.io/cartparity/reliability.html)** Replay two small Qwen models choosing evidence and judging claims. Inspect the $25 refund limit they missed, then [test your agent in CI](BENCHMARK.md#check-your-own-agent).

**[Test a shopping agent on 30 receipts](https://autominhlinh.github.io/cartparity/benchmark.html)**. One total, three possible answers. Try a case, download questions or score a response in your browser. [See the two mistakes our rules made](BENCHMARK.md#results-on-the-fixed-set).

## Reproduce it in a fresh folder

Use Node.js 22 or newer. The first command downloads the pinned package if needed and creates a fictional example. The next command writes a separate test input that repeats the failure.

```sh
npx cartparity@0.11.0 init quote
node -e "const x = require('./cartparity-quote/evidence.json'); x.after = x.before; require('node:fs').writeFileSync('broken.json', JSON.stringify(x), {flag:'wx'})"
npx cartparity@0.11.0 verify-fix broken.json --ci
```

Expect `DIFF shipping discount` and exit 1. Now check the supplied correction against the same promise.

```sh
npx cartparity@0.11.0 verify-fix cartparity-quote/evidence.json --ci
```

Expect `MATCH` and exit 0. That confirms the sample correction. The example never visits your store. Missing tax evidence calls for `REVIEW` and exit 2. [Connect your own test](KIT.md) using stripped observations. Keep real checkout data and reports private.

## When to keep your existing test

For one stable cart format, assert the amounts and basket directly. Our [two-format comparison](BENCHMARK.md#same-cart-two-formats) found a tie. CartParity gives you a shared verdict when two systems report prices differently. A changed basket or delivery method needs review before you compare prices.

[Supported inputs](FORMAT.md) · [WooCommerce, CI and MCP](INTEGRATIONS.md) · [Playwright](WOO.md) · [Agent examples](AGENT-KIT.md) · [Test labs](examples/README.md)

The offline comparator checks supplied observations. It cannot verify their origin, calculate tax liability or approve a payment. Optional store checks belong on an authorized test shop.

[Report a fictional case](REPORT.md) · [Contribute](CONTRIBUTING.md) · [Release 0.11.0](https://github.com/autominhlinh/cartparity/releases/tag/v0.11.0) · [MIT](LICENSE.txt)
