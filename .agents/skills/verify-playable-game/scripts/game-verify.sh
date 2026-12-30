#!/usr/bin/env bash
# Builds and drives the real Vue game from a disposable copy of the checkout.
# See ../SKILL.md for the full recipe.
set -euo pipefail

usage='usage: game-verify.sh doctor [RUN]
       game-verify.sh launch
       game-verify.sh web RUN [saves|replay|requests]
       game-verify.sh offline RUN [desktop|mobile|fallback|memory]
       game-verify.sh parity RUN --routes|--recovery|[other run.mjs options]
       game-verify.sh clean RUN'

skill=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
root=$(cd "$skill/../../.." && pwd -P)
scripts=.agents/skills/verify-playable-game/scripts
inputs=(engine frontend arcade arcade-tests profile-preview workshop-preview tests/o2switch "$scripts")
kind=game-verify
rust=1.85.0
bindgen=wasm-bindgen-0.2.100-x86_64-unknown-linux-musl
bindgen_sha=63d6a38deb65bd7023c02bdf382ab66b0d2c0241c8582fd3413b5a808b8aeb5b

trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 141' PIPE
trap 'exit 143' TERM

fail() { echo "game-verify: $1" >&2; exit "${2:-1}"; }
# shellcheck source=run-folder.sh
. "$skill/scripts/run-folder.sh"

prerequisites() {
  local tool problems=0
  echo "checkout $root"
  for tool in rustup cc curl flock git node npm python3 sha256sum tar; do
    if command -v "$tool" >/dev/null; then echo "ok       $tool"; else echo "MISSING  $tool"; problems=1; fi
  done
  if [[ $(node --version 2>/dev/null) != v24.* ]]; then echo 'MISSING  Node 24'; problems=1; fi
  if [[ $(uname -sm) != 'Linux x86_64' ]]; then echo 'MISSING  x86-64 Linux'; problems=1; fi
  return "$problems"
}

# Tracked and new files as they are on disk, so uncommitted edits are verified too.
files() {
  git -C "$root" ls-files -coz --exclude-standard -- "${inputs[@]}" |
    while IFS= read -r -d '' file; do [[ ! -f $root/$file ]] || printf '%s\0' "$file"; done | LC_ALL=C sort -z
}
manifest() { files | (cd "$root" && xargs -0 sha256sum); }

# Every file below a folder, in the format of preprod.sha256. Extra arguments go to find first.
inventory() { (cd "$1" && find . "${@:2}" -type f -printf '%P\0' | LC_ALL=C sort -z | xargs -0 sha256sum); }
# The run's own copy of what manifest lists, with anything added to it since.
copied() {
  inventory "$run/src" -type d '(' -name node_modules -o -name dist -o -name dist-offline -o -name generated ')' -prune -o
}
built() {
  local folder
  for folder in dist dist-offline generated; do inventory "$run/src/frontend/$folder" | sed "s,  ,  $folder/,"; done
}
# What the server really returns for each file of the web build.
served() {
  local path
  (cd "$run/src/frontend/dist" && find . -type f -printf '%P\n') | LC_ALL=C sort | while IFS= read -r path; do
    printf '%s  %s\n' "$(curl -fsS --noproxy '*' --max-time 5 "$url$path" | sha256sum | cut -d ' ' -f 1)" "$path"
  done
}
# .htaccess comes from the hosting package, not from the build.
hosted() {
  if inventory "$run/src/frontend/dist" | cmp -s - <(grep -v '  \.htaccess$' "$run/src/tests/o2switch/preprod.sha256"); then
    echo 'same files as the reviewed preprod inventory, with none missing or added'
  else
    echo 'differs from the reviewed preprod files; a pass here says nothing about preprod'
  fi
}

load() {
  load_run "${1:-}"
  url=$(field url)
}

# Drives share the lock, because each has its own browser profile. Cleanup needs it alone.
lock() {
  exec 9<"$run/run.txt"
  flock -n "$1" 9 || fail "another command is still using $run; let it finish or stop it, then try again"
}

ours() { [[ -n $1 ]] && { tr '\0' ' ' <"/proc/$1/cmdline"; } 2>/dev/null | grep -qF -- "--directory $run/src/frontend/dist "; }

# Read-only: is this the real game, ours, and still what launch copied, built and served?
healthy() {
  [[ -n $url ]] || { echo 'BAD      launch did not finish'; return 1; }
  ours "$(field server)" || { echo 'BAD      this run no longer has its server'; return 1; }
  curl -fsS --noproxy '*' --max-time 5 "$url" | cmp -s - "$run/src/frontend/dist/index.html" ||
    { echo "BAD      $url does not serve this run's game"; return 1; }
  [[ $(manifest) == "$(<"$run/source.sha256")" ]] ||
    { echo 'BAD      the game or its tests changed since launch; clean this run and launch again'; return 1; }
  [[ $(copied) == "$(<"$run/source.sha256")" ]] ||
    { echo "BAD      this run's copy of the game or its tests changed since launch; clean it and launch again"; return 1; }
  [[ $(built) == "$(<"$run/built.sha256")" ]] ||
    { echo "BAD      this run's built game changed since launch; clean it and launch again"; return 1; }
  [[ $(served) == "$(inventory "$run/src/frontend/dist")" ]] ||
    { echo "BAD      $url does not serve every file of this run's game"; return 1; }
  echo "ok       the Vue game is at $url"
  echo "offline  $run/src/frontend/dist-offline/index.html"
  echo "hosted   $(hosted)"
}

