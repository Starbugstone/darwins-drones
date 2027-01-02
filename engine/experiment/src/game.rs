//! Pip uses motion v9, the other chassis use v10. All use dd-neural layout 4.
//! One trial owns its cave, inputs, memory and clock. All distances are
//! in illustration units.
//!
//! Screen right is +x, up is +y. Pip has four jets, always in the order up,
//! down, left, right. Each is named after the way it pushes her, and its puff
//! leaves on the other side. Jets are fixed to the screen. Pip
//! never turns. Her lean is only for show, in radians growing CCW. She has a
//! round hitbox.
//! Checkpoints and the finish are curtains that only test the centre as it
//! crosses in their direction. That is rightward, except in rooms. Starter
//! alone accepts the full height of the cave.
//!
//! Input order (v5), sampled before choosing the next power of each jet:
//! 0..16: from the right, every 22.5° CCW, fraction of 64 visible.
//! 16..22: −37.5°, travel, −7.5°, +7.5°, gate bearing, +37.5°. Reach 96.
//! 22..24: x and y step, each as step / (|step| + 0.1).
//! 24..26: offset to the current opening's middle / (60, 22).
//! New cavern plans compress both offsets together and adjust hit fractions
//! for closing speed. See room_trial/navigation.rs. Slot order stays fixed.
//! 26..29: previous horizontal and vertical choices, HP / 100. Signed
//! readings clamp to ±1. Steps, choices and memory start at zero, HP at 100.
//!
//! A choice is the network's raw output, here and in every recording. Only
//! `motion::thrust` turns it into the power asked of a jet, and `jets` holds
//! the power applied after its build-up.

#[cfg(test)]
mod baseline;
mod cave;
mod events;
pub(crate) mod fixtures;
mod flight;
mod habits;
mod hazards;
mod motion;
mod room_trial;
mod rooms;
mod route;
mod sections;
#[cfg(test)]
mod tests;

use crate::sample::{Checkpoint, Course, Marker, Pose, Sampling};
#[cfg(test)]
use cave::LENGTH;
use cave::{Cave, HEIGHT, RADIUS};
use dd_neural::{Network, State, INPUTS, OUTPUTS};
pub(crate) use events::FlightEvent;
pub(crate) use habits::Habits;
use habits::Layout;
pub(crate) use motion::Chassis;
pub(crate) use room_trial::{play_level, Navigation};
pub use room_trial::{OfficialCave, OfficialFlight};
pub use rooms::preview_rooms;
pub(crate) use rooms::{valid_plan, Level, LevelView, RoomPlan};
#[cfg(test)]
pub(crate) use route::Route;
pub(crate) use route::{trial_route, valid_route, PlanRoute};
pub(crate) use sections::{valid_course, CourseSection};
use serde_json::{json, Value};
use std::ops::Range;

const TICKS_PER_SECOND: u32 = 120;
const DECISION_TICKS: u32 = TICKS_PER_SECOND / 30;
const FRAME_TICKS: u32 = TICKS_PER_SECOND / 15;
const TIMEOUT_TICKS: u32 = 10 * TICKS_PER_SECOND;
// A step this long reads as one half. Without gravity and drag Pip has to brake
// against her own speed, so slow drifting must already read clearly. Faster
// steps come closer and closer to one, so no speed is ever off the scale.
const HALF_READING: f32 = 0.1;

/// Actual power in screen directions up, down, left, right.
type Jets = [f32; 4];
/// Horizontal and vertical commands. Positive is right and up.
type Axes = [f32; OUTPUTS];

// Layout v5 places the 22 wall sensors first, then motion, target and feedback.
const NEAR_RANGE: f32 = 64.0;
const FAR_RANGE: f32 = 96.0;
const NEAR: Range<usize> = 0..16;
const FAR: Range<usize> = NEAR.end..NEAR.end + 6;
const RAYS: Range<usize> = NEAR.start..FAR.end;
const MOTION: Range<usize> = RAYS.end..RAYS.end + 2;
const TARGET: Range<usize> = MOTION.end..MOTION.end + 2;
const FEEDBACK: Range<usize> = TARGET.end..TARGET.end + 3;
const _: () = {
    assert!(Network::LAYOUT.version == 4);
    assert!(Network::LAYOUT.inputs == FEEDBACK.end);
    assert!(Network::LAYOUT.outputs + 1 == FEEDBACK.end - FEEDBACK.start);
};

/// Intermediate checkpoints of one scrolling cave, passed alive and in order.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Gates {
    pub(crate) passed: usize,
    pub(crate) total: usize,
}

