//! One step of a gated recurrent unit with `N` inputs and `H` memory units.
//!
//! The weights are three blocks in the order update, reset, candidate. Each
//! block is `W[H][N]`, `U[H][H]`, `b[H]`, with both
//! matrices row-major and one row per memory unit.

use super::dense::sigmoid;

const fn block_len(inputs: usize, hidden: usize) -> usize {
    hidden * (inputs + hidden + 1)
}

pub(super) const fn param_count(inputs: usize, hidden: usize) -> usize {
    3 * block_len(inputs, hidden)
}

/// Advances the memory `h` by one step. The new memory is `h'`.
///
/// ```text
/// z  = sigmoid(Wz x + Uz h + bz)
/// r  = sigmoid(Wr x + Ur h + br)
/// c  = tanh(Wc x + Uc (r * h) + bc)
/// h' = z * h + (1 - z) * c
/// ```
///
/// Memory that starts in `[-1, 1]` stays there. Values must be finite and small
/// enough that the weighted sums do not overflow, otherwise `h` can become NaN.
///
/// # Panics
///
/// Panics unless `weights` holds exactly the three blocks.
pub(super) fn step<const N: usize, const H: usize>(
    weights: &[f32],
    x: &[f32; N],
    h: &mut [f32; H],
) {
    assert_eq!(weights.len(), param_count(N, H), "wrong GRU weight count");
    let block = block_len(N, H);
    let (update, rest) = weights.split_at(block);
    let (reset, candidate) = rest.split_at(block);

    let z = weighted_sums(update, x, h).map(sigmoid);
    let r = weighted_sums(reset, x, h).map(sigmoid);
    let kept: [f32; H] = std::array::from_fn(|i| r[i] * h[i]);
    let c = weighted_sums(candidate, x, &kept).map(f32::tanh);

    // `z + (1 - z)` never rounds above 1, so this blend needs no clamp.
    *h = std::array::from_fn(|i| z[i] * h[i] + (1.0 - z[i]) * c[i]);
}

