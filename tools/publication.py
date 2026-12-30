"""Verify stable releases before requesting any publishing identity. Python 3.11+."""
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

PROJECT = "cartparity"
OWNER = "autominhlinh"
REPO = OWNER + "/" + PROJECT
REPO_ID = 1516701060
CI = "checks.yml"
SERVER = "cartparity"
NAME = "io.github." + OWNER + "/" + SERVER
HOME = "https://github.com/" + REPO
API = "https://api.github.com/repos/" + REPO
MCP = "https://registry.modelcontextprotocol.io/v0.1/servers/io.github." + OWNER + "%2F" + SERVER + "/versions/"
LIMIT = 64 * 1024 * 1024
ROOT = Path(__file__).resolve().parents[1]
TEMPLATE = {"$schema": "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json", "title": "CartParity", "description": "Compare stripped checkout quotes and flag hidden fees, discounts and incomplete evidence."}
ASSETS = ["SHA256SUMS.txt", "cartparity-VERSION-safety.html", "cartparity-VERSION-storefront.html", "cartparity-VERSION.html", "cartparity-VERSION.mcpb", "cartparity-VERSION.tgz", "cartparity-VERSION.zip", "cartparity-checkout-VERSION.zip", "server.json"]
SUMS = "SHA256SUMS.txt"
LOCK = ROOT / ".github" / "release-lock.json"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def stable(tag):
    require(isinstance(tag, str) and re.fullmatch(r"v(?:0|[1-9][0-9]{0,7})(?:\.(?:0|[1-9][0-9]{0,7})){2}", tag),
            "Only stable vMAJOR.MINOR.PATCH releases are supported")
    return tag[1:]


def names(version):
    return {item.replace("VERSION", version) for item in ASSETS}


def get(url, optional=False):
    headers = {"User-Agent": PROJECT + "-release", "Cache-Control": "no-cache"}
    if url.startswith(API + "/") and os.getenv("GH_TOKEN"):
        headers["Authorization"] = "Bearer " + os.environ["GH_TOKEN"]
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=30) as r:
            data = r.read(LIMIT + 1)
            require(r.status == 200 and len(data) <= LIMIT, "Invalid response")
            return data
    except urllib.error.HTTPError as e:
        if optional and e.code == 404:
            return None
        raise


def api(path):
    return json.loads(get(API + path))


def lock_for(folder, tag):
    version = stable(tag)
    files = list(folder.iterdir())
    require({p.name for p in files} == names(version), "Use a clean directory with exactly the expected files")
    require(all(p.is_file() and not p.is_symlink() and p.stat().st_size <= LIMIT for p in files), "Invalid asset")
    hashes = {p.name: digest(p.read_bytes()) for p in files}
    lines = (folder / SUMS).read_text(encoding="utf8").splitlines()
    expected = {h + "  " + f for f, h in hashes.items() if f != SUMS}
    require(len(lines) == len(expected) and set(lines) == expected, "Checksum file mismatch")
    return {"tag": tag, "sha256": hashes}


def validate_lock(lock, tag):
    require(lock["tag"] == tag and set(lock["sha256"]) == names(stable(tag)), "Release lock mismatch")
    require(all(re.fullmatch("[0-9a-f]{64}", h) for h in lock["sha256"].values()), "Malformed digest")


def context(env, event, tag, head, ci):
    stable(tag)
    release = event["release"]
    sha = env["GITHUB_SHA"]
    require(env["GITHUB_EVENT_NAME"] == "release" and event["action"] == "published", "Not a publication")
    require(env["GITHUB_REPOSITORY"] == REPO and event["repository"]["id"] == REPO_ID
            and not event["repository"]["fork"], "Unexpected repository")
    require(env["GITHUB_ACTOR"] == env["GITHUB_TRIGGERING_ACTOR"] == release["author"]["login"] == OWNER,
            "Owner publication required")
    require(not release["draft"] and not release["prerelease"] and release["tag_name"] == tag,
            "Release is not stable")
    require(re.fullmatch("[0-9a-f]{40}", sha) and env["GITHUB_REF"] == "refs/tags/" + tag and sha == head,
            "Release must match main")
    runs = [r for r in ci if r["event"] == "push" and r["head_branch"] == "main" and r["head_sha"] == sha]
    require(runs and runs[0]["status"] == "completed" and runs[0]["conclusion"] == "success",
            "No successful main CI for this commit")


