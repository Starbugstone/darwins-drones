#!/usr/bin/env bash
set -euo pipefail

fail() {
    printf 'dd-web: %s\n' "$*" >&2
    exit 1
}

web=$(CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
project=$(realpath -- "$web/../..")
cargo_home=$(realpath -m -- "${CARGO_HOME:-"$HOME/.cargo"}")
target_dir=$(realpath -m -- "${CARGO_TARGET_DIR:-"$web/target"}")
frontend="$project/frontend"
out="$frontend/generated"
target=wasm32-unknown-unknown

[[ -f "$web/../experiment/Cargo.toml" ]] || fail "Missing engine/experiment/Cargo.toml"
[[ ! -L "$frontend" && ! -L "$out" ]] || fail "Refusing a symlinked frontend or generated directory"
[[ $("${RUSTC:-rustc}" --version) == "rustc 1.85.0 "* ]] || fail "Expected rustc 1.85.0"
[[ $(cargo --version) == "cargo 1.85.0 "* ]] || fail "Expected cargo 1.85.0"
[[ $(wasm-bindgen --version) == "wasm-bindgen 0.2.100" ]] || fail "Expected wasm-bindgen 0.2.100"

# Preserve Cargo's environment flag precedence, including the private Wasm sysroot.
# The encoded form keeps each path in one argument even when it contains spaces.
if [[ -v CARGO_ENCODED_RUSTFLAGS ]]; then
    flags=$CARGO_ENCODED_RUSTFLAGS
else
    target_flags=${CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_RUSTFLAGS-${CARGO_BUILD_RUSTFLAGS-}}
    flags=${RUSTFLAGS-$target_flags}
    # The isolated setup passes a single --sysroot=<directory> argument.
    if [[ $flags != --sysroot=* || ! -d ${flags#--sysroot=} ]]; then
        read -r -a args <<< "$flags"
        flags=$(IFS=$'\x1f'; printf '%s' "${args[*]}")
    fi
fi

# Give source locations in Wasm panic messages stable names across checkouts.
flags+="${flags:+$'\x1f'}--remap-path-prefix=$project=/dd"
flags+=$'\x1f'"--remap-path-prefix=$cargo_home=/cargo"
flags+=$'\x1f'"--remap-path-prefix=$target_dir=/target"

# Cargo hashes absolute paths for dependencies outside its workspace. Give the
# sibling crates workspace-relative identities without changing their manifests.
(
    workspace=$(mktemp -d)
    trap 'rm -rf -- "$workspace"' EXIT
    ln -s -- "$project/engine" "$workspace/engine"
    cp -- "$web/Cargo.lock" "$workspace/Cargo.lock"
    printf '%s\n' '[workspace]' 'members = ["engine/web"]' 'resolver = "2"' > "$workspace/Cargo.toml"

    # Generic code instantiated in a sibling can carry the workspace's absolute path.
    flags+=$'\x1f'"--remap-path-prefix=$workspace=/dd"
    CARGO_HOME="$cargo_home" CARGO_ENCODED_RUSTFLAGS="$flags" \
        cargo build --manifest-path "$workspace/Cargo.toml" --package dd-web --lib \
            --release --frozen --target "$target" --target-dir "$target_dir" ||
        fail "Check the Wasm standard library and fetch the locked dependencies (see engine/web/README.md)"
)

# Generate and check the whole set before replacing any previous output.
mkdir -p -- "$out"
stage=$(mktemp -d "$out/.dd-web.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
wasm-bindgen --target web --typescript --out-name dd_web --out-dir "$stage" \
    "$target_dir/$target/release/dd_web.wasm"

files=(dd_web.js dd_web.d.ts dd_web_bg.wasm dd_web_bg.wasm.d.ts)
manifest=.dd-web.sha256
for file in "${files[@]}"; do
    [[ -s "$stage/$file" ]] || fail "Missing or empty generated file $file"
done
(cd "$stage" && sha256sum "${files[@]}" > "$manifest")

# Keep unrelated files intact and never follow a link or overwrite local edits.
for file in "${files[@]}" "$manifest"; do
    [[ ! -L "$out/$file" ]] || fail "Refusing symlink $out/$file"
    if [[ -e "$out/$file" ]]; then
        [[ -f "$out/$file" && -f "$out/$manifest" ]] ||
            fail "Move existing unrecognised output aside first ($out/$file)"
    fi
done
if [[ -f "$out/$manifest" ]]; then
    (cd "$out" && sha256sum "${files[@]}" | cmp -s - "$manifest") ||
        fail "Previous generated files changed or incomplete. Move them and $manifest aside first."
fi

for file in "${files[@]}" "$manifest"; do
    mv -T -- "$stage/$file" "$out/$file"
done
printf 'Built frontend/generated/dd_web.js, Wasm and TypeScript declarations.\n'
