//! The eight kinds of room. Each starts at its entrance door, centred on
//! (0, 0), and ends at its exit door. A climb and the matching drop share
//! one drawing, flipped top to bottom.
//!
//! Two draws shape a room. `form` depends on the stamp alone and settles
//! what makes the room recognisable, such as which way it bends. `vary`
//! changes with every cave and only stretches the measurements.

use super::super::cave::{draws, RADIUS};
use super::geometry::{between, cross, dot, left, length, offset, sub, to_segment};
use super::mover::CLEAR;
use super::plan::mix;
use super::{Face, HazardKind, Kind, Mover, MoverKind, Point, RoomSpec, DOOR};

#[cfg(test)]
mod tests;

type Draw<'a> = &'a mut dyn FnMut(f32) -> f32;
type Spike = (Side, usize, [Point; 3]);

/// Clear space kept at both ends of every room, on either side of a gate.
const DOORSTEP: f32 = 10.0;
/// How far a long wall may wander back into the rock. Its pieces are at least
/// 9 long, so no joint bends by 5 degrees.
const ROUGH: f32 = 0.35;
/// The widest arc in a bend of an easy room. The lanes there are about as wide,
/// so an arc takes nothing from the narrowest place.
const BEND: f32 = 11.0;
/// Room left beyond the tip at each difficulty.
const SPARE: [f32; 3] = [6.0, 4.6, CLEAR];

/// The two sides of the way through. Both run from entrance to exit, with
/// open space on the left of the floor side and the right of the roof side.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) enum Side {
    Floor,
    Roof,
}

impl Side {
    fn open(self, a: Point, b: Point) -> Point {
        match self {
            Self::Floor => left(a, b),
            Self::Roof => left(b, a),
        }
    }

    fn spike(self, a: Point, b: Point, base: Point, depth: f32, half_width: f32) -> [Point; 3] {
        let along = sub(b, a);
        let half = half_width / length(along);
        [
            offset(base, along, -half),
            offset(base, self.open(a, b), depth),
            offset(base, along, half),
        ]
    }
}

/// One end of a wall that the room leaves clear even at its narrowest.
#[derive(Clone, Copy, Debug)]
enum Reserve {
    Start(usize),
    End(usize),
}

/// A gate across one leg of the path, just after it reverses.
#[derive(Debug)]
pub(super) struct Turn {
    pub leg: usize,
    pub span: [Point; 2],
}

#[derive(Debug)]
pub(super) struct Draft {
    floor: Vec<Point>,
    roof: Vec<Point>,
    /// Floor and roof, respectively. Mirroring exchanges the two.
    reserves: [Reserve; 2],
    pub islands: Vec<Vec<Point>>,
    pub path: Vec<Point>,
    pub turns: Vec<Turn>,
    pub mover: Option<Mover>,
    pub hazard: Option<[Point; 3]>,
}

impl Draft {
    pub fn new(spec: &RoomSpec, seed: u32) -> Self {
        let mut form = draws(mix(spec.stamp, 0, b"FORM"));
        let mut vary = draws(mix(seed, spec.stamp, b"VARY"));
        let mut draft = Self::outline(spec, &mut form, &mut vary);
        draft.decorate(spec, &mut vary);
        draft
    }

    fn outline(spec: &RoomSpec, form: Draw, vary: Draw) -> Self {
        let mut draft = match spec.kind {
            Kind::Hall if spec.first_steps() => mounds(form, vary),
            Kind::Hall => hall(spec, form, vary),
            Kind::Passage => passage(spec, form, vary),
            Kind::ShaftUp => shaft(spec, vary),
            Kind::ShaftDown if spec.first_steps() => slide(vary).flip(),
            Kind::ShaftDown => shaft(spec, vary).flip(),
            Kind::HookUp if spec.first_steps() => lean(vary),
            Kind::HookUp => hook(spec, vary),
            Kind::HookDown if spec.first_steps() => lean(vary).flip(),
            Kind::HookDown => hook(spec, vary).flip(),
            Kind::Zigzag if spec.first_steps() => ramp(vary),
            Kind::Zigzag => zigzag(spec, vary),
            Kind::Cavern => cavern(spec, form, vary),
            Kind::Random => unreachable!("resolved kind"),
        };
        // These read just as well upside down. Their stamp decides.
        let either_way = matches!(spec.kind, Kind::Hall | Kind::Zigzag | Kind::Cavern);
        if either_way && form(1.0) < 0.5 {
            draft = draft.flip();
        }
        // A cavern is open space, with no wall that leads the way.
        if spec.first_steps() && spec.kind != Kind::Cavern {
            draft.round_bends(spec.hazard != HazardKind::None);
        }
        let phase = vary(1.0);
        draft.mover = draft.mover.map(|mover| mover.timed(spec.difficulty, phase));
        draft
    }

