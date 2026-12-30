#!/usr/bin/env bash
# Checks that launch and clean only ever remove the temporary folder that launch made. It runs
# copies of both skills in its own temporary folder with stand-ins for every build tool, so it
# needs no network, browser or Docker and never works on the checkout.
set -euo pipefail
unset CDPATH

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
lab=$(mktemp -d "${TMPDIR:-/tmp}/run-folder-test.XXXXXX") || exit 1
[[ ${lab##*/} == run-folder-test.* && -d $lab ]] || exit 1
lab=$(cd "$lab" && pwd -P)
sleeper='' real_rm=$(command -v rm)
trap '[[ -z $sleeper ]] || kill "$sleeper"; "$real_rm" -rf -- "$lab"' EXIT

checkout=$lab/checkout victim=$lab/victim stubs=$lab/stubs
mkdir -p "$lab/tmp" "$lab/evidence" "$victim" "$stubs" "$checkout"/{.agents/skills,arcade,arcade-tests,frontend,local-arcade}
cp -R "$here/../../verify-playable-game" "$here/../../verify-arcade-ui" "$checkout/.agents/skills/"
for file in "$victim/keep.txt" "$checkout"/{arcade/index.html,arcade-tests/smoke.mjs,arcade-tests/package.json,arcade-tests/package-lock.json,frontend/keep.txt}; do
  echo precious >"$file"
done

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
echo "passed   $passed checks"
