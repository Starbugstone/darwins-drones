//! Offline f64 oracle that prints `known_answers.rs`. Cargo does not build it and
//! it shares no code with `dd_neural`.
//!
//! Never redirect the output straight onto `known_answers.rs`: the shell empties
//! that file first, so a failed run would destroy the fixture. Follow the
//! temporary-file and comparison steps in `engine/neural/README.md`, and replace
//! the fixture only after a successful run and a reviewed diff.
//!
//! Before printing, it applies plausible layout and equation mistakes and panics
//! if the arrays could not tell one of them apart from the declared convention.

mod arrays;
use arrays::{inputs, parameters, STEPS, TOLERANCE};

/// Memory cells, then the sizes of one gate's `W` and `U`, and of the whole gate.
const CELLS: usize = 32;
const W: usize = CELLS * 24;
const U: usize = CELLS * CELLS;
const GATE: usize = W + U + CELLS;

/// Flat offsets: first dense, update, reset, candidate, second dense, head, end.
const AT: [usize; 7] = {
    let gates = 24 * (29 + 1);
    let decoder = gates + 3 * GATE;
    let head = decoder + 12 * (CELLS + 1);
    let end = head + 2 * (12 + 1);
    [0, gates, gates + GATE, gates + 2 * GATE, decoder, head, end]
};

#[derive(Clone, Copy, PartialEq)]
enum Rule {
    Declared,
    RoundToF32,
    FlippedUpdate,
    ResetAfter,
    NoReset,
    NoMemory,
}
use Rule::*;

type Trace = Vec<(Vec<f64>, Vec<f64>)>;

/// `W a + U h + b` for the block at `at`; dense layers pass an empty `h`.
fn affine(rule: Rule, p: &[f64], at: usize, rows: usize, a: &[f64], h: &[f64]) -> Vec<f64> {
    let round = |v: f64| {
        if rule == RoundToF32 {
            v as f32 as f64
        } else {
            v
        }
    };
    let (u_at, b_at) = (at + rows * a.len(), at + rows * (a.len() + h.len()));
    let row = |r: usize| {
        let w = (0..a.len()).map(|c| p[at + r * a.len() + c] * a[c]);
        let u = (0..h.len()).map(|c| p[u_at + r * h.len() + c] * h[c]);
        w.chain(u)
            .fold(p[b_at + r], |sum, term| round(sum + round(term)))
    };
    (0..rows).map(row).collect()
}

fn run(rule: Rule, p: &[f64]) -> Trace {
    let round = |v: f64| {
        if rule == RoundToF32 {
            v as f32 as f64
        } else {
            v
        }
    };
    let tanh = |v: Vec<f64>| v.into_iter().map(|x| round(x.tanh())).collect::<Vec<_>>();
    let sigmoid = |v: Vec<f64>| {
        v.into_iter()
            .map(|x| round(1.0 / (1.0 + (-x).exp())))
            .collect::<Vec<_>>()
    };
    let mut h = vec![0.0; CELLS];
    let mut trace = Trace::new();
    for input in inputs() {
        let x = tanh(affine(rule, p, AT[0], 24, &input.map(f64::from), &[]));
        let z = sigmoid(affine(rule, p, AT[1], CELLS, &x, &h));
        let r = sigmoid(affine(rule, p, AT[2], CELLS, &x, &h));
        let candidate = |h: &[f64]| affine(rule, p, AT[3], CELLS, &x, h);
        let c = tanh(match rule {
            NoReset => candidate(&h),
            ResetAfter => {
                let (all, base) = (candidate(&h), candidate(&[0.0; CELLS]));
                (0..CELLS)
                    .map(|i| base[i] + r[i] * (all[i] - base[i]))
                    .collect()
            }
            _ => candidate(&(0..CELLS).map(|i| round(r[i] * h[i])).collect::<Vec<_>>()),
        });
        for i in 0..CELLS {
            let keep = if rule == FlippedUpdate {
                1.0 - z[i]
            } else {
                z[i]
            };
            h[i] = round(round(keep * h[i]) + round(round(1.0 - keep) * c[i]));
        }
        let y = tanh(affine(rule, p, AT[4], 12, &h, &[]));
        trace.push((h.clone(), tanh(affine(rule, p, AT[5], 2, &y, &[]).into_iter().map(|x| x * 0.5).collect())));
        if rule == NoMemory {
            h.fill(0.0);
        }
    }
    trace
}

