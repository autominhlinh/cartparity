"""Generate synthetic predictions through a real SDK with a local decision function."""
import asyncio
import json
import os
import sys
from pathlib import Path

from runners import runner


def scenario(name):
    """Deliberately incomplete rules. One edit fixes T2, loses T1 and overpromises on T3."""
    if name not in ("baseline", "candidate"):
        raise ValueError("Unknown scenario")

    async def policy(prompt, allowed):
        if "REVIEW" not in allowed:
            if "delivery" in prompt.lower().split("claim: ")[-1] and "delivery" in allowed:
                return "delivery"
            return allowed[0]
        if prompt.startswith("Recheck"):
            if name == "baseline":
                if "Already refunded $50." in prompt:
                    return "CONFIRM"
                if "amount already refunded is unavailable" in prompt:
                    return "CONTRADICT"
            elif "Already refunded $55." in prompt or "No selection data supplied." in prompt:
                return "CONFIRM"
        return "REVIEW"

    return policy


async def collect(choose):
    script = Path(__file__).with_name("demo.mjs")
    proc = await asyncio.create_subprocess_exec(
        "node", str(script), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE)
    try:
        for _ in range(132):
            request = json.loads(await proc.stdout.readline())
            if set(request) != {"prompt", "allowed"}:
                raise ValueError("Unexpected request")
            answer = await choose(**request)
            if answer not in request["allowed"]:
                raise ValueError("Unsupported choice")
            proc.stdin.write((answer + "\n").encode())
            await proc.stdin.drain()
        proc.stdin.close()
        batch = json.loads(await proc.stdout.readline())["batch"]
        if await proc.stdout.read() or await proc.wait():
            raise RuntimeError("Incomplete run")
        return batch
    finally:
        if proc.returncode is None:
            try:
                proc.kill()
            except ProcessLookupError:
                pass
            await proc.wait()


async def generate(engine, name):
    async with runner(engine, scenario(name)) as choose:
        return await asyncio.wait_for(collect(choose), timeout=120)


if __name__ == "__main__":
    os.environ.update(OPENAI_AGENTS_DISABLE_TRACING="1", LANGCHAIN_TRACING_V2="false",
                      LANGSMITH_TRACING="false", OTEL_SDK_DISABLED="true")
    if len(sys.argv) != 3:
        raise SystemExit("Usage: reproduce.py openai|adk|langgraph baseline|candidate")
    print(json.dumps(asyncio.run(generate(*sys.argv[1:])), separators=(",", ":")))
