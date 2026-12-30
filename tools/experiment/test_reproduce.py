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


NODE = "v24.19.0"  # The version that CI uses and that ran the study.
# Every heading of the guide that has bash commands, in reading order, and how many blocks it has.
STEPS = {"Choose the commit": 1, "Run it": 1, "Short native check": 1, "Fresh single-room log": 1,
         "Other three G3 runs": 1, "Native study": 1, "Release Wasm": 2, "Check and report": 1,
         "Compare the six logs": 1}
CARGO_FLAGS = ["--release", "--locked", "--offline", "--jobs 1"]
PROGRAM_FLAGS = ["--ignored", "--exact", "--nocapture", "--test-threads=1"]


def flight_args(args):
    """The arguments for Cargo and, after the separator, for the test program. Order within each is free."""
    return [sorted(re.findall(r"--(?:manifest-path|jobs|lib) \S+|\S+", side)) for side in args.partition(" -- ")[::2]]


def rerun_called_fresh(text):
    """Sentences that call study seeds new without saying that this was true of the original run only."""
    sentences = re.split(r"(?<=[.!?])\s+", " ".join(text.split()))
    fresh = r"\b(?:fresh|new)\b[\w ,]{0,20}\bseeds\b|\bseeds\b[\w ,]{0,30}\b(?:fresh|new)\b"
    return [x for x in sentences if re.search(fresh, x, re.I)
            and not re.search(r"\bfirst ran\b|\boriginal runs?\b|\bonly to that recording\b", x)]


