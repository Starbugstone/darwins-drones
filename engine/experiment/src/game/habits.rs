//! How one flight was flown. This only reads the flight and never changes it.
//!
//! A pilot chooses 30 times a second, and that is often enough to see a habit.
//! Only the passing of a gate or finish needs its exact tick.

use super::{
    motion::thrust, Axes, Cave, Jets, Pip, Trial, DECISION_TICKS, RADIUS, TICKS_PER_SECOND,
};

/// Seconds from one look to the next.
const LOOK: f32 = DECISION_TICKS as f32 / TICKS_PER_SECOND as f32;
/// The near look lines reach this far.
const REACH: f32 = super::NEAR_RANGE;
/// Pip is near a wall if her body is within one unit of it.
const NEAR: f32 = (RADIUS + 1.0) / REACH;
/// Slower than 1.2 units a second is standing still.
const STILL: f32 = 0.01 * DECISION_TICKS as f32;
/// A hop rises and falls again by at least this much. Less is only a wobble.
const HOP: f32 = 1.0;
/// A flight that ended right after its start has no way to compare a detour with.
const SHORT: f32 = 20.0;
/// Reference duration used to balance habit rewards independently of gate clocks.
/// Longer courses spread the points for a habit over their longer flights.
const USUAL_SECONDS: f32 = 18.0;
const REFERENCE_SCREEN_SECONDS: u32 = 9;

/// What the extra rewards and the comparison after a training read.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct Habits {
    /// Largest one-tick HP loss as a fraction of starting health.
    pub impact: f32,
    /// Mean fraction of top speed at decision time.
    pub speed: f32,
    /// Fraction of flight time left at the first gate, zero if missed.
    pub launch: f32,
    /// Mean speed discounted by the share of jet power in use.
    pub glide: f32,
    /// Cumulative changes of heading, in units of four right angles, capped at one.
    pub turn: f32,
    /// Share of sections completed without damage.
    pub clean: f32,
    /// Sum of speeds through checkpoints divided by all checkpoints.
    pub fast: f32,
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
    /// Openings that lie behind her at the end, and that she never passed.
    pub missed: u32,
    /// Openings she first flew past and then passed after all.
    pub back: u32,
    /// How far beyond the first of the missed openings the flight ended.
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

/// What a flight is measured against. An opening is a gate or the finish, numbered in order.
pub(super) trait Layout {
    /// Length from the launch to the finish.
    fn way(&self) -> f32;
    fn openings(&self) -> usize;
    fn pace_ticks(&self) -> u32;
    /// Exclusive deadline for the current target, including the finish.
    fn deadline(&self, start: u32, passed: usize) -> u32;
    /// How far this place lies behind an opening. Negative in front of it.
    fn beyond(&self, opening: usize, at: [f32; 2]) -> f32;
    /// Whether a step leads from the near side of an opening to its far side, through it or
    /// past it. A cave that turns back can also reach that side somewhere else.
    fn crosses(&self, opening: usize, from: [f32; 2], to: [f32; 2]) -> bool;
    /// How far from its middle a step crosses this opening, and half its width.
    /// Nothing for one as high as the cave.
    fn aside(&self, opening: usize, from: [f32; 2], to: [f32; 2]) -> Option<[f32; 2]>;
    /// Whether this place is in the upper half. `near` holds her near look lines.
    fn upper(&self, opening: usize, at: [f32; 2], near: &[f32]) -> bool;
}

impl Layout for Cave {
    fn way(&self) -> f32 {
        self.finish - self.start
    }

    fn openings(&self) -> usize {
        self.gate_count() + 1
    }

    fn pace_ticks(&self) -> u32 {
        if self.scroll.is_some() {
            self.openings() as u32 * REFERENCE_SCREEN_SECONDS * TICKS_PER_SECOND
        } else {
            self.timeout_ticks()
        }
    }

    fn deadline(&self, start: u32, _: usize) -> u32 {
        if self.scroll.is_some() {
            start + super::route::SCREEN_TICKS
        } else {
            self.timeout_ticks()
        }
    }

    fn beyond(&self, opening: usize, at: [f32; 2]) -> f32 {
        at[0] - self.target(opening).0
    }

    fn crosses(&self, opening: usize, from: [f32; 2], to: [f32; 2]) -> bool {
        self.beyond(opening, from) < 0.0 && self.beyond(opening, to) >= 0.0
    }

    fn aside(&self, opening: usize, from: [f32; 2], to: [f32; 2]) -> Option<[f32; 2]> {
        let (x, window) = self.target(opening);
        let [low, high] = window?;
        let y = from[1] + (to[1] - from[1]) * (x - from[0]) / (to[0] - from[0]);
        Some([(y - (low + high) * 0.5).abs(), (high - low) * 0.5])
    }

    fn upper(&self, _: usize, [x, y]: [f32; 2], _: &[f32]) -> bool {
        y > self.middle(x)
    }
}

/// Follows one flight. `look` runs before each decision, `pass` right after a
/// tick that crossed an opening, and `end` once.
#[derive(Default)]
pub(super) struct Watch {
    velocity: [f32; 2],
    decisions: u32,
    lost_at_gate: u8,
    tick: u32,
    seen: Habits,
    last: Option<[f32; 2]>,
    path: f32,
    furthest: f32,
    // The highest point since she last rose, or the lowest since she last fell.
    turn: f32,
    rising: bool,
    // She has been beyond all openings before this one without passing them first.
    flown_past: usize,
    crossed: u32,
    aside: f32,
}