/// Progress is the best valid fraction from ledge to finish.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Trial {
    pub(crate) finished: bool,
    pub(crate) checkpoint: bool,
    pub(crate) progress: f32,
    pub(crate) hp: u8,
    pub(crate) ms: u32,
    /// Exclusive tick for the active target. The race stopwatch never resets.
    pub(crate) deadline: Option<u32>,
    /// Only for scrolling caves. A single room has just the `checkpoint` flag.
    pub(crate) gates: Option<Gates>,
    /// One bit per cleared practice checkpoint crossed back through this flight.
    pub(crate) backtracked: u32,
    pub(crate) habits: Habits,
    pub(crate) tape: Option<Value>,
}

impl Trial {
    fn record_return(&mut self, index: usize) {
        const { assert!(rooms::MAX_GATES <= u32::BITS as usize) };
        self.backtracked |= 1 << index;
    }

    pub(crate) fn deadline_ms(&self) -> Option<u32> {
        self.gates.and(self.deadline).map(Self::milliseconds)
    }

    fn milliseconds(tick: u32) -> u32 {
        (tick * 1000 + TICKS_PER_SECOND / 2) / TICKS_PER_SECOND
    }

    // Every cave scores the completed tick. A fatal hit or the last tick still
    // counts its time, but can't credit a crossing.
    fn alive_before_timeout(&mut self, tick: u32, pip: &Pip, timeout: u32) -> bool {
        self.ms = Self::milliseconds(tick);
        self.hp = pip.hp;
        tick < *self.deadline.get_or_insert(timeout) && self.hp > 0
    }

    // Single-room fixtures use the original one-bit checkpoint cursor.
    #[cfg(test)]
    fn advance(&mut self, cave: &Cave, tick: u32, from: [f32; 2], pip: &Pip) {
        let mut passed = usize::from(self.checkpoint);
        self.advance_route(cave, tick, from, pip, &mut passed);
    }

    fn advance_route(
        &mut self,
        cave: &Cave,
        tick: u32,
        from: [f32; 2],
        pip: &Pip,
        passed: &mut usize,
    ) {
        if !self.alive_before_timeout(tick, pip, cave.deadline(0, *passed)) {
            return;
        }
        let point = [pip.x, pip.y];
        let crossed = |from: [f32; 2], to: [f32; 2], (x, window): (f32, cave::Window)| {
            if !(from[0] < x && x <= to[0]) {
                return false;
            }
            window.is_none_or(|[low, high]| {
                // Interpolate between actual poses, including any contact
                // correction. Widen before testing the inclusive edges.
                let [x0, y0] = from.map(f64::from);
                let t = (f64::from(x) - x0) / (f64::from(to[0]) - x0);
                let y = y0 + t * (f64::from(to[1]) - y0);
                (f64::from(low)..=f64::from(high)).contains(&y)
            })
        };
        // Reverse the step to test the same opening, including a return
        // from exactly on its plane. A missed gate is never in this range.
        if cave.scroll.is_some() && pip.x < from[0] {
            for i in 0..*passed {
                if crossed(point, from, cave.target(i)) {
                    self.record_return(i);
                    break;
                }
            }
        }
        // One step is shorter than Pip's radius. It cannot reach a
        // second curtain. Missing one keeps it active, even far beyond it.
        let (mut target, mut window) = cave.target(*passed);
        if crossed(from, point, (target, window)) {
            if *passed == cave.gate_count() {
                self.finished = true;
                self.progress = 1.0;
                return;
            }
            *passed += 1;
            self.deadline = Some(cave.deadline(tick, *passed));
            self.checkpoint = *passed == cave.gate_count();
            let fraction = (target - cave.start) / (cave.finish - cave.start);
            self.progress = self.progress.max(fraction);
            (target, window) = cave.target(*passed);
        }
        let Some([low, high]) = window else {
            // Preserve the original full-height warm-up, including slides.
            let progress = (pip.x.min(target) - cave.start) / (cave.finish - cave.start);
            self.progress = self.progress.max(progress);
            return;
        };
        // A miss needs another approach from the left. Sliding along a
        // surface or lining up beyond the curtain earns no new progress.
        if pip.x >= target || pip.touching.contains(&true) {
            return;
        }
        // Credit distance closed to the nearest point of the active window.
        // In line with it this is simply the horizontal fraction travelled.
        let dx = f64::from(target) - f64::from(pip.x);
        let dy = f64::from(pip.y) - f64::from(pip.y.clamp(low, high));
        let remaining = (dx * dx + dy * dy).sqrt();
        let start = f64::from(cave.start);
        let progress = (f64::from(target) - start - remaining) / (f64::from(cave.finish) - start);
        self.progress = self.progress.max(progress as f32);
    }
}

