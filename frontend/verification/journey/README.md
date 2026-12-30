# Offline player journey

The [game verification skill](../../../.agents/skills/verify-playable-game/SKILL.md) builds the game and runs this journey beside the web checks.

Use a trusted single-file game build with version 4 scrolling routes, Node 24 and the existing `arcade-tests` Playwright installation. Run the scripts in their checkout so the journey can load the same [clip generator](../../src/sound/clips.ts) as the game. Use absolute paths and a new output directory. Clear `CHROME_BIN` to use Playwright’s own Chromium.

```sh
PLAYWRIGHT_ROOT="$PWD/arcade-tests" CHROME_BIN='' \
  node frontend/verification/journey/journey.mjs /absolute/index.html /absolute/new-evidence --memory
```

The command runs English desktop, reduced-motion French touch, a desktop fallback and a saved-bot journey. Desktop, mobile and memory use Playwright’s default headless Chromium settings and require WebGL2. The fallback disables WebGL and requires the 2D route. Forced SwiftShader stress runs belong to the [performance test](../performance/README.md). Omit `--memory` to skip the fourth browser, or replace it with `--only=desktop`, `--only=mobile`, `--only=fallback` or `--only=memory`. Each browser closes in `finally`. No server or installation is needed.

Each context starts offline at a local file. Each training journey counts local and session storage entries and IndexedDB databases before the app opens its database. All must be empty. It checks for zero previous bots or generations. The report records these checks and counts blocked HTTP, HTTPS, WS and WSS attempts. Any such attempt fails the run.

The desktop browser opens a fresh context after training to check display preferences. Only explicit choices may reach `darwins-drones.display.v1`. French, larger text and 2D must survive reload. A player can turn reduced motion off in the open page, but a reload or new system request must honour the system preference. Two disposable tabs deny reads and writes to the display key separately. Both must still switch renderers and leave the saved choices intact. See `preferences` for the worker and storage checks.

