//! Cavern practice. Keep the 29 input slots and leave jet control to the pilot.

use super::{Gate, Level, Pip, Point};
use crate::game::{cave::RADIUS, rooms::Kind, INPUTS, TARGET};

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Navigation {
    Legacy,
    Official,
    Practice { guidance: f32 },
}

impl Navigation {
    pub(crate) const UNASSISTED: Self = Self::Practice { guidance: 0.0 };
}

pub(super) fn cavern(level: &Level, gate: &Gate) -> bool {
    level.rooms[gate.room].spec.kind == Kind::Cavern
}

// A common scale preserves the bearing. The length still increases with range,
// including beyond both of the usual independent clipping distances.
pub(super) fn sense(pip: &Pip, [x, y]: Point, inputs: &mut [f32; INPUTS]) {
    let (dx, dy) = (x - pip.x, y - pip.y);
    let scale = (18.0 * 18.0 + dx * dx + dy * dy).sqrt();
    inputs[TARGET].copy_from_slice(&[dx / scale, dy / scale]);
}

// A rapidly closing wall looks closer. A ray which saw nothing, or one
// pointing away from travel, keeps its distance. Velocity is per physics tick.
pub(super) fn clearance(pip: &Pip, (x, y, fraction): (f32, f32, f32)) -> f32 {
    if fraction == 1.0 {
        return fraction;
    }
    let reach = (x * x + y * y).sqrt();
    let closing = (x * pip.dx + y * pip.dy).max(0.0) / reach;
    let gap = (reach * fraction - RADIUS).max(0.0);
    fraction * (gap + RADIUS) / (gap + RADIUS + closing * 24.0)
}

// Credit distance closed to the gate band, not the wall next to it.
// The optional practice targets are the middle of the generated open lanes
// across the islands. Each cone is bounded by horizontal travel. The maximum,
// never the sum, gives no bonus for collecting targets or doubling back.
pub(super) fn approach(level: &Level, gate: &Gate, p: Point, start: f32, guidance: f32) -> f32 {
    let [x, y] = p;
    let dx = gate.a[0] - x;
    let dy = y - y.clamp(gate.span[0][1], gate.span[1][1]);
    let direct = (gate.a[0] - start - (dx * dx + dy * dy).sqrt()).max(0.0);
    if guidance == 0.0 {
        return direct;
    }
    let room = &level.rooms[gate.room];
    let mut best = direct;
    for pair in level.route.windows(2) {
        let (a, b) = (pair[0], pair[1]);
        if a.x <= room.x[0] || b.x >= room.x[1] || b.x <= a.x {
            continue;
        }
        let target = (a.x + b.x) * 0.5;
        let dx = target - x;
        let dy = a.y - y;
        best = best.max(target - start - (dx * dx + dy * dy).sqrt());
    }
    direct + guidance * (best - direct)
}
