#!/usr/bin/env bash
# Run only in the read-only job. Keep later drafts out of the frozen preview.
set -euo pipefail
cd "$(dirname "$0")/.."
game=${1:?Usage: build-preprod.sh NEW_DIRECTORY}
revision=914cf3692be9328b257d3c8c479bc3e7add41040
umask 022
mkdir -- "$game"
game=$(realpath "$game")
if ! git cat-file -e "$revision^{commit}" 2>/dev/null; then
  git fetch --no-tags --depth=1 origin "$revision"
fi
git archive "$revision" -- engine frontend arcade arcade-tests profile-preview workshop-preview | tar -xf - -C "$game"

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
  npm --prefix frontend run build
)
bash scripts/package-preprod.sh "$game/frontend/dist" > "$game/web.tar"
