//! Practice caves only, from a fixed seed that no session draws.

use super::*;
use crate::game::fixtures::{impact_pilot, timeout_pilot};
use crate::game::rooms::{MAX_GATES, MAX_TICKS};
use crate::game::{PlanRoute, Sampling};
use crate::score::{Score, Terms};
use crate::Session;

mod autopilot;
mod habits;
mod progress;

const PRACTICE: u32 = 0x5000_002a;

fn custom(kinds: &[&str]) -> Value {
    let plan: Vec<_> = kinds
        .iter()
        .enumerate()
        .map(|(i, kind)| {
            json!({
                "kind":kind,"difficulty":"medium","hazard":"none","mover":"none","stamp":i+1
            })
        })
        .collect();
    json!({"version":5,"seed":42,"rooms":kinds.len(),"plan":plan})
}

fn draw(kinds: &[&str]) -> Level {
    let plan = PlanRoute::read_rooms(custom(kinds)).unwrap();
    Level::build("custom", &plan, PRACTICE)
}

#[test]
fn choices_must_be_named_strings() {
    for (field, name) in [
        ("kind", "hall"),
        ("difficulty", "medium"),
        ("hazard", "none"),
        ("mover", "none"),
    ] {
        let mut route = custom(&["hall", "shaft-down"]);
        route["plan"][0][field] = json!({ (name): null });
        assert!(crate::preview_rooms(&route.to_string(), PRACTICE).is_err());
        let config = json!({"generations":1,"style":"custom","route":route,"preset":"speed"});
        assert!(Session::new(&config.to_string(), 9).is_err());
    }
}

#[test]
fn directed_crossings_use_the_intersection_and_both_inclusive_edges() {
    let mut gate = draw(&["shaft-up", "hook-down"]).gates[0];
    for axis in 0..=1 {
        let across = 1 - axis;
        for sign in [1.0, -1.0] {
            gate.dir = [0.0; 2];
            gate.dir[axis] = sign;
            gate.a = [490.0; 2];
            gate.b = gate.a;
            gate.b[across] += 4.0 * sign;
            for (edge, outward) in [(gate.a, -sign), (gate.b, sign)] {
                let mut from = edge;
                let mut to = edge;
                from[axis] -= sign * 0.25;
                to[axis] += sign * 0.25;
                assert!(gate.crossed(from, edge));
                assert!(!gate.crossed(edge, to));
                assert!(!gate.crossed(to, from));
                from[across] += outward * 0.125;
                to[across] -= outward * 0.125;
                assert!(gate.crossed(from, to));
                from[across] += outward / 32768.0;
                assert!(!gate.crossed(from, to));
            }
        }
    }
}

fn side(gate: &Gate, along: f32) -> [f32; 2] {
    let centre = gate.centre();
    std::array::from_fn(|i| centre[i] + gate.dir[i] * along)
}

#[test]
fn every_turn_is_required_once_and_only_a_living_early_crossing_can_finish() {
    let level = draw(&[
        "hook-up",
        "hook-down",
        "hook-up",
        "hook-down",
        "hook-up",
        "hook-down",
    ]);
    assert_eq!(level.gates.len(), MAX_GATES);
    let finish = level.gates.last().unwrap();
    let mut trial = Trial::default();
    let mut leg = Leg::at(&level, 0);
    // A finish crossing cannot stand in for the intervening gates.
    let mut pip = Pip::at(side(finish, 0.25));
    leg.advance(&level, &mut trial, 1, side(finish, -0.25), &pip, false);
    assert_eq!(leg.passed, 0);
    assert!(!trial.finished);

    let mut events = Vec::new();
    let mut lead = events::Lead::new(&mut events);
    for (i, gate) in level.gates.iter().enumerate() {
        let tick = 2 + i as u32 * 2;
        let from = side(gate, -0.25);
        pip = Pip::at(side(gate, 0.25));
        if i + 1 == MAX_GATES {
            for (time, hp) in [(tick, 0), (level.time_ticks, 1)] {
                pip.hp = hp;
                let mut blocked = Trial::default();
                leg.advance(&level, &mut blocked, time, from, &pip, false);
                assert!(!blocked.finished);
                assert_eq!(blocked.progress, 0.0);
            }
            pip.hp = 1;
        }
        let old = trial.progress;
        leg.advance(&level, &mut trial, tick, from, &pip, false);
        lead.observe(&trial, leg.passed, &pip);
        assert!(trial.progress >= old && trial.progress >= gate.s / finish.s);
        assert_eq!(trial.checkpoint, i + 2 >= MAX_GATES);
        assert_eq!(trial.finished, i + 1 == MAX_GATES);
        if !trial.finished {
            leg.advance(&level, &mut trial, tick + 1, from, &pip, false);
            assert_eq!(leg.passed, i + 1);
            assert!(trial.progress < 1.0);
        }
    }
    lead.end(&trial);
    assert_eq!(trial.progress, 1.0);
    let events = json!(events);
    let count = |kind: &str| {
        events
            .as_array()
            .unwrap()
            .iter()
            .filter(|e| e["kind"] == kind)
            .count()
    };
    assert_eq!(count("checkpoint"), 17);
    assert_eq!(count("progress"), 10);
    assert_eq!(count("impact"), 1);
    assert_eq!(count("finish"), 1);
}

