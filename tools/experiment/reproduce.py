#!/usr/bin/env python3
"""Check a rerun of the two-screen study from a clean checkout. See README.md.

    reproduce.py identity                         check the checkout before a run
    reproduce.py selftest                         run the archived checker's own tests
    reproduce.py guard (--native DIR | --wasm DIR)
    reproduce.py g3 DIR
    reproduce.py study --native DIR (--wasm DIR | --no-wasm REASON) [--unblind]

identity, guard, g3 and study also take --json NEW_FILE.

The archived checker accepts only the commits that made the original recordings. This
wrapper runs the same bytes in memory, bound to the current commit instead, and labels
every report as a reproduction. It cannot approve or replace the original evidence.

Exit status: 0 = complete and consistent. 1 = refused or inconsistent. 2 = wrong usage.
"""

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import types
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TOOLS = "tools/experiment"
SEALED = Path(__file__).resolve().parent / "sealed"

# Archived name: SHA-256 and place in the folders that the original tests expect.
ARCHIVE = {
    "protocol-1.0.txt": ("71b04c00d51f966431a6d664555cb295ef06e8585861c88a0b90faa331d19dab",
                         "Scrolling-Protocol/PROTOCOL.md"),
    "seeds.tsv": ("2c69e368a078f73622eb3ca735447fae077aad827a2ba12c544b57f1cb8b3e94",
                  "Scrolling-Protocol/seeds.tsv"),
    "exam-caves.tsv": ("283a718a7e1ec563fdabb85bc91ff0ae85cb1a2f7cab8455b11737e04e8840df",
                       "Scrolling-Protocol/exam-caves.tsv"),
    "check_scrolling.py": ("6e0219fc1ccda1f2c12dbb4f35f7172af9d007538d810e22fbfed5cd53c2b74e",
                           "Scrolling-independent/check_scrolling.py"),
    "test_check_scrolling.py": ("f0a8df70c3ec7a2e1ec370bd44dfe48a0a141a2d2c45684a82d10f72eae6e717",
                                "Scrolling-independent/test_check_scrolling.py"),
}

# Git IDs of the code that ran the original studies. They name content, so a squash
# keeps them. engine/experiment joins 5e68a83 with one comment line from acd454d.
PINS = {
    "engine/experiment": "1461205de074dcd05b19cee71fd7029b816f33a4",
    "engine/neural": "f4b2a8fb0018223c70bcbef607203f1352a3d955",
    "engine/web": "a904536191968e8e9987903e1f5b13a25ad30ce2",
    "frontend/verification/parity/frozen.mjs": "6a3b01960cd9380735b3f3659befffb46f455969",
    "frontend/verification/parity/study.mjs": "0527b04b62d11472d6bddc4dc277cd4961e2d0c7",
    "frontend/verification/parity/route.mjs": "e83342166790acaf83c04eda25c7f0cccfa69b33",
    "frontend/verification/parity/frozen.node.mjs": "e388ff0dbb7bcdf2f9ecd6cbe545eb9381798817",
    "frontend/verification/parity/frozen.md": "51c4f7ccb5b593eef4590d43a19bb89231cbe2a8",
}

NOTICE = ("This is a rerun on seeds whose results were already known. It is neither the original "
          "recording nor new confirmatory evidence, and it cannot verify the original.")
# The archived report speaks about the original study. Relabel each such phrase.
RELABEL = {
    "# Two-screen protocol 1.0, study check": "## Reproduced study check",
    "# Two-screen protocol 1.0, format trial check": "## Reproduced format trial check",
    "## Confirmatory native study": "## Reproduced native study, not confirmatory",
    "The confirmatory result is for": "The reproduced result is for",
}


class Refused(Exception):
    """The checkout, archive or evidence cannot support a reproduction."""


def need(ok, reason):
    if not ok:
        raise Refused(reason)


# ---------------------------------------------------------------- checkout

def git(*args):
    # Ignore redirected repositories and replacement objects.
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    done = subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True,
                          env={**env, "GIT_NO_REPLACE_OBJECTS": "1"})
    need(done.returncode == 0, f"git {args[0]} failed: {done.stderr.decode(errors='replace').strip()}")
    return done.stdout.decode()


