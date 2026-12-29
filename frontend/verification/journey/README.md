# Offline player journey

Use a trusted single-file game build with version 4 scrolling routes, Node 24 and the existing `arcade-tests` Playwright installation. Keep `journey.mjs` and `routes.mjs` together. Run from the repository root with absolute paths and a new output directory. Clear `CHROME_BIN` to use Playwright’s own Chromium.

```sh
PLAYWRIGHT_ROOT="$PWD/arcade-tests" CHROME_BIN='' \
  node frontend/verification/journey/journey.mjs /absolute/index.html /absolute/new-evidence --memory
```

The command runs English desktop, reduced-motion French touch, a desktop fallback and a saved-bot journey. Desktop, mobile and memory use Playwright’s default headless Chromium settings and require WebGL2. The fallback disables WebGL and requires the 2D route. Forced SwiftShader stress runs belong to the [performance test](../performance/README.md). Omit `--memory` to skip the fourth browser, or replace it with `--only=desktop`, `--only=mobile`, `--only=fallback` or `--only=memory`. Each browser closes in `finally`. No server or installation is needed.

Each context starts offline at a local file. Before the app opens its database, the journey counts local and session storage entries and IndexedDB databases. All must be empty. It checks for zero previous bots or generations. The report records these checks and counts blocked HTTP, HTTPS, WS and WSS attempts. Any such attempt fails the run.

Each visual journey starts on a two-screen **Open chamber** with 256 pilots and 12 visible. All 12 must be fresh in the first generation. Check `fresh-start` and `inherited-start` for the two origins and shared attempts. The journey compares first-generation finishes with the worker’s summary, distinguishing 768 attempts on three shared layouts from champion results on eight separate test caves. Check `large-focus` and `large-evidence` for keyboard focus and readability.

Compare `fresh-group` with `inherited-group`. One extra generation with 16 pilots tests a continued level with one unchanged, ten mutated and one fresh pilot visible. The journey reduces the displayed group to three, two and one, then restores twelve. Each job’s `groups` records the visible caption, slots and generation. During live training, **Show latest group** must advance the displayed recording. Hiding graphics or opening a comparison must remove the group labels.

The custom planner offers five illustrated paths per screen. The **Plan seed** must reproduce the choices. Undo must restore the selected section and the summary of its original pick and edits. The training report and Bot memory must show the worker’s **training seed**. The comparison heading and scene description must use the recorded **cave seed**.

A new bot trains on a drop and chimney with 12, 0 and 1 visible. **Resume** continues a paused worker. After **Stop** and reload, **Resume this level** must restore the saved generation, scores, training seed and plan. **Next level** starts a four-screen random course with a new training seed and the same bot’s accumulated progress. Shortening the next draft, toggling trails and sensors, and visiting Workshop and Profile must preserve the recorded comparison.

## Signed reward regression

Use the current journey with each single-file build and a fresh output directory.

```sh
export PLAYWRIGHT_ROOT="$PWD/arcade-tests" CHROME_BIN=''
runner=frontend/verification/journey/journey.mjs
BUILD_REVISION=1661c56afe313804480f8305fe8a8fca8a384fa4 node "$runner" /absolute/before.html /absolute/before-evidence --only=desktop
node "$runner" /absolute/after.html /absolute/after-evidence --only=desktop
```

In Chromium 149 the earlier build sent `+0.5` for a typed `-0.5`. The desktop journey enters **Elapsed time** one key at a time and presses Tab. Check `desktop-signed-reward.png` and `runs[0].rewardEdits` in `report.json` for the committed number, slider, effect, warning and preset reset. The checks include `-0.5`, `-0.7`, `-1.5`, `-.5` and both slider arrows.

The worker’s `plan.weights.time` must be `-0.5` on the short continuation and `-0.7` on the custom level. After reload the journey resets the draft to Balanced, resumes the saved level and waits for one more generation. The resumed multiplier must still be `-0.7`. Each negative multiplier must produce a positive `recordings.firstSummary.timePoints`. Restoring Balanced before the random course must restore the usual time penalty.

## Reviewing the evidence

All commands go through the UI. A passive observer reads plan and course metadata from the game’s own worker without collecting save bytes. It checks each recorded group and both champions for 64 units and six seconds per screen, one checkpoint between sections, the finish and hazard placement.

Compare `chamber-full`, `chamber-scroll`, `chamber-follow` and `chamber-restored` at the same replay time. Only `*-full` marks a fixed **Full course** capture. It requires the pressed button, matching stage description and a wall canvas redrawn to fit the stage. The scrolling view shows one section at a time. Compare `*-comparison` with `*-farthest` for the latest champion’s peak progress. A pilot that never advances has no later peak. The reported `offsetScreens` includes wall strip refills. Check `travelScreens` before claiming the camera moved. Review the pictures for composition and body clearance.

English desktop and French mobile briefly resize to 320 CSS pixels for `compact-training` and `compact-comparison`. These captures show the flight panel with its controls. The journey checks label bounds. Inspect the canvas tags for overlap.

The replay legend and result cards must agree on each champion’s origin and recorded generation. The accessible scene description must pair each title with the correct line style and final HP. Activity uses shorter headings and a separate generation label. Inspect `mobile-first-comparison.png` and `mobile-inherited-comparison.png` at the starting position for overlapping tags. Compare `last-recorded-scene` with `last-recorded` to review the earlier replay.

The `run-details` capture shows game seconds per active second and the idle playback indicator. The save row must match the generation and byte count from the worker. After recovery the save includes restored generations, while throughput counts only new work. Quarter-speed playback checks the callback rate when the replay lasts at least two sampling windows. The `replay-readings` capture shows both champions’ commands and HP. Saved history alone must show no live measurements.

The memory journey renames Pip after four generations of **First flight**, trains another bot on **Wide bend**, then returns to Pip for the fifth generation. Only Pip gains a third screen. A second tab resumes a partial three-screen level with a different visible count. Its results must match the original paused worker’s final scores and champion comparison. The stale tab must report a conflict and leave the recovered save intact. Pip continues to six screens, gaining one per five lifetime generations. Reload must restore all six sections and scores without replay tapes. Switching bots must restore the other bot’s two-screen limit.

Inspect the training and comparison PNGs for bot visibility and composition. Scene captures require the entire cave view to fit the viewport and hold the same bounds for two frames. Changed scene hashes detect frozen images but cannot judge visual quality. `report.json` includes the invocation, checkout, HTML and script SHA-256 digests, browser version, launch options, canvas contexts, scene bounds, worker timings, results, errors and teardown status. Set `BUILD_REVISION` if the build revision is known separately. Frame intervals sample browser animation callbacks during playback on this machine. They do not measure GPU throughput or physical mobile performance.
