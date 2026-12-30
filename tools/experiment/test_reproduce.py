"""Tests for reproduce.py. Run: python3 -B tools/experiment/test_reproduce.py

Everything here is SYNTHETIC: small stand-in repositories, invented logs and fake
build tools. No test runs the game, and no number below is a finding about it.
"""

import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import types
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

sys.dont_write_bytecode = True  # A cache file would make the checkout unclean.
import reproduce

HERE = Path(__file__).resolve().parent
ENV = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}


def git(root, *args):
    who = ("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false")
    return subprocess.run(["git", "-C", str(root), *who, *args], check=True, capture_output=True,
                          text=True, env=ENV).stdout.strip()


def commit(root):
    git(root, "add", "-A")
    git(root, "commit", "-q", "--allow-empty", "-m", "stand-in")
    git(root, "update-ref", "refs/remotes/origin/develop", "HEAD")


class Checkout(unittest.TestCase):
    """A stand-in repository with invented code, and pins that match it."""

    def setUp(self):
        top = tempfile.TemporaryDirectory()
        self.addCleanup(top.cleanup)
        self.top = Path(top.name).resolve()
        self.root = self.top / "clone"
        self.root.mkdir()
        git(self.root, "init", "-q")
        commit(self.root)
        for path in reproduce.PINS:
            file = self.root / path if "." in path else self.root / path / "source.rs"
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(f"stand-in for {path}\n")
        shutil.copytree(HERE, self.root / reproduce.TOOLS, ignore=shutil.ignore_patterns("__pycache__"))
        (self.root / ".gitignore").write_text("/frontend/generated/\n")
        commit(self.root)
        self.patch(ROOT=self.root, SEALED=self.root / reproduce.TOOLS / "sealed",
                   PINS={p: git(self.root, "rev-parse", f"HEAD:{p}") for p in reproduce.PINS})

    def patch(self, **values):
        patcher = mock.patch.multiple(reproduce, **values)
        patcher.start()
        self.addCleanup(patcher.stop)

    def call(self, *args):
        with mock.patch("sys.argv", ["reproduce.py", *map(str, args)]):
            with redirect_stdout(io.StringIO()) as out, redirect_stderr(io.StringIO()) as err:
                try:
                    code = reproduce.main()
                except SystemExit as stop:
                    code = stop.code
        return code, out.getvalue(), err.getvalue()

    def refused(self, phrase, *args):
        code, out, err = self.call(*(args or ["identity"]))
        self.assertEqual((code, out), (1, ""))
        self.assertIn(phrase, err)


