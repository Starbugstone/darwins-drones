#!/usr/bin/env bash
# Runs the arcade UI from a disposable copy, so nothing here touches a preview that is already
# running for the checkout. See ../SKILL.md for the full recipe.
set -euo pipefail

usage='usage: arcade-verify.sh doctor [RUN]
       arcade-verify.sh launch
       arcade-verify.sh browser RUN
       arcade-verify.sh smoke RUN [solo|composed|tiles|club]
       arcade-verify.sh probe RUN [shell|replay|studio|profile|a11y]
       arcade-verify.sh clean RUN'

skill=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)
root=$(cd "${ARCADE_ROOT:-$skill/../../..}" && pwd -P)
kind=arcade-verify

# Bash runs these once the current command has ended, so a stopped launch never races Docker.
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 141' PIPE
trap 'exit 143' TERM

fail() { echo "arcade-verify: $1" >&2; exit "${2:-1}"; }
ok() { printf 'ok       %s\n' "$*"; }
bad() { printf 'MISSING  %s\n' "$*"; problems=$((problems + 1)); }
need() { if [[ -e $root/$1 ]]; then ok "$1"; else bad "$1 ($2)"; fi; }
# shellcheck source=../../verify-playable-game/scripts/run-folder.sh
. "$skill/../verify-playable-game/scripts/run-folder.sh"

prerequisites() {
  local tool endpoint
  problems=0
  echo "checkout $root"
  need arcade/index.html 'the UI itself; nothing can run without it'
  need local-arcade/preview 'the local web server; without it launch is blocked'
  need arcade-tests/smoke.mjs 'the browser harness; without it smoke and probe are blocked'
  need arcade-tests/package-lock.json 'the pinned Playwright version'
  for tool in docker curl flock node npm sha256sum; do
    if command -v "$tool" >/dev/null; then ok "$tool"; else bad "$tool (not on PATH)"; fi
  done
  if ! node -e 'process.exit(parseInt(process.versions.node) < 22 ? 1 : 0)' 2>/dev/null; then
    bad 'Node 22 or newer'
  fi
  docker compose version >/dev/null 2>&1 || bad 'Docker Compose v2 or newer'
  # Bind mounts and the loopback port only work with a daemon on this machine.
  endpoint=$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null || true)
  if [[ $endpoint != unix://* && $endpoint != npipe://* ]]; then
    bad "a local Docker endpoint (found '${endpoint:-none}')"
  elif docker info >/dev/null 2>&1; then
    ok 'Docker daemon'
    docker image inspect php:8.3-apache >/dev/null 2>&1 ||
      echo 'note     php:8.3-apache is not here yet; launch will download it'
  else
    bad 'a running Docker daemon'
  fi
  [[ -z ${CHROME_BIN:-} || -x $CHROME_BIN ]] || bad "CHROME_BIN is not executable: $CHROME_BIN"
  echo "modes    $(modes "$root")"
  ((problems == 0))
}

# The shell drops Studio or Club when its module is absent, so test only what is there.
modes() {
  local tiles='' club='' composed=''
  [[ ! -f $1/arcade/tiles/view.js ]] || tiles=' tiles'
  [[ ! -f $1/arcade/club/view.js ]] || club=' club'
  [[ -z $tiles || -z $club ]] || composed=' composed'
  echo "solo$composed$tiles$club"
}

project_name() {
  "$run/local-arcade/preview" config |
    node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).name))'
}

load() {
  load_run "${1:-}"
  project=$(field project)
  url=$(field url)
}

# One command at a time may use a run. Its child processes inherit the lock, so it holds until
# the last of them ends, even if this script is killed first.
lock() {
  exec 9<"$run/run.txt"
  flock -n 9 || fail "another command is still using $run; let it finish or stop it, then try again"
}

# Read-only: is this instance ours, healthy and still the same as the source?
healthy() {
  local id folder script
  [[ -n $url ]] || { echo 'BAD      launch did not finish'; return 1; }
  id=$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter health=healthy)
  [[ -n $id ]] || { echo "BAD      no healthy container for $project"; return 1; }
  [[ "http://$(docker port "$id" 80/tcp)/" == "$url" ]] || { echo "BAD      $url belongs to something else"; return 1; }
  curl -fsS --noproxy '*' --max-time 5 "$url" | cmp -s - "$run/arcade/index.html" ||
    { echo "BAD      $url does not serve this run's copy"; return 1; }
  for folder in arcade local-arcade; do
    diff -r "$(field checkout)/$folder" "$run/$folder" >/dev/null ||
      { echo "BAD      $folder/ changed since launch; clean this run and launch again"; return 1; }
  done
  for script in "$(field checkout)/arcade-tests/smoke.mjs" "$skill/scripts/probe.mjs"; do
    cmp -s "$script" "$run/harness/${script##*/}" ||
      { echo "BAD      ${script##*/} changed since launch; clean this run and launch again"; return 1; }
  done
  echo "ok       $project serves the mock arcade at $url (not the game)"
}

