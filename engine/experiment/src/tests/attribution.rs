//! Optional study. Do the player's settings, and inheritance itself, change
//! what practice produces? Everything here was declared before either run.
//! Do not tune the seeds, settings, champions or claims to a result. It
//! covers native Rust and single-room generator 3 only, so it says nothing
//! about Wasm or scrolling routes.
//!
//! Its recorded results belong to protocol 2.0 and to the game in which Pip
//! turned on two boosters. Protocol 3.0 is the same plan with her four jets, and
//! 4.0 also gives her 32 memory values. In 5.0 she flies without gravity and
//! drag. Protocol 6.0 uses two signed controls. Never pool or compare them.
//!
//! # Conditions
//! Eight session seeds each train 256 pilots for 10 rounds on three shared
//! caves per round, or 7,680 scored flights per condition.
//!
//! - `reference`: Open chamber with every reward multiplier at 1.
//! - `reward`: only the damage multiplier changes, from 1 to 3. The setup
//!   screen allows -3 to 3 in steps of 0.1, so this is a player's maximum.
//! - `style`: only the course style changes, from Open chamber to Gentle turns.
//! - `random`: every round draws 256 new networks. Nobody has parents.
//! - `label`: first seed only. Another preset name with the same multipliers
//!   must repeat the reference exactly.
//!
//! Matched within a seed: the initial pilots, cave seeds and scored flights.
//! Conditions with inheritance also share every tournament draw, mutation
//! draw and newcomer, so only the ranks can separate them. Not matched:
//! simulated time, since flights end early, and later random draws in
//! `random`. Elites are scored again on new caves. A random network is
//! scored in one round only.
//!
//! # Champions
//! Training rewards alone choose every champion. All champions of a run then
//! fly the same 64 unseen Open chamber caves in the same order, eight from
//! each seed's own test set. A session's closing comparison flies its own
//! eight after its last ranking. No choice of champion reads that result.
//!
//! - `reference.first` won round 1. Every `.final` won round 10.
//! - `random.best` has the highest reward in its own round among all 2,560
//!   networks. Its budget is strictly equal to evolution's.
//! - `random.rescored` is the conservative opponent. The ten round winners
//!   each fly all 30 training caves, and the best mean wins. That gives
//!   random search 300 more flights than evolution.
//! - `random.last` won the last round, with no second look.
//!
//! # Claims
//! A setting raises two separate questions. Neither answers the other.
//!
//! 1. Did it change training? Draws are matched, so within a seed only the
//!    setting can cause a difference. Report how many of the eight seeds
//!    changed, without a p value. For damage, round 1 flights must be
//!    identical, so `ranksDifferOnSameFlights` is the direct effect of the
//!    multiplier. For style, flights differ from round 1 because the caves
//!    do. `firstRoundWithOther` shows when ranks, pilots and flights part.
//!    `differentPaths` counts the exam caves where two champions' taped
//!    flights differ in any bit, which shows a change and not its size.
//!    `differentEndings` counts those where only one finishes or crashes.
//! 2. Did it change the final score on unseen caves? Only these contrasts
//!    answer that. Each is the first champion minus the second.
//!
//! | Claim | Contrast | Main metric |
//! | --- | --- | --- |
//! | damage | `reward.final` − `reference.final` | mean HP |
//! | style | `style.final` − `reference.final` | completion |
//! | inheritance | `reference.final` − `random.rescored` | completion |
//! | inheritance, also required | `reference.final` − `random.best` | completion |
//!
//! A claim holds only if every contrast listed for it has p <= 0.05/3 in both
//! runs, always in the same direction. Evolution has an advantage over random
//! search only if that direction is higher all four times. Anything else is
//! no detected difference, which does not show that there is none.
//!
//! HP can rise through inactivity. A pilot that never leaves its ledge keeps
//! all 100. Report a higher HP as less damage, beside completion and
//! progress, and never as better flying on its own.
//!
//! Everything else is exploratory: other metrics, `random.last`,
//! `reference.first` and the pooled rows. Their p values are unadjusted. They
//! can suggest a new study and cannot settle a question.
//!
//! # Test and its limits
//! A seed is one sample. Pilots, rounds and caves within it are repeated
//! measurements, so each run has eight samples. The two-sided sign-flip p is
//! exact if seeds are independent and, without an effect, each difference is
//! symmetric around zero. Matching does not guarantee that symmetry, least of
//! all against random search, which picks its champions another way.
//!
//! The smallest possible p is 2/256, so almost every seed must agree. The
//! claims share the `reference` pilots. Dividing 0.05 by three stays valid
//! under that dependence. The p value covers the choice of seeds and leaves
//! out the choice of caves, settings, styles and budgets.
//!
//! # Two runs, never pooled
//! `study` uses the original seeds. It is a reproducibility check and not new
//! evidence. Its `reference` pilots are those of `paired_chamber`, and their
//! native results on each seed's own eight exam caves were already known.
//! `replication` repeats everything on eight seeds and 64 caves that nobody
//! had used when this was declared. Only that run is fresh. Run and report
//! both, whatever the first one shows. Never combine their seeds, flights or
//! p values.
//!
//! The feedforward study trains the same `reference` populations on both
//! seed sets. Agreement between the two studies is not independent evidence.
//! The replication seeds are public and for tests only. Never use them for a
//! championship.
//!
//! # Output
//! `flights` holds every attempt at full precision, failures included. Each
//! column is in slot order with three caves per pilot, or in the order of the
//! caves named in the row or in `examCaves`. Those columns and the condition's
//! multipliers give every training reward. The run recomputes each one from
//! them and stops on a mismatch. Flight digests cover the whole path in round
//! 1 and in exams, and only the outcome in later rounds.
//!
//! Run each from engine/experiment and keep the lines that start with `{`:
//! cargo test --release --locked --offline --jobs 1 --lib tests::attribution::study -- --ignored --exact --nocapture --test-threads=1
//! cargo test --release --locked --offline --jobs 1 --lib tests::attribution::replication -- --ignored --exact --nocapture --test-threads=1

