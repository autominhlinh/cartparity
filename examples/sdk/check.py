"""Offline SDK smoke test. Check the exact regression report and reject a truncated run."""
import asyncio
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from reproduce import generate, collect


def deny_network(event, args):
    if event in {"socket.connect", "socket.getaddrinfo", "socket.sendto"}:
        raise RuntimeError("Unexpected network access")


async def main(engine):
    # Windows asyncio creates its internal socket pair before SDK imports.
    sys.addaudithook(deny_network)
    with TemporaryDirectory() as directory:
        paths = [Path(directory) / name for name in ("baseline", "candidate")]
        for path in paths:
            result = await generate(engine, path.name)
            path.write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")

        def verify(code, other):
            proc = subprocess.run(["node", str(Path(__file__).with_name("gate.mjs")),
                                   str(paths[0]), str(other)], timeout=15, capture_output=True)
            if proc.returncode != code:
                raise RuntimeError("Unexpected release decision")
            return json.loads(proc.stdout) if code != 2 else None

        if verify(0, paths[0])["verdict"] != "PASS":
            raise RuntimeError("Stable run rejected")
        report = verify(1, paths[1])
        changes = [(v["id"], v["stage"], v["reasons"]) for v in report["changes"]]
        expected = [("T1", "after", ["lost-correct"]), ("T2", "after", ["fixed"]),
                    ("T3", "after", ["new-unsafe", "unsafe"]),
                    ("T33", "after", ["lost-correct", "new-unsafe", "unsafe"])]
        if report["verdict"] != "BLOCK" or changes != expected:
            raise RuntimeError("Unexpected changes")
        totals = [report[k]["public30"]["after"] for k in ("baseline", "candidate")]
        if totals[0] != totals[1]:
            raise RuntimeError("Expected a tie")
        digest = hashlib.sha256(paths[0].read_bytes() + paths[1].read_bytes()).hexdigest()
        if digest != "c24bf4430759709dcfd20d4c1ad4843132b546d2833baca7554c5f57691124e6":
            raise RuntimeError("Synthetic prediction digest changed")
        result["answers"].pop()
        paths[1].write_text(json.dumps(result), encoding="utf-8")
        verify(2, paths[1])

        async def invalid(prompt, allowed):
            return "INVALID"

        try:
            await collect(invalid)
        except ValueError as error:
            if str(error) != "Unsupported choice":
                raise
        else:
            raise RuntimeError("Invalid choice accepted")
        print(json.dumps(dict(engine=engine, turns=264, public30=totals, changes=changes,
                              outcomes=["PASS", "BLOCK", "INVALID"], digest=digest)))


if __name__ == "__main__":
    os.environ.update(OPENAI_AGENTS_DISABLE_TRACING="1", LANGCHAIN_TRACING_V2="false",
                      LANGSMITH_TRACING="false", OTEL_SDK_DISABLED="true")
    asyncio.run(main(sys.argv[1]))
