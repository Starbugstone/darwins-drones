//! Contacts in single rooms and scrolling caves under motion v9. They differ
//! only in how a corner stops Pip. Her jets are steady, so no case depends on
//! a platform's tanh or exp. Every position and speed here is synthetic, except
//! the one recorded contact.

use super::super::fixtures::PIP;
use super::super::route::Route;
use super::*;

const FLOOR: usize = 2;
const ROOF: usize = 3;
const FACET: f32 = 4.0;

fn close(a: f32, b: f32) {
    assert!((a - b).abs() < 0.0001, "{a} vs {b}");
}

fn state(pip: &Pip) -> ([u32; 4], u8, [bool; 4]) {
    let motion = [pip.x, pip.y, pip.dx, pip.dy].map(f32::to_bits);
    (motion, pip.hp, pip.touching)
}

fn scrolling(style: &str, screens: usize) -> Cave {
    let route = Route {
        version: 4,
        seed: u32::from_be_bytes(*b"Glow"),
        screens,
        picks: None,
    };
    Cave::scrolling(PIP, style, None, &route)
}

// The same drawn walls under both rules. Only the longer cave scrolls.
fn both(height: impl Fn(usize) -> f32, gap: f32) -> [Cave; 2] {
    [Cave::new(PIP, "starter"), scrolling("starter", 2)].map(|mut cave| {
        assert_eq!(cave.spacing(), FACET);
        cave.floor = (0..=cave.spans).map(&height).collect();
        cave.roof = cave.floor.iter().map(|y| y + gap).collect();
        cave
    })
}

// Rest Pip against one facet, already in contact and moving along it. Nothing
// pulls her there, so the full jet toward that wall holds her.
fn slide(cave: &Cave, edge: usize, facet: usize, offset: f32, speed: f32) -> (Pip, [f32; 2]) {
    let (wall, side, jets) = match edge {
        FLOOR => (&cave.floor, 1.0, [0.0, 1.0, 0.0, 0.0]),
        _ => (&cave.roof, -1.0, [1.0, 0.0, 0.0, 0.0]),
    };
    let slope = (wall[facet + 1] - wall[facet]) / FACET;
    let long = (1.0 + slope * slope).sqrt();
    let start = facet as f32 * FACET;
    let x = start + FACET * 0.5 + offset;
    let mut pip = Pip {
        x,
        y: wall[facet] + slope * (x - start) + side * RADIUS * long,
        dx: speed / long,
        dy: speed / long * slope,
        jets,
        ..Pip::new(cave)
    };
    pip.touching[edge] = true;
    (pip, [1.0 / long, slope / long])
}

fn coast(pip: &mut Pip, cave: &Cave) {
    // Ask for the powers that the jets already have.
    let choices = super::super::tests::ask(pip.jets);
    pip.step(cave, choices);
}

// One tick can take at most the whole push plus its friction.
fn slowest(speed: f32) -> f32 {
    speed - Chassis::Pip.handling().push * (1.0 + FRICTION) - 0.0001
}

fn meet(scrolling: bool, speed: [f32; 2], first: [f32; 2], second: [f32; 3]) -> Pip {
    let mut pip = Pip::new(&Cave::new(PIP, "starter"));
    [pip.dx, pip.dy] = speed;
    pip.clear_corner(first[0], first[1], second, 0, scrolling);
    pip
}

#[test]
fn the_recorded_same_slope_contact_stops_only_under_the_frozen_rule() {
    // First flight practice 917, slot 144, tick 879. The roof was touched
    // twice on one straight facet. The normals differ in their last bits.
    let first = [0xbe5e_ef6a, 0xbf79_dc05].map(f32::from_bits);
    let second = [0xbe5e_ef6b, 0xbf79_dc06, 0x3610_0000].map(f32::from_bits);
    let speed = [0x3d92_a070, 0xbc82_d39a].map(f32::from_bits);
    let old = meet(false, speed, first, second);
    let new = meet(true, speed, first, second);
    assert_eq!([old.dx, old.dy], [0.0; 2]);
    assert_eq!([new.dx, new.dy].map(f32::to_bits), speed.map(f32::to_bits));
    assert_eq!(
        [old.x, old.y].map(f32::to_bits),
        [new.x, new.y].map(f32::to_bits)
    );
    assert_eq!((old.hp, new.hp), (100, 100));
}

