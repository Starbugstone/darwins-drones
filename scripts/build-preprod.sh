#!/usr/bin/env bash
# Build one commit's web game twice from clean copies, and package it only if every byte matches.
# Also fetch the games that the save rehearsal starts from. Run only in the read-only job.
# Usage: build-preprod.sh NEW_DIRECTORY [COMMIT]
set -euo pipefail
cd "$(dirname "$0")/.."
game=${1:?Usage: build-preprod.sh NEW_DIRECTORY [COMMIT]}
commit=$(git rev-parse --verify "${2:-HEAD}^{commit}")
umask 022
mkdir -- "$game"
game=$(realpath "$game")

# The published bytes of the first playable game, which kept several bots, and of the game that
# preprod serves now. A missing commit must never make the caller's full clone shallow.
served=$(git ls-remote --exit-code origin refs/heads/deploy-preprod | cut -f1)
printf '%s\n' "$served" > "$game/served.txt"
fetch_artifact() {
  local artifact=$1 repo="$game/artifacts.git"
  mkdir "$game/$2"
  git init --quiet --bare "$repo"
  git -C "$repo" fetch --quiet --no-tags --depth=1 "$(git remote get-url origin)" "$artifact"
  git -C "$repo" archive "$artifact" -- public source.json | tar -xf - -C "$game/$2"
}
fetch_artifact ce9803a7c6d6ed2b949c2b9d72525808a0950086 first
# Only for a game on preprod that can't be played through: name its artifact, and an older one to start from.
# See "If the rehearsal fails" in docs/deployment.md. It stops applying once preprod has a newer artifact.
skipped='' older=''
start=$served
if [[ "$served" == "$skipped" ]]; then
  start=${older:?Name the older artifact to start from}
  echo "::warning::Saves from the game on preprod ($skipped) are not rehearsed. Starting from $older instead."
elif [[ -n "$skipped" ]]; then
  echo "::notice::Preprod no longer has $skipped, so nothing is skipped. Empty that line in build-preprod.sh."
fi
fetch_artifact "$start" served

# Trained bots must carry over from that game, unless this release resets every brain on purpose.
# The starting game's own source says which resets it already had, so a new line applies only once.
sources="$game/source.git"
git init --quiet --bare "$sources"
git -C "$sources" remote add origin "$(git remote get-url origin)"
resets_of() {
  local source_commit listed
  source_commit=$(sed -nE 's/^\{"branch":"develop","commit":"([a-f0-9]{40})"\}$/\1/p' "$game/$1/source.json")
  git -C "$sources" fetch --quiet --no-tags --depth=1 --filter=blob:none origin "${source_commit:?Unexpected source.json in the $1 game}"
  listed=$(git -C "$sources" ls-tree "$source_commit" scripts/brain-resets.txt)
  # Games from before the first reset have no list.
  if [[ -n "$listed" ]]; then git -C "$sources" show "$source_commit:scripts/brain-resets.txt"; fi
}
resets_of served > "$game/resets-before.txt"
git show "$commit:scripts/brain-resets.txt" > "$game/resets.txt"
lists=("$game/resets-before.txt" "$game/resets.txt")
if [[ "$start" != "$served" ]]; then
  # Skipping a reset would let it count twice.
  fetch_artifact "$served" skipped
  resets_of skipped > "$game/resets-skipped.txt"
  lists+=("$game/resets-skipped.txt")
fi
bash scripts/brain-resets.sh "$start" "${lists[@]}" > "$game/brains.txt"
if grep -q ' reset$' "$game/brains.txt"; then
  echo "::warning::This release resets every brain. The rehearsal proves the reset from $start, and nothing carries over."
fi

[[ "$(node --version)" == v24.19.0 ]]
if [[ $(wasm-bindgen --version 2>/dev/null) != "wasm-bindgen 0.2.100" ]]; then
  cli=wasm-bindgen-0.2.100-x86_64-unknown-linux-musl
  curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 3 -o "$game/$cli.tar.gz" \
    "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/0.2.100/$cli.tar.gz"
  echo "63d6a38deb65bd7023c02bdf382ab66b0d2c0241c8582fd3413b5a808b8aeb5b  $game/$cli.tar.gz" | sha256sum -c -
  tar -xzf "$game/$cli.tar.gz" -C "$game" "$cli/wasm-bindgen"
  export PATH="$game/$cli:$PATH"
fi

# Each build has its own sources, crates, packages, npm cache and output. Only the checked tools are shared.
build() {
  mkdir "$game/$1"
  git archive "$commit" -- engine frontend arcade profile-preview workshop-preview docs/privacy-draft.md | tar -xf - -C "$game/$1"
  cd "$game/$1"
  export CARGO_HOME="$PWD/cargo-home" CARGO_TARGET_DIR="$PWD/target" CARGO_BUILD_JOBS=2 npm_config_cache="$PWD/npm-cache"
  cargo fetch --locked --manifest-path engine/web/Cargo.toml --target wasm32-unknown-unknown
  bash engine/web/build.sh
  npm ci --prefix frontend --ignore-scripts --no-audit --no-fund
  # The host controls access. A guest makes no session request until opening test accounts.
  npm --prefix frontend run build:accounts -- --outDir dist
}
# The folder names differ in length, so a path that leaks into the output also shows as a difference.
(build one 2>&1 | sed -u 's/^/[one] /') & one=$!
(build second-build 2>&1 | sed -u 's/^/[second-build] /') & second=$!
status=0
wait "$one" || status=1
wait "$second" || status=1
((status == 0)) || { echo 'A build failed.' >&2; exit 1; }

for name in one second-build; do
  bash scripts/package-preprod.sh "$game/$name/frontend/dist" > "$game/$name.tar"
done
cmp "$game/one.tar" "$game/second-build.tar" || { echo 'Two clean builds of the same commit differ.' >&2; exit 1; }
bash scripts/check-web-archive.sh "$game/one.tar"
mv "$game/one.tar" "$game/web.tar"
echo "Built $commit twice. SHA-256 $(sha256sum < "$game/web.tar" | cut -d ' ' -f 1)."
