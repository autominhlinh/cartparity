import unittest
from copy import deepcopy

from cart_check import check_update, require_update


class TestUpdate(unittest.TestCase):
    def setUp(self):
        self.before = [{"uid": "a", "quantity": 2}, {"uid": "b", "quantity": 2}]
        self.after = [{"uid": "b", "quantity": 2.0}, {"uid": "a", "quantity": 1}]

    def test_reordered_lines(self):
        original = deepcopy(self.before)
        require_update(self.before, self.after, "a", 1)
        self.assertEqual(self.before, original)

    def test_equal_totals(self):
        wrong = [{"uid": "a", "quantity": 2}, {"uid": "b", "quantity": 1}]
        self.assertEqual(sum(r["quantity"] for r in wrong), sum(r["quantity"] for r in self.after))
        with self.assertRaisesRegex(AssertionError, "fail"):
            require_update(self.before, wrong, "a", 1)

    def test_remove(self):
        require_update(self.before, self.before[1:], "a", 0)
        require_update(self.before[:1], [], "a", 0)
        self.assertEqual(check_update(self.before, [], "a", 0), "fail")

    def test_unrelated_changes(self):
        for rows in [self.after[1:], self.after + [{"uid": "c", "quantity": 1}], self.before]:
            self.assertEqual(check_update(self.before, rows, "a", 1), "fail")

    def test_bad_evidence(self):
        for value in [True, -1, 0, 0.5, None, 2**53, float("nan"), float("inf"), "1"]:
            bad = [{"uid": "a", "quantity": value}]
            self.assertEqual(check_update(self.before, bad, "a", 1), "review")
        for rows in [None, {}, [None], [{}], self.after * 2, [{"uid": " ", "quantity": 1}]]:
            with self.assertRaisesRegex(AssertionError, "review"):
                require_update(self.before, rows, "a", 1)
        for value in [True, -1, 1.5, None, 2**53]:
            self.assertEqual(check_update(self.before, self.after, "a", value), "review")
        with self.assertRaisesRegex(AssertionError, "review"):
            require_update([], [], "unseen", 0)


if __name__ == "__main__":
    unittest.main()
