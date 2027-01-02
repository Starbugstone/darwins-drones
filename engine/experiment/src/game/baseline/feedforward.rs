//! Compares Pip's GRU with pilots that carry no memory. Every arm trains
//! through the session's own scoring, ranking and mutation. For one seed, all
//! arms get the same starting genomes, random draws and caves. They diverge
//! once ranking favours different genomes. Training reward alone picks the
//! winners of generations 1 and 10. Once all are fixed, each flies the same
//! 64 held-out caves.
//!
//! | Arm | Network | Active weights | Changed per child, about |
//! | --- | --- | ---: | ---: |
//! | `gru` | The game's, with 32 memory values | 6,614 | 661 |
//! | `zero_state` | The game's, memory zeroed before each decision | 2,742 | 274 |
//! | `ff32` | tanh layers of 24, 32 and 12, no gates | 1,942 | 194 |
//! | `ff158` | tanh layers of 24, 158 and 12, no gates | 6,604 | 660 |
//!
//! Every genome holds 6,614 weights. An inactive weight is one the arm's
//! network never uses. Children still inherit and mutate it, but no change to
//! it can alter a flight or a score. In `zero_state` these are the reset gate
//! and every weight that reads the memory.
//!
//! Each arm gets 7,680 training flights per seed. That is an equal number of
//! attempts, not equal game time or an equal search. A flight ends early on a
//! finish or a crash, so `gameMs` differs between arms. A mutated child
//! changes about one weight in ten. At the same mutation strength, fewer
//! active weights mean smaller average steps through fewer dimensions.
//!
//! # Two sets of seeds
//! - `chamber_arms` uses the original seeds. It checks reproducibility and
//!   adds no fresh evidence about the GRU. `paired_chamber` and
//!   `reset_each_decision` already flew these `gru` and `zero_state`
//!   populations natively, each winner on its own seed's eight caves. From
//!   generation 1 to 10, finishes out of 64 went from 35 to 46 for `gru` and
//!   from 51 to 41 for `zero_state`. Those totals were known before this
//!   study. No feedforward arm had flown.
//! - `chamber_arms_replication` repeats the protocol on eight fresh seeds.
//!
//! `tests/attribution.rs` uses the same seeds in both of its runs, and its
//! `reference` pilots are the `gru` population here. The two studies share
//! populations, so agreement between them is not independent evidence.
//!
//! # Held-out caves
//! A set's exam joins the eight test caves of each of its seeds, in seed
//! order, as `tests/attribution.rs` does. No arm trains or validates on any of
//! them. Entries `ownCaves[0]..ownCaves[1]` of every `flights` column are the
//! winner's own eight, the only ones the earlier studies flew.
//!
//! # Decision rule
//! Both sets, the primary contrast and this rule were fixed before this study
//! ran. Protocol 2 widened the exam from 8 caves per winner to 64, also before
//! any run. Protocol 3 flew Pip's four jets with 16 memory values. Protocol 4
//! gives her 32 and widens the plain layers to match. Protocol 5 takes away
//! gravity and drag. Protocol 6 uses two signed controls.
//! The recorded results are of protocol 2: two boosters, 16
//! memory values and layers of 16 and 58. Never pool rows of different
//! protocols.
//!
//! The primary contrast is `ff32` minus `gru` on completion at generation 10.
//! It counts as replicated only if both of these hold:
//! - Each set, tested separately, has a two-sided exact sign-flip p < 0.05.
//! - The mean difference has the same sign in both sets.
//!
//! Any other outcome is not replicated. That is not evidence that the arms
//! perform equally, and no result here can show that they do.
//!
//! The other contrasts are exploratory. Their p values are unadjusted and
//! they share the same GRU runs, so they can suggest a new study but not
//! settle a question. Do not name a best arm from these data. Report each set
//! in full and on its own, whatever it shows. Never merge the sets into one
//! analysis, drop a seed, or choose a pilot or arm by its held-out results.
//!
//! # Limits
//! - The independent unit is a seed: one population trained per arm, paired
//!   across arms. The 64 flights of one winner are repeated measurements, so
//!   each set has eight paired populations, not 512 samples.
//! - The sign-flip test assumes that the seeds are independent and that, if
//!   the arms do not differ, either sign is equally likely for each seed's
//!   difference. All eight seeds share one exam. The p value covers the choice
//!   of seeds, not the choice of caves.
//! - Eight pairs give low power, so a real difference can easily be missed.
//!   The smallest possible p is 2/256. Seven equal gaps against one in the
//!   other direction already give 18/256, about 0.07. Ties also count
//!   against: at least six seeds must differ for p to fall below 0.05.
//! - The primary contrast removes the memory and the gates together. `ff32`
//!   keeps the GRU's layer widths with fewer active weights. `ff158` nearly
//!   matches the active weights with a wider layer. Neither matches both, so
//!   a gap can come from gates, size or search as well as from memory.
//! - `zero_state` keeps the gates and loses only the memory they carry.
//! - No arm but `gru` carries a hidden state. Every arm still reads its
//!   previous choices and current motion, a one-decision feedback loop.
//! - Initial weights and mutation are the game's, untuned for any arm.
//! - The results cover native runs of generator 3 chamber caves, after ten
//!   generations of 256 pilots. They say nothing about scrolling routes.
//!
//! # Running it
//! Run each set alone from engine/experiment, with the dependencies cached.
//! Keep `--exact`, because the first name also matches the second. Record the
//! commit, `rustc -vV` and the platform with the output.
//!
//! ```text
//! OUT=$(mktemp -d)
//! cargo test --release --locked --offline --jobs 1 --lib game::baseline::feedforward::chamber_arms -- --exact --ignored --nocapture --test-threads=1 > "$OUT/original.log"
//! cargo test --release --locked --offline --jobs 1 --lib game::baseline::feedforward::chamber_arms_replication -- --exact --ignored --nocapture --test-threads=1 > "$OUT/replication.log"
//! grep '^{' "$OUT/original.log" > "$OUT/original.jsonl"
//! grep '^{' "$OUT/replication.log" > "$OUT/replication.jsonl"
//! ```
//!
//! A complete set has 103 rows: 1 `protocol`, 32 `training`, 64 `champion`
//! and 6 `contrast`. Discard a partial set. This prints the original set's
//! finishes on each winner's own caves, to compare with the totals above:
//!
//! ```text
//! python3 -c 'import collections, json, sys
//! n = collections.Counter()
//! for r in map(json.loads, sys.stdin):
//!     if r["row"] == "champion":
//!         own = r["flights"]["finishMs"][slice(*r["ownCaves"])]
//!         n[r["arm"], r["round"]] += sum(ms is not None for ms in own)
//! print(dict(n))' < "$OUT/original.jsonl"
//! ```
//!
//! `pilot` hashes the mutation strength and all 6,614 weights exactly as
//! `tests/attribution.rs` does. For one seed, `gru` at rounds 1 and 10 should
//! match its `reference.first` and `reference.final`. The hash includes
//! inactive weights, so two different hashes can still fly alike.