def identity():
    """Commit and content of a clean, published checkout. Refuses anything else."""
    revision = git("log", "-1", "--format=%H %T %P").rstrip("\n")
    commit, tree, parents = revision.split(" ", 2)
    need(parents, "the commit has no parent here. Clone the full history")
    branches = git("for-each-ref", "--contains", commit, "--format=%(refname:lstrip=2)",
                   "refs/remotes").split()
    # Report no names. Branches and remotes on this machine can be private.
    need(any(not b.endswith("/HEAD") for b in branches), "no remote-tracking branch contains this commit")
    for path, expected in PINS.items():
        found = git("ls-tree", "HEAD", "--", path).split()
        need(found and found[2] == expected, f"{path} is not the version that ran the study")

    need(not git("status", "--porcelain", "--untracked-files=no"), "tracked files changed")
    # Honour .gitignore only, so a private exclude cannot hide a file.
    need(not git("ls-files", "--others", "--exclude-per-directory=.gitignore"), "untracked files present")
    # An index flag can hide an edit from git status. Hash the files themselves.
    for entry in git("ls-tree", "-r", "-z", "HEAD", "--", *PINS, TOOLS).split("\0")[:-1]:
        meta, path = entry.split("\t")
        mode, _, blob = meta.split()
        file = ROOT / path
        need(mode in ("100644", "100755") and file.is_file() and not file.is_symlink(),
             f"{path} is not a regular file")
        data = file.read_bytes()
        need(hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest() == blob, f"{path} differs from Git")
    return {"commit": commit, "tree": tree, "parents": parents.split(),
            "content": {**PINS, TOOLS: git("rev-parse", f"HEAD:{TOOLS}").strip()}}


# ----------------------------------------------------------------- archive

def archived(name):
    data = (SEALED / name).read_bytes()
    need(hashlib.sha256(data).hexdigest() == ARCHIVE[name][0], f"sealed/{name} changed")
    return data


def load_checker():
    for name in ARCHIVE:
        archived(name)
    checker = types.ModuleType("check_scrolling")
    exec(compile(archived("check_scrolling.py"), "check_scrolling.py", "exec"), checker.__dict__)
    return checker


def selftest(names):
    """Rebuild the original folders in a temporary place, since the tests read them."""
    with tempfile.TemporaryDirectory() as top:
        for name, (_, place) in ARCHIVE.items():
            target = Path(top) / place
            target.parent.mkdir(exist_ok=True)
            target.write_bytes(archived(name))
        tests = [f"test_check_scrolling.{n}" for n in names] or ["test_check_scrolling"]
        return subprocess.run([sys.executable, "-B", "-m", "unittest", *tests],
                              cwd=Path(top) / "Scrolling-independent").returncode


# ---------------------------------------------------------------- evidence

def bind(checker, who):
    """Expect this commit in the logs. Everything else in the checker stays as sealed."""
    commit = checker.Commit(who["commit"], who["tree"], " ".join(who["parents"]))
    need(commit not in (checker.NATIVE, checker.WASM), "this is an original commit. Use the original checker")
    checker.NATIVE = checker.WASM = commit


G3_ROWS = {"protocol": 1, "condition": 33, "generation": 330, "divergence": 25, "randomSearch": 8,
           "champion": 56, "pooled": 7, "contrast": 6, "claim": 3}
G3_SEEDS = [1031, 2027, 3041, 4051, 5077, 6089, 7001, 8123]
G3_TESTS = {"g3.log": "tests::attribution::study",
            "copy.log": "tests::two_screens::single_room_rows_match_the_sealed_log"}


def check_g3(checker, problems, folder):
    """Metadata of a fresh single-room log and the row-by-row comparison with it."""
    checker.check_revision(problems, folder, checker.NATIVE, "reproduction")
    checker.check_sums(problems, folder, ("revision", "git-status", "g3.err", "copy.err", *G3_TESTS))
    problems.need(checker.read_text(folder, "git-status") == "", "git-status: the checkout was not clean")
    for name, test in G3_TESTS.items():
        lines = checker.read_text(folder, name).split("\n")
        ran = [m[1] for line in lines if (m := re.match(r"test (\S+) \.\.\.", line))]
        results = [line for line in lines if line.startswith("test result:")]
        problems.need(ran == [test] and len(results) == 1
                      and results[0].startswith("test result: ok. 1 passed; 0 failed;"),
                      f"{name}: did not pass exactly {test}")
    lines = checker.read_text(folder, "g3.log").split("\n")
    rows = checker.read_rows(problems, [line for line in lines if line.startswith("{")], "row")
    problems.need(Counter(r["row"] for r in rows) == G3_ROWS, "g3.log: wrong number of rows of some kind")
    problems.need(all((r.get("study"), r.get("protocolVersion")) == ("original", "2.0") for r in rows),
                  "g3.log: a row is not from the original set of protocol 2.0")
    problems.need(sum(r.get("seed") == G3_SEEDS[0] for r in rows) == 67, "g3.log: seed 1031 needs 67 rows")
    head = rows[0] if rows else {}
    expected = {"row": "protocol", "seeds": G3_SEEDS, "population": 256, "generations": 10,
                "cavesPerRound": 3, "examStyle": "chamber",
                "examCaves": [c for s in G3_SEEDS for c in checker.caves(s, 4, 8)]}
    problems.same({k: head.get(k) for k in expected}, expected, "g3.log protocol")
    rules = {**checker.RULES, "motion": 2, "generator": 3, "rewards": 2}
    for row in rows:
        if row["row"] == "condition":
            engine = row["engine"]
            problems.same([engine.get(k) for k in ("build", "rules", "route")], [checker.BUILD, rules, None],
                          f"g3.log seed {row['seed']} {row['condition']} engine")