class Guide(Checkout):
    """Run the README's own commands with fake cargo, node, time and python3."""

    @classmethod
    def setUpClass(cls):
        cls.guide = (HERE / "README.md").read_text()
        engine = (HERE.parents[1] / "engine/experiment/README.md").read_text()
        cls.single_rooms = engine.split("\n### Optional native studies, protocol 2\n")[1].split("\n## ")[0]
        # Each log of the engine guide, with its test and its Cargo arguments.
        cls.engine_runs = {log: (test, args) for args, test, log in re.findall(
            r'^cargo (test .*--lib (\S+) -- .*?) > "\$out/([\w-]+)\.log"$', cls.single_rooms, re.M)}
        cls.published = {name: (int(rows.replace(",", "")), digest) for name, rows, digest in re.findall(
            r"^\| `([^`]+)` \| ([\d,]+) \| `([0-9a-f]{64})` \|$", cls.guide, re.M)}

    def steps(self):
        """The bash blocks under each heading."""
        found, title = {}, None
        parts = r"^#{2,3} ([^\n]+)$|^```(\w*)\n(.*?)^```$"
        for heading, language, code in re.findall(parts, self.guide, re.S | re.M):
            title = heading or title
            if language == "bash":
                found.setdefault(title, []).append(code)
        # A new, moved or renamed step must be covered here before it can ship.
        self.assertEqual([(t, len(blocks)) for t, blocks in found.items()], [*STEPS.items()])
        return found

    def fake(self, name, body):
        tools = self.top / "bin"
        tools.mkdir(exist_ok=True)
        (tools / name).write_text(f"#!/usr/bin/env bash\nset -euo pipefail\n{body}\n")
        (tools / name).chmod(0o755)

    def shell(self, script, **env):
        """Run documented commands from the stand-in root, with the fakes first in PATH."""
        (self.top / "tmp").mkdir(exist_ok=True)
        base = {k: v for k, v in ENV.items() if not k.startswith(("CARGO", "RUST", "FAKE_"))}
        return subprocess.run(["bash"], input=script, text=True, cwd=self.root, capture_output=True, env={
            **base, "PATH": f"{self.top / 'bin'}:{ENV['PATH']}", "CALLS": str(self.top / "calls"),
            "TMPDIR": str(self.top / "tmp"), **env})

    def fake_all(self):
        """Invented tools. FAKE_ variables choose their versions and failures. Calls go to one file."""
        self.fake("rustc", f"""version=${{FAKE_RUSTC-{reproduce.RUST}}}
echo "rustc $version (invented)"
[[ $1 == --version ]] || echo "release: $version" """)
        self.fake("cargo", f"""if [[ $1 == --version ]]; then echo "cargo ${{FAKE_CARGO-{reproduce.RUST}}} (invented)"; exit; fi
printf 'cargo\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "${{RUSTUP_TOOLCHAIN-}}" "${{STUDY_REVISION-}}" "${{EXAM_CAVES-}}" \\
  "${{SEALED_LOG-}}" "$*" >> "$CALLS"
if [[ $1 == build ]]; then
  while [[ $1 != --target-dir ]]; do shift; done
  mkdir -p "$2/wasm32-unknown-unknown/release"
  echo module > "$2/wasm32-unknown-unknown/release/dd_web.wasm"
elif [[ $1 == test ]]; then
  while [[ $1 != --lib ]]; do shift; done
  case ${{FAKE_TEST-}} in
    "$2 fails") echo "test $2 ... FAILED"; echo "test result: FAILED. 0 passed; 1 failed; 0 ignored"; exit 101 ;;
    "$2 is missing") echo "running 0 tests"; echo "test result: ok. 0 passed; 0 failed; 0 ignored" ;;
    *) echo "{{\\"row\\":\\"invented\\",\\"test\\":\\"$2\\"}}"; echo "test $2 ... ok"
       echo "test result: ok. 1 passed; 0 failed; 0 ignored" ;;
  esac
fi""")
        self.fake("wasm-bindgen", """if [[ $1 == --version ]]; then echo "wasm-bindgen ${FAKE_BINDGEN-0.2.100}"; exit; fi
while [[ $1 != --out-dir ]]; do shift; done
for file in dd_web.js dd_web.d.ts dd_web_bg.wasm dd_web_bg.wasm.d.ts; do echo "invented $file" > "$2/$file"; done""")
        # An old Node exits with 0 and prints nothing, because it leaves import.meta.main undefined.
        self.fake("node", f"""if [[ $1 == --version ]]; then echo "${{FAKE_NODE-{NODE}}}"; exit; fi
printf 'node\\t%s\\n' "$*" >> "$CALLS"
[[ ${{FAKE_SILENT-}} == "$2" ]] || echo '{{"type":"invented"}}'
[[ ${{FAKE_CRASH-}} != "$2" ]]""")
        # Inline scripts run for real. Calls to the wrapper are recorded, and FAKE_REFUSED fails one.
        self.fake("python3", f"""if [[ $2 == - ]]; then exec "{sys.executable}" "$@"; fi
printf 'python3\\t%s\\n' "$*" >> "$CALLS"
[[ -z ${{FAKE_REFUSED-}} || "$*" != *"$FAKE_REFUSED"* ]]""")
        self.fake("time", '[[ $1 == -v && $2 == -o ]]; printf "\\tExit status: 0\\n" > "$3"; shift 3; "$@"')

    def calls(self):
        file = self.top / "calls"
        return [line.split("\t") for line in file.read_text().splitlines()] if file.exists() else []

    def timed(self, script):
        """Use the fake for the one tool that the guide calls by its full path."""
        self.assertIn("/usr/bin/time -v -o ", script)
        return script.replace("/usr/bin/time", str(self.top / "bin/time"))

    def stops(self, script, message="", **env):
        """The commands end with an error before the next line. Returns the folder and the calls."""
        (self.top / "calls").unlink(missing_ok=True)
        done = self.shell(script + "\necho reached\n", **env)
        self.assertNotEqual(done.returncode, 0, env)
        self.assertNotIn("reached", done.stdout.splitlines(), env)
        self.assertIn(message, done.stderr)
        return Path(done.stdout.split("\n")[0]), self.calls()

    def release_build(self):
        """The documented release build, set to a stand-in commit with the project's own build.sh."""
        shutil.copy(HERE.parents[1] / "engine/web/build.sh", self.root / "engine/web/build.sh")
        for path in ("engine/experiment/Cargo.toml", "engine/web/Cargo.lock", "engine/web/Cargo.toml"):
            (self.root / path).write_text("")
        commit(self.root)
        self.patch(PINS={p: git(self.root, "rev-parse", f"HEAD:{p}") for p in reproduce.PINS})
        step, release = self.steps()["Release Wasm"][0], reproduce.load_checker().RELEASE
        head = git(self.root, "log", "-1", "--format=%H %T").split()
        for old, new in ((re.search(r"^release=(\w{40})$", step, re.M)[1], head[0]), (release["tree"], head[1]),
                         (release["wasm"], hashlib.sha256(b"invented dd_web_bg.wasm\n").hexdigest()),
                         (release["glue"], hashlib.sha256(b"invented dd_web.js\n").hexdigest())):
            self.assertIn(old, step)
            step = step.replace(old, new)
        return step

    def test_the_full_route_runs_all_nine_blocks_in_one_shell(self):
        printed, _ = self.walk(["Run it", "Short native check", "Fresh single-room log", "Other three G3 runs",
                                "Native study", "Release Wasm", "Check and report", "Compare the six logs"], 9)
        # The comparison reads the six new logs. Invented rows must not look like the published ones.
        compared = [line.split() for line in printed[-6:]]
        self.assertEqual([name for name, _, _ in compared], [*self.published])
        self.assertEqual({rows for _, rows, _ in compared}, {"1"})
        self.assertFalse({digest for *_, digest in compared} & {digest for _, digest in self.published.values()})

    def test_the_default_route_works_without_the_other_single_rooms(self):
        _, out = self.walk(["Run it", "Short native check", "Fresh single-room log", "Native study", "Release Wasm",
                            "Check and report"], 7)
        # The comparison needs all six logs, so on this route it stops at the first one that is missing.
        [compare] = self.steps()["Compare the six logs"]
        done = self.shell(f'set -euo pipefail\nout="{out}"\n{compare}\necho reached\n')
        self.assertNotEqual(done.returncode, 0)
        self.assertEqual([line.split()[0] for line in done.stdout.splitlines()], ["g3/g3.log"])
        self.assertRegex(done.stderr, "FileNotFoundError.*attribution-replication")

    def walk(self, titles, count):
        """Run these steps in one shell and check every file, flight test and wrapper call they make."""
        steps = self.steps()
        self.fake_all()
        steps["Release Wasm"][0] = self.release_build()
        # Choosing the commit has its own test with the real wrapper.
        blocks = [block for title in titles for block in steps[title]]
        self.assertEqual(len(blocks), count)
        self.assertEqual(titles, [title for title in steps if title in titles])
        done = self.shell(self.timed("\n".join(blocks)))
        self.assertEqual(done.returncode, 0, done.stderr)
        printed = done.stdout.splitlines()
        out = Path(printed[0])
        self.assertEqual(out.parent, self.top / "tmp")
        checker = reproduce.load_checker()
        who = reproduce.identity()
        reproduce.bind(checker, who)

        # Every folder has the files, revision and checksums that the checker reads.
        others = {log: test for log, (test, _) in self.engine_runs.items()
                  if log != "attribution-original" and "Other three G3 runs" in titles}
        self.assertEqual({f.name for f in out.iterdir() if f.is_dir()},
                         {"trial", "g3", "native", "release", "wasm-smoke", "wasm-study", *others})
        problems = checker.Problems()
        for folder, files in {
            "native": ("study.log", "study.err"), "g3": ("g3.err", "copy.err", *reproduce.G3_TESTS),
            **{log: (f"{log}.log", f"{log}.err") for log in others},
            "wasm-study": ("study.jsonl", "study.err", "study.time"), "wasm-smoke": ("smoke.jsonl", "smoke.time"),
        }.items():
            checker.check_revision(problems, out / folder, checker.NATIVE, "stand-in")
            checker.check_sums(problems, out / folder, ("revision", "git-status", *files))
            self.assertEqual((out / folder / "git-status").read_text(), "")
        self.assertEqual(problems.found, [])
        # The guide doesn't seal the trial, but its guard reads this file as well as the log.
        trial = checker.native_run("guard")
        self.assertTrue((out / f"trial/{trial.log}.err").is_file(), f"{trial.log}.err not supplied")
        for folder in ("trial", "g3", "native", *others):
            lines = reproduce.recorded_tools(folder, out / folder)
            self.assertTrue(any(line.startswith("glibc ") for line in lines))
        for folder in ("wasm-smoke", "wasm-study"):
            self.assertEqual(reproduce.recorded_tools("wasm", out / folder), [NODE])
            hashed = (out / folder / "revision").read_text().splitlines()[2:]
            self.assertEqual({line.split("/")[-1] for line in hashed}, checker.WASM_FILES.keys())

        # Every flight test runs once, in order, with these flags and inputs, and fills its own log.
        calls = self.calls()
        flights = [c for c in calls if c[0] == "cargo" and c[5].startswith("test ")]
        named = [re.search(r"--lib (\S+) ", c[5])[1] for c in flights]
        logs = {trial.test: f"trial/{trial.log}.log",
                **{test: f"g3/{log}" for log, test in reproduce.G3_TESTS.items()},
                **{test: f"{log}/{log}.log" for log, test in others.items()},
                checker.native_run("study").test: "native/study.log"}
        self.assertEqual(named, [*logs])
        for name, (_, toolchain, revision, caves, sealed, args) in zip(named, flights):
            with self.subTest(test=name):
                self.assertEqual((toolchain, revision), (reproduce.RUST, who["commit"]))
                self.assertEqual(flight_args(args), [
                    sorted(["test", "--manifest-path engine/experiment/Cargo.toml", f"--lib {name}", *CARGO_FLAGS]),
                    sorted(PROGRAM_FLAGS)])
                self.assertIn(f"test {name} ... ok", (out / logs[name]).read_text().splitlines())
                self.assertEqual(caves, f"{self.root}/{reproduce.TOOLS}/sealed/exam-caves.tsv"
                                 if name == checker.native_run("study").test else "")
                self.assertEqual(sealed, f"{out}/g3/g3.log" if name == reproduce.G3_TESTS["copy.log"] else "")
        fetched = [c[5] for c in calls if c[0] == "cargo" and c[5].startswith("fetch ")]
        self.assertEqual([args.split(" --manifest-path ")[1] for args in fetched], [
            "engine/experiment/Cargo.toml", "engine/web/Cargo.toml --target wasm32-unknown-unknown"])

        # The wrapper is called with valid arguments, and each guard comes before the run it protects.
        wrapper = f"python3\t-B {reproduce.TOOLS}/reproduce.py "
        order = ["\t".join(c).replace(wrapper, "wrapper ") for c in calls if c[0] != "cargo"]
        runner = "node\tfrontend/verification/parity/frozen.mjs"
        self.assertEqual(order, [
            "wrapper identity", f"wrapper guard --native {out}/trial", f"wrapper g3 {out}/g3 --json {out}/g3.json",
            f"{runner} --smoke", f"wrapper guard --wasm {out}/wasm-smoke", f"{runner} --study",
            f"wrapper study --native {out}/native --wasm {out}/wasm-study --unblind --json {out}/reproduction.json"])
        for line in order:
            if line.startswith("wrapper "):
                with mock.patch("sys.argv", ["reproduce.py", *line.split()[1:]]):
                    reproduce.options()
        self.assertTrue((out / "reproduction.md").is_file())
        return printed, out

    def test_the_commit_step_returns_to_the_study_after_the_branch_moves_on(self):
        """Run the real wrapper on a local stand-in for origin, with the pins of the stand-in code."""
        wrapper = self.root / reproduce.TOOLS / "reproduce.py"
        text = wrapper.read_text()
        for path, pin in reproduce.PINS.items():
            text, changed = re.subn(rf'("{re.escape(path)}": )"\w{{40}}"', rf'\g<1>"{pin}"', text)
            self.assertEqual(changed, 1)
        wrapper.write_text(text)
        commit(self.root)
        study = git(self.root, "rev-parse", "HEAD")
        (self.root / "engine/experiment/README.md").write_text("later wording\n")
        commit(self.root)
        later = git(self.root, "rev-parse", "HEAD")
        (self.root / "docs.md").write_text("later page\n")
        commit(self.root)
        tip = git(self.root, "rev-parse", "HEAD")
        git(self.root, "init", "-q", "--bare", self.top / "origin.git")
        git(self.root, "remote", "add", "origin", self.top / "origin.git")
        git(self.root, "push", "-q", "origin", "HEAD:refs/heads/develop")
        git(self.root, "checkout", "-q", "--detach", study)
        git(self.root, "commit", "-q", "--allow-empty", "-m", "unmerged")
        unmerged = git(self.root, "rev-parse", "HEAD")

        [block] = self.steps()["Choose the commit"]
        [named] = re.findall(r"^study=(\w{40})$", block, re.M)
        choose = lambda commit_id: block.replace(named, commit_id)
        head = lambda: git(self.root, "rev-parse", "HEAD")
        done = self.shell(choose(study))
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(head(), study)
        self.assertIn(f"- Commit: `{study}`", done.stdout)
        self.assertIn(reproduce.NOTICE, done.stdout)
        find = f"python3 -B {reproduce.TOOLS}/reproduce.py find"
        self.assertIn(find, self.guide)
        self.assertEqual(self.shell(find).stdout, study + "\n")

        # An unmerged commit, or one with other engine files, stops the step before it is checked out.
        for wrong in (unmerged, later):
            with self.subTest(commit=wrong):
                self.stops(choose(wrong))
                self.assertEqual(head(), tip)
        self.stops(f"set -e\npython3 -B {reproduce.TOOLS}/reproduce.py identity",
                   "engine/experiment is not the version that ran the study")
        (self.root / "notes.txt").write_text("left over\n")
        self.stops(choose(study), "Refused: ")

    def test_the_study_commit_is_the_same_in_every_guide(self):
        [named] = re.findall(r"^study=(\w{40})$", self.steps()["Choose the commit"][0], re.M)
        for page in ("README.md", "build.md", "results.md"):
            self.assertIn(named, (HERE.parents[1] / "docs/training" / page).read_text(), page)

    def test_setup_stops_on_another_compiler_and_fetches_nothing_offline(self):
        [setup] = self.steps()["Run it"]
        self.fake_all()
        for wrong in ({"FAKE_RUSTC": "1.86.0"}, {"FAKE_CARGO": "1.86.0"}, {"FAKE_RUSTC": "1.85.01"},
                      {"FAKE_RUSTC": "1.84.1", "FAKE_CARGO": "1.84.1"}):
            with self.subTest(**wrong):
                _, calls = self.stops(setup, f"Rust {reproduce.RUST}", **wrong)
                self.assertEqual(calls, [])
        _, calls = self.stops(setup, FAKE_REFUSED="identity")
        self.assertFalse([c for c in calls if c[0] == "cargo"])
        done = self.shell(setup, CARGO_NET_OFFLINE="true", RUSTUP_TOOLCHAIN="stable")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertFalse([c for c in self.calls() if c[0] == "cargo"])

    def test_a_refused_check_stops_the_next_run(self):
        steps = self.steps()
        self.fake_all()
        [setup], [trial], [room] = (steps[t] for t in ("Run it", "Short native check", "Fresh single-room log"))
        _, calls = self.stops(setup + trial + room, FAKE_REFUSED="guard --native")
        self.assertEqual(sum(c[0] == "cargo" and c[5].startswith("test ") for c in calls), 1)
        self.stops(setup + room, FAKE_REFUSED=" g3 ")
        for test in reproduce.G3_TESTS.values():
            self.stops(setup + room, FAKE_TEST=f"{test} fails")
        out, calls = self.stops(self.timed(setup + steps["Release Wasm"][1]), FAKE_REFUSED="guard --wasm")
        self.assertEqual([c[1].split()[-1] for c in calls if c[0] == "node"], ["--smoke"])
        self.assertFalse((out / "wasm-study").exists())

    def test_the_other_single_rooms_match_the_engine_guide_and_stop_unless_one_test_passed(self):
        steps = self.steps()
        [setup], [others] = steps["Run it"], steps["Other three G3 runs"]
        self.assertEqual([*self.engine_runs], ["attribution-original", "attribution-replication",
                                               "feedforward-original", "feedforward-replication"])
        self.assertEqual(self.engine_runs["attribution-original"][0], reproduce.G3_TESTS["g3.log"])
        documented = dict(re.findall(r"^single_room (\S+) (\S+)$", others, re.M))
        self.assertEqual(documented, {log: test for log, (test, _) in self.engine_runs.items()
                                      if log != "attribution-original"})
        source = HERE.parents[1] / "engine/experiment/src"
        for test, args in self.engine_runs.values():
            self.assertEqual(flight_args(args), [sorted(["test", f"--lib {test}", *CARGO_FLAGS]), sorted(PROGRAM_FLAGS)])
            # Cargo passes when a name matches nothing, so each one must be an ignored test in the code.
            file = source.joinpath(*test.split("::")[:-1]).with_suffix(".rs")
            self.assertRegex(file.read_text(), rf'#\[test\]\n#\[ignore[^\n]*\]\nfn {test.split("::")[-1]}\(\)')

        self.fake_all()
        ran = [*documented.items()]
        for position, (log, test) in enumerate(ran):
            for failure in ("fails", "is missing"):
                with self.subTest(test=test, failure=failure):
                    out, calls = self.stops(setup + others, FAKE_TEST=f"{test} {failure}")
                    flown = [re.search(r"--lib (\S+) ", c[5])[1] for c in calls
                             if c[0] == "cargo" and c[5].startswith("test ")]
                    self.assertEqual(flown, [name for _, name in ran[:position + 1]])
                    # The log of the failed attempt stays.
                    self.assertIn("test result: ", (out / log / f"{log}.log").read_text())

    def test_the_wasm_step_needs_the_tested_node_and_a_log_that_is_not_empty(self):
        steps = self.steps()
        self.fake_all()
        script = self.timed(steps["Run it"][0] + steps["Release Wasm"][1])
        workflow = (HERE.parents[1] / ".github/workflows/game-checks.yml").read_text()
        self.assertIn(f"node-version: '{NODE[1:]}'", workflow)
        self.assertIn(f"Node {NODE[1:]}", self.guide)
        for version in ("v18.20.6", "v24.0.0", "v24.19.1", "v25.0.0", ""):
            with self.subTest(node=version):
                out, calls = self.stops(script, FAKE_NODE=version)
                self.assertFalse([c for c in calls if c[0] == "node"])
                self.assertEqual([*out.iterdir()], [])
        for failure in ("FAKE_SILENT", "FAKE_CRASH"):
            for position, mode in enumerate(("smoke", "study")):
                with self.subTest(failure=failure, mode=mode):
                    out, calls = self.stops(script, **{failure: f"--{mode}"})
                    self.assertEqual([c[1].split()[-1] for c in calls if c[0] == "node"],
                                     ["--smoke", "--study"][:position + 1])
                    # A failed run is never sealed.
                    self.assertTrue((out / f"wasm-{mode}/{mode}.jsonl").is_file())
                    self.assertFalse((out / f"wasm-{mode}/SHA256SUMS").exists())

    def test_the_copied_release_build_can_be_rebuilt_in_place(self):
        """Run the documented release step and the project's own build.sh with invented tools."""
        self.fake_all()
        [setup], step = self.steps()["Run it"], self.release_build()
        generated = self.root / "frontend/generated"
        self.stops(setup + step, "Expected wasm-bindgen 0.2.100", FAKE_BINDGEN="0.2.101")
        self.assertFalse(generated.exists())
        done = self.shell(setup + step)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual({f.name for f in generated.iterdir()}, {
            ".dd-web.sha256", "dd_web.js", "dd_web.d.ts", "dd_web_bg.wasm", "dd_web_bg.wasm.d.ts"})
        self.assertEqual(git(self.root, "status", "--porcelain"), "")
        again = self.shell("bash engine/web/build.sh")
        self.assertEqual(again.returncode, 0, again.stderr)
        # The step never merges with an earlier build, and stops on a wrong hash.
        self.stops(setup + step)
        shutil.rmtree(generated)
        for file in ("dd_web.js", "dd_web_bg.wasm"):
            wrong = step.replace(hashlib.sha256(f"invented {file}\n".encode()).hexdigest(), "0" * 64)
            self.assertNotEqual(wrong, step)
            self.stops(setup + wrong)
            self.assertFalse(generated.exists())

    # Invented logs. The digests come from sha256sum on rows that were normalised by hand:
    # G3 rows byte for byte, native rows without the top `revision`, Wasm rows without the top `elapsedMs`.
    LOGS = {
        "g3/g3.log": (
            'test x ... \n{"row": "b", "revision": "keep",  "elapsedMs": [1]}\n{"row":"a","n":1.0}\nok\n'
            ' {"row":"indented"}\n',
            2, "071b60933e493374f2dcbbc5b78a598af690082332bc318876c4f458c46bc717"),
        "attribution-replication/attribution-replication.log": (
            '{"b":1}\n{"a":2}\n', 2, "1c490ab75fded79ad0fcd019a2f9f98878d6b9c607911091fdddf52fa9b7cfce"),
        "feedforward-original/feedforward-original.log": (  # The same rows in the other order.
            '{"a":2}\n{"b":1}\n', 2, "a0dd48ac9ebd26db637e0ee8b155e1c7774b3b0527413234015c75eaf72c9730"),
        "feedforward-replication/feedforward-replication.log": (  # The SHA-256 of nothing.
            "running 0 tests\n", 0, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"),
        "native/study.log": (
            'running\n{"study": "n", "revision": "0123", "row": "protocol", "nested": {"revision": "keep"}}\n'
            '{"row": "champion", "flights": {"ms": [120, 5000]}, "elapsedMs": [7], "progress": 0.5}\n',
            2, "77a114955e04bf3003f45cde45a59867688bb93adae47c6afcbaf224cdf32d29"),
        "wasm-study/study.jsonl": (
            '{"type": "training", "elapsedMs": [1.5, 2.25], "revision": "keep", '
            '"original": {"elapsedMs": 4, "ms": 120}}\n'
            '{"type": "complete"}', 2, "97327484069166173f58434aaae8aa398d0985684fc31b9b2077018bcc79e280"),
    }

    def compare(self, **changes):
        """Run the documented comparison on the invented logs, after replacing text in some of them."""
        folder = self.top / "logs"
        shutil.rmtree(folder, ignore_errors=True)
        for name, (text, *_) in self.LOGS.items():
            for old, new in changes.get(name.split("/")[0].replace("-", "_"), ()):
                self.assertIn(old, text)
                text = text.replace(old, new)
            (folder / name).parent.mkdir(parents=True)
            (folder / name).write_text(text)
        [block] = self.steps()["Compare the six logs"]
        done = self.shell(f'set -euo pipefail\nout="{folder}"\n{block}')
        self.assertEqual(done.returncode, 0, done.stderr)
        return {name: (int(rows), digest) for name, rows, digest in map(str.split, done.stdout.splitlines())}

    def test_the_comparison_hashes_the_rows_as_documented(self):
        expected = {name: (rows, digest) for name, (_, rows, digest) in self.LOGS.items()}
        self.assertEqual(self.compare(), expected)
        # A commit and computer timings may differ between two runs.
        self.assertEqual(self.compare(native=[("0123", "4567")], wasm_study=[("1.5, 2.25", "9, 8")]), expected)
        # Everything else counts, including game times, row order, nested fields and G3 spacing.
        for folder, old, new in (
                ("g3", '",  "', '", "'), ("g3", "1.0", "1.00"), ("g3", '"revision": "keep"', '"revision": "other"'),
                ("attribution_replication", '{"b":1}\n{"a":2}', '{"a":2}\n{"b":1}'),
                ("feedforward_original", '{"b":1}\n', ""), ("feedforward_replication", "running", '{"late":1}\nrunning'),
                ("native", "120", "121"), ("native", "[7]", "[8]"), ("native", '"keep"', '"other"'),
                ("wasm_study", "120", "121"), ("wasm_study", '"elapsedMs": 4', '"elapsedMs": 5'),
                ("wasm_study", '"revision": "keep"', '"revision": "other"')):
            with self.subTest(folder=folder, change=(old, new)):
                found = self.compare(**{folder: [(old, new)]})
                differs = [name.split("/")[0] for name in expected if found[name] != expected[name]]
                self.assertEqual(differs, [folder.replace("_", "-")])

    def test_the_comparison_stops_when_a_log_is_missing_or_cut(self):
        [block] = self.steps()["Compare the six logs"]
        self.compare()
        script = f'set -euo pipefail\nout="{self.top / "logs"}"\n{block}'
        with (self.top / "logs/wasm-study/study.jsonl").open("a") as log:
            log.write('\n{"type": "exam", "se')
        self.stops(script, "JSONDecodeError")
        (self.top / "logs/g3/g3.log").unlink()
        self.stops(script, "FileNotFoundError")

    def test_the_published_table_lists_six_complete_logs(self):
        checker = reproduce.load_checker()
        [block] = self.steps()["Compare the six logs"]
        self.assertEqual([*self.published], re.findall(r'^\s*\("([^"]+)", ', block, re.M))
        self.assertEqual([*self.published], [*self.LOGS])
        single = {study: int(rows) for study, rows in re.findall(
            r"^\| \[(\w+)\]\([^)]*\) .*\| (\d+) = ", self.single_rooms, re.M)}
        attribution, feedforward = len(reproduce.g3_sequence(checker)), single["Feedforward"]
        self.assertEqual(single["Attribution"], attribution)
        self.assertEqual([rows for rows, _ in self.published.values()], [
            attribution, attribution, feedforward, feedforward, len(checker.native_sequence(checker.SEEDS)),
            len(checker.wasm_sequence(checker.wasm_run("study")))])
        digests = {digest for _, digest in self.published.values()}
        self.assertEqual(len(digests), 6)
        self.assertFalse(digests & {digest for *_, digest in self.LOGS.values()})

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
        checker = reproduce.load_checker()
        sources = HERE.parents[1] / "engine/experiment/src/tests"
        for label, file in ((checker.native_run("study").evidence, "two_screens.rs"),
                            ("fresh seeds and caves", "attribution.rs")):
            self.assertIn(label, (sources / file).read_text())
            [row] = [line for line in self.guide.splitlines() if line.startswith("|") and f'"{label}"' in line]
            self.assertIn("original runs", row)
            self.assertIn("reproduction", row)
        [row] = [line for line in self.guide.splitlines() if line.startswith("| `replication`")]
        self.assertIn("first ran", row)
        self.assertIn("known", row)

    def test_no_guide_calls_the_seeds_of_a_rerun_fresh(self):
        for text in (self.guide, self.single_rooms):
            self.assertEqual(rerun_called_fresh(text), [])
            self.assertRegex(" ".join(text.split()), r"(?i)\bboth sets\b[^.]*\bknown\b[^.]*\b(?:seeds|inputs)\b")
        # The rule catches the retired wording and close variants, and accepts the history.
        for wrong in ("Only the replication uses fresh seeds.", "The replication set has new seeds.",
                      "These seeds are\nfresh.", "Known results come first. New study seeds follow."):
            self.assertEqual(len(rerun_called_fresh(wrong)), 1, wrong)
        self.assertEqual(rerun_called_fresh("The set used fresh seeds when the study first ran."), [])

        # Both sets are known because the code and the results page publish every seed.
        page = (HERE.parents[1] / "docs/training/single-room-study.md").read_text()
        code = (HERE.parents[1] / "engine/experiment/src/tests/attribution.rs").read_text()
        for name, constant in (("Original", "SEEDS"), ("Replication", "REPLICATION_SEEDS")):
            listed = re.search(rf"^\| {name} \| ([\d, ]+) \|$", page, re.M)[1]
            array = re.search(rf"^const {constant}: [^=]*= \[(.*?)\];", code, re.S | re.M)[1]
            numbers = [int(n.replace("_", "")) for n in re.findall(r"[\d_]+", array)]
            self.assertEqual([int(n) for n in listed.split(",")], numbers)
            self.assertEqual(len(numbers), 8)

    def test_release_hashes_match_the_checker(self):
        guide = (HERE / "README.md").read_text()
        release = reproduce.load_checker().RELEASE
        for key in ("tree", "wasm", "glue"):
            self.assertIn(release[key], guide)


if __name__ == "__main__":
    unittest.main()