    pub fn chain(&self, side: Side) -> &[Point] {
        match side {
            Side::Floor => &self.floor,
            Side::Roof => &self.roof,
        }
    }

    pub fn exit(&self) -> Point {
        self.path[self.path.len() - 1]
    }

    /// Lowest and highest wall, from the entrance.
    pub fn heights(&self) -> [f32; 2] {
        let y = |chain: &[Point], pick: fn(f32, f32) -> f32| {
            chain.iter().map(|p| p[1]).fold(chain[0][1], pick)
        };
        [y(&self.floor, f32::min), y(&self.roof, f32::max)]
    }

    fn flip(mut self) -> Self {
        std::mem::swap(&mut self.floor, &mut self.roof);
        self.reserves.swap(0, 1);
        for chain in [&mut self.floor, &mut self.roof, &mut self.path] {
            for p in chain {
                p[1] = -p[1];
            }
        }
        for island in &mut self.islands {
            // A mirrored outline runs the other way around.
            island.reverse();
            for p in island {
                p[1] = -p[1];
            }
        }
        for turn in &mut self.turns {
            for p in &mut turn.span {
                p[1] = -p[1];
            }
        }
        if let Some(mover) = &mut self.mover {
            for p in [&mut mover.a, &mut mover.b, &mut mover.travel] {
                p[1] = -p[1];
            }
        }
        self
    }

    /// Replace each corner that faces her with an arc, so that a bot slides
    /// into the new direction for free. A spike keeps its straight wall.
    fn round_bends(&mut self, spiked: bool) {
        let [floor, roof] = &mut self.reserves;
        for (side, chain, reserve) in [
            (Side::Floor, &mut self.floor, floor),
            (Side::Roof, &mut self.roof, roof),
        ] {
            let (Reserve::Start(kept) | Reserve::End(kept)) = reserve;
            let share = |i: usize| {
                let len = length(sub(chain[i + 1], chain[i]));
                if spiked && i == *kept {
                    (len - 7.6).max(0.0) * 0.5
                } else {
                    len * 0.35
                }
            };
            let mut smooth = vec![chain[0]];
            let mut at = 0;
            for i in 1..chain.len() - 1 {
                let corner = [chain[i - 1], chain[i], chain[i + 1]];
                arc(&mut smooth, side, corner, share(i - 1).min(share(i)));
                if i == *kept {
                    at = smooth.len() - 1;
                }
            }
            smooth.push(chain[chain.len() - 1]);
            *kept = at;
            *chain = smooth;
        }
    }

    /// Room to grow a spike at `p` before it meets the other side, an
    /// island, a moving obstacle or a gate.
    fn room_at(&self, p: Point, side: Side) -> f32 {
        let opposite = match side {
            Side::Floor => &self.roof,
            Side::Roof => &self.floor,
        };
        let walls = opposite.windows(2).map(|w| to_segment(p, w[0], w[1]));
        let islands = self.islands.iter().flat_map(|island| {
            (0..island.len()).map(move |i| to_segment(p, island[i], island[(i + 1) % island.len()]))
        });
        let turns = self
            .turns
            .iter()
            .map(|turn| to_segment(p, turn.span[0], turn.span[1]));
        let mover = self.mover.iter().map(|mover| mover.reach_from(p));
        walls
            .chain(islands)
            .chain(turns)
            .chain(mover)
            .fold(f32::INFINITY, f32::min)
    }

    /// A wall on a return leg can approach either door even when it is
    /// several bends away. Keep the whole triangle outside both approaches.
    fn clear_of_doors(&self, [a, tip, b]: [Point; 3]) -> bool {
        [self.path[0], self.exit()].into_iter().all(|[x, y]| {
            let (low, high) = ([x, y - DOOR], [x, y + DOOR]);
            [a, tip, b].iter().all(|p| (p[0] - x).abs() >= DOORSTEP)
                || [(a, tip), (tip, b), (a, b)]
                    .into_iter()
                    .all(|(p, q)| between(p, q, low, high) >= DOORSTEP)
        })
    }

    /// A two-unit spike fits the reserved end of every room. Its narrower
    /// base leaves the same 2.5 units to the corner as the usual 4.7 - 2.2.
    /// This placement needs neither a lucky draw nor another search.
    fn reserved_spike(&self, spec: &RoomSpec) -> Spike {
        let (side, reserve) = match spec.hazard {
            HazardKind::Ice => (Side::Roof, self.reserves[1]),
            _ => (Side::Floor, self.reserves[0]),
        };
        let chain = self.chain(side);
        let (i, from, to) = match reserve {
            Reserve::Start(i) => (i, chain[i], chain[i + 1]),
            Reserve::End(i) => (i, chain[i + 1], chain[i]),
        };
        let along = sub(to, from);
        let base = offset(from, along, 3.75 / length(along));
        let shape = side.spike(chain[i], chain[i + 1], base, 2.0, 1.25);
        debug_assert!(length(along) >= 7.5);
        debug_assert!(self.room_at(base, side) >= spec.difficulty.of(SPARE) + 2.0);
        debug_assert!(self.clear_of_doors(shape));
        (side, i, shape)
    }