/// Computes `W x + U h + b` for one block, adding terms from left to right.
fn weighted_sums<const N: usize, const H: usize>(
    block: &[f32],
    x: &[f32; N],
    h: &[f32; H],
) -> [f32; H] {
    let (w, rest) = block.split_at(H * N);
    let (u, b) = rest.split_at(H * H);
    std::array::from_fn(|i| {
        let from_x = w[i * N..][..N].iter().zip(x);
        let from_h = u[i * H..][..H].iter().zip(h);
        from_x
            .chain(from_h)
            .fold(0.0, |sum, (weight, value)| sum + weight * value)
            + b[i]
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    // Offsets are written out so a mistake in the constants above cannot hide.
    const UPDATE_B: usize = 1792;
    const RESET_B: usize = 3616;
    const CANDIDATE_U: usize = 4416;
    const CANDIDATE_B: usize = 5440;

    /// A bias that drives a sigmoid to exactly 0 or 1 in f32.
    const SATURATE: f32 = 200.0;

    fn inputs() -> [f32; 24] {
        std::array::from_fn(|j| ((j * 5 % 13) as f32 - 6.0) / 8.0)
    }

    fn memory() -> [f32; 32] {
        std::array::from_fn(|i| ((i * 3 % 17) as f32 - 8.0) / 16.0)
    }

    fn dense_weights() -> Vec<f32> {
        (0..5472)
            .map(|n| ((n * 37 % 101) as f32 - 50.0) / 64.0)
            .collect()
    }

    fn sigmoid64(v: f64) -> f64 {
        1.0 / (1.0 + (-v).exp())
    }

    /// Allows for `exp` and `tanh`, whose last bits vary by target and optimiser.
    fn assert_close(actual: f32, expected: f64, context: &str) {
        let error = (f64::from(actual) - expected).abs();
        assert!(error < 1e-6, "{context}: got {actual}, want {expected}");
    }

    /// Adding 1 to a sum near 1e8 is lost in f32, so each total depends on the
    /// order `W` left to right, then `U` left to right, then `b`.
    #[test]
    fn weighted_sums_add_terms_in_documented_order() {
        let mut block = [0.0; 1824];
        // Unit 0 spans `W`, `U` and `b`: 1e8 - 1e8 + 1 + 0.25.
        block[23] = 1e8;
        block[768..770].copy_from_slice(&[-1e8, 1.0]);
        block[1792] = 0.25;
        // Unit 1 stays within `W` and loses the 1: 1 + 1e8 - 1e8 + 0.25.
        block[24..27].copy_from_slice(&[1.0, 1e8, -1e8]);
        block[1793] = 0.25;

        let mut expected = [0.0; 32];
        expected[..2].copy_from_slice(&[1.25, 0.25]);
        assert_eq!(weighted_sums(&block, &[1.0; 24], &[1.0; 32]), expected);
    }

    /// Changes one weight at a time and checks which gate, unit and source value
    /// it reaches. The candidate `U` is the identity so the reset gate shows.
    #[test]
    fn every_weight_has_its_documented_position() {
        const CHANGE: f32 = 0.75;
        let x: [f32; 24] = std::array::from_fn(|j| (j as f32 + 1.0) / 16.0);
        let old: [f32; 32] = std::array::from_fn(|i| (i as f32 + 1.0) / 32.0);
        let mut weights = vec![0.0; 5472];
        for i in 0..32 {
            weights[CANDIDATE_U + 33 * i] = 1.0;
        }

        // Each entry is a weight's unit, its source value, and whether it is in U.
        let mut block = Vec::new();
        for unit in 0..32 {
            block.extend(x.map(|value| (unit, value, false)));
        }
        for unit in 0..32 {
            block.extend(old.map(|value| (unit, value, true)));
        }
        block.extend((0..32).map(|unit| (unit, 1.0, false)));
        assert_eq!(3 * block.len(), weights.len());

        for index in 0..weights.len() {
            let gate = index / block.len();
            let (unit, source, recurrent) = block[index % block.len()];
            let mut h = old;
            let original = weights[index];
            weights[index] += CHANGE;
            step(&weights, &x, &mut h);
            weights[index] = original;

            for i in 0..32 {
                let previous = f64::from(old[i]);
                let (mut z, mut r, mut extra) = (0.5, 0.5, 0.0);
                if i == unit {
                    let change = f64::from(CHANGE * source);
                    match gate {
                        0 => z = sigmoid64(change),
                        1 => r = sigmoid64(change),
                        _ if recurrent => extra = 0.5 * change,
                        _ => extra = change,
                    }
                }
                let candidate = (r * previous + extra).tanh();
                let expected = z * previous + (1.0 - z) * candidate;
                assert_close(h[i], expected, &format!("weight {index}, unit {i}"));
            }
        }
    }

    #[test]
    fn zero_weights_halve_the_memory() {
        let mut h = memory();
        step(&[0.0; 5472], &inputs(), &mut h);
        assert_eq!(h, memory().map(|v| v / 2.0));
    }

    #[test]
    fn update_gate_at_one_keeps_memory_and_at_zero_replaces_it() {
        let mut weights = dense_weights();
        weights[..1824].fill(0.0);
        weights[UPDATE_B..1824].fill(SATURATE);
        let mut h = memory();
        step(&weights, &inputs(), &mut h);
        assert_eq!(h, memory());

        let mut weights = [0.0; 5472];
        weights[UPDATE_B..1824].fill(-SATURATE);
        weights[CANDIDATE_B..].fill(0.25);
        step(&weights, &inputs(), &mut h);
        for value in h {
            assert_close(value, 0.25_f64.tanh(), "replaced memory");
        }
    }

    /// Unit `i` reads only unit `i - 1`, so writing `h` in place would leak new
    /// values along the ring. Closing one reset gate must silence that source
    /// for its reader, which fails if the gate is applied after `U`.
    #[test]
    fn units_mix_old_memory_through_the_source_reset_gate() {
        const CLOSED: usize = 5;
        let mut weights = [0.0; 5472];
        weights[UPDATE_B..1824].fill(-SATURATE);
        weights[RESET_B..3648].fill(SATURATE);
        weights[RESET_B + CLOSED] = -SATURATE;
        for i in 0..32 {
            weights[CANDIDATE_U + 32 * i + (i + 31) % 32] = 1.0;
        }
        let old = memory();
        let mut h = old;
        step(&weights, &inputs(), &mut h);
        for (i, &value) in h.iter().enumerate() {
            let source = (i + 31) % 32;
            let reset = if source == CLOSED { 0.0 } else { 1.0 };
            let expected = (reset * f64::from(old[source])).tanh();
            assert_close(value, expected, &format!("unit {i}"));
        }
    }

    #[test]
    fn memory_stays_finite_and_within_one() {
        // Both blend inputs at 1, with update gate biases from -20 to 20.
        let mut weights = [0.0; 5472];
        weights[CANDIDATE_B..].fill(SATURATE);
        for n in 0..80 {
            for i in 0..32 {
                weights[UPDATE_B + i] = (32 * n + i) as f32 / 64.0 - 20.0;
            }
            let mut h = [1.0; 32];
            step(&weights, &[0.0; 24], &mut h);
            assert!(h.iter().all(|v| v.abs() <= 1.0), "row {n}: {h:?}");
        }

        for scale in [1.0, 1e3, 1e30] {
            let weights: Vec<f32> = dense_weights().iter().map(|w| w * scale).collect();
            let mut h: [f32; 32] = std::array::from_fn(|i| if i % 2 == 0 { 1.0 } else { -1.0 });
            for _ in 0..200 {
                step(&weights, &inputs(), &mut h);
                assert!(h.iter().all(|v| v.abs() <= 1.0), "scale {scale}: {h:?}");
            }
        }
    }

    #[test]
    #[should_panic(expected = "wrong GRU weight count")]
    fn rejects_a_missing_weight() {
        step(&[0.0; 5471], &[0.0; 24], &mut [0.0; 32]);
    }

    #[test]
    #[should_panic(expected = "wrong GRU weight count")]
    fn rejects_an_extra_weight() {
        step(&[0.0; 5473], &[0.0; 24], &mut [0.0; 32]);
    }
}