#[test]
fn faces_that_wedge_stop_pip_and_open_joints_do_not_under_either_rule() {
    for (first, second, speed, after) in [
        // A notch, then a slope running down into the end wall.
        ([0.8, 0.6], [-0.8, 0.6], [0.12, -0.16], [0.0, 0.0]),
        ([0.6, 0.8], [-1.0, 0.0], [0.16, -0.12], [0.0, 0.0]),
        // An open valley and a slope running up to the end wall.
        ([0.0, 1.0], [-0.6, 0.8], [0.2, 0.0], [0.128, 0.096]),
        ([-0.6, 0.8], [-1.0, 0.0], [0.16, 0.12], [0.0, 0.12]),
    ] {
        for flip_x in [1.0_f32, -1.0] {
            for flip_y in [1.0_f32, -1.0] {
                let flip = |[x, y]: [f32; 2]| [x * flip_x, y * flip_y];
                let [nx, ny] = flip(second);
                let run = |scrolling| meet(scrolling, flip(speed), flip(first), [nx, ny, 0.01]);
                let (old, new) = (run(false), run(true));
                let [dx, dy] = flip(after);
                close(new.dx, dx);
                close(new.dy, dy);
                if after == [0.0; 2] {
                    assert_eq!([new.dx, new.dy], after);
                }
                assert_eq!(state(&old), state(&new));
            }
        }
    }
}

#[test]
fn only_a_false_stop_separates_the_rules_on_the_same_slopes() {
    let rises = [0.4_f32, -0.4, 0.9, -0.9, 1.7, -1.7, 0.0, 0.0];
    let height = |knot: usize| {
        rises
            .iter()
            .cycle()
            .take(knot)
            .fold(10.0, |y: f32, rise| y + rise)
    };
    let [room, route] = both(height, 24.0);
    // How hard she presses decides which contacts round into a false stop.
    let speeds = [0.05, 0.07, 0.11, 0.15, 0.2, 0.3].into_iter();
    let speeds: Vec<f32> = speeds.flat_map(|speed| [speed, -speed]).collect();
    let mut stops = [0; 2];
    for (edge, power) in [(FLOOR, 0.5), (FLOOR, 1.0), (ROOF, 0.5), (ROOF, 1.0)] {
        for facet in 1..room.spans - 1 {
            for step in -512..=512 {
                for &speed in &speeds {
                    let offset = step as f32 / 550.0;
                    let [mut old, mut new] = [&room, &route].map(|cave| {
                        let (mut pip, _) = slide(cave, edge, facet, offset, speed);
                        pip.jets = pip.jets.map(|jet| jet * power);
                        pip
                    });
                    assert_eq!(state(&old), state(&new));
                    coast(&mut old, &room);
                    coast(&mut new, &route);
                    assert!(new.touching[edge] && new.dx * speed > 0.0);
                    if [old.dx, old.dy] == [0.0; 2] {
                        stops[edge - FLOOR] += 1;
                        assert_ne!(room.floor[facet], room.floor[facet + 1]);
                        [old.dx, old.dy] = [new.dx, new.dy];
                    }
                    // Position, damage and contact never differ in that tick.
                    assert_eq!(state(&old), state(&new));
                }
            }
        }
    }
    // Keep this comparison able to catch the original fault on both walls.
    assert!(stops.iter().all(|&n| n > 0), "{stops:?}");
}

#[test]
fn every_facet_of_a_scrolling_cave_lets_a_slide_continue() {
    // First flight and gentle turns, from the first screen to the last.
    for style in ["starter", "gentle"] {
        let cave = scrolling(style, 6);
        for edge in [FLOOR, ROOF] {
            for facet in 1..cave.spans - 1 {
                for offset in -16..=16 {
                    for speed in [0.05_f32, 0.1, 0.2, -0.05, -0.1, -0.2] {
                        let offset = offset as f32 / 32.0;
                        let (mut pip, along) = slide(&cave, edge, facet, offset, speed);
                        coast(&mut pip, &cave);
                        let kept = (pip.dx * along[0] + pip.dy * along[1]) * speed.signum();
                        assert!(
                            kept >= slowest(speed.abs()),
                            "{style} edge {edge} facet {facet} at {offset}: {speed} to {kept}"
                        );
                        assert!(pip.touching[edge]);
                        assert_eq!(pip.hp, 100);
                    }
                }
            }
        }
    }
}

