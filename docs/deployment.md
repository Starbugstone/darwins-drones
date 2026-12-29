# Deployment

| Target | Source branch | Artifact branch | Address | Name under `~/apps` and `~/repositories` |
| --- | --- | --- | --- | --- |
| preprod | `develop` | `deploy-preprod` | `https://preprod.darwins-drones.starbugstone.com` | `darwins-drones-preprod` |
| production | `main` | `deploy-production` | `https://darwins-drones.starbugstone.com` | `darwins-drones-production` |

Work lands on `develop` first. Merging `develop` into `main` updates production.

**Initial installation (29 December 2026)** — Dot installed both targets with the same static holding page and enabled polling with one cron job each. The host's other cron jobs were verified unchanged.

| Target | First deployed source commit | Artifact commit |
| --- | --- | --- |
| preprod | `c9cb323816fb2d901c194499aea063877b49de38` | `4e344f077fed4daf57d5cf254b0ccfdf857af5d4` |
| production | `c498eada68920049dcf758169c995116a05bad22` | `8b900e26d9b7900bc64c35c4d68125095075d203` |

Later pushes deploy automatically, so `/release.txt` is the record of what is live now. Checked from outside the host after installation:

- HTTPS has a valid certificate, and HTTP redirects to it.
- `/release.txt` starts with the source commit above.
- `/` is the page in [`site/`](../site/index.html) and sends `X-Robots-Tag: noindex, nofollow`.