launch() {
  local base folder
  project=''
  prerequisites || fail 'prerequisites are missing; nothing was started'
  base=${ARCADE_EVIDENCE:-$root/arcade-tests/screenshots}
  mkdir -p "$base"
  base=$(cd "$base" && pwd -P)
  trap 'abandon $?' EXIT
  make_run
  evidence=$base/verify-$(date +%Y%m%dT%H%M%S)-${run##*.}
  mkdir "$evidence"
  printf 'run=%s\nidentity=%s\ncheckout=%s\nevidence=%s\n' "$run" "$identity" "$root" "$evidence" >"$run/run.txt"
  lock
  echo "starting $run"

  for folder in arcade local-arcade; do cp -R "$root/$folder" "$run/$folder"; done
  # Apache reads these as another user.
  chmod -R a+rX "$run/arcade" "$run/local-arcade"
  mkdir "$run/harness"
  cp "$root"/arcade-tests/{package.json,package-lock.json,smoke.mjs} "$skill/scripts/probe.mjs" "$run/harness/"
  if [[ -d $root/arcade-tests/node_modules ]]; then
    cp -R "$root/arcade-tests/node_modules" "$run/harness/node_modules"
  fi

  {
    echo 'surface: mock arcade, not the game'
    echo "revision: $(git -C "$root" rev-parse HEAD 2>/dev/null || echo 'not a Git checkout')"
    echo 'uncommitted:'
    git -C "$root" status --short -- arcade arcade-tests local-arcade 2>/dev/null || true
    echo 'served files:'
    (cd "$run" && find arcade local-arcade harness -name node_modules -prune -o -type f -print0 | sort -z | xargs -0 sha256sum)
  } >"$evidence/source.txt"

  project=$(project_name)
  echo "project=$project" >>"$run/run.txt"
  # A port chosen by Docker cannot collide with another preview.
  url=$(env -u ARCADE_PORT "$run/local-arcade/preview" arcade | tail -n 1)
  [[ $url =~ ^http://127\.0\.0\.1:[0-9]+/$ ]] || fail "unexpected preview URL: $url"
  echo "url=$url" >>"$run/run.txt"
  healthy
  echo "RUN=$run"
  echo "EVIDENCE=$evidence"
  # The caller owns the run only from here. Anything earlier removes it.
  trap - EXIT
}

abandon() {
  # A second signal must not interrupt the removal.
  trap '' HUP INT PIPE TERM
  trap - EXIT
  if [[ -n $run ]]; then
    echo 'arcade-verify: launch did not finish; removing what it started' >&2
    clean >&2
  fi
  exit "$(($1 == 0 ? 1 : $1))"
}

harness() {
  healthy || fail 'this run is not fit to drive'
  cd "$run/harness"
  # Otherwise Playwright leaves a compile cache in the shared temporary folder.
  export NODE_DISABLE_COMPILE_CACHE=1
  npm ls playwright >/dev/null 2>&1 || npm ci --no-audit --no-fund
  [[ ! -d $run/browsers ]] || export PLAYWRIGHT_BROWSERS_PATH=$run/browsers
}

# Installed into the run: an install in the shared cache can delete other projects' browsers.
# Drives look for browsers/, so it appears only once the download is complete.
browser() {
  harness
  [[ ! -d $run/browsers ]] || { echo 'ok       this run already has its browser'; return; }
  PLAYWRIGHT_BROWSERS_PATH=$run/browsers.part npx --no-install playwright install --only-shell chromium
  mv "$run/browsers.part" "$run/browsers"
}

# Each drive gets its own folder with screenshots and the console transcript.
record() {
  local out status=0
  make_evidence "$1"
  shift
  ARCADE_SCREENSHOTS=$out "$@" 2>&1 | tee "$out/console.log" || status=$?
  echo "exit $status  $out  (mock arcade, not the game)" | tee -a "$out/console.log"
  return "$status"
}

smoke() {
  local mode available failed=0
  available=$(modes "$run")
  [[ -z ${1:-} || " $available " == *" $1 "* ]] || fail "'$1' cannot run here; available: $available"
  harness
  for mode in ${1:-$available}; do record "smoke-$mode" node smoke.mjs "$url" "$mode" || failed=1; done
  return "$failed"
}

probe() {
  local name variant=solo available='shell replay' failed=0
  if [[ " $(modes "$run") " == *' composed '* ]]; then
    variant=composed
    available+=' studio profile'
  fi
  available+=' a11y'
  [[ -z ${1:-} || " $available " == *" $1 "* ]] || fail "'$1' cannot run here; available: $available"
  harness
  for name in ${1:-$available}; do record "probe-$name" node probe.mjs "$url" "$variant" "$name" || failed=1; done
  return "$failed"
}

clean() {
  local left
  owned || fail "$run is no longer the folder that launch made; left as it is"
  if [[ -n $project ]]; then
    "$run/local-arcade/preview" logs >"$evidence/server.log" 2>&1 || true
    "$run/local-arcade/preview" clean || fail "could not remove $project; kept $run so clean can be retried"
    left=$(docker ps -aq --filter "label=com.docker.compose.project=$project"
      docker network ls -q --filter "label=com.docker.compose.project=$project"
      docker volume ls -q --filter "label=com.docker.compose.project=$project")
    [[ -z $left ]] || fail "$project still has resources; kept $run"
  fi
  remove_run
}

command=${1:-}
case $command in
  launch) launch ;;
  doctor)
    if [[ -z ${2:-} ]]; then prerequisites; else load "$2"; healthy; fi
    ;;
  browser|clean) load "${2:-}"; lock; "$command" ;;
  smoke|probe) load "${2:-}"; lock; "$command" "${3:-}" ;;
  *) fail "$usage" 2 ;;
esac
