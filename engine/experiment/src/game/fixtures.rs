//! Fixed synthetic practice cases. No session state or caller-selected data.

use super::{simulate, trial, Cave, Network, Recording, TIMEOUT_TICKS};
use crate::score::{Score, Terms};
use dd_neural::PARAM_COUNT;
use serde::Serialize;

pub(super) const PIP: u32 = u32::from_be_bytes(*b"Pip!");
pub(super) const BOOM: u32 = u32::from_be_bytes(*b"BOOM");

pub(super) fn finish_pilot() -> Network {
    // One active memory value fed by the current opening's relative x.
    let mut weights = [0.0; PARAM_COUNT];
    weights[27] = 1.0;
    weights[2104] = 1.0;
    weights[2760] = 1.0;
    weights[2964] = 0.2;
    weights[2988] = 0.3;
    weights[2989] = -0.2;
    Network::from_slice(&weights).unwrap()
}

pub(super) fn impact_pilot() -> Network {
    let mut weights = [0.0; PARAM_COUNT];
    weights[PARAM_COUNT - 2..].copy_from_slice(&[-3.5, 20.0]);
    Network::from_slice(&weights).unwrap()
}

pub(super) fn timeout_pilot() -> Network {
    // Constant candidate, half retained per decision and no link to either glow.
    let mut weights = [0.0; PARAM_COUNT];
    weights[2744] = 1.0;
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
    turn: f64,
    glow: [f64; 2],
    choices: [f64; 2],
    hp: u8,
    touching: [bool; 4],
    checkpoint: bool,
    finished: bool,
    progress: f64,
    spin: f64,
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
                turn: pip.turn.into(),
                glow: pip.glow.map(f64::from),
                choices: choices.map(f64::from),
                hp: pip.hp,
                touching: pip.touching,
                checkpoint: trial.checkpoint,
                finished: trial.finished,
                progress: trial.progress.into(),
                spin: trial.spin.into(),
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
        version: 1,
        fixtures: [
            run("finish", PIP, "chamber", finish_pilot()),
            run("impact", BOOM, "chamber", impact_pilot()),
            run("timeout", PIP, "gentle", timeout_pilot()),
        ],
    })
    .unwrap()
}
