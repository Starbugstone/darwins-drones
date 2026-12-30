//! Numerical contract of `dd_neural`, checked on synthetic arrays only.
//!
//! `reference/known_answers.rs` comes from the f64 oracle in `reference/generate.rs`.
//! The closed-form test is derived by hand and does not depend on that oracle.

use dd_neural::{Network, State, HIDDEN, INPUTS, OUTPUTS, PARAM_COUNT};

mod reference {
    pub mod arrays;
    pub mod known_answers;
}
use reference::arrays::{inputs, parameters, TOLERANCE};
use reference::known_answers::TRACE;

fn network(parameters: &[f32]) -> Network {
    match Network::from_slice(parameters) {
        Ok(network) => network,
        Err(_) => panic!("valid parameters were rejected"),
    }
}

fn trace<'a>(
    network: &Network,
    state: &mut State,
    inputs: impl IntoIterator<Item = &'a [f32; INPUTS]>,
) -> Vec<([f32; HIDDEN], [f32; OUTPUTS])> {
    inputs
        .into_iter()
        .map(|input| {
            let output = network.step(input, state);
            (*state.as_array(), output)
        })
        .collect()
}

#[track_caller]
fn assert_close(actual: &[f32], expected: &[f64], what: &str) {
    assert_eq!(actual.len(), expected.len());
    for (i, (&a, &e)) in actual.iter().zip(expected).enumerate() {
        let error = (f64::from(a) - e).abs();
        assert!(error <= TOLERANCE, "{what}[{i}]: got {a}, expected {e}");
    }
}

#[test]
fn dimensions_match_the_baseline() {
    assert_eq!((INPUTS, HIDDEN, OUTPUTS, PARAM_COUNT), (31, 32, 4, 6688));
}

#[test]
fn dense_arrays_match_known_answers() {
    let actual = trace(&network(&parameters()), &mut State::default(), &inputs());
    assert_eq!(actual.len(), TRACE.len());
    for (step, ((hidden, output), (h, o))) in actual.iter().zip(&TRACE).enumerate() {
        assert_close(hidden, h, &format!("step {step} hidden"));
        assert_close(output, o, &format!("step {step} output"));
    }
}

/// One path through the network with every other parameter zero, so each value has
/// a short closed form. Off-diagonal cells expose swapped axes, and r[3] != r[4]
/// distinguishes reset-before from reset-after.
#[test]
fn sparse_path_matches_closed_form() {
    let ln3 = 3f32.ln(); // sigmoid(ln 3) = 3/4
    let mut p = vec![0.0; 6688];
    p[67] = 0.5; // first dense W[2,5]
    p[746] = 0.25; // first dense b[2]
    p[2563] = ln3; // update b[3]
    p[4387] = ln3; // reset b[3]
    p[4490] = 1.0; // candidate W[3,2]
    p[5315] = 2.0; // candidate U[4,3]
    p[6468] = 1.5; // second dense W[7,4]
    p[6655] = 2.0; // head W[1,7]
    p[6679] = -2.0; // head W[3,7]
    p[6684] = -ln3; // head b[0]
    p[6686] = ln3; // head b[2]
    let mut input = [0.0; INPUTS];
    input[5] = 1.0;

    let actual = trace(&network(&p), &mut State::default(), &[input; 4]);
    let (mut h3, mut h4) = (0.0, 0.0);
    for (step, (hidden, output)) in actual.iter().enumerate() {
        h4 = 0.5 * h4 + 0.5 * f64::tanh(2.0 * 0.75 * h3);
        h3 = 0.75 * h3 + 0.25 * 0.75f64.tanh().tanh();
        let mut expected = [0.0; HIDDEN];
        (expected[3], expected[4]) = (h3, h4);
        let down = 1.0 / (1.0 + (-2.0 * (1.5 * h4).tanh()).exp());
        assert_close(hidden, &expected, &format!("step {step} hidden"));
        assert_close(
            output,
            &[0.25, down, 0.75, 1.0 - down],
            &format!("step {step} output"),
        );
    }
}

#[test]
fn interleaved_states_are_independent() {
    let network = network(&parameters());
    let forward = inputs();
    let mut backward = forward;
    backward.reverse();
    let alone = [&forward, &backward].map(|i| trace(&network, &mut State::default(), i));
    assert_ne!(alone[0], alone[1]);

    let (mut a, mut b) = (State::default(), State::default());
    for step in 0..forward.len() {
        let one_a = trace(&network, &mut a, [&forward[step]]);
        let one_b = trace(&network, &mut b, [&backward[step]]);
        assert_eq!(one_a[0], alone[0][step], "first state, step {step}");
        assert_eq!(one_b[0], alone[1][step], "second state, step {step}");
    }
}

#[test]
fn reset_restores_zero_and_repeats_exactly() {
    let network = network(&parameters());
    let mut state = State::default();
    assert_eq!(state.as_array(), &[0.0; HIDDEN]);

    let first = trace(&network, &mut state, &inputs());
    let carried = trace(&network, &mut state, &inputs());
    assert_ne!(first, carried, "state must persist until reset");

    state.reset();
    assert_eq!(state.as_array(), &[0.0; HIDDEN]);
    assert_eq!(first, trace(&network, &mut state, &inputs()));
}

#[test]
fn rejects_wrong_lengths() {
    for length in [0, 1, 2992, 6687, 6689, 13376] {
        let rejected = Network::from_slice(&vec![0.0; length]).is_err();
        assert!(rejected, "accepted {length} parameters");
    }
}

#[test]
fn rejects_nonfinite_parameters_at_every_index() {
    let mut p = parameters();
    for i in 0..p.len() {
        let valid = p[i];
        for bad in [f32::NAN, f32::INFINITY, f32::NEG_INFINITY] {
            p[i] = bad;
            assert!(Network::from_slice(&p).is_err(), "accepted {bad} at {i}");
        }
        p[i] = valid;
    }
    network(&p);
}
