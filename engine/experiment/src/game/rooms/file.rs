//! A finished cave from a file. The monthly challenge flies in one, so its key
//! never comes near this code. Practice never reads a file.
//!
//! Walls, faces and the grid follow from the outlines. An error says what is
//! wrong but never gives a number from the cave, because it may reach a log.

use super::build::close;
use super::geometry::{between, length, offset, sub, to_segment};
use super::plan::{Difficulty, HazardKind, Kind, MoverKind};
use super::{
    Gate, Grid, Hazard, Level, Mover, Point, RoomSpan, RoutePoint, Wall, DOOR, MAX_GATES,
    MAX_MOVER_STEP, MAX_RINGS, MAX_ROOMS, MAX_ROOM_ROUTE, MAX_SIZE, MAX_WALLS, OFFICIAL_ROOMS,
};
use crate::game::cave::RADIUS;
use serde::Deserialize;
#[cfg(test)]
use serde::Serialize;

#[cfg(test)]
mod tests;

const VERSION: u8 = 1;
/// The file format has its own time bound, independent of training.
const MAX_OFFICIAL_TICKS: u32 = 216 * crate::game::TICKS_PER_SECOND;
const LONGER: usize = OFFICIAL_ROOMS / MAX_ROOMS;
/// Two walls this close touch, and a wall this short has no direction.
const TOUCH: f32 = 0.001;
/// Pip stands exactly on the ground, give or take a rounding.
const BODY: f32 = RADIUS - TOUCH;
/// The ledge of a practice cave slopes a little, by up to 0.07 in 300 of them. This leaves some room.
const UNEVEN: f32 = 0.25;
/// The clock of a mover stays exact far beyond this.
const LONGEST_PERIOD: u32 = 1 << 20;
/// Beyond this, the distances of two failed flights could end up as the same number.
const LONGEST_WAY: f32 = OFFICIAL_ROOMS as f32 * MAX_ROOM_ROUTE;

#[derive(Deserialize)]
#[cfg_attr(test, derive(Serialize))]
#[serde(deny_unknown_fields)]
struct CaveFile {
    version: u8,
    size: Point,
    start: Point,
    ticks: u32,
    /// The outer outline, then any islands. Open space is on the left of each.
    rings: Vec<Vec<Point>>,
    rooms: Vec<RoomSpan>,
    gates: Vec<Gate>,
    movers: Vec<Mover>,
    hazards: Vec<Hazard>,
}

type Checked = Result<(), String>;

fn ensure(right: bool, wrong: &str) -> Checked {
    right.then_some(()).ok_or_else(|| wrong.into())
}

/// Whether open space is there. It lies inside the outline and outside every island.
fn open([x, y]: Point, walls: impl Iterator<Item = Wall>) -> bool {
    let [x, y] = [x, y].map(f64::from);
    let to_the_right = |wall: &Wall| {
        let [[ax, ay], [bx, by]] = [wall.a, wall.b].map(|p| p.map(f64::from));
        (ay > y) != (by > y) && ax + (y - ay) / (by - ay) * (bx - ax) > x
    };
    walls.filter(to_the_right).count() % 2 == 1
}

/// Whether Pip fits there without touching a wall.
fn fits(p: Point, walls: &[Wall]) -> bool {
    open(p, walls.iter().copied()) && walls.iter().all(|w| to_segment(p, w.a, w.b) >= BODY)
}

/// Whether Pip stands there. Her first doorway is measured from the ground.
fn stands([x, y]: Point, walls: &[Wall]) -> bool {
    // A floor has open space above it, so it runs to the right.
    walls
        .iter()
        .any(|w| (w.a[0]..=w.b[0]).contains(&x) && to_segment([x, y], w.a, w.b) <= RADIUS + UNEVEN)
}

fn turns_left(ring: &[Point]) -> bool {
    let corner = ring[0].map(f64::from);
    let area = |ends: &[Point]| {
        let [a, b] = [ends[0], ends[1]].map(|p| [0, 1].map(|i| f64::from(p[i]) - corner[i]));
        a[0] * b[1] - a[1] * b[0]
    };
    ring.windows(2).map(area).sum::<f64>() > 0.0
}

/// Only neighbours in one outline may meet, and only at their shared corner.
fn touches(level: &Level) -> bool {
    let apart = |a: &Wall, b: &Wall| {
        (0..2).any(|i| {
            a.a[i].max(a.b[i]) + TOUCH < b.a[i].min(b.b[i])
                || b.a[i].max(b.b[i]) + TOUCH < a.a[i].min(a.b[i])
        })
    };
    level.rings.iter().any(|ring| {
        ring.clone().any(|i| {
            let first = ring.end.min(i + 2);
            let last = level.walls.len();
            (first..last).any(|j| {
                let joined = i == ring.start && j + 1 == ring.end;
                let (a, b) = (&level.walls[i], &level.walls[j]);
                !joined && !apart(a, b) && between(a.a, a.b, b.a, b.b) < TOUCH
            })
        })
    })
}