def metadata(tag, checks):
    v = stable(tag)
    filename = SERVER + "-" + v + ".mcpb"
    package = {"registryType": "mcpb", "identifier": HOME + "/releases/download/" + tag + "/" + filename,
               "fileSha256": checks[filename], "transport": {"type": "stdio"}}
    return dict(TEMPLATE, name=NAME, version=v, repository={"source": "github", "url": HOME}, packages=[package])


def mcp_status(server, version):
    raw = get(MCP + version, optional=True)
    if raw is None:
        return False
    result = json.loads(raw)
    record = result["server"]
    meta = result["_meta"]["io.modelcontextprotocol.registry/official"]
    require(all(record[k] == server[k] for k in ("version", "name", "packages", "repository"))
            and meta["status"] == "active" and meta["isLatest"], "MCP registry conflict")
    return True


def npm_status(version, checks):
    base = "https://registry.npmjs.org/cartparity"
    package = json.loads(get(base))
    raw = get(base + "/" + version, optional=True)
    latest = package["dist-tags"]["latest"]
    if raw is None:
        require(version not in package["versions"] and newer(version, latest), "npm downgrade or stale metadata")
        return False
    import base64
    obj = json.loads(raw)
    filename = "cartparity-" + version + ".tgz"
    url = base + "/-/" + filename
    require(obj["name"] == PROJECT and obj["version"] == latest == version and obj["dist"]["tarball"] == url,
            "npm identity or latest tag mismatch")
    data = get(url)
    sri = "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()
    require(digest(data) == checks[filename] and sri == obj["dist"]["integrity"], "npm bytes differ")
    return True


def check_registry(tag, checks, final=False):
    version = stable(tag)
    server = metadata(tag, checks)
    mcp = mcp_status(server, version)
    if mcp:
        require(mcp_status(server, "latest"), "Missing latest MCP record")
    else:
        latest = json.loads(get(MCP + "latest"))["server"]
        require(latest["name"] == NAME and newer(version, latest["version"]), "MCP downgrade or stale metadata")
    states = {"mcp": mcp}
    states["npm"] = npm_status(version, checks)
    if final:
        require(all(states.values()), "Registry propagation incomplete")
    return states


def newer(version, previous):
    return tuple(map(int, version.split("."))) > tuple(map(int, stable("v" + previous).split(".")))


def fetch_assets(tag, lock, release, folder):
    validate_lock(lock, tag)
    checks = lock["sha256"]
    assets = release["assets"]
    require(len(assets) == len(checks) and {a["name"] for a in assets} == set(checks), "Unexpected inventory")
    for item in assets:
        name = item["name"]
        require(item["state"] == "uploaded" and item["digest"] == "sha256:" + checks[name], "GitHub digest mismatch")
        data = get(HOME + "/releases/download/" + tag + "/" + name)
        require(digest(data) == checks[name], "Downloaded bytes changed")
        (folder / name).write_bytes(data)
    require(lock_for(folder, tag) == lock, "Downloaded asset list mismatch")
    manifest = metadata(tag, checks)
    bundle = folder / manifest["packages"][0]["identifier"].split("/")[-1]
    with zipfile.ZipFile(bundle) as z:
        require(len(z.namelist()) == len(set(z.namelist())) and sum(x.file_size for x in z.infolist()) <= LIMIT,
                "Invalid MCPB archive")
        info = json.loads(z.read("manifest.json"))
        require(info["name"] == SERVER and info["version"] == stable(tag), "MCPB identity mismatch")
    return bundle


