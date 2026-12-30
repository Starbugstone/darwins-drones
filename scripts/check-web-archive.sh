#!/usr/bin/env bash
# The rule for what preprod may serve. The build job applies it, and the publisher applies it
# again before unpacking. It reads the archive without running or extracting anything.
# Usage: check-web-archive.sh WEB_TAR
set -euo pipefail
archive=${1:?Usage: check-web-archive.sh WEB_TAR}
[[ -f "$archive" && ! -L "$archive" ]] || { echo 'Expected a regular web.tar.' >&2; exit 1; }

# A page and one script, as frontend/src/web-build.ts makes them. Naming every entry with its type,
# mode, owner and time leaves no room for a link, a hidden file, another path or a second copy.
folder='drwxr-xr-x 0/0 +0 1970-01-01 00:00:00 \./'
file='-rw-r--r-- 0/0 +([0-9]+) 1970-01-01 00:00:00 \./'
expected="^$folder"$'\n'"${folder}assets/"$'\n'"${file}assets/index-[A-Za-z0-9_-]+\.js"$'\n'"${file}index\.html$"
listing=$(LC_ALL=C TZ=UTC tar --numeric-owner --full-time -tvf "$archive")
[[ "$listing" =~ $expected ]] || { printf 'Unexpected files in web.tar:\n%s\n' "$listing" >&2; exit 1; }
script=${BASH_REMATCH[1]} page=${BASH_REMATCH[2]}
# About twice today's sizes. Raise a limit in the pull request that needs it.
((script > 0 && script <= 4 * 1024 * 1024 && page > 0 && page <= 640 * 1024)) || {
  echo "Unexpected size in web.tar: script $script bytes, page $page bytes." >&2; exit 1
}

# Private client code must stay out, even code that the page never runs. Guest invitations may mention accounts.
private='account-submit|X-CSRF-Token|darwins-drones(\.account|-private-)|["'\''`]/api["'\''`/]'
found=$(tar -xOf "$archive" | LC_ALL=C grep -aoE -e "$private" || [[ "${PIPESTATUS[*]}" == '0 1' ]])
[[ -z "$found" ]] || { printf 'Local account code in web.tar:\n%s\n' "$found" >&2; exit 1; }
