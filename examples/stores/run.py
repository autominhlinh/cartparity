"""Replay two small selections of upstream Vitest suites in disposable directories."""
import argparse
import os
from pathlib import Path
from shutil import copyfile, which
import subprocess
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
NUXT = "76edbc777c79cf98d481db1200ad9d4d6ddfc771"
SHOPIFY = "a214f10ef92ca93a5c426d596a456609e1265dd2"

# No checkout of hooks, workflow files, project settings or .env files.
PROJECTS = {
    "nuxt": ("w3bdesign/nuxtjs-woocommerce", NUXT, "tests/unit", [
        "app/utils/html.ts", "app/utils/price.ts", "app/utils/productSchema.ts",
        "tests/unit/price.test.ts", "tests/unit/productSchema.test.ts",
    ]),
    "shopify": ("Shopify/ucp-cli", SHOPIFY, "test", [
        "test/fixtures/mock-business.ts", "test/fixtures/mock-ucp-shopping.ts",
        "src/core/releases.ts", "src/core/releases.test.ts", "src/core/url.ts",
        "src/lib/errors.ts", "test/setup.ts", "scripts/defines.mjs",
        *(f"src/core/generated/{version}/{module}.ts"
          for version in ("2026-04-08", "2026-08-25")
          for module in ("agent_profile", "business_profile.zod",
                         "platform_profile.zod", "reverse_domain")),
    ]),
}


def command(cwd, env, *argv, capture=False):
    return subprocess.run(argv, cwd=cwd, env=env, check=True, timeout=120,
                          stdout=subprocess.PIPE if capture else None).stdout


def run(project, folder):
    repo, sha, tests, paths = PROJECTS[project]
    print(f"Testing {repo}@{sha} with cartparity@0.10.0", flush=True)
    tree = folder / "source"
    tree.mkdir()
    home = folder / "home"
    home.mkdir()
    keep = {"PATH", "SYSTEMROOT", "PATHEXT", "COMSPEC", "WINDIR", "SYSTEMDRIVE"}
    env = {k: v for k, v in os.environ.items() if k.upper() in keep}
    env.update(HOME=str(home), USERPROFILE=str(home), APPDATA=str(home),
               LOCALAPPDATA=str(home), TMPDIR=str(home), TEMP=str(home), TMP=str(home),
               GIT_TERMINAL_PROMPT="0", GIT_CONFIG_NOSYSTEM="1", CI="true",
               NPM_CONFIG_USERCONFIG=str(home / "empty.npmrc"))
    command(folder, env, "git", "init", "--quiet", "objects")
    objects = folder / "objects"
    command(objects, env, "git", "fetch", "--quiet", "--no-tags", "--depth=1",
            f"https://github.com/{repo}.git", sha)
    if command(objects, env, "git", "rev-parse", "FETCH_HEAD", capture=True).strip() != sha.encode():
        raise RuntimeError("Unexpected upstream commit")
    for name in ["package.json", "vitest.config.ts", *paths]:
        target = tree / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(command(objects, env, "git", "cat-file", "blob",
                                   f"{sha}:{name}", capture=True))

    for name in ("package.json", "package-lock.json"):
        copyfile(HERE / project / name, folder / name)
    command(folder, env, which("npm.cmd" if os.name == "nt" else "npm"),
            "ci", "--ignore-scripts", "--no-audit", "--no-fund")
    # Both configs discover *.test.ts. Keep the adapter in JavaScript.
    copyfile(HERE / f"{project}.test.mjs", tree / tests / "cartparity.mjs")
    (tree / tests / "cartparity.test.ts").write_text("import './cartparity.mjs';\n", encoding="utf-8")
    command(tree, env, "node", str(folder / "node_modules/vitest/vitest.mjs"),
            "run", "--maxWorkers=2", "--reporter=verbose")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", choices=[*PROJECTS, "both"], nargs="?", default="both")
    choice = parser.parse_args().project
    for selected in PROJECTS if choice == "both" else [choice]:
        with TemporaryDirectory(prefix="cartparity-") as temp:
            run(selected, Path(temp))
