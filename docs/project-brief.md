# Darwin's Drones project brief

29 December 2026 · Approved design baseline

**The main game is the [monthly challenge](monthly-championship.md):** one secret cave a month, where players' bots compete for the fastest finish. Training is how you get ready for it.

A player trains an autonomous drone to navigate procedural caves and watches it learn. The player can change the incentives, inspect the pilot's decisions, and compare different generations on the same course.

You can [train Pip offline](training/first-run.md), save one bot in your browser, and compare champions on unseen caves. The [implementation baseline](implementation-baseline.md#local-practice-and-the-original-plan) distinguishes the scrolling game from the [original single-room experiment](first-experiment.md).

Public registration and the monthly challenge are closed. The [preprod test build](../frontend/verification/accounts/README.md) supports accounts and private saves. This brief says what the game should become. The [roadmap](roadmap.md) says what is done and what is still needed, and the [training guides](training/README.md) describe the controls you can use now.

## Confirmed scope

| Area | Decision |
| --- | --- |
| Monthly challenge | The main game. Everyone competes on the same secret level for one calendar month. Every official attempt runs on the server, and players don't see the level until the month ends. Replace it each month. |
| Flight | Use 2.5D only. Render the world in 3D and constrain flight, collisions, and terrain sensing to a single 2D plane. |
| Learning | Start with recurrent neural networks. Make the learning process visible, including mistakes and unexpected strategies. |
| Terrain | Generate varied courses procedurally. Show what each drone detects as it flies. |
| Damage | Use one health bar. Collisions cost health. Exclude soft bodies, structural damage, and component failures. |
| Training load | Let players choose how many agents train and how many appear on screen. Account for the device's available resources. |
| Player control | Let players choose a drone type and a training level style independently. All players, including guests, can choose and balance [reward cards](#reward-editor) for each level. |
| Appearance | Guests choose from the [starter looks](#guest-play-and-free-accounts-approved-backlog). Signed-in players can earn more. |
| Persistence | Guests keep [one bot](#guest-play-and-free-accounts-approved-backlog) in their browser. Accounts will save training runs on the server. Keep multiple trained pilots so players can compare them. |

Full 3D flight has no planned milestone. A 3D workshop camera remains compatible with 2.5D flight.

## Simple first, nerdy on demand

Decided by the owner on 30 December 2026.

The game teaches how an AI brain works. It should be very nerdy for players who want to dig, and fun and easy for people who have never heard of a neural network. Both play the same game. They only open different doors, and every door leads to the monthly challenge: training is how a bot gets ready for it.

**The base screen is simple.** It shows Pip, one clear next action and the few facts needed for it. Everything else is one step away, in a dialog or on its own screen. Nothing nerdy is removed.

| Level | Who it is for | What it offers |
| --- | --- | --- |
| **Play** | Everyone, from the first minute | Choose a cave and one or two reward cards in plain words, train, watch Pip improve, compare her first and latest flights |
| **Tune** | Players who want to steer the learning | The full course planner, card balance, population, generations and pace |
| **Understand** | Curious and nerdy players | Pip's senses, network, memory and decisions, how evolution chooses pilots, the numbers behind each flight |

**Pip stays Pip.** Her cute look, her reactions and her sounds are what makes the game warm, and simplifying must never cost any of them. She is visible and expressive on the base screen. Her [reactions](training/pip-reactions.md) tell a beginner how a flight went before any number does. Any change to her look, voice or reactions needs the owner's agreement.

### Rules for every screen

1. One main action, and it is obvious.
2. If a beginner can play without a control or a number, it moves to **Tune** or **Understand**.
3. Simple choices and detailed settings change the same plan. A player can start simple, open the details, and see what the simple choice did.
4. A term, number or symbol is explained where it appears, in one plain sentence, with a way to learn more.
5. Explanations use the player's own bot and flights. "Pip saw the wall and pushed up" comes before "output 0 rose to 0.8".
6. Opening details never stops training or loses the flight on screen. Closing them returns to the same place.
7. Phones come first, at 360 px and with Larger text. Keyboard and screen reader users reach the same details, in English and French.

The [training guides](training/README.md) describe the screens that exist today. Phones have the calm screen and the simple choice. Computers have only the reward cards so far. The [roadmap](roadmap.md#what-the-screens-still-need) lists the remaining steps.

## Monthly competition rules

Each month will have one official level. It must be harder than the toughest training cave and substantially longer than the longest cave any bot can train on. The [rules](monthly-championship.md#rules) leave the exact length open. The 24-screen cave exists only in an engine test of clearance and checkpoint order.

A single seed determines the layout for every ranked entry throughout the month. When the month changes, the competition moves to a new seed and course.

Publish the month's terrain characteristics and challenges. Players choose which skills to practise and which drone to enter. Every new training level uses a fresh random seed and follows the selected training style. The official seed is reserved for competition and never enters training, even after the month ends.

Months can have themes. Later updates can introduce obstacles and events. Players can practise those mechanics on randomly generated terrain.

### Example themes

| Month concept | What players can practise | What varies in each training level |
| --- | --- | --- |
| The Narrows | Slowing before tight gaps | Gap widths, spacing, and approach angles |
| Chimney Run | Climbing shafts and braking before the ceiling | Shaft heights, turns, and exit positions |
| Crosswinds | Compensating for lateral gusts once wind is available | Gust direction, strength, and timing |

### Monthly rotation

1. **Prepare the month.** Publish the theme, generation parameters, allowed obstacles, and scoring rules. Check that every eligible drone can clear the course before opening entries. Keep the approved drone specifications fixed throughout the month.
2. **Freeze the course.** Store its seed, generated geometry, event schedule, generator version, and physics version. Apply new mechanics at the next rotation to preserve comparability.
3. **Run official attempts.** Evaluate frozen pilots on the server. Reset recurrent memory before each attempt. Give every pilot the same starting state and environmental events.
4. **Close the month.** Archive results, open a fresh leaderboard, and keep players' saved pilots and training sessions. Record which monthly rules each session uses.

Use separate seed ranges for training, validation, and official races. The training generator accepts only training seeds, including on resume. Official seeds stay on the server permanently. The client never receives, displays, or uses them. Keep official course data out of practice tools, downloadable saves, and client-side race simulation.

Players get five submissions per UTC day, and keep [one saved run per division per month](monthly-championship.md#one-saved-run-per-player). If a new attempt does better, the game asks before it replaces that run. A checkpoint replay shows their drone against their saved run, with time gaps and health at each gate. They can also watch the [top 10](monthly-championship.md#the-top-10). The visual uses evenly spaced markers independent of the hidden course. After the month closes, every player can see the real course, and the full replays of their saved run and the top 10 unlock. See [the championship rules](monthly-championship.md) for ranking, incomplete flights, and replay visibility.

## Drone choice and training styles

Players can train several types of drone, try different styles of randomly generated levels, and decide which pilot and drone to enter. The monthly theme describes the challenge. Players remain free to practise other terrain styles.

### Launch roster

Every bot uses four jets, the same sensors, a 1.25-unit contact radius and 100 HP. All four bodies are free in local training. The body determines handling. Outfits change appearance alone.

| Flight body | Strength | Trade-off |
| --- | --- | --- |
| Pip, Trainer | Balanced thrust, response and protection. Pip is the default. | Other bodies specialise in a particular skill. |
| Miso, Scout | The rover suspension softens hits. | Weaker jets take longer to build speed. |
| Zip, Racer | Large turbines give the strongest sustained push. | Jet power takes longer to follow a change of command. |
| Luma, Acrobat | Four articulated wings respond quickly to a change in direction. | The light frame takes more damage. |

Choose a body before training. Each trained brain stays with its body across levels. To reuse a place for a different body, the player must confirm deletion of the bot, brain and history. A guest has one place. An account has five separate garage slots, so a player can train another bot in a free slot and keep the first one. Names and outfits remain editable.

The [motion rules](../engine/experiment/README.md#flight-bodies) give the values for each body. Test completion rates and times across different terrain styles with equal budgets before choosing competitive rules. The closed official runner still uses the reference body. Titan and Wasp remain future ideas.

### Launch training styles

The plan from 29 December 2026. The [course guide](training/levels.md) has the courses that exist: **Open chamber** and three others without obstacles, **Fully random**, **Custom**, and **Vertical caves**. Monthly practice, speed runs, and mixing styles by percentage aren't built.

| Style | What the generator varies | Skill |
| --- | --- | --- |
| Open chamber | Start positions and target heights in a wide room | Learn lift and stabilisation. |
| Gentle navigation | Broad curves and checkpoint positions | Learn steering and checkpoint approach. |
| Monthly practice | Layouts that match the published monthly characteristics | Prepare for the full event. |
| Narrow passages | Gap widths and approach angles | Control clearance. |
| Slalom | Alternating turns and spacing | Brake and reverse direction. |
| Vertical shafts | Climb lengths and exit positions | Manage vertical momentum. |
| Speed runs | Long straights and braking distances | Carry speed into a controlled stop. |
| Mixed terrain | Combinations of available styles | Adapt to unfamiliar transitions. |

The launch plan includes mixing training styles by percentage. For a winding cave with narrow exits, a player could choose 50% slalom, 30% narrow passages, and 20% monthly practice. The weights control how often the generator selects each style. Each draw produces a new layout.

Players can roll a fully random cave or build one section at a time, from start to finish. The current [custom planner](training/levels.md#design-a-cave-section-by-section) uses a random plan seed to offer five distinct, playable options per section. Let the player choose the section's shape, difficulty, and hazard. Each option must connect to the route so far and allow a path to the finish.

Keep the chosen sections in order as a training plan. Vary the layout on each draw while preserving each section's shape, difficulty, and hazard.

**The owner asked for extensive, step-by-step training on 31 December 2026,** because the challenge is hard. Start with open chambers, introduce checkpoint navigation, then practise precision and speed before switching to monthly practice. It should guide players and lock no course. The [roadmap](roadmap.md#what-training-still-needs) says what is missing.

### Comparing pilots

Save the drone type, its specification version, and the training style or mix with every run. Compare two training plans on the same chassis, then compare chassis with the same plan. Evaluate both on a separate batch of unseen monthly practice courses. Show completion rate, median finish time, and remaining HP side by side. Keep the official course out of all comparisons during training.

For a comparison across bodies, start each one with a fresh population and give it the same training budget.

## Player experience

Each bot keeps its own [training progress across levels](training/bot-memory.md#how-experience-changes-the-next-level). In local practice, a bot starts with two screens and can [unlock longer caves](training/levels.md#choose-the-length) up to six screens. Training one bot leaves the others' progress and course lengths unchanged.

The planned launch experience includes six stages. Stages 1 to 3 and 5 exist for a guest's one bot. The garage is in local testing. The arena is still planned.

1. **Workshop.** Compare drone specifications, choose a type, name the drone, and customise its appearance. Guests choose from the starter looks. Inspect the jets and sensor directions.
2. **Training setup.** Choose a course, a budget and one or two [reward cards](training/first-run.md#give-pip-cards). A player can also build a course section by section.
3. **Training grounds.** Watch a sample of the population. Track progress, inspect one pilot, or turn off rendering.
4. **Garage.** Save a trained pilot, resume a session, or start a new experiment from an earlier pilot. A guest has [one bot](#guest-play-and-free-accounts-approved-backlog). An account has five garage slots.
5. **Testing grounds.** Compare pilots on identical courses, including caves they have never encountered.
6. **Arena.** Submit a pilot and drone to the monthly course. Watch the checkpoint replay and compare the result with other players' entries. Entry needs an account with a verified email.

The clearest demonstration of progress would put an early pilot, an intermediate pilot, and the current champion on the same unseen course. Their flight paths reveal whether they learned to brake, anticipate turns, or exploit the collision rules.

## Simulation

### Flight and collision rules

Launch stationary from a platform. Pass every checkpoint in order and cross the finish with positive HP before each deadline. In training, each ordered checkpoint starts a fresh allowance for the next gate. Official runs follow the clock in the server’s cave file. Backward flight is allowed. Fuel is unlimited and automatic stabilisation is off. There are no respawns. Manual sandbox flight and Human vs AI races aren't built. If they come, they use practice terrain only.

**30 December 2026.** Pip has four jets: up, down, left, and right, each with variable power. The replay shows a puff at each working jet. She doesn't rotate, and her left jet can fly her backwards. The [first design](implementation-baseline.md#flight-model) had gravity, and two thrusters that could turn the drone. Every body in the [launch roster](#launch-roster) uses Pip’s four controls.

**30 December 2026.** Pip's memory grows from 16 to 32 cells, to leave room for harder caves. Every bot starts again with a fresh brain.

**31 December 2026.** Pip flies as if in space, without gravity or drag. She drifts until another jet stops her, so every jet matters and her brain has to steer and brake. The caves stay as they are. Every bot starts again with a fresh brain.

Each drone starts with 100 HP. Use the speed into the surface to calculate damage. A gentle landing costs nothing. A hard head-on collision costs more than a glancing scrape. Charge once per distinct impact to avoid draining health on every physics tick during sustained contact. Sliding along a wall into something hard is a new impact.

**31 December 2026.** Pip is fragile. Damage is harsh on purpose: it sends players to easy and short levels first, and on to harder ones as Pip learns. She keeps 100 HP, and each hit still costs HP once. The cost now depends on both her speed into the wall and her whole speed, so flying fast into a slope hurts too.

| Hit | What it costs |
| --- | --- |
| A slow touch, a careful landing, resting on a wall or a slow scrape | Nothing |
| Sliding along a wall into something hard | The same as flying into it |
| A clear hit at an angle, at normal speed | About a quarter to a third of her health |
| Straight into a wall at normal speed | Most of her health |
| Straight into a wall near her fastest | The flight ends |

Two to four real hits end a careless flight. **First flight** stays a warm-up that almost any first champion can finish. The [engine guide](../engine/experiment/README.md#motion-v9) gives the formula, and the [tuning record](training/evolution.md#how-the-four-jets-were-tuned) gives the measurements.

At zero HP the flight ends. Until then, the drone retains full handling. Sparks, scratches, smoke, and an explosion communicate damage without changing physics. Impact thresholds, the damage curve, and rules for prolonged wall contact still need testing.

**30 December 2026.** Two display features are approved. The game has both. They still need the [checks before release](#before-the-first-release). Neither may change damage, scores, training, saves, or recordings.

- **Health display.** The heart, HP number, and meter for the watched pilot are optional. Show or hide all three together, and show them by default. The choice is separate from the animation setting. Hiding them never changes the recorded HP.
- **Damage effects.** Draw cartoon sparks, scratches, and smoke only for a recorded loss of HP. Burst into a round puff only at zero HP. A contact that costs nothing leaves no mark. With reduced motion, keep still marks with the same meaning.

Running out of time isn't damage. A pilot that times out keeps her remaining HP and never bursts. Always tell players which one ended the flight, with **Out of HP** or **Time up**, even when health or effects are hidden.

The [reactions guide](training/pip-reactions.md#read-the-damage-marks) describes the marks and the **Show health bar** setting.

### Terrain and presentation

Show the 2.5D course from the side. Each section fills one screen of playable terrain at the default zoom. Scroll horizontally by default. Adding a section extends the cave by one screen width without shrinking earlier sections. Keep the one-camera layout as the baseline for reproducing the [first flight experiment](first-experiment.md#build-the-smallest-useful-flight).

Generate the collision outline and visible cave walls from the same seed and geometry. Background scenery stays outside the flight plane. Players should be able to tell exactly which surfaces can hit their drone.

In group and comparison replays, Pip's visible body must match her in-game contact boundary at every zoom level. Mount the jets directly on her body. Mark the followed pilot in Group with a small white arrow. Only show the contact boundary when Sensors is on, as a thin outline clipped to the cave.

Give beginners a spacious chamber and a short cave with a gentle bend and a checkpoint. Increase difficulty through narrower gaps, vertical shafts, and sharper turns. [Vertical caves](training/levels.md#climb-through-vertical-caves) have shafts and U-turns since 31 December 2026. Check clearance against the drone's size and reject impossible layouts. Moving obstacles are [paused](roadmap.md#paused-or-not-decided), and wind is only an idea.

Make procedural caves look distinct and illustrated. Each course now takes one of [eight illustrated places](training/levels.md#read-the-scenery), chosen from its own seed and obstacles. Keep Pip, the gates, and the walls easy to see against the art. New art must leave the contact outline, recorded flights, and training results unchanged.

Keep background rock softer than the walls that can hit Pip. With reduced motion or effects off, hold one still picture per section. Never show the same landmark twice at a join. The [scenery guide](training/levels.md#read-the-scenery) tells players what counts as contact.

The setting is a cave system deep under an alien planet, with an abandoned research facility. The [story](story.md) explains why Darwin and Pip are there. It gives a reason to fly and adds no resources, collecting or survival rules to the game. Possible environments include crystal caverns, abandoned mines, ice, magma, and bioluminescent vegetation. Lighting, exhaust, particles, and background depth should preserve the readability of the flight path.

### Sensors and control

The [pilot interface](implementation-baseline.md#pilot-interface) defines the 29 inputs, the fixed GRU network with 32 memory cells, and two signed outputs for horizontal and vertical thrust. Keep memory private to each pilot and reset it before each independent flight.

## Learning and experiments

The recurrent network controls the drone during flight. Its memory changes at each decision. Neuroevolution changes the network weights between generations. Choose successful networks, retain some unchanged, and mutate copies to create the next population. Use tournament selection and adaptive Gaussian mutation. The [evolution defaults](implementation-baseline.md#evolution-and-rewards) guide the first benchmark.

Whether the player rolls a cave or builds one, draw a fresh batch of layouts each generation. Give every pilot in that generation the same batch so terrain difficulty cannot favour one pilot. Use separate validation levels for evaluation and keep their scores out of parent selection. Record success on unfamiliar terrain alongside training progress.

| Experiment | What it tests |
| --- | --- |
| Replay a flight and reset memory at a chosen point | Whether previous observations influence the pilot's next actions. |
| Compare a speed card with a cautious one | Whether faster times justify additional crashes or lost health. |
| Compare early and late pilots on unseen caves | Whether progress transfers to unfamiliar layouts. |
| Change the number of visible drones | Whether rendering affects throughput or results. |

### Reward editor

Offer one or two different [reward cards](training/first-run.md#give-pip-cards) per level. Start every card multiplier at zero. Each card controls a single term. Flying back past a cleared checkpoint carries a [small training penalty](training/levels.md) with any cards. Let players flip either card and adjust their balance. Keep advanced weight editing off. Only card-trained bots belong in Normal. The Advanced leaderboard is separate.

Show each reward's contribution to the total. In local training, divide the [200 base points](training/evolution.md#how-a-cave-contributes-to-the-score) equally among intermediate checkpoints. Credit each once, on its first valid passage in order. Keep that credit if the flight later fails. Reward only new maximum progress. Check for pilots that farm points by hovering, oscillating around a checkpoint, or sliding along a wall. Save the reward configuration with each run.

Let [Pip's reactions](training/pip-reactions.md) follow the sign of the player's own settings. She looks happy when an event earns points and sad when it costs points. If the player rewards damage, she gasps at the impact and then looks happy. Show the sign as **+** or **−** beside the event's name. Test flights earn no points, so **Compare** shows no signs.

**Competitive scoring stays independent of training rewards.** A player's private score has no standing on the leaderboard.

### Observation and replay

Give each question one place in the game. The [first run](training/first-run.md#find-the-three-panels) teaches these places in order.

| Place | What the player does there |
| --- | --- |
| **Training** | Watch flights, set the plan, and start, pause, or stop the run |
| **Results**, in **Training** | Check the current run and the shared test caves |
| Bot page, **Brain** | Read the saved champion's weights, changes, and recorded memory |
| Bot page, **Record** | Read scores, validation, and history |
| Bot page, **Workshop** | Change the look |
| **Profile** | Set the nickname, check whether progress is saved, and read what an account will add |

For practice flights, provide a clean spectator view, a selected pilot's sensors, a neural activity view, trails, and a crash heatmap. Show the recurrent state over time alongside sensor readings and throttle commands. Use contrasting colours, line styles, and labels so information remains readable without red and green distinctions.

Show a close-up portrait of the pilot the player is watching, with her HP and latest event. Keep the portrait, flight, and [sound](training/pip-reactions.md#set-the-sound) on the recording's clock, including when the player pauses or moves the slider. Take events from the simulation. If an older recording lacks them, leave them out instead of guessing from positions. When a flight plays to its end, show Pip's final expression before moving on. Seeking to the end shows a still. Reactions and sound must never affect training or contact.

Let players open the saved champion's network and read [every weight and bias](training/network-inspector.md). Read the real save with the shared engine. Say what each number comes from, leave anything unrecorded blank, and never present a large weight as proof of influence. If the level has no earlier champion, say so instead of inventing a comparison.

Show a weight's sign by shape as well as colour. Name the earlier champion beside every comparison, because the finish count and **Compare winners** can use [different references](training/network-inspector.md#check-which-champion-is-the-reference). Keep [test results apart from training scores](training/network-inspector.md#tell-test-results-from-training-scores). Offer memory and sensor readings only when the tab holds that champion's recorded flight.

Track generation, completed trials, survival, best and median training scores, course completion, and simulation throughput. Save milestone flights such as first take-off and first finish. A slow-motion replay should let players inspect a failure without slowing ongoing training.

## Performance controls

Local training uses one worker. Players can set the [training budget and visible count](training/levels.md#set-the-training-budget) and choose a [pace](training/architecture.md#what-sets-the-pace). The table illustrates the planned independent controls. The examples carry no performance guarantee.

| Setting | Example | Effect |
| --- | --- | --- |
| Population | 256 | Number of distinct pilots evaluated in a generation. |
| Concurrent simulations | 64 | Number of active flights. The rest wait for a slot. |
| Visible drones | 12 | Number of flights drawn. Zero disables live rendering. |
| Worker count | 4 | Number of background workers sharing the simulation workload. |

A worker can process multiple flights. Higher worker counts can increase CPU load and battery use.

Run physics at a fixed time step. Use the same physics, sensor rules, and decision intervals for every flight. Keep a pilot's random seed independent of worker assignment. Collect the whole generation before selecting parents so fast failures gain no advantage.

The planned automatic mode adjusts the render rate, effects, and worker workload using frame time, simulation throughput, and interface responsiveness. Let players cap CPU work manually. Keep population size under player control because it changes the learning experiment.

Benchmark on desktop and mobile with zero, a few, and many visible drones. Record simulated seconds per real second, time per generation, frame times, memory use, and save size. Compare outcomes for the same seed across worker counts. Test recovery after a tab freezes or closes.

## Architecture

The local game runs the shared Rust engine in a WebAssembly worker. Vue manages the interface. Three.js and Canvas draw the [side view](training/architecture.md#how-the-side-view-works). IndexedDB stores bot progress. Closing the browser stops training.

The [server](../backend/README.md) uses Symfony and MariaDB. Under the [hosting decision](phase-0-results.md), it queues official attempts and returns results later. Its job, which cron starts every minute, runs the shared Wasm module in one Node.js process at a time. This is built, and closed. The account test build also syncs private training saves between devices. See the [implementation baseline](implementation-baseline.md) for the stack, tests, storage, access, accessibility, audio, and commercial decisions.

## Saves and competition

| Record | Contents |
| --- | --- |
| Training run | Owner, parent pilot, reward settings, sensor layout, drone type and version, training style or mix, seeds, engine version, and generation history. |
| Resume checkpoint | Population weights, generation, evolutionary settings, and random generator state at a generation boundary. |
| Saved pilot | One trained network, its architecture, weights, compatible drone configuration, and evaluation history. |
| Published entry | A frozen pilot paired with its chosen drone type, specification version, and competition ruleset. Continued training leaves previous results intact. |
| Race result | Month, official course reference, engine version, competitors, completion, time, health, and replay data. The seed stays on the server. |

Start with asynchronous ghost races. Both pilots fly the same course with identical starting conditions and no contact between them. All players can choose from the same roster of eligible drone types. Different types compete together on the monthly leaderboard. Candidate cosmetics include paint, decals, lights, exhaust, and trails.

Rank official attempts under the [monthly rules](monthly-championship.md#rules). In the private testing grounds, compare pilots across multiple validation seeds. Show completion rate beside median finish time among successful runs so a single lucky finish cannot hide frequent crashes.

Private leagues, endurance events, achievements, and engineering budgets remain optional. The monthly leaderboard always uses one course. Training budgets need a verification method before they can support a ranked league.

## Remaining validation

- Add a section at the default zoom. Check that the view scrolls through the join and the original terrain keeps its scale.
- Pause group and comparison replays just before and at first contact with each cave surface. At every zoom, check that the visible gap closes exactly at contact. Toggle selection and check that Pip never appears inside the rock.
- Check all five options at each step for distinct terrain and a passable join. Compare beginner and harder routes for changes in clearance or turns. Repeat the plan with fresh seeds and check that the layout varies within the chosen constraints.
- With an account, train one bot across levels and switch to another. Check that the second bot's progress and course lengths stay unchanged. Switch back and choose **Next level** to train the experienced bot on a longer cave.
- Run the same generation with graphics on and off. Check that all pilots share the same batch and that scores and selected parents match across runs.
- Measure learning speed and success on unfamiliar courses. Tune physics coefficients, sensor normalisation, numeric reward weights, and the mutation schedule.
- Benchmark desktop and mobile workload presets. Measure save sizes, test recovery, and refine storage limits.
- Validate monthly courses with each chassis. Confirm server execution capacity, replay consistency, and month rollover behaviour.
- Review concept art and confirm the deployment domains before launch.

### Before the first release

The [player guides](training/README.md) were written from the source of this version. Writing them included no browser checks. Check each point on the build you plan to release, in English and French. Correct the guide if the build differs. The [preprod rehearsal](deployment.md#rehearsing-the-upgrade-and-rollback) scripts some of these steps in English. It doesn't replace this list.

1. **Older bots.** Open a browser profile that holds several bots, one of them unreadable. Check that nothing is selected in advance and that every bot keeps its progress and look. Choose the unreadable one. Check that you can set it aside and then open another.
2. **One active bot.** Check that you can't switch bots while one is active. Erase it. Check the warning, **Cancel**, and the choice between a new bot and one older bot. Repeat with a second address in the same profile.
3. **Saves at risk.** Block browser storage, then make a later check of a good save fail. Check that the bar, **Bot**, **Brain**, and **Profile** never call an unchecked bot saved. Where the browser hides why it refused, check [both choices](training/bot-memory.md#play-without-saving), **Try again** and **Play without saving**. Make a save fail in one tab, change or erase the bot in another, then retry in the first. Check that it offers **Reload** and warns about the loss. While saving fails, put a new look on the bot and check that closing the tab asks first.
4. **Looks and rewards.** Check that a guest can use every starter look and every training card, and that no page offers a reward to earn now.
5. **Accounts.** Check that guest play sends no saves and shows no sign-up form. On preprod, use **Open test accounts** for the [private trial](opening-accounts.md#test-with-one-mailbox). Read each invitation against the [rules](#inviting-a-guest-to-register).
6. **Brain.** Read a weight, a change, and a recorded flight. Repeat with the column and row buttons on a phone. Open a memory block on the map and check that the grid shows the same block. Reload, then choose **Next level**. Check each reference name against the [guide](training/network-inspector.md#check-which-champion-is-the-reference).
7. **Reactions and sound.** Watch a natural ending, a hit just before a checkpoint, a seek to the end, and an interrupted sound. Repeat with reduced motion and a screen reader.
8. **Health and damage.** Hide and show the health display with animated effects on and off. Check that scores and recordings stay the same. Compare a flight that ends at zero HP with one that runs out of time. Rewind past a hit, and check that a harmless touch leaves no mark.
9. **Small screens.** Repeat the main steps on a phone, upright and sideways, and with a keyboard. Check that a screen reader calls the logo **Darwin's Drones** when only the mark shows.
10. **Names.** Rename a bot after a level ends. Check that its ID, levels, and progress stay the same after a reload.
11. **Finish rates.** Check that **Results** shows the finishes and attempts behind each training rate. The bar shows them only on a wide screen. Only zero finishes may read 0%, and only a full score may read 100%.

## Character art and animation (approved backlog)

- Pip is “she” in the game's documentation and text. Her cute, expressive cartoon appearance is the confirmed visual language for the fictional roster. Use a consistent stylized art direction with readable faces and playful personalities.
- Give different character archetypes distinct illustrative silhouettes, expressions and decorative motifs. A sturdy-looking character can be stockier with a stern expression, while a sprightly character can look light and cheerful. These are cosmetic character cues, not physical engineering specifications. Recognizability must not depend on colour alone.
- Leave space for player personalization: palettes, expressive faces, decals, hats, scarves and decorative accessories. Preserve the signature silhouettes so character types remain distinguishable after customization.
- Give guests the starter looks only. Once accounts and rewards exist, signed-in players can earn more through [server-confirmed rewards](#what-can-unlock-a-reward). Every reward stays cosmetic.
- Plan a reusable Blender character rig for expressive facial gestures, ears and cartoon limbs, squash-and-stretch and cosmetic accessory attachment. Preserve editable artist source and reusable visual animations. This is a purely decorative animation requirement, not a physical or flight-control model.
- The [flight reactions](training/pip-reactions.md) and Workshop gestures run in code. The rover rocks on its suspension, the racing turbines spin and the four wings open and close. A shared screen shows the same emotions on every body.
- Treat the remaining items as a future visual-art backlog. Schedule implementation when the visual asset workflow is ready; avoid interrupting the current teaser and interface work.

## Guest play and free accounts (approved backlog)

**Decided on 30 December 2026.** Guest play is the demo. Registration is free. Training and the championship never require payment.

The hosted game starts in guest mode. The account test build includes a private garage. The championship stays closed and nobody can earn a reward. The game now [limits a guest to one active bot](#what-exists-and-what-is-planned). Every starter look stays open to everyone. The Workshop also shows the three planned rewards as locked. Anyone can try one on there, but can't save it or wear it in flight.

| | Guest | Free account, planned |
| --- | --- | --- |
| Bots | One trainable bot for each browser profile and site address (origin). No extra slots. | Five garage slots |
| Progress | Training, levels, and training scores continue. The browser saves them when storage is available. | Private progress across devices |
| Reward weights | Adjustable | Adjustable |
| Looks | Starter looks | Starter looks and earned cosmetics |
| Account rewards | None | Cosmetics granted by the server |
| Monthly championship | No entry | Entry with a verified email, once it opens |

All four bodies share 16 starter paints, eight scarf colours, four pins, four expressions and six headwear choices including none. Players can mix these freely. Earlier looks stay available. Future ads or paid cosmetics never add looks for guests.

Encourage guests to register for private progress across devices and future championship access. Say plainly when either one isn't open yet.

### What can unlock a reward

**Decided on 30 December 2026.** Each reward has its own condition. Meeting one never unlocks another.

| Reward | What it waits for | What is missing today |
| --- | --- | --- |
| **Blue striped scarf** | A flight milestone that the server runs and verifies | The milestone isn't defined. |
| Championship cosmetics | Verified official results and a month's final standings. One cosmetic needs a finish. Another also needs a high place. | There are no official races. The cutoff for a high place isn't decided. |

The Workshop shows these rewards as locked, and nothing can grant one yet. Pip's red Berry scarf and the other seven plain scarf colours are starter choices.

- Grant a reward only to an eligible signed-in account, and only from the server. The server must have run and verified the flight itself.
- Keep every reward locked until its own condition exists and an eligible account meets it. Add no demo or temporary unlock.
- Never count registering, signing in, importing, backing up, syncing, or restoring.
- Never treat client state as proof. That includes flight results, saves, generation counts, and training scores, even after an upload.
- If the server can't confirm a claim, deny the reward.
- Guest play never earns a reward, even later. Registering or importing a guest save grants nothing for past play.
- Keep account rewards apart from [reward weights](#reward-editor), which only score practice flights. Rewards never change flight, training, or official scoring.

### How a guest chooses or replaces a bot

- If a browser already holds several bots, let the player choose the one to train. Keep the others unchanged and inactive. Every bot keeps its progress and appearance.
- While the guest place is occupied, don't let the player switch to another bot.
- To free the place, the player must erase the active bot. Warn that its progress will be lost, and ask for explicit confirmation.
- The player can then start a fresh bot or bring back one inactive bot.
- Keep unreadable saves inactive. Never delete a save silently.

### What exists and what is planned

**1 January 2027.** The [roadmap](roadmap.md) has more detail.

| Status | What it covers |
| --- | --- |
| The game | [One active guest bot](training/bot-memory.md#one-bot-without-an-account), with older bots kept inactive, every starter look, and three locked rewards to try on |
| Preprod | The [newest game on `develop`](deployment.md#how-a-game-reaches-preprod) that passed its checks, which can differ from this source. [Check the site itself](training/README.md#which-version-you-are-playing) before you say what it serves. |
| Account build for private testing | [Accounts](../backend/README.md#accounts), private nicknames and five garage slots with cross-device saves |
| Built on the server, closed, without pages in the game | [Entries to the championship](../backend/README.md#the-monthly-challenge): sending a bot, its flight, and one saved run |
| Planned, not built | The secret cave, the board and top 10, the admin section and cosmetics granted by the server |

### Inviting a guest to register

- Wait until the player has a complete saved generation with nothing at risk. Keep the invitation out of the results while pilots train.
- Never cover the game or block the next level. Never suggest that declining deletes a bot.
- Say that an account will be free. Until registration opens, say **Accounts aren't open yet** and mark each benefit **Planned**.
- Show no sign-up form. Promise no date, reward, number of bots, or transfer of existing saves. Never suggest that guest play earns something for later.
- Once registration works, write “Create a free account” in English and “Créer un compte gratuit” in French.

The invitations in **Results**, **Record**, and **Bot** say that accounts aren't open and mark each benefit **Planned**. They promise no transfer of existing saves. When a level ends, the bottom bar can show a shorter line. It says the same about accounts, names no benefit, and links to **Profile**.

## Admin section (approved backlog)

**Decided on 31 December 2026.** The person who runs the game needs their own section on the server. It isn't built yet.

| Area | The admin can |
| --- | --- |
| Players | Find and view accounts, and manage them. For example, block or unblock an account, end its sessions, replace a name on the board, or delete the account. |
| Players' bots | View the bots that the server holds for a player, with their progress and entries, and manage them. For example, take an entry out of the results, or remove a bot, which keeps its past results. |
| Real challenge map | Watch the top 10 and any single bot in the month's real cave, at any time during the month |

The section needs accounts. The bots area also needs bots saved on the server, and the map needs official entries. A guest's bots exist only in that player's browser, so the admin can't see them.

Decided by the owner:

- **An admin can't compete, unless a setting allows it.** The admin can see the cave, so the server normally refuses every official attempt from an admin account. A switch in the site's private settings file can allow it, so that the owner can test the challenge on preprod with one account. It's off by default. The switch exists: [`ADMIN_CAN_COMPETE`](../backend/README.md#the-monthly-challenge).
- **A bot's brain stays private.** The admin sees a bot's look, progress and runs, but never its weights.

Proposed rules for building it:

- **Only the admin gets in.** The server checks the role on every request. No request from a browser can grant it, only a command on the host.
- **Being an admin ends that month's competition.** While the switch is off, an account that was an admin at any time in a month has no place in that month's ranking. While it's on, an admin's attempts work and rank like any player's, so the whole challenge can be tested.
- **Keep the switch off in production.** Each site has its own settings file, so preprod can have it on alone. No request can change it, and the admin section shows when it's on.
- **Keep it apart from the game.** The players' pages contain no admin page, link or data.
- **The cave stays secret from players until the month ends.** [Admin answers have their own list of fields](monthly-championship.md#what-the-admin-sees). No player's request can receive an admin answer.
- **Show no secrets.** Nobody can see a password, not even the admin. Show personal data only where managing an account needs it.
- **Record every change.** Keep who did what and when. Ask before anything that can't be undone.

## Garage capacity (approved backlog)

- Limit each account's fictional garage to five occupied slots at launch. Guests have one bot and no extra slots.
- Provide a clearly labelled reset or release action for an occupied slot, with explicit confirmation before clearing it. The resulting empty slot can be reused for a new fictional garage entry. Past competition results remain visible and unchanged.
- The [account test build](../frontend/verification/accounts/README.md) implements these limits and asks for confirmation before releasing a slot.

## Delivery order

This is the original order. **The [roadmap](roadmap.md) says where each step stands and what comes next.** On 1 January 2027, step 1 was done, step 2 was done except for other drone types, and the server's part of steps 4 and 5 was under way.

The monthly challenge is the goal of this order. Judge each step by how much closer it brings players to entering a bot. The challenge [needs a server](monthly-championship.md#the-race-runs-on-the-server-and-the-cave-stays-secret), so the server and accounts come before the first official race.

**[Phase 0](phase-0-results.md)** confirmed scheduled execution for the synthetic workload. Start the [browser comparison](first-experiment.md#phase-01-browser-and-node-comparison) alongside the flight experiment. Repeat parity and performance checks with the real engine before ranked play.

1. **Flight experiment.** Train one chassis with sensors, HP, and recurrent memory on random caves that share one design. Replay early and late pilots on the same unseen cave.
2. **Training controls.** Add selectable drone types, training styles, the reward editor, and independent population, concurrency, and visibility controls. Verify that rendering leaves results unchanged.
3. **Garage.** Save sessions to the backend. Resume a session and compare two named pilots across a common course set.
4. **First race.** Let two signed-in players enter different drone types and race published pilots asynchronously on the same course.
5. **Ranked competition.** Test monthly rollover, seed exclusion, the map-free checkpoint replay, and full replay access after month-end. Add leaderboards after the scoring rules pass testing.