def run_g3(checker, folder):
    _, found = checker.attempt(lambda problems, f, _: check_g3(checker, problems, f), folder, "g3")
    text = ["## Fresh single-room log and copy check", "", f"{len(found)} problem(s)" if found else "Passed.", ""]
    text += [f"- {where}" for where, _ in found[:25]]
    text += ["This compares two copies of the study code on this build. It says nothing about the "
             "original private log. Outcomes are not shown.", ""]
    return "\n".join(text), None, {"g3": found}


def relabel(text):
    for old, new in RELABEL.items():
        text = text.replace(old, new)
    need("onfirmatory" not in text.replace("not confirmatory", ""), "the archived report has an unlabelled claim")
    return text


def label(who):
    return {"kind": "reproduction", "originalRecording": False, "confirmatory": False, "notice": NOTICE,
            "revision": who, "archive": {name: sha for name, (sha, _) in ARCHIVE.items()}}


def heading(who):
    return "\n".join(["# Reproduction of two-screen protocol 1.0", "", f"**{NOTICE}**", "",
                      f"- Commit: `{who['commit']}`", f"- Tree: `{who['tree']}`",
                      f"- Parents: `{' '.join(who['parents'])}`",
                      *(f"- `{path}`: `{found}`" for path, found in who["content"].items()), ""])


def digests(folders):
    return {name: {f.name: hashlib.sha256(f.read_bytes()).hexdigest()
                   for f in sorted(folder.iterdir()) if f.is_file()} for name, folder in folders.items()}


def options():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    modes = parser.add_subparsers(dest="mode", required=True)
    modes.add_parser("selftest").add_argument("names", nargs="*", help="test classes, all by default")
    for mode in ("identity", "guard", "g3", "study"):
        sub = modes.add_parser(mode)
        sub.add_argument("--json", type=Path, metavar="NEW_FILE")
        if mode == "g3":
            sub.add_argument("g3", type=Path, metavar="DIR")
        if mode in ("guard", "study"):
            either = sub.add_mutually_exclusive_group(required=True)
            (either if mode == "guard" else sub).add_argument(
                "--native", type=Path, metavar="DIR", **({} if mode == "guard" else {"required": True}))
            either.add_argument("--wasm", type=Path, metavar="DIR")
            if mode == "study":
                either.add_argument("--no-wasm", metavar="REASON")
                sub.add_argument("--unblind", action="store_true", help="show outcomes")
    o = parser.parse_args()
    if o.mode == "selftest":
        return o, {}
    folders = {k: v.resolve() for k in ("native", "wasm", "g3") if (v := getattr(o, k, None))}
    if not all(f.is_dir() and not f.is_relative_to(ROOT) for f in folders.values()):
        parser.error("evidence must be in existing folders outside the checkout")
    if o.json and (o.json.exists() or any(o.json.resolve().is_relative_to(f) for f in (ROOT, *folders.values()))):
        parser.error("--json must be a new file outside the checkout and the evidence folders")
    if getattr(o, "no_wasm", None) is not None and not o.no_wasm.strip():
        parser.error("--no-wasm needs a reason")
    return o, folders


def main():
    o, folders = options()
    try:
        if o.mode == "selftest":
            return selftest(o.names)
        who, checker = identity(), load_checker()
        bind(checker, who)
        text, results, found = "", None, {}
        if o.mode == "g3":
            text, results, found = run_g3(checker, folders["g3"])
        elif o.mode != "identity":
            text, results, found = checker.run(o.mode, folders.get("native"), folders.get("wasm"),
                                               getattr(o, "no_wasm", None), getattr(o, "unblind", False))
        text = heading(who) + "\n" + relabel(text)
        record = {**label(who), "mode": o.mode, "passed": not any(found.values()),
                  "problems": {name: [where for where, _ in p] for name, p in found.items()},
                  "evidenceSha256": digests(folders), "results": results}
    except Refused as error:
        print(f"Refused: {error}.", file=sys.stderr)
        return 1
    print(text)
    if o.json:
        with o.json.open("x", encoding="utf-8") as file:
            json.dump(record, file, indent=1, allow_nan=False)
            file.write("\n")
    return 0 if record["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