use super::*;
use crate::evolution::{next_pilot, Caves, Pilot, Random, TEST_COURSES};
use std::collections::BTreeSet;

const SEEDS: usize = CHAMBER_SEEDS.len();
const ENCODED: usize = 24;
const DECODED: usize = 12;
const T_975: f64 = 2.364_624; // Student's t, seven degrees of freedom.
const _: () = assert!(SEEDS == 8);

/// Bump for any change to the arms, training, evaluation or contrasts.
const PROTOCOL: u32 = 6;
/// For the primary contrast, in each set separately.
const ALPHA: f64 = 0.05;
/// Public test seeds. Never use them for a championship.
const REPLICATION_SEEDS: [u32; SEEDS] = [
    14831191, 17212041, 19518397, 28317781, 30370423, 34251149, 43631399, 59300101,
];

/// Flies one trial. Any memory lives inside, so each flight starts afresh.
type Controller = Box<dyn FnMut(&[f32; INPUTS]) -> Axes>;
type Arm = fn(&[f32]) -> Controller;

const ARMS: [(&str, Arm); 4] = [
    ("gru", recurrent),
    ("zero_state", zero_state),
    ("ff32", feedforward::<HIDDEN>),
    ("ff158", feedforward::<158>),
];

fn recurrent(genes: &[f32]) -> Controller {
    let network = Network::from_slice(genes).unwrap();
    let mut memory = State::default();
    Box::new(move |readings| network.step(readings, &mut memory))
}

