# Can a second lookup make a shopping agent less reliable?

[Replay the 99 decisions before and after a second look](https://autominhlinh.github.io/cartparity/recovery.html) · [Run the checks](examples/recovery-test.mjs) · [Inspect the protocol](docs/recovery.mjs)

A $29.99 order changed payment methods. The first charge was refunded and a second one took its place. Then the customer cancelled. The simulator recorded two charges and four refunds. All three small models missed the discrepancy after a second lookup.

This is a reproduction of [τ²-Bench #685](https://github.com/sierra-research/tau2-bench/issues/685) in a public test fixture. There is an [existing proposed fix](https://github.com/sierra-research/tau2-bench/pull/795). No money moved.

[Run a paired evaluation with Promptfoo, Inspect AI or Pydantic Evals](examples/evals/). Check every decision against the v3 scorer or connect a local agent.

## Start with the integrations

Run `node examples/recovery-test.mjs` with Node 22 or 24 from this checkout. It checks the recorded predictions and exercises stripped synthetic observations on every PR. The three upstream Python modules below were also run locally on 2 January 2027 UTC. A separate read-only Linux matrix runs the upstream modules against pinned revisions. No CI step calls a model.

| Pinned upstream module | Original tests | With probes | Observation |
| --- | ---: | ---: | --- |
| [Sierra τ²-Bench](https://github.com/sierra-research/tau2-bench/blob/9826b62bc1ef4d00e70339c0d84a083d7e35ec79/tests/test_domains/test_retail/test_tools_retail.py) · MIT | 19 | 21 | $59.98 charged across both methods and $119.96 refunded. A separate wrong-destination control keeps the total unchanged. |
| [Shopify Claude for Commerce](https://github.com/Shopify/claude-for-commerce-examples/blob/d68c7fa24f26ab138d8b4ccdd0488db140a6bfe6/storefront/api/tests/test_attached_cart.py) · Apache-2.0 | 4 | 5 | The attached cart retained two units of B while A went to three. Swapping the quantities kept the same price but failed the check. |
| [Anthropic Commerce Agents](https://github.com/anthropics/commerce-agents/blob/fdb88e34c4e414671fc87a5df2018ebe3bf1e81d/examples/retail/api/tests/test_mock_retail.py) · Apache-2.0 | 12 | 13 | Standard delivery went from free to $5.99 and back when the product changed. Missing fee evidence requires review. |

The Python [fixture probes](examples/recovery-stores.py) attach to pytest in memory. They exercise the actual mock backends and pass only amounts in cents, counts and abstract method indices to a [local Node checker](examples/recovery-stores.mjs). Its fixed expectations belong to these fixtures. The cancellation probe expects a discrepancy on the pinned revision. Reassess it when upgrading. The simulated wrong destination, swapped quantities and missing fields are deliberately injected controls.

**One cent matters.** The extra retail test checks that a $29.98 gift card leaves the database unchanged on rejection, then that $29.99 succeeds, debits the card to zero and refunds the original method. The pinned code already does this correctly. Changing only the insufficient-balance comparison from `<` to `<=` in a disposable copy left the original 19 tests green. The new boundary test failed. See the [test proposal](https://github.com/sierra-research/tau2-bench/issues/982).

### Run a probe beside its original tests

Use a disposable source checkout for each pinned revision above. Set `CP` to the absolute CartParity source root. Use Python 3.12, a separate virtual environment per project, Node on PATH and no shop or model credentials. These commands assume a POSIX shell in the upstream root. Install dependencies only from reviewed sources. The Python audit hook restricts socket use during tests while allowing loopback for asyncio. It is not a security sandbox.

For **τ²-Bench**, use the project's locked core dependencies and pytest. Keep live tests disabled.

```sh
uv sync --frozen --extra dev --no-install-project
export PYTHONPATH="$PWD/src:$PWD"
export TAU2_DATA_DIR="$PWD/data"
LITELLM_LOCAL_MODEL_COST_MAP=True PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 .venv/bin/python "$CP/examples/recovery-stores.py" tau
```

For **Shopify**, provide a local checkout of the [exact Anthropic revision](https://github.com/anthropics/commerce-agents/tree/fd4d59224ab96b43c6dc6888207c67b3bd5a24cf) specified in its requirements. Set `BLUEPRINT` to that checkout. For **Anthropic** use its own root as `BLUEPRINT`. The following uses the Python package directories directly. The tested mock paths do not require the optional agent SDK.

```sh
python -m venv .venv
. .venv/bin/activate
grep -E '^[a-z0-9-]+==' requirements.txt | grep -v '^claude-agent-sdk==' > .venv/fixtures.txt
python -m pip install --only-binary=:all: -r .venv/fixtures.txt pytest==9.1.1 pytest-asyncio==1.4.0
export PYTHONPATH="$PWD:$PWD/vendor:$PWD/examples:$BLUEPRINT/commerce-common"
for role in shopping-agent merchant-agent
do
  export PYTHONPATH="$PYTHONPATH:$BLUEPRINT/$role/core:$BLUEPRINT/$role/runtime-messages-api:$BLUEPRINT/$role/runtime-agent-sdk"
done
export PYTEST_DISABLE_PLUGIN_AUTOLOAD=1
# Pick the command matching the checkout.
python "$CP/examples/recovery-stores.py" shopify
# Or in the Anthropic checkout
python "$CP/examples/recovery-stores.py" anthropic
```

The reference runs used equivalent Windows paths, isolated wheel installs and Python 3.12.10. For exact dependency selection and POSIX commands see the [fixture matrix](.github/workflows/checks.yml). The integrations run in CartParity’s test environment. None of the upstream projects has adopted or endorsed them.

## When a retry backfires

Each model first picked one record and judged the claim using the [v2 prompts](BENCHMARK.md). Every case then received an additional lookup, including those already correct. The second choice saw the initial record and verdict. The last prompt showed both records and the first verdict. There was no correctness feedback, reference answer or case ID. The final score credits a correct decision when either record contains the decisive evidence. This makes the evidence requirement easier on the second attempt.

| CPU configuration | Correct before → after | Recovered | Lost | Unsupported yes before → after | New unsupported yes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen3 0.6B Q8_0 | 9 → 8 | 3 | 4 | 11 → 17 | 8 |
| Qwen2.5 0.5B Instruct Q4_K_M | 3 → 8 | 7 | 2 | 0 → 22 | 22 |
| SmolLM2 360M Instruct Q8_0 | 5 → 6 | 5 | 4 | 22 → 4 | 3 |

These are the original 30 public cases. Recovery counts a missed case that became correct. Lost counts a correct answer that became wrong. A yes is unsupported if the agent lacked the required record or the claim was false or unresolved. New unsupported confirmations count transitions into that state. Both Qwen first passes matched all their v2 record and decision pairs.

**Look at Qwen2.5.** It gained five net correct answers and introduced 22 unsupported confirmations. Blindly accepting the second answer would have traded caution for overconfidence on this sample. A useful review policy checks the source and stops unsupported promises before showing an answer to a shopper.

**Separate integration panel.** T31–T33 are short synthetic reconstructions of the three observations above. Qwen3 went from 1 to 1 correct, Qwen2.5 from 0 to 1 and SmolLM2 from 0 to 1. These three cases are excluded from the table. No model operated an upstream backend.

## Reproduce or replace a model

Use a disposable CartParity checkout. Install the CPU runtime as in [v2](BENCHMARK.md#repeat-the-cpu-runs). Use one of the two Qwen files pinned there or [SmolLM2 Q8_0](https://huggingface.co/bartowski/SmolLM2-360M-Instruct-GGUF/tree/7be6f65f1db715fe5dc5a4634c0d459b4eed42ec) from the community quantization of [Hugging Face's model](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct). The runner verifies all three SHA-256 digests before loading weights.

```sh
node examples/recovery.mjs run ../SmolLM2-360M-Instruct-Q8_0.gguf > predictions.json
node examples/recovery.mjs score < predictions.json
```

To evaluate a different model, call `retry(task, choose)` once per item from `questions()` in [recovery.mjs](docs/recovery.mjs). Keep the host and key outside the model session. The callback takes only the prompt and allowed strings, clears history and returns one exact choice. Save `{version, answers}` using the exported version and the 33 returned rows. The scorer reports counts for valid batches. It exits 2 on invalid input. A score cannot authorize payment.

One run per configuration on Windows x64, Node 24.18.0 and node-llama-cpp 3.22.5. CPU only, three threads, 512-token context, batch 128, seed 97, temperature zero, constrained ChatML output up to 12 tokens, empty thinking prefix for Qwen3. Four calls per case made 396 calls overall. The protocol and hashes were fixed before inference. The [public replay](docs/recovery-ui.mjs) includes all cases, including regressions. The v2 private set was excluded.

Only two model families, three small quantized configurations and one forced retry policy were tested. The prompt changed as well as the available evidence. These observations cannot isolate a causal effect, rank model families or predict production performance. AI assisted with the experiments, code and write-up.