    /// One natural spike. Ice hangs from a roof, magma rises from a floor and
    /// thorns take any wall. No point of a spike is further from the middle of
    /// its base than its depth, so a base with `depth + spare` of room
    /// leaves at least `spare` to pass, whatever the shape around it.
    fn place_hazard(&self, spec: &RoomSpec, vary: Draw) -> Option<Spike> {
        let (first, place) = (vary(1.0), vary(1.0));
        let wanted = match spec.hazard {
            HazardKind::None => return None,
            HazardKind::Ice => Some(Face::Roof),
            HazardKind::Magma => Some(Face::Floor),
            HazardKind::Thorns => None,
            HazardKind::Random => unreachable!("resolved hazard"),
        };
        let spare = spec.difficulty.of(SPARE);
        let mut sites = Vec::new();
        for side in [Side::Floor, Side::Roof] {
            let chain = self.chain(side);
            // The first and last walls belong to the doors.
            for i in 1..chain.len() - 2 {
                let (a, b) = (chain[i], chain[i + 1]);
                let len = length(sub(b, a));
                let open = side.open(a, b);
                if len < 8.0 || wanted.is_some_and(|face| face != Face::of(open)) {
                    continue;
                }
                sites.push((side, i, a, b, len));
            }
        }
        let start = (first * sites.len() as f32) as usize;
        // A shutter and a turn can block the same fraction of every wall.
        // Keep the original draw when it fits. Check the two ends of the
        // usable stretch and its middle without drawing another random value.
        let preferred = [place, 0.0, 1.0, 0.5].into_iter().find_map(|position| {
            (0..sites.len()).find_map(|k| {
                let (side, i, a, b, len) = sites[(start + k) % sites.len()];
                let margin = (len * 0.5).min(4.7);
                let along = (margin + position * (len - 2.0 * margin)) / len;
                let base = offset(a, sub(b, a), along);
                let depth = (self.room_at(base, side) - spare).min(6.5);
                if depth < 2.0 {
                    return None;
                }
                Some((side, i, side.spike(a, b, base, depth, depth.min(2.2))))
            })
        });
        Some(preferred.unwrap_or_else(|| self.reserved_spike(spec)))
    }

    /// Keep the original breaks in the rock (and random draws) even if an
    /// obstacle must move away from a door. Spike edges are always shorter
    /// than the 18 units needed for a break.
    fn decorate(&mut self, spec: &RoomSpec, vary: Draw) {
        let proposed = self.place_hazard(spec, vary);
        let repair = proposed
            .filter(|&(_, _, shape)| !self.clear_of_doors(shape))
            .map(|_| self.reserved_spike(spec));
        self.hazard = repair.or(proposed).map(|(_, _, shape)| shape);
        for (side, chain, reserve) in [
            (Side::Floor, &mut self.floor, self.reserves[0]),
            (Side::Roof, &mut self.roof, self.reserves[1]),
        ] {
            let mut rough = Vec::with_capacity(chain.len() * 2);
            for (i, ends) in chain.windows(2).enumerate() {
                let (a, b) = (ends[0], ends[1]);
                let here = |&(s, wall, _): &Spike| s == side && wall == i;
                rough.push(a);
                let start = rough.len();
                if let Some((_, _, shape)) = proposed.filter(here) {
                    roughen(&mut rough, side, a, shape[0], vary);
                    if repair.is_none() {
                        rough.extend(shape);
                    }
                    roughen(&mut rough, side, shape[2], b, vary);
                } else {
                    roughen(&mut rough, side, a, b, vary);
                }
                if let Some((_, _, shape)) = repair.filter(here) {
                    // The reserve ends 5 units from its corner. The first
                    // break is at least 9 units from either end.
                    let at = match reserve {
                        Reserve::Start(_) => start,
                        Reserve::End(_) => rough.len(),
                    };
                    rough.splice(at..at, shape);
                }
            }
            rough.push(chain[chain.len() - 1]);
            *chain = rough;
        }
    }
}

