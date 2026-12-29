# Darwin's Drones project brief

29 December 2026 · Initial design review

A player trains an autonomous drone to navigate procedural caves, watches it learn, and races saved pilots against other players. The player can change the incentives, inspect the pilot's decisions, and compare different generations on the same course.

The project is in design. The confirmed scope below records player requirements. The monthly competition rules are confirmed. Implementation details and example themes remain proposals. No benchmark results or delivery dates exist yet.

## Confirmed scope

| Area | Decision |
| --- | --- |
| Flight | Use 2.5D only. Render the world in 3D and constrain flight, collisions, and terrain sensing to a single 2D plane. |
| Learning | Start with recurrent neural networks. Make the learning process visible, including mistakes and unexpected strategies. |
| Terrain | Generate varied courses procedurally. Show what each drone detects as it flies. |
| Damage | Use one health bar. Collisions cost health. Exclude soft bodies, structural damage, and component failures. |
| Training load | Let players choose how many agents train and how many appear on screen. Account for the device's available resources. |
| Player control | Let players choose a drone type and a training level style independently. Signed-in players can personalise their drones and adjust training rewards. |
| Persistence | Save individual training runs on a backend. Keep multiple trained pilots so players can compare them. |
| Competition | Everyone races the same seeded level for one calendar month. Replace it each month. |

Full 3D flight has no planned milestone. A 3D workshop camera remains compatible with 2.5D flight.

## Monthly competition rules

Each month has one official level. A single seed determines the layout for every ranked entry throughout the month. When the month changes, the competition moves to a new seed and course.

Publish the month's terrain characteristics and challenges. Players choose which skills to practise and which drone to enter. Every new training level uses a fresh random seed and follows the selected training style. The official seed is reserved for competition and never enters training, even after the month ends.

Months can have themes. Later updates can introduce obstacles and events. Players can practise those mechanics on randomly generated terrain.

### Example themes

| Month concept | What players can practise | What varies in each training level |
| --- | --- | --- |
| The Narrows | Slowing before tight gaps | Gap widths, spacing, and approach angles |
| Chimney Run | Climbing shafts and braking before the ceiling | Shaft heights, turns, and exit positions |
| Crosswinds | Compensating for lateral gusts once wind is available | Gust direction, strength, and timing |

### Proposed operation

1. **Prepare the month.** Publish the theme, generation parameters, allowed obstacles, and scoring rules. Check that every eligible drone can clear the course before opening entries. Keep the approved drone specifications fixed throughout the month.
2. **Freeze the course.** Store its seed, generated geometry, event schedule, generator version, and physics version. Apply new mechanics at the next rotation to preserve comparability.
3. **Run official attempts.** Evaluate frozen pilots on the server. Reset recurrent memory before each attempt. Give every pilot the same starting state and environmental events.
4. **Close the month.** Archive results, open a fresh leaderboard, and keep players' saved pilots and training sessions. Record which monthly rules each session uses.

Use separate seed ranges for training, validation, and official races. The training generator accepts only training seeds, including on resume. The server keeps the official seed and course data out of practice tools, downloadable saves, and client-side race simulation.

Repeated submissions can turn the leaderboard into a training signal even when the seed stays private. A proposed safeguard is to cap ranked submissions and show only summary results until the month closes. Full race replays could unlock at the end of the month. Players can watch practice replays throughout. Five official attempts per player per day, with the best result counting, is one candidate rule. The submission limit and replay policy remain open.

## Drone choice and training styles

Players can train several types of drone, try different styles of randomly generated levels, and decide which pilot and drone to enter. The monthly theme describes the challenge. Players remain free to practise other terrain styles.

### Proposed starter drones

Use a common sensor interface and two throttle outputs. Give each chassis distinct handling. Keep visual customisation separate from performance.

| Drone | Strength | Trade-off |
| --- | --- | --- |
| Scout | A narrow frame fits through tight gaps. | A short distance between engines gives less turning leverage. |
| Racer | High thrust gives rapid acceleration. | Greater rotational inertia makes it slower to change pitch. |
| Acrobat | Widely spaced engines give fast turns. | The wide frame leaves less room for error in tight passages. |
| Trainer | Moderate thrust and angular damping make it easier to stabilise. | Damping slows aggressive turns. |

