//! Synthetic arrays shared by the tests and `generate.rs`. Changing anything
//! here invalidates `known_answers.rs`.

pub const STEPS: usize = 4;

/// Largest accepted absolute error. `generate.rs` checks that f32 rounding stays
/// ten times below it and that every modelled mistake lands 100 times above it.
pub const TOLERANCE: f64 = 1e-5;

/// Odd multiples of `1 / divisor`: never zero and exact in f32.
fn sequence(seed: u32, length: usize, divisor: f32) -> Vec<f32> {
    let mut x = seed;
    (0..length)
        .map(|_| {
            x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            ((x >> 25) as i32 * 2 - 127) as f32 / divisor
        })
        .collect()
}

pub fn parameters() -> Vec<f32> {
    sequence(1, 6688, 256.0)
}

pub fn inputs() -> [[f32; 31]; STEPS] {
    let flat = sequence(2, 31 * STEPS, 128.0);
    std::array::from_fn(|step| std::array::from_fn(|i| flat[step * 31 + i]))
}
