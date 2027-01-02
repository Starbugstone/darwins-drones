//! Practice flights through caves made of rooms. Progress is the way covered
//! between openings. The pilot sees the current opening and the same look
//! lines as in every other cave.

use super::habits::{Layout, Watch};
use super::rooms::{Gate, Level, Point, DOOR, OFFICIAL_ROOMS};
use super::{events, Axes, Craft, FlightEvent, Gates, Pip, Recording, State, Trial};
use super::{DECISION_TICKS, FRAME_TICKS, INPUTS, NEAR, OUTPUTS};
use serde_json::{json, Value};

mod navigation;
pub(crate) use navigation::Navigation;
mod official;
#[cfg(test)]
mod tests;

pub use official::{OfficialCave, OfficialFlight};

impl Gate {
    fn centre(&self) -> [f32; 2] {
        std::array::from_fn(|i| (self.a[i] + self.b[i]) * 0.5)
    }

    // The gate normal points along one of the four axes.
    fn beyond(&self, point: [f32; 2]) -> f32 {
        let axis = usize::from(self.dir[0] == 0.0);
        (point[axis] - self.a[axis]) * self.dir[axis]
    }

    // Starting on its plane cannot earn a second pass or turn a missed
    // window into a pass.
    fn before(&self, point: [f32; 2]) -> bool {
        self.beyond(point) < 0.0
    }

    /// Where a step from one side to the other crosses the plane, along the
    /// gate, and the two ends of `opening` there.
    fn crossing(&self, from: [f32; 2], to: [f32; 2], opening: [Point; 2]) -> [f64; 3] {
        let axis = usize::from(self.dir[0] == 0.0);
        let across = 1 - axis;
        // Test at the crossing of the actual, corrected step. Widen first,
        // including before subtraction at a distant gate.
        let from = from.map(f64::from);
        let to = to.map(f64::from);
        let t = (f64::from(self.a[axis]) - from[axis]) / (to[axis] - from[axis]);
        let y = from[across] + t * (to[across] - from[across]);
        let [a, b] = opening.map(|p| f64::from(p[across]));
        [y, a.min(b), a.max(b)]
    }

    fn crossed(&self, from: [f32; 2], to: [f32; 2]) -> bool {
        self.within(from, to, [self.a, self.b])
    }

    fn within(&self, from: [f32; 2], to: [f32; 2], opening: [Point; 2]) -> bool {
        if !self.before(from) || self.before(to) {
            return false;
        }
        let [y, low, high] = self.crossing(from, to, opening);
        (low..=high).contains(&y)
    }
}

impl Layout for Level {
    fn way(&self) -> f32 {
        self.gates.last().unwrap().s
    }

    fn openings(&self) -> usize {
        self.gates.len()
    }

    fn pace_ticks(&self) -> u32 {
        self.pace_ticks
    }

    fn deadline(&self, start: u32, passed: usize) -> u32 {
        if self.gate_ticks.is_empty() {
            self.time_ticks
        } else {
            start + self.gate_ticks[passed]
        }
    }

    fn beyond(&self, opening: usize, at: [f32; 2]) -> f32 {
        self.gates[opening].beyond(at)
    }

    // The way can lie on the far side long before it reaches the opening.
    fn crosses(&self, opening: usize, from: [f32; 2], to: [f32; 2]) -> bool {
        let gate = &self.gates[opening];
        gate.within(from, to, gate.span)
    }

    fn aside(&self, opening: usize, from: [f32; 2], to: [f32; 2]) -> Option<[f32; 2]> {
        let gate = &self.gates[opening];
        let [y, low, high] = gate.crossing(from, to, [gate.a, gate.b]);
        Some([
            (y - (low + high) * 0.5).abs() as f32,
            ((high - low) * 0.5) as f32,
        ])
    }

    // Height rewards measure the local lane within 20 units. Longer
    // sensors must not let distant islands change which half scores.
    fn upper(&self, opening: usize, at: [f32; 2], near: &[f32]) -> bool {
        let [up, down] = [4, 12].map(|line| {
            near.get(line)
                .map(|fraction| (fraction * super::NEAR_RANGE).min(20.0))
        });
        if up != down {
            return up < down;
        }
        let [bottom, top] = self.rooms[self.gates[opening].room].y;
        at[1] > (bottom + top) * 0.5
    }
}

// Signed travel between two openings along one axis. The entire entrance
// scores zero and the entire exit scores full distance, including their
// edges. Overlapping spans require no travel on this axis.
#[derive(Default)]
struct Gap {
    origin: f32,
    sign: f32,
    length: f32,
}

impl Gap {
    fn between(from: [Point; 2], to: [Point; 2], axis: usize) -> Self {
        let [a, b] = from.map(|p| p[axis]);
        let [c, d] = to.map(|p| p[axis]);
        let (origin, distance) = if a.max(b) < c.min(d) {
            (a.max(b), c.min(d) - a.max(b))
        } else {
            (a.min(b), (c.max(d) - a.min(b)).min(0.0))
        };
        Self {
            origin,
            sign: distance.signum(),
            length: distance.abs(),
        }
    }

