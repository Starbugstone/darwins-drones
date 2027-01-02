//! Pip's motion in illustration units per game tick. The scales used to
//! display velocity to the pilot are independent of these game rules.

use super::{Axes, Cave, Jets, Pip, RADIUS};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Chassis {
    #[default]
    Pip,
    Scout,
    Racer,
    Acrobat,
}

#[derive(Clone, Copy)]
pub(super) struct Handling {
    /// Acceleration of each jet at full power in units per tick squared.
    push: f32,
    /// Fraction of the gap to the requested power closed each tick.
    response: f32,
    /// HP per unit of impact above a soft landing.
    harm: f32,
}

impl Chassis {
    pub(crate) fn is_pip(&self) -> bool {
        *self == Self::Pip
    }

    pub(super) const fn handling(self) -> Handling {
        let (push, response, harm) = match self {
            Self::Pip => (0.004, 0.10, 450.0),
            Self::Scout => (0.0032, 0.11, 360.0),
            Self::Racer => (0.005, 0.07, 450.0),
            Self::Acrobat => (0.0038, 0.18, 540.0),
        };
        Handling {
            push,
            response,
            harm,
        }
    }
}
// A safety net, the same in every direction. Good flights rarely reach it.
pub(super) const TOP_SPEED: f32 = 1.0;
// Pip leans at most this far, more slowly than her jets build up.
const LEAN: f32 = 0.35;
const LEAN_RESPONSE: f32 = 0.06;
// A blow this weak costs nothing. Beyond it, each unit costs this many HP.
const SOFT_LANDING: f32 = 0.045;
// Pressing against a wall must never count as a blow, even with two jets.
const _: () = assert!(Chassis::Racer.handling().push * 2.0 < SOFT_LANDING);
const FRICTION: f32 = 0.35;

// Whatever the jets do, a step stays shorter than the radius, so the centre
// can't cross a facet. The spare hundredth is far more than rounding needs.
const _: () = assert!(TOP_SPEED * 1.01 < RADIUS);

/// Ignore the middle 5% of each half-axis, keeping full power at both ends.
pub(super) fn thrust(choices: Axes) -> Axes {
    const NEUTRAL: f32 = 0.05;
    choices.map(|v| ((v.abs() - NEUTRAL).max(0.0) / (1.0 - NEUTRAL)).copysign(v))
}

fn jets([x, y]: Axes) -> Jets {
    // An idle jet is always +0, including in the JSON replay and binary race recording.
    let power = |value: f32| if value > 0.0 { value } else { 0.0 };
    [power(y), power(-y), power(-x), power(x)]
}

/// Wall impacts use the geometric mean of inward and total speed. A glancing touch does less damage.
fn blow(into: f32, slide: f32) -> f32 {
    (into * (into * into + slide * slide).sqrt()).sqrt()
}

impl Pip {
    pub(super) fn step(&mut self, cave: &Cave, choices: Axes) {
        self.drift(choices);
        let scrolling = cave.scroll.is_some();
        let left = RADIUS - self.x;
        let end = cave.length() - RADIUS;
        let right = self.x - end;
        let first = self.bump(0, (left >= 0.0).then_some([1.0, 0.0, left]));
        let last = self.bump(1, (right >= 0.0).then_some([-1.0, 0.0, right]));
        for (edge, wall) in [(2, &cave.floor), (3, &cave.roof)] {
            let hit = cave.touch(wall, self.x, self.y);
            let paid = self.bump(edge, hit);
            let Some([nx, ny, _]) = hit else { continue };
            // The other face of a corner can also be the room's end.
            let (second, paid) = if self.x < RADIUS {
                ([1.0, 0.0, RADIUS - self.x], first.max(paid))
            } else if self.x > end {
                ([-1.0, 0.0, self.x - end], last.max(paid))
            } else if let Some(second) = cave.touch(wall, self.x, self.y) {
                (second, paid)
            } else {
                continue;
            };
            self.clear_corner(nx, ny, second, paid, scrolling);
        }
    }

    pub(super) fn drift(&mut self, choices: Axes) {
        // Smooth signed thrust before splitting it. A reversal cannot leave
        // the old jet burning while the other one builds up.
        let [up, down, left, right] = self.jets;
        let [x, y] = thrust(choices);
        let ease = |old: f32, target: f32| old + (target - old) * self.handling.response;
        let applied = [ease(right - left, x), ease(up - down, y)];
        self.jets = jets(applied);
        self.dx += self.handling.push * applied[0];
        self.dy += self.handling.push * applied[1];
        let speed = (self.dx * self.dx + self.dy * self.dy).sqrt();
        if speed > TOP_SPEED {
            self.dx *= TOP_SPEED / speed;
            self.dy *= TOP_SPEED / speed;
        }
        self.x += self.dx;
        self.y += self.dy;
        // Clockwise is negative, so a push to the right leans her that way.
        self.a += (-LEAN * applied[0] - self.a) * LEAN_RESPONSE;
    }

    /// Take the HP for one blow and return its price. A corner strikes twice in
    /// one tick. `paid` is the first price, so only the harder blow counts.
    fn strike(&mut self, into: f32, slide: f32, paid: u8) -> u8 {
        let cost = (blow(into, slide) - SOFT_LANDING).max(0.0) * self.handling.harm;
        let cost = cost.round() as u8;
        self.hp = self.hp.saturating_sub(cost.saturating_sub(paid));
        cost
    }

    /// Stop Pip at a wall and return the HP that the blow cost.
    pub(super) fn bump(&mut self, edge: usize, hit: Option<[f32; 3]>) -> u8 {
        let was_touching = self.touching[edge];
        self.touching[edge] = hit.is_some();
        match hit {
            Some(hit) => self.impact(was_touching, hit, 0),
            None => 0,
        }
    }

    /// What every wall does to Pip, in every kind of cave: damage, friction, then a small bounce.
    /// `paid` is the HP that this tick's blows already cost. The result is the price of this one.
    pub(super) fn impact(&mut self, was_touching: bool, [nx, ny, depth]: [f32; 3], paid: u8) -> u8 {
        self.x += nx * depth;
        self.y += ny * depth;
        let into = -(self.dx * nx + self.dy * ny);
        if into <= 0.0 {
            return 0;
        }
        let slide = self.dx * ny - self.dy * nx;
        // Resting on a wall or scraping along it stays free. A hard blow costs
        // the same whether she already touched that wall or not.
        let cost = if !was_touching || into > SOFT_LANDING {
            self.strike(into, slide, paid)
        } else {
            0
        };

        // Friction can stop a weak shove on the ledge, while a grazing
        // scrape keeps most of its slide. Undo only the part of this
        // tick's travel lost to friction after contact.
        let grip = FRICTION * into;
        let lost = slide.clamp(-grip, grip);
        let correction = lost * (depth / into).min(1.0);
        self.x -= ny * correction;
        self.y += nx * correction;
        let bounce = (into - SOFT_LANDING).max(0.0) * 0.2;
        self.dx = ny * (slide - lost) + nx * bounce;
        self.dy = -nx * (slide - lost) + ny * bounce;
        cost
    }

    // Where two steep faces meet, pushing straight out of the second can
    // put the bubble back inside the first. Slide along the first face to
    // clear both, without a second bounce. A hard blow into the second face
    // costs only what goes beyond the price already paid for the first.
    fn clear_corner(
        &mut self,
        first_x: f32,
        first_y: f32,
        [nx, ny, depth]: [f32; 3],
        paid: u8,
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
        if into > SOFT_LANDING {
            self.strike(into, self.dx * ny - self.dy * nx, paid);
        }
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