impl CaveFile {
    /// Counts and numbers first. Everything after it can rely on them.
    fn check_size(&self) -> Checked {
        ensure(self.version == VERSION, "another version of the file")?;
        let within = |count: usize, most: usize| (1..=most).contains(&count);
        ensure(
            within(self.rooms.len(), OFFICIAL_ROOMS),
            "too many rooms, or none",
        )?;
        ensure(
            within(self.gates.len(), LONGER * MAX_GATES),
            "too many gates, or none",
        )?;
        ensure(
            within(self.rings.len(), LONGER * MAX_RINGS),
            "too many outlines, or none",
        )?;
        let walls = self.rings.iter().map(Vec::len).sum();
        ensure(within(walls, LONGER * MAX_WALLS), "too many walls")?;
        ensure(
            self.movers.len() <= OFFICIAL_ROOMS && self.hazards.len() <= OFFICIAL_ROOMS,
            "too many obstacles or spikes",
        )?;
        ensure(
            within(self.ticks as usize, MAX_OFFICIAL_TICKS as usize),
            "too much time, or none",
        )?;

        // JSON has no word for infinity, but a number can be too large for the game.
        let inside = |p: &Point| (0..2).all(|i| (0.0..=self.size[i]).contains(&p[i]));
        let largest = MAX_SIZE.map(|side| side * LONGER as f32);
        ensure(
            (0..2).all(|i| (2.0 * DOOR..=largest[i]).contains(&self.size[i])),
            "too large or too small",
        )?;
        let corners = self.rings.iter().flatten();
        let gates = self
            .gates
            .iter()
            .flat_map(|g| [g.a, g.b, g.span[0], g.span[1]]);
        let rooms = self
            .rooms
            .iter()
            .flat_map(|r| [0, 1].map(|i| [r.x[i], r.y[i]]));
        let spikes = self.hazards.iter().flat_map(|h| h.shape);
        ensure(
            inside(&self.start)
                && corners
                    .copied()
                    .chain(gates)
                    .chain(rooms)
                    .chain(spikes)
                    .all(|p| inside(&p)),
            "something lies outside of the cave",
        )
    }

    fn check_rooms(&self) -> Checked {
        let known = |room: &RoomSpan| {
            room.spec.kind != Kind::Random
                && room.spec.difficulty != Difficulty::Random
                && room.spec.hazard != HazardKind::Random
                && room.spec.mover != MoverKind::Random
        };
        ensure(self.rooms.iter().all(known), "a room of no known kind")?;
        ensure(
            self.rooms.iter().all(|room| room.x[0] < room.x[1])
                && self
                    .rooms
                    .windows(2)
                    .all(|pair| pair[0].x[1] == pair[1].x[0]),
            "the rooms don't follow each other",
        )?;
        let mut next = 0;
        for (i, room) in self.rooms.iter().enumerate() {
            let gates = self.gates.get(room.gates.clone()).unwrap_or_default();
            ensure(
                room.gates.start == next && !gates.is_empty() && gates.iter().all(|g| g.room == i),
                "a gate in the wrong room, or a room without one",
            )?;
            next = room.gates.end;
        }
        ensure(
            next == self.gates.len(),
            "a gate in the wrong room, or a room without one",
        )
    }

    fn check_gates(&self, walls: &[Wall]) -> Checked {
        let mut before = 0.0;
        for gate in &self.gates {
            let axis = usize::from(gate.dir[0] == 0.0);
            let across = 1 - axis;
            ensure(
                gate.dir[axis].abs() == 1.0 && gate.dir[across] == 0.0,
                "a gate that faces no side",
            )?;
            let [a, b, c, d] = [gate.a, gate.b, gate.span[0], gate.span[1]];
            let (low, high) = (c[across].min(d[across]), c[across].max(d[across]));
            ensure(
                [b, c, d].iter().all(|p| p[axis] == a[axis])
                    && [a, b].iter().all(|p| (low..=high).contains(&p[across])),
                "a gate that isn't straight",
            )?;
            let middle = offset(a, sub(b, a), 0.5);
            ensure(
                (a[across] - b[across]).abs() > TOUCH && fits(middle, walls),
                "a gate that Pip doesn't fit through",
            )?;
            ensure(
                gate.s.is_finite() && gate.s - before > TOUCH,
                "gates without a distance between them",
            )?;
            before = gate.s;
        }
        ensure(before <= LONGEST_WAY, "a way that is too long")
    }

