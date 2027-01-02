use super::super::rooms::{Difficulty, HazardKind, Kind, MoverKind, RoomSpec, MAX_SIZE};
use super::geometry::clip;
use super::*;
use crate::game::Cave;

fn level(kinds: &[Kind]) -> Level {
    let specs: Vec<_> = kinds
        .iter()
        .enumerate()
        .map(|(i, &kind)| RoomSpec {
            kind,
            difficulty: Difficulty::Hard,
            hazard: HazardKind::None,
            mover: MoverKind::None,
            stamp: i as u32 + 1,
        })
        .collect();
    Level::preview(&specs, 42, 0x5000_002a).unwrap()
}

const OFF: Axes = [0.0; 2];

/// What the shared rule leaves of Pip after a wall with this normal stops her.
fn hp_after(dx: f32, dy: f32, normal: [f32; 2]) -> u8 {
    let mut pip = Pip::at([0.0; 2]);
    (pip.dx, pip.dy) = (dx, dy);
    pip.impact(false, [normal[0], normal[1], 0.0], 0);
    pip.hp
}

/// Nothing pulls her down, so she has to be set down on the ledge first.
fn on_the_ledge(level: &Level, x: f32) -> Pip {
    let mut pip = Pip::at([x, level.start[1]]);
    pip.dy = -0.01;
    pip.step_level(level, 0, OFF, &mut [false; MOVERS]);
    assert!(pip.touching[2]);
    assert_eq!(pip.hp, 100);
    pip
}

fn close(a: f64, b: f64) {
    assert!((a - b).abs() < 0.0001, "{a} vs {b}");
}

#[test]
fn vertical_faces_endpoints_and_collinear_edges_stop_look_lines() {
    let a = Point(16.0, 8.0);
    let b = Point(16.0, 24.0);
    for (p, d) in [
        (Point(4.0, 12.0), Point(24.0, 0.0)),
        (Point(28.0, 12.0), Point(-24.0, 0.0)),
        (Point(0.0, 0.0), Point(32.0, 16.0)),
        (Point(16.0, 32.0), Point(0.0, -16.0)),
    ] {
        assert_eq!(clip(p, d, a, b, 1.0), 0.5);
        assert_eq!(clip(p, d, b, a, 0.25), 0.25);
    }
    assert_eq!(clip(Point(15.0, 0.0), Point(0.0, 40.0), a, b, 1.0), 1.0);
}

#[test]
fn a_rounded_tip_can_be_hit_even_when_both_tick_endpoints_are_clear() {
    let tip = Capsule {
        a: Point(0.0, -4.0),
        b: Point(0.0, 0.0),
        r: RADIUS.into(),
    };
    let p = Point(-0.5, 1.2);
    let d = Point(1.0, 0.0);
    for q in [p, p + d] {
        assert!(tip.separation(q).squared() > tip.r * tip.r);
    }
    let hit = tip.cast(p, d).unwrap();
    close(hit.t, 0.15);
    close(hit.normal.0, -0.28);
    close(hit.normal.1, 0.96);
    let ball = Capsule { a: tip.b, ..tip };
    close(ball.cast(p, d).unwrap().t, hit.t);
    close(
        ball.cast(Point(-2.0, tip.r), Point(4.0, 0.0)).unwrap().t,
        0.5,
    );
    assert!(ball.cast(Point(2.0, 0.0), d).is_none());
}

