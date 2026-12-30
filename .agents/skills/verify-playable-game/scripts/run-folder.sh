# shellcheck shell=bash disable=SC2154
# Sourced by game-verify.sh and arcade-verify.sh, which set `kind`, `root`, `usage` and fail().
# Launch makes one temporary folder per run. Nothing here may remove any other folder.
# run-folder-test.sh tests this file through both scripts.
unset CDPATH
run='' identity='' evidence=''

field() { [[ ! -f $run/run.txt ]] || sed -n "s/^$1=//p" "$run/run.txt"; }

# Device, inode and creation time. A copy or replacement at the same path has a different one.
folder_id() { stat -c '%d:%i:%W' -- "$1"; }

# Sets `run` only once mktemp has really made a new, empty folder. `cd ""` succeeds and stays in
# the current folder, so mktemp must never be nested inside it.
make_run() {
  local made entries
  made=$(mktemp -d "${TMPDIR:-/tmp}/$kind.XXXXXX") || fail 'could not make a temporary folder; nothing was started'
  [[ ${made##*/} == "$kind".* && -d $made && ! -L $made && -O $made ]] ||
    fail "mktemp did not make a temporary folder (got '$made'); nothing was started"
  entries=$(ls -A -- "$made") || fail "cannot read $made; nothing was started"
  [[ -z $entries ]] || fail "$made already holds files; left as it is and nothing was started"
  made=$(cd -- "$made" && pwd -P) || fail "cannot open $made; nothing was started"
  identity=$(folder_id "$made") || fail "cannot identify $made; nothing was started"
  run=$made
}

# The path with every symlink resolved, including those in its parent folders.
physical() { (cd -P -- "$1" 2>/dev/null && pwd -P); }

# Is `run` still the very folder launch made, and clear of the checkout and the evidence?
owned() {
  [[ -n $run && -n $identity && ${run##*/} == "$kind".* && -d $run && ! -L $run && -O $run ]] &&
    [[ $(physical "$run") == "$run" && $(folder_id "$run") == "$identity" && $root/ != "$run"/* && $evidence/ != "$run"/* ]]
}

# Takes only the exact path that launch printed. Resolving any other spelling could reach another
# run, for example when this run was moved and a link to the other one now has its name.
load_run() {
  [[ -n ${1:-} ]] || fail "$usage" 2
  run=$(physical "$1") || fail "no such run: $1"
  [[ $1 == "$run" ]] || fail "use the exact RUN path that launch printed; $1 leads to $run, which is left as it is"
  [[ -f $run/run.txt && ! -L $run/run.txt && -O $run/run.txt ]] || fail "not a folder made by launch: $run"
  identity=$(field identity)
  evidence=$(field evidence)
  if [[ $(field run) != "$run" ]] || ! owned; then fail "not the folder that launch made: $run; left as it is"; fi
}

# run.txt goes last, so a removal that stops halfway can be recognised and tried again.
remove_run() {
  owned || fail "$run is no longer the folder that launch made; left as it is"
  if ! { find "$run" -mindepth 1 -maxdepth 1 ! -name run.txt -exec rm -rf --one-file-system -- {} + &&
    rm -f -- "$run/run.txt" && rmdir -- "$run"; }; then
    fail "could not remove all of $run; fix the error above, then run clean again"
  fi
  echo "removed  $run"
  [[ -z $evidence ]] || echo "kept     $evidence"
}

# Sets `out` to a new evidence folder for one drive. Only a name already in use gets a new number.
make_evidence() {
  local count=1 error
  out=$evidence/$1
  while ! error=$(mkdir -- "$out" 2>&1); do
    [[ -e $out || -L $out ]] || fail "cannot save evidence, so nothing was driven: $error"
    count=$((count + 1))
    out=$evidence/$1-$count
  done
}