    fn check_obstacles(&self) -> Checked {
        let most = MAX_SIZE[0] * LONGER as f32;
        for mover in &self.movers {
            let numbers = [mover.a, mover.b, mover.travel];
            ensure(
                numbers.as_flattened().iter().all(|v| v.abs() <= most)
                    && (TOUCH..=DOOR).contains(&mover.r)
                    && mover.room < self.rooms.len()
                    && !matches!(mover.kind, MoverKind::None | MoverKind::Random),
                "an obstacle of no known kind or size",
            )?;
            ensure(
                (1..=LONGEST_PERIOD).contains(&mover.period) && mover.phase < mover.period,
                "an obstacle without a clock",
            )?;
            // Its easing peaks at three times the average speed.
            ensure(
                3.0 * length(mover.travel) / mover.period as f32 <= MAX_MOVER_STEP,
                "an obstacle that is too fast",
            )?;
        }
        let known = |hazard: &Hazard| {
            hazard.room < self.rooms.len()
                && !matches!(hazard.kind, HazardKind::None | HazardKind::Random)
        };
        ensure(self.hazards.iter().all(known), "a spike of no known kind")
    }
}

impl Level {
    pub fn read(bytes: &[u8]) -> Result<Self, String> {
        // The message of Serde would quote the file.
        let file: CaveFile = serde_json::from_slice(bytes).map_err(|e| {
            format!(
                "not a cave file, see line {} column {}",
                e.line(),
                e.column()
            )
        })?;
        file.check_size()?;
        file.check_rooms()?;
        file.check_obstacles()?;

        let mut walls = Vec::new();
        let rings = file
            .rings
            .iter()
            .map(|ring| close(&mut walls, ring))
            .collect();
        ensure(
            file.rings.iter().all(|ring| ring.len() > 2)
                && walls.iter().all(|w| length(sub(w.b, w.a)) > TOUCH),
            "a wall without a length",
        )?;
        ensure(
            file.rings
                .iter()
                .enumerate()
                .all(|(i, ring)| turns_left(ring) == (i == 0)),
            "an outline that runs the wrong way",
        )?;
        file.check_gates(&walls)?;
        ensure(
            fits(file.start, &walls)
                && stands(file.start, &walls)
                && file.movers.iter().all(|m| m.reach_from(file.start) >= BODY),
            "a start where Pip doesn't fit or stand",
        )?;

        // The doorway that she leaves the ledge by. In this order, no step has to round.
        let door = (file.start[1] - RADIUS) + DOOR;
        let level = Self {
            size: file.size,
            start: file.start,
            navigation: crate::game::Navigation::UNASSISTED,
            grid: Grid::new(file.size, &walls),
            walls,
            rings,
            movers: file.movers,
            hazards: file.hazards,
            gates: file.gates,
            // Official flights need no training waypoints.
            route: [file.start[1], door]
                .map(|y| RoutePoint {
                    x: file.start[0],
                    y,
                    s: 0.0,
                })
                .to_vec(),
            rooms: file.rooms,
            gate_ticks: Vec::new(),
            time_ticks: file.ticks,
            pace_ticks: file.ticks,
        };
        ensure(!touches(&level), "walls that cross or touch")?;
        let stray = |ring: &std::ops::Range<usize>| {
            let others = level.walls[..ring.start]
                .iter()
                .chain(&level.walls[ring.end..]);
            !open(level.walls[ring.start].a, others.copied())
        };
        ensure(
            !level.rings[1..].iter().any(stray),
            "an island that isn't in open space",
        )?;
        Ok(level)
    }

    /// Every kind, difficulty and spike, in a cave as long as a challenge may have.
    #[cfg(test)]
    pub fn twelve_rooms(seed: u32, movers: bool) -> Self {
        use super::plan::{DIFFICULTIES, HAZARDS};
        use super::RoomSpec;
        let rooms: Vec<_> = (0..OFFICIAL_ROOMS)
            .map(|i| {
                let kind = Kind::ALL[i * 3 % 8];
                RoomSpec {
                    kind,
                    difficulty: DIFFICULTIES[(i + i / 3) % 3],
                    hazard: HAZARDS[i % 3],
                    mover: if movers {
                        kind.movers()[i % kind.movers().len()]
                    } else {
                        MoverKind::None
                    },
                    stamp: i as u32 + 1,
                }
            })
            .collect();
        Self {
            gate_ticks: Vec::new(),
            time_ticks: MAX_OFFICIAL_TICKS,
            pace_ticks: MAX_OFFICIAL_TICKS,
            ..Self::join(&rooms, seed)
        }
    }

    /// For tests, until something on the host makes the caves.
    #[cfg(test)]
    pub fn write(&self) -> Vec<u8> {
        let ring =
            |ring: &std::ops::Range<usize>| self.walls[ring.clone()].iter().map(|w| w.a).collect();
        serde_json::to_vec(&CaveFile {
            version: VERSION,
            size: self.size,
            start: self.start,
            ticks: self.time_ticks,
            rings: self.rings.iter().map(ring).collect(),
            rooms: self.rooms.clone(),
            gates: self.gates.clone(),
            movers: self.movers.clone(),
            hazards: self.hazards.clone(),
        })
        .unwrap()
    }
}
