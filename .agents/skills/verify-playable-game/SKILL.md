---
name: verify-playable-game
description: Verify the real playable Darwin's Drones game, the Vue app in frontend/ with its Rust and Wasm engine, by building the web and offline versions in a disposable folder and playing them in Chromium. Use when a change touches frontend/, engine/, workshop-preview/ or profile-preview/, or when asked to prove that training, saving, reloading, resuming, recorded flights, the network view, French, mobile or 2D graphics work in the game. Not for the mock arcade screens (verify-arcade-ui) or the live site.
---

# Verify the playable game

The game trains Pip pilots in a browser worker, saves them in IndexedDB, plays back their recorded flights and shows the network inside the best one. This skill builds it from your checkout, including uncommitted edits, plays it as a player would and keeps the proof.

## Pick the right check

| You need to prove | Run | It does not prove |
| --- | --- | --- |
| The web version starts its worker, trains, saves and reloads | `web saves` | Playback, French or phones |
| The web version plays recorded flights, shows the saved network and trains a reloaded bot further | `web replay` | French or phones |
| Once open, the web version trains, saves and opens Brain, Workshop and Profile while the host refuses all requests. After a refused reload, the same saved bot returns and gains exactly one generation | `web requests` | Playback or the real host |
| Reward cards and room designs reach the worker, resume with two memories and replay on desktop and phone | `offline cards` | All earlier save formats, which need `offline memory` |
| The offline file works across desktop, phone, no WebGL, cards and older saves | `offline` | The web version's page and script |
| Node and Chromium get the same results on the scrolling courses that new bots fly | `parity --routes` | Older one-room saves, or anything on screen |
| They also agree on vertical caves and custom room plans | `parity --rooms` | The other courses, or anything on screen |
| They also agree on one-room bots, their saves and resuming them | `parity --recovery` | **Scrolling courses**, or anything on screen |
| The mock screens in `arcade/` work | [verify-arcade-ui](../verify-arcade-ui/SKILL.md) | **Anything about the game** |
| The preprod package installs, plays and rolls back | [The disposable hosting test](../../../docs/deployment.md#test-locally) | Uncommitted changes, because it builds a commit |

`arcade/`, `replay-preview/` and `presentation-preview/` show invented results. A page that says `Mock data` or `Scripted replay` is not the game.

Both builds here are for guests. For sign-in and the five private slots, use the [local account check](../../../frontend/verification/accounts/README.md#run-locally). It needs Docker and builds a separate version.

The web and offline versions share their screens but load differently, and they keep separate saves. The web version is a page and one script, which starts the training worker from its own copy. The offline version is one file. For a game change, run both.

Everything runs on localhost with new browser profiles. Never point these commands at the live site. The owner's check after a release is in the [deployment guide](../../../docs/deployment.md#health-check).

## Launch

Run from the repository root. The first command starts nothing and shows what is missing.

```sh
G=.agents/skills/verify-playable-game/scripts/game-verify.sh
"$G" doctor
launch_status=0
"$G" launch || launch_status=$?
echo "launch exit $launch_status"
```

You need x86-64 Linux, Node 24, npm, Python 3, rustup, a C compiler and network access. Docker is not needed. Launch copies the game to a new temporary directory, builds the engine and both versions there, and serves the web one on a free loopback port. If Rust 1.85.0 with its Wasm target, wasm-bindgen 0.2.100 or Playwright's Chromium is missing, launch downloads it into that directory. Your global installs stay as they are. npm uses its normal cache.

Wait for exit 0 and set `RUN` and `EVIDENCE` to the two printed paths. If launch fails, it removes what it started and keeps the `build-*.log` files. Several runs can coexist.

## Doctor

```sh
"$G" doctor "$RUN"
```

This read-only check looks at the files as they are now, not at what launch reported:

- The game, its tests and this skill's scripts, including `replay.mjs`, are the same in the checkout and in the run's copy as at launch.
- The built web and offline files are the same as at launch, with none added.
- The run's own server returns every file of the web build unchanged.

If any of these differ, clean the run and launch again. Every drive repeats the check. It does not recheck installed packages or the browser.

A pass describes your checkout. It says nothing about Apache or the live site. Preprod serves the [newest game on `develop`](../../../docs/deployment.md#how-a-game-reaches-preprod) that passed its checks.

## Drive

```sh
"$G" web "$RUN"                  # or one of: saves replay requests
"$G" offline "$RUN"              # or one of: desktop mobile fallback memory vertical cards
"$G" parity "$RUN" --routes      # scrolling courses
"$G" parity "$RUN" --rooms       # vertical caves
"$G" parity "$RUN" --recovery    # one-room saves
```

Without a name, `web` and `offline` run all their parts. With eight or more processors the parts run side by side. To limit the load, run one named part at a time.

- `web saves` runs [play-preprod.mjs](../../../tests/o2switch/play-preprod.mjs), the check that guards the preprod package.
- `web replay` runs [replay.mjs](scripts/replay.mjs), which covers what the others leave out on the web: playback, Record, Brain and a second level.
- `web requests` runs the [request check](../../../frontend/verification/web/README.md) on its own server, which counts requests and then refuses them. `replay` also fails if anything after opening asks for a file, but it turns off the browser's cache, so only `requests` can show what a returning visitor asks for.
- `offline` runs the [player journey](../../../frontend/verification/journey/README.md). The `cards` part runs twice, once in English with a mouse and keyboard and once in French with touch.
- `parity` runs the [engine comparison](../../../frontend/verification/parity/README.md). Every new bot flies a scrolling course, and only `--routes` covers those. Vertical caves need `--rooms`. A `--recovery` pass alone says nothing about either. Run them separately, because the runner refuses to combine them.

Read the [feature map](features/README.md) to choose parts for a change. For a full proof, run `web` and `offline` without a name. For an engine change, add the three parity commands.

Every drive uses Playwright's own Chromium, as [AGENTS.md](../../../AGENTS.md#repeated-mistakes-and-what-stops-them) requires, and ignores `CHROME_BIN`. If you run the journey or parity scripts without `game-verify.sh`, set `CHROME_BIN=''` yourself, because they use any browser it names. Only the graphics differ:

| Drive | Graphics | A pass shows |
| --- | --- | --- |
| `web`, `offline desktop`, `mobile`, `memory`, `vertical`, `cards`, `parity` | Playwright's defaults, with no rendering flags. Use a browser with WebGL2 for these offline drives | The game in the default browser |
| `offline fallback` | WebGL turned off on purpose | Only that the 2D version works when WebGL is missing. It is not a default-rendering pass |

To explore by hand, open the URL that launch printed. Saves belong to the whole address, including the port, so a new port starts empty. Two pages on the same address share their saves.

## Evidence

Evidence goes to `~/.cache/darwins-drones-verify/`, outside the checkout. Set `GAME_EVIDENCE` before launch to choose another parent.

| File | Shows |
| --- | --- |
| `source.txt` | Revision, uncommitted files, versions and SHA-256 of every source and built file |
| `run.txt` | Paths and URL |
| `web-*/`, `offline-*/`, `parity-routes/`, `parity-rooms/`, `parity-recovery/` | `console.log` for each attempt. Without a final `exit` line the attempt is incomplete |
| `web-replay/` | Screenshots. The full-window ones also have an accessibility snapshot of the same tab. The four `-start` and `-playing` pictures show only the cave and have none. `record` and the three `brain` captures show the bot pages |
| `offline-*/journey/` | Screenshots and `report.json` with every check |

A valid proof meets these standards:

- The command exited 0, and you opened the screenshots. A passing check cannot tell you that a cave looks wrong.
- It names the version, web or offline, and the parts you ran. List the ones you skipped and why.
- Saved progress was read back after a reload. `Saved here` alone is not enough.
- Playback moved, paused and ended. A still picture of a replay is not enough, and neither is the reaction portrait, which moves on its own.
- A failure is reported with its output. Do not loosen a check to get a pass.
- It never calls a mock pass, a unit test or a build a game pass.

## Cleanup

```sh
clean_status=0
"$G" clean "$RUN" || clean_status=$?
echo "clean exit $clean_status"
```

Clean stops this run's server and removes its directory, tools and browser. It keeps the evidence and refuses while a drive is running. Always run it, even after a failed drive.

Launch records the path and identity of the folder it made in `run.txt`. Clean removes that folder only. Pass the exact `RUN` path that launch printed, because links and other spellings are refused. It also refuses a copied, moved or replaced folder, and one that holds the checkout. If it refuses, leave the folder and report it. Do not edit `run.txt` or delete the folder by hand to get past it. If a removal stops halfway, fix the reported error and run clean again.

After changing how either verification skill launches or cleans, run its safety check. It takes a few seconds and works on a throwaway fixture:

```sh
bash .agents/skills/verify-playable-game/scripts/run-folder-test.sh
```

To recover an interrupted run, match its `run.txt` to your saved launch output first, and leave any run you can't identify.