class Identity(Checkout):
    def test_a_clean_published_commit_is_named_in_full(self):
        git(self.root, "update-ref", "refs/remotes/inhouse/secret-plan", "HEAD")
        code, text, _ = self.call("identity", "--json", self.top / "id.json")
        self.assertEqual(code, 0)
        record = json.loads((self.top / "id.json").read_text())
        self.assertEqual((record["kind"], record["originalRecording"], record["confirmatory"]),
                         ("reproduction", False, False))
        who = record["revision"]
        self.assertEqual([who["commit"], who["tree"], *who["parents"]],
                         git(self.root, "log", "-1", "--format=%H %T %P").split())
        self.assertEqual(who["content"].keys(), {*reproduce.PINS, reproduce.TOOLS})
        for value in (who["commit"], who["tree"], *who["parents"], *who["content"].values(), reproduce.NOTICE):
            self.assertIn(value, text)
        for private in (str(self.top), "inhouse", "secret-plan"):
            self.assertNotIn(private, text + json.dumps(record))

    def test_unpublished_or_shallow_commits_are_refused(self):
        git(self.root, "update-ref", "refs/remotes/origin/develop", "HEAD^")
        self.refused("no remote-tracking branch")
        git(self.root, "update-ref", "refs/remotes/origin/develop", "HEAD")
        (self.root / ".git/shallow").write_text(git(self.root, "rev-parse", "HEAD") + "\n")
        self.refused("no parent")

    def test_every_pinned_path_is_required(self):
        for path in reproduce.PINS:
            with self.subTest(path):
                file = self.root / path
                file = file if file.is_file() else file / "source.rs"
                before = file.read_text()
                file.write_text("another version\n")
                commit(self.root)
                self.refused(f"{path} is not the version")
                file.write_text(before)
                commit(self.root)
                self.assertEqual(self.call("identity")[0], 0)
        git(self.root, "rm", "-rq", "engine/web")
        commit(self.root)
        self.refused("engine/web is not the version")

    def test_unclean_files_are_refused_even_when_git_hides_them(self):
        extra = self.root / "engine/experiment/extra.rs"
        extra.write_text("")
        (self.root / ".git/info/exclude").write_text("extra.rs\n")
        self.refused("untracked files")
        extra.unlink()
        source = self.root / "engine/experiment/source.rs"
        before = source.read_text()
        source.write_text("edited\n")
        self.refused("tracked files changed")
        git(self.root, "update-index", "--assume-unchanged", "engine/experiment/source.rs")
        self.assertEqual(git(self.root, "status", "--porcelain"), "")
        self.refused("source.rs differs from Git")
        source.write_text(before)
        self.assertEqual(self.call("identity")[0], 0)

    def test_replacement_objects_and_git_variables_are_ignored(self):
        self.assertEqual(self.call("identity")[0], 0)
        real = git(self.root, "rev-parse", "HEAD")
        git(self.root, "replace", real, "HEAD^")
        with mock.patch.dict(os.environ, {"GIT_DIR": str(self.top / "elsewhere")}):
            code, text, _ = self.call("identity")
        self.assertEqual(code, 0)
        self.assertIn(git(self.root, "--no-replace-objects", "rev-parse", "HEAD^{tree}"), text)


class Archive(Checkout):
    def test_any_changed_archive_file_is_refused(self):
        for name in reproduce.ARCHIVE:
            with self.subTest(name):
                file = self.root / reproduce.TOOLS / "sealed" / name
                before = file.read_bytes()
                file.write_bytes(before + b"\n")
                commit(self.root)
                self.refused(f"sealed/{name} changed")
                file.write_bytes(before)
                commit(self.root)

    def test_the_plan_hash_is_the_one_the_checker_expects(self):
        self.assertEqual(reproduce.ARCHIVE["protocol-1.0.txt"][0], reproduce.load_checker().PLAN)

    def test_selftest_restores_the_original_folders(self):
        with mock.patch.object(reproduce.subprocess, "run") as run:
            def look(command, cwd):
                self.assertEqual(command[-1], "test_check_scrolling.SealedPlan")
                for name, (_, place) in reproduce.ARCHIVE.items():
                    self.assertEqual((cwd.parent / place).read_bytes(), reproduce.archived(name))
                return types.SimpleNamespace(returncode=3)
            run.side_effect = look
            self.assertEqual(self.call("selftest", "SealedPlan")[0], 3)

    def test_an_original_commit_belongs_to_the_original_checker(self):
        checker = reproduce.load_checker()
        for original in (checker.NATIVE, checker.WASM):
            who = {"commit": original.commit, "tree": original.tree, "parents": [original.parent]}
            with self.assertRaisesRegex(reproduce.Refused, "original checker"):
                reproduce.bind(checker, who)

    def test_an_unknown_confirmatory_phrase_is_refused(self):
        self.assertEqual(reproduce.relabel("## Confirmatory native study"),
                         "## Reproduced native study, not confirmatory")
        with self.assertRaises(reproduce.Refused):
            reproduce.relabel("A confirmatory finding")