#[test]
fn a_long_slide_crosses_joints_in_one_straight_slope() {
    let mut cave = scrolling("starter", 6);
    // An eight-facet ramp on the first screen, then on the last.
    for base in [3, 83] {
        for rise in [0.3_f32, -0.3, 0.9, -0.9] {
            cave.floor = (0..=cave.spans)
                .map(|knot| 12.0 + rise * knot.saturating_sub(base).min(8) as f32)
                .collect();
            cave.roof = cave.floor.iter().map(|y| y + 24.0).collect();
            for edge in [FLOOR, ROOF] {
                for way in [1.0_f32, -1.0] {
                    let (mut pip, along) = slide(&cave, edge, base + 4, way, 0.2 * way);
                    let from = (pip.x / FACET) as usize;
                    let mut speed = 0.2;
                    for _ in 0..8 {
                        coast(&mut pip, &cave);
                        let kept = (pip.dx * along[0] + pip.dy * along[1]) * way;
                        assert!(kept >= slowest(speed), "{speed} to {kept}");
                        assert!(pip.touching[edge]);
                        speed = kept;
                    }
                    assert_ne!((pip.x / FACET) as usize, from);
                    assert_eq!(pip.hp, 100);
                }
            }
        }
    }
}

#[test]
fn a_steep_notch_holds_pip_under_either_rule() {
    let height = |knot: usize| if knot == 8 || knot == 10 { 28.0 } else { 12.0 };
    for cave in both(height, 28.0) {
        let x = 9.0 * FACET;
        let y = 12.0 + RADIUS * 17.0_f32.sqrt();
        for dx in [0.0_f32, 0.02, -0.02] {
            let mut pip = Pip {
                x,
                y,
                dx,
                dy: -4.0 * dx.abs(),
                ..Pip::new(&cave)
            };
            pip.touching[FLOOR] = true;
            for _ in 0..120 {
                coast(&mut pip, &cave);
                close(pip.x, x);
                close(pip.y, y);
                close(pip.dx, 0.0);
                close(pip.dy, 0.0);
            }
            assert_eq!(pip.hp, 100);
        }
    }
}

#[test]
fn a_hard_slope_impact_costs_the_same_in_flight_and_in_contact_under_either_rule() {
    let height = |knot: usize| if knot % 2 == 0 { 10.0 } else { 10.9 };
    let [room, route] = both(height, 24.0);
    for edge in [FLOOR, ROOF] {
        let toward = if edge == FLOOR { -0.15 } else { 0.15 };
        for facet in [3, 4] {
            let [flying, touching] = [false, true].map(|touching| {
                let [old, new] = [&room, &route].map(|cave| {
                    let (mut pip, _) = slide(cave, edge, facet, 0.0, 0.1);
                    pip.dy += toward;
                    pip.touching[edge] = touching;
                    coast(&mut pip, cave);
                    pip
                });
                assert_eq!(state(&old), state(&new));
                assert!(new.touching[edge]);
                new
            });
            assert!((41..=53).contains(&flying.hp), "{} HP", flying.hp);
            assert_eq!(state(&flying), state(&touching));
        }
    }
}

#[test]
fn sliding_along_the_floor_into_thorns_ends_the_flight() {
    // The right jet alone drags Pip along the floor, faster and faster.
    let route = Route {
        version: 4,
        seed: 42,
        screens: 2,
        picks: None,
    };
    let cave = Cave::scrolling(1276, "random", None, &route);
    let mut pip = Pip::new(&cave);
    let mut before = [0.0; 2];
    for _ in 1..124 {
        pip.step(&cave, [1.0, 0.0]);
        before = [pip.dx, pip.dy];
    }
    assert!(pip.touching[FLOOR]);
    assert_eq!(pip.hp, 100);
    pip.step(&cave, [1.0, 0.0]);
    assert!(before[0] > 0.45 && pip.dx < 0.25, "{before:?} {}", pip.dx);
    assert_eq!(pip.hp, 0);
}

