#!/usr/bin/env bash
# Preserve all paths and modes. The publisher checks the exact archive before extraction.
set -euo pipefail
dist=${1:?Usage: package-preprod.sh DIST_DIRECTORY > web.tar}
[[ -d "$dist" && ! -L "$dist" ]] || { echo 'Expected a real dist directory.' >&2; exit 1; }
cd "$dist"
# tar can silently skip sockets. Only directories and regular files are allowed.
unexpected=$(find . ! -type d ! -type f -print -quit)
[[ -z "$unexpected" ]] || { echo "Unexpected entry: $unexpected" >&2; exit 1; }
# Catch even an unvisited account chunk before reviewing a new pin. Match
# private client markers, leaving guest invitations alone.
status=0
LC_ALL=C grep -arlE -e 'account-submit|X-CSRF-Token|darwins-drones(\.account|-private-)' \
  -e "[\"']/api([\"']|/(session|account|saves))" . >&2 || status=$?
case "$status" in
  0) echo 'Local account code in preprod build.' >&2; exit 1 ;;
  1) ;; # No matches.
  *) exit "$status" ;;
esac
tar --format=ustar --sort=name --owner=0 --group=0 --numeric-owner --mtime=@0 -cf - .
