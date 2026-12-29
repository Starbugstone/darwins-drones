---
name: verify-arcade-ui
description: Verify the Darwin's Drones fictional arcade UI in a local browser, using a disposable Apache preview and the repository's Playwright harness. Use when a change touches arcade/, arcade-tests/ or local-arcade/, or when asked to prove the arcade menus, settings, Studio tile gallery, demo profiles, demo standings, fixed replay or results, or their keyboard, contrast and mobile behaviour. Not for the simulation engine, training or hosting.
---

# Verify the arcade UI

The arcade is a static site of mock screens. Every pilot, time and result is invented, and nothing leaves the browser. This skill serves a disposable copy of it on localhost, drives it as a player would and keeps the proof.

## Scope

In scope: the menus and settings, the Studio gallery, demo profiles and standings, the fixed replay and its result, and their accessibility.

Out of scope: the simulation engine, training or evolution, real drone algorithms, physical flight or targeting, hardware, weapons and security exploitation. Do not use live sites, real accounts, credentials or deployment tools. A pass here says nothing about any of them.

## Prerequisites

Run the commands from the repository root. The first shows what is missing and starts nothing.

```sh
V=.agents/skills/verify-arcade-ui/scripts/arcade-verify.sh
"$V" doctor
```

You need Bash, `curl`, `flock`, `sha256sum`, Node 22 or newer with npm, and Docker with Compose v2 running on this machine. The UI arrives in stages, so a checkout may hold only part of it:

| Missing | What you can still verify |
| --- | --- |
| `arcade/` | Nothing. Report the run as blocked. |
| `local-arcade/` or `arcade-tests/` | Nothing in a browser. Report the run as blocked. |
| `arcade/tiles/` or `arcade/club/` | The shell without them: smoke `solo` and probes `shell`, `replay` and `a11y`. Smoke `tiles` or `club` also runs if its folder is there. |

Never write or copy in a missing folder to get past this check. If the folders sit in another assembled checkout that you were asked to verify, set `ARCADE_ROOT` to its path for `doctor` and `launch`.

## Launch

```sh
"$V" launch
```

Launch copies `arcade/`, `local-arcade/` and the harness into a new temporary directory and starts the project's own `./preview arcade` there. That preview names its Compose project after its path, so this run gets its own container, network, volume and free loopback port. A preview already open for the checkout is left alone, and several runs can coexist.

The run is ready when launch exits 0 and its last lines are `RUN=…` and `EVIDENCE=…`. By then the container is healthy, PHP answers and the page matches the copied source. Set both values:

```sh
RUN=<path after RUN=>
EVIDENCE=<path after EVIDENCE=>
```

If launch fails or is interrupted, it exits with an error and removes what it started. After an interruption, give it up to a minute: it lets the current Docker command end first. Only a forced kill can leave a run behind; the `starting` line gives the path to clean.

The first launch on a machine downloads the `php:8.3-apache` image.

The copy is a snapshot. After you edit the UI, clean this run and launch again.

## Doctor

```sh
"$V" doctor "$RUN"
```

This is read-only. It checks that the healthy container and port belong to this run, that the page is this run's copy, and that the source has not changed since launch. `smoke` and `probe` check it first and refuse to drive anything else.

## Drive

`smoke` runs the repository's harness, `arcade-tests/smoke.mjs`. `probe` runs [probe.mjs](scripts/probe.mjs), which covers journeys the harness does not. Without a name, each runs everything this checkout supports.

```sh
"$V" smoke "$RUN"            # or one of: solo composed tiles club
"$V" probe "$RUN"            # or one of: shell replay studio profile a11y
```

Only one command can use a run at a time. To drive in parallel, launch another run.

Read the [feature map](features/README.md) to choose commands for a change. For a full proof, run both without a name.

The harness uses its pinned Playwright version. If `arcade-tests/node_modules` lacks it, the locked packages are installed inside the run. For the browser, choose one:

- Use the pinned Chromium if Playwright already has it. There is nothing to set.
- Set `CHROME_BIN` to an installed Chromium. Say which version you used, because it may behave differently.
- Run `"$V" browser "$RUN"` to download the pinned build into the run. Prefer this to `npx playwright install`, which can delete browsers that other projects use from the shared cache.

If Chromium needs system libraries that are not installed, report the run as blocked. Do not change the host.

To explore by hand, open the URL launch printed. Use roles and visible names, as the map does.

## Evidence

Everything is saved in `$EVIDENCE`, a new folder under `arcade-tests/screenshots/`, which Git ignores. Set `ARCADE_EVIDENCE` before launch to use another parent folder, for example when the worktree will be deleted.

| File | Shows |
| --- | --- |
| `source.txt` | Revision, uncommitted files and a checksum of every file under test |
| `smoke-*/`, `probe-*/` | Full-page screenshots, and `console.log` ending with the exit code. No exit line means the drive was interrupted |
| `probe-*/*.aria.txt` | What assistive technology receives on the same screen |
| `probe-a11y/report.txt` | Tab order and contrast for each screen and width |
| `server.log` | Apache log, saved during clean |

A valid proof meets these standards:

- The command exited 0, and you opened the screenshots. Passing assertions cannot tell you that a screen looks wrong.
- It drives visible controls. Do not set `localStorage`, `sessionStorage` or module state to reach a screen.
- It shows the action and its result. For stored choices, that includes a reload.
- It covers every entry point the map lists for the feature. Name any you skipped and why.
- A failure is reported with its output. Do not loosen an assertion to get a pass.

## Cleanup

Always clean up, including after a failed drive. Let `smoke`, `probe` or `browser` finish first, or stop it. Clean refuses while any of their processes is still running, and changes nothing.

```sh
"$V" clean "$RUN"
ls "$EVIDENCE"
```

Clean removes this run's container, network, volume and temporary directory, then checks that no container, network or volume remains. It never removes images, prunes Docker, stops processes by name or deletes evidence. If removal fails, it keeps the directory so you can retry. Do not replace it with `./preview stop` or `./preview clean` in the checkout, because that would close someone else's preview.

If `RUN` is lost, look for `arcade-verify.*` in your temporary directory. Its `run.txt` names the checkout it came from. Clean only runs you started.

In your report, give the revision, commands, results, evidence folder and anything you left in place, including a newly downloaded image.