def check_source(folder, tag, checks, bundle):
    version = stable(tag)
    import tarfile
    package = json.loads((ROOT / "package.json").read_text())
    require(package["version"] == version and package["name"] == PROJECT, "Wrong package")
    require(json.loads((folder / "server.json").read_text()) == metadata(tag, checks), "Wrong MCP metadata")
    with zipfile.ZipFile(bundle) as z:
        allowed = {"adapters.mjs", "core.mjs", "LICENSE.txt", "manifest.json", "mcp.mjs", "safety.mjs", "shop.mjs"}
        if tuple(map(int, version.split("."))) >= (0, 6, 0):
            allowed.add("handoff.mjs")
        if tuple(map(int, version.split("."))) >= (0, 8, 0):
            allowed.add("journey.mjs")
        if tuple(map(int, version.split("."))) >= (0, 10, 0):
            allowed.add("regressions.mjs")
        if tuple(map(int, version.split("."))) >= (0, 11, 0):
            allowed.add("kit.mjs")
        require(set(z.namelist()) == allowed and len(z.namelist()) == len(allowed), "Wrong MCPB members")
        for name in allowed:
            require(z.read(name) == (ROOT / name).read_bytes(), "Unexpected MCPB source")
    with tarfile.open(folder / ("cartparity-" + version + ".tgz")) as archive:
        inventory = set()
        for item in archive:
            parts = item.name.split("/")
            require(item.isfile() and len(parts) > 1 and parts[0] == "package" and "\\" not in item.name and
                    all(re.fullmatch("[A-Za-z0-9_-][A-Za-z0-9._-]*", p) for p in parts) and item.size <= LIMIT
                    and item.name not in inventory, "Unexpected npm member")
            inventory.add(item.name)
            source = ROOT.joinpath(*parts[1:])
            require(source.resolve() == source and archive.extractfile(item).read() == source.read_bytes(),
                    "npm package differs from source")
        require({"package/" + f for f in ("package.json", "cli.mjs", "mcp.mjs", "manifest.json")} <= inventory,
                "Incomplete npm package")


def main(mode):
    if mode == "lock":
        tag, folder = sys.argv[2:]
        lock = lock_for(Path(folder), tag)
        check_source(Path(folder), tag, lock["sha256"], Path(folder) / (SERVER + "-" + stable(tag) + ".mcpb"))
        print(json.dumps(lock, sort_keys=True, indent=2))
        return
    lock = json.loads(LOCK.read_text())
    tag = lock["tag"]
    version = stable(tag)
    validate_lock(lock, tag)
    checks = lock["sha256"]
    if mode == "readback":
        for delay in (0, 10, 20, 40, 60, 90, 120, 120):
            time.sleep(delay)
            try:
                print(check_registry(tag, checks, final=True))
                return
            except (ValueError, urllib.error.URLError, TimeoutError):
                print("Waiting for public registry readback", flush=True)
        raise RuntimeError("Readback incomplete. Inspect before retrying.")
    require(mode in ("plan", "rehearse"), "Unknown operation")
    live = mode == "plan"
    if live:
        event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
        sha = os.environ["GITHUB_SHA"]
        context(os.environ, event, tag, api("/commits/main")["sha"],
                api("/actions/workflows/" + CI + "/runs?event=push&head_sha=" + sha)["workflow_runs"])
        require(api("/commits/" + tag)["sha"] == sha, "Tag moved")
    release = api("/releases/tags/" + tag)
    require(release["tag_name"] == tag and not release["prerelease"] and not release["draft"], "Wrong release")
    if live:
        require(release["id"] == event["release"]["id"] == api("/releases/latest")["id"], "Stale release")
    folder = Path(os.environ["RUNNER_TEMP"]) / "reviewed"
    folder.mkdir()
    bundle = fetch_assets(tag, lock, release, folder)
    if live:
        check_source(folder, tag, checks, bundle)
    states = check_registry(tag, checks, final=not live)
    print(tag, "verified assets", len(checks), "already public", states)
    if live:
        server = json.dumps(metadata(tag, checks), separators=(",", ":")).encode()
        import base64
        outputs = {"version": version, "server": base64.b64encode(server).decode(),
                   "server_hash": digest(server), "mcp": str(not states["mcp"]).lower()}
        outputs.update(npm=str(not states["npm"]).lower(), tgz=checks["cartparity-" + version + ".tgz"])
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf8") as out:
            for key, value in outputs.items():
                print(f"{key}={value}", file=out)


if __name__ == "__main__":
    main(sys.argv[1])