use std::collections::BTreeSet;
use std::io::{self, Write};
use std::ops::Range;

use dd_neural::Network;
use serde_json::{json, Value};

use crate::evolution::{Caves, Pilot, Random, COURSES};
use crate::game::{self, Recording, Trial};
use crate::score::{Outcomes, Score};
use crate::Session;

// 2.0 makes `random.rescored` the primary opponent, fixes the claims and
// records complete flights. No data was collected under 1.0 or 1.1. 3.0 is
// the same plan with the four jets, 4.0 with 32 memory values as well, and 5.0
// without gravity and drag. The recorded rows are all 2.0.
const PROTOCOL: &str = "6.0";
const SEEDS: [u32; 8] = [1031, 2027, 3041, 4051, 5077, 6089, 7001, 8123];
const REPLICATION_SEEDS: [u32; SEEDS.len()] = [
    14_831_191, 17_212_041, 19_518_397, 28_317_781, 30_370_423, 34_251_149, 43_631_399, 59_300_101,
];
const POPULATION: usize = 256;
const GENERATIONS: usize = 10;
const EXAM_STYLE: &str = "chamber";

struct Condition {
    name: &'static str,
    preset: &'static str,
    style: &'static str,
    damage: f64,
    inherit: bool,
}

const REFERENCE: Condition = Condition {
    name: "reference",
    preset: "balanced",
    style: "chamber",
    damage: 1.0,
    inherit: true,
};
const REWARD: Condition = Condition {
    name: "reward",
    damage: 3.0,
    ..REFERENCE
};
const STYLE: Condition = Condition {
    name: "style",
    style: "gentle",
    ..REFERENCE
};
const RANDOM: Condition = Condition {
    name: "random",
    inherit: false,
    ..REFERENCE
};
const LABEL: Condition = Condition {
    name: "label",
    preset: "safety",
    ..REFERENCE
};

