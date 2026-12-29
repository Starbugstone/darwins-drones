# Local PREPROD arcade draft

From the repository root on Linux, use Python 3 and Git with the reviewed
commit already available locally. No installation or server is required to stage.

```sh
python3 local-arcade/preprod/stage.py --stage
```

The command prints the path of a fresh private static root under `/tmp`.
Each run produces the same 30 files (500,216 bytes). There is no destination argument.

## Optional local walkthrough

`local-arcade/preview arcade` mounts the checkout’s `arcade/`, so it won’t
show this staged copy. Use the same user who staged it and keep the directory
private (`0700`). Replace the example path with the exact path printed above.

```sh
staged=/tmp/darwins-drones-preprod-EXAMPLE
python3 -m http.server 0 --bind 127.0.0.1 --directory "${staged:?}"
```

Port `0` selects a free port. Open the loopback URL Python prints to see
Settings, scripted Replay and Results, Studio and Club. Also check
`/tiles/index.html` and `/club/index.html`. `/?solo` skips Studio and Club.
Opening files directly from disk can break module loading.

Stop with Ctrl+C. In the same shell, confirm `$staged` matches this run’s
printed path before removing it with `rm -r -- "${staged:?}"`. An abrupt kill
before staging prints the path can leave a private partial directory. Only
remove it if you can confirm it belongs to that run. Never use a wildcard.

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

CI does not run these five local tests. They check the inventory and use
disposable text fixtures for staging, exclusions, failure cleanup and
preservation of existing files. They leave the artwork and browser untouched.