fn zero_state(genes: &[f32]) -> Controller {
    let network = Network::from_slice(genes).unwrap();
    Box::new(move |readings| network.step(readings, &mut State::default()))
}

const fn genes_used(hidden: usize) -> usize {
    (INPUTS + 1) * ENCODED
        + (ENCODED + 1) * hidden
        + (hidden + 1) * DECODED
        + (DECODED + 1) * OUTPUTS
}

/// The game's encoder, decoder and head around one plain tanh layer.
fn feedforward<const H: usize>(genes: &[f32]) -> Controller {
    let genes = genes[..genes_used(H)].to_vec();
    Box::new(move |readings| {
        let mut rest = &genes[..];
        let encoded: [f32; ENCODED] = layer(&mut rest, readings, f32::tanh);
        let hidden: [f32; H] = layer(&mut rest, &encoded, f32::tanh);
        let decoded: [f32; DECODED] = layer(&mut rest, &hidden, f32::tanh);
        layer(&mut rest, &decoded, |v| (v * 0.5).tanh())
    })
}

/// Takes one row of weights per output, then the biases. Adds in the same
/// order as the game's dense layers so that results match exactly.
fn layer<const N: usize, const M: usize>(
    genes: &mut &[f32],
    x: &[f32; N],
    activation: impl Fn(f32) -> f32,
) -> [f32; M] {
    let (block, rest) = genes.split_at(M * (N + 1));
    *genes = rest;
    let (weights, biases) = block.split_at(M * N);
    std::array::from_fn(|i| {
        let row = weights[i * N..][..N].iter().zip(x);
        activation(row.fold(0.0, |sum, (w, x)| sum + w * x) + biases[i])
    })
}

fn flight(cave: &Cave, arm: Arm, genes: &[f32]) -> Trial {
    let mut decide = arm(genes);
    fly(cave, |pip, gate, previous| {
        decide(&pip.inputs(cave, gate, previous))
    })
    .trial
}

struct Trained {
    /// Winners of the first and last generations.
    winners: [Pilot; 2],
    /// The session's own report on each generation's training flights.
    summaries: Vec<Value>,
}

fn train(session: &mut Session, arm: Arm) -> Trained {
    let mut summaries = Vec::new();
    while session.generation < session.config.generations {
        let batch = session.caves.training[session.generation];
        // The callback cannot read a network's weights. Draw the same newborn
        // from a copy of the session's stream, then check it below.
        let mut random = Random(session.random.0);
        let newborn = next_pilot(
            &session.parents,
            session.config.population,
            session.current.len(),
            &mut random,
        );
        let mut scored = 0;
        let reply = session.advance_recorded(1, |_, id, style, record| {
            if id >> 28 != 1 {
                // The session's own validation, replay and test flights never
                // affect ranking. Skip them so that no held-out cave is flown
                // before every winner is fixed. Their report is discarded.
                return Trial {
                    tape: matches!(record, Recording::Comparison).then_some(Value::Null),
                    ..Trial::default()
                };
            }
            assert_eq!(id, batch[scored]);
            scored += 1;
            flight(&Cave::new(id, style), arm, &newborn.weights)
        });
        assert_eq!(scored, COURSES);
        assert_eq!(session.random.0, random.0);
        // A completed generation moves its candidates into the ranked parents.
        assert!(match session.current.last() {
            Some(candidate) => candidate.pilot == newborn,
            None => session.parents.contains(&newborn),
        });
        if session.current.is_empty() {
            let reply: Value = serde_json::from_str(&reply).unwrap();
            summaries.push(reply["summary"].clone());
        }
    }
    Trained {
        winners: [
            session.archive.champions[0].1.clone(),
            session.parents[0].clone(),
        ],
        summaries,
    }
}

