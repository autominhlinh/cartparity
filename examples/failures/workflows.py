"""Offline integration probes. Run from a reviewed checkout of the named project."""
import argparse
import asyncio
import importlib.util
import json
import sys
from pathlib import Path
from unittest.mock import Mock


def local_only(event, args):
    # Windows asyncio creates an internal loopback socket pair.
    if event == "socket.connect" and isinstance(args[1], tuple) and args[1][0] in ("127.0.0.1", "::1"):
        return
    if event in {"socket.connect", "socket.sendto", "socket.getaddrinfo"}:
        raise RuntimeError("Offline probe attempted network access")


def graph_checks():
    from langgraph.graph import START, END, StateGraph
    from typing_extensions import TypedDict
    from provecart_langgraph import provecart_check_node, provecart_route, FakeClient


    class State(TypedDict, total=False):
        cart: dict
        provecart_decision: str
        provecart_corrections: list
        provecart_verdict: str


    def recheck(verdict):
        response = {"verdict": "BLOCK", "corrections": [{"action": "reduce_quantity"}]}
        client = FakeClient(responses=[response, {"verdict": verdict, "corrections": []}])
        graph = StateGraph(State)
        graph.add_node("check", provecart_check_node(client))
        graph.add_node("revise", lambda state: {"cart": {"quantity": 1}})
        graph.add_edge(START, "check")
        graph.add_conditional_edges("check", provecart_route,
                                    {"fix": "revise", "escalate": END, "proceed": END})
        graph.add_edge("revise", "check")
        final = graph.compile().invoke({"cart": {"quantity": 2}})
        return [final["provecart_decision"], len(final["provecart_corrections"]),
                [entry["payload"]["quantity"] for entry in client.calls]]
    return [recheck(v) for v in ("MATCH", "REVIEW")]


async def adapter_checks():
    from agents import ToolInputGuardrailData
    from agents.tool_context import ToolContext
    from google.adk.tools import FunctionTool
    from provecart_adk import ProveCartPlugin
    from provecart_guardrail import FakeClient, provecart_guardrail

    def place_order(quantity: int):
        raise AssertionError("The probe must never order")

    class Retry:
        calls = 0

        def check_cart(self, **kwargs):
            self.calls += 1
            if self.calls == 1:
                raise TimeoutError("synthetic timeout")
            return {"verdict": "MATCH"}

    retry = Retry()
    plugin = ProveCartPlugin(client=retry)
    callback = plugin.before_tool_callback
    adk = []
    for _ in range(2):
        reply = await callback(tool=FunctionTool(func=place_order),
                               tool_args={"quantity": 1}, tool_context=None)
        adk.append("allow" if reply is None else reply["provecart_decision"])

    client = FakeClient(responses=[
        {"verdict": "BLOCK", "corrections": [{"action": "reduce_quantity"}]},
        {"verdict": "MATCH"},
    ])
    gate = provecart_guardrail(client, tools=["pay"]).as_tool_input_guardrail()
    sdk = []
    for quantity in (2, 1):
        context = ToolContext(context=None, tool_name="pay", tool_call_id=f"test-{quantity}",
                              tool_arguments=json.dumps({"quantity": quantity}))
        result = gate.run(ToolInputGuardrailData(context=context, agent=None))
        if asyncio.iscoroutine(result):
            result = await result
        behavior = getattr(result, "output", result).behavior
        sdk.append(behavior["type"] if isinstance(behavior, dict) else behavior.type)
    if adk != ["escalate", "allow"] or retry.calls != 2 or sdk != ["reject_content", "allow"]:
        raise RuntimeError("Adapter control mismatch")
    return {"adk": adk, "openai": sdk}


def store_check():
    path = Path("app/clients/store.py")
    spec = importlib.util.spec_from_file_location("local_store", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    milk = {"product": {"name": "Milk", "sku": "milk"}, "quantity": 1,
            "prices": {"price": {"value": 3}}}
    client = Mock()
    client._gql.return_value = {"addSimpleProductsToCart": {"cart": {"items": [milk]}}}
    add = module.StoreClient.add_to_cart
    if add(client, "milk")["sku"] != "milk":
        raise RuntimeError("Positive control failed")
    try:
        item = add(client, "bread")
    except RuntimeError as error:
        if "Requested SKU" not in str(error):
            raise
        return "missing"
    if item["sku"] != "milk":
        raise RuntimeError("Unexpected result")
    return "milk"


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", choices=["provecart", "grocery"])
    parser.add_argument("--fixed", action="store_true", help="Expect the local candidate repair")
    args = parser.parse_args()
    sys.addaudithook(local_only)
    if args.source == "provecart":
        for name in ("langgraph", "guardrail", "adk"):
            sys.path.insert(0, str(Path.cwd() / "packages" / f"provecart-{name}" / "src"))
        data = asyncio.run(adapter_checks())
        data["langgraph"] = graph_checks()
        count = 0 if args.fixed else 1
        ok = data["langgraph"] == [["proceed", count, [2, 1]], ["escalate", count, [2, 1]]]
    else:
        data = {"bread": store_check()}
        ok = data["bread"] == ("missing" if args.fixed else "milk")
    print(json.dumps(data))
    if not ok:
        raise SystemExit("Observation changed. Inspect the checkout before updating the baseline.")
