//! Check what the generator promises on finished caves, using only local
//! synthetic seeds. The distances here come from the walls and movers a
//! pilot meets, not from the measurements used to draw each room.

use super::geometry::{between, cross, crosses, dot, length, offset, sub, to_segment};
use super::*;
use crate::game::cave::RADIUS;
use crate::game::PlanRoute;
use serde_json::{json, Value};
use std::collections::{HashSet, VecDeque};

const SEEDS: std::ops::Range<u32> = 1..13;

fn room(kind: Kind, difficulty: Difficulty, hazard: HazardKind, mover: MoverKind) -> RoomSpec {
    RoomSpec {
        kind,
        difficulty,
        hazard,
        mover,
        stamp: 0x517A_0001 + kind as u32,
    }
}

pub(super) fn custom(rooms: &[RoomSpec]) -> RoomPlan {
    RoomPlan {
        version: 5,
        seed: 42,
        rooms: rooms.len(),
        plan: Some(rooms.to_vec()),
    }
}

pub(super) fn random(rooms: usize) -> RoomPlan {
    RoomPlan {
        version: 5,
        seed: 42,
        rooms,
        plan: None,
    }
}

/// Every kind, difficulty, hazard and supported mover together.
pub(super) fn every_room() -> impl Iterator<Item = RoomSpec> {
    use HazardKind as H;
    Kind::ALL.into_iter().flat_map(|kind| {
        [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard]
            .into_iter()
            .flat_map(move |difficulty| {
                [H::None, H::Ice, H::Magma, H::Thorns]
                    .into_iter()
                    .flat_map(move |hazard| {
                        std::iter::once(MoverKind::None)
                            .chain(kind.movers().iter().copied())
                            .map(move |mover| room(kind, difficulty, hazard, mover))
                    })
            })
    })
}

fn single(spec: &RoomSpec, seed: u32) -> Level {
    Level::preview(std::slice::from_ref(spec), 42, seed).expect("supported room")
}

/// Walls of the outer ring on the floor side, then on the roof side. The
/// ring runs along the floor, up the far end and back under the roof.
fn sides(level: &Level) -> [&[Wall]; 2] {
    let outer = &level.walls[level.rings[0].clone()];
    let end = outer
        .iter()
        .position(|w| w.a[0] == level.size[0] && w.b[0] == level.size[0])
        .expect("a far end");
    [&outer[..end], &outer[end + 1..outer.len() - 1]]
}

fn apart(one: &[Wall], other: &[Wall]) -> f32 {
    one.iter()
        .flat_map(|v| other.iter().map(move |w| between(v.a, v.b, w.a, w.b)))
        .fold(f32::INFINITY, f32::min)
}

fn mover_gap(mover: &Mover, tick: u32, walls: &[Wall]) -> f32 {
    let shift = mover.offset(tick);
    let (a, b) = (offset(mover.a, shift, 1.0), offset(mover.b, shift, 1.0));
    walls
        .iter()
        .map(|w| between(a, b, w.a, w.b))
        .fold(f32::INFINITY, f32::min)
        - mover.r
}

#[test]
fn every_supported_room_leaves_a_way_between_all_its_surfaces() {
    for spec in every_room() {
        for seed in SEEDS {
            let level = single(&spec, seed);
            let [floor, roof] = sides(&level);
            let mut solids = vec![floor, roof];
            solids.extend(level.rings[1..].iter().map(|r| &level.walls[r.clone()]));
            for (i, one) in solids.iter().enumerate() {
                for other in &solids[i + 1..] {
                    let gap = apart(one, other);
                    assert!(gap >= GAP - 0.001, "{spec:?} seed {seed} gap {gap}");
                }
            }
        }
    }
}

#[test]
fn chosen_hazards_keep_their_depth_and_direction_beside_shutters() {
    for spec in every_room().filter(|s| s.mover == MoverKind::Shutter) {
        for seed in SEEDS {
            let level = single(&spec, seed);
            if spec.hazard == HazardKind::None {
                assert!(level.hazards.is_empty());
                continue;
            }
            let [hazard] = &level.hazards[..] else {
                panic!("expected one hazard for {spec:?} seed {seed}");
            };
            assert_eq!(hazard.kind, spec.hazard);
            let [a, tip, b] = hazard.shape;
            let depth = to_segment(tip, a, b);
            assert!(depth >= 2.0 - 0.001, "{spec:?} seed {seed} depth {depth}");
            let base_y = (a[1] + b[1]) * 0.5;
            match hazard.kind {
                HazardKind::Ice => assert!(tip[1] < base_y),
                HazardKind::Magma => assert!(tip[1] > base_y),
                HazardKind::Thorns => (),
                _ => panic!("unexpected hazard for {spec:?}"),
            }
        }
    }
}

