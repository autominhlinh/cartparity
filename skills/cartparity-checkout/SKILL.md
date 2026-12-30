---
name: cartparity-checkout
description: Compare a storefront and shopping agent quote, investigate masked fees, or build a WooCommerce cart regression check with CartParity. Use for pre-payment quote parity, including incomplete tax, discounts, delivery choices and variants.
---

# Compare checkout quotes

Determine whether the same buyer would see the same bill for equivalent conditions. Stop at the cart. Never place orders, charge funds, request credentials or send raw checkout data to an agent.

## First run

From this skill directory run the two controls with a trusted Node 22+ runtime.

```sh
node scripts/check.mjs examples/store.json examples/store.json
node scripts/check.mjs examples/store.json examples/agent.json
```

Expect exit 0, then exit 1. The second pair has the same payable amount and a new fee offset by a discount. A CI job must inspect the exit code even when totals agree.

## Before reading a pair

- Confirm the user has authorized the exact local files or disposable shop. Use the smallest safe selection. Prefer synthetic fixtures. Do not paste raw Store API responses, email, addresses, cart tokens, cookies or customer IDs into a model.
- Check the variant, quantity, buyer tier, region, quote window, currency, tax basis, promotions and selected delivery service independently. If any of these differ or are unknown, report REVIEW and request the smallest missing fact. Never fill a missing amount with zero.
- For a stripped pair, pass the two file paths as separate arguments to scripts/check.mjs. Use a trusted runtime and regular files only. In an already approved local MCP client the equivalent tool is compare_checkout_quotes with two object arguments. Do not install or configure a server on the user's behalf unless separately authorized.
- For WooCommerce, use the versioned [integration guide](https://github.com/autominhlinh/cartparity/blob/v0.11.0/INTEGRATIONS.md). Distinguish the classic shortcode from Cart Blocks. Capture a single guest session before payment. Treat unsupported layouts and stale snapshots as REVIEW.

## Report the smallest useful conclusion

- MATCH (0) covers the supplied lines only. Do not treat it as approval to pay.
- DIFF (1) identifies which fields changed. Report the currency and signed payable difference if safe. A positive discount delta reduces the bill. Explain offsetting changes even at a zero payable delta.
- REVIEW (2) means the evidence is incomplete or incompatible. Name the missing field or condition and rerun only after it is corrected.
- If execution fails outside these decisions, report the error separately. Never turn an exception into a match.

Use integer minor units. For private work keep results local and redact values from public logs. Include the tested version, environment, source of each quote and any untested assumptions. See [the input contract](https://github.com/autominhlinh/cartparity/blob/v0.11.0/FORMAT.md).

## Before the buyer confirms

For fresh safety snapshots, use scripts/check.mjs with --preflight followed by the first and current file paths. The MCP equivalent is check_checkout_changes. Use the [snapshot guide](https://github.com/autominhlinh/cartparity/blob/v0.11.0/SAFETY.md). Stop on a change, missing evidence, timeout or error. Even a match needs explicit buyer confirmation. Do not pay.

## Practice without a store account

Run `node scripts/check.mjs lab catalog` to read the synthetic requests. Pass a practice JSON file with `node scripts/check.mjs lab request.json` or use the read-only practice_checkout MCP tool. See the [store guide](https://github.com/autominhlinh/cartparity/blob/v0.11.0/STORE.md). Keep first attempts and record unsafe choices separately. Only synthetic catalog entries belong in the lab. Never treat a benchmark score as permission to pay.

## Verify a cart handoff

Use the [handoff guide](https://github.com/autominhlinh/cartparity/blob/main/HANDOFF.md) with this source revision. Compare the promised selection, the store response and an independently observed settled buyer basket. Run `node scripts/check.mjs handoff handoff.json` with a stripped local file or call `check_cart_handoff` in an approved isolated server. Inspect the stage and changed fields. Stop on DIFF, REVIEW, missing evidence or errors. Request buyer confirmation on MATCH. A successful HTTP response cannot establish that the buyer received the promised basket. Never send a session URL, raw response, customer identity, cookie or payment data to a model.

### Mixed baskets

Use stable product and variant aliases. Check quantities per pair even if totals match. Verify itemized coupons, fees and taxes only with matching coverage at every stage. Treat missing detail as REVIEW. Rehearse with the [agent kit](https://github.com/autominhlinh/cartparity/blob/v0.11.0/AGENT-KIT.md). Never pass the raw codebook or a session link to a model.

## Trace a checkout

For two or more consecutive observations use [the journey guide](https://github.com/autominhlinh/cartparity/blob/v0.11.0/JOURNEY.md) and the separate 0.11.0 CLI (`cartparity journey TRACE.json`) or `check_checkout_journey` in the reviewed 0.11.0 bundle. The standalone skill script only covers the earlier commands. Keep an accepted quote as the first observation. Use numeric coupon aliases and verify readiness independently. Report the first changed step even if the last price recovers. Missing evidence requires review. Never send a real trace to an agent.

## Diagnose Store API and page differences

Use the [0.11.0 test guide](https://github.com/autominhlinh/cartparity/blob/v0.11.0/WOO.md) with a separate Node package. Start with `cartparity demo` and `cartparity init playwright` in a disposable directory. Confirm one MATCH and two deliberate differences. Only use the live connector against an explicitly authorized test origin. Never run the QIT starter against a real shop. Keep the fixture fixed. Report the first changed surface and fields, omit prices and raw artifacts, then rerun an unchanged control. Missing rows or unstable evidence require review. Do not change a pricing rule, bypass a test or deploy.

## Reproduce before filing an issue

Use the [0.11.0 playground guide](https://github.com/autominhlinh/cartparity/blob/v0.11.0/PLAYGROUND.md). The optional CLI is separate from this skill. List cases with list_regression_cases. Try reproduce_cart_issue with coupon-threshold and coupon-boundary. Expect DIFF and MATCH respectively. Check update-loading for REVIEW. Use compare_cart_evidence only for two stripped quotes. Ask export_regression_test for a synthetic test and fixture in memory. Never claim that offline examples reproduce an upstream bug.

Use prepare_test_store for the plan. Obtain authorization before downloading dependencies and starting a local test shop. Check quantity, coupon presence and total after reload. A button becoming clickable cannot establish a settled total. Record the tested versions. Stop before checkout.

## Verify an observed regression

With the separate CartParity 0.11.0 CLI, run `cartparity doctor --json` locally. Preview `cartparity init PLATFORM --dry-run` and create the starter only in an approved scratch directory. Capture an independent reference, the old failure and the result on an isolated candidate. Use `cartparity verify-fix EVIDENCE.json --ci` or the read-only `verify_checkout_fix` tool on stripped data. See the [input guide](https://github.com/autominhlinh/cartparity/blob/v0.11.0/KIT.md). Do not copy HTML reports into chat. A missing price needs review unless a settled view positively confirms an absent price. Never change the reference to force a pass. The bundled comparison script does not implement the kit CLI.