/// Go around a corner that faces the open side, starting at most `reach`
/// before it. Between two pieces the wall bends by no more than 5 degrees.
fn arc(chain: &mut Vec<Point>, side: Side, [a, p, b]: [Point; 3], reach: f32) {
    const SIN_5: f32 = 0.087_155_74;
    // A smaller step keeps the last piece longer than nothing.
    const COS_4_5: f32 = 0.996_917_3;
    const SIN_4_5: f32 = 0.078_459_1;
    let unit = |a, b| {
        let d = sub(b, a);
        offset([0.0; 2], d, 1.0 / length(d))
    };
    let (from, to) = (unit(a, p), unit(p, b));
    let sign = match side {
        Side::Floor => 1.0,
        Side::Roof => -1.0,
    };
    let sharp = |d: Point| sign * cross(d, to) > SIN_5 || dot(d, to) < 0.0;
    let half = sign * cross(from, to) / (1.0 + dot(from, to));
    let radius = BEND.min(reach / half);
    if half <= 0.0 || !sharp(from) || radius <= RADIUS {
        chain.push(p);
        return;
    }
    let turned = |[x, y]: Point| {
        let sin = sign * SIN_4_5;
        [x * COS_4_5 - y * sin, x * sin + y * COS_4_5]
    };
    let start = offset(p, from, -radius * half);
    let centre = offset(start, side.open(a, p), radius);
    let (mut direction, mut arm) = (from, sub(start, centre));
    chain.push(start);
    while sharp(direction) {
        (direction, arm) = (turned(direction), turned(arm));
        chain.push(offset(centre, arm, 1.0));
    }
    chain.push(offset(p, to, radius * half));
}

/// Long straight walls only move back into the rock, so no gap shrinks.
fn roughen(rough: &mut Vec<Point>, side: Side, a: Point, b: Point, vary: Draw) {
    let along = sub(b, a);
    let len = length(along);
    if len >= 18.0 {
        let open = side.open(a, b);
        let pieces = (len / 9.0) as usize;
        for k in 1..pieces {
            let p = offset(a, along, k as f32 / pieces as f32);
            rough.push(offset(p, open, -vary(ROUGH)));
        }
    }
}

/// Both sides from the entrance into a corridor of this half height.
fn enter(half: f32) -> [Vec<Point>; 2] {
    [-1.0, 1.0].map(|side| {
        vec![
            [0.0, side * DOOR],
            [6.0, side * DOOR],
            [DOORSTEP, side * half],
        ]
    })
}

/// The matching way out of a corridor, to a door centred on `end`.
fn leave(floor: &mut Vec<Point>, roof: &mut Vec<Point>, end: Point, half: f32) {
    let [x, y] = end;
    for (chain, side) in [(floor, -1.0), (roof, 1.0)] {
        chain.extend([
            [x - DOORSTEP, y + side * half],
            [x - 6.0, y + side * DOOR],
            [x, y + side * DOOR],
        ]);
    }
}

/// In at the bottom, straight up between two walls, and out at the top.
fn shaft(spec: &RoomSpec, vary: Draw) -> Draft {
    let level = spec.difficulty;
    let half = level.of([6.2, 5.0, 3.9]) + vary(level.of([1.0, 0.4, 0.4]));
    let climb = level.of([44.0, 56.0, 68.0]) + vary(level.of([20.0, 14.0, 14.0]));
    // At least 12 units of rock hide a shutter behind the left wall.
    let west = 12.0 + vary(6.0);
    let east = west + 2.0 * half;
    let end = [east + 12.0, climb];

    let [mut floor, mut roof] = enter(half);
    floor.extend([[east, -half], [east, climb - half]]);
    roof.extend([[west, half], [west, climb + half]]);
    leave(&mut floor, &mut roof, end, half);

    let place = vary(1.0);
    let mover = match spec.mover {
        MoverKind::None => None,
        // A ledge that rides the left wall and leaves the right side open.
        MoverKind::Lift => {
            let y = half + 8.0 + 2.0 * place;
            let reach = (2.0 * half - CLEAR).min(8.0);
            let rise = (climb - 2.0 * half - 20.0).min(20.0);
            Some(Mover::lift(
                [west - 2.0, y],
                [west + reach - 1.1, y],
                rise,
                true,
            ))
        }
        MoverKind::Shutter => {
            let y = half + 12.0 + place * (climb - 2.0 * half - 24.0);
            Some(Mover::shutter([west, y], [1.0, 0.0], 2.0 * half))
        }
        _ => unreachable!("validated mover"),
    };
    Draft {
        floor,
        roof,
        // The mover stays in the vertical stretch between these two bends.
        reserves: [Reserve::End(2), Reserve::Start(4)],
        islands: vec![],
        path: vec![[0.0, 0.0], [west + half, 0.0], [west + half, climb], end],
        turns: vec![],
        mover,
        hazard: None,
    }
}

