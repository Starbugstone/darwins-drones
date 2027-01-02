//! Stand the chosen rooms door to door and close them into one outline.

use super::geometry::{left, length, offset, sub};
use super::plan::mix;
use super::shapes::{Draft, Side};
#[cfg(test)]
use super::{plan::valid_room, MAX_ROOMS};
use super::{
    Difficulty, Face, Gate, Grid, Hazard, Level, Mover, Point, RoomPlan, RoomSpan, RoomSpec,
    RoutePoint, Wall, DOOR, MAX_GATES, MAX_RINGS, MAX_ROOM_ROUTE, MAX_ROUTE_POINTS, MAX_SIZE,
    MAX_TICKS, MAX_WALLS,
};
use crate::game::cave::RADIUS;
use crate::game::TICKS_PER_SECOND;
use std::ops::Range;

/// Level ground before the first room, and past the finish.
const LAUNCH: f32 = 14.0;
const LANDING: f32 = 8.0;
const START: f32 = 5.0;
/// Rock above and below the whole cave.
const MARGIN: f32 = 4.0;

/// Allow extra time for altitude changes and searching around islands.
/// Hooks and zigzags have three short legs, each with its own clock.
fn gate_ticks(spec: &RoomSpec) -> u32 {
    use super::Kind::*;
    let difficulty = match spec.difficulty {
        Difficulty::Easy => 0,
        Difficulty::Medium => 1,
        Difficulty::Hard => 2,
        Difficulty::Random => unreachable!("resolved room"),
    };
    let seconds = match spec.kind {
        Passage | Hall => 12 + 3 * difficulty,
        ShaftUp | ShaftDown => 18 + 3 * difficulty,
        Cavern => 27 + 3 * difficulty,
        HookUp | HookDown | Zigzag => 8 + 2 * difficulty,
        Random => unreachable!("resolved room"),
    };
    seconds * TICKS_PER_SECOND
}

/// Pip's centre may use this share of the clear height in a doorway. A turn
/// is the only way through, so whoever flies it has passed. With less than the
/// whole way, a bot flew on to the finish and none of it counted, because it
/// had brushed past an unseen edge. The easy rooms forgive that at doors too.
fn window(span: [Point; 2], level: Difficulty, turn: bool) -> [Point; 2] {
    if turn || level == Difficulty::Easy {
        return span;
    }
    let share = level.of([1.0, 0.7, 0.58]);
    let d = sub(span[1], span[0]);
    let len = length(d);
    let edge = (len * 0.5 - (len * 0.5 - RADIUS) * share) / len;
    [offset(span[0], d, edge), offset(span[1], d, -edge)]
}

struct Route {
    points: Vec<RoutePoint>,
}

impl Route {
    fn last(&self) -> RoutePoint {
        self.points[self.points.len() - 1]
    }

    fn reach(&self, [x, y]: Point) -> f32 {
        let last = self.last();
        last.s + length([x - last.x, y - last.y])
    }

    fn push(&mut self, p: Point) {
        let s = self.reach(p);
        // Some rooms put two bends at the same height. Skip the empty leg.
        if s - self.last().s > 0.01 {
            let [x, y] = p;
            self.points.push(RoutePoint { x, y, s });
        }
    }
}

pub(super) fn close(walls: &mut Vec<Wall>, points: &[Point]) -> Range<usize> {
    let first = walls.len();
    for (i, &a) in points.iter().enumerate() {
        let b = points[(i + 1) % points.len()];
        walls.push(Wall {
            a,
            b,
            face: Face::of(left(a, b)),
        });
    }
    first..walls.len()
}

impl Level {
    /// The cave flown by every pilot given this plan and cave seed.
    pub fn build(style: &str, plan: &RoomPlan, cave_seed: u32) -> Self {
        assert!(super::valid_plan(style, plan), "invalid room plan");
        let seed = mix(cave_seed, plan.seed, b"PLAN");
        Self::assemble(&plan.resolve(seed), seed)
    }

    /// The same rooms with the same walls as in `build`, down to a single
    /// one for a card. `None` unless there are 1 to 6 valid rooms.
    #[cfg(test)]
    pub fn preview(rooms: &[RoomSpec], plan_seed: u32, cave_seed: u32) -> Option<Self> {
        if !(1..=MAX_ROOMS).contains(&rooms.len()) || !rooms.iter().all(valid_room) {
            return None;
        }
        let seed = mix(cave_seed, plan_seed, b"PLAN");
        let rooms: Vec<_> = rooms.iter().map(|room| room.resolve(seed)).collect();
        Some(Self::assemble(&rooms, seed))
    }

    fn assemble(rooms: &[RoomSpec], seed: u32) -> Self {
        let level = Self::join(rooms, seed);
        debug_assert!(level.walls.len() <= MAX_WALLS && level.rings.len() <= MAX_RINGS);
        debug_assert!(level.gates.len() <= MAX_GATES && level.route.len() <= MAX_ROUTE_POINTS);
        debug_assert!(level.time_ticks <= MAX_TICKS);
        debug_assert!(level.size[0] <= MAX_SIZE[0] && level.size[1] <= MAX_SIZE[1]);
        level
    }

