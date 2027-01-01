//! Native practice audit of generator v3 rooms. The recorded results come from
//! motion v2, rewards v2 and neural layout 1, when Pip turned on two boosters.
//! A run now flies four jets under the current rules, so never compare its
//! numbers with those. Use the exact test names under Verification in
//! engine/experiment/README.md to run the historical audits separately from
//! the feedforward study.

mod feedforward;
mod memory;

use super::*;
use crate::{evolution::COURSES, score::Outcomes, Score, Session, Terms};
use dd_neural::{HIDDEN, PARAM_COUNT};
use serde::Serialize;

type Point = [f32; 2];
const POPULATION: usize = 256;
const GENERATIONS: usize = 10;
const CHAMBER_SEEDS: [u32; 8] = [1031, 2027, 3041, 4051, 5077, 6089, 7001, 8123];

fn fresh(seed: u32, style: &str, visible: usize) -> Session {
    let config = json!({"population": POPULATION, "generations": GENERATIONS,
        "visible": visible, "preset": "balanced", "style": style});
    Session::new(&config.to_string(), seed).unwrap()
}

// Test the centre at the curtain by weighting both endpoint heights by
// horizontal distance. No use of the game's target, progress or gate flags.
fn crosses([x0, y0]: Point, pip: &Pip, x: f32, window: Option<Point>) -> bool {
    if !(x0 < x && x <= pip.x) {
        return false;
    }
    window.is_none_or(|[low, high]| {
        let a = f64::from(pip.x) - f64::from(x);
        let b = f64::from(x) - f64::from(x0);
        let y = a * f64::from(y0) + b * f64::from(pip.y);
        f64::from(low) * (a + b) <= y && y <= f64::from(high) * (a + b)
    })
}

#[derive(Default)]
struct Flight {
    trial: Trial,
    first: Jets,
    end: Point,
    max_displacement: f32,
    left_floor: bool,
    longest_contact: u32,
    longest_slide: [u32; 2],
    surface_gain: f32,
}

fn fly(cave: &Cave, mut decide: impl FnMut(&Pip, bool, Jets) -> Jets) -> Flight {
    let mut flight = Flight::default();
    let mut pip = Pip::new(cave);
    let mut chosen = Jets::default();
    let mut checkpoint = false;
    let mut contact = [0; 4];
    let mut slide = [0; 2];
    let mut furthest = cave.start;
    for tick in 1..=TIMEOUT_TICKS {
        if (tick - 1) % DECISION_TICKS == 0 {
            chosen = decide(&pip, checkpoint, chosen);
            if tick == 1 {
                flight.first = chosen;
            }
        }
        let from = [pip.x, pip.y];
        pip.step(cave, chosen);
        let valid = pip.hp > 0 && tick < TIMEOUT_TICKS;
        checkpoint |= valid && crosses(from, &pip, cave.gate, cave.gate_window);
        let finish = valid && checkpoint && crosses(from, &pip, cave.finish, cave.finish_window);
        flight.trial.advance(cave, tick, from, &pip);
        assert_eq!(
            (flight.trial.checkpoint, flight.trial.finished),
            (checkpoint, finish)
        );

        flight.max_displacement = flight.max_displacement.max((pip.x - cave.start).abs());
        flight.left_floor |= !pip.touching[2];
        // Ignore initial support until lift-off or one radius of travel.
        if flight.left_floor || flight.max_displacement >= RADIUS {
            for (n, touch) in contact.iter_mut().zip(pip.touching) {
                *n = if touch { *n + 1 } else { 0 };
                flight.longest_contact = flight.longest_contact.max(*n);
            }
        }
        // Slides require continuous rightward motion. Count new distance on
        // either surface only once, regardless of reversals or missed gates.
        for (i, &touch) in pip.touching[2..].iter().enumerate() {
            slide[i] = if touch && pip.x > from[0] {
                slide[i] + 1
            } else {
                0
            };
            flight.longest_slide[i] = flight.longest_slide[i].max(slide[i]);
        }
        let next = furthest.max(pip.x.min(cave.finish));
        if pip.touching[2] || pip.touching[3] {
            flight.surface_gain += next - furthest;
        }
        furthest = next;
        if finish || pip.hp == 0 {
            break;
        }
    }
    flight.end = [pip.x, pip.y];
    flight.surface_gain /= cave.finish - cave.start;
    flight
}

fn pilot(cave: &Cave, net: &Network, zero_readings: bool) -> Flight {
    let mut memory = State::default();
    fly(cave, |p, gate, prev| {
        let inputs = if zero_readings {
            [0.0; INPUTS]
        } else {
            p.inputs(cave, gate, prev)
        };
        net.step(&inputs, &mut memory)
    })
}

