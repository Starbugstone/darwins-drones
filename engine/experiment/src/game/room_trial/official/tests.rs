//! Practice caves and made-up brains only.

use super::*;
use crate::evolution::{Pilot, Random};
use crate::game::fixtures::{finish_weights, impact_weights};
use crate::game::rooms::Gate;
use crate::game::{play_level, Pip, Recording, Trial, OUTPUTS};
use crate::Session;
use serde_json::{json, Value};

fn bytes(weights: &[f32]) -> Vec<u8> {
    weights.iter().flat_map(|w| w.to_le_bytes()).collect()
}

fn read(level: &Level) -> OfficialCave {
    OfficialCave::read(&level.write()).unwrap()
}

/// Straight ahead through one gate to the finish. With a block, only the lower part stays open after the gate.
fn corridor(block: bool) -> Level {
    let mut outline = vec![[0.0, 4.0], [80.0, 4.0], [80.0, 14.0]];
    if block {
        outline.extend([[57.0, 14.0], [57.0, 8.0], [55.0, 8.0], [55.0, 14.0]]);
    }
    outline.push([0.0, 14.0]);
    let room = |kind: &str, x: [f32; 2], gate: usize| {
        let spec =
            json!({"kind":kind,"difficulty":"easy","hazard":"none","mover":"none","stamp":1});
        json!({"spec":spec,"x":x,"y":[4, 14],"gates":{"start":gate,"end":gate + 1}})
    };
    let gate = |x: f32, room: usize| {
        let span = [[x, 4.0], [x, 14.0]];
        json!({"a":span[0],"b":span[1],"span":span,"dir":[1, 0],"s":x - 5.0,"room":room,"turn":false})
    };
    let file = json!({
        "version":1, "size":[80, 18], "start":[5, 5.25], "ticks":2160, "rings":[outline],
        "rooms":[room("hall", [14.0, 40.0], 0), room("passage", [40.0, 72.0], 1)],
        "gates":[gate(40.0, 0), gate(72.0, 1)], "movers":[], "hazards":[]
    });
    Level::read(file.to_string().as_bytes()).unwrap()
}

/// Stop after 8 seconds. Otherwise, bots that only hover take most of the time of these tests.
fn brief(level: Level) -> Level {
    Level {
        gate_ticks: Vec::new(),
        time_ticks: 960,
        pace_ticks: 960,
        ..level
    }
}

/// By hand, drawn for practice, and as long as a challenge may be. The last one has twelve obstacles that move.
fn caves() -> Vec<Level> {
    let plan = json!({"version":5,"seed":2,"rooms":2});
    let plan = crate::game::PlanRoute::read_rooms(plan).unwrap();
    vec![
        corridor(false),
        corridor(true),
        brief(Level::build("random", &plan, 1)),
        brief(Level::twelve_rooms(1, true)),
    ]
}

/// Full power to the right and a little up, so she hits the roof shortly before the gate and still gets through.
fn along_the_roof() -> Vec<f32> {
    let mut weights = vec![0.0; PARAM_COUNT];
    let jets = [100.0, 0.58];
    weights[PARAM_COUNT - OUTPUTS..].copy_from_slice(&jets);
    weights
}

/// One that heads for the gates, one that hits walls, one that does nothing, one by chance, and one that is hurt early.
fn brains() -> [Vec<f32>; 5] {
    [
        finish_weights().to_vec(),
        impact_weights().to_vec(),
        vec![0.0; PARAM_COUNT],
        Pilot::fresh(&mut Random::new(7)).weights,
        along_the_roof(),
    ]
}

