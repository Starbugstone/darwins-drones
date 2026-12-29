# Local PREPROD arcade draft

From the repository root on Linux, use Python 3 and Git with the reviewed
commit already available locally. No installation or server is required to stage.

```sh
python3 local-arcade/preprod/stage.py --stage
```

The command prints the path of a fresh private directory under `/tmp`. That
directory is the static root. Each run produces the same 30 files (500,216
bytes) in a different directory. There is no destination argument. Remove
only the printed directory after review.

For a walkthrough, use an isolated loopback static origin with JavaScript
module support. Open `/` for the integrated shell, Settings, scripted Replay
and Results, Studio and Club. Check `/tiles/index.html` and `/club/index.html`
separately. `/?solo` skips Studio and Club, so also check the full shell.
Opening files directly from disk can break module loading.

## Review boundary

The source is `arcade/` at `2d5d2d2b61a69d287b5d53fb8f1ae101502cf0f3`.
The script reads raw local Git objects. Edits and later commits in your
checkout do not change the preview. Missing objects, unexpected paths,
non-regular modes (including symlinks) or mismatched SHA-256 hashes stop
staging before output is created. [The inventory](reviewed.sha256) lists
paths relative to the static root, including both font licences.

To change the preview, review the entire candidate tree and its dependencies,
then update the commit pin, hashes, expected inventory and totals together
in a separate review. No fallback to the current checkout or automatic refresh.
This tool has no publishing step or connection to the deployment workflow.
Both holding pages and the existing artifact allowlist stay separate.

## Local checks

```sh
python3 -B local-arcade/preprod/test_stage.py
```

The tests check the inventory and use disposable text fixtures for staging,
exclusions, failure cleanup and preservation of existing files. They do not
package the actual artwork or exercise the browser.
