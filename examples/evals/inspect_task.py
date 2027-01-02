"""An Inspect task for scoring a replay. No model request is made."""
import json

from inspect_ai import Task, eval as inspect_eval, task
from inspect_ai.dataset import Sample
from inspect_ai.model import ModelOutput
from inspect_ai.scorer import Score, mean, scorer
from inspect_ai.solver import solver

from paired import METRICS, metrics, packet, verify


@solver
def replay():
    async def solve(state, generate):
        state.output = ModelOutput.from_content(model="replay", content=state.input)
        return state
    return solve


@scorer(metrics={key: [mean()] for key in METRICS})
def cartparity():
    async def grade(state, target):
        return Score(value=metrics(json.loads(state.output.completion), state.metadata["key"]))
    return grade


def make_task(data):
    samples = [Sample(id=c["id"], input=json.dumps(c["row"]), metadata={"key": c["key"]})
               for c in data["cases"]]
    return Task(dataset=samples, solver=replay(), scorer=cartparity(), name="cartparity_replay")


@task
def shopping_replay(name: str = "qwen3"):
    return make_task(packet(name))


def evaluate(data, directory):
    log, = inspect_eval(make_task(data), model="mockllm/model", display="none",
                        log_dir=directory, log_samples=True)
    if log.status != "success":
        raise RuntimeError("Inspect failed to evaluate the replay")
    return verify(data, [(s.id, s.scores["cartparity"].value) for s in log.samples])
