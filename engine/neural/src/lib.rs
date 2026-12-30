//! The game's version 3 network uses a dense encoder, a GRU, a dense decoder,
//! and a sigmoid head. All layers use `f32`.
//!
//! [`Network`] uses the [`GameV3`] preset and holds [`PARAM_COUNT`] weights in one
//! flat slice. To test other sizes, declare a separate [`Preset`] at compile time.
//!
//! ```
//! use dd_neural::{Network, State, INPUTS, PARAM_COUNT};
//!
//! let network = Network::from_slice(&[0.0; PARAM_COUNT])?;
//! let mut state = State::default();
//! assert_eq!(network.step(&[0.0; INPUTS], &mut state), [0.5; 4]);
//! # Ok::<(), dd_neural::WeightsError>(())
//! ```

#![forbid(unsafe_code)]

mod dense;
mod gru;
mod preset;

pub use preset::{Layout, LoadError, Memory, Preset, WeightsError};

/// The game's fixed version 3 architecture. Give experiments their own preset.
/// Version 2 had 16 memory values. Version 1 also had 32 inputs and two outputs.
/// The weights of either are never converted.
pub type GameV3 = Preset<3, 31, 24, 32, 12, 4>;
/// The network used by the game.
pub type Network = GameV3;
/// Recurrent memory for one game sequence.
pub type State = Memory<HIDDEN>;

/// Values read by each step, in the order defined by the pilot interface.
pub const INPUTS: usize = Network::LAYOUT.inputs;
/// Values carried from one step to the next.
pub const HIDDEN: usize = Network::LAYOUT.hidden;
/// Values returned by each step, in the order defined by the pilot interface.
pub const OUTPUTS: usize = Network::LAYOUT.outputs;
/// Length of the game's flat weight slice.
pub const PARAM_COUNT: usize = Network::PARAM_COUNT;

const _: () = {
    assert!(Network::LAYOUT.version == 3);
    assert!(INPUTS == 31 && Network::LAYOUT.encoded == 24);
    assert!(HIDDEN == 32 && Network::LAYOUT.decoded == 12);
    assert!(OUTPUTS == 4 && PARAM_COUNT == 6688);
};

#[cfg(test)]
mod tests {
    use super::*;
    use std::ops::Range;

    /// Arbitrary weights from -0.5 to 0.5.
    fn mixed_network() -> Network {
        let weights: [f32; PARAM_COUNT] =
            std::array::from_fn(|i| ((i * 37 + 11) % 101) as f32 / 100.0 - 0.5);
        Network::from_slice(&weights).unwrap()
    }

    /// An arbitrary input that differs at every step of a sequence.
    fn input(step: usize) -> [f32; INPUTS] {
        std::array::from_fn(|i| ((step * 29 + i * 7) % 19) as f32 / 9.0 - 1.0)
    }

    #[test]
    fn rejects_the_wrong_length() {
        for actual in [0, PARAM_COUNT - 1, PARAM_COUNT + 1] {
            let error = Network::from_slice(&vec![0.0; actual]).unwrap_err();
            assert_eq!(error, WeightsError::Length { actual });
        }
    }

    #[test]
    fn rejects_nonfinite_weights_anywhere() {
        for bad in [f32::NAN, f32::INFINITY, f32::NEG_INFINITY] {
            for index in [0, 1500, PARAM_COUNT - 1] {
                let mut weights = [0.0; PARAM_COUNT];
                weights[index] = bad;
                let error = Network::from_slice(&weights).unwrap_err();
                assert_eq!(error, WeightsError::NonFinite { index });
            }
        }
    }

