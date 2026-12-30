---
name: verify-arcade-ui
description: Verify the Darwin's Drones mock arcade screens in a local browser, using a disposable Apache preview and the repository's Playwright harness. Use when a change touches arcade/, arcade-tests/ or local-arcade/, or when asked to prove the arcade menus, settings, Studio tile gallery, demo profiles, demo standings, fixed replay or results, or their keyboard, contrast and mobile behaviour. Never proof that the playable game works. For the real Vue game (training, saves, recorded flights) use verify-playable-game.
---

# Verify the arcade UI

The arcade is a static site of mock screens. Every pilot, time and result is invented, and nothing leaves the browser. This skill serves a disposable copy of it on localhost, drives it as a player would and keeps the proof.

**This is not the game.** The playable game is the Vue app in `frontend/`, which preprod serves. Its training, saves and recorded flights belong to [verify-playable-game](../verify-playable-game/SKILL.md). Report a pass here as "mock arcade passed".

## Scope

In scope: the menus and settings, the Studio gallery, demo profiles and standings, the fixed replay and its result, and their accessibility.

Out of scope: the playable game, any hosted address, the simulation engine, training or evolution, real drone algorithms, physical flight or targeting, hardware, weapons and security exploitation. Do not use live sites, real accounts, credentials or deployment tools. A pass here says nothing about any of them.

## Prerequisites

Run the commands from the repository root. The first shows what is missing and starts nothing.

```sh
V=.agents/skills/verify-arcade-ui/scripts/arcade-verify.sh
"$V" doctor
```

