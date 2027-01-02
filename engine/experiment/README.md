# Pip's local cave experiment

[`dd-experiment`](src/lib.rs) trains one bot locally in Pip's unranked arcade caves.
The [browser adapter](../web/README.md) exposes `Session` as `Practice`.
Pilots and their weights stay private to the bot.

## Session configuration

`Session::new(config_json: &str, seed: u32)` takes a JSON object as a string
and a local practice seed. Keep competition seeds out of every practice run.

```json
{
	"population": 256,
	"generations": 20,
	"visible": 12,
	"style": "chamber",
	"preset": "balanced",
	"weights": { "damage": 1.5 }
}
```

| Field | Accepted values |
| --- | --- |
| `population` | Integer from 16 to 1,024. Defaults to 256. |
| `generations` | Integer from 1 to 100. |
| `visible` | Integer from 0 to `population`. Defaults to 12. |
| `style` | One of the six [cave styles](#cave-generator-v3). |
| `sections` | Required for `custom`. Omit for all other styles. |
| `route` | Optional [scrolling plan](#scrolling-caves-v4). Omit for a single room. |
| `preset` | `balanced`, `speed`, `safety`, or `precision`. |
| `weights` | Optional object of [reward multipliers](#rewards-v6) from −3 to 3, and up to 10 for `time`. Omitted terms default to 1. `spin` is accepted and ignored. |
| `extras` | Optional object of [multipliers for how Pip flies](#extra-rewards-v7) from −3 to 3. Omitted ones are 0. |

Rust validates `preset` as a label and reads the multipliers from `weights`.
If you set `preset` to `speed` and omit `weights`, all eight multipliers stay at 1.
Invalid values, missing required fields, and unknown fields return `Err(String)`.
The Vue client sends all eight values when you start training.

## Cave generator v3

Without `route`, each trial uses one room, one checkpoint, and a 10-second
limit. The [generator](src/game/cave.rs) sizes each window as a fraction
of the height available to Pip's centre after placing walls and hazards.

| `style` | Course | Checkpoint and finish |
| --- | --- | --- |
| `chamber` | Open chamber | Each window spans 44%. The seed sets each centre separately. |
| `starter` | First flight, a warm-up at one third of the Open chamber distance | Full height. Even untrained pilots can finish. |
| `breeze` | Wide bend, two thirds of the Open chamber distance | Centred, 84%. |
| `gentle` | Gentle turns, a narrower arch | Centred, 72%. |
| `random` | Fully random, one to five sections with a chimney or drop and at least one hazard | Centred, 72%. |
| `custom` | Custom, one to five ordered sections in one cave | Centred, 72%. |

For `custom`, supply an array of [section objects](src/game/sections.rs),
such as `"sections":[{"shape":"dip","difficulty":"easy","hazard":"ice"}]`.
Each `random` field gets a fresh draw per cave.

| Field | String choices |
| --- | --- |
| `shape` | `straight`, `rise`, `dip`, `arch`, `slalom`, `chimney`, `drop`, `random` |
| `difficulty` | `easy`, `medium`, `hard`, `random` |
| `hazard` | `none` by default, `ice`, `magma`, `thorns`, `random` |

## Scrolling caves v4

Add `route` to opt into generator 4 for any of the six styles. Set `version`
to 4, `seed` to a nonzero `u32`, and `screens` to an integer from 2 to 6.
For `custom`, supply one section and one integer pick from 0 to 4 per screen.
Other styles omit `sections` and `route.picks`. Explicit `null` is invalid.

```json
{
	"population": 256,
	"generations": 2,
	"style": "custom",
	"preset": "balanced",
	"route": { "version": 4, "seed": 4729, "screens": 2, "picks": [4, 2] },
	"sections": [
		{ "shape": "chimney", "difficulty": "easy", "hazard": "ice" },
		{ "shape": "drop", "difficulty": "medium", "hazard": "magma" }
	]
}
```

Reusing the session seed repeats the layout seed schedule, including tests.
`route.seed` and the picks vary each screen without changing that schedule
or consuming pilot draws. A fixed route still gets three fresh training
layouts per generation. To reproduce a cave, keep the style, sections, route,
and layout seed together.

Each screen spans 64 illustration units with 15 seconds to its exit. HP, motion, and memory carry across joins. Each join is a checkpoint.
The finish sits five units before the end. The example has a checkpoint at
x = 64, a finish at x = 123, and two separate countdowns. Only a test walks the
centreline of a 24-screen cave. Practice rejects that length.

Practice resets the countdown only at the next valid gate. The deadline tick
itself is too late. In replays, `gateLimitsMs` lists allowances through the finish,
`timeLimitMs` is their sum, and `deadlineMs` or `trackDeadlinesMs` gives the
actual final deadline on the continuous timeline. The clock is per pilot.
The rules apply to training, tests and replays regenerated from existing
weights. They change neither the save format nor the official file clock.

## Caves made of rooms v5

Set `route.version` to 5 for a cave that climbs, falls and doubles back. It
needs a nonzero `seed` and from 2 to 6 `rooms`, and takes no `sections`. The
style is `random` or `custom`. Explicit `null` is invalid.

```json
{
	"population": 256,
	"generations": 20,
	"style": "random",
	"preset": "balanced",
	"route": { "version": 5, "seed": 4729, "rooms": 3 }
}
```

A `custom` cave adds `route.plan` with one entry per room:

| Field | String choices |
| --- | --- |
| `kind` | `hall`, `passage`, `shaft-up`, `shaft-down`, `hook-up`, `hook-down`, `zigzag`, `cavern`, `random` |
| `difficulty` | `easy`, `medium`, `hard`, `random` |
| `hazard` | `none`, `ice`, `magma`, `thorns`, `random` |
| `mover` | `none`, `drifter`, `lift`, `shutter`, `random`. Each kind takes [some of them](src/game/rooms/plan.rs). |

Each entry also has a nonzero `stamp`. It gives the room its shape, so a room
stays the same when it moves to another place in the plan.

The builder sets `mover` to `none`. A `random` kind is drawn for each new layout,
keeping the card's difficulty and hazard. [Previewing a course](src/game/rooms/view.rs)
uses the same generator as training. Only the example includes a [suggested
line](src/game/rooms/guide.rs) around spikes. Pilots never receive it.

The walls are [closed outlines](src/game/rooms.rs), not a floor and a roof for
each x. Every room is entered and left to the right through the same doorway,
and only turns back inside. Its gates follow the way through. A hook and a
zigzag have two turn gates before their exit, and each of these counts as a
checkpoint. In a turn and in an easy room, the gate is as wide as the way. No
gap is ever narrower than 3.5 units, and Pip is 2.5 wide.

Easy rooms lead her into each new direction. Their ways back and down slope, and
where a wall turns towards her it follows an arc, so no joint bends by more than
5 degrees. A slide then costs almost nothing at a calm speed. At 0.1 units per
tick it's nearly always free. At 0.2 the median loss was 7 HP on the way up and 3
on the way down, and at 0.3 it was 24 and 54. A cavern has no such arcs, and the
wall with a spike may keep a sharper corner. Medium and hard shafts, hooks,
zigzags and halls have square corners and upright walls.

### Great cavern navigation

On a custom room plan with a cavern or mystery room, the optional boolean
`waypoints` selects the new [cavern readings](../../docs/training/neural-network.md#great-cavern-readings).
Both values credit approach to the doorway. With `true`, positive progress can
also come from approaching intermediate open lanes during the first half of
training. The targets have no effect on the jets, checkpoint count, memories,
exam, comparison flights or official scoring. A group replay uses the original
generation for the progress events.

The PIPS v7 header records `rules.cavern` as 1 for false and 2 for true.
Omission keeps the original readings and horizontal progress for historical
saves. Both versions use the same weights, memory, input order and seed
schedule. Install this reader in the rollback build before enabling the
option in the game. Earlier builds reject a rule they do not recognise.

## Official flights

The [monthly challenge](../../docs/monthly-championship.md) flies one saved
brain through one finished cave. **Only the server will do this,** because only
the server will have the cave. The game calls none of it. The server's part and
the program that makes the cave don't exist yet.

| Call | Result |
| --- | --- |
| `Session::champion_brain(save)` | The weights of the first in rank, as 26,456 bytes of little-endian `f32`. Nothing else in the save has to leave the browser. |
| `Session::brain_kind()` | A name for the motion, the inputs and the network that a brain needs. A race takes brains of one kind only. |
| `OfficialCave::read(file)` | A cave to fly any number of brains in, or an error. The message says what is wrong with the file, but never quotes a number from it. |
| `cave.fly(brain)` | A [summary](#summary-of-an-official-flight) and a [recording](#recording-of-an-official-flight). The same brain in the same cave always gives the same. |

**`fly` refuses a brain before the first step, and only because of the brain.**
So a refusal tells nothing about the cave. It needs the exact length, and no
weight may be larger than 10<sup>18</sup> or anything but a number.

### Cave file

JSON in UTF-8. The engine works out the walls' faces and the grid again, and
refuses a file that a flight couldn't rely on.

| Field | Meaning |
| --- | --- |
| `version` | 1 |
| `size`, `start` | The cave's width and height, and Pip's centre at launch, as `[x, y]`. She stands on the ground there, so the ground is 1.25 below it. |
| `ticks` | The time limit, with 120 ticks a second |
| `rings` | The outer outline, then the islands, as lists of `[x, y]`. Open space is on the left of each. **Keep the order of rings and points.** It decides which wall counts when Pip touches two at once. |
| `rooms` | From 1 to 12, from left to right: `spec` with `kind`, `difficulty`, `hazard`, `mover` and `stamp`, the corners as `x` and `y` from low to high, and the first gate and the one after the last as `gates.start` and `gates.end`. In a room of a [vertical kind](src/game/rooms/plan.rs), height counts as progress. |
| `gates` | In the order of the way, the last one is the finish: the opening from `a` to `b`, the whole way there as `span`, the direction `dir`, the distance from the start along the way as `s`, `room`, and `turn` for a gate inside a room |
| `movers` | Obstacles that move: `kind`, the ends `a` and `b`, the radius `r`, `travel`, `period` and `phase` in ticks, `anchored` and `room` |
| `hazards` | Spikes, only for the picture: `kind`, `shape` with three points, and `room`. Their edges have to be in the outline too. |

A practice cave has the same form, so a [replay](#replay-fields) shows all of
it except `s`. The [Wasm check](../../frontend/verification/parity/official.mjs)
makes files that way. Practice still ends at six rooms.

### Summary of an official flight

JSON for the [ranking rules](../../docs/monthly-championship.md#rules). The
player must never see all of it.

| Field | Meaning |
| --- | --- |
| `outcome` | `finished`, `destroyed` or `timeout` |
| `hp` | The health at the end |
| `gates` | The time in milliseconds and the health at each gate she passed, as `[ms, hp]`. The finish isn't one of them. |
| `ms` | The time of the finish. **A failed flight has none,** because its end would tell how far away a wall is. |
| `reached` | Only for a failed flight: how far along the way she got, in ten-thousandths of a unit. Turning back loses nothing, and flying past a gate brings no more than reaching it. |

### Recording of an official flight

Little-endian bytes, for the replay after the month. **It shows the cave,** so
it stays on the server until then.

| Bytes | Meaning |
| --- | --- |
| 0 to 4 | `PIPF` and the version, 1 |
| 5 to 8 | The time of the last frame in milliseconds, as `u32`. The others are 1/15 of a second apart. |
| Then 17 for each frame | `x`, `y` and the angle as `f32`, the health, and the power of the up, down, left and right jets in whole percent, one byte each |

## Flight bodies

The optional plan field `chassis` chooses a set of fixed rules. Omitting it
selects Pip. The same choice drives training, tests, exams, inspection and
local replays. Every body starts with 100 HP, uses the same four controls
and 29 inputs, and has the same radius and speed limit.

| Body | `chassis` | Motion | Push per jet | Response per tick | Hit multiplier |
| --- | --- | ---: | ---: | ---: | ---: |
| Pip | `pip` | 9 | 0.0040 | 0.10 | 450 |
| Miso | `scout` | 10 | 0.0032 | 0.11 | 360 |
| Zip | `racer` | 10 | 0.0050 | 0.07 | 450 |
| Luma | `acrobat` | 10 | 0.0038 | 0.18 | 540 |

Use the [reference motion](#motion-v9) below for all four. Motion 10 takes
its push, response and damage coefficient from this table. At each tick a
jet closes the given fraction of the gap to the requested power. The hit
multiplier replaces 450 in the HP formula. Clothes and voice never enter a
plan. The closed official runner continues to fly the reference body.

## Motion v9

Cave distances use illustration units with no defined SI scale.
[Pip's motion](src/game/motion.rs) updates 120 times per game second.
Right is positive x and up is positive y.

Pip has four jets, always in the order **up, down, left, right**. Each is named
after the way it pushes her, and its puff leaves on the other side. Their
directions are fixed to the screen. Pip never turns.

| Rule, per tick | Value |
| --- | ---: |
| Push of each jet at full power | 0.004 |
| Build-up, as a share of the way to the asked power | 0.1 |
| Speed limit, the same in every direction | 1.0 |

Pip flies as if in space. Nothing pulls her down and nothing slows her, so she
keeps drifting until a jet or a wall stops her. The four jets are equally
strong, and a jet at a given power gives the same push at any speed. Stopping
takes an opposite push as long as the first.

`thrust` converts each signed choice to a request. From −0.05 to +0.05 the request is zero. Beyond that band, power grows linearly to full at either end. Every tick the body smooths the signed request, then splits it between the opposing jets. Positive thrust pushes right or up. Reversals never light both jets on one axis.

The speed limit is only a safety net. A compile-time check proves that no tick
can carry her centre through a wall, whatever the jets do. A change to these
constants that breaks the proof doesn't build.

`a` holds a lean of at most 0.35 radians for the replay. It follows the side
jets smoothly and grows counterclockwise, so a push to the right leans her
clockwise and gives a negative value. The lean never affects flight, look lines
or contact.

The game tracks contact separately for the floor, roof, and each end wall.
A hit costs HP when contact starts. While Pip already touches a surface, a new
blow into it costs HP only if her speed into it is above 0.045. A jet adds at
most 0.004 per tick, so resting and slow scrapes stay free, but sliding along
the floor into a spike costs as much as flying into it. If two faces of the
floor, or of the roof, stop her in the same tick, only the harder blow counts. An
end wall and the floor or roof each count. In a cave made of rooms, all faces
that stop her in one tick count as one blow. Damage leaves handling unchanged.

Pip is fragile. The cost depends on her speed into the wall and on her whole
speed, so flying fast into a slope hurts even at a flat angle:

```text
blow = sqrt(speed into the wall × whole speed)
HP lost = 450 × (blow - 0.045), never below zero
```

| HP lost at a speed of | 0.1 | 0.2 | 0.3 | 0.5 |
| --- | ---: | ---: | ---: | ---: |
| Straight into the wall | 25 | 70 | all | all |
| At 30° from the wall | 12 | 43 | 75 | all |
| At 10° from the wall | 0 | 17 | 36 | 74 |

A slow touch and a careful landing cost nothing. Until motion 6, only the speed
into the wall counted, at 330 HP per unit. A hit at 10° and 0.5 then cost 14 HP.

Single rooms keep an older corner rule. Rounding on a second contact with the
same slope can stop Pip's slide there. Scrolling caves require opposing contact
normals (`dot < 0`) for a corner stop. Pip stops only if correcting the second
contact would send her back into the first face. Touching the same slope twice
cannot trigger that stop. In both, the second face costs only the HP by which
its blow is harder than the first.

Each pilot starts every [trial](src/game.rs) with 100 HP, zero previous
choices, and zeroed [GRU memory](../neural/README.md). Every four ticks
the pilot reads [29 inputs](../../docs/training/neural-network.md#game-inputs-and-outputs-version-5)
and chooses signed thrust for both axes. Inputs 24 and 25 give the offset to the active
opening's centre.

Pip's centre must cross every checkpoint in order, then the finish, moving
right with HP left before time expires. The game interpolates the crossing
height between ticks and accepts both window edges. The bands do not block
Pip or the look lines. After a miss, Pip must return left and cross again.

## Rewards v6

Single rooms use generator 3 and scrolling caves use generator 4. Both use
rewards 6. Practice rewards have no effect on championship scoring.

Progress starts at zero and keeps the best valid route fraction. On approach, the
fraction is `(targetX − startX − distance) / (finishX − startX)`. Distance
measures the shortest line to the active window. Wall contact and positions
at or beyond a missed window earn no new approach credit.

Crossing each checkpoint guarantees at least its route fraction. Finishing
sets progress to 1. First flight uses horizontal progress up to the active
marker, including slides.

The [score](src/score.rs) combines three training caves per pilot in `f64`.
A zero multiplier disables a term. A negative multiplier reverses its effect.

| Term | Points per cave before the multiplier |
| --- | ---: |
| `finish` | +1,000 on completion |
| `progress` | +500 × best valid fraction |
| `checkpoint` | +200 for the single-room checkpoint, or +200 × `passedCheckpoints / checkpointCount` in a scrolling cave |
| `health` | +0.5 per remaining HP on completion only |
| `time` | −0.5 per second |
| `damage` | −0.5 per HP lost |
| `spin` | Always 0. Retired with rewards 6, because Pip no longer turns. Its multiplier is ignored. |
| `loss` | −60 at zero HP |

Each checkpoint counts once, on its first valid crossing in order. Pip keeps
the credit after a reversal, timeout, or loss of all HP. Crossing the same
checkpoint again earns nothing. Pip must still clear them all to finish.

In scrolling practice and the final exam, `backtrack` costs up to 15 points
per flight, independent of the multipliers. Each previously cleared checkpoint
crossed back through its opening counts once. Sum those counts across flights
on the same plan and multiply their share of available checkpoints by −15.
The breakdown omits a zero penalty. A memory flight includes its penalty in
`memory`. No official result or single-room fixture uses this cost.

For scrolling checkpoint credit, sum the integer counts across all three
caves. Divide total passes by total available checkpoints once. Multiply
that fraction by `weights.checkpoint × 200`. The other terms use the mean
over the three caves.

For example, three six-screen caves have 15 checkpoints in total. With
the default multiplier, both `[4, 1, 1]` and `[1, 1, 4]` passes earn
`(6 / 15) × 200 = 80` points. Cave order cannot break a tie on this term.

### Extra rewards, v8

Seven additional multipliers measure a fraction from zero to one. Each is worth 150 points at full scale, with a negative sign for `impact` and `turn`. The latter sums one minus the cosine of each heading change, capped at four before dividing by four. A right angle adds one. Velocity samples close to rest are ignored for turns.

| Key | Fraction |
| --- | --- |
| `impact` | Largest HP loss on one tick divided by 100 |
| `speed` | Mean speed at decisions divided by top speed |
| `launch` | Fraction of the clock left at the first gate, zero if missed |
| `glide` | Mean normalised speed weighted by unused jet power |
| `turn` | Accumulated changes of heading as described above |
| `clean` | Sections completed without damage divided by all sections |
| `fast` | Sum of normalised speeds at passed checkpoints divided by all checkpoints |

The optional `technique` array carries these multipliers as seven exact bit patterns in this order. A nonzero value requires v8. The original arrays and the PIPS v7 container stay intact.

### Extra rewards, v7

A plan can also score how Pip flies. [`habits.rs`](src/game/habits.rs) follows
every flight 30 times a second and never changes it. A plan whose `extras` are
all 0 is the same as a plan without them: the same scores, updates and saves.

| Extra | Points per cave at a multiplier of 1 |
| --- | ---: |
| `miss` | Up to −150, in full if the flight ends 30 units or more beyond a missed opening |
| `centre` | Up to +150, for the middle of every checkpoint and the finish |
| `near` | −8 per second within one unit of a wall, −150 at most |
| `idle` | −30 per second below 1.2 units per second, −150 at most |
| `detour` | Up to −150, in full if her way is half as long again as the way she got ahead |
| `up`, `down`, `left`, `right` | +100 per second at full power, +150 at most for each jet |
| `jumpy` | −25 per change of one jet from off to full power, −150 at most |
| `height` | Up to +150 for the share of the course she covers in the upper half. A negative multiplier pays for the lower half instead. |
| `dance` | +100 per hop, which rises and falls by at least one unit, +600 at most |

Amounts per second, change or hop are those of a two-screen course. A longer
course multiplies them by `2 / screens`, because its flights last longer. In
general that is 18 seconds divided by a distance-based reference duration,
independent of [gate clocks](../../docs/training/levels.md#time-per-gate). The limit
applies to each cave, before the mean over the three caves.

On **First flight**, checkpoints and the finish are as high as the cave. Nobody
can miss them, and they have no middle to aim for, so `miss` and `centre` are
always 0 there.

Caves made of rooms count all twelve as well:

- **Openings** work in the direction of each gate. She misses one if she flies
  past it through the same doorway or bend. In a bend and in an easy room the
  gate is as wide as the way, so nobody can miss it.
- **The upper half** is where she has less free space above her than below. If
  she sees neither end, the middle of the room decides. In a shaft, this pays
  for its upper part.
- **A detour** compares her way with the route through the rooms.
- **A room uses about 11 reference seconds**, so the factor is about `18 / (11 × rooms)`.

The points live in [`score.rs`](src/score.rs). The page repeats them in
`frontend/src/setup/extras.ts`, and a frontend test compares the two.

`Session::measure_changes(bytes)` shows what a training changed. It flies the
winner of the previous plan, or a new bot's first champion, and the saved
champion through the same 16 caves. No other part of the plan flies these
caves. The JSON gives one measured flight per cave for each of the two, and
the mean points per reward for the saved champion. It never changes the save.
After the first generation of a new bot there is nothing to compare yet. Then
`from` is `none`, and both lists hold the same flights.

## Seed schedule and evolution v1

The [seed schedule](src/evolution.rs) uses separate SplitMix64 streams for
reproduction and six cave sets. Each cave seed carries its domain in the
top four bits. Within a domain, collisions advance to the next unused value.

The three shared training caves per generation determine rank. Only the
[final exam](#final-exam) can change it afterwards. The
session ranks pilots by mean score after all trials, breaking ties by earlier
slot. Each new generation keeps the top 5% and adds 5% fresh pilots. Both
counts round to nearest, halves up, with at least one each. At 256 pilots,
each group has 13.

Initial and fresh pilots draw weights uniformly from `[-0.35, 0.35)`.
Each remaining slot copies the best of five distinct random parents without
crossover. Mutation strength starts at 0.12. A child inherits its parent's
strength times `exp(0.2 × Z)`, clamped to 0.02 through 0.30. Each weight has
an independent 10% chance of adding that strength times a new standard normal
draw. All normal draws, including `Z`, use the Box-Muller method.

## Updates and recordings

`advance(count: u32)` returns a JSON string after at most `count` candidates
and stops at the first generation boundary. Every reply includes `population`,
completed `generation` count, `evaluated` pilots in the current generation,
and `done`. At a boundary, `evaluated` resets to zero. A zero count or a call
after completion returns only these fields. The reply that sets `done` comes
before the [final exam](#final-exam).

`set_visible(count: u32)` caps the request at the population. Slot 0 fixes
the count for that generation. Zero skips live tracks and intermediate
comparisons. Training, scheduled validation, and the final comparison still
run. Visibility changes neither selection nor scores. Match the saved
visibility setting before comparing checkpoint bytes.

### Live samples

Check every reply for `sample`. The session sends the selected pilots' first
training flights once, in the reply that completes the set. The one-based
`sample.generation` can exceed `generation` by one. Each [track](src/sample.rs)
contains measured `[t, x, y, a, hp, up, down, left, right]` poses, including that
pilot's final pose. The last four are the applied jet powers as whole numbers
from 0 to 100.

| Plan | Slots for `n` visible pilots | Sample arrives | Maximum poses per track |
| --- | --- | --- | ---: |
| Single room, one or more | First `n` slots | In the batch containing slot `n − 1` | 100 |
| Scrolling, one visible | Slot 0 | In the first batch | 451 on screens, 1,081 in rooms |
| Scrolling, two or more | `floor(i × (population − 1) / (n − 1))` for zero-based index `i` | In the generation's final reply | 451 on screens, 1,081 in rooms |

Scrolling samples pair `sample.pilots[i]` with `sample.tracks[i]` in ascending
slot order. For example, `{"slot":23,"origin":"mutated"}` describes a copy
that went through mutation. The label uses the same rule as reproduction,
based on the available parents, population size and slot. Labelling a pilot
creates no extra network and consumes no random draws.

With one visible pilot, the only track shows slot 0. In generation 1 of
a fresh plan, all pilots are `fresh` and slot 0 is the first pilot drawn.
A continuation starts with the `unchanged` saved winner. From generation 2
onward, slot 0 is the previous generation's winner, also `unchanged`.

When a generation has parents, two visible pilots show one unchanged and one
fresh pilot. Three or more cover all three origins. At 256 pilots and 12
visible, scrolling shows one unchanged, ten mutated, and one fresh pilot.
Their slots are `0, 23, 46, 69, 92, 115, 139, 162, 185, 208, 231, 255`.
Single-room samples omit `pilots`. The same settings show only unchanged
pilots because the first 13 slots keep the previous leaders.

Call `enable_lead_events()` before the first batch for [events and course progress](../web/README.md#optional-lead-events) on the visible tracks. These annotations stay out of saves.

### Final exam

The reply that ends the last generation is `done` and carries
`exam: { pilots: 16, caves: 16, flown: 0 }`. Its champion can be saved, so
a caller may stop there. Each further `advance` with a count above zero flies
one of the 16 best pilots through all 16 exam caves and adds one to `flown`,
starting with the champion. These replies have no `summary`.

The last one also has `finishes`, the winner's finished caves. The
best [score](src/score.rs) over the 16 caves wins, with the plan's own weights.
A tie keeps the earlier rank. If the winner isn't the champion of the last
generation, she moves to the front of the ranking and this reply has a new
`comparison`. In a generation that has one, `validation` comes again too, with
her results.

`checkpoint()` keeps the old ranking until that last reply. The format has no
field for the exam, and a restored plan that is complete never takes one.

Every course has the exam, [caves made of rooms](#caves-made-of-rooms-v5) too. Its
16 levels are built once and kept for all 16 pilots.

One optional test measures [what the exam changes](../../docs/training/evolution.md#what-the-exam-changes).
It trains 16 bots with and without it and flies their champions through 64
unseen caves. `EXAM_BOTS=2` runs only the first two bots.

```sh
cargo test --manifest-path engine/experiment/Cargo.toml --locked --release --lib exam::tests::what_the_exam_changes -- --exact --ignored --nocapture
```

### Generation results

| Seed domain | Report fields | Flights counted |
| --- | --- | --- |
| 1. Training | `summary` at each boundary | Three fresh caves per pilot, `3 × population` flights. |
| 2. Validation | `validation.seeds`, `validation.initial`, and `validation.champions` every tenth generation | Three fresh caves shared by all frozen pilots. `initial` pools `3 × population` flights. Each champion flies three. |
| 3. Replay | `comparison.seed`, `comparison.early`, and `comparison.latest` | One shared fixed cave, excluded from test statistics. |
| 4. Test | `comparison.earlyStats` and `comparison.latestStats` | Eight other fixed caves per champion. |
| 5. Exam | `exam.finishes` | 16 fresh caves for each of the 16 best pilots, after the last generation. |

`summary.best` and `summary.median` describe pilot scores. `summary.terms`
gives the winner's signed contributions. `summary.simulatedMs` sums the rounded
`Trial.ms` values for all `3 × population` training flights in the completed
generation. It excludes validation, replay, and test flights. Measure elapsed
wall time separately.

The summary and [evaluation statistics](src/evaluation.rs)
include crashes and timeouts in `completion`, `progress`, and `meanHp`.
Validation and test statistics also report `trials` and the finishers'
`medianMs`, or `null` if nobody finishes.

Validation freezes the pilots that flew generation 1 of this plan. Each
`champions` entry gives `generation` and `stats` for the winner of generation 1
or a multiple of ten through the current generation. Each training slot
evaluates one initial pilot and at most one older champion when validation
is due. The new champion flies after ranking.

A fresh plan uses its generation 1 winner as `early`, so both sides match
in generation 1. A continuation uses the saved winner on the new plan's
caves. `latest` always uses the current winner, even after a regression.

### Replay fields

Each run reports `finished`, `checkpoint`, `progress`, `hp`, `ms`, and `tape`.
Practice runs on screens and rooms also report `deadlineMs`, the absolute
deadline for that pilot’s last target. Live groups give one per track in
`trackDeadlinesMs`. The game records `tape.frames` every eighth tick and on
the final tick.
Times are in milliseconds. Each frame adds 32 `memory` values, 22 ray
endpoints in `rays`, `choices` and `jets` to the pose. The two `choices` are the horizontal and vertical answers from −1 to +1. Inputs 26 and 27 read them back. The four `jets` are applied powers from 0 to 1 in up, down, left, right order. All start at zero. Live tracks contain only poses and powers.

Each tape and live sample carries one course with `length`, `height`, `gate`,
`finish`, `roof`, `floor`, and any `hazards`. Only `starter` omits `gateWindow`
and `finishWindow`, the inclusive `[lowY, highY]` ranges.

Scrolling courses add `screenWidth`, `timeLimitMs`, `gateLimitsMs`, and ordered
`checkpoints`. Room courses carry both timing fields inside `level`.
Each join has an `x` and, except on `starter`, a `window`. `gate` and
`gateWindow` describe the first join.

Only scrolling runs in `comparison.early` and `comparison.latest` add two
integers. `passedCheckpoints` counts the joins Pip cleared in order.
`checkpointCount` equals `tape.checkpoints.length` (`screens − 1`).
`checkpoint` becomes true when the counts match, even if Pip misses the
finish. Single-room runs omit both counts.

## Local saves

`checkpoint()` returns opaque bytes at a completed generation boundary,
including the last. It fails before the first result and during partial
generations. Keep each bot's last complete save until the next write succeeds.

- `Session::resume(bytes)` restores the configuration, generation, ranked
  pilots, archives, and random stream. A finished plan stays finished.
- `Session::continue_on(bytes, config_json, seed)` starts at generation zero
  with the saved ranks as parents. Use a new seed for new layouts.
  The new population sets both quotas. Slot zero keeps the saved winner.
  First-generation tournaments draw from the saved ranks.

If you expand a saved population from 16 to 1,024 pilots, the game cycles
through the 16 saved ranks to fill 51 unchanged slots. The 35 repeats limit
variety in the first generation of the new plan.

Both loaders check the whole [PIPS v7 container](src/checkpoint.rs).
Motion 9 saves omit `chassis`, keeping Pip's bytes intact. Motion 10 requires
a known [flight body](#flight-bodies) other than Pip. Older games reject
these rules. Resume keeps the original body. `continue_on` rejects a plan
whose body differs from the saved one, even when both use motion 10.
Omitting `chassis` still means Pip. A different body needs a new population.
A plan with [new measurements](#extra-rewards-v8) writes rewards 8. Otherwise a plan with [extra rewards](#extra-rewards-v7) or a
`time` multiplier above 3 writes rewards 7, every other plan rewards 6. The
brains are the same, so a bot can change rewards with each new plan. A
game from before rewards 7 refuses such a save instead of dropping a part of
its plan. The saved plan also determines the generator. A single room without
`route` uses generator 3, a scrolling cave uses 4 and a vertical cave or
custom room plan uses 5. All three are valid in PIPS v7. Resume keeps the
saved rules. A continuation can use the same parents on another course.

Both loaders require `dd-experiment@0.1.0`, version 5 of the input order,
version 4 of the network layout, and version 1 of the seed schedule and
evolution. The layout has dimensions `[29, 24, 32, 12, 2]` and 6,614
parameters.

Saves from before the four jets use container 1 or 2. Bots with 16 memory
values use container 3. Container 4 has no copy of the bot's first champion,
and its bots learned to fly with gravity. Container 5 has four outputs. Container 6 uses a fixed sensor fan.
Both loaders and the champion inspection stop at that number, for example with
`unsupported Pip checkpoint version 4, expected 7`.
An older game refuses a container 7 save in the same way. A container 7 save
with any other rule number fails with `incompatible Pip checkpoint rules`.
The rule numbers count before the course is read, so a save with a course
from a newer game gets the same answer. Earlier games and drafts used 1 to 6
for motion and 1 to 5 for rewards.
Invalid headers, lengths, checksums, or pilot values also cause errors.
Keep rejected bytes for a compatible build or restore a known good save.

The JSON header allows 2,048 bytes. Framing and checksum add 11 bytes.
Each pilot record uses 26,460 bytes of little-endian `f32` values for
mutation strength and weights. Saves include the ranks and older champions.
A fresh plan rebuilds its initial pilots from the seed. A continuation also
stores its initial group while validation remains, then only the prior
winner. So the usual save holds two groups: after generations 1 to 9 of a
continued ten-generation plan it takes 13.7 MB with 256 pilots, or 54.8 MB
with 1,024. With one group, the same populations take 6.9 MB and 27.4 MB.

A continued save can end with the bot's very first champion, the winner of
generation 1 in its first level. This end takes 26,468 bytes: a 4-byte mark,
one pilot record and a checksum that also covers the save before it. The save
before it is complete, so a full browser can cut the end off and still store
the training. `continue_on` carries the copy to every later level. A bot that
lost its copy never gets another one. A first level needs no copy, because its
older champions start with the same pilot. The mark reads as NaN, which no
record can hold. The copy never changes training.

Saves omit frames, working memory, partial trials, and score history.

## Verification

The native library test command runs from the repository root with the locked
dependencies cached.

```sh
cargo test --manifest-path engine/experiment/Cargo.toml --locked --offline --lib -j1 -- --test-threads=1
```

`practice_fixtures()` runs three fixed cases outside any session. The
[Wasm comparison](../web/README.md#game-verification) checks every game tick.

### Historical single-room comparison

The results in this section come from before 30 December 2026, when Pip had
two boosters, 32 inputs and 2,990 weights. The commands now fly her four jets,
so a new run can't reproduce these numbers. Never pool the two.

The optional native audits run from `engine/experiment/` without `route`.

```sh
cargo test --release --locked --offline --jobs 1 --lib game::baseline::generation_one -- --exact --ignored --nocapture --test-threads=1
cargo test --release --locked --offline --jobs 1 --lib game::baseline::paired_chamber -- --exact --ignored --nocapture --test-threads=1
cargo test --release --locked --offline --jobs 1 --lib game::baseline::memory::reset_each_decision -- --exact --ignored --nocapture --test-threads=1
```


- `generation_one` counts finishes per pilot across three training caves.
- `paired_chamber` compares the champions of generations 1 and 10 with a
  fixed set of jet commands selected by grid search. The recorded study
  used a pair of booster commands. Evolution and grid
  search each use 7,680 training flights per seed. All three pilots fly
  the same eight test caves per seed.
- `reset_each_decision` repeats training and evaluation on the same eight
  session seeds with fresh GRU state at every decision. The pilot still
  receives its previous choices.

The original Open chamber study has no confirmed Git revision. The build
recorded for the [Node and Chromium checks](../web/README.md#single-room-checks)
applies only to those checks. Record any rerun separately.

The generator 3 Open chamber runs used 256 pilots, balanced rewards,
zero visible, and eight test caves per seed. The session seeds were 1031,
2027, 3041, 4051, 5077, 6089, 7001, and 8123. Each column counts finishes
out of 64.

| Pilot | Generation 1 | Generation 10 |
| --- | ---: | ---: |
| Native Rust | 35 | 46 |
| Wasm in Node | 35 | 48 |
| Native with memory reset at every decision | 51 | 41 |

Five native runs improved, two tied, and seed 2027 fell from seven finishes
to four. The fixed command pairs finished 29 of 64. The native and Wasm
differences in this study remain unexplained. The reset group started
16 finishes ahead. These results do not establish a general memory
advantage or predict performance on scrolling routes.

Training totals alone cannot establish learning. Record the revision,
commands, rule versions, seeds, configuration, and failures with each run.
If nobody finishes, report progress and failure locations and leave finish time blank.

### Optional native studies, protocol 2

This section describes the recorded studies, which also belong to the two
boosters. To repeat them, check out the revisions in the
[results](../../docs/training/results.md) first. The same commands in this
version fly without gravity, with 32 memory values, 6,614 weights, motion 9 and
rewards 6. Feedforward then writes protocol 6 and attribution writes `"6.0"`.
Never compare those logs with the recorded ones.

Run each command separately from `engine/experiment/` with cached dependencies.
Keep `--exact` so a name cannot also select its replication. Record the commit,
platform, `rustc -vV`, command and wall time with each log.

```sh
out=$(mktemp -d)
cargo test --release --locked --offline --jobs 1 --lib tests::attribution::study -- --exact --ignored --nocapture --test-threads=1 > "$out/attribution-original.log"
cargo test --release --locked --offline --jobs 1 --lib tests::attribution::replication -- --exact --ignored --nocapture --test-threads=1 > "$out/attribution-replication.log"
cargo test --release --locked --offline --jobs 1 --lib game::baseline::feedforward::chamber_arms -- --exact --ignored --nocapture --test-threads=1 > "$out/feedforward-original.log"
cargo test --release --locked --offline --jobs 1 --lib game::baseline::feedforward::chamber_arms_replication -- --exact --ignored --nocapture --test-threads=1 > "$out/feedforward-replication.log"
```

Check that exactly one test passed per log. Keep lines beginning with `{` as
JSON Lines, including failed flights. Check the counts **in each set** before
interpreting any results.

| Study | Set field | Version field | Expected rows per log |
| --- | --- | --- | --- |
| [Attribution](src/tests/attribution.rs) | `study` | `protocolVersion` = `"2.0"` | 469 = 1 protocol, 33 condition, 330 generation, 25 divergence, 8 randomSearch, 56 champion, 7 pooled, 6 contrast, 3 claim |
| [Feedforward](src/game/baseline/feedforward.rs) | `set` | `version.protocol` = `2` | 103 = 1 protocol, 32 training, 64 champion, 6 contrast |

Report `original` and `replication` separately, whatever either shows. Only
the replication set used fresh seeds when the study first ran. Both sets
use known seeds in the [public rerun](../../docs/training/results.md#what-the-public-rerun-reproduced).
Each set pairs eight session seeds across conditions. For each seed and
condition, 256 pilots fly three caves each for ten generations, or 7,680
scored flights. Training rewards alone select champions. All champions in
a set fly the same 64 unseen Open chamber caves in seed order. The historical
table used only each winner's own eight (`ownCaves`, end exclusive).
These studies cover native single rooms with generator 3 and rewards 2.
They cannot establish results for Wasm or scrolling routes.

#### Check the shared reference

Compare the protocol rows' ordered `seeds`, `examCaves`, `examStyle` and
training counts. Match the attribution reference's `engine.build` and
`engine.rules` to feedforward's `version.build` and `version.rules`. Both
use Open chamber, balanced multipliers of 1, zero visible and no route.
For each seed, match `reference.first` and `reference.final` to `gru` at
rounds 1 and 10. Check `pilot` (64-bit FNV-1a over the little-endian bits of
mutation strength and all 2,990 weights), `stats`, checkpoint and crash counts.
Compare each cave's HP, elapsed time and finish status. Feedforward uses
`null` finish times for failures and rounds per-flight progress to four
decimals. Compare the ten reference summaries' `best` values and summed
`simulatedMs` with `winnerRewards` and `gameMs`. Feedforward skips unscored
session flights. Agreement on shared pilots checks reproducibility and
provides no independent replication across studies.

#### Primary outcomes

Use the eight paired seed differences per set. The 64 caves per champion
are repeated measurements. The two-sided sign-flip tests assume independent
seeds and differences symmetric around zero under no effect, conditional on
the chosen caves. Eight pairs give low power. A missed threshold cannot
establish equality. Treat other outcomes as exploratory.

**Attribution** records how often each setting changes training. The extra
first-seed run changes only the preset label. For unseen outcomes, subtract
the generation 10 reference from the changed condition. Compare mean HP
after raising the damage multiplier from 1 to 3 and completion after training
on Gentle turns. Report HP beside progress and completion because staying
still can preserve HP.

For inheritance, subtract each random search winner's completion from the
generation 10 reference. `random.best` has the highest single-round reward
at equal budget. `random.rescored` wins after the ten round winners each fly
all 30 training caves again, adding 300 flights. Each attribution claim
needs every required difference in the same direction with `p ≤ 0.05/3` in
both sets. An inheritance advantage needs all four comparisons to be positive.

**Feedforward** compares generation 10 completion for `ff16` minus `gru`.
Replication requires the same direction and `p < 0.05` in both sets.
Removing the gates and memory also changes the number of active weights.
The wider `ff58` and memory-reset `zero_state` comparisons are exploratory.
Every arm still sees its previous commands. Equal flight counts allow
different simulated times and mutation effects.
