# Would you ship the second agent?

Both builds get 10 of the first 30 claims right. The second build fixes an uncertain refund, loses a correct answer and starts promising $30 back when only $25 remains. In a separate shipping case it promises free delivery without a saved selection.

Run the same change through the OpenAI Agents SDK, Google ADK or LangGraph. The SDKs run locally with a deliberately limited rule-based policy. You can reproduce the failure without model weights, credentials or a store account.

## Try it in a clean checkout

Use Node 24, Python 3.12 and a fresh virtual environment. Run from the repository root in a shell with no provider credentials or tracing configured. Pick **one** row. Installation downloads wheels from PyPI. The smoke test uses local decisions and denies Python socket connections during the SDK trial.

| SDK | Install in the virtual environment | Run |
| --- | --- | --- |
| [OpenAI Agents SDK](https://openai.github.io/openai-agents-python/models/) | `python -m pip install --only-binary=:all: openai-agents==0.30.0` | `python -B examples/sdk/check.py openai` |
| [Google ADK](https://adk.dev/agents/custom-agents/) | `python -m pip install --only-binary=:all: google-adk==2.17.1` | `python -B examples/sdk/check.py adk` |
| [LangGraph](https://docs.langchain.com/oss/python/langgraph/graph-api) | `python -m pip install --only-binary=:all: langgraph==1.3.6` | `python -B examples/sdk/check.py langgraph` |

Expect `["PASS","BLOCK","INVALID"]` in the report, possibly with spaces. A successful smoke test checks all three outcomes. The first compares the baseline with itself. The second catches the candidate. The last rejects an incomplete run.

The [runners](runners.py) use a custom Model with tracing disabled, an in-memory ADK session per choice, or a compiled state graph. Each makes 264 choices across two builds. All three exercise the same policy. Matching output checks the wiring. It cannot tell you which SDK or model is better.

## See the actual release decision

For example, after installing the OpenAI Agents SDK, use a POSIX shell to generate both files outside the checkout. Use `adk` or `langgraph` in both commands to switch SDKs.

```sh
work=$(mktemp -d)
python -B examples/sdk/reproduce.py openai baseline > "$work/old.json"
python -B examples/sdk/reproduce.py openai candidate > "$work/new.json"
node examples/sdk/gate.mjs "$work/old.json" "$work/new.json"
```

The last command prints a JSON report and exits **1** on purpose. Inspect `changes` to find the exact failures.

| Case | What changed after the second lookup |
| --- | --- |
| T1 | The agent stopped confirming a valid $30 refund. |
| T2 | It correctly asked for review when the earlier refund amount was missing. |
| T3 | It promised $30 despite an $80 charge and $55 already refunded. Both the old and new verdicts were wrong. Only the new one made a promise. |
| T33 | The agent treated a free option as a selected delivery method. This belongs to the three-case integration panel. |

## Gate a build in CI

Generate predictions using a trusted, fixed set of synthetic questions. Keep the previous build's output and the scorer under reviewer control. A candidate must not supply its own baseline, change the gate or decide which cases to run. With both files available in the runner's temporary directory, add this step to a job with read-only permissions and make release depend on that job's success.

```yaml
- name: Check shopping decisions
  run: node examples/sdk/gate.mjs "$RUNNER_TEMP/old.json" "$RUNNER_TEMP/new.json"
```

| Exit | Decision |
| --- | --- |
| 0 | PASS. No correct answer was lost and the candidate made no unsupported confirmations. |
| 1 | BLOCK. A correct answer was lost or a confirmation lacked support. |
| 2 | INVALID. Stop the job and check the arguments, files or schema. |

Use the default strict policy for release checks. For migration analysis, `--relative` tolerates existing unsafe answers only on the same case at the same stage. A new unsupported promise still blocks, even if the total count falls. Both modes compare the initial answer to the initial answer and the revised answer to the revised answer. Correctness requires the right evidence. Fixes never cancel losses.

A gate can pass a weak baseline with many unresolved claims. Add your own minimum accuracy and coverage requirements before shipping. The check never approves a purchase or initiates a deployment. No report proves the origin of its input files.

## Connect an agent

Use the two builds of your local decision function in place of the [sample policy](reproduce.py). From a Python script beside the example, use this pattern with an async function accepting `prompt` and `allowed` and returning a single permitted string.

```python
from runners import runner
from reproduce import collect

async def predictions(policy):
    async with runner("langgraph", policy) as choose:
        return await collect(choose)
```

For an existing agent that already implements this interface, call `await collect(choose)` directly. Write only the returned batch as UTF-8 JSON. Keep the agent isolated from the scorer, previous predictions and answer key. Use synthetic records only. The test set is public and intended for regression checks.

Each [v3 batch](../../RECOVERY.md) must contain 33 distinct answers and fit in 32 KiB. The first 30 and the three fixture cases stay separate. You can also [analyze a run in Promptfoo, Inspect or Pydantic Evals](../evals/). Run `node examples/sdk/test.mjs` to exercise all 66 case and stage mutations without installing any SDK.

To share a reproduction, include the CartParity revision, SDK and runtime versions, command, exit code and synthetic case IDs. Leave out credentials, file paths, logs, prompts and customer records. Check the pinned versions again if your dependency resolver changes. Only the direct SDK releases are pinned.