/// The eight test caves of every seed, in seed order.
fn held_out(seeds: [u32; SEEDS]) -> Vec<u32> {
    let schedules = seeds.map(|seed| Caves::new(seed, GENERATIONS));
    let exam: Vec<u32> = schedules.iter().flat_map(|caves| caves.test).collect();
    let mut used = BTreeSet::new();
    let distinct = schedules
        .iter()
        .flat_map(|caves| caves.training.iter().chain(&caves.validation))
        .flatten()
        .chain(schedules.iter().map(|caves| &caves.replay))
        .chain(&exam)
        .all(|&id| used.insert(id));
    assert!(distinct, "repeated cave");
    exam
}

fn fnv1a(bytes: impl IntoIterator<Item = u8>) -> u64 {
    bytes
        .into_iter()
        .fold(0xcbf2_9ce4_8422_2325, |hash: u64, byte| {
            (hash ^ u64::from(byte)).wrapping_mul(0x0000_0100_0000_01b3)
        })
}

fn fingerprint(pilot: &Pilot) -> String {
    let values = std::iter::once(&pilot.sigma).chain(&pilot.weights);
    let hash = fnv1a(values.flat_map(|value| value.to_bits().to_le_bytes()));
    format!("{hash:016x}")
}

/// Columns keep the exam's order. Only progress is rounded. No finish time
/// with 0 HP is a crash, and with HP left a timeout.
fn evaluate(arm: Arm, pilot: &Pilot, exam: &[u32]) -> Value {
    let trials: Vec<Trial> = exam
        .iter()
        .map(|&id| flight(&Cave::new(id, "chamber"), arm, &pilot.weights))
        .collect();
    let column = |value: fn(&Trial) -> Value| trials.iter().map(value).collect::<Vec<_>>();
    let mut row = json!({
        "checkpoints": trials.iter().filter(|t| t.checkpoint).count(),
        "crashes": trials.iter().filter(|t| t.hp == 0).count(),
        "flights": {
            "progress": column(|t| json!((f64::from(t.progress) * 1e4).round() / 1e4)),
            "hp": column(|t| json!(t.hp)),
            "finishMs": column(|t| json!(t.finished.then_some(t.ms))),
            "elapsedMs": column(|t| json!(t.ms))
        }
    });
    let mut outcomes = Outcomes::default();
    for trial in trials {
        outcomes.add(trial);
    }
    row["stats"] = json!(outcomes.stats());
    row
}

/// Pairs by seed within one set. The two-sided sign-flip p is exact if either
/// sign is equally likely for each seed when the arms do not differ. The t
/// interval is approximate for these bounded scores.
fn contrast(arm: [f64; SEEDS], reference: [f64; SEEDS]) -> Value {
    let by_seed: [f64; SEEDS] = std::array::from_fn(|i| arm[i] - reference[i]);
    let n = SEEDS as f64;
    let mean = by_seed.iter().sum::<f64>() / n;
    let variance = by_seed.iter().map(|d| (d - mean).powi(2)).sum::<f64>() / (n - 1.0);
    let margin = T_975 * (variance / n).sqrt();
    let flips = 1_u32 << SEEDS;
    let extreme = (0..flips)
        .filter(|signs| {
            let total: f64 = by_seed
                .iter()
                .enumerate()
                .map(|(i, &d)| if (signs >> i) & 1 == 0 { d } else { -d })
                .sum();
            // Allow for rounding, so equal totals always count.
            (total / n).abs() >= mean.abs() - 1e-12
        })
        .count();
    json!({"bySeed":by_seed, "mean":mean, "ci95":[mean - margin, mean + margin],
        "p":extreme as f64 / f64::from(flips)})
}

/// Only a single room from generator 3. A scrolling route saves its own
/// version and screen count, and `fly` would ignore both.
fn single_room(header: &Value) -> bool {
    header["rules"]["generator"] == 3 && header["route"].is_null() && header["sections"].is_null()
}