// Changed champion, baseline champion and main metric. Every difference is
// changed minus baseline on the same seed.
type Contrast = [&'static str; 3];

// The first contrast of a claim is primary. The claim also needs the others.
const CLAIMS: [(&str, &[Contrast]); 3] = [
    ("damage", &[["reward.final", "reference.final", "meanHp"]]),
    ("style", &[["style.final", "reference.final", "completion"]]),
    (
        "inheritance",
        &[
            ["reference.final", "random.rescored", "completion"],
            ["reference.final", "random.best", "completion"],
        ],
    ),
];
const EXPLORATORY: [Contrast; 2] = [
    ["reference.final", "random.last", "completion"],
    ["reference.final", "reference.first", "completion"],
];
const ALPHA: f64 = 0.05 / CLAIMS.len() as f64;

// All eight, as the setup screen sends them. Nothing relies on a default.
fn multipliers(damage: f64) -> Value {
    json!({
        "finish": 1.0, "progress": 1.0, "checkpoint": 1.0, "health": 1.0,
        "time": 1.0, "damage": damage, "spin": 1.0, "loss": 1.0
    })
}

// Label every row, so two runs can never be mistaken for one.
fn emit(study: &str, mut row: Value) {
    row["study"] = json!(study);
    row["protocolVersion"] = json!(PROTOCOL);
    println!("{row}");
}

// The only call into the game. Later course settings need one edit here.
fn fly(network: &Network, cave: u32, style: &str, record: Recording<'_>) -> Trial {
    game::trial_planned(network, cave, style, record, None)
}

// FNV-1a over exact bits. The standard hasher can change between toolchains.
struct Digest(u64);

impl Digest {
    fn of(words: impl IntoIterator<Item = u32>) -> Self {
        let mut digest = Self(0xcbf2_9ce4_8422_2325);
        for word in words {
            digest.write_all(&word.to_le_bytes()).unwrap();
        }
        digest
    }
}

impl Write for Digest {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        for &byte in bytes {
            self.0 = (self.0 ^ u64::from(byte)).wrapping_mul(0x0000_0100_0000_01b3);
        }
        Ok(bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

fn pilot_id(pilot: &Pilot) -> u64 {
    let weights = pilot.weights.iter().map(|w| w.to_bits());
    Digest::of(std::iter::once(pilot.sigma.to_bits()).chain(weights)).0
}

// A tape adds the cave, poses, look lines, memory, choices and jets.
fn flight_id(trial: &Trial) -> u64 {
    let mut digest = Digest::of([
        u32::from(trial.finished),
        u32::from(trial.checkpoint),
        trial.progress.to_bits(),
        u32::from(trial.hp),
        trial.ms,
    ]);
    if let Some(tape) = &trial.tape {
        serde_json::to_writer(&mut digest, tape).unwrap();
    }
    digest.0
}

fn hex(id: u64) -> String {
    format!("{id:016x}")
}

struct Log {
    caves: [u32; COURSES],
    taped: bool,
    trials: Vec<Trial>,
    flights: Vec<u64>,
    unscored: usize,
}

impl Log {
    fn play(&mut self, network: &Network, cave: u32, style: &str, record: Recording<'_>) -> Trial {
        if !self.caves.contains(&cave) {
            self.unscored += 1; // Validation or the session's final comparison.
            return fly(network, cave, style, record);
        }
        assert_eq!(cave, self.caves[self.trials.len() % COURSES]);
        let record = if self.taped {
            Recording::Comparison
        } else {
            record
        };
        let mut trial = fly(network, cave, style, record);
        self.flights.push(flight_id(&trial));
        trial.tape = None;
        self.trials.push(Trial {
            tape: None,
            ..trial
        });
        trial
    }
}

#[derive(PartialEq)]
struct Round {
    pilots: Vec<u64>,  // Slot order.
    ranked: Vec<u64>,  // Best first, from the session's own ranking.
    flights: Vec<u64>, // Slot order, three per pilot.
    random: u64,       // Reproduction stream after the round.
}

struct Winner {
    round: usize,
    pilot: Pilot,
    reward: f64,
    training: Value,
}

struct Run {
    session: Session,
    rounds: Vec<Round>,
    winners: Vec<Winner>,
}

fn stats<'a>(trials: impl IntoIterator<Item = &'a Trial>) -> Value {
    let mut outcomes = Outcomes::default();
    for trial in trials {
        outcomes.add(Trial {
            tape: None,
            ..*trial
        });
    }
    json!(outcomes.stats())
}

// Everything the rewards read, for every attempt. Widening is exact.
fn columns(trials: &[Trial]) -> Value {
    json!({
        "finished": trials.iter().map(|t| u8::from(t.finished)).collect::<Vec<_>>(),
        "checkpoint": trials.iter().map(|t| u8::from(t.checkpoint)).collect::<Vec<_>>(),
        "progress": trials.iter().map(|t| f64::from(t.progress)).collect::<Vec<_>>(),
        "hp": trials.iter().map(|t| t.hp).collect::<Vec<_>>(),
        "ms": trials.iter().map(|t| t.ms).collect::<Vec<_>>()
    })
}

// Written from the published table of rewards v2, without the engine's score.
// Reading only the emitted columns proves that they are complete.
fn recompute(flights: &Value, attempts: Range<usize>, multipliers: &Value) -> f64 {
    let weight = |term: &str| multipliers[term].as_f64().unwrap();
    let count = attempts.len() as f64;
    let mut total = 0.0;
    for i in attempts {
        let read = |column: &str| flights[column][i].as_f64().unwrap();
        let (finished, hp) = (read("finished"), read("hp"));
        let lost = if hp == 0.0 { 1.0 } else { 0.0 };
        total += weight("finish") * 1000.0 * finished;
        total += weight("progress") * 500.0 * read("progress");
        total += weight("checkpoint") * 200.0 * read("checkpoint");
        total += weight("health") * 0.5 * hp * finished;
        total -= weight("time") * 0.5 * read("ms") / 1000.0;
        total -= weight("damage") * 0.5 * (100.0 - hp);
        total -= weight("loss") * 60.0 * lost;
    }
    total / count
}

// The engine's own versions and settings from the header of a Pip save.
fn header(save: &[u8]) -> Value {
    let len = usize::from(u16::from_le_bytes([save[5], save[6]]));
    serde_json::from_slice(&save[7..7 + len]).unwrap()
}

// Fail on any difference the change cannot explain. Later differences are
// the evidence, so count them and never require one.
fn compare(condition: &Condition, round: usize, now: &Round, reference: &Round) -> Value {
    let first = round == 1;
    let same_style = condition.style == REFERENCE.style;
    let same_rewards = condition.damage == REFERENCE.damage;
    let mut controls = Vec::new();
    let mut require = |needed: bool, name: &'static str, equal: bool| {
        if needed {
            assert!(equal, "{} round {round}: {name} changed", condition.name);
            controls.push(name);
        }
    };
    let draws = first || condition.inherit;
    require(draws, "random draws", now.random == reference.random);
    require(first, "initial pilots", now.pilots == reference.pilots);
    let flights = now.flights == reference.flights;
    require(first && same_style, "taped flights", flights);
    let repeat = draws && same_style && same_rewards;
    require(repeat, "whole round", now == reference);

    let same = |a: &[u64], b: &[u64]| a.iter().zip(b).filter(|(a, b)| a == b).count();
    let shared = |id: &&u64| reference.pilots.contains(id);
    json!({
        "controls": controls,
        "sameFlights": same(&now.flights, &reference.flights),
        "sameRanks": same(&now.ranked, &reference.ranked),
        "sharedPilots": now.pilots.iter().filter(shared).count()
    })
}

fn first_other(run: &Run, reference: &Run, part: fn(&Round) -> &Vec<u64>) -> Option<usize> {
    let mut pairs = run.rounds.iter().zip(&reference.rounds);
    let index = pairs.position(|(a, b)| part(a) != part(b))?;
    Some(index + 1)
}

fn train(
    study: &str,
    condition: &Condition,
    seed: u32,
    population: usize,
    rounds: usize,
    reference: Option<&Run>,
) -> Run {
    let name = condition.name;
    let config = json!({
        "population": population, "generations": GENERATIONS, "visible": 0,
        "style": condition.style, "preset": condition.preset,
        "weights": multipliers(condition.damage)
    });
    let session = Session::new(&config.to_string(), seed).unwrap();
    let weights = session.config.weights;
    assert_eq!(json!(weights), multipliers(condition.damage));
    if let Some(reference) = reference {
        assert!(session.caves.training == reference.session.caves.training);
    }
    let mut fresh = Random::new(seed);
    let mut run = Run {
        session,
        rounds: Vec::new(),
        winners: Vec::new(),
    };
    for round in 1..=rounds {
        let session = &mut run.session;
        let mut log = Log {
            caves: session.caves.training[round - 1],
            taped: round == 1,
            trials: Vec::new(),
            flights: Vec::new(),
            unscored: 0,
        };
        // Ranking drains the candidates. Stop one short to read their slots.
        session.advance_recorded(population as u32 - 1, |network, cave, style, record| {
            log.play(network, cave, style, record)
        });
        let mut pilots: Vec<u64> = session.current.iter().map(|c| pilot_id(&c.pilot)).collect();
        let reply = session.advance_recorded(1, |network, cave, style, record| {
            log.play(network, cave, style, record)
        });
        let reply: Value = serde_json::from_str(&reply).unwrap();
        assert_eq!(reply["generation"], round);
        assert_eq!(log.trials.len(), population * COURSES);

        let ranked: Vec<u64> = session.parents.iter().map(pilot_id).collect();
        let last = ranked.iter().find(|id| !pilots.contains(id));
        pilots.push(*last.expect("distinct pilots"));
        assert_eq!(pilots.iter().collect::<BTreeSet<_>>().len(), population);
        if round == 1 || !condition.inherit {
            // Redraw from the seed alone. Any inherited weight would differ.
            let new = |&id: &u64| id == pilot_id(&Pilot::fresh(&mut fresh));
            assert!(pilots.iter().all(new), "{name} round {round}");
        }

        // Rebuild the ranks from training flights alone, ties to the earlier
        // slot. Validation cannot have moved anyone if both orders agree.
        let scores: Vec<Score> = log
            .trials
            .chunks_exact(COURSES)
            .map(|trials| Score::new(trials.try_into().unwrap(), weights, None))
            .collect();
        let slot_of = |id: &u64| pilots.iter().position(|other| other == id).unwrap();
        let order: Vec<usize> = ranked.iter().map(slot_of).collect();
        assert!(order.windows(2).all(|pair| {
            let (a, b) = (pair[0], pair[1]);
            let reward = scores[b].total.total_cmp(&scores[a].total);
            reward.then(a.cmp(&b)).is_lt()
        }));
        let flights = columns(&log.trials);
        for (slot, score) in scores.iter().enumerate() {
            let attempts = slot * COURSES..(slot + 1) * COURSES;
            let again = recompute(&flights, attempts, &multipliers(condition.damage));
            assert!((again - score.total).abs() < 1e-9, "{name} slot {slot}");
        }
        let best = &scores[order[0]];
        let reported = reply["summary"]["best"].as_f64().unwrap();
        assert!((reported - best.total).abs() < 1e-6);
        let mut ranks = vec![0; population];
        for (place, &slot) in order.iter().enumerate() {
            ranks[slot] = place + 1;
        }

        if round == 1 {
            // `fly` ignores routes and sections. The session must have none.
            let engine = header(&session.checkpoint().unwrap());
            assert!(engine["route"].is_null() && engine["sections"].is_null());
            assert_eq!(engine["rules"]["generator"], 3);
            emit(
                study,
                json!({"row": "condition", "seed": seed, "condition": name,
                "inherit": condition.inherit, "weights": weights,
                "originalWeights": multipliers(REFERENCE.damage), "engine": engine}),
            );
        }
        let now = Round {
            pilots,
            ranked,
            flights: log.flights,
            random: session.random.0,
        };
        let kept = run.rounds.last().map(|before| {
            let carried = |id: &&u64| before.pilots.contains(id);
            now.pilots.iter().filter(carried).count()
        });
        let versus = reference.map(|r| compare(condition, round, &now, &r.rounds[round - 1]));
        emit(
            study,
            json!({
                "row": "generation", "seed": seed, "condition": name, "round": round,
                "caves": log.caves, "summary": reply["summary"], "stats": stats(&log.trials),
                "validation": reply["validation"], "unscoredFlights": log.unscored,
                "versusReference": versus, "keptPilots": kept,
                "winner": {"slot": order[0], "pilot": hex(now.ranked[0]), "training": best},
                "pilots": now.pilots.iter().copied().map(hex).collect::<Vec<_>>(),
                "ranks": ranks,
                "rewards": scores.iter().map(|s| s.total).collect::<Vec<_>>(),
                "flights": flights
            }),
        );
        run.winners.push(Winner {
            round,
            pilot: session.parents[0].clone(),
            reward: best.total,
            training: json!(best),
        });
        run.rounds.push(now);
        if !condition.inherit {
            // With no parents the session draws every slot of the next round.
            session.parents.clear();
        }
    }
    if let Some(reference) = reference {
        let (now, before) = (&run.rounds[0], &reference.rounds[0]);
        let same_flights = now.flights == before.flights;
        emit(
            study,
            json!({"row": "divergence", "seed": seed, "condition": name,
            "firstRoundWithOther": {
                "flights": first_other(&run, reference, |round| &round.flights),
                "ranks": first_other(&run, reference, |round| &round.ranked),
                "pilots": first_other(&run, reference, |round| &round.pilots)
            },
            "ranksDifferOnSameFlights": same_flights && now.ranked != before.ranked,
            "sameFinalWinner": run.rounds[rounds - 1].ranked[0]
                == reference.rounds[rounds - 1].ranked[0]}),
        );
    }
    run
}

fn first_best(rewards: &[f64]) -> usize {
    let by_reward = |&a: &usize, &b: &usize| rewards[a].total_cmp(&rewards[b]);
    (0..rewards.len()).rev().max_by(by_reward).unwrap()
}

// Extra training flights for random search only. No unseen cave is involved.
fn rescore(winner: &Winner, session: &Session) -> (f64, Value) {
    let caves = session.caves.training.as_flattened();
    let network = winner.pilot.network();
    let trials: [Trial; GENERATIONS * COURSES] =
        std::array::from_fn(|i| fly(&network, caves[i], &session.config.style, Recording::None));
    let score = Score::for_trials(&trials, session.config.weights, None);
    let flights = columns(&trials);
    let again = recompute(&flights, 0..trials.len(), &json!(session.config.weights));
    assert!((again - score.total).abs() < 1e-9);
    let row = json!({
        "round": winner.round, "pilot": hex(pilot_id(&winner.pilot)),
        "ownRoundReward": winner.reward, "rescored": score, "flights": flights
    });
    (score.total, row)
}

struct Exam {
    champion: &'static str,
    trials: Vec<Trial>,
    paths: Vec<u64>,
    stats: Value,
}

fn examine(study: &str, seed: u32, champion: &'static str, winner: &Winner, caves: &[u32]) -> Exam {
    let network = winner.pilot.network();
    let mut paths = Vec::new();
    let mut trials = Vec::new();
    for &cave in caves {
        let mut trial = fly(&network, cave, EXAM_STYLE, Recording::Comparison);
        paths.push(flight_id(&trial));
        trial.tape = None;
        trials.push(trial);
    }
    let stats = stats(&trials);
    emit(
        study,
        json!({
            "row": "champion", "seed": seed, "champion": champion, "round": winner.round,
            "pilot": hex(pilot_id(&winner.pilot)), "training": winner.training, "stats": stats,
            "checkpoints": trials.iter().filter(|t| t.checkpoint).count(),
            "crashes": trials.iter().filter(|t| t.hp == 0).count(),
            "paths": paths.iter().copied().map(hex).collect::<Vec<_>>(),
            "flights": columns(&trials)
        }),
    );
    Exam {
        champion,
        trials,
        paths,
        stats,
    }
}

// Assume that without an effect either sign is equally likely for each seed.
// Count the sign patterns at least as extreme as this one.
fn sign_flip(differences: &[f64]) -> f64 {
    let size = |flips: u32| {
        let mut total = 0.0_f64;
        for (i, difference) in differences.iter().enumerate() {
            let flipped = (flips >> i) & 1 == 1;
            total += if flipped { -difference } else { *difference };
        }
        total.abs()
    };
    let observed = size(0) - 1e-9;
    let patterns = 1u32 << differences.len();
    let extreme = (0..patterns).filter(|&flips| size(flips) >= observed);
    extreme.count() as f64 / f64::from(patterns)
}

// In seed order, since exams run seed by seed.
fn exams_of<'a>(exams: &'a [Exam], champion: &str) -> Vec<&'a Exam> {
    let chosen = exams.iter().filter(|exam| exam.champion == champion);
    chosen.collect()
}