#[test]
fn movers_never_close_the_way_or_trap_pip_against_another_surface() {
    for spec in every_room().filter(|spec| spec.mover != MoverKind::None) {
        for seed in SEEDS {
            let level = single(&spec, seed);
            let [mover] = &level.movers[..] else {
                panic!("one mover in {spec:?}");
            };
            let [floor, roof] = sides(&level);
            let mut solids = vec![floor, roof];
            solids.extend(level.rings[1..].iter().map(|r| &level.walls[r.clone()]));
            // An anchored mover touches the same single side at all times.
            let home = solids.iter().position(|s| mover_gap(mover, 0, s) <= 0.0);
            assert_eq!(home.is_some(), mover.anchored, "{spec:?} seed {seed}");
            for tick in (0..=mover.period).step_by(12) {
                for (i, solid) in solids.iter().enumerate() {
                    let gap = mover_gap(mover, tick, solid);
                    if home == Some(i) {
                        assert!(gap <= 0.0, "{spec:?} seed {seed} left its wall by {gap}");
                    } else {
                        assert!(gap >= GAP - 0.001, "{spec:?} seed {seed} gap {gap}");
                    }
                }
            }
        }
    }
}

#[test]
fn movers_repeat_exactly_and_stay_below_the_shared_step() {
    for spec in every_room().filter(|spec| spec.mover != MoverKind::None) {
        let level = single(&spec, 7);
        let mover = &level.movers[0];
        let mut farthest = 0.0f32;
        for tick in 0..mover.period {
            let (now, next) = (mover.offset(tick), mover.offset(tick + 1));
            let step = length(sub(next, now));
            assert!(step <= MAX_MOVER_STEP, "{spec:?} step {step}");
            assert_eq!(now, mover.offset(tick + mover.period));
            farthest = farthest.max(length(now));
        }
        assert!(farthest > 0.99 * length(mover.travel));
        // A lift slides along its wall. A shutter only moves in and out.
        let along = sub(mover.b, mover.a);
        match mover.kind {
            MoverKind::Lift => assert_eq!(dot(along, mover.travel), 0.0),
            MoverKind::Shutter => assert!(dot(along, mover.travel) > 0.0),
            _ => assert_eq!(along, [0.0, 0.0]),
        }
    }
}

#[test]
fn outlines_are_simple_and_stay_inside_each_rooms_own_stretch() {
    for spec in every_room() {
        for seed in [1, 2, 3] {
            let level = single(&spec, seed);
            for (i, one) in level.walls.iter().enumerate() {
                assert!(length(sub(one.b, one.a)) > 0.01, "{spec:?} seed {seed}");
                for p in [one.a, one.b] {
                    assert!((0.0..=level.size[0]).contains(&p[0]));
                    assert!((0.0..=level.size[1]).contains(&p[1]));
                }
                for other in &level.walls[i + 1..] {
                    assert!(
                        !crosses(one.a, one.b, other.a, other.b),
                        "{spec:?} seed {seed} {one:?} crosses {other:?}"
                    );
                }
            }
            let [x0, x1] = level.rooms[0].x;
            let [y0, y1] = level.rooms[0].y;
            for wall in &level.walls {
                // Only the flat bays outside the doors leave this range.
                let inside = (x0..=x1).contains(&wall.a[0]) && (y0..=y1).contains(&wall.a[1]);
                let bay = wall.a[0] == 0.0 || wall.a[0] == level.size[0];
                assert!(inside || bay, "{spec:?} seed {seed} {wall:?}");
            }
        }
    }
}

