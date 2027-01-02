//! Optional confirmatory study of the game's default plan, a two-screen Open
//! chamber with generator 4, motion 3 and rewards 3. Does breeding from
//! winners beat picking the best of equally many random networks? Do two of
//! the player's settings change the result?
//!
//! The method is `attribution` protocol 2.0. That module is sealed and
//! private, so this file repeats its functions under the same names. Compare
//! the two files to see every change. `single_room_rows_match_the_sealed_log`
//! checks the copy against sealed rows, character for character.
//!
//! The plan and its recorded result belong to the game in which Pip turned on
//! two boosters. The code below now flies her four jets without gravity, so a
//! new study needs a new plan and new seeds. To repeat this one, check out its own revision.
//!
//! # Declared in advance
//! The sealed plan is PROTOCOL.md, version 1.0. `PLAN` holds its SHA-256. It
//! was fixed before any flight on the sixteen new seeds and lists every
//! earlier result known by then. If this file disagrees with it, the plan
//! wins and the run waits. This is one confirmatory set. Never split it,
//! extend it or pool it with another study.
//!
//! Earlier two-screen runs already rose from round 1 to round 10, so that
//! rise is expected. The comparison with random search is the new question.
//!
//! # Design
//! Sixteen seeds each train 256 pilots for 10 rounds on three shared caves
//! per round, or 7,680 scored flights per condition. No pilot is visible. The
//! route seed equals the session seed. In the game the two are independent.
//!
//! - `reference`: Open chamber with every reward multiplier at 1.
//! - `reward`: only the damage multiplier changes, from 1 to 3, the maximum.
//! - `style`: only the course style changes, to Gentle turns.
//! - `random`: every round draws 256 new networks. Nobody has parents. Its
//!   first round is the reference's, pilot for pilot.
//! - `label`: first seed only. Another preset name with the same multipliers
//!   must repeat the reference exactly.
//!
//! Training rewards alone choose every champion. All sixteen seeds finish
//! training and the `manifest` row names all 112 champions before the first
//! exam. The game itself flies a closing comparison after its last ranking.
//! This study never reads or prints it.
//!
//! - `reference.first` won round 1. Every `.final` won round 10.
//! - `random.best` has the highest reward in its own round among all 2,560
//!   networks. Its budget is strictly equal to evolution's.
//! - `random.rescored` is the conservative opponent. The ten round winners
//!   each fly all 30 training caves, and the best mean wins. That gives
//!   random search 300 more flights than evolution and a steadier choice.
//! - `random.last` won the last round, with no second look.
//!
//! An exam cave is a cave seed with the route of the seed that drew it. All
//! champions fly the same 128, eight per seed. In Open chamber the route only
//! draws more caves of the same kind, so a champion gains nothing on its own.
//!
//! # Claims
//! Each contrast is the first champion minus the second on the same seed.
//!
//! | Claim | Contrast | Main metric |
//! | --- | --- | --- |
//! | inheritance, primary | `reference.final` − `random.rescored` | completion |
//! | inheritance, also required | `reference.final` − `random.best` | completion |
//! | damage, secondary | `reward.final` − `reference.final` | mean HP |
//! | style, secondary | `style.final` − `reference.final` | completion |
//!
//! - `higher` or `lower`: every contrast of the claim has p <= 0.05/3 in that
//!   direction. Evolution is better only if inheritance is `higher`, which
//!   needs both opponents. `lower` means that random search won.
//! - `uninformative`: in a completion contrast, both champions average below
//!   5% or both above 95%. The course was too hard or too easy to separate
//!   them. This overrides p. Never promote progress in its place.
//! - `notDetected`: anything else. It does not show equality.
//!
//! A passing inheritance claim shows improvement through inheritance and
//! repeated selection. Weights never change while Pip flies, so do not call
//! it learning during a flight. Report `reference.first`, `random.best` and
//! `reference.final` together to show how far selection alone gets.
//!
//! HP can rise through inactivity. A pilot that never leaves its ledge keeps
//! all 100. Say "less damage", always beside completion and progress.
//!
//! Whether a setting changed training is a separate question. Draws are
//! matched, so count the seeds that changed in the `divergence` rows and give
//! no p value. `ranksDifferOnSameFlights` is the multiplier's direct effect.
//!
//! Everything else is exploratory and unadjusted. Finish times cover
//! finishers only and stay descriptive. Report every seed in `seedsLower` and
//! every finish in `finishesLost` beside the gains.
//!
//! # Test and its limits
//! A seed is one sample, so there are sixteen, however many flights they
//! make. The two-sided sign-flip p is exact if seeds are independent and,
//! without an effect, each difference is symmetric around zero. Matching does
//! not guarantee that symmetry, least of all against random search, which
//! picks its champions another way. With differences of equal size, two seeds
//! may disagree and three may not. Completion and mean HP are whole counts
//! over 128, which f64 holds exactly, so no tie is lost to rounding.
//!
//! The p value covers the choice of seeds. It leaves out the choice of caves,
//! settings, styles, screen counts and budgets. An independent checker
//! computes intervals and sensitivity from `bySeed`. This runner does not.
//!
//! This is native Rust. The game ships as Wasm, whose single-room results
//! already differed from native ones. The plan's Wasm check is descriptive.
//! Never pool it with this study or call it a replication.
//!
//! The seeds are public and for tests only. Never use them for a championship.
//!
//! # Output
//! Rows and columns are those of `attribution`, with these changes:
//!
//! - `protocol` adds the tested revision and a digest of every layout: walls,
//!   start, windows and all other markers. The game's generator builds them
//!   without a pilot or a flight. The run stops before its first flight if an
//!   exam layout repeats or matches a training, validation or replay layout
//!   of this study, in either style, or of the Wasm check's random search.
//!   `seenLayouts` lists 34 per seed: 30 training, 3 validation, 1 replay.
//!   Every exam tape must then show the layout listed for it.
//! - `champion` adds `ends`, the last x and y and the cause: finish, crash or
//!   timeout.
//! - `contrast` names the seeds that rose and fell, adds finishes gained and
//!   lost, and gives the mean time difference on caves both finished.
//! - `arm` replaces `pooled` and keeps one value per seed.
//! - `claim` holds the verdict of the whole study.
//!
//! Two screens have one checkpoint, so `checkpoint` holds every gate. The
//! run recomputes each training reward from the columns, checks its own row
//! count and stops on a mismatch.
//!
//! # Runs
//! Run from engine/experiment, in this order, each into its own file. Keep
//! the lines that start with `{`. `trial` checks the code, row count and
//! duration on two known seeds. Its results are never evidence and change
//! nothing above. After a fault, keep the log unopened and follow the plan.
//! `EXAM_CAVES` names the plan's exam-caves.tsv.
//!
//! export STUDY_REVISION=$(git rev-parse HEAD)
//! SEALED_LOG=/path/to/attribution-original.log cargo test --release --locked --offline --jobs 1 --lib tests::two_screens::single_room_rows_match_the_sealed_log -- --ignored --exact --nocapture --test-threads=1
//! cargo test --release --locked --offline --jobs 1 --lib tests::two_screens::trial -- --ignored --exact --nocapture --test-threads=1
//! EXAM_CAVES=/path/to/exam-caves.tsv cargo test --release --locked --offline --jobs 1 --lib tests::two_screens::study -- --ignored --exact --nocapture --test-threads=1

