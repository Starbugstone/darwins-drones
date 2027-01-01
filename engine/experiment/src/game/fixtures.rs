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
    // One active memory value holds the height of the current opening, less
    // Pip's own climb. Above zero it burns the up jet and below zero the down
    // jet, so she brakes before she gets there. The right jet burns steadily.
    let mut weights = [0.0; PARAM_COUNT];
    weights[TARGET.start + 1] = 4.0;
    weights[MOTION.start + 1] = -3.0;
    weights[CANDIDATE] = 1.0;
    weights[DECODER] = 1.0;
    weights[HEAD] = 2.0;
    weights[HEAD + Network::LAYOUT.decoded] = -2.0;
    let [.., right] = HEAD_BIASES;
    weights[right] = 0.5;
    weights
}

pub(super) fn finish_pilot() -> Network {
    Network::from_slice(&finish_weights()).unwrap()
}

pub(crate) fn impact_weights() -> [f32; PARAM_COUNT] {
    let mut weights = [0.0; PARAM_COUNT];
    let [up, _, left, _] = HEAD_BIASES;
    // Both burn steadily, back into the wall and then up into the roof. Any
    // harder and the first hit would already end the flight.
    weights[up] = 0.875;
    weights[left] = 0.375;
    weights
}

pub(super) fn impact_pilot() -> Network {
    Network::from_slice(&impact_weights()).unwrap()
}

pub(super) fn timeout_pilot() -> Network {
    // Constant candidate, half retained per decision and no link to any jet.
    // Every choice stays at one half, so no jet ever burns.
    let mut weights = [0.0; PARAM_COUNT];
    weights[CANDIDATE_BIAS] = 1.0;
    Network::from_slice(&weights).unwrap()
}

/// Compare the habits of one flight with everything that its pilot saw and chose.
/// This repeats the numbers of the game on purpose, so a change of either one shows.
#[cfg(test)]
pub(super) fn recount(fly: impl Fn(Recording<'_>) -> super::Trial) {
    let mut seen = Vec::new();
    let flown = fly(Recording::Inputs(&mut seen));
    let habits = flown.habits;
    // Pip's radius is 1.25, and each of the first 16 inputs is a look line of 20 units.
    let near = |inputs: &[f32]| inputs[..16].iter().any(|f| f * 20.0 < 1.25 + 1.0);
    let seconds = seen.iter().filter(|inputs| near(&inputs[..])).count() as f32 / 30.0;
    assert!(0.2 < seconds && seconds < flown.ms as f32 / 1000.0 - 0.2);
    assert!(
        (habits.near - seconds).abs() < 0.001,
        "{} {seconds}",
        habits.near
    );

    // Inputs 26 to 29 are the choices before. Only the recording has the last ones.
    let tape = fly(Recording::Comparison).tape.unwrap();
    let last = tape["frames"].as_array().unwrap().last().unwrap()["choices"].clone();
    let mut choices: Vec<[f32; 4]> = seen.iter().map(|i| i[26..30].try_into().unwrap()).collect();
    choices.push(serde_json::from_value(last).unwrap());
    let power = |choice: f32| {
        if choice > 0.5 {
            2.0 * choice - 1.0
        } else {
            0.0
        }
    };
    let jet = |jet: usize| {
        choices
            .windows(2)
            .map(move |c| (power(c[1][jet]) - power(c[0][jet])).abs())
    };
    let changes: f32 = (0..4).flat_map(jet).sum();
    assert!(changes > 1.0);
    assert!(
        (habits.jumpy - changes).abs() < 0.001,
        "{} {changes}",
        habits.jumpy
    );

    assert!(flown.gates.unwrap().passed > 0);
    assert!(habits.centred > 0.0 && habits.aside.is_some());
    // She covers the way in both halves of the cave, and as far as she got ahead.
    assert!(habits.high > 0.1 && habits.low > 0.1);
    assert!((habits.high + habits.low - flown.progress).abs() < 0.01);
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
        score: Score::for_trials(&[result], Terms::default(), None),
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