#[test]
fn one_blow_is_charged_once_at_a_seam_and_while_the_jets_hold_pip_there() {
    // A straight wall of many pieces, flat or sloping, hit at or near a seam.
    for rise in [0.0, 0.3, 0.9] {
        for cave in both(|knot| 8.0 + rise * knot as f32, 24.0) {
            for edge in [FLOOR, ROOF] {
                let costs = [-2.0, -1.9, -1.0, 0.0, 1.0, 1.9, 2.0].map(|offset| {
                    let (mut pip, along) = slide(&cave, edge, 5, offset, 0.0);
                    let side = if edge == FLOOR { 1.0 } else { -1.0 };
                    // Straight into the wall at 0.15, as if from a free flight.
                    pip.dx = 0.15 * along[1] * side;
                    pip.dy = -0.15 * along[0] * side;
                    pip.touching[edge] = false;
                    coast(&mut pip, &cave);
                    let hit = pip.hp;
                    for _ in 0..240 {
                        coast(&mut pip, &cave);
                        assert_eq!(pip.hp, hit, "rise {rise} at {offset}");
                    }
                    100 - hit
                });
                assert!(
                    costs.iter().all(|cost| (47..=51).contains(cost)),
                    "{costs:?}"
                );
            }
        }
    }
}

#[test]
fn a_corner_charges_only_the_harder_of_its_two_blows() {
    let corner = |paid| {
        let mut pip = Pip::new(&Cave::new(PIP, "starter"));
        [pip.dx, pip.dy] = [0.2, 0.0];
        // Straight into a wall at 0.2, which costs 70 HP.
        pip.clear_corner(0.0, 1.0, [-1.0, 0.0, 0.01], paid, true);
        pip.hp
    };
    assert_eq!([0, 30, 70, 100].map(corner), [30, 60, 100, 100]);
}

#[test]
fn a_slow_scrape_over_every_joint_stays_free() {
    for style in ["starter", "gentle"] {
        let cave = scrolling(style, 6);
        for edge in [FLOOR, ROOF] {
            for facet in 1..cave.spans - 1 {
                for speed in [0.08, -0.08] {
                    let (mut pip, _) = slide(&cave, edge, facet, 0.0, speed);
                    for _ in 0..90 {
                        // The jet toward the wall keeps her there. Hold her pace.
                        let pace = (pip.dx * pip.dx + pip.dy * pip.dy).sqrt();
                        if pace > 0.08 {
                            pip.dx *= 0.08 / pace;
                            pip.dy *= 0.08 / pace;
                        }
                        coast(&mut pip, &cave);
                    }
                    assert_eq!(pip.hp, 100, "{style} edge {edge} facet {facet}");
                }
            }
        }
    }
}

#[test]
fn the_same_two_commands_move_each_body_at_its_own_rate() {
    for (chassis, response, push, cost) in [
        (Chassis::Pip, 0.1, 0.004, 45),
        (Chassis::Scout, 0.11, 0.0032, 36),
        (Chassis::Racer, 0.07, 0.005, 45),
        (Chassis::Acrobat, 0.18, 0.0038, 54),
    ] {
        let mut bot = Pip::at([0.0, 0.0]);
        bot.handling = chassis.handling();
        bot.drift([1.0, 1.0]);
        assert_eq!(bot.jets, [response, 0.0, 0.0, response]);
        assert_eq!([bot.dx, bot.dy], [push * response; 2]);
        let mut undamaged = Pip { ..bot };
        assert_eq!(bot.strike(0.145, 0.0, 0), cost);
        assert_eq!(bot.hp, 100 - cost);
        for _ in 0..50 {
            let reverse = [-1.0, -1.0];
            bot.drift(reverse);
            let [up, down, left, right] = bot.jets;
            assert!(up == 0.0 || down == 0.0);
            assert!(left == 0.0 || right == 0.0);
            undamaged.drift(reverse);
            assert_eq!(state(&bot).0, state(&undamaged).0);
        }
    }
}