These names and specifications are examples. Test completion rates and times across different terrain styles before fixing the roster. Compare pilots under equal training budgets. Check for a single drone that wins across every style.

### Proposed training level styles

| Style | What the generator varies | Skill |
| --- | --- | --- |
| Open chamber | Start positions and target heights in a wide room | Learn lift and stabilisation. |
| Obstacle course | Positions and clearances of obstacles | Avoid collisions. |
| Monthly practice | Layouts that match the published monthly characteristics | Prepare for the full event. |
| Narrow passages | Gap widths and approach angles | Control clearance. |
| Slalom | Alternating turns and spacing | Brake and reverse direction. |
| Vertical shafts | Climb lengths and exit positions | Manage vertical momentum. |
| Speed runs | Long straights and braking distances | Carry speed into a controlled stop. |
| Mixed terrain | Combinations of available styles | Adapt to unfamiliar transitions. |

A possible extension is a weighted mix of training styles. For a winding cave with narrow exits, a player could choose 50% slalom, 30% narrow passages, and 20% monthly practice. The weights control how often the generator selects each style. Each draw produces a new layout.

Another option is a curriculum. Start with open chambers, introduce checkpoint navigation, then practise precision and speed before switching to monthly practice. The progression criteria are open. Compare this approach with a mixed training plan under the same evaluation budget.

### Proposed comparison workflow

Save the drone type, its specification version, and the training style or mix with every run. Compare two training plans on the same chassis, then compare chassis with the same plan. Evaluate both on a separate batch of unseen monthly practice courses. Show completion rate, median finish time, and remaining HP side by side. Keep the official course out of all comparisons during training.

A transfer experiment could copy a saved network to a different chassis with compatible inputs and outputs. Preserve the original pilot, record the parent, and compare the copy against a fresh pilot on the new chassis.

## Proposed player experience

1. **Workshop.** Compare drone specifications, choose a type, name the drone, and customise its appearance. Inspect the thrusters and sensor directions.
2. **Training setup.** Select a training level style, a reward preset, and a training budget. Tune individual reward weights.
3. **Training grounds.** Watch a sample of the population. Track progress, inspect one pilot, or turn off rendering.
4. **Garage.** Save a trained pilot, resume a session, or start a new experiment from an earlier pilot.
5. **Testing grounds.** Compare pilots on identical courses, including caves they have never encountered.
6. **Arena.** Submit a chosen pilot and drone together to the monthly course and compare its result with other players' entries.

The clearest demonstration of progress would put an early pilot, an intermediate pilot, and the current champion on the same unseen course. Their flight paths reveal whether they learned to brake, anticipate turns, or exploit the collision rules.

## Proposed simulation

### Flight and collision rules

A rigid drone translates horizontally and vertically and rotates in the flight plane. Gravity pulls it down. Two independently controlled thrusters provide lift and torque. Each pilot learns to balance thrust. Use one reference chassis for the first physics test, then add selectable drone types before competitive play.

Each drone starts with 100 HP. Use the speed into the surface to calculate damage. A gentle landing costs nothing. A hard head-on collision costs more than a glancing scrape. Charge once per distinct impact to avoid draining health on every physics tick during sustained contact.

At zero HP the flight ends. Until then, the drone retains full handling. Sparks, scratches, smoke, and an explosion communicate damage without changing physics. Impact thresholds, the damage curve, and rules for prolonged wall contact still need testing.

### Terrain and presentation

Generate the collision outline and visible cave walls from the same seed and geometry. Background scenery stays outside the flight plane. Players should be able to tell exactly which surfaces can hit their drone.

Start with a spacious chamber and a short cave with a bend and a checkpoint. Increase difficulty through narrower gaps, vertical shafts, and sharper turns. Check clearance against the drone's size and reject impossible layouts. Wind and moving obstacles are candidates for later experiments.