#[test]
fn rooms_really_climb_double_back_crawl_and_outgrow_the_screen() {
    for difficulty in [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard] {
        for seed in SEEDS {
            let level = |kind| {
                single(
                    &room(kind, difficulty, HazardKind::None, MoverKind::None),
                    seed,
                )
            };
            for (kind, sign) in [(Kind::ShaftUp, 1.0), (Kind::ShaftDown, -1.0)] {
                let shaft = level(kind);
                if kind == Kind::ShaftDown && difficulty == Difficulty::Easy {
                    // The first way down slants, but it's always steep.
                    let (across, fall) = shaft
                        .route
                        .windows(2)
                        .map(|p| (p[1].x - p[0].x, p[0].y - p[1].y))
                        .max_by(|a, b| a.1.total_cmp(&b.1))
                        .unwrap();
                    assert!(fall >= 32.0 && fall > 1.2 * across, "{across} {fall}");
                    continue;
                }
                // One leg of the route goes straight up or down.
                let climb = shaft
                    .route
                    .windows(2)
                    .filter(|p| p[0].x == p[1].x)
                    .map(|p| (p[1].y - p[0].y) * sign)
                    .fold(0.0, f32::max);
                assert!(climb >= 44.0);
                for face in [Face::West, Face::East] {
                    let height: f32 = shaft
                        .walls
                        .iter()
                        .filter(|w| w.face == face)
                        .map(|w| (w.b[1] - w.a[1]).abs())
                        .sum();
                    assert!(height >= 0.6 * climb, "{kind:?} {face:?} {height}");
                }
            }
            for kind in [Kind::HookUp, Kind::HookDown, Kind::Zigzag] {
                let back = level(kind)
                    .route
                    .windows(2)
                    .map(|p| p[0].x - p[1].x)
                    .fold(0.0, f32::max);
                assert!(back >= 14.0, "{kind:?} only goes back {back}");
            }
            let cavern = level(Kind::Cavern);
            let [x, y] = [cavern.rooms[0].x, cavern.rooms[0].y];
            assert!(x[1] - x[0] > 64.0 && y[1] - y[0] > 44.0);
            assert_eq!(cavern.rings.len(), 4);
            let hall = level(Kind::Hall);
            let heights = hall.route.iter().map(|p| p.y);
            let [low, high] = [
                heights.clone().fold(f32::MAX, f32::min),
                heights.fold(0.0, f32::max),
            ];
            assert!(high - low >= 9.0, "a hall only bends {}", high - low);
            // Bots got stuck in front of upright blocks, so the first halls slope.
            let [west, east] = hall.rooms[0].x;
            let blocks = hall.walls.iter().any(|w| {
                let inside = w.a[0] > west && w.a[0] < east;
                inside && (w.a[1] - w.b[1]).abs() > 6.0 * (w.a[0] - w.b[0]).abs().max(1.0)
            });
            assert_eq!(blocks, difficulty != Difficulty::Easy);
            let passage = level(Kind::Passage);
            // At least a whole screen.
            assert!(passage.rooms[0].x[1] - passage.rooms[0].x[0] >= 64.0);
        }
    }
}

#[test]
fn a_bot_slides_through_the_bends_of_easy_rooms_for_free() {
    // Up to about 5 degrees, a joint costs nothing even at half a unit a tick.
    let limit = 5.01_f32.to_radians().sin();
    for kind in Kind::ALL.into_iter().filter(|&k| k != Kind::Cavern) {
        for seed in SEEDS {
            let level = single(
                &room(kind, Difficulty::Easy, HazardKind::None, MoverKind::None),
                seed,
            );
            let joints = level.rings.iter().flat_map(|ring| {
                let walls = &level.walls[ring.clone()];
                let after = walls.iter().cycle().skip(1);
                walls.iter().zip(after).map(|(w, next)| [w.a, w.b, next.b])
            });
            for [a, p, b] in joints {
                // The cave is closed off behind its first and last door.
                if p[0] == 0.0 || p[0] == level.size[0] {
                    continue;
                }
                let (from, to) = (sub(p, a), sub(b, p));
                let bend = cross(from, to) / (length(from) * length(to));
                assert!(
                    bend <= limit && (bend <= 0.0 || dot(from, to) > 0.0),
                    "{kind:?} seed {seed} bends by {} at {p:?}",
                    bend.asin().to_degrees()
                );
            }
        }
    }
}