fn deviation(a: &Trace, b: &Trace) -> f64 {
    let flat = |t: &Trace| {
        t.iter()
            .flat_map(|(h, o)| [h.clone(), o.clone()].concat())
            .collect::<Vec<_>>()
    };
    flat(a)
        .iter()
        .zip(flat(b))
        .map(|(a, b)| (a - b).abs())
        .fold(0.0, f64::max)
}

/// The parameters as seen by an implementation that reads this matrix column-major.
fn transpose(p: &mut [f64], at: usize, rows: usize, cols: usize) {
    let old = p[at..at + rows * cols].to_vec();
    for i in 0..old.len() {
        p[at + i] = old[(i % cols) * rows + i / cols];
    }
}

fn layout_mistakes(p: &[f64]) -> Vec<(String, Vec<f64>)> {
    let mut found = Vec::new();
    let mut add = |name: String, edit: &dyn Fn(&mut Vec<f64>)| {
        let mut q = p.to_vec();
        edit(&mut q);
        found.push((name, q));
    };
    add("one-element offset".into(), &|q| q.rotate_left(1));
    for (block, rows, cols) in [
        (0, 24, 29),
        (1, CELLS, 24),
        (2, CELLS, 24),
        (3, CELLS, 24),
        (4, 12, CELLS),
        (5, 2, 12),
    ] {
        add(format!("block {block}: W column-major"), &|q| {
            transpose(q, AT[block], rows, cols)
        });
        add(format!("block {block}: b first"), &|q| {
            q[AT[block]..AT[block + 1]].rotate_left(rows)
        });
    }
    for gate in 1..4 {
        add(format!("block {gate}: U column-major"), &|q| {
            transpose(q, AT[gate] + W, CELLS, CELLS)
        });
        add(format!("block {gate}: U before W"), &|q| {
            q[AT[gate]..AT[gate] + W + U].rotate_left(U)
        });
    }
    for (a, b) in [(1, 2), (1, 3), (2, 3)] {
        add(format!("blocks {a} and {b} swapped"), &|q| {
            (0..GATE).for_each(|i| q.swap(AT[a] + i, AT[b] + i))
        });
    }
    found
}

fn main() {
    let p: Vec<f64> = parameters().into_iter().map(f64::from).collect();
    assert_eq!(p.len(), AT[6]);
    let reference = run(Declared, &p);

    let rounding = deviation(&reference, &run(RoundToF32, &p));
    eprintln!("{rounding:.1e}  f32 rounding");
    assert!(rounding < TOLERANCE / 10.0);

    let equations = [
        ("update flipped", FlippedUpdate),
        ("reset after U", ResetAfter),
        ("no reset", NoReset),
        ("no memory", NoMemory),
    ];
    let equations = equations.map(|(name, rule)| (name.to_string(), run(rule, &p)));
    let layouts = layout_mistakes(&p)
        .into_iter()
        .map(|(name, q)| (name, run(Declared, &q)));
    for (name, trace) in equations.into_iter().chain(layouts) {
        let error = deviation(&reference, &trace);
        eprintln!("{error:.1e}  {name}");
        assert!(error > TOLERANCE * 100.0, "arrays cannot detect: {name}");
    }

    println!(
        "//! Numerical reference v3. Generated by `generate.rs` from `arrays.rs`; do not edit."
    );
    println!("\n/// Hidden state and output after each step, starting from zero state.");
    println!("#[rustfmt::skip]\npub const TRACE: [([f64; {CELLS}], [f64; 2]); {STEPS}] = [");
    for (hidden, output) in &reference {
        println!("    ([");
        for half in hidden.chunks(8) {
            println!(
                "        {},",
                half.iter()
                    .map(|v| format!("{v:.9}"))
                    .collect::<Vec<_>>()
                    .join(", ")
            );
        }
        println!(
            "    ], [{}]),",
            output
                .iter()
                .map(|v| format!("{v:.9}"))
                .collect::<Vec<_>>()
                .join(", ")
        );
    }
    println!("];");
}
