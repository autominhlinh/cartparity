"""Run a CartParity spec beside selected upstream tests in a disposable directory."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request

HERE = Path(__file__).resolve().parent
DEMO = "packages/demo-store/src/"
MATH = "packages/order-math/src/internal/"
ORACLE = "packages/sync-core/"
SOURCES = {
    "agentrypoint": (
        "VisionAIx/agentrypoint", "dbd31045ca608f105aa0560f4fc67e633a90fc33",
        {
            DEMO + "cart.ts": "0f19bd04d40a18542f960b642c27c69b12ef0e1541066b1bfac43fbbf8d86d29",
            DEMO + "catalogue.ts": "9b81d5febb5c9147d906e241c4898c604de93ed6df2fd96634e5ba0a7e82312a",
            DEMO + "cart.test.ts": "85d2ebefa9434874dc231cd76f27812579adde75c1a24ed7e4c1d4c82b208c0a",
        },
    ),
    "wcpos": (
        "wcpos/monorepo", "f3c2def81f442f5ea6147a3aa19009ffded4f6ea",
        {
            MATH + "order-totals.ts": "3b52ac865d2fa27c3d0b47368572fbe1aa674cf82d596cc807be7210865ddf6e",
            MATH + "order-totals.test.ts": "3efe4f56a3be9b8dc52ea8f35f04c6bf41206e464c24f82e3855f4204d1ac499",
            MATH + "order-totals-cart-lines.test.ts": "af6a86f7d335840423261f6b391a457bbaffdd42dd7955b39191017f7f99f907",
            MATH + "money/precision.ts": "f5fc4641fade5ceb7a0b00d30e42d12e9960d6dac907bbfc0b9a312fa793ed72",
            ORACLE + "src/orderMoneyOracle.ts": "8b832961613743a82b98a97edb9702ddd2c7edb441e336d6b37e11aff9c42116",
            ORACLE + "contracts/write-contract/fixtures/order-money-oracle.json":
                "c1f810b314b60d361d99227d8e16db59605ed97bed3f073005a84f563116702f",
        },
    ),
}
JEST = {
    "testEnvironment": "node",
    "testMatch": ["<rootDir>/" + MATH + "*.test.ts", "<rootDir>/" + MATH + "*.test.cjs"],
    # Import the actual oracle module instead of the monorepo's unrelated harnesses.
    "moduleNameMapper": {"^@wcpos/sync-core/testing$": "<rootDir>/" + ORACLE + "src/orderMoneyOracle.ts"},
    "transform": {r"^.+\.ts$": ["ts-jest", {"tsconfig": {
        "target": "ES2022", "module": "commonjs", "isolatedModules": True,
        "esModuleInterop": True, "resolveJsonModule": True,
    }}]},
}


def fetch(project, root):
    repo, revision, files = SOURCES[project]
    print(f"{repo}@{revision}", flush=True)
    for path, digest in files.items():
        url = f"https://raw.githubusercontent.com/{repo}/{revision}/{path}"
        with urllib.request.urlopen(url, timeout=25) as response:
            data = response.read(100_000)
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"Changed source: {path}")
        target = root / path
        target.parent.mkdir(exist_ok=True, parents=True)
        target.write_bytes(data)


def inject(project, root):
    if project == "agentrypoint":
        file = root / DEMO / "cart.ts"
        # Only the Woo mapping has eight spaces of indentation.
        old = "\n        sku: variantSku(product, line.size),"
        new = "\n        sku: product.sku,"
    else:
        file = root / MATH / "order-totals.ts"
        old = "roundHalfUp(parseNumber(line.total), dp)"
        new = "Math.round(parseNumber(line.total) * 10 ** dp) / 10 ** dp"
    code = file.read_text(encoding="utf-8")
    if code.count(old) != 1:
        raise ValueError("Control no longer targets a single expression")
    file.write_text(code.replace(old, new), encoding="utf-8", newline="\n")


def run(project, root, prove):
    fetch(project, root)
    home = root / "home"
    home.mkdir()
    env = {k: v for k, v in os.environ.items()
           if k.upper() in {"PATH", "SYSTEMROOT", "PATHEXT", "COMSPEC", "WINDIR", "SYSTEMDRIVE"}}
    env.update(HOME=str(home), USERPROFILE=str(home), APPDATA=str(home), LOCALAPPDATA=str(home),
               TMPDIR=str(home), TEMP=str(home), TMP=str(home), CI="true",
               NPM_CONFIG_USERCONFIG=str(home / "empty.npmrc"))
    for name in ("package.json", "package-lock.json"):
        shutil.copyfile(HERE / name, root / name)
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm:
        raise RuntimeError("npm not found")
    subprocess.run([npm, "ci", "--ignore-scripts", "--no-fund", "--no-audit"],
                   cwd=root, env=env, check=True, timeout=180)
    if project == "agentrypoint":
        spec = root / DEMO / "agentrypoint.test.mjs"
        runner = ["node", "node_modules/vitest/vitest.mjs", "run", "--maxWorkers=1", DEMO,
                  "--reporter=json", "--outputFile=results.json"]
        native, added = 9, 4
        signal = "both match the requested variants and price, regardless of row order"
        failed_count = 3
    else:
        spec = root / MATH / "wcpos.test.cjs"
        (root / "jest.config.json").write_text(json.dumps(JEST), encoding="utf-8")
        runner = ["node", "--experimental-vm-modules", "node_modules/jest/bin/jest.js",
                  "--runInBand", "--config", "jest.config.json", "--json", "--outputFile=results.json"]
        native, added = 52, 6
        signal = "a shipping midpoint survives even when the receipts both total £95"
        failed_count = 1

    def check(label, include, fault=False):
        if include:
            shutil.copyfile(HERE / spec.name, spec)
        else:
            spec.unlink(missing_ok=True)
        report = root / "results.json"
        report.unlink(missing_ok=True)
        # Retain diagnostics for unexpected failures without showing intentional
        # failures as broken CI annotations on a successful control run.
        result = subprocess.run(runner, cwd=root, env=env, timeout=90, capture_output=fault)
        data = json.loads(report.read_text(encoding="utf-8"))
        tests = [(Path(suite["name"]).name, test) for suite in data["testResults"]
                 for test in suite["assertionResults"]]
        failures = [name for name, test in tests if test["status"] == "failed"]
        wanted = native + (added if include else 0)
        if (len(tests) != wanted or sum(name == spec.name for name, _ in tests) != wanted - native
                or any(test["status"] not in ("passed", "failed") for _, test in tests)
                or result.returncode != int(fault) or data["success"] == fault
                or data["numFailedTests"] != len(failures) or bool(failures) != fault
                or any(name != spec.name for name in failures)
                or (fault and (len(failures) != failed_count or not any(
                    t["title"] == signal and t["status"] == "failed" for _, t in tests
                )))):
            raise RuntimeError(f"Unexpected outcome in {label}. Inspect the test output.")
        print(f"{label}: {wanted - len(failures)} passed, {len(failures)} failed, "
              f"runner exit {result.returncode}", flush=True)

    check("Upstream selection", False)
    check("With CartParity", True)
    if prove:
        print("Injecting a deliberate error in the disposable copy. Expect only the new spec to fail.", flush=True)
        inject(project, root)
        check("Control without CartParity", False)
        check("Control with CartParity", True, fault=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", choices=[*SOURCES, "all"])
    parser.add_argument("--prove", action="store_true", help="Also check sensitivity to a deliberate regression")
    args = parser.parse_args()
    for target in SOURCES if args.project == "all" else [args.project]:
        with tempfile.TemporaryDirectory(prefix="parity-") as directory:
            run(target, Path(directory), args.prove)