fn by_seed(exams: &[&Exam], metric: &str) -> Vec<f64> {
    let read = |exam: &&Exam| exam.stats[metric].as_f64().unwrap();
    exams.iter().map(read).collect()
}

// Only the main metric of a claim gets a verdict.
fn contrast(exams: &[Exam], [changed, baseline, main]: Contrast, role: &str) -> Value {
    let (after, before) = (exams_of(exams, changed), exams_of(exams, baseline));
    assert_eq!((after.len(), before.len()), (SEEDS.len(), SEEDS.len()));
    let mut metrics = json!({});
    for metric in ["completion", "progress", "meanHp"] {
        let (after, before) = (by_seed(&after, metric), by_seed(&before, metric));
        let differences: Vec<f64> = after.iter().zip(&before).map(|(a, b)| a - b).collect();
        metrics[metric] = json!({
            "exploratory": role == "exploratory" || metric != main,
            "bySeed": differences,
            "mean": differences.iter().sum::<f64>() / differences.len() as f64,
            "seedsHigher": differences.iter().filter(|d| **d > 0.0).count(),
            "seedsLower": differences.iter().filter(|d| **d < 0.0).count(),
            "p": sign_flip(&differences)
        });
    }
    let read = |key: &str| metrics[main][key].as_f64().unwrap();
    let verdict = if read("p") > ALPHA {
        "notDetected"
    } else if read("mean") > 0.0 {
        "higher"
    } else {
        "lower"
    };

    let ending = |trial: &Trial| (trial.finished, trial.hp == 0);
    let mut paths = Vec::new();
    let mut endings = Vec::new();
    for (a, b) in after.iter().zip(&before) {
        let other_path = a.paths.iter().zip(&b.paths).filter(|(a, b)| a != b);
        paths.push(other_path.count());
        let trials = a.trials.iter().zip(&b.trials);
        endings.push(trials.filter(|(a, b)| ending(a) != ending(b)).count());
    }
    json!({
        "row": "contrast", "role": role, "changed": changed, "baseline": baseline,
        "mainMetric": main, "verdict": (role != "exploratory").then_some(verdict),
        "metrics": metrics, "differentPaths": paths, "differentEndings": endings
    })
}