class Evidence(Checkout):
    """Invented logs from the archived tests, bound to the stand-in commit."""

    def setUp(self):
        super().setUp()
        self.checker = reproduce.load_checker()
        self.strict = reproduce.load_checker()
        self.patch(load_checker=lambda: self.checker)
        who = reproduce.identity()
        bound = self.checker.Commit(who["commit"], who["tree"], " ".join(who["parents"]))
        self.made = types.ModuleType("made")
        with mock.patch.dict(sys.modules, {"check_scrolling": self.checker}):
            exec(reproduce.archived("test_check_scrolling.py"), self.made.__dict__)
        with mock.patch.multiple(self.checker, NATIVE=bound, WASM=bound):
            for name, write in (("native", self.made.write_native), ("wasm", self.made.write_wasm)):
                for mode in ("study", "guard"):
                    folder = self.top / f"{name}-{mode}"
                    folder.mkdir()
                    write(folder, self.made.good(name, mode), mode)

    def test_a_consistent_rerun_is_labelled_everywhere(self):
        target = self.top / "result.json"
        pair = ("study", "--native", self.top / "native-study", "--wasm", self.top / "wasm-study")
        code, text, _ = self.call(*pair, "--json", self.top / "blind.json")
        self.assertEqual(code, 0, text)
        self.assertIn("Outcomes are hidden", text)
        self.assertIsNone(json.loads((self.top / "blind.json").read_text())["results"])
        self.checker.NATIVE, self.checker.WASM = self.strict.NATIVE, self.strict.WASM

        code, text, _ = self.call(*pair, "--unblind", "--json", target)
        self.assertEqual(code, 0, text)
        self.assertTrue(text.startswith("# Reproduction of two-screen protocol 1.0\n"))
        self.assertIn("## Reproduced native study, not confirmatory", text)
        self.assertNotIn("onfirmatory native", text)
        record = json.loads(target.read_text())
        self.assertEqual((record["kind"], record["confirmatory"], record["passed"]), ("reproduction", False, True))
        self.assertEqual(record["revision"]["commit"], git(self.root, "rev-parse", "HEAD"))
        self.assertEqual(record["results"]["planSha256"], self.strict.PLAN)
        self.assertEqual(record["evidenceSha256"]["native"].keys(),
                         {"SHA256SUMS", "git-status", "revision", "study.err", "study.log"})
        self.assertNotIn(str(self.top), text + target.read_text())

    def test_format_trials_pass_and_the_strict_checker_still_refuses_them(self):
        for name, check in (("native", self.strict.check_native), ("wasm", self.strict.check_wasm)):
            with self.subTest(name):
                folder = self.top / f"{name}-guard"
                code, text, _ = self.call("guard", f"--{name}", folder)
                self.assertEqual(code, 0, text)
                self.checker.NATIVE, self.checker.WASM = self.strict.NATIVE, self.strict.WASM
                _, found = self.strict.attempt(check, folder, "guard")
                self.assertTrue(any(where.startswith("revision: not the bound") for where, _ in found))

    def test_evidence_from_another_commit_fails_without_outcomes(self):
        commit(self.root)
        code, text, _ = self.call("study", "--native", self.top / "native-study", "--no-wasm", "No tools.",
                                  "--unblind", "--json", self.top / "result.json")
        self.assertEqual(code, 1)
        self.assertIn("revision: not the bound native commit", text)
        self.assertNotIn("### Differences by seed", text)
        record = json.loads((self.top / "result.json").read_text())
        self.assertEqual((record["passed"], record["results"]), (False, None))

    def test_wrong_usage(self):
        native, inside = self.top / "native-study", self.root / "engine"
        for bad in (("study", "--native", native), ("study", "--native", native, "--no-wasm", " "),
                    ("study", "--native", inside, "--no-wasm", "x"), ("guard",), ("g3", self.top / "absent"),
                    ("guard", "--native", native, "--wasm", native),
                    ("identity", "--json", self.root / "x.json"), ("identity", "--json", native / "revision"),
                    ("study", "--native", native, "--no-wasm", "x", "--json", native / "x.json")):
            self.assertEqual(self.call(*bad)[0], 2, bad)


