# 0.11.0

- Identify likely storefronts and test runners with `doctor --json`. Preview, create and undo six independent test starters.
- Check the original failure and the retest against one reference with `verify-fix`, the typed kit API and the read-only `verify_checkout_fix` MCP tool.
- Keep amounts local in an offline HTML report or use the redacted JSON and CI outputs. [Try the $95 example](https://autominhlinh.github.io/cartparity/kit.html).
- Preserve the existing Playwright and QIT setup commands. Merchant lab and downstream test dependencies remain pinned independently.

# 0.10.0

- Explore 30 synthetic checkout regressions and export a fixture with a Playwright Test spec, HTML report, issue notes and optional CI workflow.
- Run the coupon boundary, removal, reload and taxable fee checks on a temporary [WooCommerce site](PLAYGROUND.md).
- Add five read-only MCP tools for planning, replay, comparison and test generation. No agent tool runs the shop.

# 0.9.0

- Run three synthetic controls with `cartparity demo`. Create a Playwright or QIT starter and check installed dependencies with `cartparity doctor`.
- Compare a [WooCommerce Cart Block](WOO.md) and two Store API observations with an independent fixture. Read the field-only HTML report before investigating a mismatch.
- Include integration examples in the npm package. The read-only MCP tools retain their existing inputs.

# 0.8.0

- Check 2–24 checkout steps against the accepted quote and each preceding comparable step. Preserve temporary differences and flag missing evidence.
- Compare coupon allocations, shipping, fees and taxes. Replay [12 fictional carts](JOURNEY.md) in the browser or with Node.
- Add a Playwright capture helper, a journey input for GitHub Actions, a CLI command and the read-only MCP tool `check_checkout_journey`.

# 0.7.0

- Compare quantities per product and variant. Check coupon allocations, fee and tax components and explicit free delivery.
- Read multi-line Woo carts and marked theme fields in six locale and currency combinations. See [coverage and limits](COMPATIBILITY.md).
- Try three new handoff cases, [four offline agent exercises](AGENT-KIT.md) and a reproducible comparison against a focused Playwright check.

# 0.6.0

- [Follow a cart handoff](HANDOFF.md) from a shopping agent to the store and the buyer’s view. Try twelve examples in the offline lab.
- Run the comparison from the CLI, JavaScript, the portable skill, the local Action or the read-only MCP tool. Results identify the first disagreement without displaying private values.
- Test one-line WooCommerce carts with the limited UCP and Playwright helpers. Read the assumptions before using them.

# 0.5.0

- [Practice in the store](https://autominhlinh.github.io/cartparity/storefront.html). Build a cart for each of 16 requests, check the final quote and see which choices are unsafe.
- Use `cartparity lab catalog`, the JavaScript API or the read-only `practice_checkout` MCP tool. Download a blank answer sheet and score an agent’s decisions offline.
- Run `cartparity lab benchmark` to compare three scripted policies. These are public training cases with no payments, live shoppers or model rankings.
- Read the [agent guide](https://github.com/autominhlinh/cartparity/blob/v0.5.0/STORE.md) and [test results](https://github.com/autominhlinh/cartparity/blob/v0.5.0/BENCHMARK.md).

The storefront HTML runs on its own. Use Node 22 or later for the CLI, MCP and skill. Check SHA256SUMS.txt before extracting downloads.

# 0.4.0

- [Before you pay](https://autominhlinh.github.io/cartparity/safety.html) shows changes to price, shipping, fees, variants, quantity, stock and terms. Try 20 cases and save a report locally.
- Check two fresh snapshots with `cartparity --preflight`, the JavaScript API, GitHub Action or the read-only MCP tool `check_checkout_changes`.
- Use [stripped Shopify and ACP projections](https://github.com/autominhlinh/cartparity/blob/v0.4.0/SAFETY.md) with explicit inventory and price evidence. The exercise uses synthetic inputs.
- [Local WooCommerce trial](https://github.com/autominhlinh/cartparity/blob/v0.4.0/BENCHMARK.md) covers a delivery change, quantity update and two injected stock controls. No result authorizes payment.

The original two-quote command remains available. Use Node 22 or later. Check SHA256SUMS.txt before extracting a download.

# 0.3.0

- Download the CartParity MCP bundle or the self-contained checkout skill. Both run with Node 22 or later and accept stripped quotes.
- Read [the two-dollar coupon field note](https://autominhlinh.github.io/cartparity/discount.html).
- Check a variable product, multiple coupons and a selected shipping service in WooCommerce Cart Blocks. Review [capture limits](https://github.com/autominhlinh/cartparity/blob/v0.3.0/INTEGRATIONS.md) before use.
- Add the read-only CartParity quote check to CI. It logs only a decision and field names.

Verify SHA256SUMS.txt before installation. The HTML comparison works offline. Never send a customer cart to an agent.

# 0.2.0

- Compare a WooCommerce classic cart with a stripped Store API snapshot in Playwright.
- Ask the standalone MCP tool to compare a pair of quotes over stdio.
- Check synthetic quote files in GitHub Actions without printing their amounts.
- Exercise refunds, fixed exchange rates, half-up and half-even rounding.
- Read the [local store results](BENCHMARK.md) and [integration limits](INTEGRATIONS.md).

Download the archive and check the SHA-256 manifest before use. Install the local tarball in a disposable project or open the standalone HTML. Version 0.2.0 did not register a package with npm or alter MCP settings.