// Long = at least one continuous second on the same boundary. Separate
// contact (stationary included) from slides, and all trials from finishes.
#[derive(Default, Serialize)]
struct Counts {
    checkpoints: usize,
    crashes: usize,
    max_displacement: f32,
    harder_left_trials: usize,
    contact_trials: usize,
    long_contact_trials: usize,
    long_slide_trials: usize,
    finishes: usize,
    harder_left_finishes: usize,
    never_left_floor: usize,
    no_contact_en_route: usize,
    long_contact_finishes: usize,
    long_floor: usize,
    long_roof: usize,
    long_either: usize,
    majority_surface: usize,
    #[serde(skip)]
    outcomes: Outcomes,
}

impl Counts {
    fn add(&mut self, flight: Flight) {
        let [_, _, left, right] = flight.first;
        let left = left > right;
        let contact = flight.longest_contact >= TICKS_PER_SECOND;
        let [floor, roof] = flight.longest_slide.map(|t| t >= TICKS_PER_SECOND);
        self.checkpoints += usize::from(flight.trial.checkpoint);
        self.crashes += usize::from(flight.trial.hp == 0);
        self.max_displacement = self.max_displacement.max(flight.max_displacement);
        self.harder_left_trials += usize::from(left);
        self.contact_trials += usize::from(flight.longest_contact > 0);
        self.long_contact_trials += usize::from(contact);
        self.long_slide_trials += usize::from(floor || roof);
        if flight.trial.finished {
            self.finishes += 1;
            self.harder_left_finishes += usize::from(left);
            self.never_left_floor += usize::from(!flight.left_floor);
            self.no_contact_en_route += usize::from(flight.longest_contact == 0);
            self.long_contact_finishes += usize::from(contact);
            self.long_floor += usize::from(floor);
            self.long_roof += usize::from(roof);
            self.long_either += usize::from(floor || roof);
            self.majority_surface += usize::from(flight.surface_gain >= 0.5);
        }
        self.outcomes.add(flight.trial);
    }
}

#[derive(Default, Serialize)]
struct Population {
    #[serde(flatten)]
    counts: Counts,
    by_cave: [usize; COURSES],
    pilots_by_finishes: [usize; COURSES + 1],
    also_finished_live: usize,
}

#[test]
#[ignore = "local generation-one diagnostic"]
fn generation_one() {
    // All weights and biases zero give constant choices regardless of readings.
    let zero = Network::from_slice(&[0.0; PARAM_COUNT]).unwrap();
    let equal = zero.step(&[0.0; INPUTS], &mut State::default());
    assert_eq!(equal, [0.5; OUTPUTS]);
    for style in ["starter", "chamber", "random"] {
        for seed in [347, 481, 917] {
            let mut session = fresh(seed, style, 12);
            let seeds = session.caves.training[0];
            let room = |id| match style {
                "random" => Cave::planned(id, None),
                _ => Cave::new(id, style),
            };
            let source = session.caves.replay;
            assert!(!seeds.contains(&source));
            let donor = room(source);
            let names = [
                "live",
                "off",
                "zero_weights",
                "hold_first",
                "replay",
                "zero_readings",
            ];
            let mut rows = names.map(|_| Population::default());
            let mut wins = names.map(|_| 0usize);
            let mut tape = Vec::new();
            let mut extended_wins = 0;
            let mut trials = 0;
            let report = session.advance_recorded(POPULATION as u32, |net, id, style, record| {
                let actual = trial_planned(net, id, style, record, None);
                let Some(i) = seeds.iter().position(|&s| s == id) else {
                    return actual; // Exclude the champion comparison and its eight tests.
                };
                assert_eq!(i, trials % COURSES);
                trials += 1;
                // One unscored recording per pilot. No target readings during replay.
                if i == 0 {
                    tape.clear();
                    let mut state = State::default();
                    fly(&donor, |p, gate, prev| {
                        let chosen = net.step(&p.inputs(&donor, gate, prev), &mut state);
                        tape.push(chosen);
                        chosen
                    });
                }
                let cave = room(id);
                let live = pilot(&cave, net, false);
                assert_eq!(live.trial, actual, "{style} {seed} trial {trials}");
                let first = live.first;
                let mut recorded = tape.iter();
                let mut extended = false;
                let replay = fly(&cave, |_, _, _| {
                    *recorded.next().unwrap_or_else(|| {
                        extended = true;
                        tape.last().unwrap()
                    })
                });
                extended_wins += usize::from(extended && replay.trial.finished);
                let flights = [
                    live,
                    fly(&cave, |_, _, _| Jets::default()),
                    fly(&cave, |_, _, _| equal),
                    fly(&cave, |_, _, _| first),
                    replay,
                    pilot(&cave, net, true),
                ];
                for (j, flight) in flights.into_iter().enumerate() {
                    let won = flight.trial.finished;
                    wins[j] += usize::from(won);
                    rows[j].by_cave[i] += usize::from(won);
                    rows[j].also_finished_live += usize::from(won && actual.finished);
                    rows[j].counts.add(flight);
                    if i + 1 == COURSES {
                        rows[j].pilots_by_finishes[wins[j]] += 1;
                        wins[j] = 0;
                    }
                }
                actual
            });
            assert_eq!(trials, POPULATION * COURSES);
            let summary = &serde_json::from_str::<Value>(&report).unwrap()["summary"];
            let counted = rows[0].counts.finishes as f64 / trials as f64;
            assert!((summary["completion"].as_f64().unwrap() - counted).abs() < 1e-12);
            println!(
                "{}",
                json!({"style":style, "seed":seed, "training":seeds,
                "source":source, "replay_extended_wins":extended_wins, "summary":summary})
            );
            for (name, mut row) in names.into_iter().zip(rows) {
                assert_eq!(row.pilots_by_finishes.iter().sum::<usize>(), POPULATION);
                let stats = std::mem::take(&mut row.counts.outcomes).stats();
                println!(
                    "{}",
                    json!({"style":style, "seed":seed, "arm":name,
                    "counts":row, "stats":stats})
                );
            }
        }
    }
}

