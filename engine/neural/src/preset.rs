//! Compile-time layer sizes and the corresponding flat weight layout.

use std::fmt;
use std::ops::Range;

use crate::dense::{self, dense, sigmoid};
use crate::gru;

/// Metadata for saved weights. Version the input order and meaning separately.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Layout {
    pub version: u32,
    pub inputs: usize,
    pub encoded: usize,
    pub hidden: usize,
    pub decoded: usize,
    pub outputs: usize,
}

/// An immutable network with a fixed layout version and five positive widths.
/// The last width is the number of outputs. SIGNED selects a centred sigmoid, tanh(x / 2). Each sequence needs its own [`Memory`].
///
/// For example, this test preset reads 33 inputs and carries 40 memory values.
///
/// ```
/// use dd_neural::Preset;
///
/// type Experiment = Preset<4, 33, 10, 40, 7, 2>;
/// let weights = vec![0.0; Experiment::PARAM_COUNT];
/// let network = Experiment::from_slice(&weights)?;
/// let mut state = Experiment::initial_state();
/// assert_eq!(network.step(&[0.0; 33], &mut state), [0.5; 2]);
/// assert_eq!(state.as_array().len(), 40);
/// # Ok::<(), dd_neural::WeightsError>(())
/// ```
///
/// The compiler rejects empty layers when it computes the parameter count.
///
/// ```compile_fail
/// use dd_neural::Preset;
/// const COUNT: usize = Preset::<4, 33, 10, 0, 7, 2>::PARAM_COUNT;
/// ```
#[derive(Clone, Debug)]
pub struct Preset<
    const VERSION: u32,
    const INPUTS: usize,
    const ENCODED: usize,
    const HIDDEN: usize,
    const DECODED: usize,
    const OUTPUTS: usize,
    const SIGNED: bool = false,
> {
    weights: Box<[f32]>,
}