#[test]
fn a_cave_from_a_file_gives_the_flight_of_the_original() {
    let mut seen = std::collections::BTreeSet::new();
    let mut hurt_at_a_gate = false;
    for level in caves() {
        let cave = read(&level);
        for weights in brains() {
            let network = Network::from_slice(&weights).unwrap();
            let mut events = Vec::new();
            let mut trial = play_level(&network, &level, Recording::LeadComparison(&mut events));
            let tape = trial.tape.take().unwrap();
            let flight = cave.fly(&bytes(&weights)).unwrap();

            let summary: Value = serde_json::from_str(&flight.summary).unwrap();
            let outcome = match trial {
                Trial { finished: true, .. } => "finished",
                Trial { hp: 0, .. } => "destroyed",
                _ => "timeout",
            };
            assert_eq!(summary["outcome"], outcome);
            assert_eq!(summary["hp"], trial.hp);
            // Anything else could tell a player where a wall is.
            let mut keys: Vec<_> = summary.as_object().unwrap().keys().collect();
            keys.sort();
            let end = if trial.finished {
                ["ms", "outcome"]
            } else {
                ["outcome", "reached"]
            };
            assert_eq!(keys, [["gates", "hp"], end].concat());
            if trial.finished {
                assert_eq!(summary["ms"], trial.ms);
            }

            // The recording has every frame, also after a hit or at the very end.
            let frames = tape["frames"].as_array().unwrap();
            let (head, poses) = flight.recording.split_at(9);
            assert_eq!(head, [b"PIPF\x01", &trial.ms.to_le_bytes()[..]].concat());
            assert_eq!(poses.len(), 17 * frames.len());
            for (i, (pose, frame)) in poses.chunks(17).zip(frames).enumerate() {
                for (part, name) in pose.chunks(4).zip(["x", "y", "a"]) {
                    let value = f32::from_le_bytes(part.try_into().unwrap());
                    assert_eq!(json!(value), frame[name]);
                }
                assert_eq!(frame["hp"], pose[12]);
                for (jet, power) in pose[13..].iter().zip(frame["jets"].as_array().unwrap()) {
                    assert_eq!(f64::from(*jet), (power.as_f64().unwrap() * 100.0).round());
                }
                let last = i + 1 == frames.len();
                let time = (i as f64 * 1000.0 / 15.0).round();
                assert_eq!(frame["t"], if last { trial.ms } else { time as u32 });
            }

            // The time at each gate, and the health that was left there.
            let events: Vec<Value> = serde_json::from_value(json!(events)).unwrap();
            let mut hp = json!(100);
            let mut gates = Vec::new();
            for event in &events {
                match event["kind"].as_str().unwrap() {
                    "impact" => hp = event["hp"].clone(),
                    "checkpoint" => gates.push(json!([event["t"], hp])),
                    _ => {}
                }
            }
            assert_eq!(summary["gates"], json!(gates));
            assert_eq!(gates.len(), trial.gates.unwrap().passed);
            seen.insert((outcome, gates.len().min(2)));
            hurt_at_a_gate |= gates.iter().any(|gate| gate[1] != 100);
        }
    }
    // Otherwise this would have compared less than it says.
    assert!(hurt_at_a_gate, "nobody lost health before a gate");
    for flown in [
        ("finished", 1),
        ("destroyed", 0),
        ("destroyed", 1),
        ("timeout", 0),
    ] {
        assert!(
            seen.contains(&flown),
            "no flight was {flown:?}, only {seen:?}"
        );
    }
}

/// The ranking of two failed flights depends on this number.
#[test]
fn a_failed_flight_reaches_the_furthest_point_on_its_way_to_the_next_gate() {
    let mut turned_back = 0;
    for level in [
        corridor(true),
        brief(Level::twelve_rooms(1, true)),
        brief(Level::twelve_rooms(2, true)),
    ] {
        for weights in brains()
            .into_iter()
            .chain((1..=16).map(|seed| Pilot::fresh(&mut Random::new(seed)).weights))
        {
            let network = Network::from_slice(&weights).unwrap();
            // The best place so far, from Pip's own position on every tick that she survived.
            let (mut passed, mut best, mut last) = (0, 0.0_f32, 0.0);
            let trial = fly(
                &network,
                &level,
                None,
                |_| {},
                |trial, leg, pip| {
                    if leg.passed > passed {
                        (passed, best) = (leg.passed, level.gates[leg.passed - 1].s);
                    }
                    if trial.hp > 0 && trial.ms < level.time_ticks * 1000 / 120 {
                        last = leg.project(&level, [pip.x, pip.y]);
                        best = best.max(last);
                    }
                },
                |_, _, _, _, _, _| {},
            );
            let flight = read(&level).fly(&bytes(&weights)).unwrap();
            let summary: Value = serde_json::from_str(&flight.summary).unwrap();
            if !trial.finished {
                assert_eq!(summary["reached"], (f64::from(best) * 10_000.0).round());
                turned_back += u32::from(last < best);
            }
        }
    }
    assert!(turned_back > 1, "only {turned_back} turned back");
}