The proposed setting is an underground research facility on an alien planet. Possible environments include crystal caverns, abandoned mines, ice, magma, and bioluminescent vegetation. Lighting, exhaust, particles, and background depth should preserve the readability of the flight path.

### Sensors and control

The proposed first network has 32 inputs, a dense layer with 24 units, a gated recurrent unit layer with 16 memory units, a dense layer with 12 units, and two throttle outputs. These sizes are starting values.

| Candidate input | Purpose |
| --- | --- |
| Radial distance rays and longer forward rays | Measure terrain clearance and upcoming bends. |
| Horizontal and vertical velocity, orientation, and angular velocity | Estimate momentum, tilt, and rotation. |
| Direction and distance to the next checkpoint | Guide progress without revealing the entire course. |
| Previous thrust commands and optional telemetry | Relate past actions to motion. Decide whether the pilot can observe health and fuel. |

The exact input list, units, normalisation, ray ranges, and update rates remain open. Each drone has its own memory. Reset that memory at the start of each independent trial.

## Proposed learning and experiments

The recurrent network controls the drone during flight. Its memory changes at each decision. Neuroevolution changes the network weights between generations. Choose successful networks, retain some unchanged, and mutate copies to create the next population. Parent selection and mutation settings still need a benchmark.

Draw fresh random training levels each generation. Give every pilot in that generation the same batch so terrain difficulty cannot favour one pilot. Use separate validation levels for evaluation and keep their scores out of parent selection. Record success on unfamiliar terrain alongside training progress.

| Experiment | What it tests |
| --- | --- |
| Replay a flight and reset memory at a chosen point | Whether previous observations influence the pilot's next actions. |
| Compare a speed preset with a cautious preset | Whether faster times justify additional crashes or lost health. |
| Compare early and late pilots on unseen caves | Whether progress transfers to unfamiliar layouts. |
| Change the number of visible drones | Whether rendering affects throughput or results. |

### Reward editor

Offer presets for speed, safety, precision, and balanced flight. Give players controls for progress, checkpoints, completion, time, collisions, health loss, and control smoothness. Fuel efficiency requires a fuel model, which remains optional.

Show each reward's contribution to the total. Count checkpoint rewards once and track net course progress. Check for pilots that farm points by hovering, oscillating around a checkpoint, or sliding along a wall. Save the reward configuration with each run.

**Competitive scoring stays independent of training rewards.** A player's private score has no standing on the leaderboard.

### Observation and replay

Provide a clean spectator view, a selected pilot's sensors, a neural activity view, trails, and a crash heatmap. Show the recurrent state over time alongside sensor readings and throttle commands. Use contrasting colours, line styles, and labels so information remains readable without red and green distinctions.

Track generation, completed trials, survival, best and median training scores, course completion, and simulation throughput. Save milestone flights such as first take-off and first finish. A slow-motion replay should let players inspect a failure without slowing ongoing training.

## Proposed performance controls

| Setting | Example | Effect |
| --- | --- | --- |
| Population | 256 | Number of distinct pilots evaluated in a generation. |
| Concurrent simulations | 64 | Number of active flights. The rest wait for a slot. |
| Visible drones | 8 | Number of flights drawn. Zero disables live rendering. |
| Worker count | 4 | Number of background workers sharing the simulation workload. |

The example values illustrate independent controls. They carry no performance guarantee. A worker can process multiple flights. Higher worker counts can increase CPU load and battery use.

Run physics at a fixed time step. Use the same physics, sensor rules, and decision intervals for every flight. Keep a pilot's random seed independent of worker assignment. Collect the whole generation before selecting parents so fast failures gain no advantage.

An automatic mode could adjust the render rate, effects, and worker workload using frame time, simulation throughput, and interface responsiveness. Let players cap CPU work manually. Keep population size under player control because it changes the learning experiment.

Benchmark on desktop and mobile with zero, a few, and many visible drones. Record simulated seconds per real second, time per generation, frame times, memory use, and save size. Compare outcomes for the same seed across worker counts. Test recovery after a tab freezes or closes.

## Proposed technical stack

