# Darwin's Drones development handoff

The repository contains the Rust game engine, its shared Wasm build and a Vue game that trains one guest bot and saves it in the player's browser. [`backend/`](backend/README.md) has only the frame of the server that will run the monthly challenge. It runs on preprod with accounts closed, and the game never calls it. Accounts have no screens yet. Official races and the monthly championship are still specifications. Each bot has **Brain**, **Record** and **Workshop** pages. **Brain** [reads the saved champion's network](docs/training/network-inspector.md) and never changes it. The [player guides](docs/training/README.md) describe the game as players see it. Start with the [project brief](docs/project-brief.md), [implementation baseline](docs/implementation-baseline.md) and [first experiment](docs/first-experiment.md).

## What the game is about

The main game is the [monthly challenge](docs/monthly-championship.md): players' bots compete for the fastest finish in one secret cave a month. Training prepares for it. Every plan, screen and guide should lead there, and nothing may show it as open before it is. Official attempts [run on the server only, and the cave stays hidden until the month ends](docs/monthly-championship.md#the-race-runs-on-the-server-and-the-cave-stays-secret). The [story](docs/story.md) gives a reason to fly. It adds no resources, collecting or survival rules.

## First development tasks

These tasks define the first playable version. Much of the code exists. Check the evidence for each one before you call it complete.