#[test]
fn flying_past_a_gate_gains_nothing_and_turning_back_loses_nothing() {
    let level = Level::twelve_rooms(1, false);
    let mut trial = Trial::default();
    let mut leg = Leg::at(&level, 0);
    let gate = &level.gates[0];
    let mut from = level.start;
    let mut visit = |leg: &mut Leg, point: [f32; 2]| {
        leg.advance(&level, &mut trial, 1, from, &Pip::at(point), false);
        from = point;
        (leg.passed, leg.peak)
    };
    let door = gate.span.map(|p| p[1]);
    let short = [gate.a[0] - 3.0, door[0] + 1.0];
    let (_, before) = visit(&mut leg, short);
    assert!(before > 0.0 && before < gate.s);
    assert_eq!(visit(&mut leg, level.start), (0, before));
    // Below the opening, so she has missed it. Then far beyond it.
    assert_eq!(
        visit(&mut leg, [gate.a[0] + 1.0, door[0] - 1.0]),
        (0, gate.s)
    );
    assert_eq!(
        visit(&mut leg, [level.gates[3].a[0], level.gates[3].a[1]]),
        (0, gate.s)
    );
    assert_eq!(visit(&mut leg, level.start), (0, gate.s));
    // Through it on the second try, from where she turned back.
    let middle = (door[0] + door[1]) * 0.5;
    visit(&mut leg, [gate.a[0] - 0.05, middle]);
    let (passed, peak) = visit(&mut leg, [gate.a[0] + 0.05, middle]);
    assert_eq!(passed, 1);
    assert!(peak >= gate.s && peak < gate.s + 1.0);
    assert_eq!(visit(&mut leg, [gate.a[0] - 0.05, middle]).0, 1);
    assert_eq!(trial.backtracked, 0);
}

#[test]
fn only_a_whole_and_finite_brain_flies() {
    let cave = read(&brief(Level::twelve_rooms(2, true)));
    let good = bytes(&[LARGEST_WEIGHT; PARAM_COUNT]);
    assert_eq!(good.len(), 26_456);
    assert!(cave.fly(&good).is_ok());
    let last = |weight: f32| [&good[..good.len() - 4], &weight.to_le_bytes()].concat();
    let bad = [
        vec![],
        good[1..].to_vec(),
        good[4..].to_vec(),
        [&good[..], &[0]].concat(),
        [&good[..], &[0; 4]].concat(),
        last(f32::NAN),
        last(f32::NEG_INFINITY),
        last(1.1e18),
    ];
    for brain in bad {
        assert_eq!(cave.fly(&brain).err().unwrap(), "not a brain that can fly");
    }
}

#[test]
fn a_leg_without_a_length_is_refused() {
    let mut level = Level::twelve_rooms(1, false);
    assert!(OfficialCave::read(&level.write()).is_ok());
    // The finish straight behind the last gate before it, so nobody could tell how far she got.
    let last = level.gates.len() - 1;
    let room = level.gates[last].room;
    level.gates[last - 1] = Gate {
        s: level.gates[last].s - 1.0,
        room: level.gates[last - 1].room,
        ..level.gates[last]
    };
    assert_ne!(level.gates[last - 1].room, room);
    assert_eq!(
        OfficialCave::read(&level.write()).err().unwrap(),
        "gates without a distance between them"
    );
}

/// Bots of any training meet in one race. So the rewards and cards of a save may not reach the official flight.
#[test]
fn an_official_flight_is_the_same_whatever_the_bot_was_trained_with() {
    let cave = read(&Level::twelve_rooms(1, true));
    let trainings = [
        json!({}),
        json!({"weights":{"finish":0, "health":3, "time":10}}),
        json!({"extras":{"near":1}}),
        json!({"extras":{"jumpy":3, "up":-3, "height":2}, "weights":{"time":0}}),
    ];
    let mut runs = trainings.map(|training| {
        let mut config =
            json!({"population":16, "generations":2, "style":"starter", "preset":"balanced"});
        let training = training.as_object().unwrap().clone();
        config.as_object_mut().unwrap().extend(training);
        let mut run = Session::new(&config.to_string(), 5).unwrap();
        run.advance(16);
        run
    });
    let [first, others @ ..] = &mut runs;
    // The same pilot in each save, because other rewards can also choose another champion.
    for run in others.iter_mut() {
        run.parents[0] = first.parents[0].clone();
    }
    let saves = runs.map(|run| run.checkpoint().unwrap());
    let [flight, others @ ..] = saves
        .each_ref()
        .map(|save| cave.fly(&Session::champion_brain(save).unwrap()).unwrap());
    for (save, other) in saves[1..].iter().zip(&others) {
        assert!(*save != saves[0]);
        assert_eq!(other.summary, flight.summary);
        assert!(other.recording == flight.recording);
    }
}