impl Watch {
    pub fn tick(&mut self, tick: u32, before: u8, after: u8) {
        self.tick = tick;
        self.seen.impact = self
            .seen
            .impact
            .max(f32::from(before.saturating_sub(after)) / 100.0);
    }

    /// `along` is her place on the way from the launch to the finish.
    pub fn look(
        &mut self,
        cave: &impl Layout,
        pip: &Pip,
        opening: usize,
        along: f32,
        near: &[f32],
    ) {
        let step = self.follow(cave, pip, opening, along, near);
        let speed = (pip.dx * pip.dx + pip.dy * pip.dy).sqrt();
        let [dx, dy] = self.velocity;
        let previous = (dx * dx + dy * dy).sqrt();
        self.decisions += 1;
        self.seen.speed += speed / super::motion::TOP_SPEED;
        self.seen.glide +=
            speed / super::motion::TOP_SPEED * (1.0 - pip.jets.iter().sum::<f32>() / 2.0);
        // Ignore noise at rest. The cosine measures how abruptly the heading changed.
        if previous > 0.01 && speed > 0.01 {
            let cosine = (dx * pip.dx + dy * pip.dy) / (previous * speed);
            self.seen.turn += (1.0 - cosine).clamp(0.0, 2.0);
        }
        self.velocity = [pip.dx, pip.dy];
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

    pub fn choose(&mut self, before: Axes, now: Axes) {
        let change = thrust(before).into_iter().zip(thrust(now));
        self.seen.jumpy += change.map(|(a, b)| (b - a).abs()).sum::<f32>();
    }

    /// `from` and `pip` lie on either side of this opening.
    pub fn pass(&mut self, cave: &impl Layout, from: [f32; 2], pip: &Pip, opening: usize) {
        let count = cave.openings();
        if opening == 0 {
            self.seen.launch = 1.0 - self.tick as f32 / cave.deadline(0, 0) as f32;
        }
        let lost = 100 - pip.hp;
        if self.lost_at_gate == lost {
            self.seen.clean += 1.0 / count as f32;
        }
        self.lost_at_gate = lost;
        if opening + 1 < count {
            self.seen.fast += (pip.dx * pip.dx + pip.dy * pip.dy).sqrt()
                / super::motion::TOP_SPEED
                / (count - 1) as f32;
        }
        self.seen.missed = 0;
        self.seen.back += u32::from(opening < self.flown_past);
        let Some([away, half]) = cave.aside(opening, from, [pip.x, pip.y]) else {
            return;
        };
        self.crossed += 1;
        self.aside += away / (2.0 * RADIUS);
        self.seen.centred += (1.0 - away / half).max(0.0);
    }

    /// Follow her place and return the length of her last step.
    fn follow(
        &mut self,
        cave: &impl Layout,
        pip: &Pip,
        opening: usize,
        along: f32,
        near: &[f32],
    ) -> Option<f32> {
        let at = [pip.x, pip.y];
        let Some(from) = self.last.replace(at) else {
            self.furthest = along;
            self.turn = pip.y;
            return None;
        };
        let [dx, dy] = [at[0] - from[0], at[1] - from[1]];
        let step = (dx * dx + dy * dy).sqrt();
        self.path += step;

        let swing = pip.y - self.turn;
        if (swing > 0.0) == self.rising {
            self.turn = pip.y;
        } else if swing.abs() >= HOP {
            self.seen.hops += u32::from(self.rising);
            self.rising = !self.rising;
            self.turn = pip.y;
        }

        // Openings come one after the other, so those behind her are the next few.
        let mut next = opening + self.seen.missed as usize;
        while next > opening && cave.crosses(next - 1, at, from) {
            next -= 1;
        }
        while next < cave.openings() && cave.crosses(next, from, at) {
            next += 1;
            self.flown_past = self.flown_past.max(next);
        }
        self.seen.missed = (next - opening) as u32;
        // The way beyond a missed opening is no way ahead.
        if self.seen.missed == 0 && along > self.furthest {
            let ahead = along - self.furthest;
            self.furthest = along;
            if cave.upper(opening, at, near) {
                self.seen.high += ahead;
            } else {
                self.seen.low += ahead;
            }
        }
        Some(step)
    }

    pub fn end(
        mut self,
        cave: &impl Layout,
        pip: &Pip,
        opening: usize,
        along: f32,
        trial: &Trial,
    ) -> Habits {
        // Beyond the finish line there is no opening left to miss.
        if !trial.finished {
            self.follow(cave, pip, opening, along, &[]);
            if self.seen.missed > 0 {
                self.seen.beyond = cave.beyond(opening, [pip.x, pip.y]).max(0.0);
            }
        }
        let way = cave.way();
        self.seen.speed /= self.decisions.max(1) as f32;
        self.seen.glide /= self.decisions.max(1) as f32;
        self.seen.turn = (self.seen.turn / 4.0).min(1.0);
        let ahead = trial.progress * way;
        self.seen.high /= way;
        self.seen.low /= way;
        self.seen.centred /= cave.openings() as f32;
        self.seen.aside = (self.crossed > 0).then(|| self.aside / self.crossed as f32);
        self.seen.detour = (ahead > 0.0).then(|| (self.path - ahead).max(0.0) / ahead.max(SHORT));
        self.seen.pace = USUAL_SECONDS * TICKS_PER_SECOND as f32 / cave.pace_ticks() as f32;
        self.seen
    }
}

#[cfg(test)]
mod tests;
