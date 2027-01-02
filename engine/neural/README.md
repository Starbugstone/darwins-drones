# dd-neural

`Network` is the game's fixed `GameV4` preset. Each step reads 29 inputs, updates 32 memory values, and returns horizontal and vertical choices in −1 to +1 using `tanh(x / 2)`. The [network guide](../../docs/training/neural-network.md#game-inputs-and-outputs-version-5) defines the order and meaning of both.

Version 3 used four independent jet outputs. Version 2 had 16 memory values. Version 1 also had 32 inputs and two outputs, for Pip's two boosters. The crate never converts the weights of either.

The crate uses `f32` and the Rust standard library. It requires Rust 1.85 or later. Construction copies the weights into one heap allocation. Each step uses fixed-size arrays and allocates no heap memory.

```rust
use dd_neural::{Network, State, WeightsError, INPUTS, PARAM_COUNT};

fn main() -> Result<(), WeightsError> {
	let weights = vec![0.01; PARAM_COUNT];
	let network = Network::from_slice(&weights)?;
	let mut state = State::default();
	for _ in 0..3 {
		let [horizontal, vertical] = network.step(&[0.5; INPUTS], &mut state);
		println!("{horizontal} {vertical}");
	}
	state.reset();
	Ok(())
}
```

Share a network across sequences. Give each sequence its own `State`. Call `reset` before the next independent sequence.

| File | Contents |
| --- | --- |
| [src/lib.rs](src/lib.rs) | The game aliases and compile-time checks for version 4 |
| [src/preset.rs](src/preset.rs) | The layer order, parameter ranges, weight checks, and memory |
| [src/dense.rs](src/dense.rs) | The dense layer and sigmoid function |
| [src/gru.rs](src/gru.rs) | The gated recurrent unit, or GRU |

## Try a different input count or layer width

Create a separate Rust type for each experiment. Leave `GameV4`, `Network`, and the [version 4 fixtures](tests/numerical_reference.rs) unchanged. The game has no runtime size setting.

1. Choose a new layout version. Set the input count, encoder width, GRU memory width, decoder width, and output count in that order. Use positive integers.
2. Use the preset's `PARAM_COUNT` for the weights and `initial_state()` for zeroed memory. Rust checks the input and memory lengths at compile time.
3. Add a test with independent expected values. The [preset tests](tests/presets.rs) trace `input[32]` through `hidden[39]` and both outputs.
4. Check the numeric range, stack use, and step time on the target build before adopting a wider preset.

This test preset reads 33 inputs, narrows both dense layers, widens the GRU, and returns two values.

```rust
use dd_neural::Preset;

type Experiment = Preset<4, 33, 10, 40, 7, 2>;

fn main() -> Result<(), dd_neural::WeightsError> {
	assert_eq!(Experiment::PARAM_COUNT, 6763);
	let weights = vec![0.0; Experiment::PARAM_COUNT];
	let network = Experiment::from_slice(&weights)?;
	let mut state = Experiment::initial_state();
	assert_eq!(state.as_array().len(), 40);
	assert_eq!(network.step(&[0.0; 33], &mut state), [0.5; 2]);
	Ok(())
}
```

For `Preset<V, I, E, H, D, O>`, the encoder uses `E × (I + 1)` parameters. Each GRU block uses `H × (E + H + 1)`. The decoder uses `D × (H + 1)` and the head uses `O × (D + 1)`. Each parameter and each memory value takes four bytes.

| Preset | Encoder | Three GRU blocks | Decoder | Head | Total parameters | Memory per sequence |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `GameV4` | 720 | 5,472 | 396 | 26 | 6,614 | 128 bytes |
| `Experiment` | 340 | 6,120 | 287 | 16 | 6,763 | 160 bytes |

The GRU includes three square matrices of width `H`. Doubling `H` quadruples the number of entries in those matrices. The table excludes temporary arrays and gives no timing estimate.

## Load saved weights

Save the fields of `Network::LAYOUT` with the weights. Save a separate version for the order and meaning of the inputs. Change the layout version if you change any width, equation, or weight order. Change the input version if you add, reorder, or redefine an input.

