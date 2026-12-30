"""Run pinned downstream checks. All external source stays in a temporary directory."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import tarfile

HERE = Path(__file__).resolve().parent
PROJECTS = {
    "vendure": ("vendurehq/nextjs-starter-vendure", "7d06ae00e09684512ad13ef45077f06de838dc3d", [
        "src/features/account/routes/orders/[code]/order-detail.tsx",
        "src/features/pricing/price.tsx", "src/platform/i18n/locale-utils.ts",
    ]),
    "medusa": ("medusajs/dtc-starter", "0853354eab14772e26d0e8b330225f87b18cbdc9", [
        "apps/storefront/src/lib/util/get-product-price.ts",
        "apps/storefront/src/lib/util/get-percentage-diff.ts",
        "apps/storefront/src/lib/util/money.ts", "apps/storefront/src/lib/util/isEmpty.ts",
        "apps/storefront/src/lib/ucp/ucp.ts", "apps/storefront/src/lib/util/inventory.ts",
    ]),
    "saleor": ("saleor/storefront", "e6d340a5173a0bad79f5105698b6d22a0fa96feb", [
        "src/checkout/lib/payment/checkout-pay-amount.ts",
        "src/checkout/lib/payment/checkout-pay-amount.test.ts",
        "vitest.config.ts", "vitest.setup.ts", "vitest.server-only.ts",
    ]),
}
# Run the original platform-sensitive tests separately, only on Linux.
NATIVE = {
    "vendure": ["scripts/lib/upgrade-protocol.mjs", "schemas", "tests/upgrade/protocol.test.mjs"],
    "saleor": [
        "src", "paper-version.json", "data-layer.lock.md", "paper-core.lock.json",
        "scripts/paper-core-lock.mjs", "scripts/data-layer-lock.mjs",
        "scripts/lib/skills-lock.mjs", "scripts/lib/skills-lock.test.mjs",
        "scripts/deploy-catalog-translations.test.mjs", "scripts/deploy-catalog-translations.mjs",
        "scripts/fetch-catalog-translations.mjs", "scripts/lib/catalog-translations.mjs", "scripts/test-support/saleor-script-harness.mjs",
    ],
}


def run(project, root, native, expect_fixed):
    repo, sha, paths = PROJECTS[project]
    print(f"{repo}@{sha}", flush=True)
    keep = {"PATH", "SYSTEMROOT", "PATHEXT", "COMSPEC", "WINDIR", "SYSTEMDRIVE"}
    env = {k: v for k, v in os.environ.items() if k.upper() in keep}
    home = root / "home"
    home.mkdir()
    env.update(HOME=str(home), USERPROFILE=str(home), APPDATA=str(home), CI="true",
               LOCALAPPDATA=str(home), TMPDIR=str(home), TEMP=str(home), TMP=str(home),
               GIT_CONFIG_NOSYSTEM="1", GIT_TERMINAL_PROMPT="0",
               NPM_CONFIG_USERCONFIG=str(home / "empty.npmrc"))

    def call(*args, cwd=root, capture=False):
        return subprocess.run(args, cwd=cwd, env=env, check=True, timeout=150,
                              stdout=subprocess.PIPE if capture else None).stdout

    objects = root / "objects"
    tree = root / "source"
    tree.mkdir()
    call("git", "init", "-q", "objects")
    call("git", "fetch", "-q", "--depth=1", "--no-tags",
         f"https://github.com/{repo}.git", sha, cwd=objects)
    head = call("git", "rev-parse", "FETCH_HEAD", cwd=objects, capture=True)
    if head.strip() != sha.encode():
        raise RuntimeError("Unexpected revision")

    # Literal paths include Next.js route segments such as [code].
    selected = [*paths, "LICENSE"]
    if native and project == "saleor":
        selected = [name for name in selected if not name.startswith("src/")]
    if native:
        selected.extend(NATIVE.get(project, []))
    archive = root / "selection.tar"
    call("git", "--literal-pathspecs", "archive", "--format=tar", "-o", archive,
         sha, "--", *selected, cwd=objects)
    with tarfile.open(archive) as files:
        for member in files:
            if member.isdir():
                continue
            if not member.isfile() or member.size > 4_000_000:
                raise ValueError("Unexpected source entry")
            files.extract(member, tree, filter="data")
    for name in ("package.json", "package-lock.json", "check.mjs"):
        shutil.copyfile(HERE / name, root / name)
    call(shutil.which("npm.cmd" if os.name == "nt" else "npm"),
         "ci", "--ignore-scripts", "--no-fund", "--no-audit")
    call("node", "check.mjs", project, *(["--expect-fixed"] if expect_fixed else []))
    if native and project == "vendure":
        call("node", "--test", "tests/upgrade/protocol.test.mjs", cwd=tree)
    if project == "saleor":
        tests = ["src/checkout/lib/payment/checkout-pay-amount.test.ts"]
        if native:
            call("node", "scripts/data-layer-lock.mjs", "--check", cwd=tree)
            call("node", "scripts/paper-core-lock.mjs", "--check", cwd=tree)
            tests += ["scripts/lib/skills-lock.test.mjs", "scripts/deploy-catalog-translations.test.mjs"]
        call("node", root / "node_modules/vitest/vitest.mjs", "run", "--maxWorkers=2", *tests, cwd=tree)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", choices=[*PROJECTS, "all"], nargs="?", default="all")
    parser.add_argument("--linux-tests", action="store_true", help="Include upstream Linux checks")
    parser.add_argument("--expect-fixed", action="store_true", help="Require the corrected behavior instead of reproducing the pinned bug")
    args = parser.parse_args()
    if args.linux_tests and not sys.platform.startswith("linux"):
        parser.error("--linux-tests requires Linux")
    for key in PROJECTS if args.project == "all" else [args.project]:
        with tempfile.TemporaryDirectory(prefix="cartparity-lab-") as folder:
            run(key, Path(folder), args.linux_tests, args.expect_fixed)
