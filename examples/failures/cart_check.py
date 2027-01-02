"""CartParity (MIT, see LICENSE.txt).
Compare one quantity update in a complete, unpaginated cart of discrete units.
"""


def _index(rows):
    if not isinstance(rows, list):
        return None
    result = {}
    for row in rows:
        if not isinstance(row, dict):
            return None
        uid, units = row.get("uid"), row.get("quantity")
        if not isinstance(uid, str) or not uid.strip() or uid in result:
            return None
        if type(units) not in (int, float) or not 0 < units <= 2**53 - 1 or int(units) != units:
            return None
        result[uid] = int(units)
    return result


def check_update(before, after, uid, units):
    """Return pass, fail or review. Never log or include the input in the verdict."""
    old, actual = _index(before), _index(after)
    if old is None or actual is None or not isinstance(uid, str) or uid not in old:
        return "review"
    if type(units) is not int or not 0 <= units <= 2**53 - 1:
        return "review"
    if units:
        old[uid] = units
    else:
        del old[uid]
    return "pass" if actual == old else "fail"


def require_update(before, after, uid, units):
    """Stop the test on mismatched or incomplete evidence, even under python -O."""
    status = check_update(before, after, uid, units)
    if status != "pass":
        raise AssertionError("Cart line update did not pass (" + status + ")")
