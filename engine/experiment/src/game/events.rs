//! Read the lead's completed ticks before poses are thinned for playback.

use super::Trial;
use serde::Serialize;

#[derive(Serialize)]
pub(crate) struct FlightEvent {
    t: u32,
    kind: Kind,
}

#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    Progress,
    Impact,
    Checkpoint,
    Finish,
    Loss,
    Timeout,
}

// At most 100 HP drops, five first passages, ten tenths and one ending.
pub(super) struct Lead<'a> {
    events: &'a mut Vec<FlightEvent>,
    hp: u8,
    passed: usize,
    next_tenth: u8,
}

impl<'a> Lead<'a> {
    pub fn new(events: &'a mut Vec<FlightEvent>) -> Self {
        Self {
            events,
            hp: 100,
            passed: 0,
            next_tenth: 1,
        }
    }

    pub fn observe(&mut self, trial: &Trial, passed: usize) {
        let mut emit = |kind| self.events.push(FlightEvent { t: trial.ms, kind });
        if trial.hp < self.hp {
            emit(Kind::Impact);
            self.hp = trial.hp;
        }
        if passed > self.passed {
            emit(Kind::Checkpoint);
            self.passed = passed;
        }
        while self.next_tenth <= 10 && trial.progress >= f32::from(self.next_tenth) / 10.0 {
            emit(Kind::Progress);
            self.next_tenth += 1;
        }
    }

    pub fn end(self, trial: &Trial) {
        let kind = if trial.finished {
            Kind::Finish
        } else if trial.hp == 0 {
            Kind::Loss
        } else {
            Kind::Timeout
        };
        self.events.push(FlightEvent { t: trial.ms, kind });
    }
}