use std::collections::BTreeSet;
use std::io::{self, Write};
use std::ops::Range;
use std::vec::IntoIter;

use dd_neural::Network;
use serde_json::{json, Value};

use crate::evolution::{Caves, Pilot, Random, COURSES, TEST_COURSES};
use crate::game::{self, Gates, Recording, Route, Trial};
use crate::score::{Outcomes, Score};
use crate::Session;

const PROTOCOL: &str = "1.0";
const PLAN: &str = "71b04c00d51f966431a6d664555cb295ef06e8585861c88a0b90faa331d19dab";
// 90,000,001 + 1,111,111 i. All lie above every seed of the earlier studies.
const SEEDS: [u32; 16] = {
    let mut seeds = [90_000_001; 16];
    let mut i = 1;
    while i < seeds.len() {
        seeds[i] = seeds[i - 1] + 1_111_111;
        i += 1;
    }
    seeds
};
const _: () = assert!(SEEDS.len() * TEST_COURSES == 128);
// The sealed study's first set. Here it only checks code.
const KNOWN_SEEDS: [u32; 8] = [1031, 2027, 3041, 4051, 5077, 6089, 7001, 8123];
const SCREENS: usize = 2;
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

// A claim needs every contrast listed for it.
const CLAIMS: [(&str, &str, &[Contrast]); 3] = [
    (
        "inheritance",
        "primary",
        &[
            ["reference.final", "random.rescored", "completion"],
            ["reference.final", "random.best", "completion"],
        ],
    ),
    (
        "damage",
        "secondary",
        &[["reward.final", "reference.final", "meanHp"]],
    ),
    (
        "style",
        "secondary",
        &[["style.final", "reference.final", "completion"]],
    ),
];
const EXPLORATORY: [Contrast; 4] = [
    ["reference.final", "random.last", "completion"],
    ["reference.final", "reference.first", "completion"],
    // How far trying more pilots gets on its own.
    ["random.best", "reference.first", "completion"],
    ["random.rescored", "reference.first", "completion"],
];
const ALPHA: f64 = 0.05 / CLAIMS.len() as f64;
// Completion cannot separate two champions that both lie beyond one limit.
const FLOOR: f64 = 0.05;
const CEILING: f64 = 0.95;
const METRICS: [&str; 3] = ["completion", "progress", "meanHp"];