#[test]
fn a_floor_hurts_as_much_in_rooms_as_on_screens_and_pressing_on_it_is_free() {
    let level = level(&[Kind::Hall]);
    let cave = Cave::new(42, "chamber");
    for (dx, dy) in [(0.0, -0.02), (0.25, -0.02), (0.0, -0.2), (0.25, -0.2)] {
        let mut classic = Pip::new(&cave);
        let mut pip = Pip::at(level.start);
        for pip in [&mut classic, &mut pip] {
            pip.y += 0.01;
            (pip.dx, pip.dy) = (dx, dy);
        }
        let mut movers = [false; MOVERS];
        classic.step(&cave, OFF);
        pip.step_level(&level, 0, OFF, &mut movers);
        close(pip.y.into(), level.start[1].into());
        assert!(pip.touching[2]);
        let hp = pip.hp;
        assert_eq!(hp, hp_after(dx, dy, [0.0, 1.0]));
        assert_eq!(hp, classic.hp);
        assert_eq!(hp == 100, dy == -0.02 && dx == 0.0);
        // Pressing down is free. A hard blow costs, although she never left the floor.
        for (tick, dy) in [(1, -0.04), (2, -0.1)] {
            pip.dy = dy;
            let left = hp_after(pip.dx, dy, [0.0, 1.0]);
            pip.step_level(&level, tick, OFF, &mut movers);
            if dy == -0.1 {
                assert!(left < 80);
                assert_eq!(pip.hp, hp.saturating_sub(100 - left));
            } else {
                assert_eq!(pip.hp, hp);
            }
        }
        let hp = pip.hp;
        pip.dy = 0.1;
        pip.step_level(&level, 3, OFF, &mut movers);
        assert!(!pip.touching[2]);
        pip.dy = -0.2;
        pip.step_level(&level, 4, OFF, &mut movers);
        assert!(pip.hp < hp || hp == 0);
    }
}

#[test]
fn nothing_pulls_pip_down_or_slows_her_in_a_shaft() {
    let level = level(&[Kind::ShaftUp]);
    let shaft = &level.rooms[0];
    let mut pip = Pip::at([(shaft.x[0] + shaft.x[1]) * 0.5, 0.0]);
    let floor = level.route.iter().map(|p| p.y).fold(f32::MIN, f32::max) - 30.0;
    let climb = level
        .route
        .windows(2)
        .max_by(|a, b| (a[1].y - a[0].y).total_cmp(&(b[1].y - b[0].y)));
    (pip.x, pip.y) = (climb.unwrap()[0].x, floor);
    pip.dy = 0.1;
    let from = pip.y;
    for tick in 0..100 {
        pip.step_level(&level, tick, OFF, &mut [false; MOVERS]);
    }
    assert_eq!((pip.dy, pip.hp), (0.1, 100));
    assert!((pip.y - from - 10.0).abs() < 0.001);
}

#[test]
fn the_passage_ramp_hurts_as_much_from_the_floor_as_from_the_air() {
    let level = level(&[Kind::Passage]);
    let [flat, ramp] = [level.walls[0], level.walls[1]];
    assert_eq!((flat.face, ramp.face), (Face::Floor, Face::Floor));
    assert_eq!(flat.b, ramp.a);
    assert_eq!(ramp.a[0], 20.0);
    let slope = (ramp.b[1] - ramp.a[1]) / (ramp.b[0] - ramp.a[0]);
    let length = (1.0 + slope * slope).sqrt();

    for lift in [0.0, 0.001] {
        let mut pip = on_the_ledge(&level, 19.70);
        let mut movers = [false; MOVERS];
        // Move right at 0.30 with or without lift. Both reach the ramp, but
        // only one stays on the flat until then.
        (pip.dx, pip.dy) = (0.30, lift);
        pip.step_level(&level, 1, OFF, &mut movers);
        let height = pip.y - ramp.a[1] - slope * (pip.x - ramp.a[0]);
        close((height / length).into(), RADIUS.into());
        assert!(pip.touching[2] && pip.dy > 0.0);
        let hp = hp_after(0.30, lift, [-slope / length, 1.0 / length]);
        assert!(hp < 80);
        assert_eq!(pip.hp, hp);
    }
}

#[test]
fn a_near_miss_cannot_restore_the_floor_flag_after_liftoff() {
    let level = level(&[Kind::Passage]);
    let ramp = level.walls[1];
    let body = Capsule {
        a: ramp.a.into(),
        b: ramp.b.into(),
        r: RADIUS.into(),
    };
    let p = Point(19.70, body.a.1 + body.r);
    let d = Point(0.30, 0.001);
    // End just inside the ramp's rounding tolerance, still in the air.
    let short = d * (body.cast(p, d).unwrap().t - 0.00001);
    let gap = body.separation(p + short).squared().sqrt() - body.r;
    assert!(gap > 0.0 && gap < 0.000002);
    let mut active = [false; FACES + MOVERS];
    active[2] = true;
    let sweep = Sweep::find(&level, 0, p, short, 1.0, &active);
    assert!(sweep.first.is_none());
    assert!(!sweep.touching[2]);
}