For browser runs, use Bash, `curl`, `flock`, `sha256sum`, Node 22 or newer with npm, Chromium and a local Docker daemon with Compose v2. `doctor` checks the Node major version. The [unit tests](../../../arcade-tests/README.md#unit-tests) need Node 22.7 or newer for automatic ES module detection.

A passing `doctor` does not guarantee offline readiness. Launch may pull `php:8.3-apache`, and the harness may need packages or a browser download. If these are unavailable offline, report the affected checks as blocked.

Use the `modes` line to see which smoke checks the checkout supports.

| Missing | What you can still verify |
| --- | --- |
| `arcade/` | Nothing. Report the run as blocked. |
| `local-arcade/` or `arcade-tests/` | Nothing in a browser. Report the run as blocked. |
| `arcade/tiles/view.js` or `arcade/club/view.js` | Smoke `solo` and probes `shell`, `replay` and `a11y`. Each available `view.js` also enables its standalone smoke mode. |

Never write or copy in a missing folder to get past this check. If the folders sit in another assembled checkout that you were asked to verify, set `ARCADE_ROOT` to its path for `doctor` and `launch`.

## Launch

Before launch, note the running containers with `docker ps`. For a disposable checkout, set `ARCADE_EVIDENCE` to a persistent parent directory outside it.

Save stdout, stderr and the command's exit status for both launch and cleanup. An unchecked pipe to `tee` can hide a failure by reporting only the exit status of `tee`.

```sh
launch_status=0
"$V" launch || launch_status=$?
echo "launch exit $launch_status"
```

Launch copies `arcade/`, `local-arcade/` and the harness into a new temporary directory and starts the project's own `./preview arcade` there. That preview names its Compose project after its path, so this run gets its own container, network, volume and free loopback port. A preview already open for the checkout is left alone, and several runs can coexist.

Wait for exit 0 and the final `RUN=…` and `EVIDENCE=…` lines. Set both variables to the printed paths, quoting each value. Save the launch receipt with your operator or session ID, the `starting` path, checkout, Compose project, assigned URL and evidence directory. Keep a copy of the run metadata alongside it.

```sh
cp "$RUN/run.txt" "$EVIDENCE/run.txt"
```

After a successful launch **you own cleanup**, even if a later command fails or is interrupted. Clean before moving the run or removing the checkout. After edits, launch a fresh copy.

On failure or interruption during launch, the launcher attempts cleanup once the current command ends. A forced exit or removal error can leave resources behind. Check the final output and follow [Cleanup](#cleanup) if removal is unconfirmed.

## Doctor

```sh
"$V" doctor "$RUN"
```

This read-only check matches the healthy container, port and served index to the run and compares `arcade/`, `local-arcade/`, `smoke.mjs` and `probe.mjs` with the checkout. It does not compare the installed packages. `smoke` and `probe` repeat the check before driving.

## Drive

`smoke` runs the repository's harness, `arcade-tests/smoke.mjs`. `probe` runs [probe.mjs](scripts/probe.mjs), which covers journeys the harness does not. Without a name, each runs everything this checkout supports.

```sh
"$V" smoke "$RUN"            # or one of: solo composed tiles club
"$V" probe "$RUN"            # or one of: shell replay studio profile a11y
```

Each drive starts with a fresh browser context. `smoke`, `probe`, `browser` and `clean` share an exclusive lock. Launch a separate run per concurrent job.

The probes wait at most five seconds for each step, so a busy machine can cause a timeout. Run that probe again alone and report both attempts.

Read the [feature map](features/README.md) to choose commands for a change. For a full proof, run both without a name.

The harness pins Playwright 1.61.1. It reuses copied dependencies if `npm ls playwright` succeeds and otherwise runs `npm ci` inside the run. Choose one browser option.

- Use the pinned Chromium if Playwright already has it. Run `unset CHROME_BIN` first, because a value left in your shell replaces it.
- Set `CHROME_BIN` to an installed Chromium. Say which version you used, because it may behave differently.
- Run `"$V" browser "$RUN"` to download the pinned build into the run. Prefer this to `npx playwright install`, which can delete browsers that other projects use from the shared cache.

If Chromium needs system libraries that are not installed, report the run as blocked. Do not change the host.

To explore by hand, open the URL launch printed. Use roles and visible names, as the map does.

## Evidence

The default evidence parent is the Git-ignored `arcade-tests/screenshots/`. Add the following to `$EVIDENCE` yourself.

- Launch and cleanup receipts, exact commands, selected modes and probe groups, skips and reasons, failures, retries and visual review status.
- Actual Node, npm, Playwright and Chromium versions and the running preview's image ID or digest. Collect these before cleanup and mark unknown versions explicitly.

| File | Shows |
| --- | --- |
| `source.txt` | Git revision and scoped status when available, plus SHA-256 checksums of the copied site, preview and harness files excluding `node_modules` |
| `smoke-*/`, `probe-*/` | Screenshots and `console.log` per attempt. A missing final `exit` line leaves the result incomplete |
| `probe-*/*.aria.txt` | Playwright ARIA snapshots. Record any screen reader testing separately |
| `probe-a11y/report.txt` | Tab order and sampled contrast by screen and width. Review flagged items and screenshots |
| `server.log` | Preview log captured before removal. It cannot confirm cleanup |

The checksums omit the launcher and unit tests. For an assembled archive, also keep its digest. An empty change list outside Git cannot establish a clean checkout.

A valid proof meets these standards:

- The command exited 0, and you opened the screenshots. Passing assertions cannot tell you that a screen looks wrong.
- It drives visible controls. Do not set `localStorage`, `sessionStorage` or module state to reach a screen.
- It shows the action and its result. For stored choices, that includes a reload.
- It covers every entry point the map lists for the feature. Name any you skipped and why.
- A failure is reported with its output. Do not loosen an assertion to get a pass.

## Cleanup

If the session was interrupted, match your saved `starting` path and launch details against that directory's `run.txt` before restoring `RUN`. Compare the checkout, evidence path, project and URL where recorded. A shared account, checkout or directory name alone cannot establish ownership. Leave ambiguous runs untouched and report them.

Clean the exact run you started. If the lock is busy, wait for the command and its children to finish or stop only your own drive, then retry.

```sh
clean_status=0
"$V" clean "$RUN" || clean_status=$?
echo "clean exit $clean_status"
docker ps
```

Clean removes the project's container, network and cache volume, checks for remaining resources by Compose project label, then removes the temporary directory. If project removal fails, keep the directory in place for retry. Clean takes only the exact `RUN` path that launch printed. It refuses links and other spellings of it, and a folder that launch did not make or that was copied, moved or replaced since. Leave such a folder and report it. Never substitute checkout preview commands, prune Docker or clear shared images or caches.

For the cleanup receipt, confirm exit 0 and the `removed` and `kept` paths. Successful project-label queries are normally silent when no resources remain. Inspect stderr for Docker errors. Any query error makes the resource check inconclusive, even if `clean` exited 0.

Compare running containers with your starting list. Report the revision, results, evidence path and any leftovers. List any newly retained preview image separately.
