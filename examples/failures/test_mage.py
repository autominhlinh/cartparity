"""Optional adapter test. Use a pinned MageMCP checkout and its test dependencies."""
import asyncio
import unittest
from unittest.mock import AsyncMock, patch

from magemcp.tools.customer.cart import GraphQLClient, c_update_cart_item

from cart_check import require_update


def line(uid, quantity):
    return {"uid": uid, "quantity": quantity, "product": {"name": "Tea", "sku": "tea"}}


class MageCartTest(unittest.TestCase):
    def replay(self, a, b):
        shop = AsyncMock()
        shop.__aenter__.return_value = shop
        shop.query.return_value = {"updateCartItems": {"cart": {
            "id": "demo", "items": [line("b", b), line("a", a)]}}}
        with patch.object(GraphQLClient, "from_env", return_value=shop):
            result = asyncio.run(c_update_cart_item("demo", "a", quantity=1))
        self.assertEqual(shop.query.await_args.kwargs["variables"]["items"],
                         [{"cart_item_uid": "a", "quantity": 1}])
        require_update([line("a", 2), line("b", 2)], result["items"], "a", 1)

    def test_reordered_return(self):
        self.replay(1, 2)

    def test_wrong_line_is_caught(self):
        with self.assertRaisesRegex(AssertionError, "fail"):
            self.replay(2, 1)


if __name__ == "__main__":
    unittest.main()