#[test]
fn sliding_on_the_floor_does_not_absorb_a_west_wall_impact() {
    let level = level(&[Kind::Passage]);
    let mut pip = on_the_ledge(&level, RADIUS + 0.05);
    let mut movers = [false; MOVERS];
    assert_eq!(pip.touching, [false, false, true, false]);
    (pip.dx, pip.dy) = (-0.15, 0.0);
    pip.step_level(&level, 1, OFF, &mut movers);
    assert_eq!(pip.touching, [true, false, true, false]);
    let hp = pip.hp;
    assert_eq!(hp, hp_after(-0.15, 0.0, [1.0, 0.0]));
    // Both faces now meet Pip at t=0. One blow, so only one of the two counts.
    pip.dx = -0.1;
    pip.dy = -0.1;
    pip.step_level(&level, 2, OFF, &mut movers);
    let left = hp_after(-0.1, -0.1, [1.0, 0.0]);
    assert!(left < 80);
    assert_eq!(pip.hp, hp - (100 - left));
}

// Put the side of a translating shutter beside the ledge. Its lower cap
// stays in the floor. At tick 0 it is halfway through its two-unit travel.
fn shutter(level: &Level, travel: f32, gap: f32) -> Mover {
    let [x, y] = level.start;
    let r = 0.75;
    let x = x + RADIUS + gap + r - travel * 0.5;
    Mover {
        kind: MoverKind::Shutter,
        a: [x, y - 2.0],
        b: [x, y + 3.0],
        r,
        travel: [travel, 0.0],
        period: 120,
        phase: 30,
        anchored: true,
        room: 0,
    }
}

fn ahead(pip: &Pip, level: &Level, tick: u32) -> f64 {
    let (dx, dy, fraction) = pip.level_lines(level, tick, level.start).next().unwrap();
    assert_eq!((dx, dy), (64.0, 0.0));
    f64::from(dx * fraction)
}

#[test]
fn rays_and_relative_impact_use_the_same_shutter_clock() {
    for travel in [-2.0, 2.0] {
        let mut level = level(&[Kind::Hall]);
        level.movers.push(shutter(&level, travel, 0.02));
        let mover = &level.movers[0];
        let speed = mover.offset(1)[0] - mover.offset(0)[0];
        let mut pip = Pip::at(level.start);
        pip.y += 1.0;
        pip.dx = 0.16;
        close(ahead(&pip, &level, 0), 1.27);
        close(ahead(&pip, &level, 1), 1.27 + f64::from(speed));
        let mut movers = [false; MOVERS];
        pip.step_level(&level, 0, OFF, &mut movers);
        assert_eq!(pip.hp, hp_after(0.16 - speed, 0.0, [-1.0, 0.0]));
        assert!(pip.hp < 100);
        assert!(movers[0]);
        close(ahead(&pip, &level, 1), RADIUS.into());
    }
}

#[test]
fn a_moving_shutter_charges_every_hard_blow_and_never_for_pressing() {
    let mut level = level(&[Kind::Hall]);
    level.movers.push(shutter(&level, -2.0, 0.02));
    let mover = level.movers[0].clone();
    let mut pip = Pip::at(level.start);
    pip.y += 1.0;
    let mut movers = [false; MOVERS];
    let mut hp = 100;
    // How fast she flies into it, on top of its own speed.
    for (tick, into) in [0.12, 0.04, 0.1, -0.1, 0.12].into_iter().enumerate() {
        let tick = tick as u32;
        pip.dx = into + mover.offset(tick + 1)[0] - mover.offset(tick)[0];
        pip.step_level(&level, tick, OFF, &mut movers);
        assert_eq!(movers[0], into > 0.0);
        assert_eq!(pip.hp < hp, into >= 0.1, "tick {tick}");
        hp = pip.hp;
    }
}

