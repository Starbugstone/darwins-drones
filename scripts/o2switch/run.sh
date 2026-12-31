#!/usr/bin/env bash
set -euo pipefail
umask 027
control=$(cd "$(dirname "$0")" && pwd)
root=$(dirname "$control")
php_bin=${1:?Usage: run.sh /absolute/php COMMAND [RELEASE_ID]}
shift
[[ "$php_bin" == /* && -x "$php_bin" ]]
rotate() {
  if [[ -f "$1" ]] && (( $(stat -c %s "$1") > 1000000 )); then mv "$1" "$1.previous"; fi
}

# The server's own job: it sends the emails that wait, and deletes what is too old. It has its own lock, log and time
# limit, so neither a release nor this can hold up or stop the other. The arguments say how to wait for the lock.
job() {
  local release code=0
  exec 9>"$root/job.lock"
  flock "$@" 9 || return 0
  # By its own path, so that the job keeps its release even if another one goes online meanwhile.
  release=$(readlink "$root/current") || return 0
  # deployment.json comes last, once a release has answered. So one that fails never gets here.
  [[ -f "$root/state/server" && -f "$release/deployment.json" && -f "$release/src/Command/WorkCommand.php" ]] || return 0
  rotate "$root/logs/job.log"
  cd "$release"
  {
    # With an empty environment, so that only the settings file counts, as for the website.
    # app:work ends sooner by itself, unless something answers just often enough. Then it has to stop before an email
    # may be repeated. See UNTIL_UNFINISHED in Outbox.php.
    timeout --signal=TERM --kill-after=5s 110s env -i PATH="$PATH" "$php_bin" bin/console app:work 2>&1 || code=$?
    ((code != 124 && code != 137)) || echo 'The job took longer than 110 seconds, so it was stopped.'
  } 2> /dev/null | while IFS= read -r line; do # Cron would mail bash's own words to the owner.
    printf '%s %s\n' "$(date --utc +%FT%TZ)" "$line"
  done 2> /dev/null >> "$root/logs/job.log" || true
}
case "${1:-poll}" in
  job) job --timeout 120; exit ;;
  poll) job --nonblock & ;; # Before the next lock, because a release can keep that one for minutes.
esac

# Wrapper lock also protects log rotation. PHP uses deploy.lock for all state changes.
exec 8>"$root/poll.lock"
flock -n 8 || { wait; exit 0; }
log="$root/logs/cron.log"
rotate "$log"
# Bound total build time. An interrupted attempt remains recorded until explicit retry.
code=0
timeout --signal=TERM --kill-after=30s 15m "$php_bin" "$control/deploy.php" "$control/config.json" "${@:-poll}" >> "$log" 2>&1 || code=$?
exec 8>&- # The next poll needn't wait for this one's job.
wait
exit "$code"
