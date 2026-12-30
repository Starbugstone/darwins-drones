"""Tests for reproduce.py. Run: python3 -B tools/experiment/test_reproduce.py

Everything here is SYNTHETIC: small stand-in repositories, invented logs and fake
build tools. No test runs the game, and no number below is a finding about it.
"""

import copy
import hashlib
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
TOOLS = f"rustc {reproduce.RUST} (invented)\nrelease: {reproduce.RUST}\ncargo {reproduce.RUST} (invented)\n"
ENV = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
# Fixed dates give every stand-in repository the same commits, so tests can share logs.
DATES = {"GIT_AUTHOR_DATE": "2000-01-01T00:00:00Z", "GIT_COMMITTER_DATE": "2000-01-01T00:00:00Z"}


def git(root, *args):
    who = ("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false")
    return subprocess.run(["git", "-C", str(root), *who, *args], check=True, capture_output=True,
                          text=True, env={**ENV, **DATES}).stdout.strip()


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


class Find(Checkout):
    def test_the_newest_usable_commit_is_found_after_the_branch_moves_on(self):
        usable = git(self.root, "rev-parse", "HEAD")
        self.assertEqual(self.call("find"), (0, usable + "\n", ""))
        (self.root / "docs.md").write_text("later page\n")
        commit(self.root)
        newer = git(self.root, "rev-parse", "HEAD")
        self.assertEqual(self.call("find")[1], newer + "\n")
        (self.root / "engine/neural/source.rs").write_text("next engine\n")
        commit(self.root)
        self.refused("engine/neural is not the version")
        self.assertEqual(self.call("find")[1], newer + "\n")
        git(self.root, "checkout", "-q", "--detach", newer)
        self.assertEqual(self.call("identity")[0], 0)

    def test_a_branch_without_the_study_is_refused(self):
        root = git(self.root, "rev-list", "--max-parents=0", "HEAD")
        self.refused("holds this study", "find", root)
        self.refused("rev-list failed", "find", "origin/absent")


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

    @classmethod
    def setUpClass(cls):
        cls.checker, cls.strict = reproduce.load_checker(), reproduce.load_checker()
        cls.made = types.ModuleType("made")
        with mock.patch.dict(sys.modules, {"check_scrolling": cls.checker}):
            exec(reproduce.archived("test_check_scrolling.py"), cls.made.__dict__)

    def setUp(self):
        super().setUp()
        self.patch(load_checker=self.fresh)
        who = reproduce.identity()
        bound = self.checker.Commit(who["commit"], who["tree"], " ".join(who["parents"]))
        self.bound = {"NATIVE": bound, "WASM": bound}
        with mock.patch.multiple(self.checker, **self.bound):
            for name in ("native", "wasm"):
                for mode in ("study", "guard"):
                    folder = self.top / f"{name}-{mode}"
                    folder.mkdir()
                    self.write(name, folder, self.made.good(name, mode), mode)

    def fresh(self):
        """The checker as archived, but still set to the invented population."""
        self.checker.NATIVE, self.checker.WASM = self.strict.NATIVE, self.strict.WASM
        return self.checker

    def write(self, name, folder, rows, mode="study", tools=TOOLS):
        getattr(self.made, f"write_{name}")(folder, rows, mode)
        if name == "native":
            revision = folder / "revision"
            revision.write_text(revision.read_text().splitlines()[0] + "\n" + tools)
            self.made.seal(folder)

    def test_a_consistent_rerun_is_labelled_everywhere(self):
        target = self.top / "result.json"
        pair = ("study", "--native", self.top / "native-study", "--wasm", self.top / "wasm-study")
        code, text, _ = self.call(*pair, "--json", self.top / "blind.json")
        self.assertEqual(code, 0, text)
        self.assertIn("Outcomes are hidden", text)
        self.assertIsNone(json.loads((self.top / "blind.json").read_text())["results"])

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
        self.assertEqual(record["recordedTools"], {"native": TOOLS.splitlines(), "wasm": ["v24.19.0"]})
        self.assertIn(f"- release: {reproduce.RUST}", text)
        self.assertIn("Nothing here authenticates who made them", text)
        self.assertNotIn(str(self.top), text + target.read_text())

    def test_logs_without_the_supported_compiler_are_refused(self):
        folder = self.top / "native-study"
        for tools in ("", TOOLS.replace("release: 1.85.0", "release: 1.86.0"), TOOLS.replace("cargo 1.85.0", "cargo 1.86.0")):
            with mock.patch.multiple(self.checker, **self.bound):
                self.write("native", folder, self.made.good("native"), tools=tools)
            self.refused("does not record rustc and cargo", "study", "--native", folder, "--no-wasm", "x", "--unblind")

    def saturated(self, totals):
        """The invented Wasm log with these finishes out of 2,048, consistent throughout."""
        rows, left, exams = copy.deepcopy(self.made.good("wasm")), dict(totals), {}
        for row in (r for r in rows if r["type"] == "exam"):
            k = min(8, left[row["arm"]])
            left[row["arm"]] -= k
            row["stats"] = {"trials": 8, "completion": k / 8, "progress": 1.0, "meanHp": 50.0,
                            "medianMs": 5000 if k else None, "finishes": k, "failures": 8 - k}
            exams[row["seed"], row["arm"], row["exam"]] = row["stats"]
        whole = {arm: [] for arm in totals}
        for row in rows:
            seed = row.get("seed")
            if row["type"] == "training" and row["arm"] in ("evolved", "damage"):
                row["original"]["latest"]["stats"] = exams[seed, row["arm"], seed]
                if row["arm"] == "evolved":
                    row["original"]["early"]["stats"] = exams[seed, "first", seed]
            if row["type"] == "paired":
                row["results"] = {a: self.checker.pool([exams[seed, a, e] for e in self.checker.SEEDS]) for a in totals}
                row["differences"] = self.checker.wasm_differences(row["results"])
                for arm in totals:
                    whole[arm].append(row["results"][arm])
        rows[-1]["pooled"] = {a: self.checker.pool(groups) for a, groups in whole.items()}
        rows[-1]["differences"] = self.checker.wasm_differences(rows[-1]["pooled"], True)
        return rows

    def study(self, evolved, others):
        """Run the command on a Wasm log with these pooled finishes."""
        totals = {**dict.fromkeys(self.checker.ARMS, others), "evolved": evolved}
        folder = self.top / "wasm-study"
        with mock.patch.multiple(self.checker, **self.bound):
            self.write("wasm", folder, self.saturated(totals))
        target = self.top / "result.json"
        target.unlink(missing_ok=True)
        code, text, _ = self.call("study", "--native", self.top / "native-study", "--wasm", folder,
                                  "--unblind", "--json", target)
        self.assertEqual(code, 0, text)
        results = json.loads(target.read_text())["results"]
        logged = [json.loads(line) for line in (folder / "study.jsonl").read_text().splitlines()]
        self.assertEqual([{k: v for k, v in d.items() if k != "uninformative"} for d in results["wasm"]["differences"]],
                         logged[-1]["differences"])
        difference = results["wasm"]["differences"][2]
        self.assertEqual((difference["left"], difference["right"]), ("evolved", "random.best"))
        return text, results, difference

    def test_pooled_limits_reach_the_json_and_the_prose(self):
        listed = "- Wasm: evolved − random.best"
        for evolved, others, silent in ((0, 2, True), (102, 102, True), (102, 103, False), (103, 102, False),
                                        (1945, 1946, False), (1946, 1946, True), (2046, 2048, True)):
            with self.subTest(evolved=evolved, others=others):
                text, results, difference = self.study(evolved, others)
                self.assertEqual(difference["uninformative"], silent)
                self.assertEqual(difference["completion"], None if silent else (evolved - others) / 2048)
                self.assertEqual(listed in text, silent)
                # The invented native pilots favour evolution, so a loss here points the other way.
                self.assertEqual("points the other way" in text, not silent and evolved < others)
                self.assertEqual(reproduce.NO_WAY in text, silent and evolved < others)
                self.assertNotIn("observed point estimates", text)
                self.assertIn("Values by seed stay as recorded", results["uninformativeRule"])
                seeds = [a["finishes"] - b["finishes"] for a, b in zip(
                    results["wasm"]["results"]["evolved"], results["wasm"]["results"]["random.best"])]
                self.assertEqual(sum(seeds), evolved - others)

    def test_native_limits_cover_exploratory_contrasts(self):
        text = reproduce.OTHER_WAY
        for low, high, silent in ((102, 102, True), (102, 103, False), (1946, 1946, True), (1945, 1946, False)):
            rates = [low / 2048, high / 2048]
            contrasts = [{"changed": "reference.final", "baseline": b, "main": m, "rates": rates}
                         for b, m in (("random.best", "completion"), ("random.last", "completion"), ("reward.final", "meanHp"))]
            contrasts[0]["verdict"] = "notDetected"
            out = reproduce.mark_uninformative(self.checker, text, {"contrasts": contrasts, "wasm": "no tools"})
            self.assertEqual([c.get("uninformative") for c in contrasts], [silent, silent, None])
            self.assertEqual(out.count("- Native: "), 2 * silent)
            self.assertEqual(reproduce.OTHER_WAY in out, not silent)
            self.assertEqual("only to the observed point estimates" in out, not silent)
            self.assertEqual("The native test detected no difference" in out, not silent)

    def test_format_trials_pass_and_the_strict_checker_still_refuses_them(self):
        for name, check in (("native", self.strict.check_native), ("wasm", self.strict.check_wasm)):
            with self.subTest(name):
                folder = self.top / f"{name}-guard"
                code, text, _ = self.call("guard", f"--{name}", folder)
                self.assertEqual(code, 0, text)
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
    """The archived tests' invented pilots, written as a single-room log."""

    @classmethod
    def setUpClass(cls):
        cls.checker = checker = reproduce.load_checker()
        reproduce.single_rooms(checker)
        cls.made = types.ModuleType("made")
        source = reproduce.archived("test_check_scrolling.py").decode()
        with mock.patch.dict(sys.modules, {"check_scrolling": checker}):
            exec(source.replace("1440", "1200"), cls.made.__dict__)  # Ten seconds of ticks.
        rows = cls.made.native_rows("original", "", reproduce.G3_SEEDS, [])
        named = {(r["row"], r.get("seed"), r.get("champion"), r.get("changed"), r.get("baseline")): r for r in rows}
        cls.rows = []

        def add(row, **changes):
            cls.rows.append({**row, **changes, "protocolVersion": "2.0"})

        add({"row": "protocol", "study": "original", "seeds": reproduce.G3_SEEDS, "population": 16, "generations": 10,
             "evidence": "reproducibility check, native reference results already known", "cavesPerRound": 3,
             "examStyle": "chamber", "examCaves": [c for s in reproduce.G3_SEEDS for c in checker.caves(s, 4, 8)],
             "claims": reproduce.G3_CLAIMS, "exploratory": reproduce.G3_EXPLORATORY, "alpha": 0.05 / 3,
             "test": "two-sided exact sign flip, one paired difference per seed",
             "assumes": "independent seeds, differences symmetric around zero without an effect"})
        for seed in reproduce.G3_SEEDS:
            for row in rows:
                if row.get("seed") == seed and row["row"] == "condition":
                    add(row, engine={k: v for k, v in row["engine"].items() if k != "route"})
                elif row.get("seed") == seed:
                    add({k: v for k, v in row.items() if k != "ends"})
        flights = {c: [named["champion", s, c, None, None]["flights"] for s in reproduce.G3_SEEDS]
                   for c in checker.CHAMPIONS}
        for champion in sorted(flights):
            each = [[dict(zip(f, v)) for v in zip(*f.values())] for f in flights[champion]]
            add({"row": "pooled", "study": "original", "champion": champion, "stats": cls.made.summarise(sum(each, [])),
                 "completionBySeed": [cls.made.summarise(f)["completion"] for f in each]})

        def contrast(changed, baseline, main, role):
            row = named["contrast", None, None, changed, baseline]
            row = {k: v for k, v in row.items() if k not in ("finishesGained", "finishesLost", "finishMs")}
            metrics = {m: {**v, "seedsHigher": len(v["seedsHigher"]), "seedsLower": len(v["seedsLower"])}
                       for m, v in row["metrics"].items()}
            add(row, role=role, metrics=metrics)
            return row["verdict"]

        for claim, contrasts in reproduce.G3_CLAIMS:
            said = {contrast(*names, "required" if i else "primary") for i, names in enumerate(contrasts)}
            add({"row": "claim", "study": "original", "claim": claim,
                 "verdictInThisRun": said.pop() if len(said) == 1 else "notDetected",
                 "holdsOnlyIf": "both runs give the same verdict, higher or lower"})
        for names in reproduce.G3_EXPLORATORY:
            contrast(*names, "exploratory")

    def problems(self, rows, copy="ok", junk=""):
        """Write the folder, then return what the check found."""
        folder = self.top / "g3"
        folder.mkdir(exist_ok=True)
        end = "\ntest result: {}. 1 passed; 0 failed; 0 ignored\n"
        (folder / "revision").write_text(git(self.root, "log", "-1", "--format=%H %T %P") + "\n" + TOOLS)
        for name in ("git-status", "g3.err", "copy.err"):
            (folder / name).write_text("")
        (folder / "g3.log").write_text(f"test {reproduce.G3_TESTS['g3.log']} ... \n"
                                       + "".join(json.dumps(r) + "\n" for r in rows) + junk + "ok\n" + end.format("ok"))
        (folder / "copy.log").write_text(f"test {reproduce.G3_TESTS['copy.log']} ... ok\n" + end.format(copy))
        self.made.seal(folder)
        with mock.patch.multiple(self.checker, NATIVE=self.checker.Commit(*git(
                self.root, "log", "-1", "--format=%H %T %P").split())):
            return self.checker.attempt(lambda p, f, _: reproduce.check_g3(self.checker, p, f), folder, "")[1]

    def bad(self, rows):
        """What the row check alone finds."""
        return self.checker.attempt(lambda p, *_: reproduce.check_g3_rows(self.checker, p, rows), None, "")[1]

    def test_the_command_accepts_a_complete_log_and_hides_outcomes(self):
        self.assertEqual(len(self.rows), 469)
        self.assertEqual(sum(r.get("seed") == 1031 for r in self.rows), 67)
        self.assertEqual(self.problems(self.rows), [])
        real = reproduce.load_checker

        def small():
            checker = real()
            checker.POPULATION = 16
            return checker

        self.patch(load_checker=small)
        code, text, _ = self.call("g3", self.top / "g3", "--json", self.top / "g3.json")
        self.assertEqual(code, 0, text)
        record = json.loads((self.top / "g3.json").read_text())
        self.assertEqual((record["kind"], record["passed"], record["results"]), ("reproduction", True, None))
        self.assertIn("Every row was checked", text)
        self.assertIn("nothing about the original private log", text)
        (self.top / "g3/copy.err").write_text("changed later\n")
        self.assertEqual(self.call("g3", self.top / "g3")[0], 1)
        self.assertTrue(self.problems(self.rows[:-1]))
        code, text, _ = self.call("g3", self.top / "g3")
        self.assertEqual(code, 1)
        self.assertIn("Verification failed. The check may have stopped early.", text)
        self.assertNotIn("Every row was checked", text)

    def test_missing_moved_repeated_or_swapped_rows_are_found(self):
        rows = self.rows
        block = {s: [r for r in rows if r.get("seed") == s] for s in reproduce.G3_SEEDS}
        order = [2027, 1031, *reproduce.G3_SEEDS[2:]]
        tail = [r for r in rows[1:] if "seed" not in r]

        def swap(i, j):
            changed = [*rows]
            changed[i], changed[j] = rows[j], rows[i]
            return changed

        at = {kind: next(i for i, r in enumerate(rows) if r["row"] == kind and r.get("seed") != 1031)
              for kind in ("condition", "generation", "divergence", "champion", "pooled", "contrast")}
        for name, changed in {
            "no rows": [], "cut off": rows[:-1], "one row added": [*rows, rows[-1]],
            "reversed": [rows[0], *rows[:0:-1]],
            "seed replaced": [{**r, "seed": 3041} if r.get("seed") == 2027 else r for r in rows],
            "seeds exchanged": [rows[0], *(r for s in order for r in block[s]), *tail],
            "one seed repeated": [rows[0], *(r for s in [1031, 3041, *reproduce.G3_SEEDS[2:]] for r in block[s]), *tail],
            "one row repeated over the next": [*rows[:3], rows[2], *rows[4:]],
            **{f"two {kind} rows exchanged": swap(i, i + (12 if kind in ("condition", "divergence") else 1))
               for kind, i in at.items()},
        }.items():
            with self.subTest(name):
                self.assertNotEqual(changed, rows)
                self.assertTrue(self.bad(changed))
        self.assertTrue(self.problems(rows, copy="FAILED"))
        self.assertTrue(self.problems(rows, junk='hidden {"row":"claim"}\n'))

    def test_a_row_with_another_identity_or_value_is_found(self):
        def other(value):
            if isinstance(value, bool):
                return not value
            if isinstance(value, (int, float)):
                return value + 1
            if isinstance(value, str):
                return "0" * 16 if self.checker.HEX16.fullmatch(value) else value + "x"
            return value[:-1] if isinstance(value, list) else 1 if value is None else {}

        def at(kind, **want):  # Past seed 1031, which the copy test already covers.
            return next(i for i, r in enumerate(self.rows) if r["row"] == kind and r.get("seed") != 1031
                        and all(r.get(k) == v for k, v in want.items()))

        paths = [(0, k) for k in self.rows[0] if k != "row"]
        condition, second = at("condition", condition="style"), at("generation", condition="random", round=2)
        paths += [(condition, k) for k in ("inherit", "weights", "originalWeights", "study")]
        paths += [(condition, "engine", k) for k in self.rows[condition]["engine"]]
        paths += [(second, k) for k in self.rows[second] if k not in ("row", "validation")]
        paths += [(second, "flights", k) for k in self.rows[second]["flights"]]
        paths += [(second, "winner", "pilot"), (at("generation", round=10), "validation", "seeds")]
        for kind in ("divergence", "randomSearch", "champion", "pooled", "contrast", "claim"):
            paths += [(at(kind), k) for k in self.rows[at(kind)] if k != "row"]
        for index, *path in paths:
            with self.subTest(row=self.rows[index]["row"], path=path):
                rows = [*self.rows]
                target = rows[index] = copy.deepcopy(rows[index])
                for key in path[:-1]:
                    target = target[key]
                target[path[-1]] = other(target[path[-1]])
                self.assertTrue(self.bad(rows))
        routed = copy.deepcopy(self.rows)
        routed[condition]["engine"]["route"] = {"version": 4, "seed": routed[condition]["seed"], "screens": 2}
        self.assertTrue(self.bad(routed))
        self.assertEqual(self.bad(self.rows), [])


