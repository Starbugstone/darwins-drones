//! Fixed synthetic practice cases. No session state or caller-selected data.

use super::{simulate, trial, Cave, Network, Recording, MOTION, TARGET, TIMEOUT_TICKS};
use crate::score::{Score, Terms};
use dd_neural::{HIDDEN, OUTPUTS, PARAM_COUNT};
use serde::Serialize;

pub(super) const PIP: u32 = u32::from_be_bytes(*b"Pip!");
pub(super) const BOOM: u32 = u32::from_be_bytes(*b"BOOM");

// First weight of each layer's block, and of its biases where a pilot uses
// them. They follow the layout, so a wider memory moves them by itself.
const CANDIDATE: usize = Network::GRU.end - (Network::GRU.end - Network::GRU.start) / 3;
const CANDIDATE_BIAS: usize = Network::GRU.end - HIDDEN;
const DECODER: usize = Network::DECODER.start;
const HEAD: usize = Network::HEAD.start;
const HEAD_BIASES: [usize; OUTPUTS] = {
    let first = Network::HEAD.end - OUTPUTS;
    [first, first + 1, first + 2, first + 3]
};

pub(crate) fn finish_weights() -> [f32; PARAM_COUNT] {
    // One active memory value holds the height of the current opening. It asks
    // for more lift below that height, and less while Pip already climbs. The
    // right jet burns steadily.
    let mut weights = [0.0; PARAM_COUNT];
    weights[TARGET.start + 1] = 2.0;
    weights[MOTION.start + 1] = -1.5;
    weights[CANDIDATE] = 1.0;
    weights[DECODER] = 1.0;
    weights[HEAD] = 1.5;
    let [up, _, _, right] = HEAD_BIASES;
    weights[up] = -0.4;
    weights[right] = 0.6;
    weights
}

pub(super) fn finish_pilot() -> Network {
    Network::from_slice(&finish_weights()).unwrap()
}

pub(crate) fn impact_weights() -> [f32; PARAM_COUNT] {
    let mut weights = [0.0; PARAM_COUNT];
    let [up, _, left, _] = HEAD_BIASES;
    // Both burn hard and steadily, up into the roof and back into the wall.
    weights[up] = 3.0;
    weights[left] = 3.0;
    weights
}

pub(super) fn impact_pilot() -> Network {
    Network::from_slice(&impact_weights()).unwrap()
}

pub(super) fn timeout_pilot() -> Network {
    // Constant candidate, half retained per decision and no link to any jet.
    // The up jet stays too weak to lift her.
    let mut weights = [0.0; PARAM_COUNT];
    weights[CANDIDATE_BIAS] = 1.0;
    let [up, ..] = HEAD_BIASES;
    weights[up] = -3.0;
    Network::from_slice(&weights).unwrap()
}

// Widen game values exactly for JSON, as in the comparison tape and live poses.
#[derive(Serialize)]
struct Row {
    tick: u32,
    x: f64,
    y: f64,
    a: f64,
    dx: f64,
    dy: f64,
    jets: [f64; 4],
    choices: [f64; 4],
    hp: u8,
    touching: [bool; 4],
    checkpoint: bool,
    finished: bool,
    progress: f64,
}

#[derive(Serialize)]
struct Fixture {
    id: &'static str,
    seed: u32,
    style: &'static str,
    rows: Vec<Row>,
    score: Score,
}

fn run(id: &'static str, seed: u32, style: &'static str, network: Network) -> Fixture {
    let mut rows = Vec::with_capacity(TIMEOUT_TICKS as usize);
    let result = simulate(
        &network,
        &Cave::new(seed, style),
        |tick, pip, choices, trial, _| {
            rows.push(Row {
                tick,
                x: pip.x.into(),
                y: pip.y.into(),
                a: pip.a.into(),
                dx: pip.dx.into(),
                dy: pip.dy.into(),
                jets: pip.jets.map(f64::from),
                choices: choices.map(f64::from),
                hp: pip.hp,
                touching: pip.touching,
                checkpoint: trial.checkpoint,
                finished: trial.finished,
                progress: trial.progress.into(),
            });
        },
        |_, _, _, _| {},
    );
    assert!(
        result == trial(&network, seed, style, Recording::None),
        "observing {id} changed the trial outcome"
    );
    Fixture {
        id,
        seed,
        style,
        rows,
        score: Score::for_trials(&[result], Terms::default()),
    }
}

#[derive(Serialize)]
struct Report {
    version: u8,
    fixtures: [Fixture; 3],
}

/// Run the fixed practice fixtures and return JSON with one row per completed tick.
pub fn practice_fixtures() -> String {
    serde_json::to_string(&Report {
        version: 2,
        fixtures: [
            run("finish", PIP, "chamber", finish_pilot()),
            run("impact", BOOM, "chamber", impact_pilot()),
            run("timeout", PIP, "gentle", timeout_pilot()),
        ],
    })
    .unwrap()
}
