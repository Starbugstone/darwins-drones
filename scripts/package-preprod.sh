#!/usr/bin/env bash
# Give the same files the same archive, whoever built them and when. check-web-archive.sh decides
# whether the result may be published.
set -euo pipefail
dist=${1:?Usage: package-preprod.sh DIST_DIRECTORY > web.tar}
[[ -d "$dist" && ! -L "$dist" ]] || { echo 'Expected a real dist directory.' >&2; exit 1; }
cd "$dist"
# tar can silently skip sockets. Only directories and regular files are allowed.
unexpected=$(find . ! -type d ! -type f -print -quit)
[[ -z "$unexpected" ]] || { echo "Unexpected entry: $unexpected" >&2; exit 1; }
tar --format=ustar --sort=name --owner=0 --group=0 --numeric-owner --mtime=@0 -cf - .
