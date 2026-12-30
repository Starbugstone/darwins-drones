//! Pip's motion in illustration units per game tick. The scales used to
//! display velocity to the pilot are independent of these game rules.

use super::{Cave, Jets, Pip, RADIUS};

// Each jet's power moves this share of the way to its target every tick.
const RESPONSE: f32 = 0.1;
const UP: f32 = 0.02;
const DOWN: f32 = 0.01;
const SIDE: f32 = 0.012;
const FALL: f32 = 0.008;
const DRAG: f32 = 0.022;
// Pip leans at most this far, more slowly than her jets build up.
const LEAN: f32 = 0.35;
const LEAN_RESPONSE: f32 = 0.06;
const SOFT_LANDING: f32 = 0.045;
const FRICTION: f32 = 0.35;

// Whatever the jets do, drag keeps every step from rest shorter than the
// radius, so the centre can't cross a facet. Compare squares of the fastest
// climb or fall with the fastest sideways step.
const _: () = {
    let climb = UP - FALL;
    let sink = DOWN + FALL;
    let steepest = if climb > sink { climb } else { sink };
    let limit = RADIUS * DRAG;
    assert!(steepest * steepest + SIDE * SIDE < limit * limit);
};

/// The power that the network's four choices ask of the jets. Up uses its whole range, because it has to
/// hold Pip against gravity. The others stay off until a choice passes one half
/// and reach full power at one. A new brain answers near one half everywhere,
/// so without this gap all four jets would burn against each other all the time.
pub(super) fn powers([up, down, left, right]: Jets) -> Jets {
    let above_half = |choice: f32| (2.0 * choice - 1.0).max(0.0);
    [up, above_half(down), above_half(left), above_half(right)]
}

impl Pip {
    pub(super) fn step(&mut self, cave: &Cave, choices: Jets) {
        self.drift(choices);
        let scrolling = cave.scroll.is_some();
        let left = RADIUS - self.x;
        let end = cave.length() - RADIUS;
        let right = self.x - end;
        self.bump(0, (left >= 0.0).then_some([1.0, 0.0, left]));
        self.bump(1, (right >= 0.0).then_some([-1.0, 0.0, right]));
        for (edge, wall) in [(2, &cave.floor), (3, &cave.roof)] {
            let hit = cave.touch(wall, self.x, self.y);
            self.bump(edge, hit);
            let Some([nx, ny, _]) = hit else { continue };
            // The other face of a corner can also be the room's end.
            if self.x < RADIUS {
                self.clear_corner(nx, ny, [1.0, 0.0, RADIUS - self.x], scrolling);
            } else if self.x > end {
                self.clear_corner(nx, ny, [-1.0, 0.0, self.x - end], scrolling);
            } else if let Some(second) = cave.touch(wall, self.x, self.y) {
                self.clear_corner(nx, ny, second, scrolling);
            }
        }
    }

    fn drift(&mut self, choices: Jets) {
        for (jet, power) in self.jets.iter_mut().zip(powers(choices)) {
            *jet += (power - *jet) * RESPONSE;
        }
        let [up, down, left, right] = self.jets;
        // Every push stays screen-relative. Equal side jets cancel exactly.
        self.dx += SIDE * (right - left) - DRAG * self.dx;
        self.dy += UP * up - DOWN * down - FALL - DRAG * self.dy;
        self.x += self.dx;
        self.y += self.dy;
        // Clockwise is negative, so a push to the right leans her that way.
        self.a += (LEAN * (left - right) - self.a) * LEAN_RESPONSE;
    }

    pub(super) fn bump(&mut self, edge: usize, hit: Option<[f32; 3]>) {
        let was_touching = self.touching[edge];
        self.touching[edge] = hit.is_some();
        let Some([nx, ny, depth]) = hit else { return };
        self.x += nx * depth;
        self.y += ny * depth;
        let into = -(self.dx * nx + self.dy * ny);
        if into <= 0.0 {
            return;
        }
        let excess = (into - SOFT_LANDING).max(0.0);
        if !was_touching {
            let cost = (excess * 330.0).round() as u8;
            self.hp = self.hp.saturating_sub(cost);
        }

        // Friction can stop a weak shove on the ledge, while a grazing
        // scrape keeps most of its slide. Undo only the part of this
        // tick's travel lost to friction after contact.
        let slide = self.dx * ny - self.dy * nx;
        let grip = FRICTION * into;
        let lost = slide.clamp(-grip, grip);
        let correction = lost * (depth / into).min(1.0);
        self.x -= ny * correction;
        self.y += nx * correction;
        let bounce = excess * 0.2;
        self.dx = ny * (slide - lost) + nx * bounce;
        self.dy = -nx * (slide - lost) + ny * bounce;
    }

    // Where two steep faces meet, pushing straight out of the second can
    // put the bubble back inside the first. Slide along the first face to
    // clear both, without a second bounce or damage charge.
    fn clear_corner(
        &mut self,
        first_x: f32,
        first_y: f32,
        [nx, ny, depth]: [f32; 3],
        scrolling: bool,
    ) {
        let dot = first_x * nx + first_y * ny;
        if dot < 0.0 {
            let travel = depth / (1.0 - dot * dot);
            self.x += (nx - first_x * dot) * travel;
            self.y += (ny - first_y * dot) * travel;
        } else {
            self.x += nx * depth;
            self.y += ny * depth;
        }
        let into = -(self.dx * nx + self.dy * ny);
        if into > 0.0 {
            self.dx += nx * into;
            self.dy += ny * into;
            // The first contact left no speed into its face. Undoing speed
            // into the second can only drive Pip back there if they face
            // each other. Otherwise a negative value is rounding, often from
            // touching one slope twice. Single rooms keep that older stop.
            let wedged = dot < 0.0 || !scrolling;
            if wedged && self.dx * first_x + self.dy * first_y < 0.0 {
                self.dx = 0.0;
                self.dy = 0.0;
            }
        }
    }
}

#[cfg(test)]
mod tests;
