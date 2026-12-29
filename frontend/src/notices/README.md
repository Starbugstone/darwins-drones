# License notices

The game footer shows the license of every library and font in either build. [plugin.ts](plugin.ts) reads the npm texts from the installed packages. The Rust texts are exact copies in `rust/`, because the npm build has no Rust sources. [rust.json](rust.json) pins the SHA-256 of each copy and of the crate archive it came from.

A build stops if:

- it bundles an npm package without a notice
- a Rust text is missing or differs from its pinned hash
- the Wasm module names an unlisted crate, maths function or compiler commit

## Sources of the Rust texts

- **Crates in [Cargo.lock](../../../engine/web/Cargo.lock):** the archive with the locked checksum.
- **`rust-1.85.0`:** `share/doc/rust` in the official toolchain.
- **Crates inside the Rust standard library:** `Cargo.lock` doesn't list these. [Rust's own lockfile](https://github.com/rust-lang/rust/blob/4d91de4e48198da2e33413efdcd9cd2cc0c46688/library/Cargo.lock) at the 1.85.0 tag gives the same checksums as the crates.io index and the archives.

| Crate | Archive | SHA-256 |
| --- | --- | --- |
| compiler_builtins 0.1.140 | [static.crates.io](https://static.crates.io/crates/compiler_builtins/compiler_builtins-0.1.140.crate) | `df14d41c5d172a886df3753d54238eefb0f61c96cbd8b363c33ccc92c457bee3` |
| dlmalloc 0.2.7 | [static.crates.io](https://static.crates.io/crates/dlmalloc/dlmalloc-0.2.7.crate) | `d9b5e0d321d61de16390ed273b647ce51605b575916d3c25e6ddf27a1e140035` |

`LICENSE-libm.txt` is the [license of libm](https://github.com/rust-lang/libm/blob/f4e5b38aee0e0c592a82ed45b21cd068c9b6c89a/LICENSE.txt), renamed but otherwise unchanged. The `compiler_builtins` archive includes the libm maths sources without this file. The archive records its source commit, [ff0ca1f](https://github.com/rust-lang/compiler-builtins/tree/ff0ca1f39bd86258fcd9b4d930d139a054f7e82f), which pins libm at `f4e5b38aee0e0c592a82ed45b21cd068c9b6c89a`. All 120 libm files in the archive match that revision. The license has Git blob hash `2f8e41f147472510b05e0adeadf350df6f5a6b96`.

`NOTICE-math.txt` isn't a file in the `compiler_builtins` archive. It holds the copyright header of each maths source file linked into the game, copied unchanged under the file's path. The license files don't include these headers.

## Update a notice

Check the archive's SHA-256 before you copy its license files to `rust/<name>-<version>/`. Then update `rust.json`. For a new Rust version, also check the two standard library crates, the libm revision and the toolchain commit.
