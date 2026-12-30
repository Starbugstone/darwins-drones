#!/usr/bin/env bash
# Checks that launch and clean only ever remove the temporary folder that launch made, and that
# doctor and the drives notice a run that changed. It runs copies of both skills in its own temporary
# folder with stand-ins for every build tool, so it needs no internet, browser or Docker and never
# works on the checkout. It serves a stand-in page on localhost.
set -euo pipefail
unset CDPATH

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
lab=$(mktemp -d "${TMPDIR:-/tmp}/run-folder-test.XXXXXX") || exit 1
[[ ${lab##*/} == run-folder-test.* && -d $lab ]] || exit 1
lab=$(cd "$lab" && pwd -P)
sleeper='' real_rm=$(command -v rm)
# Stops the two servers this file starts through launch, which name a folder inside the lab.
finish() {
  [[ -z $sleeper ]] || kill "$sleeper"
  pkill -f -- "--directory $lab/tmp/game-verify\\." || true
  "$real_rm" -rf -- "$lab"
}
trap finish EXIT

checkout=$lab/checkout victim=$lab/victim stubs=$lab/stubs
mkdir -p "$lab/tmp" "$lab/evidence" "$victim" "$stubs" "$checkout"/{.agents/skills,arcade,arcade-tests,engine/web,frontend,local-arcade,tests/o2switch}
cp -R "$here/../../verify-playable-game" "$here/../../verify-arcade-ui" "$checkout/.agents/skills/"
for file in "$victim/keep.txt" "$checkout"/{arcade/index.html,arcade-tests/smoke.mjs,arcade-tests/package-lock.json,frontend/keep.txt}; do
  echo precious >"$file"
done
echo '{}' >"$checkout/arcade-tests/package.json"

# Fails the launch once its folder exists. With SWAP, first puts another folder in its place.
cat >"$stubs/stop" <<'STUB'
#!/usr/bin/env bash
run=$(find "$TMPDIR" -mindepth 1 -maxdepth 1 -name '*-verify.??????')
if [[ -n ${SWAP:-} ]] && mkdir "$TMPDIR/swapped" 2>/dev/null; then
  mv "$run" "$TMPDIR/swapped/original"
  mkdir "$run"
  echo precious >"$run/keep.txt"
fi
exit 1
STUB
cat >"$stubs/docker" <<'STUB'
#!/usr/bin/env bash
[[ $1 != context ]] || echo unix:///stand-in
[[ $1 == compose || $1 == context || $1 == info || $1 == image ]]
STUB
printf '#!/bin/sh\nexit 0\n' >"$stubs/cc"
chmod +x "$stubs"/*
for tool in npm rustup cargo curl; do cp "$stubs/stop" "$stubs/$tool"; done
cp "$stubs/stop" "$checkout/local-arcade/preview"
git -C "$checkout" init -q
git -C "$checkout" add -A
git -C "$checkout" -c user.name=check -c user.email=check@localhost commit -qm fixture

export PATH=$stubs:$PATH TMPDIR=$lab/tmp GAME_EVIDENCE=$lab/evidence ARCADE_EVIDENCE=$lab/evidence
unset ARCADE_ROOT SWAP

snapshot() { find "$checkout" "$victim" -path '*/.git' -prune -o -type f -print0 | sort -z | xargs -0 sha256sum; }
original=$(snapshot)
bad() { echo "FAILED   $kind: $1"; sed 's/^/  | /' "$lab/log"; exit 1; }
passed=0
pass() {
  [[ $(snapshot) == "$original" ]] || bad "$1: files outside the run changed"
  passed=$((passed + 1))
  echo "ok       $kind: $1"
}

# Every command starts in the folder of someone else's files. `cd ""` would stay there.
tool() {
  local script=$checkout/.agents/skills/verify-playable-game/scripts/game-verify.sh
  [[ $kind == game-verify ]] || script=$checkout/.agents/skills/verify-arcade-ui/scripts/arcade-verify.sh
  (cd "$victim" && "$script" "$@") >"$lab/log" 2>&1
}
said() { grep -qF -- "$1" "$lab/log" || bad "expected the message '$1'"; }
empty() { [[ -z $(ls -A "$lab/tmp") ]] || bad "$1: left $(ls -A "$lab/tmp")"; }
reset() { rm -rf -- "$lab/tmp"; mkdir "$lab/tmp"; }

# A launch that cannot make its folder must start nothing and remove nothing.
stub() { printf '#!/usr/bin/env bash\n%s\n' "$2" >"$stubs/$1"; chmod +x "$stubs/$1"; }
refuses_launch() {
  ! tool launch || bad "$1: launch succeeded"
  said 'nothing was started'
  ! grep -q '^starting\|^removed' "$lab/log" || bad "$1: launch went on"
  pass "$1"
}

run_folder() {
  run=$lab/tmp/$kind.$1
  mkdir "$run"
  echo built >"$run/built.txt"
  printf 'run=%s\nidentity=%s\ncheckout=%s\nevidence=%s\n' \
    "$run" "$(stat -c '%d:%i:%W' "$run")" "$checkout" "$lab/evidence/example" >"$run/run.txt"
}
refuses_clean() {
  ! tool clean "$2" || bad "$1: clean succeeded"
  ! grep -q '^removed' "$lab/log" || bad "$1: clean removed something"
  [[ -z ${3:-} || -f $3 ]] || bad "$1: $3 is gone"
  pass "$1"
}

for kind in game-verify arcade-verify; do
  TMPDIR=$lab/missing refuses_launch 'the temporary folder has no parent'
  stub mktemp 'exit 1'
  refuses_launch 'mktemp fails'
  stub mktemp 'exit 0'
  refuses_launch 'mktemp prints nothing'
  stub mktemp "echo '$victim'"
  refuses_launch 'mktemp names an unrelated folder'
  mkdir "$lab/tmp/$kind.reused"
  echo precious >"$lab/tmp/$kind.reused/keep.txt"
  stub mktemp "echo '$lab/tmp/$kind.reused'"
  refuses_launch 'mktemp names a folder in use'
  [[ -f $lab/tmp/$kind.reused/keep.txt ]] || bad 'the folder in use lost its file'
  rm "$stubs/mktemp"
  reset

  stub date 'echo missing/parent'
  ! tool launch || bad 'launch succeeded without an evidence folder'
  said 'removed '
  empty 'no evidence folder'
  pass 'launch stops before run.txt exists and removes only its folder'
  rm "$stubs/date"

  ! tool launch || bad 'launch succeeded without its tools'
  said 'removed '
  empty 'failed build'
  pass 'a failed launch removes its folder'

  ! SWAP=1 tool launch || bad 'launch succeeded after its folder was replaced'
  said 'no longer the folder that launch made'
  [[ -f $(echo "$lab/tmp/$kind".??????)/keep.txt && -f $lab/tmp/swapped/original/run.txt ]] || bad 'a replaced folder was removed'
  pass 'a failed launch leaves a folder that replaced its own'
  reset

  run_folder copied
  cp -a "$run" "$lab/tmp/$kind.copy"
  refuses_clean 'clean leaves a copy of a run' "$lab/tmp/$kind.copy" "$lab/tmp/$kind.copy/built.txt"
  mv "$run" "$run.gone"
  cp -a "$run.gone" "$run"
  refuses_clean 'clean leaves a replacement at the same path' "$run" "$run/built.txt"
  refuses_clean 'clean leaves a run that was moved' "$run.gone" "$run.gone/built.txt"
  sed -i '/^identity=/d' "$run/run.txt"
  refuses_clean 'clean leaves a folder without an identity' "$run" "$run/built.txt"
  run_folder linked
  mv "$run/run.txt" "$lab/tmp/elsewhere.txt"
  ln -s "$lab/tmp/elsewhere.txt" "$run/run.txt"
  refuses_clean 'clean leaves a folder with a linked run.txt' "$run" "$run/built.txt"
  refuses_clean 'clean leaves the checkout' "$checkout"
  refuses_clean 'clean leaves the current folder' .
  refuses_clean 'clean needs a folder' ''
  reset

  # Two valid runs. Every other way to spell or reach one of them is refused.
  run_folder first
  first=$run
  run_folder second
  second=$run
  refuses_clean 'clean leaves a run named with a trailing slash' "$second/" "$second/built.txt"
  refuses_clean 'clean leaves a run named through ..' "$first/../${second##*/}" "$second/built.txt"
  refuses_clean 'clean leaves a run named by a relative path' "../tmp/${second##*/}" "$second/built.txt"
  mv "$first" "$first.moved"
  ln -s "$second" "$first"
  refuses_clean 'clean leaves the other run when a link to it replaced this one' "$first" "$second/built.txt"
  [[ -f $first.moved/built.txt ]] || bad 'the moved run is gone'
  rm "$first"
  mv "$first.moved" "$first"
  ln -s "$lab/tmp" "$lab/tmp/alias"
  refuses_clean 'clean leaves a run reached through a linked parent folder' "$lab/tmp/alias/${second##*/}" "$second/built.txt"

  # The same swaps after clean has checked its argument, while it takes the lock.
  stub flock "mv '$first' '$first.moved'; ln -s '$second' '$first'"
  refuses_clean 'clean notices a link that appears after its first check' "$first" "$second/built.txt"
  "$real_rm" "$stubs/flock" "$first"
  mkdir "$lab/tmp/parent" "$lab/tmp/other"
  mv "$first.moved" "$lab/tmp/parent/${first##*/}"
  first=$lab/tmp/parent/${first##*/}
  sed -i "s,^run=.*,run=$first," "$first/run.txt"
  stub flock "mv '$lab/tmp/parent' '$lab/tmp/other/parent'; ln -s '$lab/tmp/other/parent' '$lab/tmp/parent'"
  refuses_clean 'clean notices a parent folder that becomes a link' "$first" "$lab/tmp/other/parent/${first##*/}/built.txt"
  rm "$stubs/flock"

  # A checkout that sits inside a folder with a valid run.txt must survive.
  run_folder parent
  cp -a "$checkout" "$run/checkout"
  inner=$run/checkout/.agents/skills/verify-playable-game/scripts/game-verify.sh
  [[ $kind == game-verify ]] || inner=$run/checkout/.agents/skills/verify-arcade-ui/scripts/arcade-verify.sh
  ! "$inner" clean "$run" >"$lab/log" 2>&1 || bad 'clean removed the folder around its checkout'
  [[ -f $run/checkout/frontend/keep.txt ]] || bad 'the checkout inside the folder is gone'
  pass 'clean leaves a folder that holds the checkout'
  reset

  run_folder partial
  # Removes run.txt if asked to, and fails on everything else.
  stub rm "for path; do [[ \$path != */run.txt ]] || '$real_rm' -f -- \"\$path\"; done; exit 1"
  ! tool clean "$run" || bad 'clean ignored a failed removal'
  "$real_rm" "$stubs/rm"
  said 'run clean again'
  [[ -f $run/run.txt ]] || bad 'a partial removal lost run.txt'
  pass 'a partial removal can be tried again'

  sleep 300 & sleeper=$!
  echo "server=$sleeper" >>"$run/run.txt"
  ln -s "$victim" "$run/link"
  tool clean "$run" || bad 'clean failed on its own run'
  kill -0 "$sleeper" || bad 'clean stopped an unrelated process'
  kill "$sleeper"; sleeper=''
  empty 'clean'
  pass 'clean removes its own run, not what it links to or an unrelated process'
done

# Two complete runs of the game script with a stand-in build, to change what doctor should notice.
kind="game-verify"
reset
preprod=$checkout/tests/o2switch
for tool in npm rustup cargo curl; do rm "$stubs/$tool"; done
stub rustup 'echo wasm32-unknown-unknown'
stub cargo ''
stub wasm-bindgen 'echo wasm-bindgen 0.2.100'
# shellcheck disable=SC2016
stub npm '
[[ $1 == --prefix ]] || { mkdir -p "$3/node_modules/playwright"; cd "$3/node_modules/playwright"
  echo "{\"version\":\"stand-in\"}" >package.json
  echo "exports.chromium = { launch: async () => ({ close: async () => {} }) }" >index.js; exit; }
case $4 in
  build) mkdir -p "$2/dist/assets"; echo game >"$2/dist/index.html"; echo code >"$2/dist/assets/app.js" ;;
  build:offline) mkdir "$2/dist-offline"; echo game >"$2/dist-offline/index.html" ;;
esac'
# shellcheck disable=SC2016
echo 'mkdir "$(dirname "$0")/../../frontend/generated"; echo engine >"$(dirname "$0")/../../frontend/generated/dd_web.js"' >"$checkout/engine/web/build.sh"
echo "console.log('played')" >"$preprod/play-preprod.mjs"
mkdir -p "$lab/dist/assets"
echo game >"$lab/dist/index.html"
echo code >"$lab/dist/assets/app.js"
(cd "$lab/dist" && sha256sum assets/app.js index.html; echo "$(sha256sum </dev/null | cut -d ' ' -f 1)  .htaccess") >"$preprod/preprod.sha256"
original=$(snapshot)

launch_run() {
  tool launch || bad 'the stand-in launch failed'
  run=$(sed -n 's/^RUN=//p' "$lab/log") evidence=$(sed -n 's/^EVIDENCE=//p' "$lab/log")
}
healthy() { tool doctor "$run" || bad "$1: doctor failed"; said 'none missing or added'; pass "$1"; }
# Doctor and a drive both refuse, and pass again once the change is undone.
notices() {
  ! tool doctor "$run" || bad "$1: doctor passed"
  said "$2"
  ! tool web "$run" saves || bad "$1: a drive started"
  said 'not fit to drive'
  "${@:3}"
  tool doctor "$run" || bad "$1: doctor still fails after the change was undone"
  pass "$1"
}

launch_run
second=$run
launch_run
healthy 'doctor passes an unchanged run'
for _ in 1 2; do tool web "$run" saves || bad 'a drive failed on an unchanged run'; done
[[ $(tail -n 2 "$evidence/web-saves-2/console.log") == $'played\nexit 0' ]] || bad 'a repeated drive did not get its own evidence'
pass 'a repeated drive gets a numbered evidence folder'

src=$run/src/frontend
echo extra >"$src/dist/extra.js"
notices 'doctor notices a file added to the web build' 'built game changed' rm "$src/dist/extra.js"
echo changed >"$src/dist/assets/app.js"
notices 'doctor notices a changed web file' 'built game changed' cp "$lab/dist/assets/app.js" "$src/dist/assets/app.js"
echo changed >"$src/dist-offline/index.html"
notices 'doctor notices a changed offline file' 'built game changed' cp "$lab/dist/index.html" "$src/dist-offline/index.html"
script=.agents/skills/verify-playable-game/scripts/replay.mjs
echo '// changed' >>"$run/src/$script"
notices "doctor notices a change to the run's replay.mjs" "this run's copy" cp "$checkout/$script" "$run/src/$script"
echo extra >"$run/src/tests/o2switch/extra.mjs"
notices "doctor notices a file added to the run's tests" "this run's copy" rm "$run/src/tests/o2switch/extra.mjs"
cp "$checkout/$script" "$lab/replay.mjs"
echo '// changed' >>"$checkout/$script"
notices "doctor notices a change to the checkout's replay.mjs" 'changed since launch' cp "$lab/replay.mjs" "$checkout/$script"
real_curl=$(command -v curl)
stub curl "[[ \${*: -1} != *app.js ]] || { echo stale; exit; }; exec '$real_curl' \"\$@\""
notices 'doctor notices a server that returns other bytes' 'does not serve every file' rm "$stubs/curl"

mv "$evidence" "$evidence.away"
echo file >"$evidence"
status=0
(cd "$victim" && timeout 20 "$checkout/.agents/skills/verify-playable-game/scripts/game-verify.sh" web "$run" saves) >"$lab/log" 2>&1 || status=$?
((status != 0 && status != 124)) || bad "an unusable evidence folder ended with $status"
said 'cannot save evidence'
rm "$evidence"
mv "$evidence.away" "$evidence"
pass 'a drive stops at once when it cannot save evidence'

mv "$run" "$run.moved"
ln -s "$second" "$run"
refuses_clean 'clean leaves the other live run when a link to it replaced this one' "$run" "$second/run.txt"
rm "$run"
mv "$run.moved" "$run"
healthy 'the moved run works again once it is back'
tool clean "$run" || bad 'clean failed on its own run'
run=$second
healthy 'cleaning one run leaves the other one working'
tool clean "$run" || bad 'clean failed on the other run'
empty 'both runs'
! pgrep -f -- "--directory $lab/tmp/" >/dev/null || bad 'a server is still running'
pass 'clean stops both servers and removes both runs'
echo "passed   $passed checks"
