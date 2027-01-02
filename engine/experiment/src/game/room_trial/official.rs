//! One brain through one finished cave, for the monthly challenge. Only the
//! server calls this. The game never does, because it never has the cave.

use super::{fly, Leg};
use crate::game::rooms::Level;
use crate::sample::Pose;
use dd_neural::{Network, PARAM_COUNT};
use serde::Serialize;

#[cfg(test)]
mod tests;

/// Up to this size, dd-neural's outputs stay finite. Saves have the same limit.
const LARGEST_WEIGHT: f32 = 1e18;

/// A cave that can be flown. Read it once for any number of brains.
pub struct OfficialCave(Level);

/// What the server keeps of a flight. Both parts tell something about the cave.
pub struct OfficialFlight {
    /// JSON for the ranking rules.
    pub summary: String,
    /// Every frame, for the replay after the month.
    pub recording: Vec<u8>,
}

#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
enum Outcome {
    Finished,
    Destroyed,
    Timeout,
}

#[derive(Serialize)]
struct Summary {
    outcome: Outcome,
    hp: u8,
    /// The time in milliseconds and the HP at each checkpoint, in order.
    gates: Vec<(u32, u8)>,
    /// The time of the finish. A failed flight has none, because its end would
    /// tell how far away a wall is.
    #[serde(skip_serializing_if = "Option::is_none")]
    ms: Option<u32>,
    /// How far a failed flight got along the way, in ten-thousandths of a unit.
    /// Turning back loses nothing, and flying past a gate gains nothing. It's
    /// rounded only here, so that two results compare exactly from now on.
    #[serde(skip_serializing_if = "Option::is_none")]
    reached: Option<u32>,
}

fn read_brain(bytes: &[u8]) -> Result<Network, String> {
    const WRONG: &str = "not a brain that can fly";
    // Before the copy, because anything can come from outside.
    if bytes.len() != PARAM_COUNT * size_of::<f32>() {
        return Err(WRONG.into());
    }
    let weights: Vec<_> = bytes
        .chunks_exact(size_of::<f32>())
        .map(|chunk| f32::from_le_bytes(chunk.try_into().unwrap()))
        .collect();
    if !weights.iter().all(|weight| weight.abs() <= LARGEST_WEIGHT) {
        return Err(WRONG.into());
    }
    Network::from_slice(&weights).map_err(|error| error.to_string())
}

/// Version, then the time of the last frame. The others are 1/15 s apart.
/// All numbers are little-endian.
fn write_recording(poses: &[Pose]) -> Vec<u8> {
    let last = poses.last().map_or(0, |pose| pose.t);
    let mut bytes = b"PIPF\x01".to_vec();
    bytes.extend(last.to_le_bytes());
    for pose in poses {
        for value in [pose.x, pose.y, pose.a] {
            bytes.extend(value.to_le_bytes());
        }
        bytes.push(pose.hp);
        bytes.extend(pose.jets);
    }
    bytes
}

impl OfficialCave {
    pub fn read(bytes: &[u8]) -> Result<Self, String> {
        let mut level = Level::read(bytes)?;
        level.navigation = super::Navigation::Official;
        // Doorways on top of each other leave no way to measure.
        let measured = |i| {
            let leg = Leg::at(&level, i);
            leg.scale.is_finite() && leg.scale > 0.0
        };
        if !(0..level.gates.len()).all(measured) {
            return Err("gates without a distance between them".into());
        }
        Ok(Self(level))
    }

    /// The same brain in the same cave always gives the same flight. An error
    /// is about the brain alone and comes before the first step, so it never
    /// tells anything about the cave.
    pub fn fly(&self, brain: &[u8]) -> Result<OfficialFlight, String> {
        let network = read_brain(brain)?;
        let (mut gates, mut reached, mut poses) = (Vec::new(), 0.0, Vec::new());
        let trial = fly(
            &network,
            &self.0,
            None,
            |_| {},
            |trial, leg, _| {
                if leg.passed > gates.len() {
                    gates.push((trial.ms, trial.hp));
                }
                reached = leg.peak;
            },
            |pip, _, trial, _, _, _| poses.push(pip.pose(trial)),
        );
        let summary = Summary {
            outcome: match trial.hp {
                _ if trial.finished => Outcome::Finished,
                0 => Outcome::Destroyed,
                _ => Outcome::Timeout,
            },
            hp: trial.hp,
            gates,
            ms: trial.finished.then_some(trial.ms),
            reached: (!trial.finished).then(|| (f64::from(reached) * 10_000.0).round() as u32),
        };
        Ok(OfficialFlight {
            summary: serde_json::to_string(&summary).expect("numbers and names only"),
            recording: write_recording(&poses),
        })
    }
}
