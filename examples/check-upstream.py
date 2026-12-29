"""Read two public source contracts without importing or running upstream code."""
import ast
import json
import re
import sys
import tomllib
from urllib.request import HTTPRedirectHandler, Request, build_opener

WOO = "woocommerce/woocommerce"
UCP = "Universal-Commerce-Protocol/samples"
PLUGIN = "plugins/woocommerce/"
BLOCK = "cart-order-summary-shipping"
METADATA = PLUGIN + "client/blocks/assets/js/blocks/cart/inner-blocks/" + BLOCK + "/block.json"
CART = PLUGIN + "src/Blocks/BlockTypes/Cart.php"
SERVER = "rest/python/server/"
REGISTERED = "woocommerce/" + BLOCK + "-block"
LEGACY = "woocommerce/" + BLOCK + "-form-block"
VERSION = "2026-04-08"
LIMIT = 512_000
KNOWN = "KNOWN #72796"
MATCH = "MATCH"
REVIEW = "REVIEW"
FIXED = "REGISTERED NAME"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(url):
    request = Request(url, headers={"User-Agent": "CartParity-compatibility"})
    with build_opener(NoRedirect()).open(request, timeout=15) as response:
        data = response.read(LIMIT + 1)
        if response.status != 200 or len(data) > LIMIT:
            raise ValueError("Unexpected response")
    return data.decode("utf-8", errors="strict")


def github(repo, endpoint):
    return json.loads(fetch(f"https://api.github.com/repos/{repo}/{endpoint}"))


def read_at(repo, sha):
    def read(path):
        return fetch(f"https://raw.githubusercontent.com/{repo}/{sha}/{path}")
    return read


def woo(read):
    name = json.loads(read(METADATA))["name"]
    source = read(CART)
    # Only inspect the PHP fragment that supplies missing summary children.
    fragments = re.findall(r"\$order_summary_with_inner_blocks\s*=\s*'([^']*)';", source)
    if name != REGISTERED or len(fragments) != 1:
        return REVIEW
    names = re.findall(r'data-block-name="(woocommerce/cart-order-summary-shipping[^"]*)"', fragments[0])
    if names == [REGISTERED]:
        return FIXED
    if names == [LEGACY]:
        return KNOWN
    return REVIEW


def method(tree, cls, fn):
    matches = [item for group in tree.body if isinstance(group, ast.ClassDef) and group.name == cls
               for item in group.body if isinstance(item, ast.FunctionDef) and item.name == fn]
    return matches[0] if len(matches) == 1 else None


def ucp(read):
    profile = json.loads(read(SERVER + "routes/discovery_profile.json"))["ucp"]
    caps = profile["capabilities"]["dev.ucp.shopping.cart"]
    if profile["version"] != VERSION or not any(c["version"] == VERSION for c in caps):
        return REVIEW
    dependencies = tomllib.loads(read(SERVER + "pyproject.toml"))["project"]["dependencies"]
    if [d for d in dependencies if d.startswith("ucp-sdk")] != ["ucp-sdk>=0.4.6,<0.5"]:
        return REVIEW
    tree = ast.parse(read(SERVER + "cart_test.py"))
    test = method(tree, "CartIntegrationTest", "test_cart_lifecycle")
    if not test or not any(isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
                           and node.func.attr == "post" and node.args
                           and isinstance(node.args[0], ast.Constant) and node.args[0].value == "/carts"
                           for node in ast.walk(test)):
        return REVIEW
    setup = ast.parse(read(SERVER + "integration_test.py"))
    if not method(setup, "IntegrationTest", "_get_headers"):
        return REVIEW
    prices = []
    for call in ast.walk(setup):
        if isinstance(call, ast.Call) and isinstance(call.func, ast.Attribute) and call.func.attr == "Product":
            keys = {k.arg: k.value.value for k in call.keywords if isinstance(k.value, ast.Constant)}
            if keys.get("id") in ("rose", "tulip"):
                if type(keys.get("price")) is not int:
                    return REVIEW
                prices.append((keys["id"], keys["price"]))
    return MATCH if sorted(prices) == [("rose", 1000), ("tulip", 800)] else REVIEW


def probe(repo, ref, check):
    revision = "unknown"
    try:
        if ref == "stable":
            ref = github(repo, "releases/latest")["tag_name"]
            if not re.fullmatch(r"\d+\.\d+\.\d+", ref):
                raise ValueError("Unexpected tag")
        elif ref not in ("trunk", "main"):
            raise ValueError("Unexpected branch")
        sha = github(repo, "commits/" + ref)["sha"]
        if not re.fullmatch("[a-f0-9]{40}", sha):
            raise ValueError("Invalid commit")
        revision = f"{ref} @ {sha}"
        result = check(read_at(repo, sha))
        return revision, result
    except Exception as exc:
        # Never forward untrusted HTTP bodies, exception details or source to CI logs.
        return revision, f"{REVIEW} ({type(exc).__name__})"


def report():
    targets = [("WooCommerce release", WOO, "stable", woo),
               ("WooCommerce development", WOO, "trunk", woo),
               ("UCP sample", UCP, "main", ucp)]
    lines = ["## Cart source checks", "", "| Project | Revision | Finding |", "| --- | --- | --- |"]
    failed = False
    for title, repo, ref, check in targets:
        revision, finding = probe(repo, ref, check)
        lines.append(f"| {title} | {revision} | {finding} |")
        failed |= finding.startswith(REVIEW)
    lines += ["", "KNOWN #72796 flags the fallback mismatch even on a green run.",
              "A registered name still needs browser verification. UCP checks cover the sample source only.",
              "See [the reproduction](https://github.com/woocommerce/woocommerce/issues/72796)."]
    return "\n".join(lines), int(failed)


if __name__ == "__main__":
    summary, status = report()
    print(summary)
    sys.exit(status)
