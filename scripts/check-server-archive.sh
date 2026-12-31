#!/usr/bin/env bash
# The rule for the server's part of a release. The build job applies it, and the publisher applies
# it again before unpacking. It reads the archive without running or extracting anything.
# Usage: check-server-archive.sh SERVER_TAR
set -euo pipefail
archive=${1:?Usage: check-server-archive.sh SERVER_TAR}
[[ -f "$archive" && ! -L "$archive" ]] || { echo 'Expected a regular server.tar.' >&2; exit 1; }
refuse() { printf 'Unexpected %s in server.tar:\n%s\n' "$1" "$2" >&2; exit 1; }

# Only folders and ordinary files, all with the same mode, owner and time. So no link can get in.
listing=$(LC_ALL=C TZ=UTC tar --numeric-owner --full-time -tvf "$archive")
odd=$(grep -vE '^(drwxr-xr-x 0/0 +0|-rw-r--r-- 0/0 +[0-9]+) 1970-01-01 00:00:00 \./[^[:space:]]*$' <<< "$listing" || true)
[[ -z "$odd" ]] || refuse entry "$odd"

names=$(LC_ALL=C tar -tf "$archive")
# .env has defaults without secrets. No other hidden file may travel: the host's own settings are in
# .env.local, and Git on the host would follow the rules in a .gitattributes.
odd=$(grep -vE '^\./(|\.env|composer\.json|public/|public/(\.htaccess|index\.php)|bin/|bin/(console|fly\.mjs)|engine/|engine/(dd_web\.mjs|dd_web_bg\.wasm|practice\.txt)|(config|migrations|src|vendor)/([^.][^/]*(/[^.][^/]*)*/?)?)$' <<< "$names" || true)
[[ -z "$odd" ]] || refuse name "$odd"
odd=$(grep -E '\.env(\.[^/]*)?$' <<< "$names" | grep -vxF ./.env || true)
[[ -z "$odd" ]] || refuse 'settings file' "$odd"
odd=$(grep -E '^\./vendor/(phpunit|sebastian|bin)/' <<< "$names" || true)
[[ -z "$odd" ]] || refuse 'development package' "$odd"
for file in .env bin/console bin/fly.mjs engine/dd_web.mjs engine/dd_web_bg.wasm engine/practice.txt composer.json public/.htaccess public/index.php vendor/autoload_runtime.php; do
  grep -qxF "./$file" <<< "$names" || refuse contents "$file is missing."
done
# Without this, no host could show that it calculates like the game.
tar -xOf "$archive" ./engine/practice.txt | grep -qxE '[a-f0-9]{64}' || refuse contents 'engine/practice.txt has no digest.'
# These are the only settings with a default. The line itself can hold a secret, so show just its name.
odd=$(tar -xOf "$archive" ./.env | grep -vE '^(#.*|[A-Z_]+=|APP_ENV=prod|ACCOUNTS_ENABLED=0|CHALLENGE_ENABLED=0|ADMIN_CAN_COMPETE=0|EMAILS_PER_HOUR=50)?$' | sed -E 's/^([A-Za-z0-9_]+)=.*/\1/; t; s/.*/(a line without a name)/' || true)
[[ -z "$odd" ]] || refuse 'value in .env' "$odd"

# About twice today's 4,100 files and 20 MB. Raise a limit in the pull request that needs it.
files=$(grep -c '^-' <<< "$listing") bytes=$(awk '/^-/ {sum += $3} END {printf "%d", sum}' <<< "$listing")
((files <= 8000 && bytes <= 40 * 1024 * 1024)) || refuse size "$files files, $bytes bytes"