/// A pilot and the body it drives in this level. The synthetic and official
/// fixtures that supply just a network always fly the reference body.
#[derive(Clone, Copy)]
pub(crate) struct Craft<'a> {
    pub(crate) network: &'a Network,
    pub(crate) chassis: Chassis,
}

impl<'a> From<&'a Network> for Craft<'a> {
    fn from(network: &'a Network) -> Self {
        Self {
            network,
            chassis: Chassis::Pip,
        }
    }
}

struct Pip {
    handling: motion::Handling,
    x: f32,
    y: f32,
    /// The lean on screen. No rule of flight, sensing or contact reads it.
    a: f32,
    dx: f32,
    dy: f32,
    jets: Jets,
    touching: [bool; 4],
    hp: u8,
}

impl Pip {
    fn new(cave: &Cave) -> Self {
        Self::at([cave.start, cave.floor[0] + RADIUS])
    }

    fn at([x, y]: [f32; 2]) -> Self {
        Self {
            handling: Chassis::Pip.handling(),
            x,
            y,
            a: 0.0,
            dx: 0.0,
            dy: 0.0,
            jets: [0.0; 4],
            touching: [false; 4],
            hp: 100,
        }
    }

    fn pose(&self, trial: &Trial) -> Pose {
        Pose {
            t: trial.ms,
            heading: self.heading().map(|d| (d * 32767.).round() as i16),
            progress: (trial.progress * 10_000.0).round() as u16,
            x: self.x,
            y: self.y,
            a: self.a,
            hp: self.hp,
            jets: self.jets.map(percent),
        }
    }

    // At rest look straight ahead. Ignore tiny changes of direction at launch.
    fn heading(&self) -> [f32; 2] {
        let speed = (self.dx * self.dx + self.dy * self.dy).sqrt();
        if speed > 0.001 {
            [self.dx / speed, self.dy / speed]
        } else {
            [1., 0.]
        }
    }

    /// Keep a full ring and four oblique rays. Two long rays follow travel
    /// and the next required crossing, independently of Pip's cosmetic lean.
    fn fan(&self, target: [f32; 2]) -> impl Iterator<Item = (f32, f32)> {
        let fan = |start: f32, step: f32, count, range| {
            let (s, c) = step.to_radians().sin_cos();
            let (mut dy, mut dx) = start.sin_cos();
            (0..count).map(move |_| {
                let line = (dx * range, dy * range);
                (dx, dy) = (dx * c - dy * s, dx * s + dy * c);
                line
            })
        };
        let [vx, vy] = self.heading();
        let (x, y) = (target[0] - self.x, target[1] - self.y);
        let distance = (x * x + y * y).sqrt();
        let ring = fan(0.0, 22.5, NEAR.len(), NEAR_RANGE);
        let ahead = fan(-37.5_f32.to_radians(), 15.0, FAR.len(), FAR_RANGE);
        ring.chain(ahead.enumerate().map(move |(i, fixed)| match i {
            1 => (vx * FAR_RANGE, vy * FAR_RANGE),
            4 if distance > 0.0 => (x / distance * FAR_RANGE, y / distance * FAR_RANGE),
            4 => (FAR_RANGE, 0.0),
            _ => fixed,
        }))
    }