#[test]
fn approach_progress_stays_on_the_active_leg_and_keeps_its_best_value() {
    let level = draw(&["hook-up", "hook-down"]);
    let mut trial = Trial::default();
    let mut leg = Leg::at(&level, 0);
    let first = &level.gates[0];
    for point in &level.route {
        let s = leg.project(&level, [point.x, point.y]);
        assert!((0.0..=first.s).contains(&s));
    }
    // Before the first crossing no contact, ride or miss can award a gate.
    let from = side(first, -0.75);
    let mut pip = Pip::at(side(first, -0.5));
    pip.touching[2] = true;
    leg.advance(&level, &mut trial, 1, from, &pip, false);
    pip.touching[2] = false;
    leg.advance(&level, &mut trial, 2, from, &pip, true);
    assert_eq!(trial.progress, 0.0);
    leg.advance(&level, &mut trial, 3, from, &pip, false);
    // Releasing at the same position does not repay the slide or ride.
    assert_eq!(trial.progress, 0.0);
    let closer = Pip::at(side(first, -0.25));
    leg.advance(&level, &mut trial, 4, side(first, -0.5), &closer, false);
    let best = trial.progress;
    assert!(best > 0.0 && best < first.s / level.gates.last().unwrap().s);
    let back = Pip::at(level.start);
    leg.advance(&level, &mut trial, 5, from, &back, false);
    assert_eq!(trial.progress, best);
    let mut beyond = side(first, 0.5);
    let across = usize::from(first.dir[0] != 0.0);
    beyond[across] = first.a[across].max(first.b[across]) + 0.25;
    let mut miss = beyond;
    let axis = 1 - across;
    miss[axis] -= first.dir[axis];
    leg.advance(&level, &mut trial, 6, miss, &Pip::at(beyond), false);
    assert_eq!((leg.passed, trial.progress), (0, best));
}

#[test]
fn one_checkpoint_is_worth_the_same_in_a_hall_or_a_course_with_seventeen_gates() {
    let trial = |passed, total| Trial {
        gates: Some(Gates { passed, total }),
        ..Trial::default()
    };
    for trials in [
        [trial(1, 1), trial(0, 17), trial(0, 3)],
        [trial(0, 1), trial(1, 17), trial(0, 3)],
        [trial(0, 1), trial(0, 17), trial(1, 3)],
    ] {
        let score = json!(Score::new(&trials, Terms::default(), None));
        assert_eq!(score["terms"]["checkpoint"], 200.0 * (1.0 / 21.0));
    }
}

