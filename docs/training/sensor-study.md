# Do braking warnings help Pip finish?

We kept Pip’s current sensors. Two experimental brains judged distance more finely near walls, estimated how soon they would hit rock and allowed for the time it takes to reverse thrust. Neither completed more flights after 30 generations on this course. The blended version put all three signals into the existing wall readings. The separate version gave Pip two extra inputs for collision timing and braking. She still had to learn when to slow down.

## What went wrong

The blended brain got through Great cavern 475 times in 768 attempts at generation 30, ten more exits than the current brain. It reached the last room with a median of 7.79 seconds left, compared with 9.22 seconds for the current brain. In that last room, 170 flights timed out, up from 32. The blended brain lost all HP less often overall but finished fewer flights in seven of the twelve training runs.

The separate brain lost all HP on 378 of 768 flights at generation 30, compared with 269 for the current brain. Even after leaving the cavern, 149 pilots ran out of HP in Passage. Its successful flights had a shorter median time, but that comparison leaves out more than two thirds of the separate brain’s attempts.

The results apply to the two designs and the Explorer-only training plan below. The same seeds produced very different outcomes. A stronger distance signal or a braking estimate might still help with different training incentives.

## Flight results

Each row covers 768 flights on easy Shaft down, medium Great cavern and easy Passage. A pilot may leave the cavern and fail in Passage. Times are medians for successful flights. HP and progress are averages over all flights.

| Sensors | Generation | Finished | Left cavern | Lost all HP | Timed out | Progress | HP | Finish time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Current | 1 | 5/768 | 12 | 431 | 332 | 57.9% | 13.2 | 31.5 s |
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

Each entry counts finishes out of 64 attempts on the same layouts. Columns identify the seed index in the list below.

| Version | Gen | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Current | 1 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Current | 30 | 13 | 0 | 0 | 55 | 54 | 55 | 0 | 31 | 9 | 54 | 26 | 47 |
| Blended | 1 | 0 | 10 | 0 | 0 | 7 | 9 | 0 | 0 | 0 | 0 | 0 | 0 |
| Blended | 30 | 0 | 46 | 27 | 0 | 40 | 44 | 7 | 3 | 47 | 0 | 50 | 0 |
| Separate | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 |
| Separate | 30 | 20 | 0 | 14 | 0 | 0 | 54 | 6 | 46 | 2 | 14 | 49 | 11 |

## What Pip could sense

All three versions cast the same 22 rays. The 16 around Pip reach 64 units and the six longer ones reach 96. Two long rays follow travel and the centre of the next gate. The [game at the time of the test](https://github.com/Starbugstone/darwins-drones/tree/70ff58c8f3eebfeff84b0e21e8ca7d1ccfe33b80) uses distance divided by reach. In Great cavern it already reduces that reading for a wall that Pip approaches quickly.

Both experiments replaced that adjustment. They gave more of the input range to nearby rock and estimated time to impact and the room left for braking. They left thrust, impacts, gate targeting and reward calculations alone. Neither version applied the brakes for Pip.

- **Blended, 29 inputs.** Each ray reported a single clearance value. For a closing wall, half the weight came from distance alone and the rest included the time and braking estimates.
- **Separate, 31 inputs.** All 22 rays reported proximity. Two extra inputs reported urgency and braking risk along the direction of travel. Changing the network size changed the initial weights and which weights mutations reached. This comparison tests each complete design. It cannot identify the effect of any one change.

### From distance to a reading

For a hit at distance `d` from Pip’s centre on a ray of length `R`, the curved clearance was `C = (d/R) × (R + 16)/(d + 16)`. A 64-unit ray measured 0.30 at five units and 0.48 at ten, rounded to two decimals. The game’s linear readings at rest were 0.08 and 0.16.

For closing speed `v` in units per tick, the gap to the body was `g = max(0, d − 1.25)`. Timing clearance was `T = g/(g + 30v)`. This reaches one half at a quarter of a second to contact. Braking clearance was `B = g/(g + b)`, where `b` estimates how far Pip would move along the ray while braking.

For the unit direction `(x,y)`, let `a = |x| + |y|` and let `p` be the current signed jet power projected on that direction and divided by `a`. Pip’s full push is 0.004 units per tick squared per axis. Each tick her jets cover 10% of the difference from the requested thrust. The estimate was `b = v × (v/(2 × 0.004 × a) + 9 × (1 + p))`. The second term accounts for the time it takes to reverse thrust. At 24 units per second directly towards a wall, Pip needs about 8.6 units with the forward jet at full power and 5.0 with the opposite jet already at full power.

Blended returned `C × (0.5 + 0.25T + 0.25B)`, or just `C` when stationary or moving away. Separate returned `1 − C` on each ray, and `1 − T` and `1 − B` for travel. The two warnings were zero at speeds of at most 0.001 units per tick or when the travel ray saw no wall. A clear ray gave full clearance. The estimates assume a stationary obstacle and cannot predict steering or contact with another surface.

## How the trials ran

Each design started with 12 populations of 128 pilots. Each trained for ten generations in two screens of Open chamber, then ten in Gentle turns. The three-room course used generator 5 with easy Shaft down, medium Great cavern and easy Passage, without moving obstacles or hazards. Explorer alone paid 0.3 for progress. Early waypoints were on for the first block of ten generations on this course, then off for the next two blocks. Generation 1 already includes the earlier training.

At each measured generation the leading pilot of each population flew 64 held-out layouts without waypoint help. Within each group of six populations, 32 layouts were shared and 32 were unique to each population. Every design used the same layout keys and time limits. Treat the 12 training runs as the independent comparisons. The 768 flights per row reuse pilots and layouts.

The training seeds were 1031, 2027, 3041, 4051, 5077, 6089, 7117, 8111, 9007, 10103, 11003 and 12011. Number them from zero. Add 10,000 to the training seed for each new block of ten generations. For seed `s`, the three room stamps were `s + 11`, `s` and `s + 1`. The two sets of 32 shared layout seeds started at `0x70000000` and `0x70000080`. The unique block for population `i` started at `0x59000000 + 64i`. All were local practice seeds.

The native trials used Rust 1.85.0 in release mode. The game used input order 5 and 6,614 weights. The separate prototype needed 6,662 weights. In a separate check of 180 head-on stops at 3 to 60 units per second, the median absolute difference between the estimate and tick-by-tick braking was 0.21 units. The largest was just over half a unit. This only tests the calculation. Pip can choose to keep accelerating.

Both prototypes ran in isolated copies of the engine. We tested the first parent in the ranked population. Reward cards still used physical distances to walls. These tests did not change the browser game or its saves.
