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
