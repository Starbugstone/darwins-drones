# Testing the 24 proposed training cards

We kept 19 cards. Each scores a single measurable behaviour. Five overlapped another card, relied on an ambiguous measurement or rarely helped. A card can change which pilot wins while making finishes less likely.

## Matched trials

We used the Rust engine at `5c3e9db` with experimental measurements and a replacement fitness function. For each of 16 seeds we trained 64 pilots for six generations in Open chamber with Explorer and Armour. We saved that population and branched it 50 ways on the same two-screen Gentle turns layouts. Each branch trained for six more generations, including the final exam. There were 24 fronts, 24 reversed faces and two controls. The control was Explorer alone, except for testing Explorer itself against Armour alone. Both cards were at full strength. Every other reward was zero.

We flew the selected pilot at generations 1 and 6 on the same 16 held-out caves per population. The unit of comparison is a population's average across those caves. **Better** and **worse** compare the front to its control on the targeted measure after training. The rest were ties. **Beats reverse** compares the front with its opposite on the same measure. **Finishes** gives generation 1 and generation 6 counts for the front, each out of 256 attempts. Finishing is a separate outcome.

| Card | Better / 16 | Worse / 16 | Beats reverse / 16 | Finishes, G1 → G6 | Decision |
| --- | ---: | ---: | ---: | ---: | --- |
| Explorer | 16 | 0 | 16 | 38 → 54 | Keep |
| Finish Line | 9 | 6 | 16 | 88 → 189 | Keep |
| Gatekeeper | 3 | 1 | 16 | 86 → 148 | Keep for partial credit on longer routes. Tied 12 times here. |
| Bullseye | 10 | 6 | 16 | 77 → 141 | Keep |
| Armour | 16 | 0 | 16 | 38 → 54 | Keep |
| Survival | 13 | 1 | 16 | 101 → 131 | Keep |
| Personal Space | 15 | 1 | 16 | 69 → 105 | Keep |
| Soft Touch | 16 | 0 | 16 | 73 → 84 | Keep |
| Against the Clock | 13 | 3 | 16 | 76 → 129 | Keep |
| Full Throttle | 15 | 1 | 16 | 67 → 111 | Keep |
| Flying Start | 15 | 1 | 16 | 64 → 77 | Keep |
| Sprint Finish | 10 | 6 | 16 | 85 → 148 | Drop. Overlaps finishing and elapsed time. |
| Gentle Hands | 16 | 0 | 16 | 66 → 121 | Keep |
| Braking | 11 | 5 | 14 | 77 → 110 | Drop. Slowing near walls also counted slow approaches. |
| Glider | 13 | 3 | 16 | 69 → 99 | Keep |
| Steady Flight | 14 | 2 | 16 | 62 → 76 | Keep |
| No Loitering | 14 | 2 | 16 | 76 → 136 | Keep |
| Straight Ahead | 13 | 3 | 16 | 74 → 106 | Keep |
| No Retreat | 8 | 5 | 16 | 78 → 136 | Drop. Overlaps detour and penalises recovering a missed gate. |
| Bouncing Bean | 16 | 0 | 16 | 79 → 102 | Keep |
| Clean Run | 13 | 3 | 16 | 61 → 141 | Keep |
| First Attempt | 10 | 5 | 16 | 76 → 97 | Drop. Misses and backtracking poorly identify first attempts. |
| Fast Gates | 15 | 1 | 15 | 71 → 78 | Keep |
| Thread the Needle | 7 | 9 | 16 | 76 → 126 | Drop. Worse more often than better and only tested horizontally. |

Armour and Soft Touch consistently reduced different kinds of damage. A player can discourage total damage or just the worst hit. Explorer and Armour describe the same pair viewed against different controls. Finish Line improved the finish count in nine populations and hurt it in six. It pays only when someone reaches the flag. Against the Clock also rewards ending a failed attempt early, so use care when interpreting shorter times.

These are descriptive results from one transition with the same partner in most pairs. They do not establish an optimum for other courses, pairings, strengths or longer training. A reversed face may select an early crash. The prototype used signed, capped target points, including a binary checkpoint on this one-gate course. The game splits checkpoint credit across longer routes. No official cave was used.

The training seeds were `117005 + i` and `24087 + 107i`, the route seed was `20984 + i`, and the comparison caves came from `Caves::fresh(613311 + 101i)` for i from 0 to 15. The experiment used generator 4, Pip's four jets and the 31-input, 32-memory network.
