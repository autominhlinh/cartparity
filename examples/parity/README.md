# Would the tests catch the wrong size or a missing penny?

These checks run a CartParity spec alongside a small selection of tests from two public projects. Run just one project from this checkout with Python 3.12+, Node 24.18 and npm 11.

```sh
python -I -B examples/parity/run.py agentrypoint --prove
python -I -B examples/parity/run.py wcpos --prove
```

Omit `--prove` for an ordinary test run. Use `all` to run both projects. The script fetches source from GitHub, verifies each SHA-256, and installs locked test dependencies from npm with install scripts disabled. It runs third-party code, so use a disposable environment without credentials. The test fixtures are local. No merchant, model, payment or store login is involved.

## A four-item basket with the wrong sizes

[AgentryPoint](https://github.com/VisionAIx/agentrypoint/tree/dbd31045ca608f105aa0560f4fc67e633a90fc33/packages/demo-store/src) (Apache-2.0) can render the same basket as Shopify Ajax or WooCommerce Store API data. Both views can show four items and £68 even if the M and L quantities trade places.

The [Vitest spec](agentrypoint.test.mjs) compares each view to the requested variants, then swaps quantities. A different basket needs review. A matching basket with an extra fee and an equal discount is a price difference. A missing tax field needs review. The demo case covers merchandise only, before shipping is calculated.

## Two ways to reach £95

[WCPOS](https://github.com/wcpos/monorepo/tree/f3c2def81f442f5ea6147a3aa19009ffded4f6ea/packages/order-math) (MIT) rounds shipping per line. A £100 item with a £10 discount and £5 delivery costs £95. Reduce the discount to £9.99 and split shipping into £1.005 and £3.98. Half-up rounding gives £4.99 for delivery. Both receipts still say £95.

The [Jest spec](wcpos.test.cjs) checks both one-penny changes. It also compares order math with the existing two- and six-place server fixtures at posted precision. It rejects sub-penny fees instead of rounding them away. The test maps the workspace testing import directly to the upstream oracle module. It leaves native line-level precision rules intact.

## Read the control results

With `--prove`, the runner deliberately damages only its temporary copy. It substitutes the parent SKU for the WooCommerce variant SKU, or replaces the shipping helper with JavaScript's naive decimal rounding. These are **injected controls**, not reported bugs.

| Selection | Original | With the spec | Injected, original only | Injected, with the spec |
| --- | ---: | ---: | ---: | ---: |
| AgentryPoint cart | 9 passed | 13 passed | 9 passed | 3 failed in the added spec |
| WCPOS order totals | 52 passed | 58 passed | 52 passed | 1 failed in the added spec |

The final test process must exit 1. The wrapper exits 0 only if both clean runs pass, the original selection still passes under the control and the new spec catches it. A failed download, missing tests or an unrelated test failure stops the run.

These are downstream experiments with CartParity 0.11.0. The original repositories have not adopted these specs. No upstream code is bundled here. To try a different revision, review the selected files, update the commit and hashes together, and rerun the clean and injected cases.
