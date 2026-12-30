//! Synthetic presets exercise the same layers as the fixed game network.

use dd_neural::{GameV3, Layout, LoadError, Network, Preset, WeightsError};

type Experiment = Preset<4, 33, 10, 40, 7, 2>;

#[test]
fn versioned_weights_require_matching_dimensions_even_at_the_same_length() {
    // A different shape can have exactly as many weights as the game.
    type SameCount = Preset<5, 24, 26, 32, 10, 4>;
    assert_eq!(SameCount::PARAM_COUNT, 6688);
    let weights = [0.0; 6688];
    let game = GameV3::LAYOUT;
    assert_eq!(
        game,
        Layout {
            version: 3,
            inputs: 31,
            encoded: 24,
            hidden: 32,
            decoded: 12,
            outputs: 4,
        }
    );
    Network::from_versioned_slice(game, &weights).unwrap();
    SameCount::from_versioned_slice(SameCount::LAYOUT, &weights).unwrap();

    for actual in [
        SameCount::LAYOUT,
        Layout { version: 2, ..game },
        Layout { inputs: 32, ..game },
        Layout {
            encoded: 25,
            ..game
        },
        Layout { hidden: 16, ..game },
        Layout {
            decoded: 10,
            ..game
        },
        Layout { outputs: 2, ..game },
    ] {
        let error = Network::from_versioned_slice(actual, &weights).unwrap_err();
        assert_eq!(
            error,
            LoadError::IncompatibleLayout {
                expected: game,
                actual
            }
        );
    }
}

#[test]
fn each_preset_checks_its_own_weight_count_and_values() {
    // 340 encoder, 3 * 2040 GRU, 287 decoder, 16 head.
    assert_eq!(Experiment::PARAM_COUNT, 6763);
    let mut weights = [0.0; 6763];
    assert_eq!(
        Network::from_slice(&weights).unwrap_err(),
        WeightsError::Length { actual: 6763 }
    );
    for actual in [6688, 6762, 6764] {
        let error =
            Experiment::from_versioned_slice(Experiment::LAYOUT, &vec![0.0; actual]).unwrap_err();
        assert_eq!(error, LoadError::Weights(WeightsError::Length { actual }));
    }
    weights[6762] = f32::NAN;
    let error = Experiment::from_versioned_slice(Experiment::LAYOUT, &weights).unwrap_err();
    assert_eq!(
        error,
        LoadError::Weights(WeightsError::NonFinite { index: 6762 })
    );
}

/// The last input affects one output now and the other through old memory.
/// The offsets and the f64 recurrence are independent of the crate's ranges.
#[test]
fn extra_input_reaches_both_outputs_through_the_last_memory_unit() {
    let mut weights = [0.0; 6763];
    weights[329] = 1.5; // encoder W[9,32]
    weights[339] = -0.25; // encoder b[9]
    weights[2379] = -0.5; // update b[39]
    weights[4419] = 1.0; // reset b[39]
    weights[4819] = 0.75; // candidate W[39,9]
    weights[4899] = -2.0; // candidate U[1,39]
    weights[6499] = 1.25; // decoder W[0,39]
    weights[6701] = -1.5; // decoder W[6,1]
    weights[6747] = 2.0; // head W[0,0]
    weights[6760] = -1.0; // head W[1,6]
    weights[6762] = 0.25; // head b[1]

    let network = Experiment::from_slice(&weights).unwrap();
    let mut state = Experiment::initial_state();
    let sigmoid = |v: f64| 1.0 / (1.0 + (-v).exp());
    let close = |got: f32, want: f64| {
        assert!(
            (f64::from(got) - want).abs() < 1e-6,
            "got {got}, expected {want}"
        );
    };
    let (z, r) = (sigmoid(-0.5), sigmoid(1.0));
    let mut expected = [0.0_f64; 40];
    for value in [0.5, -0.25, 1.0, 0.0] {
        let mut input = [0.0; 33];
        input[32] = value;
        let [a, b] = network.step(&input, &mut state);

        let encoded = (1.5 * f64::from(value) - 0.25).tanh();
        expected[1] = 0.5 * expected[1] + 0.5 * (-2.0 * r * expected[39]).tanh();
        expected[39] = z * expected[39] + (1.0 - z) * (0.75 * encoded).tanh();
        for (&got, want) in state.as_array().iter().zip(expected) {
            close(got, want);
        }
        close(a, sigmoid(2.0 * (1.25 * expected[39]).tanh()));
        let decoded = (-1.5 * expected[1]).tanh();
        close(b, sigmoid(0.25 - decoded));
    }
}

#[test]
fn wider_memory_stays_bounded_and_replays_after_reset() {
    let weights: [f32; 6763] = std::array::from_fn(|i| (i * 13 % 47) as f32 / 64.0 - 0.375);
    let network = Experiment::from_slice(&weights).unwrap();
    let mut state = Experiment::initial_state();
    let mut run = || {
        assert_eq!(state.as_array(), &[0.0; 40]);
        let mut outputs = Vec::new();
        for step in 0..16 {
            let input = std::array::from_fn(|i| (i * 7 + step) as f32 / 128.0 - 1.0);
            let output = network.step(&input, &mut state);
            assert!(output.iter().all(|v| (0.0..=1.0).contains(v)));
            assert!(state.as_array().iter().all(|v| (-1.0..=1.0).contains(v)));
            outputs.push(output);
        }
        assert_ne!(state.as_array(), &[0.0; 40]);
        state.reset();
        outputs
    };
    assert_eq!(run(), run());
}
