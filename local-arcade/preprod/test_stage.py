"""Use tiny text fixtures in a disposable Git repository. No server required."""

import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import stage


def contents(root):
    return {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob("*") if p.is_file()}


class Review(unittest.TestCase):
    def test_inventory(self):
        expected = """
            index.html app.js style.css art/mark.svg art/grotto.svg art/pip.webp
            replay/view.js replay/style.css replay/lane.svg replay/podium.svg replay/confetti.svg
            tiles/index.html tiles/standalone.js tiles/style.css tiles/view.js
            tiles/art.js tiles/copy.js tiles/mosaics.js
            club/index.html club/standalone.js club/standalone.css club/style.css
            club/view.js club/art.js club/copy.js club/demo.js
            fonts/exo-2-LICENSE.txt fonts/exo-2-latin-900-italic.woff2
            fonts/manrope-LICENSE.txt fonts/manrope-latin-wght-normal.woff2
        """
        self.assertEqual(set(stage.inventory()), set(expected.split()))

    def test_explicit_opt_in_without_destination(self):
        with patch.object(stage, "stage") as create:
            for args in ([], ["--stage", "site"], ["--stage", "--output", "public"]):
                with self.assertRaises(SystemExit):
                    stage.main(args)
            create.assert_not_called()


class Fixture(unittest.TestCase):
    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root).decode().strip()

    def record_tree(self):
        self.git("add", "-f", "-A", "--", ".")
        return self.git("write-tree")

    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir="/tmp")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.arcade = self.root / "arcade"
        env = patch.dict(os.environ, {
            "PATH": os.environ["PATH"], "HOME": temp.name, "GIT_CONFIG_NOSYSTEM": "1",
            "TMPDIR": str(self.root / "site"),
        }, clear=True)
        env.start()
        self.addCleanup(env.stop)
        self.git("init", "-q", "--template=")
        self.files = {name: f"fixture {name}\n".encode() for name in stage.inventory()}
        for name, data in self.files.items():
            path = self.arcade / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        for name in ("site/index.html", "site/.htaccess", "local-arcade/placeholder/index.html",
                     "scripts/publish-artifact.sh", "scripts/o2switch/build.sh", "public/index.html",
                     ".github/workflows/ci.yml", "arcade-tests/check.js", "arcade-source/source.txt"):
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("unchanged")
        manifest = self.root / "reviewed.sha256"
        manifest.write_text("".join(f"{hashlib.sha256(data).hexdigest()}  {name}\n"
                                    for name, data in self.files.items()))
        review = patch.multiple(stage, ROOT=self.root, MANIFEST=manifest, REVISION=self.record_tree())
        review.start()
        self.addCleanup(review.stop)

    def test_only_reviewed_bytes_in_fresh_private_roots(self):
        (self.arcade / "index.html").write_text("another draft")
        (self.arcade / "new.js").write_text("unreviewed")
        self.record_tree()
        before = contents(self.root)
        first = stage.stage()
        self.addCleanup(shutil.rmtree, first)
        second = stage.stage()
        self.addCleanup(shutil.rmtree, second)
        self.assertNotEqual(first, second)
        for output in (first, second):
            self.assertEqual(output.parent, Path("/tmp"))
            self.assertEqual(output.stat().st_mode & 0o077, 0)
            self.assertFalse(any(p.is_symlink() for p in output.rglob("*")))
            self.assertEqual(contents(output), self.files)
        self.assertEqual(contents(self.root), before)

    def reject_tree(self, message):
        with patch.object(stage, "REVISION", self.record_tree()), patch("tempfile.mkdtemp") as create:
            with self.assertRaisesRegex(ValueError, message):
                stage.stage()
            create.assert_not_called()

    def test_unreviewed_trees_fail_before_output(self):
        extra = self.arcade / "extra.js"
        extra.write_text("extra")
        self.reject_tree("Unexpected")
        extra.unlink()
        app = self.arcade / "app.js"
        app.write_text("changed")
        self.reject_tree("Content differs")
        app.unlink()
        self.reject_tree("Missing")
        app.symlink_to("index.html")
        self.reject_tree("Unexpected")

    def test_write_failure_removes_only_new_directory(self):
        before = contents(self.root)
        output = self.root / "partial"
        output.mkdir()
        (output / "index.html").write_text("collision")
        with patch("tempfile.mkdtemp", return_value=str(output)):
            with self.assertRaises(FileExistsError):
                stage.stage()
        self.assertEqual(contents(self.root), before)
        self.assertFalse(output.exists())


if __name__ == "__main__":
    unittest.main()