// One complete run. It sees one seed set and keeps nothing for another.
fn run_study(study: &str, seeds: [u32; SEEDS.len()], evidence: &str) {
    println!(); // Keep the first JSON row clear of the test runner's prefix.
    let schedules = seeds.map(|seed| Caves::new(seed, GENERATIONS));
    let exam: Vec<u32> = schedules.iter().flat_map(|caves| caves.test).collect();
    let trained: BTreeSet<u32> = schedules
        .iter()
        .flat_map(|caves| caves.training.iter().chain(&caves.validation))
        .flatten()
        .copied()
        .collect();
    assert_eq!(exam.iter().collect::<BTreeSet<_>>().len(), exam.len());
    assert!(exam.iter().all(|cave| !trained.contains(cave)));
    emit(
        study,
        json!({"row": "protocol", "evidence": evidence, "seeds": seeds, "population": POPULATION,
        "generations": GENERATIONS, "cavesPerRound": COURSES, "examStyle": EXAM_STYLE,
        "examCaves": exam, "claims": CLAIMS, "exploratory": EXPLORATORY,
        "test": "two-sided exact sign flip, one paired difference per seed",
        "assumes": "independent seeds, differences symmetric around zero without an effect",
        "alpha": ALPHA}),
    );

    let mut exams = Vec::new();
    for seed in seeds {
        let reference = train(study, &REFERENCE, seed, POPULATION, GENERATIONS, None);
        let [reward, style, random] = [&REWARD, &STYLE, &RANDOM]
            .map(|c| train(study, c, seed, POPULATION, GENERATIONS, Some(&reference)));
        if seed == seeds[0] {
            train(
                study,
                &LABEL,
                seed,
                POPULATION,
                GENERATIONS,
                Some(&reference),
            );
        }

        // Choose every champion from training rewards before any exam below.
        let own: Vec<f64> = random.winners.iter().map(|w| w.reward).collect();
        let again = |winner: &Winner| rescore(winner, &random.session);
        let (rescored, finalists): (Vec<f64>, Vec<Value>) =
            random.winners.iter().map(again).unzip();
        let caves = random.session.caves.training.as_flattened();
        emit(
            study,
            json!({"row": "randomSearch", "seed": seed, "caves": caves,
            "extraFlights": finalists.len() * caves.len(), "finalists": finalists}),
        );
        let last = GENERATIONS - 1;
        let champions = [
            ("reference.first", &reference.winners[0]),
            ("reference.final", &reference.winners[last]),
            ("reward.final", &reward.winners[last]),
            ("style.final", &style.winners[last]),
            ("random.best", &random.winners[first_best(&own)]),
            ("random.last", &random.winners[last]),
            ("random.rescored", &random.winners[first_best(&rescored)]),
        ];
        exams.extend(champions.map(|(name, winner)| examine(study, seed, name, winner, &exam)));
    }

    let names: BTreeSet<&str> = exams.iter().map(|exam| exam.champion).collect();
    for name in names {
        let own = exams_of(&exams, name);
        emit(
            study,
            json!({"row": "pooled", "champion": name,
            "stats": stats(own.iter().flat_map(|exam| &exam.trials)),
            "completionBySeed": by_seed(&own, "completion")}),
        );
    }
    for (claim, contrasts) in CLAIMS {
        let mut verdicts = BTreeSet::new();
        for (i, &names) in contrasts.iter().enumerate() {
            let role = if i == 0 { "primary" } else { "required" };
            let row = contrast(&exams, names, role);
            verdicts.insert(row["verdict"].as_str().unwrap().to_owned());
            emit(study, row);
        }
        // Contrasts that disagree support nothing. The other run must match.
        let agreed = verdicts.first().filter(|_| verdicts.len() == 1);
        let verdict = agreed.map_or("notDetected", String::as_str);
        emit(
            study,
            json!({"row": "claim", "claim": claim, "verdictInThisRun": verdict,
            "holdsOnlyIf": "both runs give the same verdict, higher or lower"}),
        );
    }
    for names in EXPLORATORY {
        emit(study, contrast(&exams, names, "exploratory"));
    }
}