1. Close the [browser comparison](docs/first-experiment.md#phase-01-browser-and-node-comparison) for the existing fixture. Add a repeatable Playwright and Node comparison to CI. Work on the engine can proceed in parallel.
2. Build the Rust flight model and a fixed-step test harness with one reference chassis, four jets (up, down, left and right, each with variable power) and one HP bar. Keep the seeded single-room fixture with one checkpoint and a finish. In scrolling caves, place a checkpoint between each pair of adjacent sections. Pilots must pass all checkpoints in order before crossing the finish. Test impact and sensor behaviour before training.
3. Compile a shared Wasm module. Run the same fixtures through Node and a browser worker. Version the pilot input order, physics, generator, seeds and engine build.
4. Connect the fixed 31-input GRU, evolution and reward breakdown. Render a side view with detector rays. Let the player vary the visible count independently of training. Preserve identical outcomes with rendering off.
5. Demonstrate early and late pilots on the same unseen cave. Report completion, progress, time, HP, generation duration and device load. Record failed trials as well as successful ones.

## Boundaries for implementation

- Flight and sensing stay in one plane. Use 3D only for presentation. Damage affects HP alone.
- Train locally on fresh random layouts. Keep official seeds out of training, validation, browser builds and test fixtures.
- Follow the [hosting decision](docs/phase-0-results.md). Symfony manages submissions and results. Its job, which cron starts every minute, starts one Node at a time with the shared Wasm module. The native Rust test is for off-host use.
- The [monthly championship](docs/monthly-championship.md) defines eligibility, scoring, and what the client can see. Keep player-defined training rewards independent of official scoring.
- Guest play is the demo. A guest has one trainable bot per browser profile and origin, starter looks only, no championship entry and no account rewards. Only the server may grant a cosmetic reward, to an eligible signed-in account, from a flight it ran and verified itself. The Blue striped scarf waits for a flight milestone that isn't defined yet. Championship cosmetics are separate and need verified official results and final standings. Keep [every reward locked](docs/project-brief.md#what-can-unlock-a-reward). Never accept client state as proof, and deny the reward if the server can't confirm it. Past guest play, imports, backups, restores, sync and sign-ins earn nothing. Never delete older guest saves silently. The game enforces the one-bot limit. Accounts and rewards in this [guest policy](docs/project-brief.md#guest-play-and-free-accounts-approved-backlog) aren't built yet.
- Use the existing [synthetic benchmark](tools/phase0/drone-runner-check.cjs) for comparison only. Hosted Phase 0 checks are complete for the selected route. New development can run locally and in CI without touching the live account.

## Checks while you work and before review

While you work, repeat only the checks your change affects. Leave the full set to the pull request.

| When | Run | What to expect |
| --- | --- | --- |
| After each edit | `npm --prefix frontend test` | All unit tests, in 19 to 27 seconds on GitHub's runner. It needs `npm ci --prefix frontend --ignore-scripts` once, but no browser or engine build. |
| After an edit in `engine/` | `cargo +1.85.0 test --manifest-path engine/experiment/Cargo.toml --locked --release` | 3 to 4 seconds of tests after compiling. The same tests take 50 to 91 seconds, one at a time, in the debug build, which also checks for overflow. Pull requests run both. |
| After an edit in `backend/` | `bash backend/bin/local test` | About two minutes once Docker has the images. Some tests wait for a slow mail server on purpose. It needs Docker with Compose, and removes its containers afterwards. |
| Before review | Push the pull request | [Game checks](.github/workflows/game-checks.yml) runs every suite. Its `game` check passes only if all the others did. To run them yourself, follow the [build guide](docs/training/build.md). |

A merge into `develop` [publishes that game to preprod](docs/deployment.md#how-a-game-reaches-preprod), so merge only finished work that keeps saves compatible. CI follows a saved bot from the game on preprod to the new one and back, and publishes nothing if the bot changes. Only [a reset that the owner agreed to](docs/deployment.md#resetting-every-brain) is an exception, and it works once. Production needs the owner's approval.

For one screen or journey in a real browser, use the [game verification skill](.agents/skills/verify-playable-game/SKILL.md#drive).

## Handoff evidence

Include the tested revision, build and test commands, fixture versions, observed results and unresolved differences. Keep private hosting details and production data out of commits. Before enabling ranked races, complete the [release checks](docs/phase-0-results.md#before-opening-ranked-play).

## Repeated mistakes and what stops them

Each rule covers a mistake that came back at least once. When the operator corrects you, fix the mistake and add its rule here with the strongest check that works. Drop a rule once its mistake can't happen. `npm test` in `frontend` runs the checks in `frontend/verification/correct`, locally and on pull requests.

| Rule | What stops it |
| --- | --- |
| Test in the Chromium that Playwright installs, with its default rendering. Software rendering needs an explicit option. | [browser.test.mjs](frontend/verification/correct/browser.test.mjs) runs each JavaScript or TypeScript file that launches a browser up to its launch, with the arguments listed there. Parity uses every mode that pull requests run. A new one fails until it's listed. A Python launcher always fails. Only the journey and performance runners may contain rendering flags. The Phase 0.1 runner has [its own suite](tools/phase0/compare.test.cjs). Every workflow job that uses Playwright must clear `CHROME_BIN` for all its steps. Browsers started inside a shell script get only the flag check. |
| Build only what the project documents ask for: the [brief](docs/project-brief.md), [baseline](docs/implementation-baseline.md), [first experiment](docs/first-experiment.md) or [deployment guide](docs/deployment.md). Ask the owner before starting anything else, such as a side game. | [scope.test.mjs](frontend/verification/correct/scope.test.mjs) pairs each top-level folder with code and each page of the game with the section that asks for it. Untracked folders count too, so keep local output outside the checkout. Reviewers judge whether the section fits. A feature added inside an existing folder or page isn't caught. |
| Only `App.vue` reads the browser language in the game. Other components take the `lang` prop. | [language.test.mjs](frontend/verification/correct/language.test.mjs) renders the app for ten language tags. Each standalone preview has its own test. |
| Every JavaScript and Vue test file, parity option and browser journey runs in a pull request step that fails its job. The `game` check passes only if every job in its workflow passed. | [ci-reach.test.mjs](frontend/verification/correct/ci-reach.test.mjs). Shell, PHP and Python harnesses can stay out of CI if the README beside them gives the command. `local-arcade/preprod/test_stage.py` does, so its result isn't required. The same check requires a pull request step that [plays the preprod build and reloads a save](tests/o2switch/play-preprod.mjs). It also keeps the `hosting` and `game` job names, because GitHub blocks every merge into `develop` without them. It reads each step's conditions for a pull request into `develop`, and skips commands that sit inside a shell `if` or loop, or whose failure is ignored. It doesn't run the workflow. |
| The shared Wasm module carries no path from the machine that built it. | [wasm-paths.test.mjs](frontend/verification/correct/wasm-paths.test.mjs). CI requires the build. Local runs without one skip the check. |
| Documentation links resolve in the branch that adds them. | [links.test.mjs](frontend/verification/correct/links.test.mjs) |
| Champion titles, generations and final HP describe the recorded flight. | [replayLabels.ts](frontend/src/replayLabels.ts) names both champions. The [player journey](frontend/verification/journey/README.md) compares the legend, cards and scene description. |
| Saves match byte for byte in Node and Chromium. Hidden generations skip the comparison. | [Parity](frontend/verification/parity/README.md) with `--recovery`. |
| Quote a finish rate with its attempts and the generation 1 rate on the same course. First flight finishes alone don't show skill. | The player journey checks the counts on screen. Nothing checks written claims. |
| Draw Pip's body and the gates at the size the game uses for contact and scoring. Keep her ring and glow out of the rock. | [hitbox.test.ts](frontend/src/stage/hitbox.test.ts) covers her body at every roll, contact with floors, slopes, roofs and end walls, and the cave clip. [replay.test.ts](frontend/src/stage/replay.test.ts) covers the gates. [engine-values.test.mjs](frontend/verification/correct/engine-values.test.mjs) compares the radius in [hitbox.ts](frontend/src/stage/hitbox.ts) and in the camera in [replay.ts](frontend/src/stage/replay.ts) with `RADIUS` in [cave.rs](engine/experiment/src/game/cave.rs). |
| Give each course section its own screen at the default zoom. Adding a section never shrinks the others. Phones start closer, following Pip, and must always show all of her. | [scroll.test.ts](frontend/src/stage/scroll.test.ts) covers the scale, scrolling through joins, Follow and Whole cave for up to six sections. The [player journey](frontend/verification/journey/README.md) checks the course each worker sends. With the scrolling engine, [parity](frontend/verification/parity/README.md) needs `--routes`. The other suites cover one 96-unit room. |
| Each checkpoint passed in order earns an equal share of the checkpoint reward, even if the flight fails later. Show the recorded count. The `checkpoint` flag only says whether all were passed. | [setup.test.ts](frontend/src/setup/setup.test.ts) checks the reward text and [session.test.ts](frontend/src/session.test.ts) the result cards, in both languages. Both use fixed examples. [engine-values.test.mjs](frontend/verification/correct/engine-values.test.mjs) compares the points in the text with [score.rs](engine/experiment/src/score.rs). |
| Check a page in windows from 320 to 3840 px wide, not only on a phone and a laptop. Let one element decide how wide a column of text is. | [room.mjs](frontend/verification/journey/room.mjs), in the desktop [player journey](frontend/verification/journey/README.md), opens every page of the router at seven widths in both languages. It fails if a page is wider than its window, or if text wraps in a narrow column, in one box or several, beside empty room. It can't judge narrow text that shares its row with something else, or a page's text before an action shows it. |

## End-of-task housekeeping (required for every agent)

- Before marking a task complete, preserve intended changes through the repository's normal commit, push and review workflow. Verify the remote contains the work; retain open PR branches, unique commits, uncommitted changes, and any checkout still needed for review or another agent. Never force-delete or discard uncertain work.
- Stop only task-owned test servers and processes. Remove task-owned temporary containers, networks and disposable volumes using their project-specific teardown; never prune shared Docker resources or touch real data, shared services, deployment resources or another agent’s workspace.
- Remove one-off helper scripts, scratch files, temporary fixtures, generated build/test artifacts, temporary downloads and task-local dependencies that are no longer needed. Keep intentionally maintained, tracked, referenced or reusable scripts and evidence required for review. Do not remove unrelated ignored or untracked files.
- Remove your own disposable Git worktree only after verifying it is clean, inactive and all meaningful commits are safely retained remotely; delete a task branch only when its work is merged or otherwise safely retained and no review depends on it. Use normal non-forced Git housekeeping. Never remove the primary checkout, long-lived branches, or another agent's worktree.
- If a task cannot be safely cleaned, leave the affected resources in place and explain why. Include a short cleanup summary in your final handoff, listing resources removed and anything intentionally retained. The coordinating agent checks this for each subagent, including failed or cancelled tasks.
