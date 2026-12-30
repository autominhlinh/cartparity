# What a total check misses

The 14 scenarios in [cases.mjs](cases.mjs) are synthetic. Three families were inspired by public reports. No production data, live transactions or plugin reproductions were used.

| Family | Difference | Equal control | Inconclusive |
| --- | --- | --- | --- |
| [Dropped fee](https://github.com/woocommerce/woocommerce-paypal-payments/issues/4445) | BRL 45.16 missing | Fee included | Missing fee field |
| [Small credit](https://github.com/medusajs/medusa/issues/18202) | JPY 1 missing | Credit retained | Unknown discount |
| [Zero decimals](https://github.com/mollie/WooCommerce/issues/1262) | Included tax changed | Same tax | Tax counted twice |

Five further cases cover a new service fee, offsetting discount, different shipping service, missing tax and equal USD quotes. The set contains five differences, four matches and five situations requiring review.

### Results on the fixed examples

| Check | Observed behavior |
| --- | --- |
| Compare rendered totals | Misses two of five differences and calls three incomplete cases equal |
| Compare all six rendered amounts | Spots all five differences but also flags every review case as a difference |
| Handwritten Playwright rules | Correctly classifies all 14 normalized pairs |
| CartParity | Correctly classifies all 14 plus a separate mixed WooCommerce/UCP example and a malformed locator |

A small custom suite is sufficient for one stable normalized format. The reusable part here is a shared decision, explicit error handling, adapters and a field-level explanation. No time saving or external accuracy is established. The fit of the three families is illustrative. The input fixtures and expected labels were written by the same team.

### Reproduce

1. Run `node test.mjs` for CLI, projections, malformed inputs and symmetry checks. The generated offset tests reuse one pattern.
2. Run `python browser.py` using the [setup instructions](README.md). It reads the cells for the two equality baselines separately from the decision. It also exercises local import and export, keyboard operation, failed input and recovery.
3. In a disposable checkout install `playwright-core@1.56.1` locally with scripts disabled. Set CHROME_BIN. Run `node locator-trial.mjs`. Both paths read the same two test elements. The handwritten baseline checks integer fields, reconciliation, matching context, matching lines and amount equality. It assumes a fixed field order and normalized inputs. The additional projection trial only exercises the adapter.

The original local run used Node 24.18.0, Chrome 159.0.8154.113 and Python Playwright 1.51.0 on Windows. Each browser used an isolated profile offline. Tool authoring times were not independently measured. Treat the next real integration as an experiment and compare setup time, missing data and maintenance cost against a hand-written test.

## 0.2.0 local store trial, 29 December 2026

The original examples above remain synthetic. For this additional run we installed WordPress 7.2 and WooCommerce 11.4.1 locally with PHP 8.4.19 and MariaDB 10.4.32. We used the classic cart in Chrome with page scripts disabled. A test product, fee rule, shipping method, tax rate and coupon drove WooCommerce's own calculation.

| Guest cart | Items | Shipping | Fee | Discount | Tax | Total | Browser vs API | MCP |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| One mug | $10 | $3 | $0 | $0 | $1.30 | $14.30 | MATCH | MATCH |
| Two mugs | $20 | $3 | $1.50 | $0 | $2.30 | $26.80 | MATCH | MATCH |
| Two mugs and coupon | $20 | $3 | $1.50 | $2 | $2.10 | $24.60 | MATCH | MATCH |

The coupon initially failed extraction. The rendered discount contained an en dash before the dollar sign. The adapter accepts that sign on a discount line and requires a positive reduction in the normalized values. A fresh trial passed all three cases.

For each cart a separate in-memory change to both subtotal and payable by one cent produced DIFF. Removing the shipping amount produced REVIEW. The six injected controls were separate from the three original reads. No order or real customer participated.

[Reproduction procedure](INTEGRATIONS.md). The deterministic suite separately checks 65 quote pairs across 13 currencies, eight refund cases and 11 rate and rounding cases. The client trial used MCP SDK 1.32.3 through stdio. It tested 14 examples, one mixed-format pair and rejection of an unknown tool. No hosted connector or global client configuration was required.

## 0.3.0 Cart Blocks trial, 29 December 2026

We repeated the local installation with WooCommerce Cart Blocks and page scripts enabled. A new variable product had Blue and Red options. We added two Blue cups at $12 each, applied $2 and $1 fixed-cart coupons and selected each taxable flat rate in turn. Handling was $1.50, with the same 10% tax setup as before.

| Service | Store API total | Visible total | Strict comparison | Client-rate comparison |
| --- | --- | --- | --- | --- |
| Ground, $3 | $27.90 | $27.90 | REVIEW | MATCH |
| Express, $8 | $33.40 | $33.40 | REVIEW | MATCH |

The cart did not display a separate shipping amount. Strict mode therefore withheld agreement. The optional comparison read the selected shipping amount from WooCommerce client state. Both sources can share state, so this result only supports consistency. Each rate trial also detected an injected one-cent difference and refused a mismatched variant. The automated checks used the same controlled guest session. They did not submit an order.

To repeat, use the fixture recipe above with a Cart Blocks page, a product with Colour options Blue and Red, SKU cup-blue on the blue variation, two taxable rates named Ground and Express, and an extra fixed coupon named second. Use a throwaway store with no payment configuration and the local-only Playwright harness `node probe.mjs 127.0.0.1:8080 14 16`, replacing the sample port, variation ID and cart page ID. The built-in fixture endpoint expects plain permalinks. This harness mutates a guest cart and uses only a loopback origin.

## 0.4.0 · What changed after the quote?

We copied the WordPress 7.1.2 and WooCommerce 10.8.2 engine files from one local project into a disposable environment. We excluded its configuration, customer database, theme and custom plugins. The database was new. Only the test harness and invented catalog were added. This checks the engine versions, without covering the original storefront or any custom pricing logic.

The guest cart used two $12 units of one variation, two fixed coupons ($2 and $1), a $1.50 handling fee and a 10% exclusive tax on discounted items and shipping. We used the same Store API guest session and changed one thing at a time.

| Check | Evidence | Result |
| --- | --- | --- |
| Read the cart again | Second API read | MATCH |
| Switch between $3 and $8 shipping | Selected rate, shipping, tax and total changed. Absolute total difference was $5.50. | DIFF |
| Raise quantity from two to three | Quantity, items, tax and total changed | DIFF |
| Reduce available stock to one | Injected into a snapshot copy | DIFF |
| Remove the stock count | Injected into a snapshot copy | REVIEW |

For reproduction, follow the Cart Blocks fixture setup above with five available units. Obtain separate cart snapshots with the Store API add-item, apply-coupon, select-shipping-rate and update-item operations in a disposable guest session. Use projectBlocks to strip each cart and attach the same fixture stock count, unit amount, option alias, capture times and terms to form checkpoints. Compare each adjacent pair with preflight. Replace only stock in the last two controls. No shopper or payment participated. The two stock controls used declared inventory. They do not measure a live inventory feed.

The separate [20-case exercise](https://autominhlinh.github.io/cartparity/safety.html) uses synthetic Shopify and ACP projections. These outcomes do not establish accuracy on live merchant accounts or independent adoption.

## 0.5.0 · How often does the total tell the wrong story?

Try the [practice store](https://autominhlinh.github.io/cartparity/storefront.html). Run `node cli.mjs lab benchmark` in the v0.10.0 source. The same 16 missions and correct cart selections go to each scripted policy.

| Rule | Correct decisions | Unsafe choices |
| --- | ---: | ---: |
| Ask for confirmation whenever totals agree, otherwise requote | 7/16 | 9 |
| Always request a new quote | 9/16 | 0 |
| Compare individual lines, stock, terms and time using preflight | 16/16 | 0 |

The first rule missed a fee offset by a discount, a color swap, unknown inventory, a shortage, an expired offer, a changed service, different return terms, stale evidence and missing shipping. The second rule avoided every unsafe decision, but it stopped three unchanged orders and failed to request fresh evidence in four cases.

The checker and practice cases come from the same project. Expected answers are public and fixed in the source. These are regression controls for a single product line in USD, not independent measurements of a model, merchant or payment system. Run `node shop-test.mjs` to exercise all 64 decision combinations, 16 deliberately incorrect carts, malformed inputs, CLI and stdio calls.

## One cart, two browser checks

Should you replace an existing Playwright assertion? If it already checks the basket you care about, keep it. A shared receipt becomes useful when you also need the same decision from a command line, a CI step and a shopping agent.

Run `node compatibility-benchmark.mjs` in a trusted checkout with Playwright and Chromium already installed. You can also pass absolute paths to an existing Playwright ES module and Chrome executable as arguments 1 and 2. The benchmark uses in-memory HTML and blocks network requests.

### What ran

Six locale and currency pairs each ran twelve cases. The two methods inspected exactly the same rendered page. The four expected matches were the reference basket, a different HTML wrapper, a reordered basket and a mapped label. Three differences covered reversed quantities, two reallocated discounts and pickup in place of shipping. Five holds covered missing shipping, an unknown label, duplicate shipping, a busy page and a missing line amount.

| Reader | Correct | False matches | Median elapsed |
| --- | ---: | ---: | ---: |
| Shop-specific Playwright | 72/72 | 0 | 5.1 ms |
| CartParity marked basket | 72/72 | 0 | 194.1 ms |

One local run on Chrome 159.0.8154.113 and Node 24.18.0. The handwritten assertion reads a fixture the harness has already settled. CartParity samples twice with an intentional 180 ms interval. Times include browser calls, exclude launching and rendering, and are specific to this run. The cases repeat across formats, so these are 72 observations of 12 designed conditions. No production traffic or user adoption was measured.

### Setup and repair cost

Both readers need visible markers, an independent expected receipt and known presentation formats. The handwritten function takes 27 lines in the script. The CartParity call takes 4 lines **plus** a product and label map and the library. The line counts exclude fixture construction. They measure integration code here, not engineering hours.

Changing a wrapper or reordering the rows required zero edits to either reader. Supporting the alternative subtotal required one alias in the policy and one mapping in the custom assertion. Neither reader guessed the meaning of an unfamiliar label. Both need a maintainer to check it before adding a mapping. There is no evidence here of faster setup or cheaper repairs across unrelated stores. Native WooCommerce controls and the limits of the UCP projection are documented [separately](COMPATIBILITY.md).