/// The first way down that a bot meets, drawn as a way up. It slants, so one
/// that flies on to the right slides along the roof and finds out about down.
fn slide(vary: Draw) -> Draft {
    let half = 6.0 + vary(0.4);
    let width = 14.0 + vary(2.0);
    // Past the doorstep, so the corner where the drop starts has no lip.
    let west = 11.0 + vary(4.0);
    let climb = 32.0 + vary(10.0);
    // From a steep drop to a long slant.
    let run = climb * (0.45 + vary(0.35));
    let end = [west + width + run + 12.0, climb];

    let [mut floor, mut roof] = enter(half);
    floor.extend([[west + width, -half], [west + width + run, climb - half]]);
    roof.extend([[west, half], [west + run, climb + half]]);
    leave(&mut floor, &mut roof, end, half);

    let middle = west + width * 0.5;
    Draft {
        floor,
        roof,
        reserves: [Reserve::End(2), Reserve::Start(4)],
        islands: vec![],
        path: vec![[0.0, 0.0], [middle, 0.0], [middle + run, climb], end],
        turns: vec![],
        mover: None,
        hazard: None,
    }
}

/// The first U-turn that a bot meets. The way back leans, so one that only
/// knows how to climb slides back along the roof and finds out about left.
fn lean(vary: Draw) -> Draft {
    let half = 5.5 + vary(0.4);
    let width = 13.0 + vary(2.0);
    let west = 4.0 + vary(3.0);
    let back = 14.5 + vary(9.0);
    let top = 32.0 + vary(10.0);
    leaning(half, west, width, [back, top])
}

/// An easy zigzag. One long shelf slopes back, less steeply than the U-turn.
fn ramp(vary: Draw) -> Draft {
    let half = 5.5 + vary(0.4);
    let west = 4.0 + vary(3.0);
    let back = 22.0 + vary(6.0);
    let top = 24.0 + vary(6.0);
    let lane = 8.0 + vary(1.0);
    let width = (lane * length([back, top]) + 2.0 * half * back) / top;
    leaning(half, west, width, [back, top])
}

/// To the right, back to the left up a slope, then to the right again.
fn leaning(half: f32, west: f32, width: f32, [back, top]: Point) -> Draft {
    let east = west + width + back;
    let end = [east + 6.0, top];

    let [mut floor, mut roof] = enter(half);
    floor.extend([[east, -half], [west + width, top - half]]);
    roof.extend([[east - width, half], [west, top + half]]);
    leave(&mut floor, &mut roof, end, half);

    // Both walls of the way back run parallel, the roof side one higher up.
    let gate = |share: f32| {
        let y = share * top - half;
        let right = east - back * share;
        let left = right - width + back * 2.0 * half / top;
        Turn {
            leg: 1,
            span: [[left, y], [right, y]],
        }
    };
    Draft {
        floor,
        roof,
        reserves: [Reserve::End(2), Reserve::Start(4)],
        islands: vec![],
        path: vec![
            [0.0, 0.0],
            [east - width * 0.5, 0.0],
            [west + width * 0.5, top],
            end,
        ],
        turns: vec![gate(0.45), gate(0.85)],
        mover: None,
        hazard: None,
    }
}

/// Forward, up, back the way it came, up again and forward to the exit.
fn hook(spec: &RoomSpec, vary: Draw) -> Draft {
    let level = spec.difficulty;
    let half = level.of([5.5, 4.5, 3.6]) + vary(0.4);
    let width = 2.0 * half;
    let west = 4.0 + vary(3.0);
    // The stretch flown backwards, between the two climbs.
    let back = level.of([14.5, 20.0, 26.0]) + vary(8.0);
    let east = west + width + back;
    // The doors can be taller than the corridor. Keep rock between both.
    let outer = half.max(DOOR);
    let middle = half + outer + 4.0 + vary(4.0);
    let top = middle + half + outer + 4.0 + vary(4.0);
    let end = [east + 6.0, top];

    let [mut floor, mut roof] = enter(half);
    floor.extend([
        [east, -half],
        [east, middle + half],
        [west + width, middle + half],
        [west + width, top - half],
    ]);
    roof.extend([
        [east - width, half],
        [east - width, middle - half],
        [west, middle - half],
        [west, top + half],
    ]);
    leave(&mut floor, &mut roof, end, half);

    let (low, place) = (vary(1.0) < 0.5, vary(1.0));
    let mover = match spec.mover {
        MoverKind::None => None,
        // Only the outer corridors have deep rock behind them.
        MoverKind::Shutter if low => {
            let x = 13.5 + place * (east - width - 17.0);
            Some(Mover::shutter([x, -half], [0.0, 1.0], width))
        }
        MoverKind::Shutter => {
            let x = west + width + 3.5 + place * (back - 11.0);
            Some(Mover::shutter([x, top + half], [0.0, -1.0], width))
        }
        _ => unreachable!("validated mover"),
    };
    let gate = |leg, x: f32, y| Turn {
        leg,
        span: [[x, y], [x + width, y]],
    };
    Draft {
        floor,
        roof,
        // At the outer corners the shutter axis is at least width + 3.5
        // away. Even at width 7.2 this leaves 7.2 + 3.5 - 3.75 - 1.2 = 5.75.
        reserves: [Reserve::End(2), Reserve::Start(6)],
        islands: vec![],
        path: vec![
            [0.0, 0.0],
            [east - half, 0.0],
            [east - half, middle],
            [west + half, middle],
            [west + half, top],
            end,
        ],
        turns: vec![
            gate(1, east - width, middle * 0.5),
            gate(3, west, (middle + top) * 0.5),
        ],
        mover,
        hazard: None,
    }
}

