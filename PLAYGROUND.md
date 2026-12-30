# Reproduce a cart problem

A shopper removes one of two cups. Does the discount disappear with it? Start with the [offline case library](https://autominhlinh.github.io/cartparity/playground.html). Then run a fresh WooCommerce store to check what actually happens.

![Three synthetic checks for a coupon minimum, its exact boundary and a missing discount](docs/coupon-demo.gif)

## Run one regression without a store

With Node 22 or later, run these separately. After installing the package, the replay needs no network.

```sh
npx cartparity@0.11.0 cases
npx cartparity@0.11.0 reproduce coupon-boundary
npx cartparity@0.11.0 reproduce coupon-threshold
npx cartparity@0.11.0 reproduce update-loading
```

The first replay returns MATCH (0). Two cups cost $30, the discount removes $3 and shipping adds $3. The second replay deliberately preserves a discount after the subtotal drops below $30. It returns DIFF (1) for a $15 charge instead of $18. The last replay omits the total and returns REVIEW (2). A missing total cannot be compared. A bad command can also exit 2. Check for a structured result before interpreting the exit status.

The 30 cases cover seven coupon decisions, five delivery cases, five tax and rounding checks, five basket changes, four session or refresh cases and four agent handoffs. They are synthetic comparisons at a single checkpoint. The `passed` flag means the detector returned the expected category. A replay alone cannot establish a defect in another project.

## Keep the test

Run this from a trusted directory. Export refuses to reuse a folder.

```sh
npx cartparity@0.11.0 export playwright coupon-threshold
cd cartparity-coupon-threshold
npm install --ignore-scripts
npm test
```

The generated Playwright Test spec runs in Node. It reads the two quotes in `fixture.json`, checks which fields changed and repeats the unchanged control. It needs no browser. Open `report.html` for the result or `report.md` for reproduction notes. Review the notes before sharing. Use separate files to test your own projections.

To run in GitHub Actions, use the generated folder as a new project root, review the dependencies and commit the lockfile. Move `replay.yml` to `.github/workflows/replay.yml` manually. Do not copy shop sessions, raw responses or private reports into CI.

## Check a real Cart Block in a temporary shop

Run `npx cartparity@0.11.0 playground` with Node 24, its bundled npm, and either Google Chrome or the Chromium build for Playwright 1.64.0. Expect downloads and a few minutes of startup. This optional command installs @wp-playground/cli 3.1.73 and @playwright/test 1.64.0 in a temporary directory with npm lifecycle scripts disabled. Transitive package versions may vary. It downloads WordPress 7.2 and WooCommerce 11.4.1. Playground uses one PHP worker for this serial test. Low worker counts may cause lock contention. The command stops on a timeout. A first run requires network access and disk space. npm and Playground may retain download caches.

The external runtimes have their own licenses, including [WordPress Playground](https://github.com/WordPress/wordpress-playground) (GPL-2.0-or-later) and [Playwright](https://github.com/microsoft/playwright) (Apache-2.0). They are downloaded separately.

The server uses a random IPv4 loopback port. The browser runs in fresh guest contexts. No shop URL, mount, login, external gateway or existing WordPress installation is needed. The [Blueprint](docs/coupon-blueprint.json) creates products and settings. Use it only on a fresh disposable Playground site. Never import it into your store.

| Checkpoint | Expected result |
| --- | --- |
| One Sample cup | $15 plus $3 Ground shipping |
| Increase to two | $33 before applying a coupon |
| Apply pair3 | $3 off a $30 subtotal, $30 payable |
| Reduce to one | Minimum spend notice, discount gone, $18 shown |
| Reload | One cup, no coupon, $18 |
| Gift tin in another guest session | $15 plus $3 Ground, $1 packing and $1.50 sample tax |

The notice step checks the visible page. The settled checkpoints compare the expected lines independently against the Cart Block and the Store API. The sample tax is fictional. No order is created. A failed check, incomplete evidence, timeout or missing runtime ends the command with exit 2. A successful run returns 0. Verify your browser and network before retrying. Never adjust the fixture just to make a test pass.

## Use an agent without sharing the cart

The MCP server is read-only. `list_regression_cases` and `prepare_test_store` take empty objects. The second returns a plan. It cannot start WordPress. Pass `{"id":"coupon-threshold"}` to `reproduce_cart_issue` or `export_regression_test` for a replay or a test in memory. Use `compare_cart_evidence` only with stripped `store` and `agent` objects that follow the [quote contract](FORMAT.md). Keep agent tools away from credentials, addresses, order details and session URLs.

A clickable checkout button is a poor readiness signal. Wait for the updated amount, confirm the quantity and check again after reload. See [WooCommerce #70480](https://github.com/woocommerce/woocommerce/issues/70480) and the [merged timing change](https://github.com/woocommerce/woocommerce/pull/70884). Timing varies by build and machine. A delay alone does not prove an incorrect bill.