    /// Any number of rooms. Only practice has the limits above.
    pub(in crate::game) fn join(rooms: &[RoomSpec], seed: u32) -> Self {
        let drafts: Vec<_> = rooms.iter().map(|room| Draft::new(room, seed)).collect();

        // Follow the doors once to find how far the cave climbs and falls.
        let (mut low, mut high) = (-DOOR, DOOR);
        let mut door = [LAUNCH, 0.0];
        for draft in &drafts {
            let [bottom, top] = draft.heights();
            low = low.min(door[1] + bottom);
            high = high.max(door[1] + top);
            door = offset(door, draft.exit(), 1.0);
        }
        let size = [door[0] + LANDING, high - low + 2.0 * MARGIN];
        door = [LAUNCH, MARGIN - low];

        let start = [START, door[1] - DOOR + RADIUS];
        let mut floor = vec![[0.0, door[1] - DOOR]];
        let mut roof = vec![[0.0, door[1] + DOOR]];
        let mut islands = Vec::new();
        let mut route = Route {
            points: vec![RoutePoint {
                x: start[0],
                y: start[1],
                s: 0.0,
            }],
        };
        let (mut movers, mut hazards, mut gates) = (Vec::new(), Vec::new(), Vec::new());
        let mut spans = Vec::with_capacity(rooms.len());
        let mut limits = Vec::new();
        let mut pace_ticks = 0;

        for (room, (spec, draft)) in rooms.iter().zip(&drafts).enumerate() {
            let place = |p: &Point| offset(*p, door, 1.0);
            // The door before this room already supplied both first corners.
            floor.extend(draft.chain(Side::Floor)[1..].iter().map(place));
            roof.extend(draft.chain(Side::Roof)[1..].iter().map(place));
            islands.extend(
                draft
                    .islands
                    .iter()
                    .map(|island| island.iter().map(place).collect::<Vec<_>>()),
            );
            movers.extend(draft.mover.iter().map(|mover| Mover {
                a: place(&mover.a),
                b: place(&mover.b),
                room,
                ..mover.clone()
            }));
            hazards.extend(draft.hazard.iter().map(|shape| Hazard {
                kind: spec.hazard,
                shape: shape.map(|p| place(&p)),
                room,
            }));

            let first_gate = gates.len();
            route.push(place(&draft.path[0]));
            let entered = route.last().s;
            for (leg, ends) in draft.path.windows(2).enumerate() {
                for turn in draft.turns.iter().filter(|turn| turn.leg == leg) {
                    let span = turn.span.map(|p| place(&p));
                    let [a, b] = window(span, spec.difficulty, true);
                    gates.push(Gate {
                        a,
                        b,
                        span,
                        dir: [0.0, (ends[1][1] - ends[0][1]).signum()],
                        s: route.reach(offset(span[0], sub(span[1], span[0]), 0.5)),
                        room,
                        turn: true,
                    });
                }
                route.push(place(&ends[1]));
            }
            let end = place(&draft.exit());
            let span = [-DOOR, DOOR].map(|y| [end[0], end[1] + y]);
            let [a, b] = window(span, spec.difficulty, false);
            gates.push(Gate {
                a,
                b,
                span,
                dir: [1.0, 0.0],
                s: route.last().s,
                room,
                turn: false,
            });

            let distance = route.last().s - entered;
            debug_assert!(distance <= MAX_ROOM_ROUTE);
            // Preserve the reward scale for each 72 units plus longer bends.
            pace_ticks +=
                (9 + ((distance - 72.0).max(0.0) / 12.0).ceil() as u32) * TICKS_PER_SECOND;
            limits.resize(gates.len(), gate_ticks(spec));
            let [bottom, top] = draft.heights();
            spans.push(RoomSpan {
                spec: *spec,
                x: [door[0], end[0]],
                y: [door[1] + bottom, door[1] + top],
                gates: first_gate..gates.len(),
            });
            door = end;
        }

        floor.push([size[0], door[1] - DOOR]);
        roof.push([size[0], door[1] + DOOR]);
        // Along the floor, up the far end, then back under the roof.
        floor.extend(roof.into_iter().rev());
        let mut walls = Vec::with_capacity(MAX_WALLS);
        let mut rings = vec![close(&mut walls, &floor)];
        rings.extend(islands.iter().map(|island| close(&mut walls, island)));

        Self {
            size,
            start,
            navigation: crate::game::Navigation::UNASSISTED,
            grid: Grid::new(size, &walls),
            walls,
            rings,
            movers,
            hazards,
            gates,
            route: route.points,
            rooms: spans,
            time_ticks: limits.iter().sum(),
            pace_ticks,
            gate_ticks: limits,
        }
    }
}
