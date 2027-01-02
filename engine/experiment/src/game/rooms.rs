//! Connected cave rooms, generator v5. Unlike the scrolling caves, walls are
//! closed outlines, so a passage can climb straight up or double back.
//!
//! Every room owns its own stretch of x. It is entered and left heading
//! right through the same doorway, and any reversal happens inside. Rooms
//! only move up or down to meet the door before them, so they fit together
//! in every order and their shape never depends on their position.
//!
//! Each room keeps its floor side, roof side, islands and moving obstacles
//! at least `GAP` apart by construction. A bubble thinner than that gap can
//! always reach the exit. Each shape reserves a floor and a roof for spikes,
//! so a blocked placement never needs a new layout or another random draw.

mod build;
mod file;
pub(super) mod geometry;
mod grid;
pub(super) mod guide;
mod mover;
mod plan;
mod shapes;
#[cfg(test)]
mod tests;
mod view;

pub(crate) use grid::Grid;
pub(super) use grid::CELL;
pub(crate) use mover::Mover;
pub(crate) use plan::{valid_plan, Difficulty, HazardKind, Kind, MoverKind, RoomPlan, RoomSpec};
pub use view::preview_rooms;
pub(crate) use view::LevelView;

use serde::Deserialize;
#[cfg(test)]
use serde::Serialize;
use std::ops::Range;

pub(crate) type Point = [f32; 2];

// Limits shared with contact, recording, replay and saves.
pub(super) const MIN_ROOMS: usize = 2;
pub(crate) const MAX_ROOMS: usize = 6;
/// The cave of a monthly challenge may be this long. Practice never is.
pub(crate) const OFFICIAL_ROOMS: usize = 12;
pub(crate) const MAX_WALLS: usize = 640;
pub(crate) const MAX_RINGS: usize = 1 + 3 * MAX_ROOMS;
pub(crate) const MAX_GATES: usize = 3 * MAX_ROOMS;
pub(crate) const MAX_ROUTE_POINTS: usize = 100;
pub(crate) const MAX_ROOM_ROUTE: f32 = 180.0;
pub(crate) const MAX_TICKS: u32 = 36 * MAX_ROOMS as u32 * super::TICKS_PER_SECOND;
pub(crate) const MAX_SIZE: Point = [768.0, 560.0];
/// No surface moves further than this in one tick. Added to Pip's own
/// longest step it stays below the radius.
pub(crate) const MAX_MOVER_STEP: f32 = 0.06;

/// Narrowest way past anything. Pip is 2.5 wide.
const GAP: f32 = 3.5;
/// Half the height of the doorway shared by all rooms.
pub(super) const DOOR: f32 = 5.0;

/// The way a surface faces, named after the side of Pip it can touch.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Face {
    West,
    East,
    Floor,
    Roof,
}

impl Face {
    fn of([x, y]: Point) -> Self {
        if y > 0.5 {
            Self::Floor
        } else if y < -0.5 {
            Self::Roof
        } else if x > 0.0 {
            Self::West
        } else {
            Self::East
        }
    }
}

/// A straight wall from `a` to `b` with open space on its left.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Wall {
    pub a: Point,
    pub b: Point,
    pub face: Face,
}

/// Count a pass when Pip's centre crosses `a..=b` along `dir`.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[cfg_attr(test, derive(Serialize))]
#[serde(deny_unknown_fields)]
pub(crate) struct Gate {
    pub a: Point,
    pub b: Point,
    /// Full wall-to-wall opening for approach distance and drawing.
    pub span: [Point; 2],
    pub dir: Point,
    /// Distance along the route.
    pub s: f32,
    pub room: usize,
    /// Marks a reversal inside a room. Other gates stand in its exit door.
    pub turn: bool,
}

/// The path length sets the flight budget and each gate's share of
/// progress. Keep the path private to the engine.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct RoutePoint {
    pub x: f32,
    pub y: f32,
    pub s: f32,
}

/// Base, tip, base. Its two edges are already part of the walls.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[cfg_attr(test, derive(Serialize))]
#[serde(deny_unknown_fields)]
pub(crate) struct Hazard {
    pub kind: HazardKind,
    pub shape: [Point; 3],
    pub room: usize,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[cfg_attr(test, derive(Serialize))]
#[serde(deny_unknown_fields)]
pub(crate) struct RoomSpan {
    /// Every "random" field already holds its drawn value.
    pub spec: RoomSpec,
    pub x: [f32; 2],
    pub y: [f32; 2],
    pub gates: Range<usize>,
}

/// One cave, shared read-only by all its pilots.
#[derive(Debug, PartialEq)]
pub(crate) struct Level {
    pub(crate) navigation: super::Navigation,
    pub size: Point,
    pub start: Point,
    pub walls: Vec<Wall>,
    /// The outer outline, then any islands, as ranges of `walls`.
    pub rings: Vec<Range<usize>>,
    pub grid: Grid,
    pub movers: Vec<Mover>,
    pub hazards: Vec<Hazard>,
    pub gates: Vec<Gate>,
    pub route: Vec<RoutePoint>,
    pub rooms: Vec<RoomSpan>,
    /// Empty for official files, whose single clock is set by the host.
    pub gate_ticks: Vec<u32>,
    pub time_ticks: u32,
    /// Distance-based reference for habit rewards, independent of the clocks.
    pub pace_ticks: u32,
}