#[test]
fn every_kind_of_recording_observes_the_same_flight() {
    let mut route = custom(&[
        "hall",
        "shaft-up",
        "hook-down",
        "cavern",
        "zigzag",
        "passage",
    ]);
    for room in route["plan"].as_array_mut().unwrap() {
        room["mover"] = json!("random");
    }
    let plan = PlanRoute::read_rooms(route).unwrap();
    let level = Level::build("custom", &plan, PRACTICE);
    assert!(!level.movers.is_empty());
    assert!(level.time_ticks <= MAX_TICKS);
    for network in [timeout_pilot(), impact_pilot()] {
        let hidden = play_level(&network, &level, Recording::None);
        let mut events = Vec::new();
        let mut replay = play_level(&network, &level, Recording::LeadComparison(&mut events));
        let tape = replay.tape.take().unwrap();
        assert_eq!(replay, hidden);
        let mut show = Sampling::default();
        show.visible = 1;
        show.record_lead = true;
        let live = play_level(&network, &level, Recording::Live(&mut show));
        assert_eq!(live, hidden);
        let group = json!(show.finish(1).unwrap());
        assert_eq!(group["level"], tape["level"]);
        assert_eq!(group["level"]["layout"], 5);
        assert!(group["level"].get("route").is_none());
        assert_eq!(group["leadEvents"], json!(events));
        assert!(events.len() <= 128);
        let track = group["tracks"][0].as_array().unwrap();
        assert!(track.len() <= 1081);
        assert_eq!(track.last().unwrap()[0], f64::from(hidden.ms));
        assert_eq!(track.last().unwrap()[4], f64::from(hidden.hp));
        let frames = tape["frames"].as_array().unwrap();
        assert!(frames.len() <= 3241);
        assert_eq!(frames.last().unwrap()["t"], hidden.ms);
        assert_eq!(frames.last().unwrap()["hp"], hidden.hp);
        let mut inputs = Vec::new();
        let seen = play_level(&network, &level, Recording::Inputs(&mut inputs));
        assert_eq!(seen, hidden);
        assert_eq!(inputs.len() as u32, (hidden.ms * 30).div_ceil(1000));
        // From blank memory the inputs give back every choice on the way.
        let mut state = State::default();
        let choices: Vec<_> = inputs.iter().map(|i| network.step(i, &mut state)).collect();
        assert_eq!(frames.last().unwrap()["choices"], json!(choices.last()));
        // The two steered rays require the actual velocity and gate cursor
        // at the sample. Recover them independently of the replay writer.
        let mut samples = Vec::new();
        fly(
            &network,
            &level,
            None,
            |_| {},
            |_, _, _| {},
            |pip, _, _, _, _, gate| {
                samples.push((pip.dx, pip.dy, gate.centre()));
            },
        );
        assert_eq!(samples.len(), frames.len());
        for (frame, (vx, vy, target)) in frames.iter().zip(samples) {
            assert_eq!(frame["memory"].as_array().unwrap().len(), dd_neural::HIDDEN);
            assert_eq!(frame["choices"].as_array().unwrap().len(), OUTPUTS);
            let tick = (frame["t"].as_u64().unwrap() as u32 * 120 + 500) / 1000;
            let place = [&frame["x"], &frame["y"]].map(|v| v.as_f64().unwrap() as f32);
            let mut pip = Pip::at(place);
            (pip.dx, pip.dy) = (vx, vy);
            let rays = frame["rays"].as_array().unwrap();
            assert_eq!(rays.len(), 22);
            for (end, (dx, dy, f)) in rays.iter().zip(pip.level_lines(&level, tick, target)) {
                assert_eq!(end[0], (pip.x + dx * f).clamp(0.0, level.size[0]) as f64);
                assert_eq!(end[1], (pip.y + dy * f).clamp(0.0, level.size[1]) as f64);
            }
        }
    }
}