/// Reads the game's version record from the header of its own save, so these
/// rows follow any later change to the rules.
fn version() -> Value {
    // A save needs one complete generation. Fill it without flying.
    let mut session = fresh(CHAMBER_SEEDS[0], "chamber", 0);
    session.advance_recorded(POPULATION as u32, |_, _, _, _| Trial::default());
    let save = session.checkpoint().unwrap();
    assert_eq!(&save[..5], b"PIPS\x06", "unknown save format");
    let length = usize::from(u16::from_le_bytes([save[5], save[6]]));
    let header: Value = serde_json::from_slice(&save[7..][..length]).unwrap();
    assert!(single_room(&header), "not a generator 3 room: {header}");
    json!({"protocol":PROTOCOL, "build":header["build"], "rules":header["rules"]})
}

/// Runs the whole protocol on one set. Each printed row names its set.
fn study(set: &str, seeds: [u32; SEEDS]) {
    const METRICS: [&str; 2] = ["completion", "progress"];
    println!(); // Keep the first JSON row clear of the test runner's prefix.
    let version = version();
    let print = |mut row: Value| {
        row["study"] = json!("feedforward");
        row["set"] = json!(set);
        row["version"] = version.clone();
        println!("{row}");
    };
    let exam = held_out(seeds);
    print(
        json!({"row":"protocol", "seeds":seeds, "population":POPULATION,
        "generations":GENERATIONS, "cavesPerRound":COURSES, "examStyle":"chamber",
        "examCaves":exam, "primary":["ff32", "gru", "completion"], "alpha":ALPHA}),
    );

    // Fix every winner before any held-out cave is flown.
    let mut runs = Vec::new();
    for (i, seed) in seeds.into_iter().enumerate() {
        for (a, (name, arm)) in ARMS.into_iter().enumerate() {
            let trained = train(&mut fresh(seed, "chamber", 0), arm);
            let game_ms = |summary: &Value| summary["simulatedMs"].as_u64().unwrap();
            let reward = |summary: &Value| summary["best"].as_f64().unwrap();
            print(json!({"row":"training", "seed":seed, "arm":name,
                "flights":GENERATIONS * POPULATION * COURSES,
                "gameMs":trained.summaries.iter().map(game_ms).sum::<u64>(),
                "winnerRewards":trained.summaries.iter().map(reward).collect::<Vec<_>>()}));
            runs.push((i, a, trained));
        }
    }

    let mut latest_scores = [[[0.0; SEEDS]; METRICS.len()]; ARMS.len()];
    for (i, a, trained) in runs {
        let (name, arm) = ARMS[a];
        for (round, winner) in [1, GENERATIONS].into_iter().zip(&trained.winners) {
            let mut row = evaluate(arm, winner, &exam);
            if round == GENERATIONS {
                for (metric, by_seed) in METRICS.into_iter().zip(&mut latest_scores[a]) {
                    by_seed[i] = row["stats"][metric].as_f64().unwrap();
                }
            }
            let training = &trained.summaries[round - 1];
            row["row"] = json!("champion");
            row["seed"] = json!(seeds[i]);
            row["arm"] = json!(name);
            row["round"] = json!(round);
            row["pilot"] = json!(fingerprint(winner));
            row["training"] = json!({"total":training["best"], "terms":training["terms"]});
            row["ownCaves"] = json!([i * TEST_COURSES, (i + 1) * TEST_COURSES]);
            print(row);
        }
    }

    let [gru, others @ ..] = latest_scores;
    for ((name, _), scores) in ARMS.into_iter().skip(1).zip(others) {
        for (m, metric) in METRICS.into_iter().enumerate() {
            let primary = (name, metric) == ("ff32", "completion");
            let mut row = contrast(scores[m], gru[m]);
            let detected = row["p"].as_f64().unwrap() < ALPHA;
            row["row"] = json!("contrast");
            row["contrast"] = json!(format!("{name} - gru"));
            row["metric"] = json!(metric);
            row["primary"] = json!(primary);
            row["detected"] = json!(primary.then_some(detected));
            print(row);
        }
    }
}