The [replay checks](../../../docs/project-brief.md#observation-and-replay) seek to each lead pilot’s last recorded frame in the first training group and champion comparison. Inspect `group-ending` and `compare-ending`. The portrait should move during the first 100 ms of flight unless reduced motion is enabled. It must change between launch and the ending, then reproduce both pictures on a second seek. The recorded ending, HP and expression must agree. Only training events show a reward sign.

When the lead hits a wall, the journey also compares the visible and accessible HP with the first two recorded impacts, including seeks to the millisecond before each hit and back. A flight with no damage has no impacts to check.

The [audio checks](../../../docs/implementation-baseline.md#presentation-and-accessibility) identify Web Audio sources by matching their first 256 samples to the generated cues. Enabling sound while paused stays quiet. Playing in Follow starts the cave and engine loops. Opening the mixer stops all sources. A collision produces a bonk and gasp. When the lead stops, both loops stop and the expected ending voice plays once. The portrait moves briefly at a natural ending and stays still with reduced motion. Check `sound-settings` for the five volume controls and `sound` in the report for clip names, portrait changes and active source counts. The French touch run starts with reduced motion enabled.

Each visual journey starts on a two-screen **Open chamber** with 256 pilots and 12 visible. All 12 must be fresh in the first generation. Check `fresh-start` and `inherited-start` for the two origins and shared attempts. The journey compares first-generation finishes with the worker’s summary, distinguishing 768 attempts on three shared layouts from champion results on eight separate test caves. Check `large-focus` and `large-evidence` for keyboard focus and readability.

Compare `fresh-group` with `inherited-group`. One extra generation with 16 pilots tests a continued level with one unchanged, ten mutated and one fresh pilot visible. The journey reduces the displayed group to three, two and one, then restores twelve. Each job’s `groups` records the visible caption, slots and generation. During live training, **Show latest group** must advance the displayed recording. Hiding graphics or opening a comparison must remove the group labels.

The custom planner offers five illustrated paths per screen. Typing a **Plan seed** leaves the existing choices and applied seed in view until the player applies or reverts the draft. A pending seed or invalid zero blocks a new run. Resume must discard either draft. Undo must restore the selected section and the summary of its original pick and edits. The training report and Bot memory must show the worker’s **training seed**. The comparison heading and scene description must use the recorded **cave seed**.

The desktop and mobile journeys type a population of 512 one key at a time with 64 pilots visible. Check `populationDraft` for the intermediate 51. Visibility must stay at 64 through the final commit. The test restores the defaults before training. After a completed level, the visible warning linked to **Next level** must explain when the previous population is replaced.

A new bot trains on a drop and chimney with 12, 0 and 1 visible. **Resume** continues a paused worker. After **Stop** and reload, **Resume this level** must restore the saved generation, scores, training seed and plan. **Next level** starts a four-screen random course with a new training seed and the same bot’s accumulated progress. Shortening the next draft, toggling trails and sensors, and visiting Workshop and Profile must preserve the recorded comparison.

## Signed reward regression

Use Linux for the desktop and mobile journeys. Each launches a fresh headless Chromium process without desktop display connections. Only the disposable offline context receives clipboard write permission, scoped to each paste. The test presses Ctrl+V and checks the trusted paste event for the exact text. It never requests clipboard read permission.

```sh
export PLAYWRIGHT_ROOT="$PWD/arcade-tests" CHROME_BIN=''
legacy=/absolute/34ed5db/frontend/verification/journey/journey.mjs
BUILD_REVISION=1661c56afe313804480f8305fe8a8fca8a384fa4 node "$legacy" /absolute/before.html /absolute/before-evidence --only=desktop
BUILD_REVISION=f4dc08e3f2b396088668a5f2441bed93b704188f node "$legacy" /absolute/comma-bug.html /absolute/comma-evidence --only=mobile
node frontend/verification/journey/journey.mjs /absolute/after.html /absolute/after-evidence --memory
```

The first two commands target known failures in Chromium 149. The earlier build sent `+0.5` for a typed `-0.5`. The first fix still sent `-3` for French `-0,5` by keyboard and paste. Use the runner at `34ed5db` with these historical builds because they predate the setup and replay controls.

The desktop and mobile journeys each run four one-generation continuations with 16 pilots. Typing and pasting either spelling must show `-0.5` in English and `-0,5` in French. The accessible value, slider and worker’s `plan.weights.time` must all equal numeric `-0.5`. A separate keypad check enters zero, activates the sign button and types the fractional part without a minus key.

With Finish at 0 and progress at 1, changing the checkpoint multiplier from 1 to −1 must show a localized warning and leave **Next level** enabled. Changing it back must clear the warning. See `courseWarnings` for both states. This check restores Balanced without starting another run.

Inspect the `signed-reward` and `pasted-reward` screenshots and each run’s `rewardEdits`, `invalidRewards` and `jobs` in `report.json`. Empty, malformed, out-of-range and excess-precision drafts must stay visible and block Start or Next level. The journey checks the correction shortcut, both arrow controls, reset, presets and localized effects and warnings.

After reload the journey resets the draft to Balanced, resumes the saved level and checks the worker’s multiplier and scoring sign. The custom level keeps `-0.7` on desktop and a pasted `-0,5` on mobile. The English two-tab recovery also keeps `-0.5`. Each negative multiplier must produce a positive `recordings.firstSummary.timePoints`. Restoring Balanced before the random course must restore the usual time penalty.

## Reviewing the evidence

All commands go through the UI. A passive observer reads plan and course metadata from the game’s own worker without collecting save bytes. It checks each recorded group and both champions for 64 units and six seconds per screen, one checkpoint between sections, the finish and hazard placement.

Compare `chamber-full`, `chamber-scroll`, `chamber-follow` and `chamber-restored` at the same replay time. Only `*-full` marks a fixed **Full course** capture. It requires the pressed button, matching stage description and a wall canvas redrawn to fit the stage. The scrolling view shows one section at a time. Compare `*-comparison` with `*-farthest` for the latest champion’s peak progress. A pilot that never advances has no later peak. The reported `offsetScreens` includes wall strip refills. Check `travelScreens` before claiming the camera moved. Review the pictures for composition and body clearance.

English desktop and French mobile briefly resize to 320 CSS pixels for `compact-training` and `compact-comparison`. These captures show the flight panel with its controls. The journey checks label bounds. Inspect the canvas tags for overlap.

The English and French keyboard checks open the credits at 320 CSS pixels with larger text. `creditsFocus` records the outline around the open credits, the first entry closed and open, and the next closed entry. The outline must stay inside the page and clear the neighbouring text, allowing half a pixel for rounding. `notices` records page width and license overflow. The check closes the license and credits, then restores the text size and viewport.

The replay legend and result cards must agree on each champion’s origin and recorded generation. The accessible scene description must pair each title with the correct line style and final HP. Activity uses shorter headings and a separate generation label. Inspect `mobile-first-comparison.png` and `mobile-inherited-comparison.png` at the starting position for overlapping tags. Compare `last-recorded-scene` with `last-recorded` to review the earlier replay.

For `pinned`, the player pauses a comparison by seeking to 55% and lets training advance until a newer worker recording arrives. The generation, position, cards and comparison table must hold until the player loads the latest replay. Both the paused comparison and the final random course check each champion’s displayed commands and HP against the last worker frame at or before the inspected time. The observer retains those readings at the start, 55% and end.

Before training, the keyboard opens **Display settings** or **Affichage** and toggles 2D twice. Check `graphics-settings` for focus and the active renderer, including French at 320 CSS pixels with larger text. The journey compares the localized status with the actual canvas contexts. Manual 2D must skip WebGL entirely. Returning to automatic must restore WebGL on desktop and mobile, or report its absence in the fallback run. Zero visible pilots in group view must report no active scene.

Compare `graphics-auto`, `graphics-manual` and `graphics-restored` at the same paused position with Follow active. The journey checks the pinned pair, camera, preferences, training worker, population and saved generation across both changes. It samples the background, walls and overlay for paint. Inspect the screenshots for the pilots and cave details. These captures do not measure renderer speed.

The `run-details` capture shows game seconds per active second and the idle playback indicator. The save row must match the generation and byte count from the worker. After recovery the save includes restored generations, while throughput counts only new work. Quarter-speed playback checks the callback rate when the replay lasts at least two sampling windows. The `replay-readings` capture shows both champions’ commands and HP. Saved history alone must show no live measurements.

The memory journey renames Pip after four generations of **First flight**, trains another bot on **Wide bend**, then returns to Pip for the fifth generation. Only Pip gains a third screen. A second tab resumes a partial three-screen level with a different visible count. Its results must match the original paused worker’s final scores and champion comparison. The stale tab must report a conflict and leave the recovered save intact. Pip continues to six screens, gaining one per five lifetime generations. Reload must restore all six sections and scores without replay tapes. Switching bots must restore the other bot’s two-screen limit.

The memory journey simulates two transient IndexedDB failures in disposable local pages. It raises `QuotaExceededError` on the fifth generation’s bot write and `InvalidStateError` on a separate tab’s initial bot list read. Each hook restores the original transaction method before throwing. The list retry must preserve a draft and reveal the intact fourth generation. The save retry must keep the replay available in the current page. After reload, the fifth generation’s scores must still match. No checkpoint data is read or fabricated by the hooks.

Inspect the training and comparison PNGs for bot visibility and composition. Scene captures require the entire cave view to fit the viewport and hold the same bounds for two frames. Changed scene hashes detect frozen images but cannot judge visual quality. `report.json` includes the invocation, checkout, HTML and script SHA-256 digests, browser version, launch options, canvas contexts, scene bounds, worker timings, results, errors and teardown status. Set `BUILD_REVISION` if the build revision is known separately. Frame intervals sample browser animation callbacks during playback on this machine. They do not measure GPU throughput or physical mobile performance.
