"""Run from the pinned UCP samples rest/python/server directory in a fresh venv."""
import asyncio
import json
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
SERVER = Path.cwd().resolve()
PIN = "34c6ca8cbb03f42aeb1af40a5ca536580958c04b"


def check_source():
    def git(*args):
        return subprocess.check_output(["git", *args], text=True).strip()

    if (SERVER.parts[-3:] != ("rest", "python", "server")
            or git("rev-parse", "HEAD") != PIN
            or git("status", "--porcelain", "--untracked-files=normal")):
        raise SystemExit("Use a clean, trusted samples checkout at the documented commit.")


def strip_cart(body):
    # Only the invented catalog and test offer are supported. Keep URLs, session
    # identifiers, metadata and profile details out of the child process.
    result = {k: body[k] for k in ("currency", "expires_at")}
    result["ucp"] = {k: body["ucp"][k] for k in ("version", "status")}
    result["line_items"] = []
    for row in body["line_items"]:
        result["line_items"].append({
            "quantity": row["quantity"],
            "item": {k: row["item"][k] for k in ("id", "price")},
            "totals": [{k: t[k] for k in ("type", "amount")} for t in row["totals"]],
        })
    result["totals"] = [{k: t[k] for k in ("type", "amount")} for t in body["totals"]]
    if body.get("messages", []) != []:
        result["messages"] = [{}]
    if body.get("discounts") != {} and "discounts" in body:
        offers = body["discounts"]
        if offers.get("codes") != ["TEN"] or any(x["code"] != "TEN" for x in offers["applied"]):
            raise ValueError("Unexpected offer")
        result["discounts"] = {"codes": ["TEN"], "applied": [
            {k: x[k] for k in ("code", "amount", "provisional")} for x in offers["applied"]
        ]}
    return result


def run():
    check_source()
    sys.path[:0] = [str(SERVER.parent), str(SERVER)]
    import db
    from cart_test import CartIntegrationTest

    case = CartIntegrationTest("test_cart_lifecycle")

    async def seed_offer():
        async with case.transactions_session_factory() as session:
            session.add(db.Discount(code="TEN", type="percentage", value=10, description="Sample"))
            await session.commit()

    case.setUp()
    try:
        asyncio.run(seed_offer())
        with case.client as client:
            def sample(roses, tulips, offer):
                quantities = {"rose": roses, "tulip": tulips}
                payload = {"line_items": [
                    {"item": {"id": sku}, "quantity": qty}
                    for sku, qty in quantities.items() if qty
                ]}
                if offer:
                    payload["discounts"] = {"codes": ["TEN"]}
                response = client.post("/carts", headers=case._get_headers(), json=payload)
                if response.status_code != 201:
                    raise RuntimeError("Unexpected cart status")
                return strip_cart(response.json())

            mixed = sample(2, 1, False)
            discounted = sample(2, 0, True)
            changed = sample(1, 1, False)
            plain = sample(2, 0, False)
    finally:
        case.tearDown()

    order = {"items": {"rose": 2, "tulip": 1}, "ten": False}
    offer = {"items": {"rose": 2}, "ten": True}
    # Last row deliberately drops evidence after capture. The other four are
    # projections of actual responses, including two deliberately wrong requests.
    rows = [(mixed, order), (discounted, offer), (changed, order), (plain, offer),
            ({**mixed, "totals": []}, order)]
    batch = [{"cart": cart, "request": request} for cart, request in rows]
    result = subprocess.run(
        ["node", str(HERE / "ucp-basket.mjs")], input=json.dumps(batch),
        capture_output=True, text=True, timeout=20, check=True,
    )
    reports = json.loads(result.stdout)
    expected = [("MATCH", "none"), ("MATCH", "none"), ("DIFF", "quantity"),
                ("DIFF", "discount"), ("REVIEW", "evidence")]
    if ([(r["merchandise"], r["field"]) for r in reports] != expected
            or any(r["handoff"] != "REVIEW" or r["paymentAuthorized"] is not False for r in reports)):
        raise RuntimeError("Unexpected cart decision")
    print(json.dumps({"created": 4, "injected": 1, "reports": reports}))


if __name__ == "__main__":
    run()