class SingleRoom(Checkout):
    def setUp(self):
        super().setUp()
        checker = reproduce.load_checker()
        self.folder = self.top / "g3"
        self.folder.mkdir()
        rules = {**checker.RULES, "motion": 2, "generator": 3, "rewards": 2}
        self.rows = [{"row": "protocol", "seeds": reproduce.G3_SEEDS, "population": 256, "generations": 10,
                      "cavesPerRound": 3, "examStyle": "chamber",
                      "examCaves": [c for s in reproduce.G3_SEEDS for c in checker.caves(s, 4, 8)]}]
        for seed in reproduce.G3_SEEDS:
            names = ["reference", "reward", "style", "random"] + ["label"] * (seed == 1031)
            for name in names:
                self.rows.append({"row": "condition", "seed": seed, "condition": name,
                                  "engine": {"build": checker.BUILD, "rules": rules, "route": None}})
                self.rows += [{"row": "generation", "seed": seed}] * 10
            self.rows += [{"row": "divergence", "seed": seed}] * (len(names) - 1)
            self.rows += [{"row": "randomSearch", "seed": seed}] + [{"row": "champion", "seed": seed}] * 7
        self.rows += [{"row": "pooled"}] * 7 + [{"row": "contrast"}] * 6 + [{"row": "claim"}] * 3
        self.rows = [{**r, "study": "original", "protocolVersion": "2.0"} for r in self.rows]

    def write(self, rows, copy="ok"):
        end = "\ntest result: {}. 1 passed; 0 failed; 0 ignored\n"
        (self.folder / "revision").write_text(git(self.root, "log", "-1", "--format=%H %T %P") + "\n")
        for name in ("git-status", "g3.err", "copy.err"):
            (self.folder / name).write_text("")
        (self.folder / "g3.log").write_text(
            f"test {reproduce.G3_TESTS['g3.log']} ... \n" + "".join(json.dumps(r) + "\n" for r in rows)
            + "ok\n" + end.format("ok"))
        (self.folder / "copy.log").write_text(f"test {reproduce.G3_TESTS['copy.log']} ... ok\n" + end.format(copy))
        (self.folder / "SHA256SUMS").unlink(missing_ok=True)
        sums = subprocess.run("sha256sum -- *", shell=True, cwd=self.folder, capture_output=True, text=True).stdout
        (self.folder / "SHA256SUMS").write_text(sums)
        return self.call("g3", self.folder)

    def test_only_a_complete_log_with_a_passing_copy_check_is_accepted(self):
        code, text, _ = self.write(self.rows)
        self.assertEqual(code, 0, text)
        self.assertIn("nothing about the original private log", " ".join(text.split()))
        self.assertEqual(self.write(self.rows, copy="FAILED")[0], 1)
        self.assertEqual(self.write(self.rows[:-1])[0], 1)
        self.assertEqual(self.write([])[0], 1)
        for i, change in ((0, {"examCaves": []}), (1, {"engine": {}}), (5, {"study": "replication"})):
            rows = [*self.rows]
            rows[i] = {**rows[i], **change}
            self.assertEqual(self.write(rows)[0], 1, change)
        self.write(self.rows)
        (self.folder / "copy.err").write_text("changed later\n")
        self.assertEqual(self.call("g3", self.folder)[0], 1)


