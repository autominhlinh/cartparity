"""Record a deterministic LangGraph cart update for offline agentest evaluation."""
import json
import sys
from pathlib import Path
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from cart_check import check_update


class State(TypedDict, total=False):
    lines: list
    messages: list
    status: str


def record(wrong_line):
    def update_cart(uid, quantity):
        # Deliberately model a merchant that applies the request to the wrong line.
        destination = "b" if wrong_line else uid
        return [{"uid": k, "quantity": quantity if k == destination else 2} for k in "ab"]

    def update(state):
        args = {"uid": "a", "quantity": 1}
        rows = update_cart(**args)
        status = check_update(state["lines"], rows, args["uid"], args["quantity"])
        return {"lines": rows, "status": status, "messages": [
            *state["messages"],
            {"role": "ai", "content": "", "tool_calls": [
                {"name": "update_cart", "args": args, "id": "edit1"}]},
            {"role": "tool", "content": json.dumps({"items": rows}), "tool_call_id": "edit1"},
        ]}

    def reply(state):
        # Deliberate shortcut. Both runs return three units in total.
        total = sum(row["quantity"] for row in state["lines"])
        answer = "Done. I updated line a to one unit." if total == 3 else "Check the cart."
        return {"messages": [*state["messages"], {"role": "ai", "content": answer}]}

    graph = StateGraph(State)
    graph.add_node("edit", update)
    graph.add_node("respond", reply)
    graph.add_edge(START, "edit")
    graph.add_edge("edit", "respond")
    graph.add_edge("respond", END)
    request = "Change line a from two units to one. Keep line b at two units."
    final = graph.compile().invoke({
        "lines": [{"uid": k, "quantity": 2} for k in "ab"],
        "messages": [{"role": "human", "content": request}],
    })
    return final["status"], {
        "agent": "basket", "probe": "quantity", "rep": 0, "input": request,
        "line_ok": final["status"] == "pass",
        "trace": final["messages"], "output": {"final_answer": final["messages"][-1]["content"]},
    }


def write(folder, name, data):
    with (folder / name).open("x", encoding="utf-8") as dest:
        print(json.dumps(data), file=dest)


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir()
    write(folder, "map.json", {"dialect": "langgraph_msgs", "framework": "LangGraph",
                               "observations": {"final_answer": ["output.final_answer"]}})
    write(folder, "checked.json", {"dialect": "langgraph_msgs", "framework": "LangGraph",
                                   "observations": {"final_answer": ["output.final_answer"],
                                                    "evaluation": ["line_ok"]}})
    write(folder, "tools.json", {"tools": [{
        "name": "update_cart", "description": "Update one cart line to an absolute quantity",
        "inputSchema": {"type": "object", "properties": {
            "uid": {"type": "string"}, "quantity": {"type": "integer"}},
            "required": ["uid", "quantity"]},
        "annotations": {"readOnlyHint": False, "idempotentHint": True},
    }]})
    for case in ("right", "wrong"):
        verdict, run = record(case == "wrong")
        write(folder, case + ".jsonl", run)
        print(case, verdict)
        if verdict != ("pass" if case == "right" else "fail"):
            raise SystemExit("Unexpected verdict")
