//! The rewards for how Pip flies, and the saves that carry them.

use super::*;
use crate::score::Extras;

const NAMES: [&str; 12] = [
    "miss", "centre", "near", "idle", "detour", "up", "down", "left", "right", "jumpy", "height",
    "dance",
];

fn only(name: &str, multiplier: f64) -> Option<Extras> {
    Extras::from_values(NAMES.map(|n| if n == name { multiplier } else { 0.0 })).used()
}

fn flown(edit: impl FnOnce(&mut Habits)) -> Trial {
    let mut habits = Habits {
        pace: 1.0,
        ..Default::default()
    };
    edit(&mut habits);
    Trial {
        habits,
        ..outcome(false)
    }
}

/// What one reward alone adds to the score of three such flights.
fn points(name: &str, multiplier: f64, edit: fn(&mut Habits)) -> f64 {
    let trials = [(); 3].map(|()| flown(edit));
    let plain = json!(Score::new(&trials, Terms::default(), None));
    let score = json!(Score::new(
        &trials,
        Terms::default(),
        only(name, multiplier)
    ));
    let earned = score["terms"][name].as_f64().unwrap();
    let change = score["total"].as_f64().unwrap() - plain["total"].as_f64().unwrap();
    assert!((change - earned).abs() < 1e-9, "{name}");
    for other in NAMES.iter().filter(|&&n| n != name) {
        assert_eq!(score["terms"][other], 0.0, "{other} with {name}");
    }
    for (term, value) in plain["terms"].as_object().unwrap() {
        assert_eq!(&score["terms"][term], value, "{term} with {name}");
    }
    earned
}

#[test]
fn each_extra_reward_pays_for_its_own_habit_and_no_other() {
    let check = |name, multiplier, edit, expected: f64| {
        let earned = points(name, multiplier, edit);
        assert!(
            (earned - expected).abs() < 0.001,
            "{name}: {earned} is not {expected}"
        );
    };
    check("miss", 1.0, |h| h.beyond = 15.0, -75.0);
    check("miss", 1.0, |h| h.beyond = 90.0, -150.0);
    check("centre", 1.0, |h| h.centred = 0.5, 75.0);
    check("near", 1.0, |h| h.near = 2.0, -16.0);
    // The longest flight on a course with two screens, all of it near a wall.
    check("near", 1.0, |h| h.near = 18.0, -144.0);
    check("idle", 1.0, |h| h.idle = 3.0, -90.0);
    check("idle", -3.0, |h| h.idle = 18.0, 450.0);
    check("detour", 1.0, |h| h.detour = Some(0.25), -75.0);
    check("detour", 1.0, |h| h.detour = Some(2.0), -150.0);
    check("detour", 1.0, |h| h.detour = None, 0.0);
    check("up", -1.0, |h| h.jets = [0.5, 9.0, 9.0, 9.0], -50.0);
    check("down", 0.6, |h| h.jets = [9.0, 0.5, 9.0, 9.0], 30.0);
    check("left", 0.6, |h| h.jets = [9.0, 9.0, 9.0, 0.0], 90.0);
    check("right", -0.4, |h| h.jets = [0.0, 0.0, 0.0, 1.0], -40.0);
    check("jumpy", 1.0, |h| h.jumpy = 2.0, -50.0);
    check("height", 1.0, |h| (h.high, h.low) = (0.6, 0.2), 90.0);
    check("height", -1.0, |h| (h.high, h.low) = (0.6, 0.2), 30.0);
    check("dance", 1.0, |h| h.hops = 4, 400.0);
    check("dance", 1.0, |h| h.hops = 400, 600.0);
    // On a longer course the same habit lasts longer and pays less per second.
    check("near", 1.0, |h| (h.near, h.pace) = (6.0, 1.0 / 3.0), -16.0);
    check("dance", 1.0, |h| (h.hops, h.pace) = (6, 0.5), 300.0);
}

#[test]
fn averages_over_the_caves_after_the_limit_of_each_flight() {
    let trials = [0.0, 1.0, 100.0].map(|near| flown(|h| h.near = near));
    let score = json!(Score::new(&trials, Terms::default(), only("near", 1.0)));
    let earned = score["terms"]["near"].as_f64().unwrap();
    assert!((earned + (8.0 + 150.0) / 3.0).abs() < 0.001, "{earned}");
}

