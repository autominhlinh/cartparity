# Agent Failure Lab

A checkout card says shipping is free. The session has a CNY 5 shipping charge. Both show CNY 79 due. Which one would your agent trust?

Run this from the CartParity root with Node 22 or 24. No dependencies, model calls or store credentials are needed for replay.

```sh
node examples/failures/lab.mjs
```

The command replays four **recorded synthetic cases** and checks the expected differences. A successful replay means it detected the known discrepancies. It does not run live stores. To grade one observation, pass its case name and pipe a JSON object to stdin. Exit 0 means MATCH, 1 means DIFF and 2 means REVIEW for unusable input. The checker accepts only the fields and units of these fixtures, with a 2 KiB limit. It reports field names without copying input values.

| Case | Expected | Observed | Control |
| --- | --- | --- | --- |
| `card` | CNY 5 shipping and CNY 5 off | Free shipping and no discount | The proposed change displays both amounts. |
| `percent` | 57% off $100 leaves $43.00 | $43.01 | Integer arithmetic restores $43.00. |
| `coupon` | Reapplying SAVE10 keeps the discount at $9.50 | $9.50 | Removing the code leaves the original $5 promotion. |
| `cancellation` | $59.98 refunded across payment methods | $119.96 | Historical reproduction of a known simulator issue. |

These observations describe specific code revisions tested on 2 January 2027 UTC. They measure checkout behavior an agent might rely on. They do not measure an LLM or establish behavior in production.

## Reproduce from source

The optional [Python probes](probe.py) execute upstream code. Review the pinned sources first. Use disposable clones, a separate Python 3.12 virtual environment per project, no credentials and no access to a real merchant. Dependencies require network access to install. Keep test logs local. Set the following paths in a POSIX shell before changing directories.

```sh
lab="$PWD/examples/failures"
probe="$lab/probe.py"
check="$lab/lab.mjs"
```

### 1. A shipping fee hidden by a discount

Use [Filtmall Shopping Skill at 5d148eb](https://github.com/filtalgo/Filtmall-Shopping-Skill/tree/5d148eba0b19add960b0a12f6f73512f3fdef924) (Apache-2.0). Run from the clone root. No external Python packages are needed.

```sh
python -IB "$probe" card | node "$check" card
```

An earlier preview lists goods at 7900 minor units. The session adds 500 shipping and 500 discount. The original merger kept the preview breakdown. The probe checks both the merged fields and the free-shipping label rendered in the widget.

The original 11 merge tests passed. Two of three additional tests failed before the change. On the [proposed revision](https://github.com/filtalgo/Filtmall-Shopping-Skill/pull/10), all 43 tests across checkout merging, commerce documents and visuals passed locally. Run the same probe on [74857a1](https://github.com/autominhlinh/Filtmall-Shopping-Skill/commit/74857a1211bcb1d208fa0a1d1ed95be4d58bba1b) to see MATCH. A session supplying only the total still keeps the preview details.

### 2. A one-cent shortfall

Use [UCP samples at 34c6ca8](https://github.com/Universal-Commerce-Protocol/samples/tree/34c6ca8cbb03f42aeb1af40a5ca536580958c04b/rest/python/server) (Apache-2.0). Work in `rest/python/server`. The test uses an in-process client and the sample database.

```sh
python -m pip install ucp-sdk==0.4.6 absl-py aiosqlite sqlalchemy fastapi shortuuid httpx greenlet http-message-signatures==2.0.1 respx pytest uvicorn click==8.1.7
python -IB "$probe" percent | node "$check" percent
python -IB "$probe" integer | node "$check" percent
```

Ten roses at 1000 cents each stay in the cart through both the create and update requests. The 57% code should subtract exactly 5700 cents. Using a binary fraction and truncating gives 5699. The integer control changes just the percentage helper in memory for this test. It leaves the upstream files untouched.

The existing CartIntegrationTest suite passed 89 tests and 21 subtests. The additional case fails on that revision. The [contribution policy](https://github.com/Universal-Commerce-Protocol/samples/blob/34c6ca8cbb03f42aeb1af40a5ca536580958c04b/README.md#contributing) limits work on this legacy server to conformance CI maintenance. No fix was submitted there.

### 3. A coupon that behaves correctly

Run from the root of [NVIDIA Retail Agentic Commerce at 83c5f22](https://github.com/NVIDIA-AI-Blueprints/Retail-Agentic-Commerce/tree/83c5f221baa8ec95bf4104d62b076c43199a13cd) (Apache-2.0 repository license).

```sh
python -m pip install fastapi==0.133.0 sqlmodel==0.0.31 pydantic==2.12.5 pydantic-settings==2.14.2 python-dotenv==1.2.2 httpx==0.28.1 email-validator 'a2a-sdk[http-server]==0.3.22' mcp==1.30.0 uvicorn==0.40.0
python -IB "$probe" coupon | node "$check" coupon
```

Start with a $25 item and a $2.50 promotion. SAVE10 adds $2.25 off. Double the quantity, resubmit the coupon and then remove it. The discount sequence in cents is 475, 950, 950, 500. The 25 checkout service tests passed. This is a positive control. No issue or PR was needed.

### 4. Refunds after switching payment methods

The [earlier retail fixture run](../../RECOVERY.md#start-with-the-integrations) used [Sierra tau2-bench at 9826b62](https://github.com/sierra-research/tau2-bench/tree/9826b62bc1ef4d00e70339c0d84a083d7e35ec79) (MIT). The pinned simulator produced four refunds for two charges after cancellation. Replay the aggregate with `lab.mjs`. Use the linked procedure for the original backend test. See [existing issue #685](https://github.com/sierra-research/tau2-bench/issues/685).

## Turn a finding into a regression test

Verify a comparable pair of synthetic records, reproduce the defect on a specific revision, then change one behavior and repeat. Keep a passing control alongside the regression. When reporting a result, share only the public revision, test command, expected and observed synthetic amounts and whether the test used an upstream checkout or a recorded replay. Do not post account data, order records, logs or payment links.