#[test]
fn an_example_uses_the_same_geometry_as_training_and_replay() {
    let mut route = custom(&[
        "shaft-down",
        "passage",
        "hall",
        "hook-up",
        "random",
        "zigzag",
    ]);
    for (i, hazard) in ["none", "ice", "magma", "none", "thorns", "ice"]
        .iter()
        .enumerate()
    {
        route["plan"][i]["hazard"] = json!(hazard);
    }
    route["plan"][1]["difficulty"] = json!("hard");
    let config = json!({
        "style":"custom", "preset":"balanced", "population":16, "visible":1, "generations":1, "route":route
    });
    let mut run = Session::new(&config.to_string(), 24).unwrap();
    let shown: Value = serde_json::from_str(&run.advance(16)).unwrap();
    let example = |seed| {
        let json = crate::preview_rooms(&route.to_string(), seed).unwrap();
        let mut view: Value = serde_json::from_str(&json).unwrap();
        let path = view.as_object_mut().unwrap().remove("path").unwrap();
        assert_eq!(path[0], view["start"]);
        assert_eq!(
            path.as_array().unwrap().last().unwrap()[0],
            view["rooms"][5]["x1"]
        );
        view
    };
    let samples = run.caves.training[0].map(example);
    assert_eq!(samples[0], shown["sample"]["level"]);
    assert_eq!(
        example(run.caves.replay),
        shown["comparison"]["latest"]["tape"]["level"]
    );
    for i in 0..3 {
        assert_ne!(samples[i]["rings"], samples[(i + 1) % 3]["rings"]);
        assert_eq!(samples[i]["hazards"].as_array().unwrap().len(), 4);
        assert_ne!(samples[i]["rooms"][4]["kind"], "random");
    }
    let kinds: std::collections::HashSet<_> = (1..=16)
        .map(|seed| example(seed)["rooms"][4]["kind"].clone())
        .collect();
    assert!(kinds.len() > 1);
}

#[test]
fn visible_count_and_reusing_the_level_across_calls_leave_identical_saves() {
    let config = json!({
        "style":"custom", "preset":"balanced", "population":16, "visible":0, "generations":2,
        "route":custom(&["shaft-up", "hook-down"]), "weights":{"checkpoint":0,"progress":0}
    });
    let mut hidden = Session::new(&config.to_string(), 24).unwrap();
    let mut live = Session::new(&config.to_string(), 24).unwrap();
    live.set_visible(2);
    live.enable_lead_events();
    live.advance(1);
    let seeds = live.caves.training[0];
    assert_eq!(live.levels.len(), seeds.len());
    assert!(seeds.iter().all(|seed| live.levels.contains_key(seed)));
    let first = serde_json::to_string(&live.levels[&seeds[0]].view()).unwrap();
    // Future visibility is a saved setting. The two already selected tracks
    // are still recorded for this generation.
    live.set_visible(0);
    let shown: Value = serde_json::from_str(&live.advance(15)).unwrap();
    let plain: Value = serde_json::from_str(&hidden.advance(16)).unwrap();
    assert_eq!(shown["summary"], plain["summary"]);
    assert_eq!(shown["sample"]["tracks"].as_array().unwrap().len(), 2);
    assert_eq!(
        shown["sample"]["level"],
        serde_json::from_str::<Value>(&first).unwrap()
    );
    assert!(shown["sample"]["leadEvents"].is_array());
    let pair = &shown["comparison"];
    assert!(pair["early"]["tape"].get("leadEvents").is_none());
    assert!(pair["latest"]["tape"]["leadEvents"].is_array());
    assert_eq!(pair["latest"]["checkpointCount"], 3);
    assert!(plain.get("sample").is_none() && plain.get("comparison").is_none());
    assert!(hidden.levels.is_empty());
    assert_eq!(live.levels.len(), 1 + live.caves.test.len());
    assert!(live.levels.contains_key(&live.caves.replay));
    assert!(seeds.iter().all(|seed| !live.levels.contains_key(seed)));
    assert!(live.checkpoint().unwrap() == hidden.checkpoint().unwrap());
}

