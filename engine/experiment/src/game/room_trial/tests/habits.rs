use super::*;
use crate::game::fixtures::{finish_pilot, recount};
use crate::game::rooms::MAX_ROOMS;

const FAR: [f32; 16] = [1.0; 16];
/// The page uses this for the points of the extra rewards, and says "about".
const SECONDS_PER_ROOM: f32 = 11.0;

/// This far along the gate from its middle, where 1 is its end, and this far beyond it.
fn at(gate: &Gate, [a, b]: [Point; 2], across: f32, beyond: f32) -> [f32; 2] {
    std::array::from_fn(|i| {
        (a[i] + b[i]) * 0.5 + (b[i] - a[i]) * 0.5 * across + gate.dir[i] * beyond
    })
}

/// Follow a path with one look and one tick per point. It starts in front of opening `first`.
fn follow(level: &Level, first: usize, points: &[[f32; 2]]) -> (crate::game::Habits, usize) {
    let mut watch = Watch::default();
    let mut trial = Trial::default();
    let mut leg = Leg::at(level, first);
    let mut pip = Pip::at(points[0]);
    watch.look(level, &pip, first, leg.project(level, points[0]), &FAR);
    for (i, &to) in points.iter().enumerate().skip(1) {
        let from = [pip.x, pip.y];
        [pip.x, pip.y] = to;
        let opening = leg.passed;
        leg.advance(level, &mut trial, i as u32, from, &pip, false);
        if leg.passed != opening || trial.finished {
            watch.pass(level, from, &pip, opening);
        }
        if trial.finished {
            break;
        }
        watch.look(level, &pip, leg.passed, leg.project(level, to), &FAR);
    }
    let along = leg.project(level, [pip.x, pip.y]);
    let habits = watch.end(level, &pip, leg.passed, along, &trial);
    (habits, leg.passed)
}

fn close(a: f32, b: f32) {
    assert!((a - b).abs() < 0.001, "{a} is not {b}");
}

#[test]
fn an_opening_is_passed_missed_and_found_again_in_every_direction() {
    let mut level = draw(&["hook-up", "hook-down", "hall"]);
    // A gate in a bend is as wide as the way. Narrow it here, so it can be missed as well.
    for gate in level.gates.iter_mut().filter(|gate| gate.turn) {
        let [a, b] = gate.span;
        gate.a = std::array::from_fn(|i| a[i] + (b[i] - a[i]) * 0.25);
        gate.b = std::array::from_fn(|i| b[i] + (a[i] - b[i]) * 0.25);
    }
    let mut seen = Vec::new();
    for (i, gate) in level.gates.iter().enumerate() {
        let last = i + 1 == level.gates.len();
        let window = [gate.a, gate.b];
        let half = ((gate.b[0] - gate.a[0]).abs() + (gate.b[1] - gate.a[1]).abs()) * 0.5;
        for across in [0.0, 0.5, -0.5] {
            let path = [-0.25, 0.25].map(|beyond| at(gate, window, across, beyond));
            let (passed, now) = follow(&level, i, &path);
            assert_eq!((now, passed.missed), (if last { i } else { i + 1 }, 0));
            close(passed.aside.unwrap(), across.abs() * half / 2.5);
            let openings = level.gates.len() as f32;
            close(passed.centred, (1.0 - across.abs()) / openings);
        }

        // Around the gate, but still through the same doorway or bend.
        let outside = [gate.span[0], gate.a];
        let mut path = [-0.25, 0.25, 3.0]
            .map(|b| at(gate, outside, 0.0, b))
            .to_vec();
        let (lost, now) = follow(&level, i, &path);
        assert_eq!((now, lost.missed, lost.back, lost.aside), (i, 1, 0, None));
        close(lost.beyond, 3.0);
        for _ in 0..3 {
            path.extend([0.25, -0.25, 0.25].map(|b| at(gate, outside, 0.0, b)));
        }
        assert_eq!(follow(&level, i, &path).0.missed, 1);
        path.extend([at(gate, outside, 0.0, -0.25), at(gate, window, 0.0, -0.25)]);
        let (near, _) = follow(&level, i, &path);
        assert_eq!((near.missed, near.back, near.beyond), (0, 0, 0.0));
        path.push(at(gate, window, 0.0, 0.25));
        let (found, _) = follow(&level, i, &path);
        assert_eq!((found.missed, found.back), (0, 1));
        seen.push(gate.dir);

        // The same side of the cave, but nowhere near this opening.
        let elsewhere = [-0.25, 0.25, 3.0].map(|b| at(gate, gate.span, 1.5, b));
        let (away, now) = follow(&level, i, &elsewhere);
        assert_eq!((now, away.missed, away.beyond), (i, 0, 0.0));
    }
    // Right, up and down. No opening of a room faces left.
    seen.sort_by(|a, b| a.partial_cmp(b).unwrap());
    seen.dedup();
    assert_eq!(seen.first(), Some(&[0.0, -1.0]));
    assert!(seen.contains(&[0.0, 1.0]) && seen.contains(&[1.0, 0.0]));
}

