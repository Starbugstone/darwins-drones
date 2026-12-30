# First experiment

Can a recurrent pilot learn to fly through unfamiliar caves while the player watches only a handful of drones?

Use the [implementation baseline](implementation-baseline.md) for the first run. Record any changes to the starting values. The [Phase 0 results](phase-0-results.md) establish server runtime feasibility. Record separate results for the actual flight engine.

## Phase 0.1 browser and Node comparison

The original host run could not open the browser fixture. Use this procedure to compare the synthetic fixture in both runtimes. The [single-room engine results](training/results.md#node-and-chromium-agreement) cover a separate comparison.

1. Run `node tools/phase0/drone-runner-check.cjs` with Node 24. Capture the JSON, version and commit. Generate the self-contained HTML from that same revision with `node tools/phase0/drone-runner-check.cjs --browser-html`.
2. In Playwright, load the generated HTML into a real Chromium page with `page.setContent(html)`. This removes the need to open a local file or serve a public test page. Read the JSON text from `#result`. Fail the test on exceptions, absent output, or a failed assertion.
3. Require both reports to pass, repeat all six runs and agree on workload version, work counts and every numeric field in `finalState`. Ignore timings and runtime-specific metrics. Log both versions and the first differing field. Run this comparison in GitHub Actions.
4. Label the outcome browser versus CI Node. The historical report does not include raw final-state values. To claim parity with o2switch, compare with output from the matching revision on that host.

### Repeat with the game engine

Build the Wasm module once and load those bytes in both runtimes. Use a fixed test pilot, a non-competition seed, fixed initial state, and versioned rules. Include a clean finish, a damaging collision, and a timeout. Compare checkpoint order and ticks, impacts, health, termination tick, score and final state. Report the first divergent tick. Investigate differences before using seed-only replays. Synthetic agreement cannot certify game behaviour.

## Build the smallest useful flight

Keep this one-camera, one-checkpoint experiment as the [single-room reproduction baseline](training/build.md#choose-the-source). Omit `route` for its frozen fixtures. New [scrolling courses](project-brief.md#terrain-and-presentation) give each section a screen and place a checkpoint at every join. Test those courses [separately](training/build.md#check-scrolling-routes).

Use one reference drone with two independent, fixed thrusters. Simulate horizontal and vertical motion plus rotation in a 2D plane. Render the course in side view. Draw the same collision boundaries the sensors detect.

**30 December 2026.** The game now uses [four jets and no rotation](implementation-baseline.md#flight-model). Results recorded before that date used the two thrusters above.

Start with room to take off, one bend, a checkpoint, and a finish gate. Generate three fresh layouts per generation and share them across its pilots. Reject layouts the reference drone cannot fit through. To succeed, cross the checkpoint and finish in order before timeout with health remaining.

Keep the physics step, sensor intervals, and control rate independent of rendering. Test a gentle landing, a hard impact, and sustained wall contact before training. Log the impact speed and HP lost. A drone with 1 HP should handle like the same drone at full health.

## Run a controlled comparison

1. Record the engine version, chassis, network shape, sensor definitions, course generator settings, rewards, and random seeds.
2. Start with 256 GRU pilots. Give every pilot in a generation the same fresh batch of random caves. Reset memory between flights.
3. Save the initial pilots and periodic champions. Keep their network weights fixed during evaluation.
4. Every ten generations, fly the saved pilots on a common batch of unseen validation caves. Keep validation scores out of parent selection. Never use an official competition seed.
5. Replay the earliest and latest pilots together on an unfamiliar cave. Show sensor rays, throttle commands, trajectories, health, and recurrent activity for the selected pilot.
6. Repeat with independent initial populations and the same evaluation budget. Report the spread across runs.

Compare with a feedforward pilot under the same evaluation budget. A separate memory test can reset the recurrent state at a marked point in a replay. Compare the next actions and the outcome against the uninterrupted flight. A change reveals that the previous state influenced that flight. It does not establish that memory improves performance across all courses.

## Record the results

| Question | Evidence |
| --- | --- |
| Did the pilots improve? | Completion rate, checkpoint progress, median finish time among finishers, and remaining HP on unseen caves. |
| Did they exploit a reward? | Inspect high scores for hovering, repeated checkpoint crossings, or wall sliding. |
| Does rendering affect flight? | Replay the same trial with zero, one, and several visible drones. Compare controls, impacts, final state, and score. |
| Does worker scheduling affect selection? | Repeat a generation with different worker counts. Compare per-pilot scores and the selected parents. |
| How much load can players control? | Record device, browser, population, concurrent flights, worker count, simulated seconds per real second, frame times, memory use where available, and generation duration. |
| Can training resume? | Save at a generation boundary, reload, and compare the next generation with an uninterrupted run. |

If no pilot finishes, report progress and failure locations. Leave finish time blank. If training scores rise while validation performance stalls, inspect the rewards and course variety before expanding the network.

## Decisions after the experiment

Use the results to tune sensor ranges, reward weights, and workload presets. Set performance targets only after testing desktop and mobile devices. Before adding ranked races, verify that the official runner and browser agree on the outcome of recorded test flights.