class Guide(Checkout):
    """Run the README's own commands with fake cargo, node, time and python3."""

    def blocks(self):
        guide = (HERE / "README.md").read_text()
        found = re.findall(r"^```bash\n(.*?)^```$", guide.split("\n## Run it\n")[1], re.S | re.M)
        self.assertEqual(len(found), 7)
        return found

    def fake(self, name, body):
        tools = self.top / "bin"
        tools.mkdir(exist_ok=True)
        (tools / name).write_text(f"#!/usr/bin/env bash\nset -euo pipefail\n{body}\n")
        (tools / name).chmod(0o755)

    def shell(self, script, **env):
        """Run documented commands from the stand-in root, with the fakes first in PATH."""
        (self.top / "tmp").mkdir(exist_ok=True)
        base = {k: v for k, v in ENV.items() if not k.startswith(("CARGO", "RUST"))}
        return subprocess.run(["bash"], input=script, text=True, cwd=self.root, capture_output=True, env={
            **base, "PATH": f"{self.top / 'bin'}:{ENV['PATH']}", "CALLS": str(self.top / "calls"),
            "TMPDIR": str(self.top / "tmp"), **env})

    def fake_all(self, rust=reproduce.RUST):
        self.fake("rustc", f'[[ $1 == --version ]] && echo "rustc {rust} (invented)" || printf "rustc {rust} (invented)\\nrelease: {rust}\\n"')
        self.fake("cargo", f"""if [[ $1 == -V || $1 == --version ]]; then echo "cargo {rust} (invented)"; exit; fi
echo "cargo ${{RUSTUP_TOOLCHAIN-}} ${{STUDY_REVISION-}} ${{EXAM_CAVES-}} ${{SEALED_LOG-}} $*" >> "$CALLS"
if [[ $1 == build ]]; then
  while [[ $1 != --target-dir ]]; do shift; done
  mkdir -p "$2/wasm32-unknown-unknown/release"; echo module > "$2/wasm32-unknown-unknown/release/dd_web.wasm"
fi
echo stand-in""")
        self.fake("wasm-bindgen", """if [[ $1 == --version ]]; then echo "wasm-bindgen 0.2.100"; exit; fi
while [[ $1 != --out-dir ]]; do shift; done
for file in dd_web.js dd_web.d.ts dd_web_bg.wasm dd_web_bg.wasm.d.ts; do echo "invented $file" > "$2/$file"; done""")
        self.fake("node", 'if [[ $1 == --version ]]; then echo v24.0.0; else echo "node $*" >> "$CALLS"; echo "{}"; fi')
        self.fake("python3", 'echo "python3 $*" >> "$CALLS"')
        self.fake("time", '[[ $1 == -v && $2 == -o ]]; printf "\\tExit status: 0\\n" > "$3"; shift 3; "$@"')

    def test_documented_commands_write_the_files_the_checker_reads(self):
        blocks = self.blocks()
        self.fake_all()
        # The release build has its own test below.
        script = "\n".join(b for b in blocks if not b.startswith("release="))
        done = self.shell(script.replace("/usr/bin/time", str(self.top / "bin/time")))
        self.assertEqual(done.returncode, 0, done.stderr)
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
        for folder in ("trial", "g3", "native"):
            lines = reproduce.recorded_tools(folder, out / folder)
            self.assertTrue(any(line.startswith("glibc ") for line in lines))
        self.assertEqual(reproduce.recorded_tools("wasm", out / "wasm-study"), ["v24.0.0"])
        hashed = (out / "wasm-study/revision").read_text().splitlines()[2:]
        self.assertEqual({line.split("/")[-1] for line in hashed}, checker.WASM_FILES.keys())

        log = (self.top / "calls").read_text().splitlines()
        self.assertEqual(sum(line.startswith("cargo") and " fetch " in line for line in log), 1)
        flown = [line for line in log if line.startswith("cargo") and "--exact" in line]
        tests = [re.search(r"--lib (\S+) -- --ignored --exact", line)[1] for line in flown]
        self.assertEqual(tests, [checker.native_run("guard").test, *reproduce.G3_TESTS.values(),
                                 checker.native_run("study").test])
        self.assertTrue(all(line.split()[1:3] == [reproduce.RUST, who["commit"]] for line in flown))
        self.assertIn(f" {out}/g3/g3.log test", flown[2])
        self.assertIn(f"{self.root}/tools/experiment/sealed/exam-caves.tsv", flown[3])
        self.assertEqual([line.split()[-1] for line in log if line.startswith("node")], ["--smoke", "--study"])
        # Every wrapper call in the guide must be valid usage.
        for line in log:
            if line.startswith("python3 -B tools/experiment/reproduce.py "):
                with mock.patch("sys.argv", line.split()[2:]):
                    reproduce.options()
        self.assertEqual(sum("reproduce.py" in line for line in log), 5)

    def test_setup_stops_on_another_compiler_and_fetches_nothing_offline(self):
        setup = self.blocks()[0]
        self.fake_all(rust="1.86.0")
        done = self.shell(setup + "echo reached\n")
        self.assertNotEqual(done.returncode, 0)
        self.assertIn("Rust 1.85.0", done.stderr)
        self.assertNotIn("reached", done.stdout)
        self.fake_all()
        (self.top / "calls").unlink(missing_ok=True)
        done = self.shell(setup, CARGO_NET_OFFLINE="true", RUSTUP_TOOLCHAIN="stable")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertNotIn("fetch", (self.top / "calls").read_text())

    def test_the_copied_release_build_can_be_rebuilt_in_place(self):
        """Run the documented release step and the project's own build.sh with invented tools."""
        shutil.copy(HERE.parents[1] / "engine/web/build.sh", self.root / "engine/web/build.sh")
        for path in ("engine/experiment/Cargo.toml", "engine/web/Cargo.lock", "engine/web/Cargo.toml"):
            (self.root / path).write_text("")
        commit(self.root)
        self.fake_all()
        setup, step = self.blocks()[0], next(b for b in self.blocks() if b.startswith("release="))
        release = reproduce.load_checker().RELEASE
        head = git(self.root, "log", "-1", "--format=%H %T").split()
        for old, new in ((re.search(r"release=(\w{40})", step)[1], head[0]), (release["tree"], head[1]),
                         (release["wasm"], hashlib.sha256(b"invented dd_web_bg.wasm\n").hexdigest()),
                         (release["glue"], hashlib.sha256(b"invented dd_web.js\n").hexdigest())):
            self.assertIn(old, step)
            step = step.replace(old, new)
        done = self.shell(setup + step)
        self.assertEqual(done.returncode, 0, done.stderr)
        generated = self.root / "frontend/generated"
        self.assertEqual({f.name for f in generated.iterdir()}, {
            ".dd-web.sha256", "dd_web.js", "dd_web.d.ts", "dd_web_bg.wasm", "dd_web_bg.wasm.d.ts"})
        self.assertEqual(git(self.root, "status", "--porcelain"), "")
        again = self.shell("bash engine/web/build.sh")
        self.assertEqual(again.returncode, 0, again.stderr)
        # The step never merges with an earlier build, and stops on a wrong hash.
        self.assertNotEqual(self.shell(setup + step).returncode, 0)
        shutil.rmtree(generated)
        wrong = step.replace(hashlib.sha256(b"invented dd_web.js\n").hexdigest(), "0" * 64)
        self.assertNotEqual(self.shell(setup + wrong).returncode, 0)
        self.assertFalse(generated.exists())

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
        for name in (checker.NATIVE.commit, checker.WASM.commit, checker.SCRIPT_BASE):
            self.assertIn(f"`{name[:7]}`", guide)

    def test_the_guide_explains_every_label_that_calls_a_rerun_new(self):
        guide = " ".join((HERE / "README.md").read_text().split())
        checker = reproduce.load_checker()
        sources = HERE.parents[1] / "engine/experiment"
        for label, file in ((checker.native_run("study").evidence, "src/tests/two_screens.rs"),
                            ("fresh seeds and caves", "src/tests/attribution.rs"),
                            ("Only the replication uses fresh seeds", "README.md")):
            self.assertIn(label, (sources / file).read_text())
            self.assertIn(label, guide)

    def test_release_hashes_match_the_checker(self):
        guide = (HERE / "README.md").read_text()
        release = reproduce.load_checker().RELEASE
        for key in ("tree", "wasm", "glue"):
            self.assertIn(release[key], guide)


if __name__ == "__main__":
    unittest.main()
