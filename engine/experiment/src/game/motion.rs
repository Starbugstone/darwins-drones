//! Pip's motion in illustration units per game tick. The scales used to
//! display velocity to the pilot are independent of these game rules.

use super::{Cave, Pip, RADIUS};

const GLOW_RESPONSE: f32 = 0.1;
const PUSH: f32 = 0.009;
const FALL: f32 = 0.008;
const DRAG: f32 = 0.022;
const TWIST: f32 = 0.0006;
const TURN_DRAG: f32 = 0.05;
const SOFT_LANDING: f32 = 0.045;
const FRICTION: f32 = 0.35;

// Even upside down with both glows at full brightness, drag keeps every
// step from rest shorter than the radius. The centre can't cross a facet.
const _: () = assert!((2.0 * PUSH + FALL) / DRAG < RADIUS);

impl Pip {
    pub(super) fn step(&mut self, cave: &Cave, choices: [f32; 2]) {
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

    fn drift(&mut self, choices: [f32; 2]) {
        for (glow, choice) in self.glow.iter_mut().zip(choices) {
            *glow += (choice - *glow) * GLOW_RESPONSE;
        }
        let [left, right] = self.glow;
        let (sin, cos) = self.a.sin_cos();
        let push = PUSH * (left + right);
        // Local up is perpendicular to Pip's first look line. Only the
        // fall stays screen-relative, even when Pip is upside down.
        self.dx += -sin * push - DRAG * self.dx;
        self.dy += cos * push - FALL - DRAG * self.dy;
        self.turn += (right - left) * TWIST - TURN_DRAG * self.turn;
        self.x += self.dx;
        self.y += self.dy;
        self.a += self.turn;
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
            // touching one slope twice. Single rooms keep that v2 stop.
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
