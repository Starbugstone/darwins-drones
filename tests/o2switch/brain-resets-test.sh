#!/usr/bin/env bash
# A brain reset applies once, from the one game it names. Everything else must carry trained bots over or stop.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
a=$(printf 'a%.0s' {1..40}) b=$(printf 'b%.0s' {1..40}) c=$(printf 'c%.0s' {1..40})

# decide STARTING_ARTIFACT OLD_LINES NEW_LINES [LINES_OF_A_SKIPPED_GAME]
decide() {
  local lists=("$work/old" "$work/new")
  printf '# A comment\n\n%s\n' "$2" > "$work/old"
  printf '# Another comment\n%s\n' "$3" > "$work/new"
  if (($# > 3)); then
    printf '%s\n' "$4" > "$work/skipped"
    lists+=("$work/skipped")
  fi
  bash scripts/brain-resets.sh "$1" "${lists[@]}"
}
accept() {
  local case=$1 expected=$2 got
  shift 2
  got=$(decide "$@") || fail "$case: refused"
  [[ "$got" == "$expected" ]] || fail "$case: expected '$expected', got '$got'"
}
refuse() {
  local case=$1 reason=$2
  shift 2
  if decide "$@" > "$work/out" 2> "$work/error"; then fail "$case: accepted as '$(cat "$work/out")'"; fi
  grep -Fq "$reason" "$work/error" || { cat "$work/error" >&2; fail "$case: expected '$reason'"; }
  [[ ! -s "$work/out" ]] || fail "$case: a refusal must print no decision"
}

accept 'no reset yet' 'keep keep' "$a" '' ''
accept 'the release that resets' 'keep reset' "$a" '' "$a"
accept 'the release after it' 'reset keep' "$b" "$a" "$a"
accept 'a much later release' 'reset keep' "$c" "$a" "$a"
accept 'a second reset' 'reset reset' "$b" "$a" "$a"$'\n'"$b"
accept 'the release after a second reset' 'reset keep' "$c" "$a"$'\n'"$b" "$a"$'\n'"$b"

refuse 'another game was published first' "must name $b" "$b" '' "$a"
refuse 'two new resets at once' "must name $b" "$b" '' "$a"$'\n'"$b"
refuse 'a new line before an old one' 'missing here' "$b" "$a" "$b"$'\n'"$a"
refuse 'a removed line' 'missing here' "$b" "$a" ''
refuse 'a replaced line' 'missing here' "$b" "$a" "$b"
refuse 'the same game twice' 'named twice' "$a" "$a" "$a"$'\n'"$a"
for line in "${a:0:12}" "${a^^}" deploy-preprod '*' "$a " " $a" "$a $b" "$a # reason"; do
  refuse "the line '$line'" 'one full artifact ID' "$a" '' "$line"
done
refuse 'a short starting ID' 'full ID of the starting artifact' "${a:0:12}" '' ''

# The game on preprod can be skipped once, for an older one to start from. A reset must not be skipped with it.
accept 'a skip before any reset' 'keep keep' "$a" '' '' ''
accept 'a skip after a reset' 'reset keep' "$b" "$a" "$a" "$a"
accept 'a reset from the older game' 'keep reset' "$a" '' "$a" ''
refuse 'a skipped reset that would count again' 'the same resets' "$a" '' "$a" "$a"
refuse 'a skipped reset that is also taken back' 'the same resets' "$a" '' '' "$a"
refuse 'a skipped second reset' 'the same resets' "$b" "$a" "$a"$'\n'"$b" "$a"$'\n'"$b"
refuse 'a skipped game with an unreadable list' 'one full artifact ID' "$a" '' '' "${a:0:12}"

# The real list, from any starting game that already has it.
decision=$(bash scripts/brain-resets.sh "$a" scripts/brain-resets.txt scripts/brain-resets.txt)
[[ "$decision" == *' keep' ]] || fail 'the committed list must not reset a game that already has it'
echo 'Brain reset rules passed.'
