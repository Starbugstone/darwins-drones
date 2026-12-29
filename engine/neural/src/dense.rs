//! Fully connected layers over flat `f32` slices.

/// Number of values a layer reads: a weight matrix, then one bias per output.
pub(crate) const fn param_count(inputs: usize, outputs: usize) -> usize {
    outputs * inputs + outputs
}

/// Computes `activation(W x + b)`.
///
/// `params` holds `W` row-major with shape `[M, N]`, then `b` with length `M`.
/// Each row is summed from zero in input order and the bias is added last.
/// Rounding depends on that order, so changing it can change results.
pub(crate) fn dense<const N: usize, const M: usize>(
    params: &[f32],
    x: &[f32; N],
    activation: impl Fn(f32) -> f32,
) -> [f32; M] {
    assert_eq!(params.len(), param_count(N, M));
    let (weights, biases) = params.split_at(M * N);
    let mut y = [0.0; M];
    for ((y, row), bias) in y.iter_mut().zip(weights.chunks_exact(N)).zip(biases) {
        let sum = row.iter().zip(x).fold(0.0, |sum, (w, x)| sum + w * x);
        *y = activation(sum + bias);
    }
    y
}

/// Logistic function. Saturates to exactly 0 or 1 instead of overflowing.
pub(crate) fn sigmoid(x: f32) -> f32 {
    1.0 / (1.0 + (-x).exp())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_rows_then_biases() {
        let params = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 0.5, -0.5];
        let y: [f32; 2] = dense(&params, &[1.0, 10.0, 100.0], |v| v);
        assert_eq!(y, [321.5, 653.5]);
    }

    #[test]
    fn applies_the_activation_after_the_bias() {
        let y: [f32; 1] = dense(&[2.0, 0.5], &[0.25], f32::tanh);
        assert!((f64::from(y[0]) - 1.0_f64.tanh()).abs() < 1e-7);
    }

    #[test]
    fn sums_in_input_order_with_the_bias_last() {
        // 1e8 + 1 rounds back to 1e8 in f32, so only the second 1 survives.
        // Reversing the terms gives 0.25 and adding the bias first gives 1.
        let y: [f32; 1] = dense(&[1e8, 1.0, -1e8, 1.0, 0.25], &[1.0; 4], |v| v);
        assert_eq!(y, [1.25]);
    }

    #[test]
    #[should_panic]
    fn refuses_a_block_of_the_wrong_size() {
        let _: [f32; 2] = dense(&[0.0; 7], &[0.0; 3], |v| v);
    }

    #[test]
    fn sigmoid_matches_f64_and_saturates() {
        for x in [-20.0_f32, -3.5, -1.0, 0.0, 0.25, 1.0, 8.0] {
            let exact = 1.0 / (1.0 + (-f64::from(x)).exp());
            assert!((f64::from(sigmoid(x)) - exact).abs() < 1e-7, "x = {x}");
        }
        assert_eq!(sigmoid(f32::MIN), 0.0);
        assert_eq!(sigmoid(f32::MAX), 1.0);
        assert!(sigmoid(f32::NAN).is_nan());
    }
}