#[test]
fn gates_follow_the_route_and_every_window_has_room_for_pip_or_spans_the_way() {
    for spec in every_room() {
        for seed in [4, 5] {
            let level = single(&spec, seed);
            assert_eq!(level.gates.len(), spec.kind.gates());
            let mut s = 0.0;
            for gate in &level.gates {
                assert!(gate.s > s);
                s = gate.s;
                let middle = [(gate.a[0] + gate.b[0]) * 0.5, (gate.a[1] + gate.b[1]) * 0.5];
                assert_eq!(dot(gate.dir, sub(gate.b, gate.a)), 0.0);
                // The leg that reaches the gate crosses it the counted way.
                let leg = level
                    .route
                    .windows(2)
                    .find(|p| p[0].s < s && s <= p[1].s + 0.001)
                    .expect("a leg at the gate");
                let (from, to) = ([leg[0].x, leg[0].y], [leg[1].x, leg[1].y]);
                assert!(to_segment(middle, from, to) < 0.01, "{spec:?} {gate:?}");
                assert!(dot(gate.dir, sub(to, from)) > 0.0);
                // Whoever flies through a turn or an easy room has passed.
                let whole = [gate.a, gate.b] == gate.span;
                assert_eq!(whole, gate.turn || spec.difficulty == Difficulty::Easy);
                let ends = [gate.a, gate.b].into_iter().filter(|_| !whole);
                for p in ends.chain([middle]) {
                    let clear = level
                        .walls
                        .iter()
                        .map(|w| to_segment(p, w.a, w.b))
                        .fold(f32::INFINITY, f32::min);
                    assert!(clear >= RADIUS, "{spec:?} seed {seed} {clear} at {gate:?}");
                }
                for mover in &level.movers {
                    assert!(mover.reach_from(middle) >= GAP);
                }
                let doorstep = if gate.turn { GAP } else { 10.0 };
                for p in level.hazards.iter().flat_map(|h| h.shape) {
                    assert!(to_segment(p, gate.span[0], gate.span[1]) >= doorstep - 0.001);
                }
            }
            let last = level.gates[level.gates.len() - 1];
            assert!(!last.turn && s == level.route[level.route.len() - 1].s);
        }
    }
}

/// Flood the places Pip's centre can be. An anchored mover counts as solid
/// everywhere it ever reaches, which is stricter than play. A floating one
/// always leaves room on both sides and is checked separately.
fn flood(level: &Level) -> HashSet<[i32; 2]> {
    const STEP: f32 = 0.5;
    let clear = |[i, j]: [i32; 2]| {
        let p = [i as f32 * STEP, j as f32 * STEP];
        let cell = p.map(|v| (v / 8.0).floor() as i32);
        (-1..=1).all(|dy| {
            (-1..=1).all(|dx| {
                level
                    .grid
                    .cell(cell[0] + dx, cell[1] + dy)
                    .iter()
                    .all(|&w| {
                        let wall = level.walls[usize::from(w)];
                        to_segment(p, wall.a, wall.b) >= RADIUS
                    })
            })
        }) && level
            .movers
            .iter()
            .all(|m| !m.anchored || m.reach_from(p) >= RADIUS)
    };
    let first = level.start.map(|v| (v / STEP).round() as i32 + 1);
    assert!(clear(first), "launch is blocked");
    let mut seen = HashSet::from([first]);
    let mut next = VecDeque::from([first]);
    while let Some([i, j]) = next.pop_front() {
        for p in [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]] {
            if !seen.contains(&p) && clear(p) {
                seen.insert(p);
                next.push_back(p);
            }
        }
    }
    seen
}

#[test]
fn a_bubble_reaches_the_finish_and_corridors_have_no_blind_alleys() {
    for seed in 1..9 {
        for spec in every_room().filter(|s| s.difficulty == Difficulty::Hard) {
            // Spread the seeds over the combinations to keep this quick.
            if (spec.kind as u32 + spec.hazard as u32 + spec.mover as u32) % 8 != seed % 8 {
                continue;
            }
            let level = single(&spec, seed);
            let seen = flood(&level);
            let finish = level.gates[level.gates.len() - 1];
            let past = (finish.a[0] * 2.0) as i32 + 2;
            assert!(
                seen.iter().any(|p| p[0] == past),
                "{spec:?} seed {seed} is closed"
            );
            if matches!(spec.kind, Kind::Cavern | Kind::Hall) {
                continue;
            }
            for p in seen {
                let p = p.map(|v| v as f32 * 0.5);
                let beside = level
                    .route
                    .windows(2)
                    .map(|r| to_segment(p, [r[0].x, r[0].y], [r[1].x, r[1].y]))
                    .fold(f32::INFINITY, f32::min);
                assert!(beside < 11.0, "{spec:?} seed {seed} has an alley at {p:?}");
            }
        }
    }
}