class Guide(Checkout):
    """Run the README's own commands with fake cargo, node, time and python3."""

    def test_documented_commands_write_the_files_the_checker_reads(self):
        guide = (HERE / "README.md").read_text()
        steps = guide.split("\n## Run it\n")[1]
        blocks = re.findall(r"^```bash\n(.*?)^```$", steps, re.S | re.M)
        self.assertEqual(len(blocks), 7)
        for block in blocks:
            subprocess.run(["bash", "-n"], input=block, text=True, check=True)
        # The release build needs the real history and compiler. Only its syntax is checked.
        script = "\n".join(b for b in blocks if not b.startswith("release="))
        tools, calls = self.top / "bin", self.top / "calls"
        tools.mkdir()
        fakes = {
            "cargo": 'echo "cargo ${STUDY_REVISION-} ${EXAM_CAVES-} ${SEALED_LOG-} $*" >> "$CALLS"; echo stand-in',
            "node": 'if [[ $1 == --version ]]; then echo v24.0.0; else echo "node $*" >> "$CALLS"; echo "{}"; fi',
            "python3": 'echo "python3 $*" >> "$CALLS"',
            "time": '[[ $1 == -v && $2 == -o ]]; printf "\\tExit status: 0\\n" > "$3"; shift 3; "$@"',
        }
        for name, body in fakes.items():
            (tools / name).write_text(f"#!/usr/bin/env bash\nset -euo pipefail\n{body}\n")
            (tools / name).chmod(0o755)
        (self.top / "tmp").mkdir()
        subprocess.run(["bash"], input=script.replace("/usr/bin/time", str(tools / "time")), text=True, check=True,
                       cwd=self.root, capture_output=True, env={**ENV, "PATH": f"{tools}:{ENV['PATH']}",
                                                                "CALLS": str(calls), "TMPDIR": str(self.top / "tmp")})
        out = next((self.top / "tmp").iterdir())
        checker = reproduce.load_checker()
        who = reproduce.identity()
        reproduce.bind(checker, who)

        problems = checker.Problems()
        study = ("revision", "git-status", "study.log", "study.err")
        for folder, files in {
            "native": study, "g3": ("revision", "git-status", "g3.err", "copy.err", *reproduce.G3_TESTS),
            "wasm-study": ("revision", "study.jsonl", "study.err", "study.time"), "wasm-smoke": ("smoke.jsonl",),
        }.items():
            checker.check_revision(problems, out / folder, checker.NATIVE, "stand-in")
            checker.check_sums(problems, out / folder, files)
        self.assertEqual(problems.found, [])
        self.assertTrue((out / "trial/trial.log").is_file() and (out / "trial/trial.err").is_file())
        hashed = (out / "wasm-study/revision").read_text().splitlines()[2:]
        self.assertEqual({line.split("/")[-1] for line in hashed}, checker.WASM_FILES.keys())

        log = calls.read_text().splitlines()
        flown = [line for line in log if line.startswith("cargo") and "--exact" in line]
        tests = [re.search(r"--lib (\S+) -- --ignored --exact", line)[1] for line in flown]
        self.assertEqual(tests, [checker.native_run("guard").test, *reproduce.G3_TESTS.values(),
                                 checker.native_run("study").test])
        self.assertTrue(all(line.split()[1] == who["commit"] for line in flown))
        self.assertIn(f" {out}/g3/g3.log test", flown[2])
        self.assertIn(f"{self.root}/tools/experiment/sealed/exam-caves.tsv", flown[3])
        self.assertEqual([line.split()[-1] for line in log if line.startswith("node")], ["--smoke", "--study"])
        # Every wrapper call in the guide must be valid usage.
        for line in log:
            if line.startswith("python3 -B tools/experiment/reproduce.py "):
                with mock.patch("sys.argv", line.split()[2:]):
                    reproduce.options()
        self.assertEqual(sum("reproduce.py" in line for line in log), 5)

    def test_no_file_names_a_personal_folder_or_a_web_address(self):
        for file in HERE.rglob("*"):
            if file.is_file():
                self.assertIsNone(re.search(r"/(?:home|Users|root|mnt)/|[A-Z]:\\|https?://", file.read_text()), file.name)

    def test_the_guide_explains_every_link_and_commit_that_readers_cannot_open(self):
        guide = (HERE / "README.md").read_text()
        plan = reproduce.archived("protocol-1.0.txt").decode()
        for target in re.findall(r"\]\(([^)]+)\)", plan):
            if not (HERE / "sealed" / target).is_file():
                self.assertIn(target.split("/")[-2], guide)
        checker = reproduce.load_checker()
        for commit in (checker.NATIVE.commit, checker.WASM.commit, checker.SCRIPT_BASE):
            self.assertIn(f"`{commit[:7]}`", guide)

    def test_release_hashes_match_the_checker(self):
        guide = (HERE / "README.md").read_text()
        release = reproduce.load_checker().RELEASE
        for key in ("tree", "wasm", "glue"):
            self.assertIn(release[key], guide)


if __name__ == "__main__":
    unittest.main()