engine() {
  export RUSTUP_TOOLCHAIN=$rust CARGO_HOME=$run/cargo CARGO_TARGET_DIR=$run/target
  if ! rustup target list --toolchain "$rust" --installed 2>/dev/null | grep -qx wasm32-unknown-unknown; then
    export RUSTUP_HOME=$run/rustup
    rustup toolchain install "$rust" --profile minimal --no-self-update --target wasm32-unknown-unknown
  fi
  if [[ $(wasm-bindgen --version 2>/dev/null) != 'wasm-bindgen 0.2.100' ]]; then
    curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 3 -o "$run/bindgen.tar.gz" \
      "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/0.2.100/$bindgen.tar.gz"
    echo "$bindgen_sha  $run/bindgen.tar.gz" | sha256sum -c -
    tar -xzf "$run/bindgen.tar.gz" -C "$run" "$bindgen/wasm-bindgen"
    export PATH="$run/$bindgen:$PATH"
  fi
  cargo fetch --locked --manifest-path "$run/src/engine/web/Cargo.toml" --target wasm32-unknown-unknown
  bash "$run/src/engine/web/build.sh"
}

# Use Playwright's own Chromium. Download it into the run if the shared cache lacks it, because
# installing there can delete browsers that other projects use.
browser() {
  npm ci --prefix "$run/src/arcade-tests" --ignore-scripts --no-audit --no-fund
  cd "$run/src/arcade-tests"
  local try="require('playwright').chromium.launch().then(b => b.close()).catch(() => process.exit(1))"
  node -e "$try" || {
    PLAYWRIGHT_BROWSERS_PATH=$run/browsers node_modules/.bin/playwright install --only-shell chromium
    PLAYWRIGHT_BROWSERS_PATH=$run/browsers node -e "$try" ||
      { echo 'Chromium does not start. It may need system libraries.' >&2; return 1; }
  }
}

# Background steps get their own process groups, so an interruption can stop their children too.
stop_jobs() {
  local pid pids
  pids=$(jobs -p)
  for pid in $pids; do kill -- "-$pid" 2>/dev/null || true; done
  for pid in $pids; do
    for _ in {1..100}; do kill -0 -- "-$pid" 2>/dev/null || break; sleep 0.1; done
    kill -KILL -- "-$pid" 2>/dev/null || true
  done
  wait
}

together() {
  local step pids=() failed=0
  set -m
  for step in "$@"; do (set -e; "$step") >"$evidence/build-$step.log" 2>&1 & pids+=($!); done
  for step in "$@"; do
    wait "${pids[0]}" || { echo "FAILED   $step"; tail -n 20 "$evidence/build-$step.log"; failed=1; }
    pids=("${pids[@]:1}")
  done
  set +m
  return "$failed"
}
packages() { npm ci --prefix "$run/src/frontend" --ignore-scripts --no-audit --no-fund; }
page() { npm --prefix "$run/src/frontend" run build; }
file() { npm --prefix "$run/src/frontend" run build:offline; }

