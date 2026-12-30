#!/usr/bin/env bash
# Decides whether the save rehearsal must carry trained bots over, or prove that they were reset on purpose.
# Compares the resets that the starting game already had with the ones in the new commit.
# Prints "keep" or "reset" twice: from the first playable game to the starting one, then from there to the new one.
# Usage: brain-resets.sh STARTING_ARTIFACT STARTING_LIST NEW_LIST
set -euo pipefail
start=${1:?Usage: brain-resets.sh STARTING_ARTIFACT STARTING_LIST NEW_LIST}
old_list=${2:?Name the list of the starting game} new_list=${3:?Name the list of the new commit}
fail() { echo "brain-resets.txt: $*" >&2; exit 1; }
[[ "$start" =~ ^[a-f0-9]{40}$ ]] || fail "expected the full ID of the starting artifact, not '$start'"

entries() {
  local line
  while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ -z "$line" || "$line" == '#'* ]]; then continue; fi
    [[ "$line" =~ ^[a-f0-9]{40}$ ]] || fail "expected one full artifact ID on a line, not '$line'"
    printf '%s\n' "$line"
  done < "$1"
}
before=$(entries "$old_list")
after=$(entries "$new_list")
[[ -z "$(sort <<< "$after" | uniq -d)" ]] || fail 'an artifact is named twice'

first=keep next=keep
if [[ -n "$before" ]]; then first=reset; fi
if [[ "$after" == "$before" ]]; then
  : # Nothing new, so every trained bot of the starting game must carry over.
elif [[ "$after" == "${before:+$before$'\n'}$start" ]]; then
  next=reset
elif [[ "$after" != "$before"* ]]; then
  fail "the starting game $start already had resets that are missing here. Put them back. Going back over a reset is a new reset."
else
  fail "the new line must name $start, the game that the rehearsal starts from. Another game may have been published since. Check that the reset is still wanted, then replace the line."
fi
echo "$first $next"