// All eight, as the setup screen sends them. Nothing relies on a default.
fn multipliers(damage: f64) -> Value {
    json!({
        "finish": 1.0, "progress": 1.0, "checkpoint": 1.0, "health": 1.0,
        "time": 1.0, "damage": damage, "spin": 1.0, "loss": 1.0
    })
}

struct Study {
    name: &'static str,
    version: &'static str,
    scrolling: bool,
    rows: usize,
    // With sealed rows to match, compare each new row and print nothing.
    sealed: Option<IntoIter<String>>,
}

impl Study {
    fn new(name: &'static str) -> Self {
        Self {
            name,
            version: PROTOCOL,
            scrolling: true,
            rows: 0,
            sealed: None,
        }
    }

    fn route(&self, seed: u32) -> Option<Route> {
        self.scrolling.then_some(Route {
            version: 4,
            seed,
            screens: SCREENS,
            picks: None,
        })
    }

    fn emit(&mut self, mut row: Value) {
        row["study"] = json!(self.name);
        row["protocolVersion"] = json!(self.version);
        self.rows += 1;
        let line = row.to_string();
        let Some(sealed) = &mut self.sealed else {
            println!("{line}");
            return;
        };
        let same = sealed.next().is_some_and(|sealed| sealed == line);
        let (kind, round) = (&row["row"], &row["round"]);
        let who = [&row["condition"], &row["champion"]];
        assert!(same, "row {}: {kind} {who:?} round {round}", self.rows);
    }
}

// The only calls into the game, the same two that `Session::advance` makes.
fn fly(
    network: &Network,
    cave: u32,
    route: Option<&Route>,
    style: &str,
    record: Recording<'_>,
) -> Trial {
    let trial = match route {
        Some(route) => game::trial_route(network, cave, style, record, None, route),
        None => game::trial_planned(network, cave, style, record, None),
    };
    // One gate, so the checkpoint column alone gives its whole reward.
    let passed = usize::from(trial.checkpoint);
    assert_eq!(trial.gates, route.map(|_| Gates { passed, total: 1 }));
    if let Some(tape) = &trial.tape {
        let length = if route.is_some() { 128.0 } else { 96.0 };
        assert_eq!(tape["length"], length);
    }
    trial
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

// Everything the game drew, and the launch point. Skip the flight on a tape.
fn layout(course: &Value, start: &Value) -> u64 {
    let mut digest = Digest::of([]);
    let drawn = course.as_object().unwrap().iter();
    for part in drawn.filter(|(key, _)| *key != "frames") {
        serde_json::to_writer(&mut digest, &part).unwrap();
    }
    serde_json::to_writer(&mut digest, start).unwrap();
    digest.0
}

// Build the cave without flying it.
fn built(route: &Route, cave: u32, style: &str) -> u64 {
    let (course, start) = route.geometry(cave, style);
    layout(&course, &json!(start))
}

struct Place {
    cave: u32,
    route: Option<Route>,
    layout: Option<u64>, // Absent for the sealed single rooms.
}

// Eight caves from each seed, on the route of that seed.
fn exam_of(study: &Study, seeds: &[u32]) -> Vec<Place> {
    let mut places = Vec::new();
    for &seed in seeds {
        for cave in Caves::new(seed, GENERATIONS).test {
            let route = study.route(seed);
            let layout = route.as_ref().map(|route| built(route, cave, EXAM_STYLE));
            places.push(Place {
                cave,
                route,
                layout,
            });
        }
    }
    places
}

struct Log<'a> {
    caves: [u32; COURSES],
    route: Option<&'a Route>,
    taped: bool,
    trials: Vec<Trial>,
    flights: Vec<u64>,
    unscored: usize,
}

