# Deployment

| Target | Source branch | Artifact branch | Address | Name under `~/apps` and `~/repositories` |
| --- | --- | --- | --- | --- |
| preprod | `develop` | `deploy-preprod` | `https://preprod.darwins-drones.starbugstone.com` | `darwins-drones-preprod` |
| production | `main` | `deploy-production` | `https://darwins-drones.starbugstone.com` | `darwins-drones-production` |

Work lands on `develop` first. [Preprod](https://preprod.darwins-drones.starbugstone.com/) serves the [pinned game build](#keeping-the-preview-fixed). A new deployment can keep the same game. Production stays on the holding page even when `develop` merges into `main`.

**Initial installation (29 December 2026)** — Dot installed both targets with the same static holding page and enabled polling with one cron job each. The host's other cron jobs were verified unchanged.

| Target | First deployed source commit | Artifact commit |
| --- | --- | --- |
| preprod | `c9cb323816fb2d901c194499aea063877b49de38` | `4e344f077fed4daf57d5cf254b0ccfdf857af5d4` |
| production | `c498eada68920049dcf758169c995116a05bad22` | `8b900e26d9b7900bc64c35c4d68125095075d203` |

At installation, external checks confirmed the certificates, HTTP redirects to HTTPS and `X-Robots-Tag: noindex, nofollow` on both holding pages. Each `/release.txt` began with the source commit above. For the current release, follow the [health check](#health-check).

The [installation steps](#install-a-target) remain for rebuilding a target. The rollback test runs on a disposable installation only.

## What reaches the host

After CI passes, [`publish-artifact.sh`](../scripts/publish-artifact.sh) commits a small artifact to the target's artifact branch. That branch shares no history with `main` or `develop`. The host clones it alone, so it never receives the specifications, the benchmark or their history.

```text
deploy-<target> branch
├── public/         target-specific static files described below
├── installer/      the files in scripts/o2switch/
└── source.json     the source branch and commit
```

Production keeps exactly [the holding page](../site/index.html) and [the Apache rules](../site/.htaccess). Preprod keeps those rules and serves the Vue web build at `/`. Both sites redirect to HTTPS and send `X-Robots-Tag: noindex, nofollow`. The host adds `release.txt` to each target. Only `public/` goes into a release.

The game is two files. The page holds its styles and fonts. One script holds the artwork, the training worker and its Wasm engine. The host can refuse a visitor's later requests, so an open game makes none. **Start training** starts one worker from the script. Opening **Brain** to inspect a saved champion starts another. Reloading still needs the host. Open **Profile** and expand **Credits and licenses** for both font licences and the library notices.

Guests can train one bot per browser profile and HTTPS origin. Players with several older bots make a one-time choice of which bot to train. The others stay saved on the device. Offline files and other origins have separate saves. There are no accounts, cloud saves or ranked races.

Check for **Saved here** in the **Bot** panel before closing. Training stops when the tab closes. Clearing site data removes the IndexedDB saves. If the browser blocks storage or you choose **Play without saving**, the bot lasts only until you reload or close that tab. A saved champion survives a reload, but the flight recording expires.

```text
~/apps/darwins-drones-<target>/
├── holding/public/      Dot's temporary page, never touched by the deployer
├── control/ state/ logs/ builds/ shared/      private
├── releases/<source commit>-<time>-<random>/
│   ├── deployment.json      private record
│   └── public/              artifact public/ plus release.txt
└── current -> releases/<active release>
```

### Keeping the preview fixed

Both targets require the original `site/` tree `d1901b4a097e4cde675937e3cb06ed4c123602b7`. On `main` and pull requests into it, CI tests production without a game build, archive or mock. Production publication reads only the holding site and installer from the source commit.

On `develop` and pull requests into it, the read-only hosting job also [builds the web game](../scripts/build-preprod.sh) from the frozen source `c91899a017e51726268e0fa40181c6942fb61261`. It uses Rust 1.85.0, wasm-bindgen 0.2.100, Node 24.19.0 and the locked dependencies. Future edits to the game do not change this preview. The release ID and `source.json` identify the **deploying commit**, which can be newer than the game source.

1. [Package](../scripts/package-preprod.sh) all of `frontend/dist/` with sorted paths, fixed ownership and timestamps. The tar preserves modes. Its SHA-256 must equal `622f293fc6d400d8f119618f6651f8711718ad5981661444131d0c7f48df75eb`.
2. The [disposable deployment](../tests/o2switch/site-test.sh) exercises the real publisher and controller. It checks every file against the [SHA-256 inventory](../tests/o2switch/preprod.sha256), compares Apache responses, [plays one generation and reloads a save](../tests/o2switch/play-preprod.mjs), then restores the previous game and the first playable one.
3. Pull requests test the [raw tar transfer](https://github.com/actions/upload-artifact/tree/v7.0.2#permission-loss) by downloading the same run's archive and comparing it byte for byte. Only a successful push check on `develop` passes it to the publish job. The publisher checks the archive hash before extraction and verifies the final `public/` tree `51decc00ee1952234d8527c8f339b7579b030c34` before pushing. Its 3 regular files total 2,644,932 bytes including `.htaccess`. No build runs with write access or on the host.

A missing script, separate worker, source map, hidden entry, link, mode change or different build output stops publication. For a new game release, pin the reviewed commit on `develop` in the build script. Review the archive hash and public tree in the publisher, the inventory and the fixture’s `payload` together. Keep the fixture’s `prior_tree` at the fallback below. If the one-day Actions artifact expires, rerun the full workflow on the current head to rebuild it.

### Rehearsing the upgrade and rollback

The read-only job builds in production mode. Package only `frontend/dist/`. The packager rejects markers for local account submission, API calls and private storage even in assets the browser never loads. Review the entire inventory before accepting its hashes. The game may explain future accounts, but the opt-in local account build and its server must stay out of preprod.

The fixture takes `public/` and `source.json` from the first two artifacts below. It fetches missing commits into disposable bare repositories. No earlier release goes into the web tar.

| Earlier release | Deploying source | Artifact | Public tree |
| --- | --- | --- | --- |
| Flight deck, the fallback | `22f85cdd51a5067d1386edbdd7d55e1c851850ff` | `2ab9d76e5a10fca72c2db46b5d0098d18f7bd45b` | `e2213f59ae5baf48c1f73625ff4a11530e7b56af` |
| First playable game | `33957660231099fe33436a8b448808e0d001c036` | `ce9803a7c6d6ed2b949c2b9d72525808a0950086` | `227e6387603cd162880a993dfa3df9e47f34b760` |
| Original mock | `914cf3692be9328b257d3c8c479bc3e7add41040` | `e803b61092749865214d8fa4dd8b4fd965a9fe58` | `7cab5eb01a2896a7580956974b9d6fe5068cf9fa` |

The flight deck was built from `099b22c7b94df1ef35c72c2a01b1512261e7a464`. Its web archive has SHA-256 `6fe0124c8bc7639cc3bdcd2c6af6973b69fa01822da1dc257189c39b4bd1ef6c`. The first playable game was built from `914cf3692be9328b257d3c8c479bc3e7add41040`. Its web archive has SHA-256 `e8896f481dde3bbbc704df5fcdb0e6edb27c96b8a87aba0e1f30a6a768eae0b6`. Each deploying commit keeps its own `tests/o2switch/preprod.sha256` inventory.

The controller keeps three releases, so the fixture holds the first playable game, the flight deck and the new release. The mock is listed only for a deliberate return to it.

One browser profile first visits the new release. A second tab must refuse to start another bot and reopen the first tab’s save on retry. Profile offers no sign-in. The game requests only static assets and the page. After reload, Brain must read the same bot’s saved champion.

A second profile follows one bot through every release. After each change of release and each reload, the bot's name, ID, generations, scores, checkpoint and look must be exactly as they were left. So must the older bot and the profile. Only the first playable game's older rounding of two scores is allowed for. Reissuing the flight deck itself skips this profile.

| Release | What the player does |
| --- | --- |
| First playable game | Trains two bots |
| Flight deck | Chooses one bot, asks the browser to remember the profile, saves a look, puts it on the bot and trains |
| New release | Finds the same bot and look, sees Pip in 3D with every reward locked, changes the look and trains |
| Flight deck, after a rollback | Finds the new progress and the new look, then trains again |
| New release, on return | Finds the bot as the flight deck left it |

### Test locally

Use Linux with Git, PHP 8.3, Docker and the [game build prerequisites](training/build.md). Run from the repository root. The production fixture works independently with `bash tests/o2switch/site-test.sh production`. The preprod fixture needs Playwright's Chromium system libraries. Both fixtures publish to disposable local repositories and run Apache on loopback.

```bash
(
  set -euo pipefail
  scratch=$(mktemp -d)
  trap 'rm -rf -- "$scratch"' EXIT
  export RUSTUP_TOOLCHAIN=1.85.0 PLAYWRIGHT_BROWSERS_PATH="$scratch/browsers" CHROME_BIN=''
  rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal --no-self-update --target wasm32-unknown-unknown
  game="$scratch/game"
  bash scripts/build-preprod.sh "$game"
  npm ci --prefix "$game/arcade-tests" --ignore-scripts --no-audit --no-fund
  "$game/arcade-tests/node_modules/.bin/playwright" install --only-shell chromium
  bash tests/o2switch/site-test.sh preprod "$game"
)
```

## How a release goes live

1. GitHub Actions runs [`ci.yml`](../.github/workflows/ci.yml) on a push to `develop` or `main`. If every check passes and the commit is still the head of its branch, it publishes the artifact with the workflow's own short-lived token. Pull requests never publish to a deployment branch.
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

The controller checks static delivery only. After a preprod release, verify the expected deploying commit prefix, HTTPS redirect and robots header. Then use a fresh browser profile with English controls and site storage enabled.

1. In **Training**, open **Plan**. Set **Pilots per generation** to 16 and **Generations** to 1. Select **Start training** and wait for **Training complete**.
2. Open **Bot** by selecting Pip in the dock or the **Bot** tab below the cave. Wait for **Saved here**. Note the name, ID suffix and lifetime generation count.
3. In **Results**, select **Open the full record** and expand **Results by generation**. Note the score row. Select **Back to training**, reload and check the same bot and scores.
4. From **Bot**, open **Brain**. Check that **Saved champion** shows the same bot ID suffix and generation. The network should appear without a new request.
5. Open **Workshop**. Pip should turn in 3D, and all three rewards should be locked.

### Roll back the preview on preprod only

Before rollout, record the full preprod release ID from `/release.txt` privately. Confirm the artifact's public tree and inventory. Several deploying commits can serve identical files. Use the flight deck tree above for the rollback. The controller keeps three releases. Two further successful deployments after rollout can displace the fallback, even for documentation-only pushes.

Rolling back the files leaves browser data in place. These checks cover the G4 scrolling game and starter looks. Before another change to the Workshop or the cave generator, repeat the rehearsal with the actual prior artifact. The health check can restore that artifact automatically. Before allowing G5 saves, prove the fallback can preserve them and that returning to G5 restores the same progress and look. If a previous build could overwrite those saves, ship a compatible recovery build first. Never convert a G5 save back to G4 automatically, clear storage or ask players to erase a bot to recover.

Run each step separately in the same terminal. If any command prints `skipping`, it did nothing even if it exited with status 0. Wait for the lock to be released and retry that command before continuing.

**1. Check preprod status.**

```bash
preprod_control() {
  /opt/alt/php83/usr/bin/php "$HOME/apps/darwins-drones-preprod/control/deploy.php" \
    "$HOME/apps/darwins-drones-preprod/control/config.json" "$@"
}
preprod_control status
```

Confirm the recorded ID appears in `state.successful`. If it has expired, skip steps 2–4. Open a reviewed packaging change into `develop`, preserving unrelated work. For the flight deck, restore the frozen game source, archive hash, inventory and public tree from its deploying source above. For a deliberate return to the mock, restore its packaging with the `arcade/` pin `622ecbaf4024811f9a4763c1fd88a7befdcd3815`. Verify the original public tree and rollback in the disposable deployment before merge. Let CI publish a fresh release and check its new source ID and files. Never push the historical artifact directly.

**2. Insert the verified full ID between the quotes before running this assignment.**

```bash
fallback_id=''
```

**3. Roll back preprod.** This pauses polling.

```bash
preprod_control rollback "${fallback_id:?A verified release ID is required}"
```

**4. Verify the rollback.**

```bash
preprod_control status
```

Confirm `enabled` is `false` and `current` equals the recorded ID. From outside the host, verify the same ID at preprod `/release.txt`.

- For the flight deck, check its inventory and follow the first four steps of the [health check](#health-check) in a fresh browser profile. It loads its worker from a separate file, and its **Workshop** shows a flat Pip and no rewards.
- For the first playable game, train 16 pilots for one generation in a fresh browser profile. Wait for **Saved here** in **Bot memory**, reload and compare the bot and **Results by generation**. This version predates **Brain**.
- For the mock, verify `/`, successful responses for `/app.js` and `/club/`, and a 404 for the game worker.

Keep polling paused until the next preprod artifact is approved. Leave `main`, production, the document roots and both cron jobs alone.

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