#[test]
fn a_drifter_pushing_pip_against_the_floor_does_not_bill_each_tick() {
    let mut level = level(&[Kind::Hall]);
    let [x, y] = level.start;
    let floor = y - RADIUS;
    let r = 1.6;
    // It comes as low as a drifter may, and she fits under it.
    let ball = [x + 12.0, floor + 3.6 + r];
    level.movers.push(Mover {
        kind: MoverKind::Drifter,
        a: ball,
        b: ball,
        r,
        travel: [-10.0, 0.0],
        period: 300,
        phase: 0,
        anchored: false,
        room: 0,
    });
    let mut pushed = 0;
    for height in 5..16 {
        let mut pip = Pip::at([x + 9.0, y + height as f32 * 0.25]);
        let mut movers = [false; MOVERS];
        let (mut touched, mut billed) = (0, 0);
        for tick in 0..150 {
            let hp = pip.hp;
            pip.step_level(&level, tick, OFF, &mut movers);
            touched += u32::from(movers[0]);
            billed += u32::from(pip.hp < hp);
        }
        assert!(billed <= 2, "{height}: {billed} of {touched} ticks");
        pushed += u32::from(touched > 5);
    }
    assert!(pushed > 3, "{pushed}");
}

#[test]
fn a_shutter_carries_pip_along_the_floor_without_billing_each_tick() {
    let mut level = level(&[Kind::Hall]);
    level.movers.push(shutter(&level, -2.0, 0.0));
    let mut pip = Pip::at(level.start);
    pip.dy = -0.01;
    let mut movers = [false; MOVERS];
    pip.step_level(&level, 0, OFF, &mut movers);
    assert!(movers[0] && pip.touching[2]);
    assert!(pip.hp < 100);
    let hp = pip.hp;
    for tick in 1..60 {
        pip.step_level(&level, tick, OFF, &mut movers);
        assert_eq!(pip.hp, hp);
        assert!(pip.y >= level.start[1] - 0.00001);
        assert!(ahead(&pip, &level, tick + 1) >= f64::from(RADIUS) - 0.00001);
    }
    assert!(pip.x < level.start[0] - 0.9);
    assert!(pip.touching[2] && !movers[0]);
}

#[test]
fn shafts_hooks_and_islands_match_a_full_wall_scan_and_keep_the_disc_clear() {
    scan(&level(&[
        Kind::ShaftUp,
        Kind::HookDown,
        Kind::Cavern,
        Kind::HookUp,
        Kind::ShaftDown,
        Kind::Passage,
    ]));
}

/// Further from the start than any practice cave, where `f32` is coarser.
#[test]
fn the_far_end_of_a_challenge_cave_is_as_exact() {
    let level = Level::twelve_rooms(1, false);
    assert!(level.size[0] > MAX_SIZE[0], "{:?}", level.size);
    scan(&Level::read(&level.write()).unwrap());
}

fn scan(level: &Level) {
    let mut checked = 0;
    for wall in &level.walls {
        let a = Point::from(wall.a);
        let axis = Point::from(wall.b) - a;
        if axis.squared() < 16.0 {
            continue;
        }
        let n = Point(-axis.1, axis.0) * (1.0 / axis.squared().sqrt());
        let p = a + axis * 0.5 + n * (f64::from(RADIUS) + 0.01);
        let mut pip = Pip::at([p.0 as f32, p.1 as f32]);
        // Her lean turns no look line.
        pip.a = 0.37;
        let p = Point::from([pip.x, pip.y]);
        for (dx, dy, fraction) in pip.level_lines(level, 0, level.start) {
            let d = Point::from([dx, dy]);
            let all = level
                .walls
                .iter()
                .fold(1.0, |end, w| clip(p, d, w.a.into(), w.b.into(), end));
            close(fraction.into(), all);
        }
        let clearance = |p: Point| {
            level.walls.iter().fold(f64::INFINITY, |distance, wall| {
                let wall = Capsule {
                    a: wall.a.into(),
                    b: wall.b.into(),
                    r: 0.0,
                };
                distance.min(wall.separation(p).squared().sqrt())
            })
        };
        if clearance(p) < f64::from(RADIUS) {
            continue;
        }
        pip.dx = -0.14 * n.0 as f32;
        pip.dy = -0.14 * n.1 as f32;
        pip.step_level(level, 0, OFF, &mut [false; MOVERS]);
        // Beside a corner she can meet a second face, at an angle.
        assert!((40..=57).contains(&pip.hp), "{wall:?}, {} HP", pip.hp);
        let end = Point::from([pip.x, pip.y]);
        assert!(
            clearance(end) >= f64::from(RADIUS) - 0.000001,
            "{wall:?} {end:?}"
        );
        checked += 1;
    }
    assert!(checked > 20);
}