The [installation steps](#install-a-target) remain for rebuilding a target. The rollback test runs on a disposable installation only.

## What reaches the host

After CI passes, [`publish-artifact.sh`](../scripts/publish-artifact.sh) commits a small artifact to the target's artifact branch. That branch shares no history with `main` or `develop`. The host clones it alone, so it never receives the specifications, the benchmark or their history.

```text
deploy-<target> branch
├── public/         target-specific static files described below
├── installer/      the files in scripts/o2switch/
└── source.json     the source branch and commit
```

Production keeps exactly [the holding page](../site/index.html) and [the Apache rules](../site/.htaccess). Preprod keeps the same Apache rules and serves the approved fictional mock at `/` with its menu, Studio, mock Club and labelled scripted replay. Its 30 files include both font licences. The host adds `release.txt` to each target. Only `public/` goes into a release.

```text
~/apps/darwins-drones-<target>/
├── holding/public/      Dot's temporary page, never touched by the deployer
├── control/ state/ logs/ builds/ shared/      private
├── releases/<source commit>-<time>-<random>/
│   ├── deployment.json      private record
│   └── public/              artifact public/ plus release.txt
└── current -> releases/<active release>
```

[CI](../tests/o2switch/site-test.sh) checks the exact artifact trees and release inventories, the private deployment record, Apache responses and rollback to the previously deployed holding page.

### Keeping the preview fixed

The publisher reads Git objects from the supplied source commit, even in a shallow checkout. Both targets require the original `site/` tree `d1901b4a097e4cde675937e3cb06ed4c123602b7`. Only `develop` reads `arcade/`, whose tree must match `622ecbaf4024811f9a4763c1fd88a7befdcd3815` from `2d5d2d2b61a69d287b5d53fb8f1ae101502cf0f3`.

The fixture independently hashes the 500,216 bytes in the preview and compares every file with the response from Apache. The sorted SHA-256 inventory matches the one reviewed in #15 (`76a98788804847b059040ede40da2b56aa3f0c46f64c1eb8c24e772c55c5c204`).

Keep further drafts on a separate branch or outside `arcade/`. Any missing, added, edited or mode-changed entry stops preprod publication and leaves the previous artifact in place. To change the preview, obtain fresh owner approval and review the new tree and inventory pins together. On `main` and pull requests into it, if the draft has moved, the preprod fixture verifies refusal and uses two historical holding-page fixtures for the deployment and rollback checks. Production publication never reads the draft.

## How a release goes live

1. GitHub Actions runs [`ci.yml`](../.github/workflows/ci.yml) on a push to `develop` or `main`. If every check passes and the commit is still the head of its branch, it publishes the artifact with the workflow's own short-lived token. Pull requests publish nothing.
2. On o2switch, each target has a cron job that runs its own controller every minute. The controller fetches its artifact branch, and refuses an artifact whose `source.json` names the other source branch.
3. It copies `public/` into a new release directory and adds `release.txt`. Nothing is built on the host.
4. It switches the `current` symlink, then runs the [health check](#health-check). If that fails, it switches back.
5. It keeps the three most recent releases for rollback. A commit that fails is attempted only once.

[`target.php`](../scripts/o2switch/target.php) sets each target's branches, address and paths. The targets share no checkout, lock, log, release or cron job. The installer refuses to touch an installation whose configuration does not match its target.

Only CI should push to the `deploy-*` branches. The host trusts them.

## Access

| Who | Needs |
| --- | --- |
| Host | Outgoing HTTPS to `github.com`, to read this public repository anonymously. **No token, SSH key or GitHub account.** |
| GitHub Actions | Its automatic token, with `contents: write` in the publish job only. No hosting credentials and no repository secrets. |

If the repository becomes private, the host will need a read-only deploy key.

## Server requirements

- PHP 8.3 command line at `/opt/alt/php83/usr/bin/php`, with `proc_open`, `allow_url_fopen` and the OpenSSL extension.
- `git`, `bash`, `flock`, `timeout` and `tar`.
- Apache-compatible `.htaccess` with `mod_rewrite` and `mod_headers`, and permission to follow the `current` symlink.
- For each target: a subdomain with its own document root, a valid certificate and one cron job every minute.

There is no Node, database, PHP web application or environment file.

## Health check

Two read-only `GET` requests over HTTPS with a valid certificate. They change nothing and need no login.

| Request | Healthy answer |
| --- | --- |
| `/release.txt` | 200, and the body is exactly the active release ID, which starts with the deployed source commit |
| `/` | 200, and the body contains `<html` |

```bash
host=preprod.darwins-drones.starbugstone.com
curl --fail --silent --show-error "https://$host/release.txt"
curl --fail --silent --show-error "https://$host/" | grep -c '<html'
```

Dot's temporary `holding/public` and the bootstrap page have no `release.txt`. A successful release of the `site/` holding page does have one and can pass health checks after rollback.

### Roll back the preview on preprod only

Before rollout, record the full preprod release ID from `/release.txt` and confirm it serves the holding page. The controller keeps three releases. Once the preview goes live, two more successful deployments can displace the holding page. Even a documentation-only push can use a slot.

Run each step separately in the same terminal. If any command prints `skipping`, it did nothing even if it exited with status 0. Wait for the lock to be released and retry that command before continuing.

**1. Check preprod status.**

```bash
preprod_control() {
  /opt/alt/php83/usr/bin/php "$HOME/apps/darwins-drones-preprod/control/deploy.php" \
    "$HOME/apps/darwins-drones-preprod/control/config.json" "$@"
}
preprod_control status
```

Confirm the recorded ID appears in `state.successful`. If it has expired, stop here and restore the previous holding-page packaging through a reviewed revert on `develop`.

**2. Insert the verified full ID between the quotes before running this assignment.**

```bash
holding_id=''
```

**3. Roll back preprod.** This pauses polling.

```bash
preprod_control rollback "${holding_id:?A verified release ID is required}"
```

**4. Verify the rollback.**

```bash
preprod_control status
```

Confirm `enabled` is `false` and `current` equals the recorded ID. From outside the host, verify the same ID at preprod `/release.txt`, the original holding page at `/`, and a 404 for `/app.js`. Keep polling paused until the next preprod artifact is approved. Leave `main`, production, the document roots and both cron jobs alone.

## Install a target

Do preprod first, and production only once preprod works. Run this in cPanel's Terminal once the target's artifact branch exists on GitHub.

### 1. Clone and install

```bash
target=preprod      # or: target=production
project_php=/opt/alt/php83/usr/bin/php
project_root="$HOME/apps/darwins-drones-$target"
project_checkout="$HOME/repositories/darwins-drones-$target"
mkdir -p "$HOME/repositories"
git clone --no-tags --single-branch --branch "deploy-$target" https://github.com/Starbugstone/darwins-drones.git "$project_checkout"
bash "$project_checkout/installer/install.sh" "$target" "$project_php"
```

Expected: `Installed …/control. Fresh installations have polling disabled.` The installer writes only inside `$project_root` and leaves `holding/` alone. It sets `$project_root` to mode 755 so the web server can reach the releases. It fetches, deploys and schedules nothing, so the site still shows the holding page.

### 2. Switch the document root

In cPanel's **Domains**, change the target's document root from `apps/darwins-drones-<target>/holding/public` to `apps/darwins-drones-<target>/current/public`. Check that the certificate for that hostname is valid.

Expected: the HTTPS address shows **Awaiting first deployment**. To undo, switch the document root back to `holding/public`.

Do this before deploying: the health check reads the public address, so a deployment fails while the holding page is served.

### 3. Deploy once

```bash
control() { "$project_php" "$project_root/control/deploy.php" "$project_root/control/config.json" "$@"; }
control check
bash "$project_root/control/run.sh" "$project_php" deploy
control status
tail -n 40 "$project_root/logs/cron.log"
```

Expected: `Git access works. CI for <sha>: passed`, then `"status": "success"`. Run the [health check](#health-check) from outside the host.

### 4. Turn on automation

```bash
control enable
printf '/bin/bash %s/control/run.sh %s poll\n' "$project_root" "$project_php"
```

Add the printed line to cPanel's **Cron Jobs** with all five schedule fields set to `*`, once per target. Leave every other cron job unchanged.

## Maintenance

Set the variables from install step 1 and the `control` function from step 3 again in each new terminal.

| Task | Command or action |
| --- | --- |
| See what is live | `curl -s https://<hostname>/release.txt` |
| See deployer state | `control status` |
| Pause or resume deployments | `control disable` or `control enable` |
| Retry a commit that failed | `bash "$project_root/control/run.sh" "$project_php" retry` |
| Roll back | `control rollback FULL_RELEASE_ID`, with an ID from `control status`. This turns polling off; run `control enable` when ready. |
| Update the controller | `control disable`, `git -C "$project_checkout" pull --ff-only`, the `install.sh` line from step 1, `control check`, `control enable` |
| Remove a target | Delete its cron job, switch the document root back to `holding/public`, then delete everything in `$project_root` except `holding/`, and `$project_checkout`. The other target is unaffected. |

If a push changes nothing, look at the CI run first, then `control status` and `logs/cron.log`: polling is off, CI failed, or that commit already failed once.

## Where the files come from

`controller.php` is `deploy.php` from the private repository `Starbugstone/test-auto-deploy` at commit `9e94f20`, unchanged. `run.sh`, `deploy-test.php` and `health-test.php` are unchanged copies from the same commit. Fix problems there first, then copy them here.

The other o2switch sites build on the host and look up CI with a GitHub token. [`deploy.php`](../scripts/o2switch/deploy.php) replaces those two steps here, so the host needs neither a token nor the project's sources.
