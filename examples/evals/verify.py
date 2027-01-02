"""Compare framework results to the original CartParity scorer."""
import json
import sys
from tempfile import TemporaryDirectory

from paired import packet, verify


def main(framework, name):
    data = packet(name)
    # A duplicate with the same total count must fail before a report is trusted.
    sample = [(c["id"], c["expected"]) for c in data["cases"]]
    for invalid in (sample[:-1], sample[:-1] + sample[:1], [(sample[0][0], {})] + sample[1:]):
        try:
            verify(data, invalid)
        except ValueError:
            continue
        raise RuntimeError("Invalid observations were accepted")
    if framework == "inspect":
        from inspect_task import evaluate
        with TemporaryDirectory() as directory:
            return evaluate(data, directory)
    if framework == "pydantic":
        from pydantic_task import evaluate
        return evaluate(data)
    raise ValueError("Choose inspect or pydantic")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Choose inspect or pydantic and a replay name")
    print(json.dumps(main(*sys.argv[1:])))