/// Climb around shelves that reach out from either wall in turn.
fn zigzag(spec: &RoomSpec, vary: Draw) -> Draft {
    let level = spec.difficulty;
    let shelf = level.of([14.0, 17.0, 20.0]) + vary(4.0);
    let gap = level.of([12.0, 9.5, 7.5]) + vary(0.6);
    let west = DOORSTEP;
    let east = west + shelf + gap;
    // Undersides and tops of the shelves, from the bottom up.
    let first = [DOOR, DOOR + 4.0 + vary(1.5)];
    let low = first[1] + gap;
    let second = [low, low + 4.0 + vary(1.5)];
    let third = second[1] + gap;
    let end = [east + DOORSTEP, third + DOOR + 3.0 + vary(6.0)];

    let floor = vec![
        [0.0, -DOOR],
        [east, -DOOR],
        [east, second[0]],
        [west + gap, second[0]],
        [west + gap, second[1]],
        [east, second[1]],
        [east, end[1] - DOOR],
        [end[0], end[1] - DOOR],
    ];
    // Above the last shelf there is solid rock, not a blind alley.
    let roof = vec![
        [0.0, DOOR],
        [west + shelf, DOOR],
        [west + shelf, first[1]],
        [west, first[1]],
        [west, third],
        [west + shelf, third],
        [west + shelf, end[1] + DOOR],
        [end[0], end[1] + DOOR],
    ];

    let place = vary(1.0);
    let mover = match spec.mover {
        MoverKind::None => None,
        MoverKind::Shutter => {
            let x = west + 4.0 + place * (shelf - 7.0);
            Some(Mover::shutter([x, -DOOR], [0.0, 1.0], 2.0 * DOOR))
        }
        _ => unreachable!("validated mover"),
    };
    let right = west + shelf + gap * 0.5;
    let near = west + gap * 0.5;
    let lower = (first[1] + second[0]) * 0.5;
    let upper = (second[1] + third) * 0.5;
    let gate = |leg, x: f32, [under, over]: [f32; 2]| {
        let y = (under + over) * 0.5;
        Turn {
            leg,
            span: [[x, y], [x + gap, y]],
        }
    };
    Draft {
        floor,
        roof,
        // Above the shutter, on the two shelves beyond the last turn.
        reserves: [Reserve::End(4), Reserve::Start(4)],
        islands: vec![],
        path: vec![
            [0.0, 0.0],
            [right, 0.0],
            [right, lower],
            [near, lower],
            [near, upper],
            [right, upper],
            [right, end[1]],
            end,
        ],
        turns: vec![gate(1, west + shelf, first), gate(3, west, second)],
        mover,
        hazard: None,
    }
}

/// A long crawl through bends, with one level stretch near the middle.
fn passage(spec: &RoomSpec, form: Draw, vary: Draw) -> Draft {
    let level = spec.difficulty;
    // Measured upright, a sloping corridor needs a little more height.
    let half = 1.1 * (level.of([5.6, 3.8, 3.1]) + vary(0.3));
    let reach = level.of([44.0, 76.0, 88.0]) + vary(16.0);
    // A bot meets the easy one straight after its first shaft, still learning
    // to brake. Gentle bends give it room for that.
    let slope = level.of([0.6, 1.0, 1.0]);
    let bends = (reach / 10.0) as usize;
    let step = reach / bends as f32;
    let rest = bends / 2;

    let [mut floor, mut roof] = enter(half);
    let mut path = vec![[0.0, 0.0], [DOORSTEP, 0.0]];
    let mut y = 0.0;
    let mut level_y = 0.0;
    for i in 0..bends {
        let lean = match form(1.0) {
            _ if i == rest => 0.0,
            roll if roll < 0.2 => 0.0,
            roll if roll < 0.6 => 1.0,
            _ => -1.0,
        };
        if i == rest {
            level_y = y;
        }
        // Never steeper than one in two.
        y += lean * slope * (3.4 + vary(1.6));
        let x = DOORSTEP + (i + 1) as f32 * step;
        path.push([x, y]);
        if i + 1 < bends {
            floor.push([x, y - half]);
            roof.push([x, y + half]);
        }
    }
    let end = [reach + 2.0 * DOORSTEP, y];
    leave(&mut floor, &mut roof, end, half);
    path.push(end);

    let up = vary(1.0) < 0.5;
    let mover = match spec.mover {
        MoverKind::None => None,
        MoverKind::Shutter => {
            let side = if up { 1.0 } else { -1.0 };
            let x = DOORSTEP + (rest as f32 + 0.5) * step;
            Some(Mover::shutter(
                [x, level_y - side * half],
                [0.0, side],
                2.0 * half,
            ))
        }
        _ => unreachable!("validated mover"),
    };
    Draft {
        floor,
        roof,
        // The first bend is at least two stretches before the shutter.
        reserves: [Reserve::Start(2), Reserve::Start(2)],
        islands: vec![],
        path,
        turns: vec![],
        mover,
        hazard: None,
    }
}