| Responsibility | Candidate |
| --- | --- |
| Interface and build | Vue 3, TypeScript, and Vite |
| Visuals | Three.js with glTF or GLB drone models |
| Simulation and training | Rust compiled to WebAssembly, running in browser Web Workers |
| Local recovery | IndexedDB |
| Accounts, saves, and race records | Symfony and MariaDB on O2switch, with compressed files for larger snapshots |
| Deployment | GitHub Actions, with develop for preproduction and main for production |

The browser fetches the compiled WebAssembly with the website. Players install nothing. The proposed backend stores progress. Local training stops when the browser closes. The browser can also suspend a hidden tab, so checkpoint regularly.

Ranked races need a trusted runner that evaluates submitted weights under the official rules. Confirm hosting support and execution limits before choosing where it runs. Test browser and server replay consistency before relying on seed-only replays.

## Proposed saves and competition

| Record | Contents |
| --- | --- |
| Training run | Owner, parent pilot, reward settings, sensor layout, drone type and version, training style or mix, seeds, engine version, and generation history. |
| Resume checkpoint | Population weights, generation, evolutionary settings, and random generator state at a generation boundary. |
| Saved pilot | One trained network, its architecture, weights, compatible drone configuration, and evaluation history. |
| Published entry | A frozen pilot paired with its chosen drone type, specification version, and competition ruleset. Continued training leaves previous results intact. |
| Race result | Month, official course reference, engine version, competitors, completion, time, health, and replay data. The seed stays on the server. |

Start with asynchronous ghost races. Both pilots fly the same course with identical starting conditions and no contact between them. All players can choose from the same roster of eligible drone types. Different types compete together on the monthly leaderboard. Candidate cosmetics include paint, decals, lights, exhaust, and trails.

For a sprint, rank finishers by elapsed time. Record remaining HP and collisions for analysis. Decide how to handle ties, timeouts, and incomplete runs before opening a leaderboard. In the private testing grounds, compare pilots across multiple validation seeds using completion rate and median time among successful runs. Show both figures together so a single lucky finish cannot hide frequent crashes.

Private leagues, endurance events, achievements, and engineering budgets remain optional. The monthly leaderboard always uses one course. Training budgets need a verification method before they can support a ranked league.

## Decisions still open

| Priority | Decision | Suggested starting point |
| --- | --- | --- |
| Before the first experiment | What counts as a successful flight? | Cross the finish after all checkpoints, within the time limit, with positive HP. |
| Before the first experiment | Which flight rules and observations apply? | Fix one chassis, two thrusters, gravity, collision rules, and a documented set of sensor inputs. |
| Before the first experiment | How does learning work? | Compare mutation settings for a fixed GRU on common seeds. Measure learning across repeated runs. |
| Before wider testing | Which devices can train comfortably? | Benchmark representative desktop and mobile hardware before setting defaults. |
| Before cloud saves | How much history can each account retain? | Keep run summaries and named pilots. Define checkpoint frequency, retention, storage quotas, and version compatibility. |
| Before multiplayer | Which drone types and training styles launch? | Balance the starter roster, choose the practice styles, and decide whether to offer weighted mixes at launch. |
| Before multiplayer | How do races become official? | Set the monthly cutoff and time zone, ranking rules, attempt limits, and replay policy. Validate the server runner. |
| Before release | What identity and deployment does the project use? | Confirm the title, art direction, domains, authentication method, and guest policy. |

## Suggested delivery order

1. **Flight experiment.** Train one chassis with sensors, HP, and recurrent memory on random caves that share one design. Replay early and late pilots on the same unseen cave.
2. **Training controls.** Add selectable drone types, training styles, the reward editor, and independent population, concurrency, and visibility controls. Verify that rendering leaves results unchanged.
3. **Garage.** Save sessions to the backend. Resume a session and compare two named pilots across a common course set.
4. **First race.** Let two signed-in players enter different drone types and race published pilots asynchronously on the same course.
5. **Ranked competition.** Test monthly rollover, official seed exclusion, consistent race conditions, and replay accuracy. Add leaderboards after the scoring rules pass testing.
