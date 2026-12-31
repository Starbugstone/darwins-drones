//! On-demand inspection of the saved winner, independent of any running session.

use super::{values, Checkpoint, Header, Network, PlanRoute, Session, PILOT_BYTES};
use serde::Serialize;
use std::ops::Range;

// Offsets count f32 parameters. W is rows by cols, U (if present) is
// rows by rows, and b has one entry per row. Both matrices are row-major.
#[derive(Serialize)]
struct Block {
    name: &'static str,
    rows: usize,
    cols: usize,
    w: usize,
    u: Option<usize>,
    b: usize,
}

fn blocks() -> [Block; 6] {
    let layout = Network::LAYOUT;
    let dense = |name, range: Range<usize>, rows, cols| Block {
        name,
        rows,
        cols,
        w: range.start,
        u: None,
        b: range.end - rows,
    };
    let gate = |name, index: usize| {
        let rows = layout.hidden;
        let cols = layout.encoded;
        let size = Network::GRU.len() / 3;
        let w = Network::GRU.start + index * size;
        Block {
            name,
            rows,
            cols,
            w,
            u: Some(w + rows * cols),
            b: w + size - rows,
        }
    };
    [
        dense("encoder", Network::ENCODER, layout.encoded, layout.inputs),
        gate("update", 0),
        gate("reset", 1),
        gate("candidate", 2),
        dense("decoder", Network::DECODER, layout.decoded, layout.hidden),
        dense("output", Network::HEAD, layout.outputs, layout.decoded),
    ]
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Champion {
    seed: u32,
    generation: usize,
    generations: usize,
    continued: bool,
    population: usize,
    rank: usize,
    generator: u8,
    route_seed: Option<u32>,
    screens: usize,
    layout: u8,
    input_order: u8,
    dimensions: [usize; 5],
    parameters: usize,
    blocks: [Block; 6],
    sigma: f64,
    weights: Vec<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    reference: Option<Reference>,
    /// The bot's very first champion. Only a later level reports it, if the save has it.
    #[serde(skip_serializing_if = "Option::is_none")]
    first: Option<First>,
}

#[derive(Serialize)]
struct Reference {
    kind: &'static str,
    sigma: f64,
    weights: Vec<f64>,
}

#[derive(Serialize)]
struct First {
    sigma: f64,
    weights: Vec<f64>,
}

// Widen exactly so JSON.parse recovers the original f32 values as
// JavaScript numbers, including a negative zero.
fn parameters(record: &[u8]) -> (f64, Vec<f64>) {
    let (sigma, weights) = values(record);
    (f64::from(sigma), weights.map(f64::from).collect())
}

fn reference(header: &Header, archive: &[u8]) -> Option<Reference> {
    let (kind, index) = if header.continued {
        // After the older champions, the previous level's winner is either
        // frozen initial slot zero or the sole remaining record.
        ("previous", header.older_champions().count())
    } else if header.generation > 1 {
        ("first", 0)
    } else {
        return None;
    };
    let start = index * PILOT_BYTES;
    let (sigma, weights) = parameters(&archive[start..start + PILOT_BYTES]);
    Some(Reference {
        kind,
        sigma,
        weights,
    })
}

impl Session {
    /// Validate the whole checkpoint and return JSON for the current winner
    /// and the earlier comparison winners, if present. No session is rebuilt.
    pub fn inspect_champion(bytes: &[u8]) -> Result<String, String> {
        let Checkpoint {
            header,
            ranked,
            archive,
            kept_first,
            ..
        } = Checkpoint::read(bytes)?;
        // A validated population contains at least 16 complete records.
        let (sigma, weights) = parameters(&ranked[..PILOT_BYTES]);
        let route = header.route.as_ref();
        serde_json::to_string(&Champion {
            seed: header.seed,
            generation: header.generation,
            generations: header.generations,
            continued: header.continued,
            population: header.population,
            rank: 1,
            generator: header.rules.generator,
            route_seed: route.map(PlanRoute::seed),
            // Rooms count here as well. One of them can be taller than a screen.
            screens: route.map_or(1, PlanRoute::length),
            layout: header.rules.layout,
            input_order: header.rules.input_order,
            dimensions: header.rules.dimensions,
            parameters: header.rules.parameters,
            blocks: blocks(),
            sigma,
            weights,
            reference: reference(&header, archive),
            first: kept_first.map(|record| {
                let (sigma, weights) = parameters(record);
                First { sigma, weights }
            }),
        })
        .map_err(|error| error.to_string())
    }
}