#[test]
fn a_room_keeps_its_shape_wherever_it_is_dropped() {
    let shaft = room(
        Kind::ShaftUp,
        Difficulty::Hard,
        HazardKind::Thorns,
        MoverKind::Lift,
    );
    let hook = room(
        Kind::HookDown,
        Difficulty::Medium,
        HazardKind::Ice,
        MoverKind::Shutter,
    );
    let hall = room(
        Kind::Hall,
        Difficulty::Easy,
        HazardKind::None,
        MoverKind::Drifter,
    );
    // Compare each room from its own entrance door.
    let outline = |level: &Level, i: usize| {
        let span = &level.rooms[i];
        let door = span.x[0];
        let y = if i == 0 {
            level.start[1] - RADIUS + DOOR
        } else {
            let gate = level.gates[span.gates.start - 1];
            (gate.span[0][1] + gate.span[1][1]) * 0.5
        };
        let points: Vec<_> = level
            .walls
            .iter()
            .map(|w| w.a)
            .filter(|p| p[0] > door + 0.01 && p[0] < span.x[1] - 0.01)
            .chain(
                level
                    .hazards
                    .iter()
                    .filter(|h| h.room == i)
                    .flat_map(|h| h.shape),
            )
            .chain(
                level
                    .movers
                    .iter()
                    .filter(|m| m.room == i)
                    .flat_map(|m| [m.a, m.b]),
            )
            .map(|p| [p[0] - door, p[1] - y])
            .collect();
        points
    };
    let first = Level::build("custom", &custom(&[shaft, hook, hall]), 9);
    let moved = Level::build("custom", &custom(&[hall, shaft, hook]), 9);
    let card = single(&hook, 9);
    for (was, now) in [
        (outline(&first, 0), outline(&moved, 1)),
        (outline(&first, 1), outline(&moved, 2)),
        (outline(&first, 2), outline(&moved, 0)),
        (outline(&first, 1), outline(&card, 0)),
    ] {
        assert_eq!(was.len(), now.len());
        for (p, q) in was.iter().zip(&now) {
            assert!(length(sub(*p, *q)) < 0.001, "{p:?} became {q:?}");
        }
    }
}

#[test]
fn caves_repeat_by_seed_and_vary_with_it() {
    let plan = random(4);
    let cave = Level::build("random", &plan, 3);
    assert_eq!(cave, Level::build("random", &plan, 3));
    assert_ne!(cave.walls, Level::build("random", &plan, 4).walls);
    let other = RoomPlan { seed: 43, ..plan };
    assert_ne!(cave.walls, Level::build("random", &other, 3).walls);

    let rooms = [
        room(
            Kind::Zigzag,
            Difficulty::Hard,
            HazardKind::Magma,
            MoverKind::Shutter,
        ),
        room(
            Kind::Cavern,
            Difficulty::Medium,
            HazardKind::Ice,
            MoverKind::Lift,
        ),
    ];
    let one = Level::build("custom", &custom(&rooms), 3);
    let two = Level::build("custom", &custom(&rooms), 4);
    assert_ne!(one.walls, two.walls);
    // Fresh caves stretch the same rooms. They never swap them.
    for (a, b) in one.rooms.iter().zip(&two.rooms) {
        assert_eq!(a.spec, b.spec);
        assert_eq!(a.gates, b.gates);
    }
}

#[test]
fn each_length_opens_with_one_new_idea_and_keeps_the_old_ones() {
    use Kind as K;
    // The bot has flown every other kind before, at a shorter length.
    let all = [
        K::HookDown,
        K::Hall,
        K::ShaftDown,
        K::HookUp,
        K::ShaftUp,
        K::Passage,
    ];
    for seed in 0..100 {
        for rooms in MIN_ROOMS..=MAX_ROOMS {
            let level = Level::build("random", &random(rooms), seed);
            assert!(level.movers.is_empty() && level.hazards.is_empty());
            let specs: Vec<_> = level.rooms.iter().map(|r| r.spec).collect();
            assert!(specs.iter().all(|spec| spec.first_steps()));
            assert!(specs.iter().all(|spec| spec.resolve(1) == *spec));
            let kinds: Vec<_> = specs.iter().map(|r| r.kind).collect();
            assert_eq!(kinds, all[all.len() - rooms..]);
        }
    }
}