    fn covered(&self, value: f32) -> f32 {
        ((value - self.origin) * self.sign).clamp(0.0, self.length)
    }
}

struct Leg {
    passed: usize,
    start: f32,
    x: Gap,
    y: Gap,
    scale: f32,
    peak: f32,
    earned: f64,
}

impl Leg {
    fn at(level: &Level, passed: usize) -> Self {
        let (start, entrance) = if passed == 0 {
            // The first doorway extends back over the launch ledge.
            (
                0.0,
                [-DOOR, DOOR].map(|dy| [level.start[0], level.route[1].y + dy]),
            )
        } else {
            let previous = &level.gates[passed - 1];
            (previous.s, previous.span)
        };
        let gate = &level.gates[passed];
        let x = Gap::between(entrance, gate.span, 0);
        // Hall and Passage measure travel across the room, including
        // where a block forces Pip over or under it. Cavern practice
        // uses the same scale but adjusts for the opening in distance().
        // Vertical rooms also count height. There is a turn gate wherever
        // horizontal travel reverses.
        let y = if level.rooms[gate.room].spec.kind.vertical() {
            Gap::between(entrance, gate.span, 1)
        } else {
            Gap::default()
        };
        let scale = (gate.s - start) / (x.length + y.length);
        Self {
            passed,
            start,
            x,
            y,
            scale,
            peak: start,
            earned: f64::from(start),
        }
    }

    fn project(&self, level: &Level, point: Point) -> f32 {
        self.distance(level, point, level.navigation)
    }

    fn distance(&self, level: &Level, point: Point, navigation: Navigation) -> f32 {
        let gate = &level.gates[self.passed];
        // Returning through a turn can put Pip on the far side of the
        // same wall. No position back in an earlier leg can advance this one.
        if self.passed > 0
            && (point[0] < level.rooms[gate.room].x[0]
                || level.gates[self.passed - 1].before(point))
        {
            return self.start;
        }
        // Each component changes by at most the corresponding step.
        // Within a leg, |delta s| <= scale * (|dx| + |dy|).
        let covered = match navigation {
            Navigation::Practice { guidance } if navigation::cavern(level, gate) => {
                navigation::approach(level, gate, point, self.x.origin, guidance)
            }
            _ => self.x.covered(point[0]) + self.y.covered(point[1]),
        };
        (self.start + covered * self.scale).min(gate.s)
    }

    fn advance(
        &mut self,
        level: &Level,
        trial: &mut Trial,
        tick: u32,
        from: [f32; 2],
        pip: &Pip,
        on_mover: bool,
    ) {
        if !trial.alive_before_timeout(tick, pip, level.deadline(0, self.passed)) {
            return;
        }
        let point = [pip.x, pip.y];
        // Official caves have no practice clocks or training penalties.
        // Test the directed openings, including turns and vertical gates.
        if !level.gate_ticks.is_empty() {
            if let Some(i) = level.gates[..self.passed]
                .iter()
                .position(|g| g.crossed(point, from))
            {
                trial.record_return(i);
            }
        }
        let gate = &level.gates[self.passed];
        let total = level.gates.last().unwrap().s;
        if gate.crossed(from, point) {
            if self.passed + 1 == level.gates.len() {
                trial.finished = true;
                trial.progress = 1.0;
                return;
            }
            trial.deadline = Some(level.deadline(tick, self.passed + 1));
            *self = Self::at(level, self.passed + 1);
            trial.checkpoint = self.passed + 1 == level.gates.len();
            trial.progress = trial.progress.max(gate.s / total);
        }
        // A slide, ride or miss can set a new high without earning it.
        // Leaving contact, hovering or revisiting that high cannot cash it
        // in later. Only a valid crossing above guarantees the gate floor.
        let s = self.project(level, point);
        if s <= self.peak {
            return;
        }
        let gain = f64::from(s) - f64::from(self.peak);
        self.peak = s;
        let target = &level.gates[self.passed];
        if on_mover || pip.touching.contains(&true) || !target.before(point) {
            return;
        }
        self.earned += gain;
        let fraction = (self.earned as f32 / total).min(target.s / total - f32::EPSILON);
        trial.progress = trial.progress.max(fraction);
    }
}

