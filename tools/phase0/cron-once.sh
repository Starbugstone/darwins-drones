#!/bin/sh
# Invoke this private copy with /bin/sh and an absolute Node path.
set -eu
umask 077
cd "$(dirname "$0")"
case "${1:-}" in
  /*) ;;
  *) echo 'Expected absolute Node path' >&2; exit 2 ;;
esac
# A second tick must not repeat the benchmark, even after the first exits.
mkdir cron-claimed 2>/dev/null || exit 0
date -u '+%Y-%m-%dT%H:%M:%SZ' > cron-claimed/started
status=0
timeout 15s "$1" ./drone-runner-check.cjs > cron-claimed/result.json 2> cron-claimed/error.log || status=$?
printf '%s\n' "$status" > cron-claimed/exit
exit "$status"
