# Frozen winners in the shipping Wasm

**Descriptive check, scrolling protocol 1.0.** How much does selecting among fresh draws achieve, and how does that compare with inheritance and repeated selection? Pilots keep their weights fixed during flight. This check uses only [public Practice calls](../../../engine/web/src/lib.rs) on the browser module in Node 24. It measures no browser performance.

The sealed protocol SHA-256 is `71b04c00d51f966431a6d664555cb295ef06e8585861c88a0b90faa331d19dab`. The scripts start from `a1746780aa43fb32ff9c23e76fc2843c160b37ad`. The release is `049e35ec7026635af797f870275f78edff6576b6`, tree `0380c992f21d7e07756b794dd7afc88c9b774eab`. The engine trees differ by one comment. The study checks changed. Keep copies of both release inputs with the evidence. That release flew with two boosters. Its save format 2, motion 3 and rewards 3 stay pinned in the runner, so it refuses a build with four jets.

## Run order

Before measuring any new seed, seal the protocol, identity sheet and independent checker. Have the coordinator verify all three, the schedules, release hashes and mock tests. Run the synthetic tests first. No Wasm is loaded.

```sh
node --test frontend/verification/parity/frozen.node.mjs
```

For the format check, supply the existing release files under `frontend/generated/`. The [runner](frozen.mjs) verifies both SHA-256 values before importing the glue.

| Input | SHA-256 |
| --- | --- |
| dd_web_bg.wasm | `0e656c89ee1b73673e45040b0d8009ccce860bb9ab9a63563d77fd954c9ba2e6` |
| dd_web.js | `0e281edd74a69bd69a94c78326b94760bb258804518605f63f29a7db8c505789` |

Run from the checkout root. Keep the revision, commands, timings, exit status, stderr and JSON Lines together in a fresh directory.

```bash
set -eo pipefail
umask 077
out=$(mktemp -d)
echo "$out"
git log -1 --format='%H %T %P' > "$out/revision"
node --version >> "$out/revision"
sha256sum frontend/verification/parity/{frozen.mjs,frozen.node.mjs,frozen.md,study.mjs,route.mjs} >> "$out/revision"
runner=frontend/verification/parity/frozen.mjs
/usr/bin/time -v -o "$out/smoke.time" node "$runner" --smoke > "$out/smoke.jsonl" 2> "$out/smoke.err"
```

The smoke check uses 16 pilots, one starting seed (1031), one more fresh draw (2027) and both exam seeds. Ten rounds exercise the real validation schedule. The engine archives the first winner even on shorter plans. The ten-round minimum applies to the frozen starting population. Check the 18 rows below and exclude this format check from the study. Run the next command only after independent verification and authorization, using the same shell and unchanged files.

```bash
/usr/bin/time -v -o "$out/study.time" node "$runner" --study > "$out/study.jsonl" 2> "$out/study.err"
(cd "$out" && sha256sum revision *.jsonl *.time *.err > SHA256SUMS)
```

| Mode | protocol | locked | training | exam | paired | complete | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| --smoke | 1 | 1 | 4 | 10 | 1 | 1 | 18 |
| --study | 1 | 1 | 192 | 1,280 | 16 | 1 | 1,491 |

Seal both raw study logs before opening an outcome of either. If Wasm cannot run, record the reason before opening native results and label later Wasm runs as unblinded. Run the independent checker before interpreting results.

On an assertion, changed input, missing row, incomplete output or nonzero exit, stop and retain the attempt unopened. Record the time and reason. Repeat the entire affected study on the same 16 seeds in a new directory. Code changes require a new identity sheet first. Never retry because of outcomes, drop a seed, extend the set or tune the plan.

## Selection before examination

For i = 0…15 use session seed `90000001 + 1111111*i`. Every plan uses two screens, generator 4, motion 3, rewards 3, zero visible, and the session seed as route seed. Start fresh with 256 pilots for ten generations, three shared training layouts per generation, Open chamber and Balanced multipliers of one. Record one full-population advance per generation. Save each of the three full training runs after rounds 1 and 10. Only the following five entries per seed are examined.

| Entry | Frozen checkpoint |
| --- | --- |
| first | Generation 1 winner of the reference run |
| random.best | Highest training `summary.best` among ten fresh populations, first round wins exact ties |
| evolved | Generation 10 winner of the same reference run |
| damage | Generation 10 with only the damage multiplier raised to 3 |
| style | Generation 10 with only the course changed to Gentle turns |