#[test]
fn the_free_space_around_her_decides_what_is_high() {
    let level = draw(&["shaft-up", "hall"]);
    let [bottom, top] = level.rooms[0].y;
    let middle = (bottom + top) * 0.5;
    let near = |up, down| {
        let mut lines = FAR;
        (lines[4], lines[12]) = (up, down);
        lines
    };
    for y in [middle - 1.0, middle + 1.0] {
        assert!(level.upper(0, [0.0, y], &near(0.3, 0.4)));
        assert!(!level.upper(0, [0.0, y], &near(0.4, 0.3)));
        // Both rays hit beyond the local lane, so room height breaks the tie.
        for (up, down) in [(25., 30.), (30., 25.)] {
            assert_eq!(
                level.upper(0, [0., y], &near(up / 64., down / 64.)),
                y > middle
            );
        }
        // Neither end in sight, or no look lines at the very end of a flight.
        assert_eq!(level.upper(0, [0.0, y], &FAR), y > middle);
        assert_eq!(level.upper(0, [0.0, y], &[]), y > middle);
    }
}

#[test]
fn a_real_flight_counts_what_the_pilot_saw_and_chose() {
    // This pilot flies straight ahead, and bumps along the walls of an easy passage.
    let mut route = custom(&["passage", "hall"]);
    route["plan"][0]["difficulty"] = json!("easy");
    route["plan"][0]["stamp"] = json!(3);
    let plan = PlanRoute::read_rooms(route).unwrap();
    let level = Level::build("custom", &plan, PRACTICE);
    let network = finish_pilot();
    recount(|record| play_level(&network, &level, record));
}

#[test]
fn a_real_flight_measures_the_same_with_and_without_a_recording() {
    let level = draw(&["hall", "shaft-down"]);
    for network in [impact_pilot(), timeout_pilot()] {
        let plain = play_level(&network, &level, Recording::None);
        let mut shown = play_level(&network, &level, Recording::Comparison);
        let tape = shown.tape.take().unwrap();
        assert_eq!(plain, shown);
        let frames = tape["frames"].as_array().unwrap();
        let seconds = plain.ms as f32 / 1000.0;
        for (jet, used) in plain.habits.jets.into_iter().enumerate() {
            let sum: f64 = frames
                .iter()
                .map(|f| f["jets"][jet].as_f64().unwrap())
                .sum();
            let mean = sum as f32 / frames.len() as f32;
            assert!(
                (used - mean * seconds).abs() < 0.1,
                "jet {jet}: {used} and {mean}"
            );
        }
        close(plain.habits.pace, 18.0 * 120.0 / level.pace_ticks as f32);
    }
}

#[test]
fn room_reward_scale_matches_the_page_estimate() {
    for rooms in 2..=MAX_ROOMS {
        let plan = PlanRoute::read_rooms(json!({"version":5,"seed":7,"rooms":rooms})).unwrap();
        for seed in 1..=20 {
            let level = Level::build("random", &plan, PRACTICE + seed);
            let share = level.pace_ticks as f32 / 120.0 / (SECONDS_PER_ROOM * rooms as f32);
            assert!(
                (0.9..=1.1).contains(&share),
                "{rooms} rooms, seed {seed}: {share}"
            );
        }
    }
}
