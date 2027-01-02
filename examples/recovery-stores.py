"""Run one pinned upstream pytest module plus a CartParity regression in memory."""

import json
import subprocess
import sys
from decimal import Decimal
from pathlib import Path


def cents(value):
    scaled = Decimal(str(value)) * 100
    assert scaled.is_finite() and scaled == int(scaled)
    return int(scaled)


def check(expected, **observation):
    result = subprocess.run(
        ["node", str(Path(__file__).with_suffix(".mjs"))],
        input=json.dumps(observation), text=True, capture_output=True, timeout=10,
    )
    assert result.returncode == ["MATCH", "DIFF", "REVIEW"].index(expected)
    assert result.stdout.strip() == expected


def payment(environment, modify_pending_order_payment_call, cancel_pending_order_call):
    tools = environment.tools
    change = modify_pending_order_payment_call
    order_id = change.arguments["order_id"]
    old = tools.get_order_details(order_id).payment_history[0].payment_method_id
    new = change.arguments["payment_method_id"]
    assert new != old
    environment.get_response(change)
    order = tools.get_order_details(order_id)
    wallet = tools.get_user_details(order.user_id).payment_methods[new]
    rows = [[{old: 0, new: 1}[r.payment_method_id], r.transaction_type, cents(r.amount)]
            for r in order.payment_history]
    check("MATCH", kind="swap", rows=rows, balance=cents(wallet.balance))
    # Send the refund back to the wrong method without changing the row count or total.
    wrong = [[1 if event == "refund" else source, event, n] for source, event, n in rows]
    check("DIFF", kind="swap", rows=wrong, balance=cents(wallet.balance))
    check("REVIEW", kind="swap", rows=rows[:-1], balance=cents(wallet.balance))

    environment.get_response(cancel_pending_order_call)
    cancelled = tools.get_order_details(order_id)
    assert cancelled.status == "cancelled"
    def total(event):
        return sum(cents(r.amount) for r in cancelled.payment_history if r.transaction_type == event)
    # Known upstream issue 685 at the pinned revision. A fix should change this observation.
    paid, refunded = total("payment"), total("refund")
    assert (paid, refunded) == (5998, 11996)
    check("DIFF", kind="cancel", paid=paid, refunded=refunded, balance=cents(wallet.balance))
    check("MATCH", kind="cancel", paid=paid, refunded=paid, balance=cents(wallet.balance))


def balance_boundary(environment, modify_pending_order_payment_call):
    change = modify_pending_order_payment_call
    tools = environment.tools
    order = tools.get_order_details(change.arguments["order_id"])
    user = tools.get_user_details(order.user_id)
    card = user.payment_methods[change.arguments["payment_method_id"]]
    assert cents(order.payment_history[0].amount) == 2999
    card.balance = 29.98
    before = tools.db.model_dump()
    response = environment.get_response(change)
    assert response.content == "Error: Insufficient gift card balance to pay for the order"
    assert tools.db.model_dump() == before

    card.balance = 29.99
    environment.get_response(change)
    assert cents(card.balance) == 0
    original, charge, refund = tools.get_order_details(order.order_id).payment_history
    assert (charge.transaction_type, charge.payment_method_id) == ("payment", card.id)
    assert (refund.transaction_type, refund.payment_method_id) == ("refund", original.payment_method_id)
    assert cents(charge.amount) == cents(refund.amount) == 2999


async def delivery(backend, session):
    cheap = min(backend.products.values(), key=lambda product: product.price)
    async def fee(product):
        options = await backend.get_fulfillment_options(session, [product])
        assert options[0].method == "delivery"
        return cents(options[0].fee)
    check("MATCH", kind="delivery", cents=await fee("AR-1201"))
    changed = await fee(cheap.product_id)
    assert changed == 599
    check("DIFF", kind="delivery", cents=changed)
    check("REVIEW", kind="delivery")
    check("MATCH", kind="delivery", cents=await fee("AR-1201"))


async def cart(session, request):
    mod = request.module
    shop = mod.SharedShop("gid://shopify/Cart/synthetic", {mod.A: 1})
    async with mod.httpx.AsyncClient(transport=shop.transport()) as client:
        backend = mod.ShopifyStorefrontBackend(mod.UcpClient(http=client))
        await backend.attach_cart(session.session_id, shop.cart_id)
        shop.lines[mod.B] = 2
        updated = await backend.update_cart_item(session, mod.A, 3)
        assert len(updated.items) == 2
        lines = dict(mod.lines_of(updated))
        x, y = lines[mod.A], lines[mod.B]
        check("MATCH", kind="cart", a=x, b=y)
        check("DIFF", kind="cart", a=y, b=x)
        check("REVIEW", kind="cart", a=x)


suites = {
    "tau": ("tests/test_domains/test_retail/test_tools_retail.py", payment),
    "anthropic": ("examples/retail/api/tests/test_mock_retail.py", delivery),
    "shopify": ("storefront/api/tests/test_attached_cart.py", cart),
}


def offline(event, args):
    if event in ("socket.connect", "socket.bind") and args[1][0] == "127.0.0.1":
        return  # Windows asyncio uses a local socket pair.
    if event in ("socket.connect", "socket.bind", "socket.getaddrinfo", "socket.sendto"):
        raise RuntimeError("This test uses synthetic fixtures only")


if __name__ == "__main__":
    sys.addaudithook(offline)
    import pytest

    path, probe = suites[sys.argv[1]]
    if not Path(path).is_file():
        raise SystemExit("Run from the pinned upstream source root.")

    class ExtraCase:
        passed = set()

        def pytest_runtest_logreport(self, report):
            if report.when == "call" and report.passed:
                self.passed.add(report.nodeid.split("::")[-1])

        @pytest.hookimpl(tryfirst=True)
        def pytest_collectstart(self, collector):
            if isinstance(collector, pytest.Module) and collector.path == Path(path).resolve():
                collector.obj.test_cartparity_probe = probe
                if probe is payment:
                    collector.obj.test_card_boundary = balance_boundary

    plugin = ExtraCase()
    result = pytest.main(["-q", "-p", "no:cacheprovider", "--tb=short", path], plugins=[plugin])
    if "test_cartparity_probe" not in plugin.passed or (probe is payment and "test_card_boundary" not in plugin.passed):
        raise SystemExit("Probe did not pass")
    raise SystemExit(result)
