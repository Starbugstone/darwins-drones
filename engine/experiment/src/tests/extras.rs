//! The twelve rewards for how Pip flies, and the saves that carry them.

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
    check("near", 1.0, |h| h.near = 2.0, -40.0);
    check("near", 1.0, |h| h.near = 18.0, -150.0);
    check("idle", 1.0, |h| h.idle = 3.0, -30.0);
    check("idle", -3.0, |h| h.idle = 18.0, 540.0);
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
    check("dance", 1.0, |h| h.hops = 4, 120.0);
    check("dance", 1.0, |h| h.hops = 400, 600.0);
    // On a longer course the same habit lasts longer and pays less per second.
    check("near", 1.0, |h| (h.near, h.pace) = (6.0, 1.0 / 3.0), -40.0);
    check("dance", 1.0, |h| (h.hops, h.pace) = (12, 0.5), 180.0);
}

#[test]
fn averages_over_the_caves_after_the_limit_of_each_flight() {
    let trials = [0.0, 1.0, 100.0].map(|near| flown(|h| h.near = near));
    let score = json!(Score::new(&trials, Terms::default(), only("near", 1.0)));
    let earned = score["terms"]["near"].as_f64().unwrap();
    assert!((earned + (20.0 + 150.0) / 3.0).abs() < 0.001, "{earned}");
}

fn route_plan(generations: usize) -> Value {
    let mut plan = config(generations, 3);
    plan["style"] = json!("chamber");
    plan["route"] = json!({"version":4, "seed":7, "screens":2});
    plan
}

/// Every update and every save of one short training, in order.
fn everything(plan: &Value) -> Vec<Vec<u8>> {
    let mut run = Session::new(&plan.to_string(), 11).unwrap();
    let mut seen = Vec::new();
    for _ in 0..plan["generations"].as_u64().unwrap() {
        seen.push(run.advance(16).into_bytes());
        seen.push(run.checkpoint().unwrap());
    }
    seen
}

#[test]
fn a_plan_without_extra_rewards_never_names_them() {
    let plain = everything(&route_plan(3));
    let mut empty = route_plan(3);
    empty["extras"] = json!({});
    let mut zero = route_plan(3);
    zero["extras"] = json!(NAMES
        .map(|n| (n, 0.0))
        .into_iter()
        .collect::<std::collections::BTreeMap<_, _>>());
    assert!(everything(&empty) == plain);
    assert!(everything(&zero) == plain);
    for bytes in &plain {
        let text = String::from_utf8_lossy(bytes);
        assert!(!text.contains("extras") && !text.contains("jumpy"));
    }
    let mut used = route_plan(3);
    used["extras"] = json!({"near": 1});
    assert!(everything(&used) != plain);
}