#[test]
fn caves_with_the_same_rooms_differ_in_size_and_slant() {
    let caves: Vec<_> = (0..40)
        .map(|seed| Level::build("random", &random(4), seed))
        .collect();
    let spread = |measure: &dyn Fn(&Level) -> f32| {
        let all: Vec<_> = caves.iter().map(measure).collect();
        let most = all.iter().copied().fold(0.0, f32::max);
        most / all.iter().copied().fold(f32::INFINITY, f32::min)
    };
    let leg = |level: &Level, i: usize| {
        let (a, b) = (level.route[i], level.route[i + 1]);
        ((b.x - a.x) / (b.y - a.y)).abs()
    };
    // The leg down slants, and so does the way back of the U-turn after it.
    assert!(spread(&|level| leg(level, 2)) > 1.5);
    assert!(spread(&|level| leg(level, 5)) > 1.5);
    // The whole cave varies less, because its rooms even each other out.
    let climb = |level: &Level| {
        let mut legs = level.route.windows(2).filter(|leg| leg[0].x == leg[1].x);
        legs.next().map_or(0.0, |leg| leg[1].y - leg[0].y)
    };
    assert!(spread(&climb) > 1.3, "{}", spread(&climb));
    for (side, least) in [(0, 1.1), (1, 1.2)] {
        let found = spread(&|level| level.size[side]);
        assert!(found > least, "side {side} {found}");
    }
}

#[test]
fn six_of_the_largest_rooms_fit_every_shared_limit() {
    for spec in every_room() {
        for seed in [1, 2, 3, 4] {
            let level = Level::build("custom", &custom(&[spec; MAX_ROOMS]), seed);
            assert!(level.walls.len() <= MAX_WALLS, "{spec:?}");
            assert!(level.rings.len() <= MAX_RINGS);
            assert!(level.gates.len() <= MAX_GATES);
            assert!(level.route.len() <= MAX_ROUTE_POINTS);
            assert!(level.time_ticks <= MAX_TICKS, "{spec:?}");
            assert!(level.size[0] <= MAX_SIZE[0] && level.size[1] <= MAX_SIZE[1]);
            for room in &level.rooms {
                let last = level.gates[room.gates.end - 1].s;
                let first = match room.gates.start {
                    0 => 0.0,
                    i => level.gates[i - 1].s,
                };
                assert!(last - first <= MAX_ROOM_ROUTE + 14.0, "{spec:?}");
            }
        }
    }
}

#[test]
fn each_target_gets_its_own_time_even_inside_a_room() {
    let specs = [
        (Kind::ShaftDown, Difficulty::Easy),
        (Kind::Cavern, Difficulty::Medium),
        (Kind::Passage, Difficulty::Easy),
        (Kind::Zigzag, Difficulty::Hard),
    ]
    .map(|(kind, difficulty)| room(kind, difficulty, HazardKind::None, MoverKind::None));
    let level = Level::build("custom", &custom(&specs), 7);
    assert_eq!(
        json!(level.view())["gateLimitsMs"],
        json!([18000, 30000, 12000, 12000, 12000, 12000])
    );
    assert_eq!(level.time_ticks, 96 * 120);
}

#[test]
fn the_grid_lists_each_wall_wherever_it_passes() {
    let level = Level::build("random", &random(3), 11);
    for (i, wall) in level.walls.iter().enumerate() {
        for k in 0..=16 {
            let p = offset(wall.a, sub(wall.b, wall.a), k as f32 / 16.0);
            // Points on the far edge of the cave belong to the last cell.
            let [x, y] = [0, 1].map(|k| (p[k].min(level.size[k] - 0.01) / 8.0) as i32);
            assert!(level.grid.cell(x, y).contains(&(i as u16)));
        }
    }
    assert!(level.grid.cell(-1, 0).is_empty() && level.grid.cell(0, 9999).is_empty());
}