    fn lines<'a>(
        &'a self,
        cave: &'a Cave,
        target: [f32; 2],
    ) -> impl Iterator<Item = (f32, f32, f32)> + 'a {
        self.fan(target)
            .map(move |(dx, dy)| (dx, dy, cave.visible(self.x, self.y, dx, dy)))
    }

    fn inputs(&self, cave: &Cave, passed: impl Into<usize>, previous: Axes) -> [f32; INPUTS] {
        let target = cave.aim(passed);
        let fractions = self.lines(cave, target).map(|(_, _, fraction)| fraction);
        self.readings(fractions, target, previous)
    }

    fn readings(
        &self,
        fractions: impl Iterator<Item = f32>,
        [target, centre]: [f32; 2],
        previous: Axes,
    ) -> [f32; INPUTS] {
        let mut values = [0.0; INPUTS];
        for (slot, fraction) in values[RAYS].iter_mut().zip(fractions) {
            *slot = fraction;
        }
        values[MOTION].copy_from_slice(&[speed_reading(self.dx), speed_reading(self.dy)]);
        values[TARGET].copy_from_slice(&[
            ((target - self.x) / 60.0).clamp(-1.0, 1.0),
            ((centre - self.y) / 22.0).clamp(-1.0, 1.0),
        ]);
        let [x, y] = previous;
        values[FEEDBACK].copy_from_slice(&[x, y, self.hp as f32 / 100.0]);
        values
    }

    fn frame(&self, cave: &Cave, passed: usize, t: u32, state: &State, choices: Axes) -> Value {
        let rays: Vec<_> = self
            .lines(cave, cave.aim(passed))
            .map(|(dx, dy, fraction)| {
                // Rounding at an end wall can otherwise put x just outside.
                [
                    (self.x + dx * fraction).clamp(0.0, cave.length()),
                    self.y + dy * fraction,
                ]
            })
            .collect();
        self.observation(t, state, choices, rays)
    }

    fn observation(&self, t: u32, state: &State, choices: Axes, rays: Vec<[f32; 2]>) -> Value {
        json!({
            "t": t, "x": self.x, "y": self.y, "a": self.a, "hp": self.hp,
            "memory": state.as_array(), "rays": rays, "choices": choices, "jets": self.jets,
        })
    }
}

impl Cave {
    fn aim(&self, passed: impl Into<usize>) -> [f32; 2] {
        let (x, window) = self.target(passed);
        [
            x,
            window.map_or_else(|| self.middle(x), |[low, high]| (low + high) * 0.5),
        ]
    }

    fn gates(&self, passed: usize) -> Option<Gates> {
        self.scroll.as_ref().map(|_| Gates {
            passed,
            total: self.gate_count(),
        })
    }

    fn course(&self) -> Course {
        Course {
            length: self.length().into(),
            screen_width: self.scroll.as_ref().map(|_| route::SCREEN_WIDTH),
            time_limit_ms: self
                .scroll
                .as_ref()
                .map(|s| s.timeout_ticks() * 1000 / TICKS_PER_SECOND),
            gate_limits_ms: self.scroll.as_ref().map(|_| {
                vec![route::SCREEN_TICKS * 1000 / TICKS_PER_SECOND; self.gate_count() + 1]
            }),
            checkpoints: self.scroll.as_ref().map(|_| {
                (0..self.gate_count())
                    .map(|i| {
                        let (x, window) = self.target(i);
                        Checkpoint {
                            x: x.into(),
                            window: window.map(|w| w.map(f64::from)),
                        }
                    })
                    .collect()
            }),
            height: HEIGHT.into(),
            gate: self.gate.into(),
            finish: self.finish.into(),
            gate_window: self.gate_window.map(|w| w.map(f64::from)),
            finish_window: self.finish_window.map(|w| w.map(f64::from)),
            roof: self.outline(&self.roof),
            floor: self.outline(&self.floor),
            hazards: self
                .hazards
                .iter()
                .flatten()
                .map(|h| Marker {
                    kind: h.kind.into(),
                    side: h.side.into(),
                    start: h.start.into(),
                    tip: h.tip.into(),
                    end: h.end.into(),
                })
                .collect(),
        }
    }
}

fn speed_reading(step: f32) -> f32 {
    step / (step.abs() + HALF_READING)
}

// Round in f64 so that a reader who widens the same power gets the same number.
fn percent(power: f32) -> u8 {
    (f64::from(power) * 100.0).round() as u8
}