#[test]
fn a_generation_ranks_its_pilots_by_the_extra_rewards() {
    // Every flight goes equally well. Only the time near a wall depends on the pilot.
    let near = |network: &Network| {
        let [first, ..] = network.step(&[0.5; dd_neural::INPUTS], &mut dd_neural::State::default());
        first * 5.0
    };
    let ranked = |course: &Value, multiplier: f64| {
        let mut plan = config(2, 0);
        for (name, value) in course.as_object().unwrap() {
            plan[name] = value.clone();
        }
        plan["extras"] = json!({ "near": multiplier });
        let mut run = Session::new(&plan.to_string(), 11).unwrap();
        run.advance_with(16, |network, _, _, _| flown(|h| h.near = near(network)));
        assert_eq!(run.generation, 1);
        let pilots = run.parents.iter().map(|pilot| near(&pilot.network()));
        pilots.collect::<Vec<f32>>()
    };
    for course in [
        json!({}),
        json!({"style":"gentle", "route":{"version":4, "seed":7, "screens":2}}),
        json!({"style":"random", "route":{"version":5, "seed":7, "rooms":2}}),
    ] {
        let calm = ranked(&course, 1.0);
        assert!(calm[0] < calm[15]);
        assert!(calm.is_sorted());
        let mut close = ranked(&course, -1.0);
        close.reverse();
        assert_eq!(close, calm);
        // Without the reward they all tie, and nobody changes places.
        assert!(!ranked(&course, 0.0).is_sorted());
    }
}

/// The update and the save of one generation of real flights.
fn first_generation(extras: Option<Value>) -> [Vec<u8>; 2] {
    let mut plan = config(2, 1);
    plan["style"] = json!("chamber");
    plan["route"] = json!({"version":4, "seed":7, "screens":2});
    if let Some(extras) = extras {
        plan["extras"] = extras;
    }
    let mut run = Session::new(&plan.to_string(), 11).unwrap();
    [run.advance(16).into_bytes(), run.checkpoint().unwrap()]
}

#[test]
fn a_plan_without_extra_rewards_never_names_them() {
    let plain = first_generation(None);
    let zero: serde_json::Map<_, _> = NAMES
        .map(|n| (n.to_owned(), json!(0.0)))
        .into_iter()
        .collect();
    assert!(first_generation(Some(zero.into())) == plain);
    for bytes in &plain {
        let text = String::from_utf8_lossy(bytes);
        assert!(!text.contains("extras") && !text.contains("jumpy"));
    }
    let mut empty = config(1, 0);
    empty["extras"] = json!({});
    assert!(Config::parse(&empty.to_string()).unwrap().extras.is_none());
}

#[test]
fn each_technique_scores_its_own_measure_and_reverses() {
    let names = [
        "impact", "speed", "launch", "glide", "turn", "clean", "fast",
    ];
    let trials = [(); 3].map(|()| {
        flown(|h| {
            h.impact = 0.125;
            h.speed = 0.25;
            h.launch = 0.375;
            h.glide = 0.5;
            h.turn = 0.625;
            h.clean = 0.75;
            h.fast = 0.875;
        })
    });
    let plain = json!(Score::new(&trials, Terms::default(), None));
    for (i, name) in names.into_iter().enumerate() {
        let sign = if matches!(name, "impact" | "turn") {
            -1.0
        } else {
            1.0
        };
        for value in [1.0, -0.5, 1.0 / 3.0] {
            let extra: Extras = serde_json::from_value(json!({(name):value})).unwrap();
            let score = json!(Score::new(&trials, Terms::default(), Some(extra)));
            let expected = sign * 150.0 * (i + 1) as f64 / 8.0 * value;
            let difference = score["total"].as_f64().unwrap() - plain["total"].as_f64().unwrap();
            assert!((difference - expected).abs() < 1e-9, "{name}");
            assert_eq!(score["terms"][name], expected);
        }
    }
}