/// An easy hall. One mound rises from the floor and one hangs from the roof,
/// and their slopes lead her over the first and under the second.
fn mounds(form: Draw, vary: Draw) -> Draft {
    let opening = 13.0 + vary(1.5);
    let rise = 11.0 + vary(6.0);
    let run = rise * (0.6 + vary(0.4));
    let crest = 4.0 + vary(3.0);
    let bottom = -(9.0 + vary(4.0));
    let top = bottom + rise + opening;

    let foot = DOORSTEP + 7.0;
    let over = [foot + run, foot + run + crest];
    // The slopes between the two mounds run parallel, this far apart.
    let apart = 12.5 * length([rise, run]) / rise;
    let low = over[1] + run * (rise - opening) / rise + apart;
    let under = [low, low + crest];
    let wall = under[1] + 14.0;
    let end = [wall + DOORSTEP, bottom + DOOR + form(8.0)];

    let floor = vec![
        [0.0, -DOOR],
        [DOORSTEP, -DOOR],
        [DOORSTEP + 3.0, bottom],
        [foot, bottom],
        [over[0], bottom + rise],
        [over[1], bottom + rise],
        [over[1] + run, bottom],
        [under[1], bottom],
        [wall, end[1] - DOOR],
        [end[0], end[1] - DOOR],
    ];
    let roof = vec![
        [0.0, DOOR],
        [DOORSTEP, DOOR],
        [DOORSTEP + 3.0, top],
        [under[0] - run, top],
        [under[0], bottom + opening],
        [under[1], bottom + opening],
        [wall, end[1] + DOOR],
        [end[0], end[1] + DOOR],
    ];
    Draft {
        floor,
        roof,
        reserves: [Reserve::End(5), Reserve::Start(3)],
        islands: vec![],
        path: vec![
            [0.0, 0.0],
            [DOORSTEP, 0.0],
            [over[0], top - opening * 0.5],
            [over[1], top - opening * 0.5],
            [under[0], bottom + opening * 0.5],
            [under[1], bottom + opening * 0.5],
            [wall, end[1]],
            end,
        ],
        turns: vec![],
        mover: None,
        hazard: None,
    }
}

/// Over a block on the floor, then under one hanging from the roof.
fn hall(spec: &RoomSpec, form: Draw, vary: Draw) -> Draft {
    let level = spec.difficulty;
    let opening = level.of([13.0, 10.0, 7.5]) + vary(0.6);
    let height = level.of([30.0, 34.0, 38.0]) + vary(4.0);
    let side = opening.max(8.5);
    let between = opening.max(11.0);
    let block = 6.0;

    let first = DOORSTEP + side;
    let second = first + block + between;
    let wall = second + block + side;
    let bottom = -(10.0 + vary(4.0));
    let top = bottom + height;
    let end = [wall + DOORSTEP, bottom + 7.0 + form(1.0) * (height - 14.0)];

    let floor = vec![
        [0.0, -DOOR],
        [DOORSTEP, -DOOR],
        [DOORSTEP, bottom],
        [first, bottom],
        [first, top - opening],
        [first + block, top - opening],
        [first + block, bottom],
        [wall, bottom],
        [wall, end[1] - DOOR],
        [end[0], end[1] - DOOR],
    ];
    let roof = vec![
        [0.0, DOOR],
        [DOORSTEP, DOOR],
        [DOORSTEP, top],
        [second, top],
        [second, bottom + opening],
        [second + block, bottom + opening],
        [second + block, top],
        [wall, top],
        [wall, end[1] + DOOR],
        [end[0], end[1] + DOOR],
    ];

    let middle = first + block + between * 0.5;
    let mover = match spec.mover {
        MoverKind::None => None,
        MoverKind::Shutter => {
            let x = first + block * 0.5;
            Some(Mover::shutter([x, top], [0.0, -1.0], opening))
        }
        MoverKind::Drifter => {
            let y = (bottom + top) * 0.5 - 8.0;
            Some(Mover::drifter([middle, y], [0.0, 16.0]))
        }
        _ => unreachable!("validated mover"),
    };
    let over = top - opening * 0.5;
    let under = bottom + opening * 0.5;
    let near = DOORSTEP + side * 0.5;
    let far = wall - side * 0.5;
    Draft {
        floor,
        roof,
        // Outside the blocks. Movers stay over or between them.
        reserves: [Reserve::End(2), Reserve::Start(6)],
        islands: vec![],
        path: vec![
            [0.0, 0.0],
            [near, 0.0],
            [near, over],
            [middle, over],
            [middle, under],
            [far, under],
            [far, end[1]],
            end,
        ],
        turns: vec![],
        mover,
        hazard: None,
    }
}

