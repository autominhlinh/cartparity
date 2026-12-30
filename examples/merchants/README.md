# Merchant Compatibility Lab

A shopper sees a five-dollar discount with two minus signs. A free variant has a price in the catalog but none on the product page. A checkout shows ¥500 while the amount prepared for a payment form is 50,000.

These are small, repeatable checks against specific storefront revisions. They don't contact a merchant or submit a payment. A passing baseline means the recorded behavior was reproduced. It doesn't certify a platform or tell you whether the latest storefront still has the bug.

## Reproduce one case

Use Python 3.12+, Git, Node 24 and npm. Run from the CartParity checkout. The first command should exit 0. The second should exit nonzero on the same revision.

```sh
python3 -I -B examples/merchants/run.py vendure
python3 -I -B examples/merchants/run.py vendure --expect-fixed
```

Replace `vendure` with `saleor`, `medusa` or `all`. A run fetches pinned public source from GitHub and locked dependencies from npm. It builds selected modules in a temporary directory, disables install scripts and uses a separate home. Run on a disposable machine without secrets. This is executable third-party code.

| Storefront and source | Observation | What should change |
| --- | --- | --- |
| [Vendure starter](https://github.com/vendurehq/nextjs-starter-vendure/tree/7d06ae00e09684512ad13ef45077f06de838dc3d) | The order view renders a signed −500 cent coupon as `--$5.00`. CartParity reports REVIEW because this text is ambiguous. | Format the signed value once. Leave the total alone. |
| [Medusa DTC](https://github.com/medusajs/dtc-starter/tree/0853354eab14772e26d0e8b330225f87b18cbdc9) | UCP has a zero amount, but the selected variant has no display price. REVIEW preserves the distinction between zero and missing. | Keep a real zero. A $19.99 sale already matches. |
| [Saleor Storefront](https://github.com/saleor/storefront/tree/e6d340a5173a0bad79f5105698b6d22a0fa96feb) | The Stripe Elements helper multiplies JPY, VND and KRW by 100. DIFF measures the discrepancy in minor units. USD matches. | Use [Stripe's charge units](https://docs.stripe.com/currencies#zero-decimal). This checks a form option, without inferring what a customer paid. |

## Verify a fix

1. In a scratch checkout, review the upstream change and replace just that project's full commit ID in [run.py](run.py) with a trusted revision available in the same public repository.
2. Run the single project with `--expect-fixed`. Require MATCH on the corrected value. One-cent controls still have to produce DIFF, and a missing checkout total still requires REVIEW.
3. Inspect the assertion and source when a revision changes. A missing module, install error or unexpected value also exits nonzero. Before moving a weekly pin, review the license and imports, then update the baseline with the observed evidence.

[check.mjs](check.mjs) uses CartParity 0.10.0. It renders Vendure's order detail and price with layout and localization stubs, compares Medusa's price helper with its UCP output, and calls Saleor's amount helper directly. The generated quotes isolate one value at a time. They don't represent full baskets, taxes or end-to-end checkouts.

The weekly read-only workflow runs all three pinned baselines. On Linux, `--linux-tests` also runs Vendure's upgrade protocol tests and Saleor's lock checks, skill and translation fixtures. Saleor's own checkout amount suite runs on every Saleor invocation. The translation tests start a local fake server. No store credentials are required.

Vendure and Medusa starters use MIT licenses. Saleor Storefront uses FSL-1.1-ALv2. Review each linked revision's license before reuse. Upstream source is fetched at test time and isn't bundled here.
