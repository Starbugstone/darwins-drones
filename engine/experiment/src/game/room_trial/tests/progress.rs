use super::*;
use crate::game::rooms::{Difficulty, HazardKind, Kind, MoverKind, RoomSpec};

const TOLERANCE: f32 = 0.001; // Route units, including rounding of the stored fraction.

#[test]
fn halls_and_passages_credit_horizontal_distance() {
    let level = draw(&["hall", "passage"]);
    for (i, room) in level.rooms.iter().enumerate() {
        let leg = Leg::at(&level, i);
        let start = if i == 0 { level.start[0] } else { room.x[0] };
        let end = level.gates[i].s;
        // Check the scalar field at every height, including opposite
        // sides of a block. No flight through rock is implied.
        for column in 0..=100 {
            let t = column as f32 / 100.0;
            let x = start + (room.x[1] - start) * t;
            let expected = leg.start + t * (end - leg.start);
            for row in 0..=100 {
                let y = room.y[0] + (room.y[1] - room.y[0]) * (row as f32 / 100.0);
                assert!((leg.project(&level, [x, y]) - expected).abs() < TOLERANCE);
            }
        }
    }
}

#[test]
fn bounded_approach_through_each_opening_and_along_each_return() {
    for kind in [
        Kind::Hall,
        Kind::Passage,
        Kind::Cavern,
        Kind::ShaftUp,
        Kind::ShaftDown,
        Kind::HookUp,
        Kind::HookDown,
        Kind::Zigzag,
    ] {
        for difficulty in [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard] {
            let rooms = [1, 2].map(|stamp| RoomSpec {
                kind,
                difficulty,
                hazard: HazardKind::None,
                mover: MoverKind::None,
                stamp,
            });
            let level = Level::preview(&rooms, 42, PRACTICE).unwrap();
            for (i, gate) in level.gates.iter().enumerate() {
                let leg = Leg::at(&level, i);
                // A wide room spans at least 60 units for at most 180 of
                // route. Vertical rooms have shorter legs between turns.
                // Check the bound there too, including the launch ramp.
                assert!(leg.scale > 0.0 && leg.scale <= 3.0);
                // In a hook the earlier corridor can run the full length
                // of the return leg on the opposite side of one wall.
                for p in level.route.iter().take_while(|p| p.s < leg.start) {
                    assert_eq!(leg.project(&level, [p.x, p.y]), leg.start);
                }
                for edge in [gate.a, gate.b, gate.span[0], gate.span[1]] {
                    let near = std::array::from_fn(|j| edge[j] - 0.01 * gate.dir[j]);
                    let short = gate.s - leg.project(&level, near);
                    assert!((0.0..=0.01 * leg.scale + TOLERANCE).contains(&short));
                    assert!((gate.s - leg.project(&level, edge)).abs() < TOLERANCE);
                    if i + 1 < level.gates.len() {
                        let next = Leg::at(&level, i + 1);
                        assert_eq!(next.project(&level, edge), gate.s);
                        assert_eq!(next.project(&level, near), gate.s);
                        let far = std::array::from_fn(|j| edge[j] + 0.01 * gate.dir[j]);
                        let gain = next.project(&level, far) - gate.s;
                        assert!((0.0..=0.01 * next.scale + TOLERANCE).contains(&gain));
                    }
                }
            }
            check_path(&level);
        }
    }
}

// Sample the scoring path, including real changes of direction. Physics
// and network behavior are independent of this gate accounting test.
fn check_path(level: &Level) {
    let total = level.gates.last().unwrap().s;
    let mut trial = Trial::default();
    let mut leg = Leg::at(level, 0);
    let mut from = level.start;
    let mut tick = 0;
    let mut left_gain = 0.0;
    for segment in level.route.windows(2) {
        let a = [segment[0].x, segment[0].y];
        let b = [segment[1].x, segment[1].y];
        let count = ((segment[1].s - segment[0].s) * 2.0).ceil() as usize;
        for step in 1..=count {
            let to = if step == count {
                b
            } else {
                [0, 1].map(|i| a[i] + (b[i] - a[i]) * (step as f32 / count as f32))
            };
            let travel = (to[0] - from[0]).abs() + (to[1] - from[1]).abs();
            let old = trial.progress;
            let scale = leg.scale;
            tick += 1;
            leg.advance(level, &mut trial, tick, from, &Pip::at(to), false);
            let gain = (trial.progress - old) * total;
            assert!((0.0..=travel * scale.max(leg.scale) + TOLERANCE).contains(&gain));
            if to[0] < from[0] {
                left_gain += gain;
            }
            from = to;
        }
    }
    assert!(trial.finished && trial.progress == 1.0);
    assert_eq!(leg.passed + 1, level.gates.len());
    assert_eq!(left_gain > 0.0, level.gates.iter().any(|gate| gate.turn));
}

#[test]
fn climbing_back_up_the_previous_shaft_cannot_advance_a_later_climb() {
    for (next, passed) in [("shaft-up", 1), ("hook-up", 2)] {
        let level = draw(&["shaft-down", next]);
        let previous = &level.gates[passed - 1];
        let target = &level.gates[passed];
        let mut leg = Leg::at(&level, passed);
        let mut trial = Trial {
            progress: previous.s / level.gates.last().unwrap().s,
            ..Trial::default()
        };
        // Back in the old shaft, between the heights of the two openings
        // of the current leg. Even the previous turn's plane alone would
        // put this position on the new side of that turn.
        let shaft = level.route.windows(2).find(|p| p[0].y > p[1].y).unwrap();
        let y = (previous.centre()[1] + target.centre()[1]) * 0.5;
        let x = shaft[0].x;
        assert!(shaft[1].y < y && y < shaft[0].y);
        assert!(x < level.rooms[1].x[0] && leg.y.covered(y) > 0.0);
        assert!(target.before([x, y]));
        let old = trial.progress;
        leg.advance(
            &level,
            &mut trial,
            1,
            [x, y - 0.25],
            &Pip::at([x, y]),
            false,
        );
        assert_eq!(
            (leg.passed, leg.peak, trial.progress),
            (passed, previous.s, old)
        );
    }
}