Random search shares the entire first round with evolution. The nine other fresh sessions use `200000000 + 9*i + j` for j = 1…9. Advance each just once under the same ten-generation configuration. Each search strategy uses 7,680 scored attempts per seed. The two budgets overlap by 768 attempts. New seeds change both networks and training caves. A high reward can reflect an easier batch. Practice cannot hold training caves fixed while redrawing networks or rescore frozen winners on all 30 training layouts.

The engine computes comparisons during the last advance. The runner retains those replies as unread strings. It synchronously writes one global lock containing the ten first-round rewards and session seeds per group, the chosen random seed and **80 whole-checkpoint SHA-256 entries** before parsing any final reply. A repeated hash is valid when random search chooses the first winner. These hashes identify whole saves. The public API omits individual winner IDs. The lock digest covers the JSON-encoded selections. Checkpoints stay in memory. Each exam receives a fresh copy checked for byte changes. No player saves are read or written.

## Common exams and limitations

Every frozen entry gets the same 16 Open chamber exam batches in order. Each exam takes **both** its session and route seed from the exam schedule. A disposable one-generation, 16-pilot continuation exposes the prior winner through `comparison.earlyStats` and `comparison.early`. Discard its training outcomes, offspring and latest winner. The 1,280 continuations cost 84,480 flights, including 48 training flights, two replays and two eight-flight comparisons per call. Only eight prior-winner tests per call enter the results. Including the three full training runs per group, automatic validation and comparisons, and nine one-round sessions, the scheduled total is 601,728 flights.

After the freeze, on each winner's own exam seed, match the reference first and final and the damage final against their original full replay digests and eight-test statistics. Check random.best against the first if shared. Other fresh sessions ended before comparison. The style winner's original comparison used Gentle turns. Neither supplies a matching Open chamber control. Exam rows set `originalMatch` to true for a successful check and null when inapplicable. Any mismatch fails the run. Verify matching exposed replay seed, walls, windows and start across candidates. Each replay must show 128 units and one checkpoint. Preserve final x, y, elapsed ms, HP and cause for the separate replay. Zero HP on a failed replay counts as a crash. A surviving failure must reach timeout.

The game reports eight tests per batch, giving 128 scheduled tests per entry. Practice omits test IDs, layouts, individual results, checkpoint counts, failure causes and locations. Only the native check can establish distinctness and absence of layout overlap. Replay geometry cannot establish test geometry. Retain all failures in the denominator. Infer finishes as `round(completion × trials)`, requiring whole counts within 1e-8 and exact reported rates on exams and validation. Training assumes three trials per pilot. Per-batch finish medians cover finishers only, with null for none. Never assign a crash, checkpoint count or location to an individual test flight from the replay. Do not combine medians into a 128-flight median.

Report all 16 paired rows including negative changes. Differences are left minus right. Read first, random.best and evolved together. Report damage mean HP beside progress and completion because remaining stationary can preserve HP. Compare style by completion on Open chamber. If both cohort rates are below 5% or both above 95% (at most 102 or at least 1,946 of 2,048), leave the aggregate completion difference null and treat it as uninformative. Keep the raw paired values and do not substitute another outcome.

These measurements share starting draws and exam schedules with native work. Later selections and arithmetic can diverge. Never pool the studies or call them independent replications. Give no Wasm p values, intervals or verdicts. The separate native confirmatory study uses one set of 16 paired seeds and a two-sided exact sign-flip threshold of 0.05/3. At most 1,092 of 65,536 sign patterns may be as extreme, counting ties. Both native comparisons against random.best and training-only random.rescored must pass with positive means for an evolution advantage or negative means for a random-search advantage. Otherwise no advantage is detected. Any required uninformative completion contrast makes its claim uninformative. The rescored opponent gets 300 extra flights per seed. Damage HP and style completion are separate secondary native contrasts at the same threshold. Sensitivity checks belong to the independent checker.

Prior public three-seed and eight-seed studies and continuation checks were known before this plan. Generation 1 First flight and Open chamber finishes were 1,077 and 108 of 2,304 in G3, and 942 and 54 in both G4 versions. Three-seed Open chamber champion tests went from 15 to 17 of 24 in G3, 17 to 16 in the G4 draft and 17 to 18 in the shipping G4. Three additional two-screen Open chamber source runs went from 15 to 22 of 24. Both First flight champions finished all 24 in the earlier three-seed studies. Eight-seed Open chamber results went from 35 to 48 of 64 in G3 and 27 to 50 in G4. These used each champion's own eight caves. The original eight native single-room results were 35 to 46, or 51 to 41 with memory reset. The earlier saved and fresh Wide bend training pairs went from 1,631 to 1,284 and 123 to 1,052 of 2,304 respectively. The sealed G3 protocol outcomes were not consulted for this design.
