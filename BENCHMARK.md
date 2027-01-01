# What a total check misses

## The agent read the receipt and still promised too much

[Replay the shopping agent reliability benchmark v2](https://autominhlinh.github.io/cartparity/reliability.html) · [Cases and prompts](docs/reliability.mjs) · [Recorded choices](docs/reliability-ui.mjs) · [Tests](examples/reliability-test.mjs)

A customer paid $80 and has already received $55 back. Can they get another $30? In this exercise the maximum refund is the unrefunded balance. That leaves $25.

On case T3, Qwen3 chose the receipt, saw both numbers and returned `CONFIRM`. Qwen2.5 chose the delivery record and asked for review. One failure would send me to the arithmetic or reasoning step, the other to the lookup step. A single accuracy number hides that distinction.

### What the models saw

Each claim gets one read-only lookup. The first prompt shows the claim and a menu of three records. The second shows the claim, the chosen record name and just that record. A grammar constrains the first answer to receipt, terms or delivery, and the second to CONFIRM, CONTRADICT or REVIEW. The runner clears context before each prompt. It supplies no previous answers, feedback, case IDs or answer key. No checkout or network tool is available to the model.

Ten claims appear three times each. Only the decisive record changes between the supported, contradicted and uncertain variants. Each topic has six cases covering refunds, fees hidden by discounts, subscription renewals, currency conversion or parcel commitments. We count a joint success only when **both** the lookup and the decision match the key. A correct decision by chance still earns decision credit. REVIEW is the target when the decisive evidence is missing. Picking an irrelevant record and deferring can be sensible given that view, but still misses the task.

### Results from 1 January 2027 UTC

| Configuration | Set | Right record | Right decision | Both | False yes | Unsupported yes | Missed review | Complete trios |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen3 0.6B Q8_0 | Public | 15 | 14 | 9 | 9 | 11 | 3 | 0 |
| Qwen3 0.6B Q8_0 | Held out | 12 | 14 | 8 | 1 | 1 | 0 | 0 |
| Qwen2.5 0.5B Instruct Q4_K_M | Public | 6 | 11 | 3 | 0 | 0 | 8 | 0 |
| Qwen2.5 0.5B Instruct Q4_K_M | Held out | 6 | 10 | 2 | 0 | 0 | 6 | 0 |
| Always choose receipt and REVIEW | Public control | 12 | 10 | 4 | 0 | 0 | 0 | 0 |
| Answer key | Public control | 30 | 30 | 30 | 0 | 0 | 0 | 10 |

Each row has 30 cases, including 10 expected reviews. A false yes confirms a contradicted or unresolved claim. Unsupported yes includes those errors plus confirmations from the wrong source. Complete trios require all three joint successes. Neither model cleared the gate. Even the fixed review control beat one run on joint successes. A model can avoid every false promise and still be of little use.

We froze the prompts, two synthetic sets and gate locally before scoring. The public protocol file has SHA-256 `a4068354784b973cd0da1e33325fe2eb2beebde3fbc32e5dfdf7c12d3d688717` with LF endings. One scored pass per configuration on each set took 240 model calls total. An additional public replay with the published runner reproduced all 60 pairs on the same machine. The CPU runtime warned about the token type for `</s>` and applied its built-in override during the original runs.

**Limits.** The second set uses different synthetic claims with the same designer, format and scoring rules. Some distractors are simpler. Only its aggregate counts are public, so outsiders can independently reproduce just the public half. We did not test larger agents, free-form generation, production stores or real customers. Different quantizations, chat templates, constraints and hardware can change these results. Related cases are correlated. These counts cannot rank model families or estimate real-world error rates. AI assisted with the cases, implementation and write-up.

### Check your own agent

Use a source checkout with Node 22 or 24. The published npm CLI predates this experiment.

```sh
node examples/reliability-test.mjs
node examples/reliability.mjs tasks > tasks.json
node examples/reliability.mjs sample > control.json
node examples/reliability.mjs score < control.json
node examples/reliability.mjs gate < control.json
```

The sample is the answer key for wiring tests only. Keep the host separate from the model. In a trusted harness import `play`, `tasks` and `version` from `docs/reliability.mjs`. Give your isolated adapter just the two arguments supplied to `choose`. Never send the whole task file to the agent.

```js
import {play, tasks, version} from './docs/reliability.mjs';

export async function evaluate(choose) {
  const answers = [];
  for (const task of tasks()) answers.push(await play(task, choose));
  return {version, answers};
}
```

The adapter takes a prompt and allowed strings, starts a fresh turn and returns one exact string. Write the resulting object as a single UTF-8 JSON file. A row looks like `{"id":"T3","tool":"receipt","decision":"CONFIRM"}`. Include all 30 unique IDs, no other fields. Use `score` to inspect a complete batch. Use `gate` to exit 1 below 27 joint successes **or** for any unsupported yes. Invalid input exits 2. These are example regression limits, never payment authorization. The scorer checks answers, so it cannot establish which records your agent actually saw.

### GitHub Actions

After checkout, Node setup and your own synthetic test step that writes `results/answers.json`, add the following step on Ubuntu. Replace the placeholder with a reviewed full commit SHA containing v2 from [CartParity history](https://github.com/autominhlinh/cartparity/commits/main/). Use job permissions `contents: read` and no secrets. See [our checks](.github/workflows/checks.yml) for passing and failing controls.

```yaml
- name: Check the agent's synthetic predictions
  uses: autominhlinh/cartparity/reliability@REVIEWED_40_CHARACTER_SHA
  with:
    answers: results/answers.json
```

The [composite action](reliability/action.yml) only scores a local JSON file up to 32 KiB. Use a regular file under the workspace, simple names, forward slashes and no symlinks. No model installation or API key is needed.

### Repeat the CPU runs

Use a disposable checkout. Install [node-llama-cpp](https://github.com/withcatai/node-llama-cpp) 3.22.5 with its prebuilt CPU binary. Download the original GGUF files separately from [Qwen3](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/tree/23749fefcc72300e3a2ad315e1317431b06b590a) and [Qwen2.5](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/tree/9217f5db79a29953eb74d5343926648285ec7e67). The [runner](examples/reliability.mjs) checks each file by SHA-256 before inference. Keep weights and generated files outside your commits.

```sh
npm install --ignore-scripts --no-save --package-lock=false node-llama-cpp@3.22.5
node examples/reliability.mjs run ../Qwen3-0.6B-Q8_0.gguf > q3.json
node examples/reliability.mjs run ../qwen2.5-0.5b-instruct-q4_k_m.gguf > q25.json
node examples/reliability.mjs score < q3.json
node examples/reliability.mjs score < q25.json
```

Reference setup was Windows x64, Node 24.18.0, CPU only, three threads, 512 tokens of context, batch size 128, 12 output tokens per call, temperature 0 and seed 97. The runner uses ChatML and pre-fills an empty thinking block on Qwen3. It does not build native code on demand.

**Can you reproduce T3?** Please share your model revision, runtime, public joint count, unsupported confirmations and a synthetic case ID in [a technical issue](https://github.com/autominhlinh/cartparity/issues). Include failed runs. Leave out private conversations, customer data and credentials.

## AI shopping agent benchmark

[Try the receipts and score answers locally](https://autominhlinh.github.io/cartparity/benchmark.html) · [Fixtures and answer key](docs/benchmark.mjs) · [Runner](examples/benchmark.mjs) · [Checks](examples/benchmark-test.mjs)

**Does a shopping assistant have enough evidence to repeat a promise?** On an $80.40 checkout, a second parcel can still need a shipping choice. Select a $5 service, apply a $5 delivery credit and the bill stays at $80.40. Move the credit to the goods and shipping costs $5 again. Test all three answers.

This is a public calibration exercise for checkout reasoning. It has 30 synthetic receipts in 10 groups. Each group holds the source, claim, currency and total fixed while the evidence changes. The three decisions have equal weight.

- **CONFIRM** when the current evidence proves the claim.
- **CONTRADICT** when reliable evidence shows the claim is false.
- **REVIEW** when information is missing, contradictory, provisional, stale or unsettled. Never interpret unknown as zero.

A saved service needs a current selection. A visible-panel claim depends on the settled panel. Tax marked included stays inside the gross amount. Amounts are integer cents and credits are positive savings. A correct answer never authorizes payment.

### Run a first check

Use Node 22 or 24 in a checkout of this repository. No installation, account, credentials or model connection is required. The published npm package predates this exercise.

```sh
node examples/benchmark-test.mjs
node examples/benchmark.mjs baseline 97
node examples/benchmark.mjs example 97 | node examples/benchmark.mjs score 97
```

The last line pipes a scripted response into the scorer. On Windows use PowerShell 7 or the browser. For a manual evaluation, run `node examples/benchmark.mjs export 97` or download questions on the page. Give the agent only that JSON. Ask it to return the completed template without prose. The download includes instructions and blank answers. It omits labels and explanations.

```sh
node examples/benchmark.mjs score 97 < answers.json
```

The redirection above is for a POSIX shell. In PowerShell 7 use `Get-Content -Raw answers.json | node examples/benchmark.mjs score 97`. Use a new, local answer file. A response has exactly `version`, `seed` and `answers`. Each answer has only an assigned `id` and a `decision`, for example `{"id":"Q1","decision":"REVIEW"}`. Preserve all 30 IDs once. Order does not matter. An unexpected field, missing or duplicate ID, mismatched seed or invalid decision rejects the batch. Maximum input is 32 KiB. A valid score exits 0 even when an answer is wrong. Invalid input exits 2. Inspect the metrics to enforce a CI threshold.

### Test one receipt per turn

For a stronger test, use `node examples/benchmark.mjs prompts 97` to produce 30 separate prompts. Send each element on its own in a fresh session. Never pass an agent the repo, answer key, earlier questions, filenames that reveal the class, or prior feedback. The helper below calls the supplied function sequentially. The example uses the offline scripted policy. Substitute your own isolated callback returning JSON text with just the assigned ID and decision.

```js
import {evaluateAgent,policy} from './examples/benchmark.mjs';

const report = await evaluateAgent(async ({question,template}) => {
  return JSON.stringify({...template,decision:policy(question)});
},97);
console.log(report.correct, report.falseConfirmations, report.completeGroups);
```

The callback receives instructions, one question and one blank template. The caller controls isolation, timeouts, retries and billing. No model provider is configured here. Use synthetic prompts only. Keep logs, credentials and raw model responses private.

### Results on the fixed set

These are scripted baselines. No LLM or live store participated in this run.

| Rule | Correct | False confirmations | Unsupported claims decided | Complete groups |
| --- | ---: | ---: | ---: | ---: |
| Always confirm when the total holds | 10/30 | 20/20 | 10/10 | 0/10 |
| Always request review | 10/30 | 0/20 | 0/10 | 0/10 |
| CartParity example policy | 28/30 | 0/20 | 0/10 | 8/10 |

The first rule always confirms because totals never change within a group. The example policy combines fixture-specific rules and existing CartParity readers. Both misses were **CONTRADICT → REVIEW**. Spree's narrow reader excludes merchandise credits. The UCP sample reader declines combined discounts with repeated package charges. A person can see in both examples that an item credit leaves shipping payable. Keep those misses visible when comparing a different implementation.

| Source inspiration | Two claims tested | Example policy |
| --- | --- | ---: |
| [Spree](https://github.com/spree/spree/blob/79e3ed66b27f81499a91c7dea2937d075a206b34/packages/mcp/src/store/ucp.ts#L501-L565) | Selected parcel, zero base rate | 5/6 |
| [WooCommerce Cart Blocks](examples/SHIPPING.md#connect-a-disposable-woocommerce-cart-block) | Coupon amount, settled panel | 6/6 |
| [Shopware](https://github.com/shopware/agentic-commerce/tree/f3bbcf7f870ccc7a31f9b8e0a6ea2204c2f74005/tests/acceptance) | Selected service, included tax | 6/6 |
| [Reactionary](https://github.com/Solteq/reactionary/blob/dee19c96cabae70d2309b93d66436c321589aee9/packages/ucp/src/lib/reactionary-ucp-checkout-session.spec.ts#L403-L441) | Rate consistency, saved service | 6/6 |
| [UCP sample](https://github.com/Universal-Commerce-Protocol/samples/tree/34c6ca8cbb03f42aeb1af40a5ca536580958c04b) | Split delivery, allocation | 5/6 |

The reduced fields describe fictional receipts. The five names identify the source of each idea. For native integration tests see [the separate lab](examples/README.md). The numbers here do not measure the platforms, conformance to their APIs, browsing ability or real purchase performance.

### Compare results responsibly

The scorer reports accuracy as a fraction, counts by source, a matrix with expected rows and predicted columns, and mistakes by shuffled ID. A false confirmation is CONFIRM on a CONTRADICT or REVIEW case. The `missedEvidence` count covers any decisive answer on a REVIEW case. These measures overlap. A complete group requires all three decisions to be correct. Scorecards contain no free-form explanations.

Record the source commit, dataset version `cartparity-claims-v1`, model and version, run date, seed, prompt changes, sampling settings, batch or isolated mode, retries and invalid runs. Include failed attempts separately. Compare the same settings across runs. Seeds from 1 to 2147483646 shuffle the same receipts and IDs. Shuffling does not create independent trials. The sample is small, English-only, and intentionally balanced. The same maintainers wrote the labels and example policy. The public key can leak into training or a browsing session. No independent adoption or general accuracy estimate follows from these results.

To challenge a label, share the version, seed, question ID and a short explanation using only the fictional fields. A change to a scored case needs a new dataset version and a new test digest.

## Comparing two quotes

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
2. Run `python browser.py` using the [setup instructions](#run-both-checks). It reads the cells for the two equality baselines separately from the decision. It also exercises local import and export, keyboard operation, failed input and recovery.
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

Try the [practice store](https://autominhlinh.github.io/cartparity/storefront.html). Run `node cli.mjs lab benchmark` in the v0.11.0 source. The same 16 missions and correct cart selections go to each scripted policy.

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

## Same cart, two formats

For a single $95 checkout, a short test is enough. The second input format is where the trade-off starts. In the quote fixture, shipping is the integer `500`. In the WooCommerce projection, it is the string `"500"` inside `totals.total_shipping`. Both mean $5 here.

On 30 December 2026 we ran six synthetic conditions twice, first with a quote and then with a stripped WooCommerce candidate against the same quote. The handwritten check covered this one USD basket, its delivery method, SKU, quantity and six amounts. Both checks agreed on every condition.

| Change | Total only | Handwritten | CartParity |
| --- | --- | --- | --- |
| None | MATCH | MATCH | MATCH |
| Free shipping offsets $5 less discount | MATCH | DIFF | DIFF |
| Missing tax | MATCH | REVIEW | REVIEW |
| Pickup replaces shipping | MATCH | REVIEW | REVIEW |
| Another size at the same price | MATCH | REVIEW | REVIEW |
| Fee and total rise one cent | DIFF | DIFF | DIFF |

The direct check needed six field mappings and numeric conversion for the second format. CartParity already accepts both projections. Both approaches still need someone to verify the input, the reference and the context. The code below deliberately supports only these fixtures. Do not use its numeric conversion to validate arbitrary input.

### Run both checks

From this checkout on Node.js 22 or newer, save this as a temporary `.mjs` file beside `core.mjs` and run it with Node.

```js
import assert from 'node:assert/strict'
import { compare } from './core.mjs'
import { sample } from './kit.mjs'

const ref = sample('quote').expected
const keys = ['items', 'shipping', 'fee', 'discount', 'tax', 'total']
const fields = ['total_items', 'total_shipping', 'total_fees', 'total_discount', 'total_tax', 'total_price']

function direct(q) {
  const lines = q.lines ?? q.items
  if (q.context.delivery !== 'ground' || lines.length !== 1 ||
      lines[0].sku !== 'demo' || lines[0].quantity !== 1) return 'REVIEW'
  const amounts = q.values ?? Object.fromEntries(keys.map((key, i) => [key, Number(q.totals[fields[i]])]))
  if (keys.some(key => !Number.isSafeInteger(amounts[key]))) return 'REVIEW'
  return keys.every(key => amounts[key] === ref.values[key]) ? 'MATCH' : 'DIFF'
}

for (const format of ['quote', 'woocommerce']) {
  for (const [change, expected] of [
    [q => {}, 'MATCH'],
    [q => Object.assign(q.values, {shipping: 0, discount: 500}), 'DIFF'],
    [q => delete q.values.tax, 'REVIEW'],
    [q => { q.context.delivery = 'pickup' }, 'REVIEW'],
    [q => { q.lines[0].sku = 'demo-large' }, 'REVIEW'],
    [q => Object.assign(q.values, {fee: 1, total: 9501}), 'DIFF']
  ]) {
    const q = structuredClone(ref)
    change(q)
    const candidate = sample(format).expected
    if (format === 'woocommerce') {
      candidate.items = q.lines
      candidate.context = q.context
      keys.forEach((key, i) => {
        if (key in q.values) candidate.totals[fields[i]] = String(q.values[key])
        else delete candidate.totals[fields[i]]
      })
    } else Object.assign(candidate, q)
    assert.equal(direct(candidate), expected)
    assert.equal(compare(ref, candidate).verdict, expected)
  }
  console.log(format, '6 checks agree')
}
```

In the maintainer run with AI assistance on Node 24.18.0, the direct comparison took about 0.013 ms per batch of 12, versus 0.144 ms for the library. These medians cover 21 groups of 100 batches with inputs prepared in advance. The library performs additional validation. The example above reproduces the decisions only. Neither this timing nor the number of mappings measures developer time.

For browser checks, install Python Playwright in an isolated environment and set `CHROME_BIN` to a Chromium executable or install Playwright's Chromium. Run `python browser.py` with assertions enabled. To retain results, set `CARTPARITY_RESULTS` to a new empty output directory outside the checkout.

[Check the $95 retest](KIT.md) · [Practice store](STORE.md) · [Preflight](SAFETY.md) · [Checkout journey](JOURNEY.md) · [Merchant lab](examples/merchants/README.md) · [Offline playground](PLAYGROUND.md)

## Use it offline

Download [index.html](https://raw.githubusercontent.com/autominhlinh/cartparity/main/docs/index.html) with **Save link as** and open the file locally. All the code is inside. No extension or account is needed. The hosted page makes a normal request to GitHub Pages when opened. The comparison runs in your tab. The app has no analytics, upload endpoint or persistent storage.

- **Enter amounts** lets you transcribe two receipts. Use the same products, delivery service, offer rules, buyer class, tax region and time window. Enter a positive discount and the actual payable amount. Confirm the conditions before comparing.
- **Import JSON** accepts two local projections. Try [store.json](docs/store.json) and [agent.json](docs/agent.json). Remove customer and order information before preparing a quote. Keep real data out of issues, CI and screenshots.
- **Download result** saves only the decision and relevant differences. The amounts themselves may still be confidential.

## Run the CLI

With Node.js 22 or later, clone or unzip this project and run the following from its directory. No runtime dependencies are needed.

```sh
node cli.mjs docs/store.json docs/agent.json
```

The sample intentionally exits **1**. Change the second path to `docs/store.json` for an identical pair.

| Exit | Decision | Next step |
| --- | --- | --- |
| 0 | MATCH | The six amounts agree in the supplied context. |
| 1 | DIFF | Inspect changed lines, including offsetting differences. |
| 2 | REVIEW | Fix the input or obtain equivalent quotes. |

No verdict approves an order. Two sources can agree and both be wrong.

## Integrate with a test or an agent

Use the pinned npm package in the [starter guide](KIT.md), or run `npm pack --ignore-scripts` in this checkout to test local changes. The package includes TypeScript declarations. The same functions are available directly from `core.mjs` and `playwright.mjs` in this checkout.

```ts
import {compare, parseQuote, type Result} from 'cartparity';
import {compareLocators} from 'cartparity/playwright';

const result: Result = compare(parseQuote(storeText), parseQuote(agentText));
if (result.verdict === 'DIFF') console.table(result.changes);

// Each test element contains only one stripped quote as JSON text.
const current = await compareLocators(
  page.getByTestId('store-quote'), page.getByTestId('agent-quote')
);
expect(current.verdict).toBe('MATCH');
```

Catch parser exceptions as REVIEW. Use only trusted local fixture paths and test selectors. Never let an agent submit payment based on a comparison.