#[test]
fn a_ride_or_slide_cannot_be_banked_by_hovering_or_returning_to_the_same_high() {
    let level = draw(&["hall", "shaft-up"]);
    let total = level.gates[1].s;
    for ride in [true, false] {
        let mut trial = Trial::default();
        let mut leg = Leg::at(&level, 0);
        let point = |x| [level.start[0] + x, level.route[1].y];
        let mut from = point(0.0);
        for tick in 1..=12 {
            let to = point(0.5 * tick as f32);
            let mut pip = Pip::at(to);
            pip.touching[0] = !ride;
            leg.advance(&level, &mut trial, tick, from, &pip, ride);
            from = to;
        }
        for tick in 13..=60 {
            let to = point(if tick % 3 == 0 { 5.75 } else { 6.0 });
            leg.advance(&level, &mut trial, tick, from, &Pip::at(to), false);
            assert_eq!(trial.progress, 0.0);
            from = to;
        }
        leg.advance(&level, &mut trial, 61, from, &Pip::at(point(6.25)), false);
        assert!((trial.progress * total - 0.25 * leg.scale).abs() < TOLERANCE);

        // An ordered crossing guarantees the full gate floor even in
        // contact, and a valid finish always guarantees full progress.
        for (i, gate) in level.gates.iter().enumerate() {
            let mut pip = Pip::at(gate.centre());
            pip.touching[0] = !ride;
            leg.advance(
                &level,
                &mut trial,
                62 + i as u32,
                side(gate, -0.25),
                &pip,
                ride,
            );
            assert_eq!(trial.progress, gate.s / total);
        }
        assert!(trial.finished);
    }
}

#[test]
fn cavern_waypoints_fade_without_replacing_the_gate_or_crediting_the_wall() {
    let mut level = draw(&["shaft-down", "cavern", "passage"]);
    let gate = level.gates[1];
    let leg = Leg::at(&level, 1);
    let [x, y] = gate.centre();
    let far = [x - 11.0, y + 40.0];
    let wall = leg.project(&level, far);
    let aligned = leg.project(&level, [far[0], y]);
    assert!(wall < aligned && aligned < gate.s);
    level.navigation = Navigation::Legacy;
    assert_eq!(leg.project(&level, far), aligned);
    let mut helped = false;
    for pair in level.route.windows(2) {
        let (a, b) = (pair[0], pair[1]);
        if a.s <= leg.start || b.s >= gate.s || b.x <= a.x {
            continue;
        }
        let point = [(a.x + b.x) * 0.5, a.y];
        let score = |guidance| leg.distance(&level, point, Navigation::Practice { guidance });
        assert!(score(1.0) <= leg.project(&level, point) + TOLERANCE);
        assert!(score(0.0) <= score(0.5) && score(0.5) <= score(1.0));
        helped |= score(0.5) > score(0.0);
    }
    assert!(helped);
}

#[test]
fn cavern_readings_keep_bearing_and_warn_about_closing_walls() {
    let mut pip = Pip::at([0.0, 0.0]);
    let read = |target| {
        let mut inputs = [0.0; INPUTS];
        navigation::sense(&pip, target, &mut inputs);
        [inputs[24], inputs[25]]
    };
    let [x, y] = read([110., -55.]);
    assert!(x > read([80., -40.])[0] && x < 1.0);
    assert_eq!(y, -x / 2.);
    assert_eq!(read([0., 0.]), [0., 0.]);
    let ray = (20., 0., 0.5);
    assert_eq!(navigation::clearance(&pip, ray), 0.5);
    pip.dx = 0.1;
    let slow = navigation::clearance(&pip, ray);
    pip.dx = 0.3;
    assert!(navigation::clearance(&pip, ray) < slow && slow < 0.5);
    assert_eq!(navigation::clearance(&pip, (-20., 0., 0.5)), 0.5);
    assert_eq!(navigation::clearance(&pip, (20., 0., 1.)), 1.);
}

#[test]
fn waypoints_change_only_practice_credit_and_never_steer_the_pilot() {
    let mut level = draw(&["cavern", "passage"]);
    let network = impact_pilot();
    let mut readings = Vec::new();
    let trial = play_level(&network, &level, Recording::Inputs(&mut readings));
    let frame = play_level(&network, &level, Recording::Comparison)
        .tape
        .unwrap();
    for (i, sample) in frame["frames"].as_array().unwrap().iter().enumerate() {
        if i * 2 >= readings.len() {
            break;
        }
        if let Some(adjusted) = sample.get("clearance") {
            assert_eq!(adjusted, &json!(readings[i * 2][..22]));
        }
    }
    assert!(frame["frames"][0]["clearance"].is_array());
    for navigation in [Navigation::Practice { guidance: 1.0 }, Navigation::Official] {
        level.navigation = navigation;
        let mut same = Vec::new();
        let other = play_level(&network, &level, Recording::Inputs(&mut same));
        assert_eq!(same, readings);
        assert_eq!(other.habits, trial.habits);
        assert_eq!(
            (other.gates, other.hp, other.ms),
            (trial.gates, trial.hp, trial.ms)
        );
    }
}