    /// Follows single values through every block, with indices worked out by
    /// hand from the layout table so that a shifted or transposed block fails.
    #[test]
    fn follows_the_documented_layout() {
        let mut weights = [0.0; PARAM_COUNT];
        for (index, value) in [
            (67, 1.5),     // encoder W[2, 5]
            (746, 0.25),   // encoder b[2]
            (2563, -0.75), // update b[3]
            (4393, 1.5),   // reset b[9]
            (4490, 2.0),   // candidate W[3, 2]
            (4634, -1.25), // candidate W[9, 2]
            (5289, 3.0),   // candidate U[3, 9]
            (6211, -0.5),  // candidate b[3]
            (6467, 1.25),  // decoder W[7, 3]
            (6631, 0.125), // decoder b[7]
            (6655, -3.0),  // head W[1, 7]
            (6679, 2.0),   // head W[3, 7]
            (6684, -0.25), // head b[0]
            (6685, 0.75),  // head b[1]
            (6687, -1.5),  // head b[3]
        ] {
            weights[index] = value;
        }
        let network = Network::from_slice(&weights).unwrap();
        let mut x = [0.0; INPUTS];
        x[5] = 0.5;

        let sigmoid = |v: f64| 1.0 / (1.0 + (-v).exp());
        let close = |actual: f32, expected: f64| {
            assert!(
                (f64::from(actual) - expected).abs() < 1e-6,
                "{actual} is not {expected}"
            );
        };
        let encoded = 1.0_f64.tanh();
        let (update_3, reset_9) = (sigmoid(-0.75), sigmoid(1.5));
        let (mut h3, mut h9) = (0.0, 0.0);
        let mut state = State::default();
        for _ in 0..3 {
            let output = network.step(&x, &mut state);
            let candidate_3 = (2.0 * encoded + 3.0 * (reset_9 * h9) - 0.5_f64).tanh();
            h3 = update_3 * h3 + (1.0 - update_3) * candidate_3;
            h9 = 0.5 * h9 + 0.5 * (-1.25 * encoded).tanh();
            for (i, &h) in state.as_array().iter().enumerate() {
                let expected = match i {
                    3 => h3,
                    9 => h9,
                    _ => 0.0,
                };
                close(h, expected);
            }
            close(output[0], sigmoid(-0.25));
            let decoded = (1.25 * h3 + 0.125).tanh();
            close(output[1], sigmoid(-3.0 * decoded + 0.75));
            close(output[2], 0.5);
            close(output[3], sigmoid(2.0 * decoded - 1.5));
        }
    }

    #[test]
    fn keeps_sequences_separate_and_restarts_after_reset() {
        let network = mixed_network();
        let run = |state: &mut State, steps: Range<usize>| -> Vec<_> {
            steps.map(|t| network.step(&input(t), state)).collect()
        };
        let (mut a, mut b) = (State::default(), State::default());
        let (alone_a, alone_b) = (run(&mut a, 0..8), run(&mut b, 100..108));
        assert_ne!(alone_a, alone_b);

        let ended = a.clone();
        assert_ne!(
            run(&mut a, 0..8),
            alone_a,
            "memory must influence the outputs"
        );
        a.reset();
        assert_eq!(a, State::default());
        b.reset();
        for t in 0..8 {
            assert_eq!(network.step(&input(t), &mut a), alone_a[t]);
            assert_eq!(network.step(&input(t + 100), &mut b), alone_b[t]);
        }
        assert_eq!(a, ended);
    }

    #[test]
    fn stays_finite_and_bounded_up_to_the_documented_limit() {
        for limit in [1.0_f32, 1e18] {
            for signs in [[1.0, 1.0], [1.0, -1.0], [-1.0, -1.0]] {
                let weights: [f32; PARAM_COUNT] = std::array::from_fn(|i| limit * signs[i % 2]);
                let network = Network::from_slice(&weights).unwrap();
                let mut state = State::default();
                for t in 0..4 {
                    let x = std::array::from_fn(|i| limit * signs[(i + t) % 2]);
                    let output = network.step(&x, &mut state);
                    assert!(output.iter().all(|y| (0.0..=1.0).contains(y)));
                    assert!(state.as_array().iter().all(|h| (-1.0..=1.0).contains(h)));
                }
            }
        }
    }

    #[test]
    fn nan_input_shows_in_the_outputs_until_reset() {
        let network = mixed_network();
        let mut state = State::default();
        let expected = network.step(&input(0), &mut state);
        let mut bad = input(1);
        bad[7] = f32::NAN;
        for x in [bad, input(2)] {
            assert!(network.step(&x, &mut state).iter().all(|y| y.is_nan()));
        }
        state.reset();
        assert_eq!(network.step(&input(0), &mut state), expected);
    }
}
