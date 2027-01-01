//! Moving obstacles. Each is a rounded bar, or a ball if both ends meet,
//! that slides back and forth along one straight line.

use super::geometry::{between, length, offset};
use super::plan::{Difficulty, MoverKind};
use super::{Point, MAX_MOVER_STEP};
use serde::Deserialize;
#[cfg(test)]
use serde::Serialize;

/// Space left beside a mover at the end of its travel, a little over `GAP`.
pub(super) const CLEAR: f32 = super::GAP + 0.1;
const LONGEST_REACH: f32 = 8.0;
/// How far a shutter still shows when it is fully in.
const PROUD: f32 = 0.3;

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[cfg_attr(test, derive(Serialize))]
#[serde(deny_unknown_fields)]
pub(crate) struct Mover {
    pub kind: MoverKind,
    pub a: Point,
    pub b: Point,
    pub r: f32,
    pub travel: Point,
    pub period: u32,
    pub phase: u32,
    /// Grows out of a wall and overlaps it at all times. A free mover never
    /// comes within `GAP` of any surface.
    pub anchored: bool,
    pub room: usize,
}

impl Mover {
    /// Shift of both ends at this tick. It depends on the tick alone, so
    /// every pilot and replay sees the same obstacle in the same place.
    pub fn offset(&self, tick: u32) -> Point {
        let u = ((tick + self.phase) % self.period) as f32 / self.period as f32;
        let w = 1.0 - (2.0 * u - 1.0).abs();
        let t = w * w * (3.0 - 2.0 * w);
        self.travel.map(|d| d * t)
    }

    /// Distance from a fixed point to the nearest place the mover reaches.
    pub(super) fn reach_from(&self, p: Point) -> f32 {
        // Moving the bar past the point is the same as moving the point
        // back past the bar, which turns the swept area into one segment.
        between(p, offset(p, self.travel, -1.0), self.a, self.b) - self.r
    }

    pub(super) fn drifter(from: Point, travel: Point) -> Self {
        Self::still(MoverKind::Drifter, from, from, 1.6, travel, false)
    }

    pub(super) fn lift(a: Point, b: Point, rise: f32, anchored: bool) -> Self {
        Self::still(MoverKind::Lift, a, b, 1.1, [0.0, rise], anchored)
    }

    /// Slide out of a wall at `base` along its normal, then back until only
    /// the tip shows. The hidden end needs ten units of rock behind the wall.
    pub(super) fn shutter(base: Point, open: Point, opening: f32) -> Self {
        let r = 1.2;
        let reach = (opening - CLEAR).min(LONGEST_REACH);
        // Fully out, the back end still sits one unit inside the rock.
        let tip = offset(base, open, PROUD - r);
        let back = offset(tip, open, r - 1.0 - reach);
        let travel = open.map(|d| d * (reach - PROUD));
        Self::still(MoverKind::Shutter, back, tip, r, travel, true)
    }

    fn still(kind: MoverKind, a: Point, b: Point, r: f32, travel: Point, anchored: bool) -> Self {
        Self {
            kind,
            a,
            b,
            r,
            travel,
            period: 1,
            phase: 0,
            anchored,
            room: 0,
        }
    }

    /// Set it going. The easing peaks at three times the average speed over
    /// a whole period, so this never exceeds the shared step limit.
    pub(super) fn timed(mut self, level: Difficulty, phase: f32) -> Self {
        let fastest = 3.0 * length(self.travel) / (MAX_MOVER_STEP * 0.98);
        let period = (fastest * level.of([1.6, 1.25, 1.0])).ceil().max(240.0);
        self.period = period as u32;
        self.phase = (phase * period) as u32 % self.period;
        self
    }
}