/// Fly from launch to the finish. `decide` sees every input of every decision,
/// and `observe` every completed tick.
fn fly<'n>(
    craft: impl Into<Craft<'n>>,
    level: &Level,
    events: Option<&mut Vec<FlightEvent>>,
    mut decide: impl FnMut(&[f32; INPUTS]),
    mut observe: impl FnMut(&Trial, &Leg, &Pip),
    mut capture: impl FnMut(&Pip, u32, &Trial, &State, Axes, &Gate),
) -> Trial {
    let Craft { network, chassis } = craft.into();
    let mut pip = Pip::at(level.start);
    pip.handling = chassis.handling();
    let mut movers = [false; OFFICIAL_ROOMS];
    let mut state = State::default();
    let mut choices = [0.0; OUTPUTS];
    let mut trial = Trial::default();
    let mut leg = Leg::at(level, 0);
    let mut lead = events.map(events::Lead::new);
    let mut watch = Watch::default();
    for tick in 0..=level.time_ticks {
        let done = trial.finished || pip.hp == 0 || trial.deadline == Some(tick);
        if tick % FRAME_TICKS == 0 || done {
            capture(
                &pip,
                tick,
                &trial,
                &state,
                choices,
                &level.gates[leg.passed],
            );
        }
        if done {
            break;
        }
        if tick % DECISION_TICKS == 0 {
            let gate = &level.gates[leg.passed];
            let enhanced =
                level.navigation != Navigation::Legacy && navigation::cavern(level, gate);
            let mut clearance = [0.0; super::RAYS.end];
            let target = gate.centre();
            let fractions = pip
                .level_lines(level, tick, target)
                .enumerate()
                .map(|(i, ray)| {
                    if enhanced {
                        clearance[i] = navigation::clearance(&pip, ray);
                    }
                    ray.2
                });
            let mut inputs = pip.readings(fractions, target, choices);
            // Detour and wall habits use physical distances, independent of guidance.
            let along = leg.distance(level, [pip.x, pip.y], Navigation::Official);
            watch.look(level, &pip, leg.passed, along, &inputs[NEAR]);
            if enhanced {
                inputs[super::RAYS].copy_from_slice(&clearance);
                navigation::sense(&pip, target, &mut inputs);
            }
            decide(&inputs);
            let next = network.step(&inputs, &mut state);
            watch.choose(choices, next);
            choices = next;
        }
        let from = [pip.x, pip.y];
        let hp = pip.hp;
        pip.step_level(level, tick, choices, &mut movers);
        watch.tick(tick + 1, hp, pip.hp);
        let opening = leg.passed;
        leg.advance(
            level,
            &mut trial,
            tick + 1,
            from,
            &pip,
            movers.contains(&true),
        );
        if leg.passed != opening || trial.finished {
            watch.pass(level, from, &pip, opening);
        }
        observe(&trial, &leg, &pip);
        if let Some(lead) = &mut lead {
            lead.observe(&trial, leg.passed, &pip);
        }
    }
    let along = leg.distance(level, [pip.x, pip.y], Navigation::Official);
    trial.habits = watch.end(level, &pip, leg.passed, along, &trial);
    trial.gates = Some(Gates {
        passed: leg.passed,
        total: level.gates.len() - 1,
    });
    if let Some(lead) = lead {
        lead.end(&trial);
    }
    trial
}

pub(crate) fn play_level<'n>(
    craft: impl Into<Craft<'n>>,
    level: &Level,
    record: Recording<'_>,
) -> Trial {
    let capacity = level.time_ticks.div_ceil(FRAME_TICKS) as usize + 1;
    match record {
        Recording::None => fly(
            craft,
            level,
            None,
            |_| {},
            |_, _, _| {},
            |_, _, _, _, _, _| {},
        ),
        Recording::Inputs(seen) => fly(
            craft,
            level,
            None,
            |inputs| seen.push(*inputs),
            |_, _, _| {},
            |_, _, _, _, _, _| {},
        ),
        Recording::Live(sampling) => {
            let (poses, events) = sampling.begin_level(level);
            poses.reserve_exact(capacity);
            let capture =
                |pip: &Pip, _, trial: &Trial, _: &State, _, _: &Gate| poses.push(pip.pose(trial));
            let trial = fly(craft, level, events, |_| {}, |_, _, _| {}, capture);
            sampling.deadlines.extend(trial.deadline_ms());
            trial
        }
        Recording::Comparison | Recording::LeadComparison(_) => {
            let events = match record {
                Recording::LeadComparison(events) => Some(events),
                _ => None,
            };
            let mut frames = Vec::with_capacity(capacity);
            let capture = |pip: &Pip, tick, trial: &Trial, state: &State, choices, gate: &Gate| {
                // Moving obstacles stand where they are on this exact tick,
                // whatever its rounded time says.
                let mut clearance = [0.0; super::RAYS.end];
                let enhanced =
                    level.navigation != Navigation::Legacy && navigation::cavern(level, gate);
                let rays = pip
                    .level_lines(level, tick, gate.centre())
                    .enumerate()
                    .map(|(i, ray @ (dx, dy, f))| {
                        if enhanced {
                            clearance[i] = navigation::clearance(pip, ray);
                        }
                        [
                            (pip.x + dx * f).clamp(0.0, level.size[0]),
                            (pip.y + dy * f).clamp(0.0, level.size[1]),
                        ]
                    })
                    .collect();
                let mut frame = pip.observation(trial.ms, state, choices, rays);
                if enhanced {
                    frame["clearance"] = json!(clearance);
                }
                frames.push(frame);
            };
            let mut trial = fly(craft, level, events, |_| {}, |_, _, _| {}, capture);
            let mut tape = json!({ "level": level.view() });
            tape["frames"] = Value::Array(frames);
            trial.tape = Some(tape);
            trial
        }
    }
}