// Finite grid search over the up and right jets, with down and left off. An
// opposite jet would only weaken a constant push. Both axes span [0,1] with
// finer steps near 0.5. Every pair gets the same 30 training trials. Ties keep
// first slot.
fn search_grid(training: &[[u32; COURSES]], weights: Terms) -> (Jets, f64) {
    let level = |index: usize| {
        let u = (2.0 * index as f32 - 15.0) / 15.0;
        0.5 + 0.5 * u * u.abs()
    };
    assert_eq!(training.len(), GENERATIONS);
    assert_eq!(POPULATION, 16 * 16);
    let mut best = (Jets::default(), f64::NEG_INFINITY);
    for slot in 0..POPULATION {
        let fixed = [level(slot / 16), 0.0, 0.0, level(slot % 16)];
        let mut total = 0.0;
        for &batch in training {
            let trials = batch.map(|id| fly(&Cave::new(id, "chamber"), |_, _, _| fixed).trial);
            total += Score::new(&trials, weights, None).total;
        }
        let mean = total / training.len() as f64;
        if mean > best.1 {
            best = (fixed, mean);
        }
    }
    best
}

#[test]
#[ignore = "eight native chamber populations, 7680 training trials per search"]
fn paired_chamber() {
    for seed in CHAMBER_SEEDS {
        let mut session = fresh(seed, "chamber", 0);
        let (fixed, score) = search_grid(&session.caves.training, session.config.weights);
        // Use the real selection loop. The engine's separate validation and
        // comparison flights have no influence on either search.
        let mut report = String::new();
        for _ in 0..GENERATIONS {
            report = session.advance(POPULATION as u32);
        }
        assert_eq!(session.generation, GENERATIONS);
        let comparison = &serde_json::from_str::<Value>(&report).unwrap()["comparison"];
        let early = session.archive.champions[0].1.network();
        let latest = session.parents[0].network();
        let tests = session.caves.test;
        assert!(tests
            .iter()
            .all(|id| !session.caves.training.as_flattened().contains(id)));
        println!(
            "{}",
            json!({"study":"paired_chamber", "seed":seed, "training":session.caves.training,
            "test":tests, "fixed_choices":fixed, "fixed_training_mean":score})
        );

        let names = [
            "early",
            "latest",
            "fixed_grid",
            "early_zero_readings",
            "latest_zero_readings",
        ];
        let mut rows = names.map(|_| Counts::default());
        let mut raw = names.map(|_| Vec::new());
        for id in tests {
            let cave = Cave::new(id, "chamber");
            let flights = [
                pilot(&cave, &early, false),
                pilot(&cave, &latest, false),
                fly(&cave, |_, _, _| fixed),
                pilot(&cave, &early, true),
                pilot(&cave, &latest, true),
            ];
            for (j, flight) in flights.into_iter().enumerate() {
                let t = &flight.trial;
                raw[j].push(
                    json!({"cave":id, "checkpoint":t.checkpoint, "finished":t.finished,
                    "progress":t.progress, "hp":t.hp, "ms":t.ms, "end":flight.end,
                    "longest_contact_ticks":flight.longest_contact,
                    "longest_slide_ticks":flight.longest_slide,
                    "surface_gain":flight.surface_gain}),
                );
                rows[j].add(flight);
            }
        }
        for (j, key) in ["earlyStats", "latestStats"].into_iter().enumerate() {
            let fraction = rows[j].finishes as f64 / tests.len() as f64;
            assert_eq!(comparison[key]["completion"].as_f64().unwrap(), fraction);
        }
        for ((arm, mut row), runs) in names.into_iter().zip(rows).zip(raw) {
            let stats = std::mem::take(&mut row.outcomes).stats();
            println!(
                "{}",
                json!({"study":"paired_chamber", "seed":seed, "arm":arm,
                "counts":row, "stats":stats, "runs":runs})
            );
        }
    }
}
