# Bring one cart check into a Vitest suite

A lamp still costs $1,398.50 after a change to the storefront. Did it lose its $1 discount, or did someone lower the regular price? The amount due cannot tell you. The Nuxt test checks the published offer and the regular price separately.

In the Shopify example, a catalog uses decimal dollars and a cart uses integer cents. A one-cent difference should stop the comparison. A missing total needs review.

## Try it without a store

From a clean CartParity checkout, use Node **26**, npm, Git and Python 3.11 or newer.

```sh
python -I -B examples/stores/run.py nuxt
python -I -B examples/stores/run.py shopify
```

Omit the last argument for both. On systems that call Python 3 `python3`, use that command instead. Each run downloads one public Git commit and npm dependencies, runs Vitest in a new temporary directory and removes it afterwards. The Shopify mock listens on a random loopback port. No account, API key, database or running shop is needed.

| Pinned project | Existing coverage | Extra CartParity checks |
| --- | --- | --- |
| [Nuxt WooCommerce](https://github.com/w3bdesign/nuxtjs-woocommerce/tree/76edbc777c79cf98d481db1200ad9d4d6ddfc771) (AGPL-3.0) | 25 price and product schema tests | [Three tests](nuxt.test.mjs) exercise a USD sale, a lost discount with an unchanged total, and a missing sale price. |
| [Shopify UCP CLI](https://github.com/Shopify/ucp-cli/tree/a214f10ef92ca93a5c426d596a456609e1265dd2) (MIT) | 13 release registry tests | [One test](shopify.test.mjs) calls the project's own mock `search_catalog` and `create_cart`, then checks a price change, missing total, currency change and missing line. |

A green run means the expected decisions held, including the intentional differences. To see a failure, in a disposable copy of the Nuxt test change the lamp's regular price to `$1,398.50`. Run it again. The first assertion on the verdict should fail because both units lost their discount. Restore the example before using it as a baseline.

## Run it against a change in your own checkout

The runner above always tests the pins. For a branch under development, use the host project's existing Vitest config and its normal setup in a disposable checkout. Review the example first. Add the test dependency with `pnpm add -D -E cartparity@0.10.0` if your project permits it.

1. Copy [nuxt.test.mjs](nuxt.test.mjs) to `tests/unit/cartparity.mjs` in Nuxt, or [shopify.test.mjs](shopify.test.mjs) to `test/cartparity.mjs` in UCP CLI.
2. Next to the file, create a new `cartparity.test.ts` containing `import './cartparity.mjs';` so the existing test glob discovers it.
3. Run `pnpm exec vitest run cartparity.test.ts`. Keep the assertions independent of the code under test. Choose a known product, quantity, price and currency before reading the response.
4. To make the check part of CI, review the two files and lockfile with the maintainer. The regular unit job can then pick up the new test. No separate workflow or credentials are required.

The examples only use invented data. The Nuxt case assumes free pickup and zero fees and tax. It covers the product offer before checkout. The Shopify case checks the merchandise amount in one mock cart. It never opens a payment session. A match cannot authorize a purchase.

## Reproduction boundaries

The [runner](run.py) materializes selected files, including each project's Vitest config, directly from pinned Git objects. It installs a small locked dependency set beside that selection with npm lifecycle scripts disabled. The projects keep their own licenses. No upstream source is vendored here. Review code and dependency changes before updating pins. Run only in a clean environment without credentials.

These are downstream compatibility checks maintained by CartParity. They do not establish that either project installed CartParity or endorses it. The [separate Nuxt fix](https://github.com/w3bdesign/nuxtjs-woocommerce/pull/1717) uses native tests for a Danish krone suffix. CartParity 0.10.0 does not support DKK, so the CartParity example uses USD.