/// A space wider and taller than the screen. Three floating rocks leave a
/// choice of lines, all of them wide enough.
fn cavern(spec: &RoomSpec, form: Draw, vary: Draw) -> Draft {
    const BUMP: f32 = 7.0;
    const KNOTS: usize = 6;
    let level = spec.difficulty;
    let lane = level.of([13.0, 10.5, 8.5]);
    let width = 104.0 + vary(8.0);
    let height = 66.0 + vary(12.0);
    let bottom = -(12.0 + form(10.0));
    let top = bottom + height;
    let end = [width, top - 12.0 - form(10.0)];
    let far = width - DOORSTEP;

    let mut floor = vec![[0.0, -DOOR], [DOORSTEP, -DOOR], [DOORSTEP, bottom + 6.0]];
    let mut roof = vec![[0.0, DOOR], [DOORSTEP, DOOR], [DOORSTEP, top - 6.0]];
    for i in 0..KNOTS {
        let along = i as f32 / (KNOTS - 1) as f32;
        let x = DOORSTEP + 6.0 + along * (far - DOORSTEP - 12.0);
        floor.push([x, bottom + vary(BUMP)]);
        roof.push([x, top - vary(BUMP)]);
    }
    floor.extend([
        [far, bottom + 6.0],
        [far, end[1] - DOOR],
        [width, end[1] - DOOR],
    ]);
    roof.extend([
        [far, top - 6.0],
        [far, end[1] + DOOR],
        [width, end[1] + DOOR],
    ]);

    // Split the space into quarters with a rock on each inner line. Size
    // the rocks from what is left after reserving a lane on every side.
    let quarter = (far - DOORSTEP) / 4.0;
    let across = (quarter - lane.max(10.8)) * 0.5;
    let spare = (height - 2.0 * BUMP) * 0.5 - lane;
    let tall = 0.7 * spare;
    let middle = (bottom + top) * 0.5;
    let second = if form(1.0) < 0.5 { 1.0 } else { -1.0 };
    let mut islands = Vec::with_capacity(3);
    let mut path = vec![[0.0, 0.0], [DOORSTEP + (quarter - across) * 0.5, 0.0]];
    for (i, shift) in [1.0, second, -1.0].into_iter().enumerate() {
        let x = DOORSTEP + (i + 1) as f32 * quarter;
        let y = middle + shift * 0.3 * spare;
        // Clockwise, so open space stays on the left of every wall.
        let corners = [
            [-1.0, -0.5],
            [-1.0, 0.5],
            [0.0, 1.0],
            [1.0, 0.5],
            [1.0, -0.5],
            [0.0, -1.0],
        ];
        islands.push(
            corners
                .iter()
                .map(|[dx, dy]| {
                    let size = 0.85 + vary(0.15);
                    [x + dx * across * size, y + dy * tall * size]
                })
                .collect(),
        );
        // Pass on the roomier side, halfway to the ground or the roof.
        let edge = middle - shift * (spare + lane);
        let pass = (edge + y - shift * tall) * 0.5;
        let next = if i == 2 {
            far - (quarter - across) * 0.5
        } else {
            x + quarter * 0.5
        };
        let before = path[path.len() - 1][0];
        path.extend([[before, pass], [next, pass]]);
    }
    let last = path[path.len() - 1][0];
    path.extend([[last, end[1]], end]);

    let mover = match spec.mover {
        MoverKind::None => None,
        MoverKind::Drifter => Some(Mover::drifter(
            [DOORSTEP + 1.5 * quarter, middle - 9.0],
            [0.0, 18.0],
        )),
        // A floating ledge between the entrance and the first rock.
        MoverKind::Lift => {
            let x = path[1][0];
            Some(Mover::lift(
                [x - 2.4, middle - 7.0],
                [x + 2.4, middle - 7.0],
                14.0,
                false,
            ))
        }
        _ => unreachable!("validated mover"),
    };
    Draft {
        floor,
        roof,
        // The first full stretch over and under the island lanes.
        reserves: [Reserve::Start(3), Reserve::Start(3)],
        islands,
        path,
        turns: vec![],
        mover,
        hazard: None,
    }
}