pub(crate) enum Recording<'a> {
    None,
    Live(&'a mut Sampling),
    Comparison,
    LeadComparison(&'a mut Vec<FlightEvent>),
    /// Every input of every decision, for a network that anyone can follow.
    Inputs(&'a mut Vec<[f32; INPUTS]>),
}

/// Session input must pass `valid_course` before reaching a trial.
pub(crate) fn trial_planned<'a, 'n>(
    craft: impl Into<Craft<'n>>,
    seed: u32,
    style: &str,
    record: impl Into<Recording<'a>>,
    sections: Option<&[CourseSection]>,
) -> Trial {
    assert!(valid_course(style, sections), "invalid cave plan");
    match style {
        "chamber" | "gentle" | "starter" | "breeze" => trial(craft, seed, style, record),
        _ => play(craft.into(), Cave::planned(seed, sections), record.into()),
    }
}

fn trial<'a, 'n>(
    craft: impl Into<Craft<'n>>,
    seed: u32,
    style: &str,
    record: impl Into<Recording<'a>>,
) -> Trial {
    play(craft.into(), Cave::new(seed, style), record.into())
}

// Ordinary play specializes the loop with an empty tick observer.
fn ignore_tick(_: u32, _: &Pip, _: Axes, _: &Trial, _: usize) {}

fn play(craft: Craft<'_>, cave: Cave, record: Recording<'_>) -> Trial {
    let capacity = cave.timeout_ticks().div_ceil(FRAME_TICKS) as usize + 1;
    match record {
        Recording::None => simulate(craft, &cave, ignore_tick, |_, _, _, _, _| {}),
        Recording::Inputs(seen) => {
            seen.push(Pip::new(&cave).inputs(&cave, 0usize, [0.0; OUTPUTS]));
            simulate(
                craft,
                &cave,
                |tick, pip, choices, trial, passed| {
                    let ended = trial.finished || pip.hp == 0 || trial.deadline == Some(tick);
                    if tick % DECISION_TICKS == 0 && !ended {
                        seen.push(pip.inputs(&cave, passed, choices));
                    }
                },
                |_, _, _, _, _| {},
            )
        }
        Recording::Live(sampling) => {
            let (poses, events) = sampling.begin(|| cave.course());
            poses.reserve_exact(capacity);
            let trial = record_flight(craft, &cave, events, |pip, trial, _, _, _| {
                poses.push(pip.pose(trial));
            });
            sampling.deadlines.extend(trial.deadline_ms());
            trial
        }
        Recording::Comparison | Recording::LeadComparison(_) => {
            let events = match record {
                Recording::LeadComparison(events) => Some(events),
                _ => None,
            };
            let mut frames = Vec::with_capacity(capacity);
            let mut result = record_flight(
                craft,
                &cave,
                events,
                |pip, trial, state, choices, passed| {
                    frames.push(pip.frame(&cave, passed, trial.ms, state, choices));
                },
            );
            let mut tape = json!(cave.course());
            tape["frames"] = Value::Array(frames);
            result.tape = Some(tape);
            result
        }
    }
}

fn record_flight(
    craft: Craft<'_>,
    cave: &Cave,
    events: Option<&mut Vec<FlightEvent>>,
    capture: impl FnMut(&Pip, &Trial, &State, Axes, usize),
) -> Trial {
    let Some(events) = events else {
        return simulate(craft, cave, ignore_tick, capture);
    };
    let mut lead = events::Lead::new(events);
    let trial = simulate(
        craft,
        cave,
        |_, pip, _, trial, passed| lead.observe(trial, passed, pip),
        capture,
    );
    lead.end(&trial);
    trial
}

/// Carry one clock, pilot and gate cursor from launch to finish. Both
/// recordings sample before alternate decisions, plus the exact last tick.
fn simulate<'n>(
    craft: impl Into<Craft<'n>>,
    cave: &Cave,
    mut observe: impl FnMut(u32, &Pip, Axes, &Trial, usize),
    mut capture: impl FnMut(&Pip, &Trial, &State, Axes, usize),
) -> Trial {
    let Craft { network, chassis } = craft.into();
    let mut pip = Pip::new(cave);
    pip.handling = chassis.handling();
    let mut state = State::default();
    let mut choices = [0.0; OUTPUTS];
    let mut result = Trial::default();
    let mut passed = 0usize;
    let mut watch = habits::Watch::default();
    let timeout = cave.timeout_ticks();
    for tick in 0..=timeout {
        let done = result.finished || pip.hp == 0 || result.deadline == Some(tick);
        if tick % FRAME_TICKS == 0 || done {
            // Report the choices that produced this pose, still zero at tick 0.
            capture(&pip, &result, &state, choices, passed);
        }
        if done {
            break;
        }
        if tick % DECISION_TICKS == 0 {
            let inputs = pip.inputs(cave, passed, choices);
            watch.look(cave, &pip, passed, pip.x, &inputs[NEAR]);
            let next = network.step(&inputs, &mut state);
            watch.choose(choices, next);
            choices = next;
        }
        let from = [pip.x, pip.y];
        let hp = pip.hp;
        pip.step(cave, choices);
        watch.tick(tick + 1, hp, pip.hp);
        let opening = passed;
        result.advance_route(cave, tick + 1, from, &pip, &mut passed);
        if passed != opening || result.finished {
            watch.pass(cave, from, &pip, opening);
        }
        observe(tick + 1, &pip, choices, &result, passed);
    }
    result.gates = cave.gates(passed);
    result.habits = watch.end(cave, &pip, passed, pip.x, &result);
    result
}
