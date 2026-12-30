# Implementation baseline

Accepted on 29 December 2026. The original choices below guide development. Values marked as starting points require measurement. Record any tuning changes with the engine or rules version used in each run.

See the [project brief](project-brief.md) for gameplay and the [championship rules](monthly-championship.md) for official submissions. The [first experiment](first-experiment.md) defines how to evaluate the baseline.

## Local practice and the original plan

The [training guides](training/README.md) describe the local game. The sections below this comparison preserve the original design and starting values.

| Area | Local practice |
| --- | --- |
| Pip | Flight, sensing, and contact share one plane. Pip's hitbox is a circle with a radius of 1.25 game units. The [short and long rays](training/neural-network.md#game-inputs-and-outputs-version-1) reach 20 and 60 game units. These units have no conversion to metres. |
| Single room | Generator v3 uses motion v2, one camera, one checkpoint, and a 10-second limit. Omit `route` to reproduce the [single-room experiment](training/results.md). Resuming a compatible v3 save keeps its original room format. |
| Scrolling cave | New levels use generator v4 and [motion v3](training/architecture.md#how-a-plan-becomes-a-cave). Each screen adds 64 game units and six seconds to one continuous flight. A checkpoint marks each join. Two screens give 12 seconds. The clock, HP, and pilot memory carry across joins. |
| Course choices | The [planner](training/levels.md) offers five paths per custom section. Each bot starts with two screens and gains one more for every five completed lifetime generations, up to six. These local practice settings can change independently of the championship rules. |
| Rewards | Generator v3 keeps rewards v2 and its single checkpoint. For generator v4, [rewards v3](training/evolution.md#how-a-cave-contributes-to-the-score) split 200 base points equally among intermediate checkpoints. Each first passage in order earns its share, even if the flight later fails. The game sums whole passes across the three training caves before dividing by the total available checkpoints. |
| Workload and saves | One worker runs training, even with no visible bots. The browser stores [each bot's checkpoint](training/bot-memory.md) locally. Cloud saves and ranked submissions remain planned. |

Both generators use 120 ticks per game second and one decision every four ticks. The name `practice-parity-v4` identifies the [test suite](training/results.md#node-and-chromium-agreement). Its recorded comparison used generator v3. Measure scrolling routes separately.

The [single-room merge](training/build.md#historical-builds) `3e1d81cf` has the same engine and parity sources as the tested revision `3e7c15be`. Its checkpoint reader accepts generator v3. The [scrolling version](training/bot-memory.md#which-saves-are-compatible) accepts compatible saves from both v3 and v4.

## Flight model

Use a lightweight custom Rust solver for 2D rigid bodies. The reference drone starts stationary on a platform and can rotate through a full circle or fly backwards. Two independent fixed engines provide lift and torque. No automatic stabilisation. Fuel is unlimited at launch.

| Reference parameter | Starting value |
| --- | ---: |
| Mass | 2 kg |
| Width and height | 0.8 m by 0.3 m |
| Gravity | 9.81 m/s² |
| Maximum thrust | 20 N per engine |
| Total thrust divided by weight | 2.04 at reference gravity |
| Engine response time | 80 ms |
| Physics | 120 Hz |
| Sensors and neural decisions | 30 Hz, once every four physics ticks |
| Starting health | 100 HP |

Include linear and angular drag, rotational inertia, gradual thrust response, friction, restitution, and support for environmental wind. Let drag and thrust determine speed. Measure collision damage using velocity into the surface, charging once per distinct impact. Tune thresholds, drag coefficients, and engine response against controlled tests.

The generator exposes course length, clearance bounds, vertical variation, turn frequency, surface roughness, obstacle density, checkpoint spacing, gravity, wind, and environmental events. Build a seeded centreline with variable corridor widths and surface noise. Check physical feasibility for every eligible chassis before publishing a monthly course.

## Pilot interface

All chassis share the same 32 inputs and two outputs. Use drone-relative sensor orientation, disable sensor noise initially, and let players toggle each drone's visible rays. Never supply absolute world coordinates, a map, a seed, or future checkpoint locations.

| Input indices, starting at zero | Count | Meaning |
| --- | ---: | --- |
| 0 to 15 | 16 | Distance rays covering 360 degrees, range 10 m |
| 16 to 21 | 6 | Extended forward rays, range 30 m |
| 22 to 23 | 2 | Horizontal and vertical velocity |
| 24 to 25 | 2 | Sine and cosine of orientation |
| 26 | 1 | Angular velocity |
| 27 to 28 | 2 | Relative horizontal and vertical displacement to the next checkpoint |
| 29 to 30 | 2 | Previous left and right engine outputs |
| 31 | 1 | Remaining health |

Document exact ray angles, coordinate signs, normalisation, and initial values before recording pilots. Version the input order with the network. A pilot has its own recurrent state. Reset it before each independent flight.

Use Float32 values. Feed the 32 inputs through a 24-unit dense layer, a gated recurrent unit with 16 memory units, and a 12-unit dense layer. Use tanh for the dense hidden layers and standard GRU gates. Two sigmoid outputs control left and right thrust between zero and one. Keep this architecture fixed initially. Benchmark a feedforward pilot internally. Player-configurable architectures come later.

## Evolution and rewards

| Parameter | Starting value |
| --- | --- |
| Population | 256 by default, configurable from 16 to 1,024 |
| Elite pilots | Preserve 5% unchanged |
| Parent selection | Tournament of five |
| Mutation | Independent 10% probability per weight, Gaussian changes with adaptive strength |
| Crossover | Disabled initially |
| Fresh random pilots | 5% per generation |
| Training | Three fresh random courses per generation, shared by every pilot in that generation |
| Validation | Every ten generations on separate courses, excluded from parent selection |

Retain at least one elite and introduce at least one fresh pilot at the smallest population. Benchmark the mutation schedule and record the rounding policy. Aggregate results only after every pilot has finished its assigned trials.

| Balanced preset | Terms |
| --- | --- |
| Very strong reward | Completing the course |
| Strong reward | New maximum valid progress and first passage through each ordered checkpoint |
| Positive reward | Health remaining at finish |
| Small penalty | Elapsed time and excessive rotation |
| Moderate penalty | Damage received |
| Penalty | Destruction |
| Disabled by default | Survival time, smooth controls, altitude maintenance, and flying close to obstacles |

Support basic and advanced editing, signed weights, sliders, numeric fields, thresholds, reward curves, reset, duplication, and saved presets. Display contributions and flag contradictory incentives. Tune numeric coefficients with tests for hovering, backtracking, wall sliding, and repeated checkpoint crossings. Preset sharing and progressive curricula are later features.

## Workload and recovery

Run a short local benchmark at first launch. Start with 256 pilots, 12 visible drones, and roughly half the available logical processors allocated to workers. Tune concurrency separately. Target 60 FPS for rendering. Pausing rendering in a hidden tab must not change the simulation clock or selection rules. Browsers can suspend training.

Run at the fastest rate within the player's resource budget. Offer Eco, Balanced, Performance, Maximum with rendering off, and Custom. Display simulated seconds per real second, generations per minute, evaluations per second, active workers, FPS, elapsed training time, and estimated checkpoint size.

Stop by elapsed time, generation count, target validation success, or stalled improvement. Allow indefinite training while the browser is active. Reserve independent final test courses when using validation for early stopping.

Checkpoint locally at each generation boundary. Sync the latest complete checkpoint to the cloud every five minutes for signed-in players. Preserve the last complete save when interrupted. Test recovery and measure checkpoint size before finalising storage limits.

## Stack and repository layout

| Area | Choice |
| --- | --- |
| Frontend | Vue 3, TypeScript, Vite, Vue Router, Pinia, UnoCSS, and Reka UI with custom styling |
| Graphics | Three.js with glTF or GLB models |
| Shared engine | Rust for physics, neural networks, evolution, terrain, and simulation |
| Browser | WebAssembly through wasm-bindgen, Web Workers, and IndexedDB |
| Backend | Symfony, Symfony Security, Doctrine, MariaDB, and a JSON REST API |
| Official runner | A single bounded Node.js worker under cron uses the same Rust-built Wasm module as the browser. Symfony manages the queue and results. See the [hosting decision](phase-0-results.md). |
| Testing | Rust native tests, Vitest, Playwright, and PHPUnit |
| Delivery | GitHub Actions, develop for preproduction and main for production. Use o2switch for initial hosting. Measure headroom with the real engine before ranked play. |

Plan a monorepo with frontend, backend, engine, assets, docs, and infrastructure directories. Keep the engine independent of the browser and server adapters. Start CI with the [browser comparison](first-experiment.md#phase-01-browser-and-node-comparison). Compare official and browser runs on identical test inputs before relying on seed-based replay.

## Accounts and access

**30 December 2026.** Guest play is the demo. A guest trains one bot for each browser profile and origin, with starter looks only. The browser saves it when storage is available. Guests can adjust training reward weights. They can't enter the championship or earn account rewards. The [guest policy](project-brief.md#guest-play-and-free-accounts-approved-backlog) also covers older saves and imports. Accounts and rewards aren't built, and the current game still lets a guest keep several bots.

Only the server can grant a reward, after it confirms a milestone or verifies an eligible championship result. Client state is never proof. If the server can't confirm a claim, deny it.

Use email and password for accounts. Require email verification for competition. Provide registered players with cloud saves, optional public profiles, data export, and account deletion. Keep weights private by default. AI sharing requires explicit player choice. Google sign-in can follow later.

Each account will have five garage slots. Storage has separate limits. Initial per-account allowances are five active training sessions, 50 saved pilots, ten published champions, 25 reward presets, and 100 MB of cloud storage. Check these limits against actual save sizes before launch.

## Presentation and accessibility

Use industrial science fiction with restrained humour, mechanical drones, graphite and navy panels, cyan and amber instruments, and white text. Keep the flight silhouette visible against cave lighting, particles, and illuminated crystals. Prepare concept views of training, the memory inspector, workshop, rewards, garage comparisons, and championship.

Ship English and French from the start. Support keyboard navigation, interface scaling, reduced motion, colour-independent cues, particle controls, and plain-language learning explanations. Prioritise desktop and provide observation, competition results, management, and training on mobile where performance permits.

Use dynamic engine audio only for the followed drone. Include cave ambience, impacts, checkpoint cues, interface feedback, milestone sounds, and optional original ambient music. Provide independent audio controls.

## Commercial boundaries

Keep registration, training, competition, and every eligible drone type free. Never sell extra ranked attempts, faster learning, or superior hardware. Defer advertising until retention can be measured. Cosmetic purchases, supporter storage, and optional rewarded ads for cosmetics remain possibilities, separate from cosmetics earned as account rewards. None of them adds looks for [guests](project-brief.md#guest-play-and-free-accounts-approved-backlog).