1. Check the saved input version against the version your game expects.
2. Pass the saved `Layout` and weights to `Network::from_versioned_slice(saved_layout, &weights)`. A different version or dimension returns `LoadError::IncompatibleLayout`.
3. Handle `LoadError::Weights` if the number of weights is wrong or any value is nonfinite. The error identifies the first nonfinite value by index.

`from_slice` checks only length and finiteness. For example, `Preset<5, 37, 21, 32, 18, 2>` and `GameV4` both use 6,614 parameters. Raw weights cannot identify their layout. The crate provides no file format or conversion between versions.

## Weight layout, version 4

Each dense layer stores `W[outputs, inputs]` row by row, then `b[outputs]`. Each GRU block stores `W[32, 24]`, `U[32, 32]`, then `b[32]`. Both matrices use row order.

| Block | Inputs | Outputs | Indices |
| --- | ---: | ---: | ---: |
| Encoder, dense, tanh | 29 | 24 | 0 to 719 |
| Update gate | 24 + 32 | 32 | 720 to 2543 |
| Reset gate | 24 + 32 | 32 | 2544 to 4367 |
| Candidate | 24 + 32 | 32 | 4368 to 6191 |
| Decoder, dense, tanh | 32 | 12 | 6192 to 6587 |
| Head, dense, `tanh(x / 2)` | 12 | 2 | 6588 to 6613 |

The GRU reads the encoder output `x` and the previous memory `h`. Memory starts at zero. The decoder reads the updated memory `h'`.

```text
z  = sigmoid(Wz x + Uz h + bz)          update
r  = sigmoid(Wr x + Ur h + br)          reset
c  = tanh(Wc x + Uc (r ⊙ h) + bc)       candidate
h' = z ⊙ h + (1 - z) ⊙ c
```

The [implementation baseline](../../docs/implementation-baseline.md#pilot-interface) specifies the layers and activations. The [project brief](../../docs/project-brief.md) requires private memory and a reset before each independent flight. The [Phase 0 driver](../../tools/phase0/drone-runner-check.cjs) uses the same gate equations but a different weight order. Its weights are incompatible.

## Numeric rules

- Each row starts at zero. Add the `W` terms in index order, then the `U` terms for a GRU block, then the bias. Rounding depends on this order.
- `step` accepts unchecked inputs. For version 4, weights and inputs within ±1e18 keep the largest sum below the `f32` limit. The encoder can reach about 3.1e37. Extra inputs raise that bound.
- Overflow or an infinite input can produce NaN. A NaN input makes every output and the memory NaN until `reset`.
- With finite sums, signed outputs stay between −1 and 1 and memory stays between -1 and 1. Both ranges include their endpoints.
- The Rust standard library does not specify the precision of `tanh` and `exp`. Compare native and Wasm results with a tolerance. Compare bits across runtimes only when both load the same Wasm module.

## Checks

Run the native checks in `engine/neural`.

```sh
cargo fmt --check
cargo clippy --offline --locked --all-targets --jobs 1 -- -D warnings
cargo test --offline --locked --jobs 1
cargo test --offline --locked --release --jobs 1
RUSTDOCFLAGS="-D warnings" cargo doc --offline --locked --no-deps --jobs 1
```

The unit tests check summation order, each GRU parameter position, memory, and numeric limits. The [version 4 tests](tests/numerical_reference.rs) compare synthetic sequences against independent `f64` answers within 1e-5. The [preset tests](tests/presets.rs) check a second shape, reset, output ranges, and incompatible layouts.

The [reference program](tests/reference/generate.rs) shares only synthetic inputs and weights with the version 4 tests. It checks that the fixture exposes common layout and equation errors. Regenerate the answers in a temporary directory to compare them without overwriting the fixture.

```sh
tmp=$(mktemp -d)
rustc --edition 2021 tests/reference/generate.rs -o "$tmp/generate"
"$tmp/generate" > "$tmp/known_answers.rs"
cmp "$tmp/known_answers.rs" tests/reference/known_answers.rs && echo identical
rm -r "$tmp"
```

These checks cover native arithmetic. The [shared Wasm comparison](../../docs/first-experiment.md#repeat-with-the-game-engine), game behaviour, and throughput require separate tests.
