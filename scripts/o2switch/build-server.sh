#!/usr/bin/env bash
# The controller's build step for a release with the server in it. The arguments are those of build.sh.
# CI already built everything, so nothing from the artifact runs here.
set -euo pipefail
[[ -z "$(find "$1/server" -type l -print -quit)" ]] || { echo 'The server must not contain links.' >&2; exit 1; }
cp -R "$1/server" "$2"
# Both parts bring an .htaccess. The server's holds the game's rules too.
# -P keeps links as links. The controller then refuses them.
find "$1/public" -mindepth 1 -maxdepth 1 ! -name .htaccess -exec cp -RP -t "$2/public" {} +