#[test]
fn each_pilot_earns_a_fresh_clock_only_at_the_next_live_crossing() {
    let mut plan = custom(&["shaft-down", "cavern", "passage"]);
    for i in [0, 2] {
        plan["plan"][i]["difficulty"] = json!("easy");
    }
    let level = Level::build("custom", &PlanRoute::read_rooms(plan).unwrap(), PRACTICE);
    let cross = |leg: &mut Leg, trial: &mut Trial, gate: usize, tick, hp| {
        let target = &level.gates[gate];
        let mut pip = Pip::at(side(target, 0.25));
        pip.hp = hp;
        leg.advance(&level, trial, tick, side(target, -0.25), &pip, false);
    };
    for first in [5, 18 * 120 - 1] {
        let mut leg = Leg::at(&level, 0);
        let mut trial = Trial::default();
        cross(&mut leg, &mut trial, 1, 1, 100);
        assert_eq!(trial.deadline, Some(18 * 120));
        cross(&mut leg, &mut trial, 0, first, 100);
        let cavern = first + 30 * 120;
        cross(&mut leg, &mut trial, 0, first + 1, 100);
        assert_eq!(leg.passed, 1);
        assert_eq!(trial.deadline, Some(cavern));
        cross(&mut leg, &mut trial, 1, cavern - 1, 100);
        let finish = cavern - 1 + 12 * 120;
        assert_eq!(trial.deadline, Some(finish));
        cross(&mut leg, &mut trial, 2, finish - 1, 100);
        assert!(trial.finished);
        assert_eq!(trial.ms, Trial::milliseconds(finish - 1));
    }
    let mut leg = Leg::at(&level, 0);
    let mut trial = Trial::default();
    cross(&mut leg, &mut trial, 0, 1, 100);
    // No banking. Missing the cavern deadline ends even a fast start.
    cross(&mut leg, &mut trial, 1, 1 + 30 * 120, 100);
    assert_eq!(leg.passed, 1);
    assert!(!trial.checkpoint);
    for (tick, hp) in [(18 * 120, 100), (18 * 120 - 1, 0)] {
        let mut leg = Leg::at(&level, 0);
        cross(&mut leg, &mut Trial::default(), 0, tick, hp);
        assert_eq!(leg.passed, 0);
    }
}

#[test]
fn only_live_returns_through_cleared_room_gates_count_in_each_direction() {
    let level = draw(&["hook-up", "hook-down", "shaft-up"]);
    for (i, gate) in level.gates.iter().enumerate().take(level.gates.len() - 1) {
        let from = side(gate, -0.125);
        let mut leg = Leg::at(&level, i);
        let mut trial = Trial::default();
        leg.advance(&level, &mut trial, 1, from, &Pip::at(gate.centre()), false);
        assert_eq!(leg.passed, i + 1);
        let deadline = trial.deadline.unwrap();
        for (tick, hp) in [(2, 0), (deadline, 100), (2, 100)] {
            let mut back = Pip::at(from);
            back.hp = hp;
            let mut flight = Trial {
                deadline: Some(deadline),
                ..Trial::default()
            };
            leg.advance(&level, &mut flight, tick, gate.centre(), &back, false);
            let live = tick < deadline && hp > 0;
            assert_eq!(flight.backtracked, if live { 1 << i } else { 0 });
            assert_eq!(leg.passed, i + 1);
            assert_eq!(flight.deadline, Some(deadline));
        }
    }
}

#[test]
fn each_reverse_crossing_has_the_same_cost_across_mystery_layouts() {
    let flight = |total, backtracked| Trial {
        gates: Some(Gates {
            passed: total,
            total,
        }),
        backtracked,
        ..Trial::default()
    };
    for trials in [
        [flight(1, 1), flight(3, 0), flight(3, 0)],
        [flight(1, 0), flight(3, 4), flight(3, 0)],
    ] {
        let score = json!(Score::new(&trials, Terms::from_values([0.; 8]), None));
        assert_eq!(score["terms"]["backtrack"], -0.1 / 3.0);
        assert_eq!(score["total"], -0.1 / 3.0);
    }
}

#[test]
fn going_back_beside_the_lit_band_counts_only_inside_the_same_doorway() {
    let level = draw(&["hall", "passage"]);
    let gate = &level.gates[0];
    let mut leg = Leg::at(&level, 1);
    let mut trial = Trial::default();
    let top = gate.span[0][1].max(gate.span[1][1]);
    let band = gate.a[1].max(gate.b[1]);
    assert!(top > band);
    for (tick, y) in [(1, top + 1.), (2, (top + band) * 0.5)] {
        let from = [gate.a[0] + 0.125, y];
        let back = Pip::at([gate.a[0] - 0.125, y]);
        leg.advance(&level, &mut trial, tick, from, &back, false);
        assert_eq!(trial.backtracked, tick - 1);
        assert_eq!(leg.passed, 1);
    }
}