impl Log<'_> {
    fn play(&mut self, network: &Network, cave: u32, style: &str, record: Recording<'_>) -> Trial {
        if !self.caves.contains(&cave) {
            self.unscored += 1; // Validation or the session's final comparison.
            return fly(network, cave, self.route, style, record);
        }
        assert_eq!(cave, self.caves[self.trials.len() % COURSES]);
        let record = if self.taped {
            Recording::Comparison
        } else {
            record
        };
        let mut trial = fly(network, cave, self.route, style, record);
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

#[derive(Clone)]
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

// Written from the published table of rewards v2 and v3, which agree for one
// gate, without the engine's score.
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

fn config(study: &Study, condition: &Condition, seed: u32, population: usize) -> String {
    let mut config = json!({
        "population": population, "generations": GENERATIONS, "visible": 0,
        "style": condition.style, "preset": condition.preset,
        "weights": multipliers(condition.damage)
    });
    // Leave the field out for a single room. The game rejects a null.
    if let Some(route) = study.route(seed) {
        config["route"] = json!(route);
    }
    config.to_string()
}

fn train(
    study: &mut Study,
    condition: &Condition,
    seed: u32,
    population: usize,
    rounds: usize,
    reference: Option<&Run>,
) -> Run {
    let name = condition.name;
    let route = study.route(seed);
    let config = config(study, condition, seed, population);
    let session = Session::new(&config, seed).unwrap();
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
            route: route.as_ref(),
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
            // `fly` names its own route and rules. The session must agree.
            let engine = header(&session.checkpoint().unwrap());
            assert!(engine["sections"].is_null());
            assert_eq!(engine["route"], json!(route));
            // The sealed plan names motion 3 and rewards 3, before the four
            // jets, so a run under its name stops here.
            let versions = match (study.name, study.scrolling) {
                ("twoScreens", _) => [4, 3, 3],
                (_, true) => [4, 9, 6],
                (_, false) => [3, 9, 6],
            };
            let rules = ["generator", "motion", "rewards"].into_iter();
            for (rule, version) in rules.zip(versions) {
                assert_eq!(engine["rules"][rule], version, "{rule}");
            }
            study.emit(json!({"row": "condition", "seed": seed, "condition": name,
                "inherit": condition.inherit, "weights": weights,
                "originalWeights": multipliers(REFERENCE.damage), "engine": engine}));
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
        study.emit(json!({
            "row": "generation", "seed": seed, "condition": name, "round": round,
            "caves": log.caves, "summary": reply["summary"], "stats": stats(&log.trials),
            "validation": reply["validation"], "unscoredFlights": log.unscored,
            "versusReference": versus, "keptPilots": kept,
            "winner": {"slot": order[0], "pilot": hex(now.ranked[0]), "training": best},
            "pilots": now.pilots.iter().copied().map(hex).collect::<Vec<_>>(),
            "ranks": ranks,
            "rewards": scores.iter().map(|s| s.total).collect::<Vec<_>>(),
            "flights": flights
        }));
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
        study.emit(json!({"row": "divergence", "seed": seed, "condition": name,
            "firstRoundWithOther": {
                "flights": first_other(&run, reference, |round| &round.flights),
                "ranks": first_other(&run, reference, |round| &round.ranked),
                "pilots": first_other(&run, reference, |round| &round.pilots)
            },
            "ranksDifferOnSameFlights": same_flights && now.ranked != before.ranked,
            "sameFinalWinner": run.rounds[rounds - 1].ranked[0]
                == reference.rounds[rounds - 1].ranked[0]}));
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
    let route = session.config.route.as_ref().and_then(|r| r.as_screens());
    let style = &session.config.style;
    let network = winner.pilot.network();
    let trials: [Trial; GENERATIONS * COURSES] =
        std::array::from_fn(|i| fly(&network, caves[i], route, style, Recording::None));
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

struct Champion {
    seed: u32,
    name: &'static str,
    winner: Winner,
}

struct Exam {
    seed: u32,
    champion: &'static str,
    trials: Vec<Trial>,
    paths: Vec<u64>,
    stats: Value,
}

fn examine(study: &mut Study, champion: Champion, exam: &[Place]) -> Exam {
    let Champion { seed, name, winner } = champion;
    let network = winner.pilot.network();
    let mut paths = Vec::new();
    let mut trials = Vec::new();
    let (mut x, mut y, mut cause) = (Vec::new(), Vec::new(), Vec::new());
    for place in exam {
        let (cave, route) = (place.cave, place.route.as_ref());
        let mut trial = fly(&network, cave, route, EXAM_STYLE, Recording::Comparison);
        paths.push(flight_id(&trial));
        let tape = trial.tape.take().unwrap();
        let flown = layout(&tape, &tape["frames"][0]["x"]);
        assert!(place.layout.is_none_or(|built| built == flown));
        let end = tape["frames"].as_array().unwrap().last().unwrap();
        x.push(end["x"].clone());
        y.push(end["y"].clone());
        cause.push(match (trial.finished, trial.hp) {
            (true, _) => "finish",
            (false, 0) => "crash",
            (false, _) => "timeout",
        });
        trials.push(trial);
    }
    let stats = stats(&trials);
    let mut row = json!({
        "row": "champion", "seed": seed, "champion": name, "round": winner.round,
        "pilot": hex(pilot_id(&winner.pilot)), "training": winner.training, "stats": stats,
        "checkpoints": trials.iter().filter(|t| t.checkpoint).count(),
        "crashes": trials.iter().filter(|t| t.hp == 0).count(),
        "paths": paths.iter().copied().map(hex).collect::<Vec<_>>(),
        "flights": columns(&trials)
    });
    if study.scrolling {
        // The sealed single-room rows have no such field.
        row["ends"] = json!({"x": x, "y": y, "cause": cause});
    }
    study.emit(row);
    Exam {
        seed,
        champion: name,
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

fn mean(values: &[f64]) -> f64 {
    values.iter().sum::<f64>() / values.len() as f64
}

// Only the main metric of a claim gets a verdict.
fn contrast(exams: &[Exam], [changed, baseline, main]: Contrast, role: &str) -> Value {
    let (after, before) = (exams_of(exams, changed), exams_of(exams, baseline));
    let seed = |exam: &&Exam| exam.seed;
    assert!(after.iter().map(seed).eq(before.iter().map(seed)));
    let mut metrics = json!({});
    for metric in METRICS {
        let [a, b] = [&after, &before].map(|arm| by_seed(arm, metric));
        let differences: Vec<f64> = a.iter().zip(&b).map(|(a, b)| a - b).collect();
        let seeds = |sign: f64| -> Vec<u32> {
            let pairs = after.iter().zip(&differences);
            let chosen = pairs.filter(|(_, d)| **d * sign > 0.0);
            chosen.map(|(exam, _)| exam.seed).collect()
        };
        metrics[metric] = json!({
            "exploratory": role == "exploratory" || metric != main,
            "bySeed": differences,
            "mean": mean(&differences),
            "seedsHigher": seeds(1.0),
            "seedsLower": seeds(-1.0),
            "p": sign_flip(&differences)
        });
    }
    let arms = [&after, &before].map(|arm| mean(&by_seed(arm, "completion")));
    let extreme = arms.iter().all(|&c| c < FLOOR) || arms.iter().all(|&c| c > CEILING);
    let read = |key: &str| metrics[main][key].as_f64().unwrap();
    let verdict = if main == "completion" && extreme {
        "uninformative"
    } else if read("p") > ALPHA {
        "notDetected"
    } else if read("mean") > 0.0 {
        "higher"
    } else {
        "lower"
    };

    let ending = |trial: &Trial| (trial.finished, trial.hp == 0);
    let mut paths = Vec::new();
    let mut endings = Vec::new();
    let (mut gained, mut lost) = (Vec::new(), Vec::new());
    let (mut both, mut slower) = (Vec::new(), Vec::new());
    for (a, b) in after.iter().zip(&before) {
        let other_path = a.paths.iter().zip(&b.paths).filter(|(a, b)| a != b);
        paths.push(other_path.count());
        let trials = || a.trials.iter().zip(&b.trials);
        endings.push(trials().filter(|(a, b)| ending(a) != ending(b)).count());
        gained.push(trials().filter(|(a, b)| a.finished && !b.finished).count());
        lost.push(trials().filter(|(a, b)| !a.finished && b.finished).count());
        // Failures have no finish time. Compare only caves both finished.
        let times: Vec<f64> = trials()
            .filter(|(a, b)| a.finished && b.finished)
            .map(|(a, b)| f64::from(a.ms) - f64::from(b.ms))
            .collect();
        both.push(times.len());
        slower.push((!times.is_empty()).then(|| mean(&times)));
    }
    json!({
        "row": "contrast", "role": role, "changed": changed, "baseline": baseline,
        "mainMetric": main, "verdict": (role != "exploratory").then_some(verdict),
        "metrics": metrics, "differentPaths": paths, "differentEndings": endings,
        "finishesGained": gained, "finishesLost": lost,
        "finishMs": {"exploratory": true, "cavesBothFinished": both, "bySeed": slower}
    })
}

// Train every condition of one seed and choose its champions, without an exam.
// `label` adds the repeated control.
fn train_seed(study: &mut Study, seed: u32, label: bool) -> [Champion; 7] {
    let reference = train(study, &REFERENCE, seed, POPULATION, GENERATIONS, None);
    let [reward, style, random] = [&REWARD, &STYLE, &RANDOM]
        .map(|c| train(study, c, seed, POPULATION, GENERATIONS, Some(&reference)));
    if label {
        train(
            study,
            &LABEL,
            seed,
            POPULATION,
            GENERATIONS,
            Some(&reference),
        );
    }

    let own: Vec<f64> = random.winners.iter().map(|w| w.reward).collect();
    let again = |winner: &Winner| rescore(winner, &random.session);
    let (rescored, finalists): (Vec<f64>, Vec<Value>) = random.winners.iter().map(again).unzip();
    let caves = random.session.caves.training.as_flattened();
    study.emit(json!({"row": "randomSearch", "seed": seed, "caves": caves,
        "extraFlights": finalists.len() * caves.len(), "finalists": finalists}));
    let last = GENERATIONS - 1;
    [
        ("reference.first", &reference.winners[0]),
        ("reference.final", &reference.winners[last]),
        ("reward.final", &reward.winners[last]),
        ("style.final", &style.winners[last]),
        ("random.best", &random.winners[first_best(&own)]),
        ("random.last", &random.winners[last]),
        ("random.rescored", &random.winners[first_best(&rescored)]),
    ]
    .map(|(name, winner)| Champion {
        seed,
        name,
        winner: winner.clone(),
    })
}

// Name the tested commit in the output. Asking for it also stops a stray
// `--ignored` from flying the new seeds.
fn revision() -> String {
    let revision = std::env::var("STUDY_REVISION").expect("STUDY_REVISION names the commit");
    assert!(revision.len() == 40 && revision.bytes().all(|b| b.is_ascii_hexdigit()));
    revision
}

// `others` are the extra seeds of the Wasm check's random search.
fn run_study(mut study: Study, seeds: &[u32], others: &[u32], evidence: &str) {
    let revision = revision();
    println!(); // Keep the first JSON row clear of the test runner's prefix.
    let study = &mut study;
    let exam = exam_of(study, seeds);
    let layouts: BTreeSet<u64> = exam.iter().filter_map(|place| place.layout).collect();
    assert_eq!(layouts.len(), seeds.len() * TEST_COURSES);
    let mut seen = json!({});
    for (practice, style, seeds) in [
        ("chamber", "chamber", seeds),
        ("gentle", "gentle", seeds),
        ("wasmRandom", "chamber", others),
    ] {
        let mut ids = Vec::new();
        for &seed in seeds {
            let route = study.route(seed).unwrap();
            let caves = Caves::new(seed, GENERATIONS);
            let drawn = caves.training.iter().chain(&caves.validation).flatten();
            let drawn = drawn.chain([&caves.replay]);
            ids.extend(drawn.map(|&cave| built(&route, cave, style)));
        }
        assert!(ids.iter().all(|id| !layouts.contains(id)));
        seen[practice] = json!(ids.into_iter().map(hex).collect::<Vec<_>>());
    }
    study.emit(
        json!({"row": "protocol", "evidence": evidence, "revision": revision,
        "planSha256": PLAN, "seeds": seeds, "wasmRandomSeeds": others,
        "population": POPULATION, "generations": GENERATIONS, "cavesPerRound": COURSES,
        "screens": SCREENS, "routeSeed": "the seed that drew the cave", "examStyle": EXAM_STYLE,
        "examCaves": exam.iter().map(|place| place.cave).collect::<Vec<_>>(),
        "examLayouts": exam.iter().filter_map(|place| place.layout.map(hex)).collect::<Vec<_>>(),
        "seenLayouts": seen, "claims": CLAIMS, "exploratory": EXPLORATORY,
        "test": "two-sided exact sign flip, one paired difference per seed",
        "assumes": "independent seeds, differences symmetric around zero without an effect",
        "alpha": ALPHA, "uninformative": {"bothBelow": FLOOR, "bothAbove": CEILING}}),
    );

    let mut champions = Vec::new();
    for &seed in seeds {
        champions.extend(train_seed(study, seed, seed == seeds[0]));
    }
    // Put every choice on record before the first exam.
    let chosen = champions.iter().map(|champion| {
        json!({"seed": champion.seed, "champion": champion.name,
            "round": champion.winner.round, "pilot": hex(pilot_id(&champion.winner.pilot))})
    });
    let chosen: Vec<Value> = chosen.collect();
    study.emit(json!({"row": "manifest", "champions": chosen}));
    let mut exams = Vec::new();
    for champion in champions {
        exams.push(examine(study, champion, &exam));
    }

    let names: BTreeSet<&str> = exams.iter().map(|exam| exam.champion).collect();
    for name in names {
        let own = exams_of(&exams, name);
        let mut row = json!({"row": "arm", "champion": name});
        for metric in METRICS {
            let values = by_seed(&own, metric);
            row[metric] = json!({"bySeed": values, "mean": mean(&values)});
        }
        study.emit(row);
    }
    for (claim, role, contrasts) in CLAIMS {
        let mut verdicts = BTreeSet::new();
        for &names in contrasts {
            let row = contrast(&exams, names, role);
            verdicts.insert(row["verdict"].as_str().unwrap().to_owned());
            study.emit(row);
        }
        // Contrasts that disagree support nothing.
        let verdict = if verdicts.contains("uninformative") {
            "uninformative"
        } else {
            let agreed = verdicts.first().filter(|_| verdicts.len() == 1);
            agreed.map_or("notDetected", String::as_str)
        };
        study.emit(json!({"row": "claim", "claim": claim, "role": role, "verdict": verdict}));
    }
    for names in EXPLORATORY {
        study.emit(contrast(&exams, names, "exploratory"));
    }
    // Per seed: 4 conditions of 10 rounds, 3 divergences, 1 random search and
    // 7 champions. Then 12 for the label control, the protocol, the manifest,
    // 7 arms, 8 contrasts and 3 claims.
    assert_eq!(study.rows, 55 * seeds.len() + 32);
}

#[test]
#[ignore = "confirmatory, sixteen new seeds, run once after review"]
fn study() {
    // Match every exam pair and its order to the plan before the first flight.
    let path = std::env::var("EXAM_CAVES").expect("EXAM_CAVES names the plan's exam-caves.tsv");
    let table = std::fs::read_to_string(path).unwrap();
    let mut rows = vec!["order\tsession_seed\troute_seed\tcave_seed".to_owned()];
    for seed in SEEDS {
        for cave in Caves::new(seed, GENERATIONS).test {
            rows.push(format!("{}\t{seed}\t{seed}\t{cave}", rows.len() - 1));
        }
    }
    assert!(table.lines().eq(rows.iter().map(String::as_str)));

    let others: Vec<u32> = (200_000_001..=200_000_144).collect();
    let study = Study::new("twoScreens");
    run_study(study, &SEEDS, &others, "confirmatory, new seeds");
}

#[test]
#[ignore = "code and timing check on two known seeds"]
fn trial() {
    let evidence = "code check on known seeds, never evidence";
    let (seeds, others) = (&KNOWN_SEEDS[..2], &KNOWN_SEEDS[2..3]);
    run_study(Study::new("twoScreensTrial"), seeds, others, evidence);
}

// Only a build from the same platform and toolchain can match every digit.
#[test]
#[ignore = "one single-room seed, needs the sealed log"]
fn single_room_rows_match_the_sealed_log() {
    let path = std::env::var("SEALED_LOG").expect("SEALED_LOG names attribution's original log");
    let log = std::fs::read_to_string(path).unwrap();
    let seed = format!("\"seed\":{},", KNOWN_SEEDS[0]);
    let own = |line: &&str| line.starts_with('{') && line.contains(&seed);
    let sealed: Vec<String> = log.lines().filter(own).map(String::from).collect();
    assert_eq!(sealed.len(), 67);
    let mut study = Study {
        name: "original",
        version: "2.0",
        scrolling: false,
        rows: 0,
        sealed: Some(sealed.into_iter()),
    };
    let exam = exam_of(&study, &KNOWN_SEEDS);
    for champion in train_seed(&mut study, KNOWN_SEEDS[0], true) {
        examine(&mut study, champion, &exam);
    }
    assert_eq!(study.rows, 67);
}

// The same checks at the smallest population. `train` holds the assertions.
#[test]
fn matched_runs_follow_the_game_and_differ_only_by_the_setting() {
    let (seed, mut study) = (42, Study::new("controls")); // In no study.
    let reference = train(&mut study, &REFERENCE, seed, 16, 2, None);
    let mut game = Session::new(&config(&study, &REFERENCE, seed, 16), seed).unwrap();
    for _ in 0..2 {
        game.advance(16);
    }
    assert!(game.checkpoint() == reference.session.checkpoint());
    for condition in [&REWARD, &STYLE, &RANDOM, &LABEL] {
        train(&mut study, condition, seed, 16, 2, Some(&reference));
    }
}

#[test]
fn a_built_layout_depends_on_the_cave_the_route_and_the_style() {
    let study = Study::new("controls");
    let built = |seed, cave, style| built(&study.route(seed).unwrap(), cave, style);
    let layouts = [
        built(1, 7, "chamber"),
        built(2, 7, "chamber"),
        built(1, 8, "chamber"),
        built(1, 7, "gentle"),
    ];
    assert_eq!(BTreeSet::from(layouts).len(), layouts.len());
    assert_eq!(built(1, 7, "chamber"), layouts[0]);
}

// `study` trusts built layouts before anyone flies. Check them against real
// tapes from every cave domain of two known seeds, value for value.
#[test]
fn built_layouts_match_the_tapes_of_real_flights() {
    let study = Study::new("controls");
    let network = Pilot::fresh(&mut Random::new(42)).network();
    for &seed in &KNOWN_SEEDS[..2] {
        let route = study.route(seed).unwrap();
        let caves = Caves::new(seed, GENERATIONS);
        let (training, validation) = (caves.training[0][0], caves.validation[0][0]);
        for cave in [training, validation, caves.replay, caves.test[0]] {
            for style in [REFERENCE.style, STYLE.style] {
                let trial = fly(&network, cave, Some(&route), style, Recording::Comparison);
                let mut tape = trial.tape.unwrap();
                let launch = tape["frames"][0]["x"].clone();
                assert_eq!(layout(&tape, &launch), built(&route, cave, style));
                let (course, start) = route.geometry(cave, style);
                assert_eq!(launch, json!(start));
                tape.as_object_mut().unwrap().remove("frames");
                assert_eq!(tape, course);
            }
        }
    }
}

#[test]
fn two_opposing_seeds_pass_and_three_do_not() {
    let p = |opposing: usize| {
        let mut differences = [1.0; SEEDS.len()];
        differences[..opposing].fill(-1.0);
        sign_flip(&differences)
    };
    assert_eq!(p(2), 2.0 * f64::from(1 + 16 + 120) / 65_536.0);
    assert!(p(2) <= ALPHA && p(3) > ALPHA);
}