#[test]
#[ignore = "eight matched seeds, 245760 scored flights plus one repeated control run"]
fn study() {
    let evidence = "reproducibility check, native reference results already known";
    run_study("original", SEEDS, evidence);
}

#[test]
#[ignore = "the same study on eight other seeds, never pooled with the first"]
fn replication() {
    run_study("replication", REPLICATION_SEEDS, "fresh seeds and caves");
}

#[test]
fn replication_shares_no_seed_or_cave_with_the_original() {
    let mut used = BTreeSet::new();
    for seed in SEEDS.into_iter().chain(REPLICATION_SEEDS) {
        assert!(used.insert(seed));
        let caves = Caves::new(seed, GENERATIONS);
        let shared = caves.training.iter().chain(&caves.validation).flatten();
        for &cave in shared.chain(&caves.test).chain([&caves.replay]) {
            assert!(used.insert(cave));
        }
    }
}

// The same checks at the smallest population. `train` holds the assertions.
#[test]
fn only_the_chosen_setting_separates_matched_runs() {
    let reference = train("controls", &REFERENCE, SEEDS[0], 16, 2, None);
    for condition in [&REWARD, &STYLE, &RANDOM, &LABEL] {
        train("controls", condition, SEEDS[0], 16, 2, Some(&reference));
    }
}

#[test]
fn sign_flip_counts_both_tails() {
    assert_eq!(sign_flip(&[1.0; 8]), 2.0 / 256.0);
    assert_eq!(sign_flip(&[-3.0, -1.0]), 0.5);
    assert_eq!(sign_flip(&[0.0; 8]), 1.0);
}
