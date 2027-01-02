# Deployment

| Target | Source branch | Artifact branch | Address | Name under `~/apps` and `~/repositories` |
| --- | --- | --- | --- | --- |
| preprod | `develop` | `deploy-preprod` | `https://preprod.darwins-drones.starbugstone.com` | `darwins-drones-preprod` |
| production | `main` | `deploy-production` | `https://darwins-drones.starbugstone.com` | `darwins-drones-production` |

Work lands on `develop` first. [Preprod](https://preprod.darwins-drones.starbugstone.com/) serves [the newest game on `develop`](#how-a-game-reaches-preprod) that passed its checks. Production stays on the holding page even when `develop` merges into `main`. See [Check a production release](#check-a-production-release) before planning the switch.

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
├── server/         only on preprod, for a host whose owner turned it on
└── source.json     the source branch and commit
```

Production keeps exactly [the holding page](../site/index.html) and [the Apache rules](../site/.htaccess). Preprod keeps those rules and serves the Vue web build at `/`. Both sites redirect to HTTPS and send `X-Robots-Tag: noindex, nofollow`. The rules also tell browsers to keep each file's declared type, to send no address to other sites and to refuse to show a page in a frame. Preprod gets a change to these rules with its next release. Production gets it only when the owner approves a merge into `main`. The host adds `release.txt` to each target. Only `public/` goes into a release, until [the server is switched on](#the-server-beside-the-game).

The game is two files. The page holds its styles and fonts. One script holds the artwork, the training worker and its Wasm engine. The guest build needs no further requests. The account build checks the session on entry. If the host disables accounts, play goes straight to the guest bot. If the check fails, the player can retry or choose guest play. Private saves need a connection. **Start training** starts one worker from the script. Opening **Brain** to inspect a saved champion starts another. Reloading still needs the host. Open **Profile** and expand **Credits and licenses** for both font licences and the library notices.

Guests can train one bot per browser profile and HTTPS origin. Players with several older bots make a one-time choice of which bot to train. The others stay saved on the device. Offline files and other origins have separate saves. Preprod offers [account testing](opening-accounts.md#test-with-one-mailbox) for private saves. Ranked races stay closed.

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

### How a game reaches preprod

Every push to `develop` that passes [CI](../.github/workflows/ci.yml) publishes the game built from that commit. Nothing is pinned, so a merged pull request needs no second one. If another push arrives first, only the newest commit is published. Pull requests into `develop` run the same checks and never publish.

GitHub merges a pull request into `develop` only when its `hosting` and `game` checks have passed on top of the latest `develop`. Nobody can bypass that rule, so the full [game checks](../.github/workflows/game-checks.yml) have always run on the files that get published. Keep both job names: without a check of that name, nothing can merge until the rule changes. [ci-reach.test.mjs](../frontend/verification/correct/ci-reach.test.mjs) checks them.

1. **Build twice.** The [build script](../scripts/build-preprod.sh) makes two clean copies of the commit, each with its own crates, packages, npm cache and output. It uses Rust 1.85.0, wasm-bindgen 0.2.100, Node 24.19.0 and the locked dependencies. The two web archives must match byte for byte. No build runs with write access or on the host.
2. **Check the archive.** The [archive rule](../scripts/check-web-archive.sh) allows one page of up to 640 KiB and one script of up to 4 MiB, each with a fixed path, mode, owner and time. Anything else stops the release, such as a link, hidden file, source map or separate worker. Only the script may include the account form, CSRF header and API base. The check rejects extra account markers and the old private browser storage keys. Preprod builds with the public privacy template. Local environment files stay out of the archive.
3. **Rehearse the release.** The [disposable deployment](../tests/o2switch/site-test.sh) runs the real publisher and controller, and compares every file that Apache serves with the second build. It then [plays the game and follows two saved bots](#rehearsing-the-upgrade-and-rollback) through an upgrade and a rollback.
4. **Hand over.** The build job gives the publish job the archive's SHA-256 and the artifact that the rehearsal started from. The [publisher](../scripts/publish-artifact.sh) refuses any other archive, applies the archive rule again before it unpacks anything, and stops if `deploy-preprod` has moved since the rehearsal. Pull requests test the [raw tar transfer](https://github.com/actions/upload-artifact/tree/v7.0.2#permission-loss) by downloading the same run's archive and comparing it byte for byte.

A push that changes nothing in `public/`, the installer or a published server publishes nothing, so a change to the documents doesn't use one of the three releases on the host. `/release.txt` and `source.json` name **the last commit that changed what preprod serves**, which can be older than `develop`.

If a deployment fails on the host, preprod stays on the old game until someone runs [`retry`](#maintenance) or the game next changes. A change to the documents no longer starts another attempt, because it creates no new artifact.

If the publisher says that `deploy-preprod` has moved, or the one-day Actions artifact has expired, run the whole workflow again on the current head.

Production doesn't take part. Both targets require the reviewed `site/` tree `6b2b89199b829b3144c28e879047d65d70617e69`. On `main` and pull requests into it, CI tests production without building a game, and publication reads only the holding site and installer from the source commit.

### The server beside the game

The [server for the monthly challenge](../backend/README.md) travels with the game to preprod's host, and answers there below `/api/`. The guest game makes no API requests. The server checks its own account switch even for direct requests. Two switches must both be on before a release holds the server:

| Switch | Who sets it | When it's off |
| --- | --- | --- |
| [server-release.txt](../scripts/server-release.txt) says `on` or `off` | A pull request, with the owner's agreement | CI publishes no server |
| `control server on` or `control server off` | The owner, on the host | The host ignores a server that CI publishes |

They can change in any order. The first counts from the merge that changes it. The second counts from the next release, and `retry` starts one at once. `control server` alone shows it. Production never gets the server, because CI publishes it for `develop` only.

**Both are on since 31 December 2026.** The owner followed [Turn the server on for the first time](#turn-the-server-on-for-the-first-time). So each merge that changes `backend/` also changes the server on preprod, and a new migration changes its database.

With both on, a release goes like this:

1. CI [packages the server](../scripts/build-server.sh) twice from the same commit, without tests and development packages. It gets the engine from the build of the game, and [another test](../tests/o2switch/site-test.sh) compares the two byte for byte. Both packages must match byte for byte and pass [the rule for their contents](../scripts/check-server-archive.sh). The publisher checks the hash and that rule again.
2. The host checks its PHP and that `shared/.env.local` is there and private.
3. It copies the server and the game into a new release, and links the settings.
4. It [changes the database](../backend/README.md#change-the-database), then prepares the cache.
5. It puts the release online. If the game or `/api/health` doesn't answer, it puts the earlier release back. PHP can go on answering from an older release for about two minutes, so the check waits up to two and a half. It stops sooner if the new server itself reports a fault.

**If the server part fails, the game waits too,** and the earlier release is online. `logs/cron.log` then has one line that names the step that failed, the release that is online, the file with the details and how to go on. It never shows a setting.

The host stops a release that takes more than 15 minutes. Each poll then says so, and which release is online. Usually it's the earlier one. If the release was stopped during its last check, it's online itself, and nobody has checked it.

There are two ways on:

- Fix the cause, then run [`retry`](#maintenance).
- Publish the game without the server: run `control server off`, then `retry`.

The first artifact with the server adds about 4.6 MB to the branch. After that, a push adds only the files that changed. The engine adds nothing of its own to the branch while it's the same as before. One changed file of the server adds about 1 KB, and an unchanged server adds nothing.

#### The server's job

Cron starts [`run.sh`](../scripts/o2switch/run.sh) every minute. It looks for a new release, and at the same time it starts [the server's own job](../backend/README.md#the-job), which sends emails, deletes what is too old and flies the bots that wait. **Neither can hold up or stop the other:** each has its own lock, log and time limit. The job is stopped after 110 seconds, a release after 15 minutes.

The job runs only if the host's switch is on and the release that is online has passed its checks. It keeps its release until it ends, even if another one goes online meanwhile. It also runs while deployments are paused. `logs/job.log` stays empty unless something is wrong, and holds no address.

**Control files from before this job don't start it.** Everything else works with them. `control server check` then says that the job isn't there. That is a note while accounts are closed, and a fault once they are open. [Update the controller](#update-the-controller) brings the job.

#### Turn the server on for the first time

This list is for the owner, and for preprod only. Players notice nothing during any step, and accounts stay closed.

**Prepare**, in any order and on any day:

1. **Install the new control files.** Paste the block in [Update the controller](#update-the-controller). It must say **GOOD**.
2. **Look at the settings file**, `apps/darwins-drones-preprod/shared/.env.local`. If you filled it in from the template of 31 December 2026, change no line. The line `APP_SHARE_DIR=…` at its end does nothing any more, so it can stay. If you don't have the file yet, follow [Set up a new server](../backend/README.md#set-up-a-new-server).
3. **Look at the website's PHP, and change nothing there.** Open **Select PHP Version** in cPanel. It must say 8.3. Under **Extensions**, `pdo_mysql` or `nd_pdo_mysql` must be ticked. Either is fine. If the version is another or neither is ticked, stop and ask, because a change can break your other sites.
4. **Look at the free space.** cPanel shows it under **Statistics**. You need about 180 MB and 27,000 files, which is [five copies of the site](#server-requirements).

**CI sends the server to the host with each release of preprod.** The host ignores it until step 6. If step 5 says `CI doesn't ship the server yet`, wait a few minutes and run it again.

**On the host**, open a Terminal in cPanel and start with this block. If you close the Terminal between two steps, run it again in the new one:

```bash
target=preprod
project_php=/opt/alt/php83/usr/bin/php
project_root="$HOME/apps/darwins-drones-$target"
control() { "$project_php" "$project_root/control/deploy.php" "$project_root/control/config.json" "$@"; }
```

5. **Try the settings:**

   ```bash
   control server check
   ```

   It changes nothing on the site. Look at its last line:

   | Last line | What to do |
   | --- | --- |
   | **Ready.** | Go on. |
   | **Ready, but ask about the warning first.** | Send what it prints to whoever helps you, and wait for the answer. It holds no setting. |
   | Anything else, about PHP or the version of the database | Stop and ask. Changing either can break your other sites. |
   | Anything else | It says what to change. Do that, then run it again. |

   For a new database, it also says that it's empty and that the first release will claim it for this site. **So look at `DATABASE_NAME` in the settings file once more.** It must be preprod's database, not production's. After step 6, no other site can use it.

6. **Turn the server on**, then publish it:

   ```bash
   control server on && {
     bash "$project_root/control/run.sh" "$project_php" retry
     tail -n 1 "$project_root/logs/cron.log"
   }
   ```

   This can take three minutes. The last line must then begin with `Deployed`. If it says instead that another deployment command is running, nothing has changed. Wait a minute and run the block again.

7. **See that it worked:**

   ```bash
   curl https://preprod.darwins-drones.starbugstone.com/api/health
   ```

   It must print `{"status":"ok"}`. If it prints a page with **404**, the server isn't online, and the last line from step 6 says why. If that line begins with `Deployed` all the same, it's an old one: the host was just looking for a new game by itself. Run all of step 6 again.

8. **Open preprod in your browser.** The game and your bot must be as before. There is no sign-in, and nothing else is new.

**If step 6, 7 or 8 goes wrong**, copy the last line from step 6 for whoever helps you, then go back as below. A release that fails goes back by itself, so preprod still has the game. **But it gets no new game until you go back.** The most likely cause is the website's PHP, because only the first release can try it.

**To go back at any time**, publish the game alone. This works in any Terminal:

```bash
target=preprod
project_php=/opt/alt/php83/usr/bin/php
project_root="$HOME/apps/darwins-drones-$target"
control() { "$project_php" "$project_root/control/deploy.php" "$project_root/control/config.json" "$@"; }
control server off && {
  bash "$project_root/control/run.sh" "$project_php" retry
  tail -n 1 "$project_root/logs/cron.log"
}
```

If it says that another deployment command is running, the server is still on. Wait a minute and run the block again. Otherwise the last line must begin with `Deployed`, and `/api/health` must answer with a 404 page. The database and the settings file stay as they are, so you can turn the server on again later. If this fails too, [put the old control files back](#update-the-controller) and run the two lines inside the brackets again.

#### Test the server's releases

Four tests cover this, and pull requests run them all:

| Test | What it shows | It needs |
| --- | --- | --- |
| [server-deploy-test.php](../tests/o2switch/server-deploy-test.php) | Each step of a release can fail, and the earlier one comes back | Git and PHP 8.3 |
| [job-test.sh](../tests/o2switch/job-test.sh) | The job and a release run together. Neither waits for the other, also if one hangs, fails or finds a full disk. | Bash |
| [server-release-test.sh](../tests/o2switch/server-release-test.sh) | Hosts with any version of the scripts that was ever installed still publish the game | Docker too, and two old artifacts from GitHub |
| [server-site-test.sh](../tests/o2switch/server-site-test.sh) | The list above works on a disposable host with Apache, PHP and MariaDB 10.6, the oldest that the server supports. So do [the block that updates the controller](#update-the-controller), word for word, later releases, a rollback and the way back. The job sends each email once meanwhile, through a real Exim. The game loads while the server or its database is away. Bots fly through a made-up cave in the game's own engine, and nothing but the cave's file holds a number of it. | The same, Node, and 800 MB for LiteSpeed's image |

Both switches are on in the last test. Its first server is the one that preprod has, once there is one. So each new migration is tried on the tables that preprod really has, with a player in them, before it can merge. Pull requests also run it with `FIRST_SERVER=own` in front, beside the other one. It then starts with the server of the pull request itself, as every later one will after the merge. It ends with the same site on OpenLiteSpeed. To try another database, put its image in front, such as `HOST_DATABASE=mariadb:11.8`.

```bash
php tests/o2switch/server-deploy-test.php
bash tests/o2switch/job-test.sh
(
  set -euo pipefail
  scratch=$(mktemp -d)
  trap 'rm -rf -- "$scratch"' EXIT
  # After engine/web/build.sh, or with the frontend/generated from an artifact of the pull request.
  bash scripts/build-server.sh "$scratch/server" frontend/generated
  bash tests/o2switch/server-release-test.sh "$scratch/server/server.tar"
  bash tests/o2switch/server-site-test.sh "$scratch/server/server.tar"
)
```

While the first switch is on, the [rehearsal of the upgrade](#rehearsing-the-upgrade-and-rollback) also has the server in its new release. The browser then plays the game beside it, and the bots must carry over as before.

### Rehearsing the upgrade and rollback

Every pull request into `develop` and every push to it releases three games in the disposable installation: the first playable game, the game at the head of `deploy-preprod`, and the new one. The first two are the exact files that players received. The first playable game kept several bots. It is artifact `ce9803a7c6d6ed2b949c2b9d72525808a0950086`, built from `914cf3692be9328b257d3c8c479bc3e7add41040`.

One browser profile first visits the new release. A second tab must refuse to start another bot and reopen the first tab’s save on retry. The rehearsal answers the session check with the same response as a host with accounts disabled. Profile offers no sign-in. All other requests must be for the page or static assets. After reload, Brain must read the same bot’s saved champion.

Two more profiles then go through the releases side by side, each in a browser of its own. Each player trains two bots in the first playable game and later chooses one. The first player chooses in the game on preprod now, and the second waits for the new release. Without the second player, a game that breaks this choice could reach preprod, and no later game could then be rehearsed.

After each change of release and each reload, the bot's name, ID, generations, scores, checkpoint and look must be exactly as they were left. So must the older bot and the profile. Only the first playable game's older rounding of two scores is allowed for.

| Release, as the log names it | First player | Second player |
| --- | --- | --- |
| The first playable game | Trains two bots | Trains two bots |
| The game already on preprod | Chooses one bot, asks the browser to remember the profile, saves a look, puts it on the bot and trains | Waits |
| The new release | Finds the same bot and look | Chooses a bot and does the same there |
| | Sees Pip in the Workshop with every reward locked, changes the look and trains | The same |
| The game already on preprod, after a rollback | Finds the new progress and the new look, then trains again | The same |
| The new release, on return | Finds the bot as the other game left it | The same |

Each player also turns sound off and hides the health bar. Those choices must stay as they are too.

If any of this fails, nothing is published. A new save format therefore needs a compatible recovery build on preprod first, or [a reset that the owner agreed to](#resetting-every-brain). Never convert a newer save back automatically, clear storage or ask players to erase a bot to recover.

One set of scripts plays every release: [play-preprod.mjs](../tests/o2switch/play-preprod.mjs), and the journey's [deck.mjs](../frontend/verification/journey/deck.mjs), [guest.mjs](../frontend/verification/journey/guest.mjs) and [workers.mjs](../frontend/verification/journey/workers.mjs). If a pull request changes a control that they use, make them accept both versions until the new one is on preprod. If you revert that pull request, keep the scripts that accept both.

### Resetting every brain

Sometimes a new game can't use the old brains, for example when Pip gets different jets. Such a release resets every brain on purpose, and **the owner must agree to each one**. It is announced by one line in [brain-resets.txt](../scripts/brain-resets.txt), the full ID of the `deploy-preprod` artifact that preprod serves just before.

The rehearsal then proves the reset instead of the carry-over:

| Release, as the log names it | First player, with a trained bot | Second player, who comes from the first playable game |
| --- | --- | --- |
| The new release | Finds a fresh bot with the same name and plan, and a sentence that says why. The old bot stays stored, byte for byte. | The same, with the name of the bot trained last |
| | Trains at once. The new bot has the old look and survives a reload. The profile, display and sound choices are as before. | Trains at once, then saves a profile, those choices and a look |
| The game already on preprod, after a rollback | Sees the new bot, but **Next level** says that this version can't use it. Nothing changes. | The same, then keeps the new bot inactive and trains an older one |
| The new release, on return | Finds the new bot and trains it | Finds the older bot set aside, chooses the new one and trains it |

**One line works once.** The [rule](../scripts/brain-resets.sh) compares this list with the one in the source of the game on preprod:

| The list in this commit | What the rehearsal does |
| --- | --- |
| The same as in the game on preprod | Every trained bot must carry over, as in any ordinary release |
| One line more, and it names the game on preprod | Proves the reset. It also runs the ordinary rehearsal, which must refuse this game because trained bots don't carry over. |
| Anything else, such as a missing line, a shortened ID or two new lines | Stops before the build |

Once the release is published, the game on preprod has the line too, so the next release must carry bots over again. Don't remove the line afterwards. It tells later rehearsals that bots from before the reset are too old, so those players must find a fresh bot in every later game.

To prepare a reset:

1. Finish the new game first. It must set old bots aside by itself, as the table says. The older game can't be changed any more, so a new save must make its engine answer with `incompatible Pip checkpoint` or `unsupported Pip checkpoint version`. Players see the clear message only then.
2. Add the line at the end of the list:

   ```bash
   git fetch origin deploy-preprod
   git rev-parse FETCH_HEAD
   ```

3. In the pull request, name that artifact and the owner's agreement, and say what players keep and lose.

If another game is published before yours, CI stops and asks for its ID. Check that the reset is still wanted, then replace the line.

A pull request that only reverts such a release can't pass, because the bots trained since then would be lost. Fix the new game instead. In an emergency, [go back on the host](#roll-back-preprod): players keep every bot, but can't train the new ones there.

### If the rehearsal fails

Preprod keeps the game it has, so players notice nothing. Every way out is a rerun or an ordinary pull request. Nobody needs the host. Never push to `deploy-preprod` by hand or switch the rehearsal off.

| What the log shows | What to do |
| --- | --- |
| A download, an install or a timeout failed | Choose **Re-run all jobs** on the newest `develop` run. |
| `deploy-preprod has moved since the save rehearsal` | The same. Another run published first, so saves must be rehearsed from that game. |
| `brain-resets.txt`, followed by a reason | Follow [Resetting every brain](#resetting-every-brain). The list is wrong, or it names another game than the one on preprod. |
| The script can't find a control that a player can see and use | Fix the script in a pull request, so that it accepts both the old and the new control. Merging the fix publishes the game. |
| `Stopped`, while playing **the game already on preprod** | First check that an unrelated pull request stops there too. If only this one does, make its scripts accept both the old and the new control. Otherwise skip that game once, as described below. |
| `Stopped`, while playing **the new release** | Fix the new game. If it says that a trained bot did not carry over, players would lose their bots. |
| `Stopped`, while playing **the game already on preprod, after a rollback** | Fix the new game. It left a save that the other game can't use, so players would lose progress after a rollback. **Never skip a game for this.** |

The script prints a `Now playing` line for each release. The last three rows assume that a rerun stops in the same place and that the script itself is right.

When it stops, it also prints each open page's address, visible headings and errors, and saves a picture. The run keeps the pictures for a week in its `stopped-play` artifact. `NO ANSWER` means that the page was probably frozen. A player whose whole browser died gets no lines. For a frozen page, Playwright writes `waiting for locator` and nothing more, as if the control were missing.

If the game already on preprod can't be played, every pull request fails, even one that reverts the new game. A host rollback doesn't help, because the rehearsal starts from the `deploy-preprod` branch. **Skipping a game leaves its saves untested, so the owner must agree each time.**

1. Find the two artifacts:

   ```bash
   git fetch origin deploy-preprod
   git rev-parse FETCH_HEAD                               # skipped
   git log --format='%H %s' FETCH_HEAD -- public | head   # older: the second entry
   ```

   Each entry in that list is a different game. If the second one can't be played either, take the third.

   **A release that reset every brain can't be skipped.** CI refuses an older game from before the reset, because the bots trained since then would never be rehearsed. Change the script so that it can play that release instead.
2. Work in the pull request that fixes or reverts the broken game. In [build-preprod.sh](../scripts/build-preprod.sh), put both full IDs in the line `skipped='' older=''`. Name the skipped game and the owner's agreement in the description. Don't merge the line without the fix: it would publish nothing and could then skip saves for an unrelated game.
3. Merge it. CI follows the bots from the older game to the new one, shows a warning that names the skipped artifact, and publishes as usual.

The line stops applying once preprod has a newer artifact. CI then prints a notice until a pull request empties it.

### Test locally

Use Linux with Git, PHP 8.3, Docker and the [game build prerequisites](training/build.md). Run from the repository root. The build uses the last commit, or the one you name after the directory, and leaves out uncommitted changes. The production fixture works independently with `bash tests/o2switch/site-test.sh production`. The preprod fixture needs Playwright's Chromium system libraries. Both fixtures publish to disposable local repositories and run Apache on loopback.

```bash
(
  set -euo pipefail
  scratch=$(mktemp -d)
  trap 'rm -rf -- "$scratch"' EXIT
  export RUSTUP_TOOLCHAIN=1.85.0 PLAYWRIGHT_BROWSERS_PATH="$scratch/browsers" CHROME_BIN=''
  export PLAYWRIGHT_ROOT="$scratch/arcade-tests"
  rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal --no-self-update --target wasm32-unknown-unknown
  bash scripts/build-preprod.sh "$scratch/game"
  cp -R arcade-tests "$PLAYWRIGHT_ROOT"
  npm ci --prefix "$PLAYWRIGHT_ROOT" --ignore-scripts --no-audit --no-fund
  "$PLAYWRIGHT_ROOT/node_modules/.bin/playwright" install --only-shell chromium
  bash tests/o2switch/site-test.sh preprod "$scratch/game"
)
```

If `scripts/server-release.txt` says `on`, the last command also needs the server. Run `bash scripts/build-server.sh "$scratch/server" "$scratch/game/one/frontend/generated"` before it, and add `"$scratch/server/server.tar"` at its end.

## How a release goes live

1. GitHub Actions runs [`ci.yml`](../.github/workflows/ci.yml) on a push to `develop` or `main`. If every check passes and the commit is still the head of its branch, it publishes the artifact with the workflow's own short-lived token. It skips a `develop` commit that would change nothing on preprod. Pull requests never publish to a deployment branch.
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

The game itself needs no Node, database, PHP web application or environment file.

[The server](#the-server-beside-the-game) also needs these before the host's switch is turned on:

- PHP 8.3 for the website too, not only on the command line, with the extensions `ctype`, `iconv` and either `pdo_mysql` or `nd_pdo_mysql`. The second is better, because only with that one does [a request stop waiting](../backend/README.md#on-the-host) for a database that hangs.
- A database of MariaDB 10.6 or newer, and a private settings file for each site. Follow [Set up a new server](../backend/README.md#set-up-a-new-server) and its template, [.env.example](../backend/.env.example). Preparing them doesn't change what the site serves.
- The [control files from this version](#update-the-controller) or a newer one.
- Before the monthly challenge opens: Node 24 and `prlimit`, both where [Engine.php](../backend/src/Challenge/Engine.php) looks for them. See [Before the first official flight](#before-the-first-official-flight).
- Room for five copies of the site: about 180 MB, and 27,000 files and folders. One takes 36 MB, with 5,400 of them. Three are the releases that it keeps. The other two are the new release and the files that it's copied from.

`control server check` tries the settings, the database, the mail account and the folders for sessions and limits, sees whether [the job](#the-servers-job) runs and whether bots can fly, and says what is still missing. It releases nothing and works with the host's switch off. It can't check the website's PHP. The first release does that, because `/api/health` must answer.

## Health check

Two read-only `GET` requests over HTTPS with a valid certificate. They change nothing and need no login. A release with the server gets a third.

| Request | Healthy answer |
| --- | --- |
| `/release.txt` | 200, and the body is exactly the active release ID, which starts with the deployed source commit |
| `/` | 200, and the body contains `<html` |
| `/api/health`, only with the server | 200, `{"status":"ok"}`, and the `X-Release-Id` header is the active release ID |

```bash
host=preprod.darwins-drones.starbugstone.com
curl --fail --silent --show-error "https://$host/release.txt"
curl --fail --silent --show-error "https://$host/" | grep -c '<html'
```

Dot's temporary `holding/public` and the bootstrap page have no `release.txt`. A successful release of the `site/` holding page does have one and can pass health checks after rollback.

The controller makes only these requests, so it doesn't notice a game that loads but can't be played. After a preprod release, check that `/release.txt` starts with [the last commit that changed the game](#how-a-game-reaches-preprod), then check the HTTPS redirect and robots header. Then use a fresh browser profile with English controls and site storage enabled.

1. In **Training**, open **Plan**. Set **Pilots per generation** to 16 and **Generations** to 1. Select **Start training** and wait for **Training complete**.
2. Open **Bot** by selecting Pip in the dock or the **Bot** tab below the cave. Wait for **Saved here**. Note the name, ID suffix and lifetime generation count.
3. In **Results**, select **Open the full record** and expand **Results by generation**. Note the score row. Select **Back to training**, reload and check the same bot and scores.
4. From **Bot**, open **Brain**. Check that **Saved champion** shows the same bot ID suffix and generation. The network should appear without a new request.
5. Open **Workshop**. Pip should turn in 3D, and all three rewards should be locked.

### Roll back preprod

Rolling back the files leaves browser saves in place. It leaves the server's database as it is too, so [older releases must work with newer tables](../backend/README.md#change-the-database). There are two ways.

**Revert the pull request.** This is the usual way, and it needs nobody on the host. Revert it on `develop` like any other change. CI builds the earlier game again, rehearses saves from the current game to it and publishes it. It works for a game of any age, including one that has left the host. If its rehearsal fails, see [If the rehearsal fails](#if-the-rehearsal-fails). When the cause is a save that the earlier game can't use, fix the current game instead. That always happens after [a brain reset](#resetting-every-brain).

**Go back on the host.** This is the quickest way, but only the three latest releases are there. A change to the server alone also counts as one, even while the host ignores it, so several of the three can hold the same game. Each was rehearsed only with the one before it, so go back one release at a time. Revert the pull request afterwards, or the next release will contain the fault again.

Run each step separately in the same terminal. If any command prints `skipping`, it did nothing even if it exited with status 0. Wait for the lock to be released and retry that command before continuing.

1. List the releases. In `state.successful` the newest comes first.

   ```bash
   preprod_control() {
     /opt/alt/php83/usr/bin/php "$HOME/apps/darwins-drones-preprod/control/deploy.php" \
       "$HOME/apps/darwins-drones-preprod/control/config.json" "$@"
   }
   preprod_control status
   ```

2. Put the full ID of the release after `current` in that list between the quotes, then go back to it. This pauses polling.

   ```bash
   fallback_id=''
   preprod_control rollback "${fallback_id:?Copy a release ID from state.successful}"
   ```

3. Run `preprod_control status` again. `current` must be that ID and `enabled` must be `false`. From outside the host, `/release.txt` must show the same ID. Then follow the numbered [health check](#health-check) steps in a fresh browser profile.
4. Run `preprod_control enable`. The host doesn't return to a commit it has already tried, so it keeps the earlier game until CI publishes the next one.

Leave `main`, production, the document roots and both cron jobs alone. Never push an old artifact to `deploy-preprod` by hand.

## Install a target

Do preprod first, and production only once preprod works. Run this in cPanel's Terminal once the target's artifact branch exists on GitHub. Keep that Terminal open until the end. In a new one, run the first four lines of step 1 and the first line of step 3 again.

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
| Try the server's settings | `control server check`. It shows no value, and changes nothing on the site. |
| See why emails don't leave | `tail "$project_root/logs/job.log"` |
| Find out whether a proxy hides your visitors | `control server visitor`, once before accounts open. It gives you a link to open on your phone, then on your computer. |
| See or change the server's switch | `control server`, `control server on` or `control server off`. It can't change while another command runs. See [The server beside the game](#the-server-beside-the-game). |
| Update the controller | [One block](#update-the-controller), once for each target |
| Remove a target | Delete its cron job, switch the document root back to `holding/public`, then delete everything in `$project_root` except `holding/`, and `$project_checkout`. The other target is unaffected. |

If a push changes nothing, look at the CI run first, then `control status` and `logs/cron.log`: polling is off, CI failed, or that commit already failed once.

### Update the controller

The host runs its own copy of the control files, and a deployment never replaces it. After a change in `scripts/o2switch` reaches the target's `deploy-` branch, update that copy. The site stays up, and nothing breaks if you wait.

Open **Terminal** in cPanel and paste this whole block. For production, change its first line. It's safe to paste it again. Don't paste this while a rollback is meant to stay, because it turns updates back on:

```bash
target=preprod      # or: target=production
files=3812fc2ecbfae548c48cd3e3b14edc84788294a5
project_php=/opt/alt/php83/usr/bin/php
project_root="$HOME/apps/darwins-drones-$target"
project_checkout="$HOME/repositories/darwins-drones-$target"
kept="$project_root/control/before-$files"
control() { "$project_php" "$project_root/control/deploy.php" "$project_root/control/config.json" "$@"; }
ask() { while said=$(control "$@" 2>&1); [[ "$said" == *"Another deployment"* ]]; do echo "$said"; sleep 5; done; echo "$said"; }
result="PROBLEM: copy the lines above"
new=$(mktemp -d)
ask disable
git -C "$project_checkout" fetch --quiet origin "deploy-$target"
if [ "$(git -C "$project_checkout" rev-parse FETCH_HEAD:installer)" != "$files" ]; then
  result="STOP: other files than expected"
elif git -C "$project_checkout" archive "$files" | tar -xf - -C "$new" &&
  { [ -d "$kept" ] || { mkdir -p "$kept.new" && cp -p "$project_root"/control/*.{php,sh} "$kept.new" && mv "$kept.new" "$kept"; }; } &&
  bash "$new/install.sh" "$target" "$project_php"; then
  ask status > /dev/null
  if [[ "$said" == *'"status": "success"'* ]]; then ask deploy; else ask retry; fi
  ask status > /dev/null
  release=$said
  if [ -e "$project_root/state/server" ]; then
    bash "$project_root/control/run.sh" "$project_php" job
    ask server check
    [[ "$said" == *"Job: ok"*Ready* ]]
  else
    ask check
    [[ "$said" == *"Git access works"* ]]
  fi && [[ "$release" == *'"status": "success"'* ]] && result="GOOD: the update is done"
fi
rm -r "$new"
ask enable
ask status
echo "$result"
```

If the newest release isn't online yet, the block publishes it first, even if that failed before. That can take three minutes. **If the Terminal closes before the end, paste the block again.** Until then, no new version reaches the site. The last line is the result:

| Result | Meaning |
| --- | --- |
| **GOOD** | The update is done. If the server is on, its job runs too. A line with **WARNING** above it has nothing to do with this update, but settle it before accounts open. |
| **PROBLEM** | The lines above it say what is wrong. If it's only the mail settings, the update itself is done. The site goes on as before. |
| **STOP** | The branch holds other control files than this guide, so nothing was installed. Wait until CI has published this version, then paste the block again. If it still says STOP after an hour, ask for a newer block. |

Above the result, `enabled` must be `true`. The value of `files` is the ID of this version's control files, which covers every one of them. In a clone of this repository, `git rev-parse COMMIT:scripts/o2switch` prints it for any commit.

To undo it, put the old files back. In a new terminal, run the lines of the block from `target=` to `control()` again. The `rm` line pauses polling without the new controller, which may be the part that is broken:

```bash
rm -f "$project_root/state/enabled"
cp -p --remove-destination "$kept"/* "$project_root/control/"
control check
control enable
control status
```

`enabled` must be `true` at the end. Each version of the control files has its own folder with the files from before it, so pasting the block twice keeps the right ones. Files from before the server existed publish the game alone, even if the server is on.

### Check a production release

**Production currently serves the holding page.** [CI](../.github/workflows/ci.yml) packages the game and server only for `develop`. Until the owner approves a production game release and CI ships its server, expect `CI doesn't ship the server yet` on production. Stop there. Changing PHP, the host switch or `.env.local` cannot add a missing server to a release.

Once CI ships the server, use the same check on each site. Test preprod first.

1. For a first installation, [create the site's settings file](../backend/README.md#set-up-a-new-server) from [the example](../backend/.env.example). Production needs its own database, database user and `APP_SECRET`. Keep `shared/.env.local` private (mode 600). On an upgrade, preserve the existing secrets and compare the setting names with the example.
2. On o2switch use `APP_ENV=prod` on both sites. Leave `NODE_BIN` and `SITE_URL` empty to use the site's defaults. Leave `APP_DEBUG` out. For the first release set `ACCOUNTS_ENABLED=0`, `CHALLENGE_ENABLED=0` and `ADMIN_CAN_COMPETE=0`. [Opening accounts](opening-accounts.md#production) is a separate step. An empty `ACCOUNT_TEST_EMAIL` permits public registration when accounts are enabled.
3. In cPanel Terminal run this block. Change only the first line to `target=production` for production. It checks the newest server package from CI without publishing it, changing any switches or sending email.

```bash
target=preprod
project_root="$HOME/apps/darwins-drones-$target"
project_php=/opt/alt/php83/usr/bin/php
"$project_php" "$project_root/control/deploy.php" "$project_root/control/config.json" server check
```

| What you see | What to do |
| --- | --- |
| The first line names the wrong site, a database belongs to another site, or a database you use is reported empty | Stop. Check the target folder and `DATABASE_NAME` before any release or migration. |
| `Site: darwins-drones-production`, `Flights: ok.` and `Ready.` | The production check passed. On preprod the site name must be `darwins-drones-preprod`. For the first release, confirm the empty database is the intended one. |
| `The host sets a zero core limit. It can still receive a filtered crash report.` | Expected on a host that enforces zero. No setting or support request is needed. The worker checked the filter and ran the three practice flights. |
| A flight limit or filter failed, Node failed to start, or the calculations differ | Keep `CHALLENGE_ENABLED=0`. Follow [the diagnostics](#before-the-first-official-flight). A closed challenge can still give a final `Ready.` for the rest of the site. Require `Flights: ok.` before opening a race. |
| `NOT READY`, a warning or a nonzero exit | Resolve the named problem and repeat the check. If a settings edit caused it, restore that site's previous values. |

After deployment, [verify the live release](#health-check). The commit in `/release.txt` must match the intended source and the full release ID must match `X-Release-Id` on `/api/health`. Check the job again after cron has run. If deployment failed, inspect `control status` and the last line of `logs/cron.log`. [Retry](#maintenance) only after fixing the cause. A failed commit is not retried automatically.

### Before the first official flight

Run this in cPanel Terminal on preprod first. For production change only the first line to `target=production`. It shows no setting, and leaves nothing behind but an empty file, `shared/server/flight`. The server uses that one so that only one bot flies at a time. The challenge stays closed, whatever the block says. Open a **Terminal** in cPanel, paste it, press Enter, and send everything that it prints to whoever helps you.

```bash
target=preprod
project_php=/opt/alt/php83/usr/bin/php
project_root="$HOME/apps/darwins-drones-$target"
echo '== 1. Node'
ls -d /opt/alt/alt-nodejs*/root/usr/bin/node
/opt/alt/alt-nodejs24/root/usr/bin/node --version
echo '== 2. May PHP start programs?'
"$project_php" -r 'echo "disable_functions: ", ini_get("disable_functions") ?: "none", PHP_EOL; foreach (["proc_open", "proc_terminate", "proc_close"] as $name) echo $name, function_exists($name) ? ": yes" : ": NO", PHP_EOL;'
echo '== 3. What limits does the host set?'
/usr/bin/prlimit
echo '== 4. Where do crash reports go?'
cat /proc/sys/kernel/core_pattern
echo '== 5. System and memory'
uname -sr
grep -E '^Mem(Total|Available)' /proc/meminfo
echo '== 6. What can other accounts see?'
stat -c '%a' "$project_root/shared"
grep ' /proc ' /proc/mounts
echo "Programs of other accounts that this one sees: $(find /proc -maxdepth 1 -name '[0-9]*' ! -user "$(id -u)" 2> /dev/null | wc -l)"
echo '== 7. Practice flights, and the rest of the server'
"$project_php" "$project_root/control/deploy.php" "$project_root/control/config.json" server check
```

| Part | What it should say |
| --- | --- |
| 1 | A line that ends with `alt-nodejs24/root/usr/bin/node`, then a version from 24 on |
| 2 | Three times `yes` |
| 3 | Under `HARD`, at least 10 for `CPU` and 1,000,000,000 for `DATA`, or unlimited. A `CORE` limit of zero is fine if the worker can filter crash reports. Part 7 tests the limits together. |
| 4 | A leading vertical bar means Linux can send reports to a program even at zero. The worker uses one byte to prevent that when possible. When the host caps it at zero, the host may receive [filtered crash reports](../backend/README.md#the-monthly-challenge). |
| 5 | Linux 4.7 or newer, and at least 100,000 kB available. A flight needs about 60 MB. **On an older Linux, our limit of 1 GB hardly works,** because it leaves out most of the memory that Node takes. Then only Node's own limits, and the host's for the whole account, hold a flight back. |
| 6 | First `750` or `700`, so that no other account can open the folder. Then it's best if the line about `/proc` has `hidepid=1` or `hidepid=2` in it, or if the number is 0. Otherwise another customer on the same machine may see how long Node computes, and so how long a failed bot flew. That tells roughly how far away a wall is. |
| 7 | A line that starts with `Flights: ok.` It compares three practice flights with the game, digit by digit. The next line tells you if crash reports are filtered. A warning appears if the three flights took more than half a second. |

If the filter check failed, run this in the same Terminal. It changes only the temporary shell's filter. A working filter prints `00000000`. A failure means the process cannot set or verify the filter. Keep the challenge closed and save the error for diagnosis. If the filter works, compare the other limits in part 3 and check the Node path in part 1.

```bash
/bin/bash -ec 'printf 0 > /proc/self/coredump_filter; read -r mask < /proc/self/coredump_filter; printf "%s\n" "$mask"; [[ $mask == 00000000 ]]'
```

**A cron job can have other limits than the Terminal.** Then the first test race shows it: no bot flies, and `logs/job.log` says why.

## Where the files come from

`controller.php` is `deploy.php` from the private repository `Starbugstone/test-auto-deploy` at commit `9e94f20`, with three fixes made here:

- It refuses links that could take a build outside its own folder. The original wrote `release.txt` before it looked, so a link with that name could change a file outside the release.
  - **`custom`, which this project uses:** the [build step](../scripts/o2switch/build.sh) copies into a new, empty folder and keeps links as links, so it can't write through one. The controller then checks the public files before it writes to them.
  - **The two Vite profiles:** Composer, npm and the build follow links. Before the first of them runs, no link in the commit may lead out of it or to nothing, and the frontend and backend must be real folders. The build's output is checked again before it is copied. The Symfony profile then moves the backend into the release, so its links are checked once more from there, including those that Composer or the build made. Replace links from the backend to the rest of the repository with real files. The original published files from a linked frontend folder.
- It deletes only old release logs. The original could also delete `cron.log` and `control.log`.
- It moves `control.log` to `control.log.previous` above 1 MB, as `run.sh` does for `cron.log`. The original stopped recording there for good at 2 MB.

`deploy-test.php` comes from the same commit and has extra tests for these fixes. `health-test.php` is an unchanged copy. `run.sh` also starts [the server's job](#the-servers-job). The other sites need the fixes too, so make them in that repository before you copy a newer version here.

The other o2switch sites build on the host and look up CI with a GitHub token. [`deploy.php`](../scripts/o2switch/deploy.php) replaces those two steps here, so the host needs neither a token nor the project's sources. It also adds [the server](#the-server-beside-the-game), and leaves `controller.php` as it is.
