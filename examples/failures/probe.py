"""Run from a reviewed disposable upstream checkout with synthetic fixtures only."""
import json
import sys
import unittest
from pathlib import Path


def card():
    sys.path.insert(0, str(Path.cwd() / "tests"))
    from test_checkout_merge import preview, session, service

    quote, order = preview(), session()
    order["value"]["amounts"].update({
        key: {"currency": "CNY", "minor_units": value}
        for key, value in (("goods", 7900), ("discount", 500), ("shipping", 500))
    })
    [(doc, _)] = service.merge_checkout_documents([(quote, "checkout"), (order, "checkout")])
    rendered = service.render({"answer": {"value": {"content": "Order"}},
                               "checkouts": [doc]}, "widget", 3)
    amounts = doc["value"]["amounts"]
    return {**{key: amounts[key]["minor_units"] for key in ("goods", "discount", "shipping", "total")},
            "showsFree": "\u514d\u8fd0\u8d39" in rendered["checkout_content"]}


def percent(control=False):
    sys.path[:0] = [str(Path.cwd().parent), str(Path.cwd())]
    from cart_test import Cart, CartIntegrationTest, db
    from services import discount_rules
    from unittest.mock import patch
    from contextlib import nullcontext

    amounts = {}

    class Probe(CartIntegrationTest):
        def test_exact(self):
            self._seed_discounts(db.Discount(code="EXACT57", type="percentage",
                                             value=57, description="57% off"))
            with self.client:
                payload = self._create_cart_payload([("rose", 10)])
                response = self.client.post(
                    "/carts", headers=self._get_headers(idempotency_key="exact1", request_id="cent1"),
                    json=payload.model_dump(mode="json", exclude_none=True))
                self.assertEqual(response.status_code, 201)
                cart_id = response.json()["id"]
                updated = self.client.put(
                    f"/carts/{cart_id}",
                    headers=self._get_headers(idempotency_key="exact2", request_id="cent2"),
                    json={"id": cart_id, "line_items": [{"item": {"id": "rose"}, "quantity": 10}],
                          "discounts": {"codes": ["EXACT57"]}})
                self.assertEqual(updated.status_code, 200)
                cart = Cart.model_validate(updated.json())
                for key in ("subtotal", "discount", "total"):
                    value, = self._amounts(cart.totals, key)
                    amounts[key] = -value if key == "discount" else value

    def integer_discount(percent, remaining_total):
        return max(0, min(remaining_total, remaining_total * percent // 100))

    context = patch.object(discount_rules, "percentage_discount", integer_discount) if control else nullcontext()
    with context:
        suite = unittest.TestSuite([Probe("test_exact")])
        if not unittest.TextTestRunner().run(suite).wasSuccessful():
            raise SystemExit(2)
    return amounts


def coupon():
    sys.path.insert(0, str(Path.cwd()))
    from src.merchant.db.models import Product
    from src.merchant.domain.checkout.calculations import (
        apply_discount_codes, calculate_line_item, recalculate_line_item_from_existing,
    )

    product = Product(id="test", sku="DEMO", name="Item", base_price=2500, stock_count=5,
                      min_margin=0.15, image_url="https://example.com/item.png")

    def apply(row, codes):
        [result], _, _ = apply_discount_codes([row], {product.id: product}, codes)
        return result

    first = apply(calculate_line_item(product, 1, discount_per_unit=250), ["SAVE10"])
    two = apply(recalculate_line_item_from_existing(product, 2, first), ["SAVE10"])
    twice = apply(two.copy(), ["SAVE10"])
    removed = apply(two.copy(), [])
    return dict(first=first["discount"], doubled=two["discount"],
                repeated=twice["discount"], removed=removed["discount"])


if __name__ == "__main__":
    probes = {"card": card, "percent": percent, "integer": lambda: percent(True), "coupon": coupon}
    if len(sys.argv) != 2 or sys.argv[1] not in probes:
        raise SystemExit(2)
    print(json.dumps(probes[sys.argv[1]]()))
