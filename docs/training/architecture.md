# How training runs in the browser

With **Visible pilots** set to 12, the game still evaluates all 256 pilots in the default population. The 12 tracks you see are recordings. A group can still be on screen when the next generation starts.

```mermaid
flowchart TD
	accTitle: What changes when you hide the group
	accDescr: The worker runs all pilots at either visibility setting. Vue receives summaries and checkpoints in both cases. With zero visible pilots the engine skips group tracks and defers comparisons until visibility returns or the level ends.
	U["Vue and Pinia"] -->|Plan, seed, optional save| W["Worker runs Wasm"]
	W --> A["All pilots try 3 caves"]
	A -->|Group visible| V["Record tracks"]
	A -->|Zero visible| H["Skip tracks"]
	V --> R["Rank all pilots"]
	H --> R
	R -->|Summary| C["Vue charts"]
	R -->|Checkpoint| B["Copy in this tab"]
	B --> S["Save worker"]
	S --> D["IndexedDB"]
```

*Figure 1. Every pilot flies all three caves. With a visible group, Vue gets selected first-cave tracks and a champion comparison each generation. With zero visible throughout, it gets no group tracks and only the final comparison.*

## What the worker computes

The [offline build](build.md) includes the JavaScript worker and the Rust engine compiled to WebAssembly, or Wasm. Starting training, resuming a saved level, or starting the next level creates one worker for the session. The **Brain** page starts its own short-lived worker to [read a saved champion](network-inspector.md#where-the-numbers-come-from). Another short worker [stores each save](bot-memory.md#how-the-game-stores-a-save), so that a large population doesn't freeze the page.

Vue sends the plan and waits for each reply before requesting more work. The worker calls `Practice.advance` for up to eight pilots at a time. A batch ends early if the generation ends.

**Pause training** stops new batches. If a reply arrives during the pause, the tab holds it until **Resume**. **Stop** discards any held reply and ends the worker.

The worker sends progress and results back as snapshots. At a generation boundary, it also tries to transfer a binary checkpoint to the tab. Vue can update the charts while the browser saves the population. A chart update alone cannot confirm a [successful save](bot-memory.md#when-a-save-becomes-recoverable).

Rust advances the game at 120 ticks per game second. The [neural network](neural-network.md) makes a decision every fourth tick: one answer from 0 to 1 for each of Pip's four jets. **Up** takes its answer as its power. **Down**, **Left**, and **Right** stay off up to 0.5 and reach full power at 1. The jets push her up, down, left, or right on the screen. Each one builds up and dies down smoothly. Pip never turns. She leans into a sideways push for show, and the lean changes nothing in the flight.

## How a plan becomes a cave

New [training courses](levels.md) use generator 4, except [courses made of rooms](#caves-made-of-rooms). Each screen adds 64 game units to one continuous cave, 44 units high. The engine places a checkpoint at each join and the finish five units before the end. A two-screen cave has one checkpoint at 64, a finish at 123 and an 18-second limit. Each extra screen adds nine game seconds.

Pip uses motion v7 in every cave. [Miso, Zip and Luma](../../engine/experiment/README.md#flight-bodies) use motion v8. The engine reads the body from the level plan for training and replays. The Workshop locks the body when training starts. The engine rejects any new plan that changes the saved body. Single rooms keep an older corner rule: rounding can stop a slide when Pip touches the [same slope twice](results.md#why-native-rust-counted-one-more-finish). In scrolling caves, a corner stop requires two faces whose contact normals point against each other, with a negative dot product. Pip stops only if the second correction would push her back into the first face. The correction costs no extra HP.

The default **Open chamber** varies the heights of the lit bands. The bot's centre must cross every checkpoint in order from left to right, then the finish, with HP left and before time runs out. Rust calculates the crossing height between game ticks. Both edges count. After a miss, the bot must approach again from the left. Progress tracks the best valid fraction of the distance from launch to finish.

Generator 4 adds two integers to each replay run, `comparison.early` and `comparison.latest`. Each run reports valid first passages in order as `passedCheckpoints` and the total intermediate checkpoints as `checkpointCount`. The finish is separate. For playback, use the length of the recorded course's `checkpoints` list when available. Otherwise, use `checkpointCount`. Generator 3 omits both fields.

The Boolean `checkpoint` means the pilot cleared every intermediate checkpoint in order. A pilot that passes one of two has `passedCheckpoints: 1`, `checkpointCount: 2`, and `checkpoint: false`. That pilot earns half the [checkpoint points](evolution.md#how-a-cave-contributes-to-the-score) on an equivalent training flight. A true flag alone never proves a finish.

**First flight** alone uses the full height at every crossing. On this short warm-up, a steady push to the right can be enough to finish. **Wide bend**, **Gentle turns**, **Fully random** and **Custom** use bands.

The **Plan seed** shapes the terrain in every scrolling course. In **Custom**, it also repeats the five path options for each screen. Only this style stores a choice from 0 to 4 in `route.picks` and a matching entry in `sections` for every screen. The choice helps seed the layout. The section sets the shape, difficulty and hazard after edits.

The training seed determines the level's pilot draws and schedule of cave seeds. Each generation shares three fresh training caves. The engine combines each cave seed with the plan seed and screen choices. It resolves **Random** settings for each cave. The [cave seed beside the replay](levels.md#fly-the-course) belongs to a separate cave.

### Caves made of rooms

**Vertical caves** and [custom room cards](levels.md#build-a-cave-with-room-cards) use generator 5. The preset uses style `random`. Style `custom` supplies an ordered `route.plan` with a kind, difficulty, hazard, `mover: "none"` and nonzero stamp for each room. Screens, picks and sections are absent. A stamp keeps the room recognisable when moved. A duplicate gets a fresh stamp. The generator resolves mystery rooms from the cave seed before joining the doors.

The editor calls `previewRooms` in its own worker, using the same generator and an independent example seed. It adds a suggested path only to this drawing. The separate browser draft holds the route alone. Training, exams and memories take the plan and generate fresh layouts.

The rooms use [closed outlines](../../engine/experiment/README.md#caves-made-of-rooms-v5) instead of one floor and one roof. That's what lets a shaft go straight up and a passage turn back over itself.

| | Screens, generator 4 | Rooms, generator 5 |
| --- | --- | --- |
| Size | 64 by 44 units each | As wide and as tall as the room needs |
| Checkpoints | One at each join, crossed to the right | One at each door, and two inside a U-turn or a zigzag. Each has its own direction. |
| Progress | Along x | Along the way through the cave, so flying up a shaft or back to the left counts |
| Time | Nine seconds per screen | Nine seconds per room, and more for long rooms |
| In a recording | `roof`, `floor`, and `checkpoints` | `level`, with `rings`, `rooms`, and `gates` |

Motion, damage, sensors, scoring, and [the 31 inputs](neural-network.md#game-inputs-and-outputs-version-3) are the same, so a bot can move between the two. A recording leaves the way through the cave out.

The distance that Pip covers in a slide earns nothing until the next gate. That's on purpose: she has to fly, and crossing the gate counts the whole way.

## What counts as an attempt

Every pilot tries the same three training caves in a generation. At the default population, **Generation 1 training** covers 256 pilots × 3 caves, or 768 attempts. To count finishes, the interface multiplies the population's completion rate by the attempt count and rounds to the nearest integer. After all attempts end, the engine ranks pilots by training score for [evolution](evolution.md). The top pilot becomes the first champion.

**Champion comparison** reports each champion's results on eight fixed test caves for this level. **Compare** plays one separate cave. Every tenth generation, the engine also tests the starting population and saved champions on three new validation caves. Only training scores affect selection. After the last generation, the 16 best pilots take a [final exam](evolution.md#the-final-exam) in 16 other caves, which picks the champion.

If you repeatedly use the same test results to choose settings or pick a champion, those caves have influenced your decision. They can no longer give you an independent check of that choice. The [results guide](results.md) explains how to read the counts.

### When each result appears

| Result | When it arrives | After a reload |
| --- | --- | --- |
| **Group** recording of one pilot, on a scrolling course | With the first batch of up to eight pilots, before the generation is ranked | Cleared |
| **Group** recording of two or more, on a scrolling course | At the end of the generation, because it includes the last pilot | Cleared |
| Score, finish rate, and score breakdown | At the end of every generation | Restored from the save |
| Champion comparison and replay | At the end of every generation that starts with group graphics on, always at the end of the level, and again if the final exam changes the champion | Cleared |
| Validation | Every tenth generation, and again if the final exam changes the champion | Restored from the save |
| Final exam | After the last generation | The count stays in the save |

Starting or resuming a level, or starting over with another bot, clears the recordings and the comparison just as a reload does. **Next level** also starts new scores and validation, and keeps the [previous level's saved results](bot-memory.md#which-population-starts-a-level).

All pilots must finish their flights before the engine ranks them. If you stop a generation partway, you get no scores, comparison, or save for it. A **Group** recording that already arrived stays on screen. In an older single-room level, a group can also arrive early, once its last pilot has flown.

## Why the visible count can change during training

At the start of each generation, the engine reads **Visible pilots**. It chooses slots before scoring and records only their first training cave. Choosing slots leaves the random draws for breeding and caves untouched. Reducing the count can hide tracks immediately. Increasing it beyond the recorded group takes effect with a later group.

On a scrolling course, a request to record one pilot returns slot zero in the first batch. For two or more, the engine spreads the recording across the population, including the first and last slots. It sends this group at the end of the generation.

All pilots in a new bot's first generation start with random weights. In **Group**, **Includes this bot’s first-ever pilot** identifies a recording that includes slot zero of that generation. **First pilot inherited from the previous level** means slot zero holds the saved winner instead. From generation 2 onward, a single visible pilot shows the previous generation's champion. The engine ranks the current pilots after all trials end.

Once the engine has parents to breed from, the course version affects which pilots you see.

| Course | 12 recorded out of 256 pilots |
| --- | --- |
| Scrolling, generator 4 | One unchanged pilot, ten mutated pilots and one fresh random pilot. |
| Saved single room, generator 3 | The first 12 slots, all unchanged pilots. |

The **Group** generation, origin counts, and playback duration describe the tracks on screen. Reduce a scrolling recording from 12 to two and you keep the first and last recorded pilots. Reduce it to one and you keep the first. Single-room recordings keep the first requested tracks. Their caption gives the evaluation order, such as **First 12 pilots evaluated** or **First pilot evaluated**.

Set **Visible pilots** to zero in **Group** to see **Group graphics off**. All pilots still compete. Generations that start at zero skip group recordings and intermediate comparisons. Summaries and scheduled validation still arrive.

In [four runs from the same save](results.md#does-drawing-fewer-pilots-change-training), the ranked pilots and scores matched at every generation, including with graphics off.

**Compare** remains available at zero once the game has a recording. The final generation always includes a comparison.

The worker sends one cave outline per group. Each track holds time, position, lean, HP and the power of the four jets, including the last pose even after an early crash. On scrolling courses, poses are at most 200 ms apart, with up to 271 per track. Single rooms keep up to 100. Comparison recordings keep 15 frames per game second plus the final pose and include sensor rays, network memory, Pip's four answers and the power each jet gave.

The worker requests tick events for each recorded group pilot and, on scrolling courses, the latest champion. It checks every game tick for progress, checkpoints, lost HP, and the ending. An event can therefore fall between two recorded poses. Each impact carries the HP left at that tick, plus Pip's position and angle after contact. The portrait never shows an earlier HP value, and the replay draws her against the wall when she hits it. These events drive [Pip's portrait and sound](pip-reactions.md). They carry no points, and checkpoints omit them.

Playback keeps the group on screen and the newest incoming group. The group starts with its first pilot. Manual switching follows recording order or selects the leader, skipping pilots whose flights have ended. The [pilot controls](pip-reactions.md#which-pilot-the-portrait-follows) rank visible pilots still flying by the best valid distance reached at the current pose. Equal distances share a rank. The engine reports distance in ten-thousandths of the course. A gain of 25 units or a credited checkpoint counts as progress. If the player enables automatic switching, after three seconds of flight without either, playback can switch to the furthest pilot ahead among the top three who made progress in the last second. The first hint appears a second before a switch. Each switch gives the new pilot five seconds before another automatic change for lack of progress.

At the end of the selected pilot’s flight the game shows [her final expression](pip-reactions.md#which-pilot-the-portrait-follows) for 0.6 seconds, while the other pilots hold still. A hit in the last 0.22 seconds finishes its gasp first. After a crash, automatic playback can continue with the leading survivor at the same time in the same cave. Otherwise the newest group starts as soon as it is available. **Pause training** delays that switch until you resume. You can also [hold the last frame](#how-to-hold-a-frame).

## Which champions you are watching

Opening **Compare** pins the latest recorded pair. The replay, flight results, eight-cave comparison, and **Replay memory** stay with that pair, even when playback ends. Training can keep updating the progress bar, score chart, and validation results.

The generation number beside the champion identifies the recording on screen.

| Label | What it means |
| --- | --- |
| **Latest champion** | The recording matches the latest completed generation. |
| **Last recorded champion** | Training has completed a later generation without a new comparison. This can happen with group graphics off. |
| **Recorded champion** | A newer comparison is ready. **Load latest replay** shows its generation number. |

The [portrait](pip-reactions.md#which-pilot-the-portrait-follows) follows the champion with the solid line in the pinned pair. Its reactions carry no reward signs because test flights earn no points.

Select **Load latest replay** to switch to the newest pair at the start of its flight. Playback keeps your speed and pause setting. Switching to **Group** releases the pinned pair. Reopening **Compare** loads the newest available recording.

## How the side view works

The side view is 2.5D. Flight and sensing stay in one plane. By default, the game tries to draw the cave and lead bot with Three.js, an orthographic camera, and WebGL 2. Canvas layers show scenery, other pilots, trails, and rays. The recorded cave outlines and the bot's contact radius set the wall edges and body size at each zoom. The [scenery](levels.md#read-the-scenery) stays behind that outline and follows the replay clock.

[**Use 2D graphics**](first-run.md#compare-the-test-flights) skips WebGL setup and draws the same meshes with Canvas 2D. If WebGL setup fails or the browser loses the WebGL context, the game switches to Canvas 2D without changing your preference. Switching renderers preserves the selected replay and its position without restarting training.

The **Workshop** and the page with Pip's cards use a second WebGL 2 context. The stage shares one face across the [four bodies](README.md#look-at-pip-in-the-workshop). It keeps the parts the player has tried, including headwear fitted to each shell. Changing bodies keeps the same camera and light. [`scene.ts`](../../frontend/src/workshop/scene.ts) builds her stage in small steps once the browser has drawn the page, so the page keeps answering. A shader is used only after the browser says that it's ready, because using it earlier would freeze the page until then. Her flat portrait shows meanwhile. Both pages share one stage. When the player leaves, it stays in memory for the next of them, so the game has two contexts at most. It then draws nothing and gives up the memory for its picture and shadows. If the browser takes the context back, or 3D memory runs short in Training, the game releases the stage and builds another one on the next visit. Choosing 2D graphics releases it too.

The camera scrolls horizontally with one section per screen. The inset shows the current section and pilot positions. Choose **Whole cave** for a fixed view or **Follow** for a close-up of the selected group pilot or the champion from the displayed generation. A phone starts in the close-up, unless **Reduced motion** is on, and has these choices in **Flight options**. Camera changes affect playback alone.

In **Compare**, turn on **Sensors** to see that champion's 22 rays. The view uses recorded poses so the rays start at the measured position. Move the playback slider to pause at a point in the flight. Then open **Replay memory** on your bot's **Record** page. It keeps the same pair and time.

Each champion's row shows the last sample at or before that time. The cross shows the power of each jet at that moment, as its puff does: **Up**, **Down**, **Left**, and **Right**. All four start at zero. The row also shows HP and 32 memory values. A dash means no reading. When one flight ends first, its final readings stay visible.

## How to hold a frame

Move **Playback position** to pause either view. With the slider focused, press End to hold the last frame. In **Group**, a newer recording can arrive without replacing that frame. **Replay flight** restarts the same recording. **Show latest group** loads the newest one at zero and keeps playback paused.

**Pause playback** and **Playback speed** affect only the recording. **Pause training** freezes the group replay, but you can still play a champion comparison.

With **Reduced motion** on, each view starts paused. Select **Play flight** to play the current recording. Switching between **Group** and **Compare** applies the current motion setting again.

Turning on **Reduced motion** in the game or through the system pauses a moving replay and turns off **Follow**. If the replay is already paused, it keeps the recording, time and **Follow** setting. Turning reduced motion off keeps your play or pause choice for the loaded flight.

With reduced motion on, the game disables animated effects, shows each of Pip's expressions as a still picture, and shows recorded poses without interpolating between them. Pip can shift slightly when you change the setting at a time between samples. **Replay memory** still shows the same readings.

## What sets the pace

**Pace** in the bottom bar, or **Training pace** in **Plan** on smaller screens, sets the wait between batches. Changing it during a level affects elapsed time without changing game ticks, cave draws, or selection.

| Pace | Added wait | Visible pilots |
| --- | --- | --- |
| **Eco** | 48 ms | Keeps your count. |
| **Balanced** by default | 16 ms with visible pilots, otherwise none | Keeps your count. |
| **Performance** | None | Keeps your count. |
| **Maximum** | None | Sets the count to zero. |

Raising the count above zero in **Maximum** switches the pace to **Balanced**. Choosing another pace alone leaves the count at zero. All four settings use the same worker. A first-launch benchmark, a custom pace, and multiple workers remain in the [workload plan](../implementation-baseline.md#workload-and-recovery).

## What the rates measure

**Active time** includes background time and excludes training pauses. Changing pace or visibility does not reset the counters. After **Resume this level**, only new work counts.

The main readout shows pilots evaluated per second and completed generations per minute. Each pilot counts once for all three training flights. The pilot count includes completed evaluations in the current generation.

Open **Run details** at the end of **Results** to see how fast training and playback run.

| Reading | What it measures |
| --- | --- |
| **Game seconds / s** | The sum of all pilots' training flight times in newly completed generations, divided by active time. The sum excludes validation, champion tests, and replays. |
| **Playback frames / s (est.)** | The rate of browser animation callbacks during visible playback. Each estimate covers at least half a second and includes stalls. It does not count game ticks or confirm how many frames reached the screen. |

The game rate reads **No full generation** until the first new generation ends, or **Unavailable** for missing timing data. The frame rate reads **Inactive or waiting** when playback pauses, ends, or has too few samples. A comparison can still show a frame rate with zero visible pilots.

In **Run details**, **Latest group / visible limit** counts tracks in the newest group up to the visible limit. An earlier group can still be playing. The panel also shows pilot and generation totals. **Save · gen** gives the latest checkpoint's generation and size in bytes.

**Training workers** reflects the session state. It shows one while training runs or pauses and zero after it ends. It cannot tell you whether the worker is busy.

Hiding the tab or leaving **Training** stops playback and the regular updates to the rate display. The game keeps the selected comparison, playback position, and camera settings. Training can continue in the background, though the browser may suspend it. Closing the tab ends training. See [what survives a reload](bot-memory.md#what-survives-a-reload).

## What the comparisons check

The scrolling tests compare Wasm replies in Node and a browser worker. They run the same 16 pilots with 16, five, one, or zero visible. The summaries and final comparison must match. The tests also check when a group arrives and match each track and origin to its slot in the full group.

Recovery tests compare checkpoint bytes at the same visibility setting. These checks cover the tested plans and seeds. They do not measure drawing speed or test browser storage.

[Training guide](README.md) · [First run](first-run.md)
