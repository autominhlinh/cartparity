"""Pydantic Evals adapter for synthetic v3 batches."""
from pydantic_evals import Case, Dataset
from pydantic_evals.evaluators import EvaluatorContext

from paired import metrics, verify


def cartparity(ctx: EvaluatorContext) -> dict[str, int]:
    return metrics(ctx.output, ctx.metadata)


def evaluate(data):
    cases = [Case(name=c["id"], inputs=c["row"], metadata=c["key"]) for c in data["cases"]]
    dataset = Dataset(name="shopping_replay", cases=cases, evaluators=[cartparity])
    report = dataset.evaluate_sync(lambda row: row, name="cartparity", progress=False)
    if report.failures:
        raise RuntimeError("Pydantic Evals failed to evaluate one or more samples")
    return verify(data, [(case.name, {k: s.value for k, s in case.scores.items()})
                         for case in report.cases])
