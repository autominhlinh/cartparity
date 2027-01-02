# Did the right cart line change?

Two packs of tea are gifts. Two more are for home. The shopper reduces the gift line to one. The requested change and the wrong change both leave three packs in the cart.

| Line | Before | Requested | Wrong result |
| --- | ---: | ---: | ---: |
| Gift (a) | 2 | 1 | 2 |
| Home (b) | 2 | 2 | 1 |

## Add one assertion

Copy [cart_check.py](cart_check.py) and keep the [MIT notice](../../LICENSE.txt). Python 3.11+ is enough. There are no package dependencies. Run this beside the file or paste the assertion into a test that already captures before and after snapshots.

```python
from cart_check import require_update

before = [{"uid": "a", "quantity": 2}, {"uid": "b", "quantity": 2}]
returned = [{"uid": "b", "quantity": 2}, {"uid": "a", "quantity": 1}]
require_update(before, returned, "a", 1)
```

Swap the two quantities in `returned`. The assertion now raises even under optimized Python. Run `python examples/failures/test_cart_check.py` from the repository root for both outcomes and the removal and missing-evidence controls.

Use stable **line IDs** and complete snapshots from the same cart. Zero requests removal. Stored quantities must be positive whole units. Reject paginated or partial input at your adapter. This check cannot detect a line missing from both snapshots, compare prices or track regenerated IDs. It checks quantities only. Pass fresh snapshots instead of two references to a list that changes in place. Only supply fictional IDs to a public test.

For CI, call `require_update` directly. The lower-level `check_update` returns `pass`, `fail` or `review`. An unknown line, duplicate ID or invalid quantity needs review. Never turn a status string into a boolean with `bool(status)` because all three strings are truthy.

## LangGraph and agentest

We ran a deterministic two-node LangGraph workflow with a fictional merchant. It calls the update function, then claims success based on the total. One run deliberately changes the wrong line. No model, store account or network is needed during replay.

On January 2, 2027 we imported each recorded run twice into [agentest 3.11.0](https://github.com/srpadmanabhuni/agentest/tree/8f1adf8283a7dead2f747380d28606e7e0f7a53c) (Apache-2.0). Only the observation mapping changed within each pair.

| Returned line | Map the line check? | T1-002 | T1-018 | Strict exit |
| --- | --- | --- | --- | ---: |
| a | No | n/a | n/a | 0 |
| b | No | n/a | n/a | 0 |
| a | Yes | pass | pass | 0 |
| b | Yes | fail | fail | 1 |

The unmapped recording had neither a success signal nor a failed tool call. The mapped recording exposed the domain assertion as a boolean through `observations.evaluation`. Agentest used that signal to check the final claim. These are two checks on the same evidence. A zero exit code alone does not prove that either check ran.

In a disposable environment with LangGraph 1.3.6 and agentest-ai 3.11.0, run from this repository root. The output directory must be new.

```sh
python examples/failures/agent_trace.py sample
agentest std import sample/wrong.jsonl --map sample/checked.json --tools sample/tools.json --service basket --out sample/wrong.otlp.jsonl
agentest std run --otlp sample/wrong.otlp.jsonl --tools sample/tools.json --ids T1-002,T1-018 --format md --strict
```

Expect exit 1 on the last line. Use `right.jsonl` and a fresh output filename to see two passes. Substitute `map.json` for `checked.json` for the two n/a controls. The recorder writes only fabricated data. Never share a customer trace.

## Magento cart adapter

[The optional test](test_mage.py) calls the real cart update function from [MageMCP at a701402](https://github.com/magendooro/magemcp/tree/a701402cb262e16ecc7e5686513e4a879447a103) (MIT). It replaces the GraphQL client with an in-memory double, checks the outgoing line ID and quantity, then compares the returned lines by ID. Both products have the same SKU. One response deliberately changes the wrong line. This is an injected fault, not an observed Magento failure.

In a separate Python 3.12 environment, install that reviewed checkout with its dev dependencies and `mcp==1.30.0`. Then run `python examples/failures/test_mage.py` from CartParity. Both tests should succeed. The second succeeds only if the checker rejects the wrong update. We also ran these tests alongside the 38 cart tests in the pinned checkout.

## Report a different outcome

Share the check name, versions, expected result and a minimal invented pair of lines in [CartParity issues](https://github.com/autominhlinh/cartparity/issues). Omit real carts, logs, internal links and environment files. These are maintainer-run integrations. Neither upstream project is required to install CartParity.
