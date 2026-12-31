//! How one flight was flown. This only reads the flight and never changes it.
//!
//! A pilot chooses 30 times a second, and that is often enough to see a habit.
//! Only the passing of a gate or finish needs its exact tick.

use super::{motion::powers, Cave, Jets, Pip, DECISION_TICKS, RADIUS, TICKS_PER_SECOND};

/// Seconds from one look to the next.
const LOOK: f32 = DECISION_TICKS as f32 / TICKS_PER_SECOND as f32;
/// The near look lines reach this far.
const REACH: f32 = 20.0;
/// Pip is near a wall if her body is within one unit of it.
const NEAR: f32 = (RADIUS + 1.0) / REACH;
/// Slower than 1.2 units a second is standing still.
const STILL: f32 = 0.01 * DECISION_TICKS as f32;
/// A hop rises and falls again by at least this much. Less is only a wobble.
const HOP: f32 = 1.0;
/// A flight that ended right after its start has no way to compare a detour with.
const SHORT: f32 = 20.0;
/// The shortest course with a gate has two screens and this many seconds.
/// Longer courses spread the points for a habit over their longer flights.
const USUAL_SECONDS: f32 = 18.0;

/// What the extra rewards and the comparison after a training read.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct Habits {
    /// Seconds at full power for the up, down, left and right jets.
    pub jets: Jets,
    /// Seconds within one unit of a wall.
    pub near: f32,
    /// Seconds without moving.
    pub idle: f32,
    /// Changes of the power she asks for. One jet from off to full counts as one.
    pub jumpy: f32,
    /// Times she rose and fell again.
    pub hops: u32,
    /// Openings she flew past, and those she then returned to.
    pub missed: u32,
    pub back: u32,
    /// How far beyond a missed opening the flight ended.
    pub beyond: f32,
    /// Mean distance from the middle of the openings she crossed, in body widths.
    pub aside: Option<f32>,
    /// From 0 at the edge to 1 in the middle, as a mean over all openings of the course.
    pub centred: f32,
    /// Way she flew beyond the way she got ahead, as a share of that.
    pub detour: Option<f32>,
    /// Shares of the course that she covered in its upper and lower half.
    pub high: f32,
    pub low: f32,
    /// One for the usual flight time, less for a longer course.
    pub pace: f32,
}

/// Follows one flight. `look` runs before each decision, `pass` right after a
/// tick that crossed an opening, and `end` once.
#[derive(Default)]
pub(super) struct Watch {
    seen: Habits,
    last: Option<[f32; 2]>,
    path: f32,
    furthest: f32,
    // The highest point since she last rose, or the lowest since she last fell.
    turn: f32,
    rising: bool,
    missing: bool,
    crossed: u32,
    aside: f32,
}

impl Watch {
    pub fn look(&mut self, cave: &Cave, pip: &Pip, passed: usize, near: &[f32]) {
        let step = self.follow(cave, pip, passed);
        if step.is_some_and(|s| s < STILL) {
            self.seen.idle += LOOK;
        }
        if near.iter().any(|&fraction| fraction < NEAR) {
            self.seen.near += LOOK;
        }
        for (sum, power) in self.seen.jets.iter_mut().zip(pip.jets) {
            *sum += power * LOOK;
        }
    }

    pub fn choose(&mut self, before: Jets, now: Jets) {
        let change = powers(before).into_iter().zip(powers(now));
        self.seen.jumpy += change.map(|(a, b)| (b - a).abs()).sum::<f32>();
    }

    /// `from` and `pip` lie on either side of the opening number `passed`.
    pub fn pass(&mut self, cave: &Cave, from: [f32; 2], pip: &Pip, passed: usize) {
        self.missing = false;
        let (x, window) = cave.target(passed);
        let Some([low, high]) = window else { return };
        let y = from[1] + (pip.y - from[1]) * (x - from[0]) / (pip.x - from[0]);
        let away = (y - (low + high) * 0.5).abs();
        self.crossed += 1;
        self.aside += away / (2.0 * RADIUS);
        self.seen.centred += (1.0 - away / ((high - low) * 0.5)).max(0.0);
    }

    /// Follow her place and return the length of her last step.
    fn follow(&mut self, cave: &Cave, pip: &Pip, passed: usize) -> Option<f32> {
        let Some([x, y]) = self.last.replace([pip.x, pip.y]) else {
            self.furthest = pip.x;
            self.turn = pip.y;
            return None;
        };
        let step = ((pip.x - x) * (pip.x - x) + (pip.y - y) * (pip.y - y)).sqrt();
        self.path += step;

        let swing = pip.y - self.turn;
        if (swing > 0.0) == self.rising {
            self.turn = pip.y;
        } else if swing.abs() >= HOP {
            self.seen.hops += u32::from(self.rising);
            self.rising = !self.rising;
            self.turn = pip.y;
        }

        let target = cave.target(passed).0;
        if pip.x >= target {
            // The way beyond a missed opening is no way ahead.
            self.seen.missed += u32::from(!self.missing);
            self.missing = true;
            return Some(step);
        }
        self.seen.back += u32::from(self.missing);
        self.missing = false;
        if pip.x > self.furthest {
            let ahead = pip.x - self.furthest;
            self.furthest = pip.x;
            if pip.y > cave.middle(pip.x) {
                self.seen.high += ahead;
            } else {
                self.seen.low += ahead;
            }
        }
        Some(step)
    }

    pub fn end(
        mut self,
        cave: &Cave,
        pip: &Pip,
        passed: usize,
        finished: bool,
        progress: f32,
    ) -> Habits {
        // Beyond the finish line there is no opening left to miss.
        if !finished {
            self.follow(cave, pip, passed);
            self.seen.beyond = (pip.x - cave.target(passed).0).max(0.0);
        }
        let way = cave.finish - cave.start;
        let ahead = progress * way;
        self.seen.high /= way;
        self.seen.low /= way;
        self.seen.centred /= (cave.gate_count() + 1) as f32;
        self.seen.aside = (self.crossed > 0).then(|| self.aside / self.crossed as f32);
        self.seen.detour = (ahead > 0.0).then(|| (self.path - ahead).max(0.0) / ahead.max(SHORT));
        self.seen.pace = USUAL_SECONDS * TICKS_PER_SECOND as f32 / cave.timeout_ticks() as f32;
        self.seen
    }
}

#[cfg(test)]
mod tests;