#[test]
fn plans_reject_unsupported_rooms_and_the_warm_up_styles() {
    let good = room(
        Kind::Passage,
        Difficulty::Hard,
        HazardKind::Random,
        MoverKind::Random,
    );
    let rooms = [good; 2];
    assert!(valid_plan("custom", &custom(&rooms)));
    assert!(valid_plan("random", &random(6)));
    for style in ["starter", "breeze", "chamber", "gentle"] {
        assert!(!valid_plan(style, &random(2)));
    }
    assert!(!valid_plan("random", &custom(&rooms)) && !valid_plan("custom", &random(2)));
    assert!(!valid_plan("random", &random(1)) && !valid_plan("random", &random(7)));
    for bad in [
        RoomSpec {
            mover: MoverKind::Lift,
            ..good
        },
        RoomSpec { stamp: 0, ..good },
    ] {
        assert!(!valid_plan("custom", &custom(&[good, bad])));
        assert_eq!(Level::preview(&[bad], 42, 1), None);
    }
    assert_eq!(Level::preview(&[], 42, 1), None);
    assert_eq!(Level::preview(&[good; 7], 42, 1), None);

    // An unknown kind of room only draws ones that take the chosen mover.
    let lift = RoomSpec {
        kind: Kind::Random,
        mover: MoverKind::Lift,
        ..good
    };
    for seed in 0..100 {
        assert!(lift.resolve(seed).kind.movers().contains(&MoverKind::Lift));
    }
}

#[test]
fn plans_and_views_use_the_agreed_names() {
    let plan = custom(&[
        room(
            Kind::HookUp,
            Difficulty::Hard,
            HazardKind::Ice,
            MoverKind::Shutter,
        ),
        room(
            Kind::Cavern,
            Difficulty::Easy,
            HazardKind::None,
            MoverKind::None,
        ),
    ]);
    let written = json!(plan);
    assert_eq!(written["plan"][0]["kind"], "hook-up");
    assert_eq!(written["plan"][0]["mover"], "shutter");
    assert_eq!(PlanRoute::read_rooms(written.clone()).unwrap(), plan);
    assert!(json!(random(2)).get("plan").is_none());
    for (field, value) in [("plan", Value::Null), ("extra", json!(1))] {
        let mut bad = written.clone();
        bad[field] = value;
        assert!(PlanRoute::read_rooms(bad).is_none());
    }

    let level = Level::build("custom", &plan, 6);
    let view = json!(level.view());
    let names =
        |value: &Value| -> Vec<String> { value.as_object().unwrap().keys().cloned().collect() };
    assert_eq!(
        names(&view),
        [
            "gateLimitsMs",
            "gates",
            "hazards",
            "layout",
            "movers",
            "rings",
            "rooms",
            "size",
            "start",
            "timeLimitMs"
        ]
    );
    assert_eq!(
        names(&view["movers"][0]),
        ["a", "anchored", "b", "kind", "period", "phase", "r", "room", "travel"]
    );
    assert_eq!(
        names(&view["gates"][0]),
        ["a", "b", "dir", "room", "span", "turn"]
    );
    // Its stamp stays in the engine. It would lead back to the seed of a cave.
    assert_eq!(
        names(&view["rooms"][0]),
        [
            "difficulty",
            "gates",
            "hazard",
            "kind",
            "mover",
            "x0",
            "x1",
            "y0",
            "y1"
        ]
    );
    assert_eq!(view["layout"], 5);
    assert_eq!(view["rings"].as_array().unwrap().len(), 4);
    assert_eq!(view["rooms"][0]["gates"], json!([0, 3]));
    assert_eq!(view["hazards"][0]["shape"].as_array().unwrap().len(), 3);
}

/// Two, three and six rooms, one a line, also used to test how the game draws
/// them. A changed cave needs a new generator number, or saves replay wrongly.
#[test]
fn drawn_caves_keep_their_exact_walls_in_this_generator() {
    let kept: Vec<_> = include_str!("drawn.json")
        .lines()
        .map(|line| line.trim_end_matches(','))
        .filter(|line| line.starts_with('{'))
        .collect();
    assert_eq!(kept.len(), 3);
    for (rooms, kept) in [2, 3, 6].into_iter().zip(kept) {
        let level = Level::build("random", &random(rooms), 7);
        assert_eq!(json!(level.view()).to_string(), kept, "{rooms} rooms");
    }
}

#[test]
fn the_example_line_leaves_space_for_pip_at_spikes_and_bends() {
    for spec in every_room().filter(|spec| spec.mover == MoverKind::None) {
        for seed in 1..=24 {
            let level = single(&spec, seed);
            let path = guide::example_path(&level).unwrap();
            assert_eq!(path[0], level.start);
            for leg in path.windows(2) {
                for wall in &level.walls {
                    let distance = between(leg[0], leg[1], wall.a, wall.b);
                    assert!(
                        distance >= RADIUS,
                        "{spec:?}, seed {seed}: {leg:?}, {wall:?}, gap {distance}"
                    );
                }
            }
        }
    }
}