launch() {
  local base revision dirty
  prerequisites || fail 'prerequisites are missing; nothing was started'
  base=${GAME_EVIDENCE:-${XDG_CACHE_HOME:-$HOME/.cache}/darwins-drones-verify}
  mkdir -p "$base"
  base=$(cd -- "$base" && pwd -P)
  trap 'abandon $?' EXIT
  make_run
  evidence=$base/game-$(date +%Y%m%dT%H%M%S)-${run##*.}
  mkdir "$evidence" "$run/src"
  revision=$(git -C "$root" rev-parse HEAD)
  dirty=$(git -C "$root" status --short -- "${inputs[@]}")
  revision+=${dirty:+-with-uncommitted-changes}
  printf 'run=%s\nidentity=%s\ncheckout=%s\nevidence=%s\nrevision=%s\n' \
    "$run" "$identity" "$root" "$evidence" "$revision" >"$run/run.txt"
  lock -x
  echo "starting $run"
  manifest >"$run/source.sha256"
  files | tar -C "$root" --null -T - -cf - | tar -xf - -C "$run/src"

  together engine packages browser
  together page file
  built >"$run/built.sha256"
  {
    echo "surface: real Vue game"
    echo "revision: $revision"
    echo "node $(node --version), playwright $(node -p "require('$run/src/arcade-tests/node_modules/playwright/package.json').version")"
    printf 'uncommitted:\n%s\nsource:\n' "$dirty"
    cat "$run/source.sha256"
    echo 'built:'
    cat "$run/built.sha256"
  } >"$evidence/source.txt"

  setsid python3 -u -m http.server 0 --bind 127.0.0.1 --directory "$run/src/frontend/dist" \
    >"$evidence/server.log" 2>&1 9>&- &
  echo "server=$!" >>"$run/run.txt"
  for _ in {1..50}; do
    url=$(sed -n 's/.*(\(http:\/\/127\.0\.0\.1:[0-9]*\/\)).*/\1/p' "$evidence/server.log")
    [[ -z $url ]] || break
    sleep 0.1
  done
  printf 'url=%s\nhosted=%s\n' "$url" "$(hosted)" >>"$run/run.txt"
  cp "$run/run.txt" "$evidence/run.txt"
  healthy
  echo "RUN=$run"
  echo "EVIDENCE=$evidence"
  trap - EXIT
}

abandon() {
  trap '' HUP INT PIPE TERM
  trap - EXIT
  if [[ -n $run ]]; then
    echo 'game-verify: launch did not finish; removing what it started' >&2
    stop_jobs
    clean >&2
  fi
  exit "$(($1 == 0 ? 1 : $1))"
}

ready() {
  healthy || fail 'this run is not fit to drive'
  export PLAYWRIGHT_ROOT=$run/src/arcade-tests CHROME_BIN='' NODE_DISABLE_COMPILE_CACHE=1
  BUILD_REVISION=$(field revision)
  export BUILD_REVISION SOURCE_REVISION=$BUILD_REVISION
  [[ ! -d $run/browsers ]] || export PLAYWRIGHT_BROWSERS_PATH=$run/browsers
}

# Each drive gets its own folder with its transcript, and its captures if it takes any.
record() {
  local name=$1 out status=0
  shift
  make_evidence "$name"
  "${@//@OUT@/$out}" >"$out/console.log" 2>&1 || status=$?
  echo "exit $status" >>"$out/console.log"
  tail -n 4 "$out/console.log" | sed "s/^/$name: /"
  echo "$name evidence $out"
  return "$status"
}

# Run independent browsers side by side when the machine has room for them.
each() {
  local group=$1 name failed=0 pids=() pid
  shift
  trap stop_jobs EXIT
  set -m
  for name in "$@"; do
    "$group" "$name" & pids+=($!)
    (($(nproc) >= 8)) || wait "$!" || true
  done
  for pid in "${pids[@]}"; do wait "$pid" || failed=1; done
  return "$failed"
}

web() {
  case $1 in
    saves) record web-saves node "$run/src/tests/o2switch/play-preprod.mjs" "${url%/}" ;;
    requests) record web-requests node "$run/src/frontend/verification/web/run.mjs" "$run/src/frontend/dist" ;;
    replay) record web-replay node "$run/src/$scripts/replay.mjs" "$url" "$run/src/frontend/dist-offline/index.html" @OUT@ ;;
    *) fail "$usage" 2 ;;
  esac
}

offline() {
  [[ $1 =~ ^(desktop|mobile|fallback|memory)$ ]] || fail "$usage" 2
  record "offline-$1" node "$run/src/frontend/verification/journey/journey.mjs" \
    "$run/src/frontend/dist-offline/index.html" @OUT@/journey "--only=$1"
}

# Each parity suite gets its own evidence folder, such as parity-routes.
parity() {
  local option name=parity
  for option in "$@"; do
    [[ $option =~ ^--[a-z-]+$ ]] || fail "$usage" 2
    name+=${option#-}
  done
  record "$name" node "$run/src/frontend/verification/parity/run.mjs" "$@"
}

clean() {
  local server
  owned || fail "$run is no longer the folder that launch made; left as it is"
  server=$(field server)
  if ours "$server"; then
    kill "$server"
    for _ in {1..50}; do ours "$server" || break; sleep 0.1; done
    ! ours "$server" || fail "the server is still running; kept $run so clean can be retried"
  fi
  remove_run
}

command=${1:-}
case $command in
  launch) launch ;;
  doctor)
    if [[ -z ${2:-} ]]; then prerequisites; else load "$2"; healthy; fi
    ;;
  web) load "${2:-}"; lock -s; ready; if [[ -n ${3:-} ]]; then web "$3"; else each web saves replay requests; fi ;;
  offline) load "${2:-}"; lock -s; ready; if [[ -n ${3:-} ]]; then offline "$3"; else each offline desktop mobile fallback memory; fi ;;
  parity) load "${2:-}"; lock -s; ready; parity "${@:3}" ;;
  clean) load "${2:-}"; lock -x; clean ;;
  *) fail "$usage" 2 ;;
esac
