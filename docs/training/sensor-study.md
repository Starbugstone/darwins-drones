# Do braking warnings help Pip finish?

We kept Pip’s current sensors. **Neither prototype showed a reliable improvement.** Both finished fewer flights in this trial, but results varied enough across the 12 training runs that we cannot conclude either design makes Pip worse in general.

Both prototypes made small changes in distance easier to detect near walls, estimated time to impact and allowed for the time it takes to reverse thrust. The blended version put all three signals into the existing wall readings. The separate version gave Pip two extra inputs for collision timing and braking. We tested the three ideas together, so we cannot tell which helped or hurt.

## Where flights ended

At generation 30 the blended brain got through Great cavern 475 times in 768 attempts. The current brain got through 465 times. The blended pilots that reached Passage had a median of 7.79 seconds left, compared with 9.22 seconds for the current pilots. In Passage, 170 blended flights timed out, up from 32. Just three training runs (6, 7 and 9) accounted for 143 of those 170 timeouts.

The separate brain lost all HP on 378 of 768 flights, compared with 269 for the current brain. Of the 149 losses in Passage, 131 came from runs 0, 8, 9 and 11. Successful flights had a shorter median time, but that comparison leaves out more than two thirds of the separate brain’s attempts. The logs show where flights ended. They cannot establish why a pilot failed.

## Flight results

Each row covers 768 flights on easy Shaft down, medium Great cavern and easy Passage. A pilot may leave the cavern and fail in Passage. Times are medians for successful flights. HP and progress are averages over all flights.

| Sensors | Generation | Finished | Left cavern | Lost all HP | Timed out | Progress | HP | Finish time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Current | 1 | 5/768 | 12 | 431 | 332 | 57.9% | 13.2 | 31.50 s |
| Blended | 1 | 26/768 | 54 | 503 | 239 | 58.6% | 12.0 | 34.24 s |
| Separate | 1 | 1/768 | 13 | 417 | 350 | 58.9% | 21.0 | 29.52 s |
| Current | 10 | 181/768 | 291 | 251 | 336 | 77.4% | 18.1 | 31.26 s |
| Blended | 10 | 113/768 | 179 | 466 | 189 | 73.3% | 5.3 | 30.63 s |
| Separate | 10 | 65/768 | 116 | 383 | 320 | 73.6% | 13.2 | 30.37 s |
| Current | 20 | 230/768 | 395 | 228 | 310 | 83.0% | 17.9 | 32.01 s |
| Blended | 20 | 166/768 | 361 | 332 | 270 | 78.9% | 8.3 | 32.88 s |
| Separate | 20 | 132/768 | 331 | 389 | 247 | 80.2% | 9.1 | 31.58 s |
| Current | 30 | 344/768 | 465 | 269 | 155 | 87.3% | 13.8 | 30.95 s |
| Blended | 30 | 264/768 | 475 | 258 | 246 | 84.1% | 11.3 | 32.96 s |
| Separate | 30 | 216/768 | 422 | 378 | 174 | 84.9% | 11.1 | 28.37 s |

### Finishes by training run

Each column represents one training run, numbered by seed in the list below. The three designs flew the same 64 layouts within a column. Each entry counts finishes out of 64 attempts.

| Version | Gen | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Current | 1 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Current | 30 | 13 | 0 | 0 | 55 | 54 | 55 | 0 | 31 | 9 | 54 | 26 | 47 |
| Blended | 1 | 0 | 10 | 0 | 0 | 7 | 9 | 0 | 0 | 0 | 0 | 0 | 0 |
| Blended | 30 | 0 | 46 | 27 | 0 | 40 | 44 | 7 | 3 | 47 | 0 | 50 | 0 |
| Separate | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 |
| Separate | 30 | 20 | 0 | 14 | 0 | 0 | 54 | 6 | 46 | 2 | 14 | 49 | 11 |

At generation 30 the blended brain beat the current brain on finishes in five runs and trailed in seven. The separate brain won five, tied one and trailed in six. Each run counts once in the comparison, since the 64 flights share a pilot. Two-sided paired sign-flip tests over all 4,096 ways to swap the two designs within runs gave p = 0.52 for blended and p = 0.21 for separate. For flights ending with no HP, the corresponding values were 0.94 and 0.37. These are exploratory comparisons on one course.

## What Pip could sense