#[test]
#[ignore = "four arms on the original eight seeds, 7680 training trials each"]
fn chamber_arms() {
    study("original", CHAMBER_SEEDS);
}

#[test]
#[ignore = "four arms on eight replication seeds, 7680 training trials each"]
fn chamber_arms_replication() {
    study("replication", REPLICATION_SEEDS);
}

fn genome(seed: u32) -> Vec<f32> {
    Pilot::fresh(&mut Random::new(seed)).weights
}

#[test]
fn only_the_gru_remembers_and_every_arm_reads_its_previous_choices() {
    let reading = |step: usize| -> [f32; INPUTS] {
        std::array::from_fn(|i| ((step * 29 + i * 7) % 19) as f32 / 9.0 - 1.0)
    };
    let genes = genome(1);
    let now = reading(9);
    let mut other_choices = now;
    other_choices[FEEDBACK.start] += 0.5;
    for (name, arm) in ARMS {
        let first = arm(&genes)(&now);
        let mut experienced = arm(&genes);
        for step in 0..4 {
            experienced(&reading(step));
        }
        assert_eq!(experienced(&now) != first, name == "gru", "{name}");
        assert_ne!(arm(&genes)(&other_choices), first, "{name}");
    }
}

/// Holding every update gate at zero and cutting the recurrent weights turns
/// the game's own network into `ff32`. Fly it through the ordinary game.
#[test]
fn ff32_flies_exactly_like_the_games_network_without_gates_or_memory() {
    assert_eq!([32, 158].map(genes_used), [1942, 6604]);
    let (encoder, gru) = (Network::ENCODER, Network::GRU);
    let gate = gru.len() / 3;
    let (update_end, candidate) = (gru.start + gate, gru.end - gate);
    // The plain layer's weights follow the encoder: one matrix, then biases.
    let biases = encoder.end + HIDDEN * ENCODED;
    let rest = biases + HIDDEN;
    for seed in [1, 2, 4] {
        let genes = genome(seed);
        let mut pinned = [0.0; PARAM_COUNT];
        pinned[..encoder.end].copy_from_slice(&genes[..encoder.end]);
        pinned[update_end - HIDDEN..update_end].fill(-200.0); // Update gate biases.
        pinned[candidate..][..HIDDEN * ENCODED].copy_from_slice(&genes[encoder.end..biases]);
        pinned[gru.end - HIDDEN..gru.end].copy_from_slice(&genes[biases..rest]);
        // The decoder and head.
        pinned[gru.end..].copy_from_slice(&genes[rest..genes_used(HIDDEN)]);
        let game = |weights: &[f32]| {
            let network = Network::from_slice(weights).unwrap();
            // The comparison's own loop doesn't watch how she flies.
            Trial {
                habits: Default::default(),
                ..trial(&network, seed, "chamber", Recording::None)
            }
        };
        let cave = Cave::new(seed, "chamber");
        let plain = flight(&cave, feedforward::<HIDDEN>, &genes);
        assert_eq!(plain, game(&pinned));
        assert_eq!(flight(&cave, recurrent, &genes), game(&genes));
        assert_ne!(plain, game(&genes));
    }
}

#[test]
fn each_arm_drives_the_games_own_selection() {
    let start = |generations: usize| {
        let config = json!({"population":16, "generations":generations,
            "visible":0, "preset":"balanced", "style":"chamber"});
        Session::new(&config.to_string(), 1).unwrap()
    };
    let summary = |reply: String| -> Value {
        serde_json::from_str::<Value>(&reply).unwrap()["summary"].take()
    };
    let mut game = start(2);
    let first = summary(game.advance(16));
    let first_ranks = game.parents.clone();
    let second = summary(game.advance(16));

    let mut study = start(2);
    let trained = train(&mut study, recurrent);
    assert!(study.parents == game.parents);
    assert!(trained.winners == [first_ranks[0].clone(), game.parents[0].clone()]);
    assert_eq!(trained.summaries, [first, second]);

    // The same newborns rank differently once the other network flies them.
    let mut study = start(1);
    train(&mut study, feedforward::<16>);
    assert!(study.parents != first_ranks);
    assert!(study.parents.iter().all(|p| first_ranks.contains(p)));
}

