# Measure offline training on scrolling caves

Use Node 24 and the [pinned Playwright installation](../../../arcade-tests/README.md) with its bundled Chromium. Run the example from the repository root after building the offline game. For another trusted G4 build, replace the HTML path with its absolute path. The build must have the training dock at the bottom of the screen. For an older build, use the runner from the same revision. Keep the `journey` directory beside `performance`, because the runner imports `deck.mjs` from it.

```sh
unset CHROME_BIN
export PLAYWRIGHT_ROOT="$PWD/arcade-tests"
measure_training() {
	node frontend/verification/performance/run.mjs "$PWD/frontend/dist-offline/index.html" "$@"
}
for visible in 0 1 12 64
do
	measure_training --visible="$visible"
	measure_training --visible="$visible" --mobile
done
measure_training --population=1024 --generations=2 --visible=0
measure_training --screens=6
measure_training --swiftshader
measure_training --fallback
```

Each invocation launches a fresh offline headless Chromium instance and prints one JSON line. Check the exit status and `errors` before using a sample. To use another Chromium build, replace `unset CHROME_BIN` with `export CHROME_BIN=/absolute/path/to/chromium`. If you know which revision produced the HTML, export it as `BUILD_REVISION`.

## Choose a workload

The runner uses **Open chamber**, **Balanced** pace and one training worker. The default run measures five generations with the game's starting population and display settings.

| Option | Default | Range |
| --- | ---: | --- |
| `--population` | 256 | 16 to 1,024 |
| `--visible` | 12 | 0 to 64, up to the population |
| `--generations` | 5 | 1 to 100 |
| `--screens` | 2 | 2 to 6 |

For longer caves, the runner first trains 16 pilots with graphics off on two screens. Each additional screen requires five lifetime generations. The runner waits for the save, adds screens through the UI and continues with the same bot. The `unlock` field records this preparation. The measurements exclude it, but the bot inherits its training.

Run several generations to measure animation. With two or more visible bots, the group includes the last pilot, so its recording arrives at the end of generation one. A single visible bot records slot zero and can appear earlier. With zero visible, the runner measures training throughput and saves without sampling animation. Balanced pace skips its delay between batches at zero. The game also skips intermediate comparisons.

## Browser modes

| Option | `launchMode` | Effect |
| --- | --- | --- |
| Neither flag | `chromium-default` | Uses Playwright's default headless Chromium settings, as do the [WebGL2 journeys](../journey/README.md). |
| `--swiftshader` | `swiftshader` | Forces ANGLE with SwiftShader for a separate stress test. |
| `--fallback` | `fallback` | Passes `--disable-webgl` for the 2D fallback, as in the fallback journey. |

Choose at most one flag. Add `--mobile` to any mode for 360 × 800 touch emulation on the same host. Both viewports use normal motion. Physical phone performance needs separate measurements.

`args` and `ignoreDefaultArgs` record changes to Playwright defaults. `renderer` reports the visible canvas route at completion (`webgl2`, `2d` or `off`). WebGL2 can run in software. Forcing SwiftShader can also change browser compositing, so compare modes separately even if both report WebGL2.

## Read the results

- `elapsedMs` runs from Start until the page shows the final completed generation. `generationMs` splits that time at each completed generation. The runner watches `data-generation` on the dock, which counts completed generations. The dock's heading names the generation still in progress. The first generation includes worker startup. Later generations include any scheduled validation.
- `generationSignal` reads `dock.data-generation`. Earlier reports lack this field and timed new score rows instead. Those rows now live on the **Record** page, away from the cave. No comparison of the two signals is recorded here, so don't treat a small gap between old and new reports as a speed change.
- Each time is when the page updated, not when the worker finished. On longer caves, the runner ignores the count left by the `unlock` run and waits for the new level to start at zero. If one page update skips a generation, the run fails instead of guessing its time.
- `pilotsPerSecond` counts each evaluated pilot once per generation. `gameSecondsPerSecond` preserves the UI's formatted rate. It sums three flights per pilot in completed generations and divides by active time. The sum excludes validation and replay.
- `playingRaf` measures intervals between consecutive on-screen draws of Pip's marker while playback advances. The probe checks the 2D overlay on both rendering paths and uses the browser's animation timestamps. Pauses, missing draws and replay resets break the sequence. `firstDrawMs` and `firstMotionMs` give the delays to the first observed marker and the first advancing interval. A one-generation run can finish with zero intervals and null FPS. Graphics-off runs have null `playingRaf`.
- `pageRaf` includes the wait for a recording. Use it only to assess page responsiveness. Both interval summaries use nearest-rank percentiles, count stalls over 50 ms and estimate FPS from interval count divided by sampled duration. Neither proves pixel changes, GPU throughput or frame presentation. The runner takes no screenshots.
- `mainLongTasks` counts main-thread long tasks that overlap training at their full duration. `heapBytes` samples Chromium's approximate JS heap before and after training. This omits some worker and native allocations and cannot establish peak or total memory. Unsupported readings are null.
- `checkpointBytes` covers the final checkpoint payload without storage overhead. The runner checks `saveState` after training and waits for **Saved here**. The final save can finish after the measured interval.

Repeat runs serially on an idle host. Keep the HTML digest, host, browser version, settings, seeds and failures with the results. The UI's `planSeed` identifies the cave plan. The game draws an independent training `seed` for each new level, so separate runs do not reproduce the same training trials.

The frontend test suite runs the calculation tests. To run just these tests from the repository root, use `npm --prefix frontend test -- verification/performance/metrics.test.mjs`.
