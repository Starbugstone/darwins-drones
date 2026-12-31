//! Practice flights through caves made of rooms. Progress is the way covered
//! between openings. The pilot sees the current opening and the same look
//! lines as in every other cave.

use super::rooms::{Gate, Level, Point, DOOR, MAX_ROOMS};
use super::{events, FlightEvent, Gates, Jets, Network, Pip, Recording, State, Trial};
use super::{DECISION_TICKS, FRAME_TICKS, INPUTS, OUTPUTS};
use serde_json::{json, Value};

#[cfg(test)]
mod tests;

impl Gate {
    fn centre(&self) -> [f32; 2] {
        std::array::from_fn(|i| (self.a[i] + self.b[i]) * 0.5)
    }

    // The gate normal points along one of the four axes. Starting on its
    // plane cannot earn a second pass or turn a missed window into a pass.
    fn before(&self, point: [f32; 2]) -> bool {
        let axis = usize::from(self.dir[0] == 0.0);
        (point[axis] - self.a[axis]) * self.dir[axis] < 0.0
    }

    fn crossed(&self, from: [f32; 2], to: [f32; 2]) -> bool {
        if !self.before(from) || self.before(to) {
            return false;
        }
        let axis = usize::from(self.dir[0] == 0.0);
        let across = 1 - axis;
        // Test the inclusive window at the crossing of the actual, corrected
        // step. Widen first, including before subtraction at a distant gate.
        let from = from.map(f64::from);
        let to = to.map(f64::from);
        let t = (f64::from(self.a[axis]) - from[axis]) / (to[axis] - from[axis]);
        let y = from[across] + t * (to[across] - from[across]);
        let a = f64::from(self.a[across]);
        let b = f64::from(self.b[across]);
        (a.min(b)..=a.max(b)).contains(&y)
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
        // where a block forces Pip over or under it. Cavern gives equal
        // credit on either side of an island. Vertical rooms also count
        // height, with turn gates wherever horizontal travel reverses.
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
        let covered = self.x.covered(point[0]) + self.y.covered(point[1]);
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
        if !trial.alive_before_timeout(tick, pip, level.time_ticks) {
            return;
        }
        let point = [pip.x, pip.y];
        let gate = &level.gates[self.passed];
        let total = level.gates.last().unwrap().s;
        if gate.crossed(from, point) {
            if self.passed + 1 == level.gates.len() {
                trial.finished = true;
                trial.progress = 1.0;
                return;
            }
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

/// Fly from launch to the finish. `decide` sees every input of every decision.
fn fly(
    network: &Network,
    level: &Level,
    events: Option<&mut Vec<FlightEvent>>,
    mut decide: impl FnMut(&[f32; INPUTS]),
    mut capture: impl FnMut(&Pip, u32, u32, &State, Jets),
) -> Trial {
    let mut pip = Pip::at(level.start);
    let mut movers = [false; MAX_ROOMS];
    let mut state = State::default();
    let mut choices = [0.0; OUTPUTS];
    let mut trial = Trial::default();
    let mut leg = Leg::at(level, 0);
    let mut lead = events.map(events::Lead::new);
    for tick in 0..=level.time_ticks {
        let done = trial.finished || pip.hp == 0 || tick == level.time_ticks;
        if tick % FRAME_TICKS == 0 || done {
            capture(&pip, tick, trial.ms, &state, choices);
        }
        if done {
            break;
        }
        if tick % DECISION_TICKS == 0 {
            let fractions = pip.level_lines(level, tick).map(|(_, _, f)| f);
            let target = level.gates[leg.passed].centre();
            let inputs = pip.readings(fractions, target, choices);
            decide(&inputs);
            choices = network.step(&inputs, &mut state);
        }
        let from = [pip.x, pip.y];
        pip.step_level(level, tick, choices, &mut movers);
        leg.advance(
            level,
            &mut trial,
            tick + 1,
            from,
            &pip,
            movers.contains(&true),
        );
        if let Some(lead) = &mut lead {
            lead.observe(&trial, leg.passed, &pip);
        }
    }
    trial.gates = Some(Gates {
        passed: leg.passed,
        total: level.gates.len() - 1,
    });
    if let Some(lead) = lead {
        lead.end(&trial);
    }
    trial
}

pub(crate) fn play_level(network: &Network, level: &Level, record: Recording<'_>) -> Trial {
    let capacity = level.time_ticks.div_ceil(FRAME_TICKS) as usize + 1;
    match record {
        Recording::None => fly(network, level, None, |_| {}, |_, _, _, _, _| {}),
        Recording::Inputs(seen) => fly(
            network,
            level,
            None,
            |inputs| seen.push(*inputs),
            |_, _, _, _, _| {},
        ),
        Recording::Live(sampling) => {
            let (poses, events) = sampling.begin_level(level);
            poses.reserve_exact(capacity);
            let capture = |pip: &Pip, _, t, _: &State, _| poses.push(pip.pose(t));
            fly(network, level, events, |_| {}, capture)
        }
        Recording::Comparison | Recording::LeadComparison(_) => {
            let events = match record {
                Recording::LeadComparison(events) => Some(events),
                _ => None,
            };
            let mut frames = Vec::with_capacity(capacity);
            let capture = |pip: &Pip, tick, t, state: &State, choices| {
                // Moving obstacles stand where they are on this exact tick,
                // whatever its rounded time says.
                let rays = pip
                    .level_lines(level, tick)
                    .map(|(dx, dy, f)| {
                        [
                            (pip.x + dx * f).clamp(0.0, level.size[0]),
                            (pip.y + dy * f).clamp(0.0, level.size[1]),
                        ]
                    })
                    .collect();
                frames.push(pip.observation(t, state, choices, rays));
            };
            let mut trial = fly(network, level, events, |_| {}, capture);
            let mut tape = json!({ "level": level.view() });
            tape["frames"] = Value::Array(frames);
            trial.tape = Some(tape);
            trial
        }
    }
}