All three versions cast the same 22 rays. The 16 around Pip reach 64 units and the six longer ones reach 96. Two long rays follow travel and the centre of the next gate. The [game at the time of the test](https://github.com/Starbugstone/darwins-drones/tree/70ff58c8f3eebfeff84b0e21e8ca7d1ccfe33b80) uses distance divided by reach. In Great cavern it already reduces that reading for a wall that Pip approaches quickly.

Only Great cavern uses the current speed adjustment. Both prototypes changed the wall readings in every room, including during the 20 warm-up generations. Pip therefore reached Shaft down with different training histories. Thrust, impacts, gate targeting and reward calculations stayed the same. Neither version applied the brakes for Pip.

- **Blended, 29 inputs.** Each ray reported a single clearance value. For a closing wall, half the weight came from distance alone and the rest included the time and braking estimates.
- **Separate, 31 inputs.** All 22 rays reversed the scale to report proximity, with higher readings for closer rock. Two extra inputs reported urgency and braking risk along the direction of travel. The other 21 rays lost the closing-speed adjustment they had in Great cavern. Changing the network size changed the initial weights and which weights mutations reached.

### From distance to a reading

For a hit at distance `d` from Pip’s centre on a ray of length `R`, the curved clearance was `C = (d/R) × (R + 16)/(d + 16)`. A 64-unit ray measured 0.30 at five units and 0.48 at ten, rounded to two decimals. The game’s linear readings at rest were 0.08 and 0.16.

For closing speed `v` in units per tick, the gap to the body was `g = max(0, d − 1.25)`. Timing clearance was `T = g/(g + 30v)`. This reaches one half at a quarter of a second to contact. Braking clearance was `B = g/(g + b)`, where `b` estimates how far Pip would move along the ray while braking.

For the unit direction `(x,y)`, let `a = |x| + |y|` and let `p` be the current signed jet power projected on that direction and divided by `a`. Pip’s full push is 0.004 units per tick squared per axis. Each tick her jets cover 10% of the difference from the requested thrust. The estimate was `b = v × (v/(2 × 0.004 × a) + 9 × (1 + p))`. The second term accounts for the time it takes to reverse thrust. At 24 units per second directly towards a wall, Pip needs about 8.6 units with the forward jet at full power and 5.0 with the opposite jet already at full power.

Blended returned `C × (0.5 + 0.25T + 0.25B)`, or just `C` when stationary or moving away. Separate returned `1 − C` on each ray, and `1 − T` and `1 − B` for travel. The two warnings were zero at speeds of at most 0.001 units per tick or when the travel ray saw no wall. A clear ray had `C = 1`, so Blended reported 1 and Separate reported 0. The estimates assume a stationary obstacle and cannot predict steering or contact with another surface.

## How the trials ran

We tested only Pip’s flight body and supplied no training memories. Each design started with 12 populations of 128 pilots. Each trained for ten generations in two screens of Open chamber, then ten in Gentle turns. The three-room course used generator 5 with easy Shaft down, medium Great cavern and easy Passage, without moving obstacles or hazards. Explorer gave progress a weight of 0.3. All other reward weights were zero. There was no direct incentive to brake, keep HP, finish or save time. A crash cost Pip the further progress she could have made. Waypoint guidance faded over generations 1–5 of the three-room course and stayed off for generations 6–30. Generation 1 already includes the earlier training.

At generation 1 we tested the training leader from three caves with full waypoint guidance. At generations 10, 20 and 30 we tested the final exam winner. Each exam compared the 16 leading pilots on 16 fresh caves. The exam also ran at the end of each warm-up block.

Each selected pilot then flew 64 held-out layouts without waypoint help. The three designs faced identical walls and time limits for a given training run. We checked the generated walls and found 768 distinct layouts across the 12 runs. Each row still reuses each pilot 64 times, so we compared designs by training run.

The starting seeds were 1031, 2027, 3041, 4051, 5077, 6089, 7117, 8111, 9007, 10103, 11003 and 12011. For starting seed `s`, the five ten-generation blocks used session seeds `s`, `s + 10,000`, `s + 20,000`, `s + 30,000` and `s + 40,000`. The plan seed stayed at `s` and the three room stamps stayed at `s + 11`, `s` and `s + 1`.

Runs 0–5 used 32 consecutive cave seeds starting at `0x70000000`. Runs 6–11 started at `0x70000080`. Each run `i` used 32 more starting at `0x59000000 + 64i`. The generator combines cave seeds with the plan seed and room stamps, so reusing a cave seed across runs produced different walls. All seeds were local practice seeds.

The native trials used Rust 1.85.0 in release mode. The game used input order 5 and 6,614 weights. The separate prototype needed 6,662 weights. In a separate check of 180 head-on stops at 3 to 60 units per second, the median absolute difference between the estimate and tick-by-tick braking was 0.21 units. The largest was just over half a unit. This only tests the calculation. Pip can choose to keep accelerating.

Both prototypes ran in isolated copies of the engine. Reward cards still used physical distances to walls. These tests did not change the browser game or its saves.

The rerun of the current sensors matched the archive on all 3,840 flights measured in both trials, including the additional generation 11 check. The experimental patches, driver and raw flight logs are in a local evidence bundle outside the repository. The tables and formulas here describe the experiment. Reproducing the exact runs requires that bundle.
