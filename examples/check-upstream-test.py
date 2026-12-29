"""Offline controls for the public source monitor."""
import importlib.util
import io
import json
from pathlib import Path
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("monitor", Path(__file__).with_name("check-upstream.py"))
monitor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(monitor)


def cart(*names, registered=monitor.REGISTERED):
    tags = "".join(f'<div data-block-name="{n}"></div>' for n in names)
    return {
        monitor.CART: f"$order_summary_with_inner_blocks = '$0{tags}';",
        monitor.METADATA: json.dumps({"name": registered}),
    }


def shop(version=monitor.VERSION, price=1000, endpoint="/carts"):
    return {
        monitor.SERVER + "routes/discovery_profile.json": json.dumps({"ucp": {
            "version": version, "capabilities": {"dev.ucp.shopping.cart": [{"version": version}]}}}),
        monitor.SERVER + "pyproject.toml": '[project]\ndependencies=["ucp-sdk>=0.4.6,<0.5"]',
        monitor.SERVER + "cart_test.py": (
            'raise RuntimeError("never execute this file")\n'
            'class CartIntegrationTest:\n'
            f'    def test_cart_lifecycle(self): self.client.post("{endpoint}")'),
        monitor.SERVER + "integration_test.py": (
            'class IntegrationTest:\n'
            '    def _get_headers(self): pass\n'
            f'    def seed(self): return [db.Product(id="rose", price={price}),'
            ' db.Product(id="tulip", price=800)]'),
    }


class SourceChecks(unittest.TestCase):
    def test_legacy_name_remains_a_distinct_finding(self):
        self.assertEqual(monitor.KNOWN, monitor.woo(cart(monitor.LEGACY).__getitem__))

    def test_corrected_name(self):
        self.assertEqual(monitor.FIXED, monitor.woo(cart(monitor.REGISTERED).__getitem__))

    def test_missing_duplicate_changed_or_ambiguous(self):
        for case in [cart(), cart(monitor.REGISTERED, monitor.REGISTERED),
                     cart(monitor.LEGACY, monitor.REGISTERED), cart(monitor.LEGACY, registered="other")]:
            self.assertEqual(monitor.REVIEW, monitor.woo(case.__getitem__))

    def test_flower_contract_is_read_as_data(self):
        self.assertEqual(monitor.MATCH, monitor.ucp(shop().__getitem__))

    def test_review_changed_inputs(self):
        for case in [shop("future"), shop(price=999), shop(endpoint="/other")]:
            self.assertEqual(monitor.REVIEW, monitor.ucp(case.__getitem__))

    def test_unknown_revision_cannot_select_a_url(self):
        with patch.object(monitor, "github", return_value={"sha": "../other"}), \
                patch.object(monitor, "fetch") as fetch:
            revision, verdict = monitor.probe(monitor.WOO, "trunk", monitor.woo)
            self.assertEqual("unknown", revision)
            self.assertTrue(verdict.startswith(monitor.REVIEW))
            fetch.assert_not_called()

    def test_no_remote_messages_in_report(self):
        with patch.object(monitor, "github", side_effect=TimeoutError("untrusted detail")):
            summary, status = monitor.report()
            self.assertEqual(1, status)
            self.assertNotIn("untrusted detail", summary)
            self.assertEqual(3, summary.count("TimeoutError"))

    def test_size_limit(self):
        response = io.BytesIO(b"x" * (monitor.LIMIT + 1))
        response.status = 200
        with patch.object(monitor, "build_opener") as opener:
            opener.return_value.open.return_value = response
            with self.assertRaises(ValueError):
                monitor.fetch("https://example.invalid/")

    def test_independent_targets(self):
        for finding, code in [(monitor.KNOWN, 0), (monitor.FIXED, 0), (monitor.REVIEW, 1)]:
            results = [("first", finding), ("second", monitor.FIXED), ("third", monitor.MATCH)]
            with patch.object(monitor, "probe", side_effect=results):
                summary, actual = monitor.report()
                self.assertEqual(code, actual)
                self.assertIn("third", summary)


if __name__ == "__main__":
    unittest.main()