impl<
        const V: u32,
        const I: usize,
        const E: usize,
        const H: usize,
        const D: usize,
        const O: usize,
        const SIGNED: bool,
    > Preset<V, I, E, H, D, O, SIGNED>
{
    /// Save this value alongside the weights to identify their layout.
    pub const LAYOUT: Layout = Layout {
        version: V,
        inputs: I,
        encoded: E,
        hidden: H,
        decoded: D,
        outputs: O,
    };

    /// Encoder matrix and biases in the flat parameter slice.
    pub const ENCODER: Range<usize> = 0..dense::param_count(I, E);
    /// Three equal blocks in update, reset, candidate order.
    pub const GRU: Range<usize> = Self::ENCODER.end..Self::ENCODER.end + gru::param_count(E, H);
    /// Decoder matrix and biases.
    pub const DECODER: Range<usize> = Self::GRU.end..Self::GRU.end + dense::param_count(H, D);
    /// Output matrix and biases.
    pub const HEAD: Range<usize> = Self::DECODER.end..Self::DECODER.end + dense::param_count(D, O);

    /// Number of weights and biases across all layers.
    pub const PARAM_COUNT: usize = {
        assert!(V > 0, "layout versions start at 1");
        assert!(
            I > 0 && E > 0 && H > 0 && D > 0 && O > 0,
            "layer widths must be positive"
        );
        Self::HEAD.end
    };

    /// Copies raw weights in the order documented in the crate README.
    /// For saved weights use [`Self::from_versioned_slice`].
    ///
    /// # Errors
    ///
    /// Fails unless there are exactly [`Self::PARAM_COUNT`] weights and all are finite.
    pub fn from_slice(weights: &[f32]) -> Result<Self, WeightsError> {
        if weights.len() != Self::PARAM_COUNT {
            return Err(WeightsError::Length {
                actual: weights.len(),
            });
        }
        if let Some(index) = weights.iter().position(|w| !w.is_finite()) {
            return Err(WeightsError::NonFinite { index });
        }
        Ok(Self {
            weights: weights.into(),
        })
    }

    /// Checks the saved layout before copying the weights.
    /// The caller must also check the version of the input order and meaning.
    ///
    /// # Errors
    ///
    /// Rejects a different layout version or any different width, then applies
    /// the checks in [`Self::from_slice`].
    pub fn from_versioned_slice(layout: Layout, weights: &[f32]) -> Result<Self, LoadError> {
        if layout != Self::LAYOUT {
            return Err(LoadError::IncompatibleLayout {
                expected: Self::LAYOUT,
                actual: layout,
            });
        }
        Self::from_slice(weights).map_err(LoadError::Weights)
    }

    /// Returns zeroed memory sized for this preset.
    pub fn initial_state() -> Memory<H> {
        Memory::default()
    }

    /// Advances one sequence and returns `O` values in −1..=1 for signed outputs or 0..=1 otherwise.
    /// The decoder reads the updated memory. This step allocates no heap memory.
    ///
    /// Inputs are unchecked. With the game preset, weights and inputs within
    /// ±1e18 keep all sums finite. Wider presets need their own overflow check.
    /// A NaN input makes the outputs and memory NaN until [`Memory::reset`].
    ///
    /// The game state has 32 memory values. A 40-unit GRU cannot use it.
    ///
    /// ```compile_fail
    /// use dd_neural::{Preset, State};
    /// type Experiment = Preset<4, 33, 10, 40, 7, 2>;
    /// let network = Experiment::from_slice(&[0.0; Experiment::PARAM_COUNT]).unwrap();
    /// network.step(&[0.0; 33], &mut State::default());
    /// ```
    pub fn step(&self, input: &[f32; I], state: &mut Memory<H>) -> [f32; O] {
        let encoded: [f32; E] = dense(&self.weights[Self::ENCODER], input, f32::tanh);
        gru::step(&self.weights[Self::GRU], &encoded, &mut state.hidden);
        let decoded: [f32; D] = dense(&self.weights[Self::DECODER], &state.hidden, f32::tanh);
        if SIGNED {
            // Match the old response above neutral without sacrificing either direction.
            dense(&self.weights[Self::HEAD], &decoded, |x| (x * 0.5).tanh())
        } else {
            dense(&self.weights[Self::HEAD], &decoded, sigmoid)
        }
    }
}

/// Recurrent memory of one sequence. Starts at zero.
#[derive(Clone, Debug, PartialEq)]
pub struct Memory<const H: usize> {
    hidden: [f32; H],
}

impl<const H: usize> Default for Memory<H> {
    fn default() -> Self {
        Self { hidden: [0.0; H] }
    }
}

impl<const H: usize> Memory<H> {
    /// Returns to the all-zero starting state.
    pub fn reset(&mut self) {
        *self = Self::default();
    }

    /// The current memory values.
    pub fn as_array(&self) -> &[f32; H] {
        &self.hidden
    }
}

/// Why a preset refused a weight slice.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WeightsError {
    /// The slice length differs from the preset's parameter count.
    Length { actual: usize },
    /// The weight at `index` is NaN or infinite. Later weights were not checked.
    NonFinite { index: usize },
}

impl fmt::Display for WeightsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Length { actual } => write!(f, "wrong weight count, got {actual}"),
            Self::NonFinite { index } => write!(f, "weight {index} is not finite"),
        }
    }
}

impl std::error::Error for WeightsError {}

/// Why [`Preset::from_versioned_slice`] refused saved weights.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LoadError {
    /// The saved layout differs from the preset.
    IncompatibleLayout { expected: Layout, actual: Layout },
    /// The layout matches but the weight slice is invalid.
    Weights(WeightsError),
}

impl fmt::Display for LoadError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::IncompatibleLayout { expected, actual } => {
                write!(f, "expected {expected:?}, got {actual:?}")
            }
            Self::Weights(error) => error.fmt(f),
        }
    }
}

impl std::error::Error for LoadError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::IncompatibleLayout { .. } => None,
            Self::Weights(error) => Some(error),
        }
    }
}
