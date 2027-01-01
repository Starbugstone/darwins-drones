# Implementation baseline

Accepted on 29 December 2026. The original choices below guide development. Values marked as starting points require measurement. Record any tuning changes with the engine or rules version used in each run.

See the [project brief](project-brief.md) for gameplay and the [championship rules](monthly-championship.md) for official submissions. The [first experiment](first-experiment.md) defines how to evaluate the baseline.

## Local practice and the original plan

The [training guides](training/README.md) describe the local game. The sections below this comparison preserve the original design and starting values. Paragraphs with a later date record later decisions. The [roadmap](roadmap.md) says what is still missing.

| Area | Local practice |
| --- | --- |
| Pip | Flight, sensing, and contact share one plane. Pip's hitbox is a circle with a radius of 1.25 game units. The [short and long rays](training/neural-network.md#game-inputs-and-outputs-version-3) reach 20 and 60 game units. These units have no conversion to metres. |
| Single room | Generator v3 uses one camera, one checkpoint, and a 10-second limit. Omit `route` to choose it. The [single-room experiment](training/results.md) ran on it with the earlier motion v2. |
| Scrolling cave | New levels use [generator v4](training/architecture.md#how-a-plan-becomes-a-cave). Each screen adds 64 game units and nine seconds to one continuous flight. A checkpoint marks each join. Two screens give 18 seconds. The clock, HP, and pilot memory carry across joins. |
| Vertical cave | **Vertical caves** use [generator v5](training/architecture.md#caves-made-of-rooms). Two to six rooms climb, fall, and turn back on themselves. Each length adds [one new kind of room](training/levels.md#climb-through-vertical-caves). All of them are easy rooms. |
| Jets | Pip has [four jets](training/pip-reactions.md#read-the-four-jets) that push her up, down, left, and right on the screen, each with its own power. She doesn't turn. She flies as if in space: nothing pulls her down and nothing slows her. Pip keeps motion v7. [Miso, Zip and Luma](project-brief.md#launch-roster) use motion v8 with the same controls and different handling. |
| Course choices | The [planner](training/levels.md) offers five paths per custom section. Each bot starts with two screens and gains one more for every five completed lifetime generations, up to six. These local practice settings can change independently of the championship rules. |
| Rewards | All caves use rewards v6, which no longer score rotation. On generators v4 and v5, the [200 base points](training/evolution.md#how-a-cave-contributes-to-the-score) are split equally among intermediate checkpoints. Each first passage in order earns its share, even if the flight later fails. The game sums whole passes across the three training caves before dividing by the total available checkpoints. The engine can also score [twelve habits of flight](training/evolution.md#rewards-for-how-she-flies), marked as rewards v7. Players can choose up to five [training cards](training/evolution.md#what-a-card-changes) or fine-tune the seven usual rewards and eleven flight habits by hand. |
| Workload and saves | One worker runs training, even with no visible bots. The browser stores [the guest bot’s checkpoint](training/bot-memory.md) locally. Private saves are in the [account test build](../frontend/verification/accounts/README.md). The [server can take ranked submissions](../backend/README.md#the-monthly-challenge), but it's closed and the game has no page for them. |
| Reactions and sound | A portrait of the watched pilot shows [her expression, HP, and latest event](training/pip-reactions.md). **Group** marks events as rewards or penalties. **Compare** is unscored. One sound setting covers flights and the Workshop. It's on for a new player and remembers one who turns it off. Sound has five volumes. Each body has its own voice in the Workshop and in flight. |
| Guest bots | A guest trains [one bot for each browser profile and address](training/bot-memory.md#one-bot-without-an-account). Older bots stay on the device, unchanged and inactive. If the browser allows no saves, the bot lasts as long as the tab. If the saves may exist but can't be opened, the game [asks before it plays without them](training/bot-memory.md#play-without-saving). Guest play uploads no saves. |
| Network view | The [Brain page](training/network-inspector.md) reads the saved champion's 6,688 weights and biases with the shared engine. It can't change, export, or upload them. It also shows changes since an earlier champion, and recorded sensors, memory, and jets while the tab holds that flight. |
| Cave art | Each course takes one of [eight illustrated places](training/levels.md#read-the-scenery) from its seed and obstacles. The art never changes contact. |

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

**30 December 2026.** Four jets replace the two engines. They push Pip up, down, left, and right in fixed screen directions, and each has its own power from zero to full. She no longer turns, so there is no torque or angular drag. Her left jet can still fly her backwards. She leans a little for show. Every bot trained before this change starts again from zero, and [keeps its name and look](training/bot-memory.md#a-bot-from-before-the-four-jets).

**31 December 2026.** Pip flies as if in space. The game has no gravity and no drag, so she drifts until a jet or a wall stops her. A jet at a given power gives the same push at any speed, and all four jets are equally strong. Her brain has to steer and brake with all of them. A speed limit, the same in every direction, only makes sure that she can't pass through a wall. The caves, walls, friction, checkpoints, and goals stay as they were. The gravity, drag, and thrust figures around this paragraph belong to the original design. Every bot trained with gravity starts again from zero, and [keeps its name and look](training/bot-memory.md#a-bot-that-learned-to-fly-with-gravity).

**31 December 2026.** Hits cost much more, so that players start on easy and short levels. The cost grows with the square root of her speed into the wall times her whole speed, above a small limit that leaves careful landings free. The [project brief](project-brief.md#flight-and-collision-rules) describes the intended costs, and the [engine guide](../engine/experiment/README.md#motion-v7) gives the numbers.

Include linear and angular drag, rotational inertia, gradual thrust response, friction, restitution, and support for environmental wind. Let drag and thrust determine speed. Measure collision damage using velocity into the surface, charging once per distinct impact. Tune thresholds, drag coefficients, and engine response against controlled tests.

**31 December 2026.** Each screen of a scrolling cave gives nine seconds instead of six. Without gravity and drag, a careful flight takes longer, and most flights of trained bots on **Fully random** ran out of time. Pip still earns more for a faster finish.

The generator exposes course length, clearance bounds, vertical variation, turn frequency, surface roughness, obstacle density, checkpoint spacing, gravity, wind, and environmental events. Build a seeded centreline with variable corridor widths and surface noise. Check physical feasibility for every eligible chassis before publishing a monthly course.

## Pilot interface

In the original design, all chassis share the same 32 inputs and two outputs. Use drone-relative sensor orientation, disable sensor noise initially, and let players toggle each drone's visible rays. Never supply absolute world coordinates, a map, a seed, or future checkpoint locations.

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

**30 December 2026.** With four jets, the pilot reads 31 inputs and has four outputs. The rays start from the right of the screen, whatever Pip's lean. Orientation and angular velocity are gone, because they would never change. The [network guide](training/neural-network.md) lists the current order.

Document exact ray angles, coordinate signs, normalisation, and initial values before recording pilots. Version the input order with the network. A pilot has its own recurrent state. Reset it before each independent flight.

Use Float32 values. Feed the 32 inputs through a 24-unit dense layer, a gated recurrent unit with 16 memory units, and a 12-unit dense layer. Use tanh for the dense hidden layers and standard GRU gates. Two sigmoid outputs control left and right thrust between zero and one. Keep this architecture fixed initially. Benchmark a feedforward pilot internally. Player-configurable architectures come later.

**30 December 2026.** The recurrent unit has 32 memory units instead of 16, and every bot starts again from zero. The other layers stay the same width. The aim is room for harder caves. [Tests so far](training/evolution.md#does-a-larger-memory-help) show no reliable gain in finishes.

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
| Final exam | After the last generation, the 16 best pilots fly 16 fresh courses. The player's own rewards pick the champion. Added on 31 December 2026. |

Retain at least one elite and introduce at least one fresh pilot at the smallest population. Benchmark the mutation schedule and record the rounding policy. Aggregate results only after every pilot has finished its assigned trials.

| Balanced preset | Terms |
| --- | --- |
| Very strong reward | Completing the course |
| Strong reward | New maximum valid progress and first passage through each ordered checkpoint |
| Positive reward | Health remaining at finish |
| Small penalty | Elapsed time. Excessive rotation too, until 30 December 2026. |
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
| Official runner | The server's job starts one bounded Node.js process at a time, with the same Rust-built Wasm module as the browser. Symfony manages the queue and results. See the [hosting decision](phase-0-results.md). |
| Testing | Rust native tests, Vitest, Playwright, and PHPUnit |
| Delivery | GitHub Actions, develop for preproduction and main for production. Use o2switch for initial hosting. Measure headroom with the real engine before ranked play. |

Plan a monorepo with frontend, backend, engine, assets, docs, and infrastructure directories. Keep the engine independent of the browser and server adapters. Start CI with the [browser comparison](first-experiment.md#phase-01-browser-and-node-comparison). Compare official and browser runs on identical test inputs before relying on seed-based replay.

## Accounts and access

**30 December 2026.** Guest play is the demo. A guest trains one bot for each browser profile and origin, with starter looks only. The browser saves it when storage is available. Guests can adjust training reward weights. They can't enter the championship or earn account rewards. The [guest policy](project-brief.md#guest-play-and-free-accounts-approved-backlog) also covers older saves and imports. The server has accounts since 31 December 2026. Public registration stays closed. The [separate test build](../frontend/verification/accounts/README.md) offers the account pages and five private slots. Rewards aren't built. The game now limits a guest to one active bot. See [what exists and what is planned](project-brief.md#what-exists-and-what-is-planned).

Only the server can grant a reward, from a flight it ran and verified itself. The Blue striped scarf waits for a flight milestone, which isn't defined yet. Championship cosmetics are separate. They need verified official results and a month's final standings. Neither exists today, so no reward can be granted. Backups, restores, sign-ins, and client state never count. If the server can't confirm a claim, deny it. The [reward rules](project-brief.md#what-can-unlock-a-reward) record the decision.

Use email and password for accounts. Require email verification for competition. Provide registered players with cloud saves, optional public profiles, data export, and account deletion. Keep weights private by default. AI sharing requires explicit player choice. Google sign-in can follow later.

Each test account has five garage slots. Storage has separate limits. Initial per-account allowances are five active training sessions, 50 saved pilots, ten published champions, 25 reward presets, and 100 MB of cloud storage. Check these limits against actual save sizes before launch.

### Guest saves in the game

The [player guide](training/bot-memory.md#one-bot-without-an-account) covers these cases. Check them [before the first release](project-brief.md#before-the-first-release).

| Case | What the game does |
| --- | --- |
| Several guest bots in one browser | Asks which one to train and selects none in advance. Each keeps its progress and look. |
| A save it can't read or check | Blocks training and offers another try. It changes nothing. It never calls the bot saved until a check succeeds. |
| A browser that clearly refuses storage | Starts one bot in the tab and says that it won't be saved. |
| A first read that fails without a clear reason, or because storage is full | Offers **Try again** or [**Play without saving**](training/bot-memory.md#play-without-saving). After the second choice, the tab never opens the saves again. |
| Full storage | Keeps the latest progress in the tab and offers **Retry save**. |
| Another tab changed or erased a bot with unsaved progress here | Stops retrying and offers a reload, with a warning about the loss. The other tab's save stays intact. |
| A save from incompatible rules | Keeps the save. The player can set it aside, then start one new bot or bring back an older one. |
| **Start with a blank brain…** | Erases one bot, after a message shows its name, ID, and lifetime generations, and the player confirms. If the bot changes while the message is open, it erases nothing. |

## Presentation and accessibility

Use industrial science fiction with restrained humour, mechanical drones, graphite and navy panels, cyan and amber instruments, and white text. Keep the flight silhouette visible against cave lighting, particles, and illuminated crystals. Prepare concept views of training, the memory inspector, workshop, rewards, garage comparisons, and championship.

Ship English and French from the start. Support keyboard navigation, interface scaling, reduced motion, colour-independent cues, particle controls, and plain-language learning explanations. Prioritise desktop and provide observation, competition results, management, and training on mobile where performance permits.

Use dynamic engine audio only for the followed drone. Include cave ambience, impacts, checkpoint cues, interface feedback, milestone sounds, and optional original ambient music. Provide independent audio controls.

**30 December 2026.** The portrait, HP, and damage marks follow the [display rules in the brief](project-brief.md#flight-and-collision-rules). Keep sound on by default, with one setting for the whole game. Save only the player's own choice. Browsers block audio at first, so start it at the first click, tap, or key press, and drop anything missed before that. Pip gasps when she hits a wall, then reacts to the reward or penalty. Give every reaction a word, plus a **+** or **−** when it earns or costs points, so that players can follow it without sound or colour. With reduced motion, use still expressions. The current mix covers Pip's voice, impacts, gates, the engine in **Follow**, and cave ambience. It has no interface sounds or music.

If the browser interrupts the audio, say so, and drop the missed sounds. Start again at the player's next click, tap, or key press. Never save an interruption, a failed start, or a hidden tab as the player's choice. In **Compare**, Pip can chirp at progress and checkpoints, but show no reward sign there.

In the network view, use a solid mark for a positive value and a hollow or dashed mark for a negative one. Let the keyboard reach every weight. On a phone, open the page's sections from one button that names the current one. The [inspector guide](training/network-inspector.md) has the French labels.

## Commercial boundaries

Keep registration, training, competition, and every eligible drone type free. Never sell extra ranked attempts, faster learning, or superior hardware. Defer advertising until retention can be measured. Cosmetic purchases, supporter storage, and optional rewarded ads for cosmetics remain possibilities, separate from cosmetics earned as account rewards. None of them adds looks for [guests](project-brief.md#guest-play-and-free-accounts-approved-backlog).