#[test]
fn contrasts_pair_seeds_and_count_every_sign_flip() {
    let base = [0.25; SEEDS];
    let same = contrast(base, base);
    assert_eq!((&same["mean"], &same["p"]), (&json!(0.0), &json!(1.0)));
    for (score, mean) in [(0.5, 0.25), (0.0, -0.25)] {
        let shifted = contrast([score; SEEDS], base);
        assert_eq!(shifted["mean"], mean);
        assert_eq!(shifted["ci95"], json!([mean, mean]));
        assert_eq!(shifted["p"], 2.0 / 256.0);
    }
    // Seven seeds against one. In each direction, only full agreement or a
    // single dissenter is as extreme: 2 × (1 + 8) of the 256 assignments.
    let mut mixed = [0.5; SEEDS];
    mixed[3] = 0.0;
    assert_eq!(contrast(mixed, base)["p"], 18.0 / 256.0);
}

#[test]
fn replication_shares_no_seed_or_cave_with_an_earlier_audit() {
    // `generation_one` uses the first three.
    let seeds = [347, 481, 917]
        .into_iter()
        .chain(CHAMBER_SEEDS)
        .chain(REPLICATION_SEEDS);
    let mut unique = BTreeSet::new();
    let mut used = BTreeSet::new();
    for seed in seeds {
        assert!(unique.insert(seed), "repeated seed {seed}");
        let caves = Caves::new(seed, GENERATIONS);
        let scheduled = caves
            .training
            .iter()
            .chain(&caves.validation)
            .flatten()
            .chain([&caves.replay])
            .chain(&caves.test);
        for &id in scheduled {
            assert!(used.insert(id), "seed {seed} repeats cave {id}");
        }
    }
    assert_eq!(used.len(), 19 * (30 + 3 + 1 + 8));
}

#[test]
fn rows_carry_the_rules_of_the_game_that_flew() {
    let version = version();
    assert_eq!(version["protocol"], PROTOCOL);
    assert!(version["build"].is_string());
    assert_eq!(version["rules"]["parameters"], PARAM_COUNT);
    for rule in ["motion", "generator", "rewards", "evolution"] {
        assert!(version["rules"][rule].is_u64(), "{rule}");
    }
}

#[test]
fn only_a_generator_three_room_without_a_route_may_run() {
    let room = json!({"rules":{"generator":3}});
    assert!(single_room(&room));
    for (field, value) in [
        ("rules", json!({"generator":4})),
        ("route", json!({"version":4, "seed":1, "screens":3})),
        ("sections", json!([{"shape":"rise", "difficulty":"easy"}])),
    ] {
        let mut other = room.clone();
        other[field] = Value::Null;
        assert_eq!(single_room(&other), field != "rules", "{field}");
        other[field] = value;
        assert!(!single_room(&other), "{field}");
    }
}

#[test]
fn the_exam_lists_every_seeds_own_caves_in_order() {
    for seeds in [CHAMBER_SEEDS, REPLICATION_SEEDS] {
        let exam = held_out(seeds);
        assert_eq!(exam.len(), 64);
        for (own, seed) in exam.chunks_exact(TEST_COURSES).zip(seeds) {
            assert_eq!(own, fresh(seed, "chamber", 0).caves.test);
        }
    }
}

#[test]
fn fingerprints_match_the_attribution_study() {
    // Published FNV-1a values.
    assert_eq!(fnv1a([]), 0xcbf2_9ce4_8422_2325);
    assert_eq!(fnv1a(*b"foobar"), 0x8594_4171_f739_67e8);
    // Little-endian bits of the strength, then the weights, hashed separately
    // in the order `tests/attribution.rs` documents.
    let mut pilot = Pilot {
        weights: vec![1.0, -2.5, 0.0],
        sigma: 0.12,
    };
    assert_eq!(fingerprint(&pilot), "ddb714f79e417383");
    pilot.weights[2] = -0.0;
    assert_ne!(fingerprint(&pilot), "ddb714f79e417383");
}
