"""Stage the reviewed fictional arcade in a new private local directory."""

import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile


ROOT = Path(__file__).resolve().parents[2]
REVISION = "2d5d2d2b61a69d287b5d53fb8f1ae101502cf0f3"
MANIFEST = Path(__file__).with_name("reviewed.sha256")


def git(*args):
    # Read raw local objects, even in a checkout with replacement refs or a partial clone.
    return subprocess.check_output(
        ["git", "--no-replace-objects", *args],
        cwd=ROOT,
        env={**os.environ, "GIT_NO_LAZY_FETCH": "1", "GIT_ALLOW_PROTOCOL": ""},
    )


def inventory():
    hashes = {}
    for line in MANIFEST.read_text(encoding="ascii").splitlines():
        match = re.fullmatch(r"([0-9a-f]{64})  ((?:[\w-]+/)*[\w-]+\.[a-z0-9]+)", line, re.ASCII)
        if not match or match[2] in hashes:
            raise ValueError(f"Invalid or duplicate review entry: {line!r}")
        hashes[match[2]] = match[1]
    if len(hashes) != 30:
        raise ValueError("Expected exactly 30 reviewed files")
    return hashes


def snapshot():
    remaining = inventory()
    files = {}
    tree = git("ls-tree", "-rz", REVISION, "--", "arcade")
    for entry in tree.split(b"\0"):
        if not entry:
            continue
        header, path = entry.decode("ascii").split("\t", 1)
        mode, kind, oid = header.split()
        folder, _, name = path.partition("/")
        if folder != "arcade" or name not in remaining or (mode, kind) != ("100644", "blob"):
            raise ValueError(f"Unexpected file or mode: {path!r} ({mode})")
        data = git("cat-file", "blob", oid)
        if hashlib.sha256(data).hexdigest() != remaining.pop(name):
            raise ValueError(f"Content differs from review: {path}")
        files[name] = data
    if remaining:
        raise ValueError(f"Missing reviewed files: {', '.join(remaining)}")
    return files


def stage():
    files = snapshot()
    output = Path(tempfile.mkdtemp(prefix="darwins-drones-preprod-", dir="/tmp"))
    try:
        for name, data in files.items():
            path = output / name
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("xb") as target:
                target.write(data)
    except BaseException:
        shutil.rmtree(output)
        raise
    return output


def main(args):
    if args != ["--stage"]:
        raise SystemExit("Usage: python3 local-arcade/preprod/stage.py --stage")
    try:
        print(stage())
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"PREPROD staging failed: {error}") from error


if __name__ == "__main__":
    main(sys.argv[1:])
