#!/usr/bin/env bash
# Run only in the read-only job. Keep later drafts out of the frozen preview.
set -euo pipefail
cd "$(dirname "$0")/.."
game=${1:?Usage: build-preprod.sh NEW_DIRECTORY}
revision=099b22c7b94df1ef35c72c2a01b1512261e7a464
umask 022
mkdir -- "$game"
game=$(realpath "$game")

# A missing input must never make the caller's full clone shallow.
archive_pin() {
  local pin=$1 repo=.
  shift
  if ! git cat-file -e "$pin^{commit}" 2>/dev/null; then
    repo="$game/$pin.git"
    git init --quiet --bare "$repo"
    git -C "$repo" fetch --no-tags --depth=1 "$(git remote get-url origin)" "$pin"
  fi
  git -C "$repo" archive "$pin" -- "$@"
}
archive_pin "$revision" engine frontend arcade arcade-tests profile-preview workshop-preview | tar -xf - -C "$game"

# Keep the actual published bytes and source records outside the new web
# archive. Changing the game's artwork must not change the rollback fixture.
# First comes the game that kept several bots, then the one preprod falls back to.
mkdir "$game/first" "$game/previous"
archive_pin ce9803a7c6d6ed2b949c2b9d72525808a0950086 public source.json | tar -xf - -C "$game/first"
archive_pin 2ab9d76e5a10fca72c2db46b5d0098d18f7bd45b public source.json | tar -xf - -C "$game/previous"

(
  cd "$game"
  [[ "$(node --version)" == v24.19.0 ]]
  export CARGO_HOME="$game/cargo-home" CARGO_TARGET_DIR="$game/target" CARGO_BUILD_JOBS=1
  if [[ $(wasm-bindgen --version 2>/dev/null) != "wasm-bindgen 0.2.100" ]]; then
    cli=wasm-bindgen-0.2.100-x86_64-unknown-linux-musl
    curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 3 -o "$cli.tar.gz" \
      "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/0.2.100/$cli.tar.gz"
    echo "63d6a38deb65bd7023c02bdf382ab66b0d2c0241c8582fd3413b5a808b8aeb5b  $cli.tar.gz" | sha256sum -c -
    tar -xzf "$cli.tar.gz" "$cli/wasm-bindgen"
    export PATH="$game/$cli:$PATH"
  fi
  cargo fetch --locked --manifest-path engine/web/Cargo.toml --target wasm32-unknown-unknown
  bash engine/web/build.sh
  npm ci --prefix frontend --ignore-scripts --no-audit --no-fund
  # Accounts are opt-in for local tests only. Package the ordinary web build.
  npm --prefix frontend run build -- --mode production
)
bash scripts/package-preprod.sh "$game/frontend/dist" > "$game/web.tar"
