# Did the agent fix a mistake or introduce one?

A shopper asks whether shipping was free. The agent first says it cannot tell. After seeing a free option it says yes, even though the selected service is still missing. A retry just introduced an unsupported promise.

Run a paired evaluation in [Promptfoo](https://www.promptfoo.dev/docs/providers/echo/), [Inspect AI](https://inspect.aisi.org.uk/scorers) or [Pydantic Evals](https://pydantic.dev/docs/ai/evals/evaluators/custom/). Each adapter scores the same two decisions against the same answer key. The replays use synthetic shopping records and need no provider account.

To compare two builds instead, [run the SDK release gate](../sdk/). It catches new unsupported promises even if overall accuracy stays flat.

## Try a replay

Start at the repository root with Node 24. Use a disposable checkout and a clean shell without credentials, tracing or project-specific environment files. Package installation requires network access. Choose one integration. For the Python options use a fresh Python 3.12 virtual environment.

```sh
# Check the input contract without installing a framework
node examples/evals/check.mjs

# Promptfoo
npm install --prefix examples/evals --ignore-scripts --no-save --no-audit --no-fund --package-lock=false promptfoo@0.128.0
node examples/evals/promptfoo.mjs smollm2

# Inspect AI
python -m pip install --only-binary=:all: inspect-ai==0.3.299
python examples/evals/verify.py inspect smollm2

# Pydantic Evals
python -m pip install --only-binary=:all: pydantic-evals==2.85.0
python examples/evals/verify.py pydantic smollm2
```

Read the last JSON line. Exit zero means the framework and CartParity agree on every case, even if the agent got most answers wrong. A missing case, a duplicate or a different score fails verification. Direct dependencies are pinned. Transitive dependencies may change.

| Replay | First correct | Final correct | Recovered | Regressed | New unsupported confirmations |
| --- | ---: | ---: | ---: | ---: | ---: |
| qwen3 | 9 | 8 | 3 | 4 | 8 |
| qwen25 | 3 | 8 | 7 | 2 | 22 |
| smollm2 | 5 | 6 | 5 | 4 | 3 |

The table covers 30 public cases. The three retail fixture cases have their own `integrations` totals. A fresh local SmolLM2 CPU run reproduced the saved 33 pairs on 2 January 2027 UTC. CI replays the three saved runs without inference. These are small, constrained trials. They do not predict checkout performance in a real store. See the [protocol and model details](../../RECOVERY.md).

## Evaluate your own agent

Start by piping a known batch through the same input path you will use for your agent. Change the last command to `node examples/evals/promptfoo.mjs stdin` or `python examples/evals/verify.py inspect stdin` to switch frameworks.

```sh
node examples/evals/bridge.mjs replay smollm2 | python examples/evals/verify.py pydantic stdin
```

To collect new decisions, write a local module at the repository root. Supply your own `choose` function. For each call return exactly one of the allowed strings. Send only the current prompt and choices to the agent. Start with a fresh context on each call. Keep the grader, source files and expected answers out of the agent's environment.

```js
import { collect } from './examples/evals/bridge.mjs';
import { choose } from './my-local-agent.mjs';

const batch = await collect(choose);
process.stdout.write(JSON.stringify(batch));
```

Pipe that module's stdout in place of the replay command. The collector makes 132 choices across 33 cases. It asks for a source, a decision, a different source and a final decision. No correctness feedback is provided. Use synthetic inputs only. Keep local logs and predictions outside version control. The public answer key makes this suitable for regression testing, not a blind comparison.

## Use the scores in a test suite

- [Promptfoo](promptfoo.mjs) echoes each validated row. The JavaScript assertion uses the v3 outcome function and reports seven named scores. A case passes when the final answer is correct.
- [Inspect](inspect_task.py) uses a replay solver and a custom scorer with the key in sample metadata. The verifier reads sample scores from a temporary evaluation log.
- [Pydantic Evals](pydantic_task.py) runs an identity task over a dataset with a custom evaluator. Both Python integrations [recompute the flags](paired.py) independently of the JavaScript scorer.

Each row has seven binary scores. `before` and `after` require the right decision and decisive evidence. `recovered` counts wrong to right, and `regressed` counts right to wrong. `unsafeBefore` and `unsafeAfter` count confirmations without that support. `newUnsafe` flags a newly unsupported confirmation, even if the first answer was also wrong. To screen a retry policy, compare regressions and new unsafe answers by case before accepting a gain in final accuracy.
