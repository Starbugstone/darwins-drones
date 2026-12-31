#!/usr/bin/env bash
# The server's job and the releases, which cron starts together every minute. Neither may hold up or stop the other.
# Both only pretend here, so that they can hang and fail. server-site-test.sh has the real ones.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'kill $(jobs -p) 2> /dev/null || true; rm -rf -- "$work"' EXIT
fail() { echo "FAIL: $*" >&2; cat "$root"/logs/*.log >&2 || true; exit 1; }
root="$work/site"
mkdir -p "$root"/{control,logs,state} "$root"/releases/{one,two}/{bin,src/Command}
# Six seconds instead of 110, and one more instead of five.
sed 's/ 110s / 6s /; s/--kill-after=5s/--kill-after=1s/' scripts/o2switch/run.sh > "$root/control/run.sh"
[[ $(diff scripts/o2switch/run.sh "$root/control/run.sh" | grep -c '^>') == 1 ]] || { echo 'FAIL: run.sh has other limits' >&2; exit 1; }

# This stands in for PHP. What each of the two does comes from the files "job" and "poll".
cat > "$work/php" <<'PHP'
#!/usr/bin/env bash
site=$(dirname "$(readlink -f "$0")")/site
note() { echo "$(date +%s%N) $*" >> "$site/ran"; }
if [[ "$1" == */deploy.php ]]; then
  [[ "$1 $2" == "$site/control/deploy.php $site/control/config.json" ]] || exit 9
  note "poll starts $3"
  . "$site/poll"
  note 'poll ends'
else
  note "job starts $(basename "$PWD") $* $(env | cut -d = -f 1 | grep -vxE 'PATH|PWD|SHLVL|_' | tr '\n' ' ')"
  . "$site/job"
  note 'job ends'
fi
PHP
chmod +x "$work/php"
for release in one two; do touch "$root/releases/$release/"{deployment.json,src/Command/WorkCommand.php}; done

# reset [JOB] [POLL]: what each of the two does next.
reset() { wait; rm -f "$root/ran" "$root"/logs/*; echo "${1:-:}" > "$root/job"; echo "${2:-:}" > "$root/poll"; touch "$root/state/server" "$root/ran"; ln -sfn "$root/releases/one" "$root/current"; }
run() { SECRET=x bash "$root/control/run.sh" "$work/php" "$@" >> "$work/said" 2>&1; }
ran() { cut -d ' ' -f 2- "$root/ran"; }
count() { ran | grep -c "^$1" || true; }
until_ran() { for _ in {1..400}; do [[ "$(count "$1")" -lt "${2:-1}" ]] || return 0; sleep 0.05; done; fail "never: $1"; }
passed() { echo "Passed: $*"; }

reset 'echo a line; exit 1' 'echo said; exit 7'
code=0; run poll || code=$?
[[ $code == 7 ]] || fail "a poll must end with the release's own code, not $code"
[[ "$(ran | grep -v ends | sort)" == $'job starts one bin/console app:work \npoll starts poll' ]] || fail "a poll must start both, the job without the environment: $(ran)"
[[ "$(cat "$root/logs/cron.log")" == said ]] || fail 'the log of the releases must hold nothing of the job'
grep -qxE '20[0-9]{2}-[0-9]{2}-[0-9]{2}T[0-9:]{8}Z a line' "$root/logs/job.log" || fail 'the log must say when the job failed'
reset; run; [[ "$(count 'job starts')$(count 'poll starts poll')" == 11 ]] || fail 'no command means poll'
for command in retry deploy enable 'rollback x'; do
  # shellcheck disable=SC2086 # Two words
  reset; run $command; [[ "$(count job)" == 0 && "$(count 'poll starts')" == 1 ]] || fail "$command must start no job"
done
reset; run job; [[ "$(count 'job ends')$(count poll)" == 10 ]] || fail 'the job alone must start no release'
passed 'every poll starts the job'

for missing in state/server releases/one/deployment.json releases/one/src/Command/WorkCommand.php current; do
  reset; mv "$root/$missing" "$work/away"; run poll; mv "$work/away" "$root/$missing"
  [[ "$(count job)" == 0 && "$(count 'poll ends')" == 1 ]] || fail "without $missing, there must be no job"
done
passed 'no job without the switch, a finished release and the command'

# shellcheck disable=SC2016 # The stand-in's own variable. This release goes on until this script lets it end.
reset : 'for _ in {1..300}; do [[ ! -e "$site/enough" ]] || break; sleep 0.1; done'
run poll & until_ran 'poll starts'; until_ran 'job ends'
for _ in {1..3}; do run poll; done
[[ "$(count 'job ends')" == 4 && "$(count 'poll starts')" == 1 && "$(count 'poll ends')" == 0 ]] || fail 'the job must go on during a long release'
touch "$root/enough"; wait; rm "$root/enough"; [[ "$(count 'poll ends')" == 1 ]] || fail 'the release must end as usual'
passed 'the job runs during a long release'

for stubborn in '' 'trap "" TERM;'; do
  reset "$stubborn for _ in {1..300}; do sleep 0.1; done"
  run poll & until_ran 'job starts'; until_ran 'poll ends'
  run poll & until_ran 'poll ends' 2
  [[ "$(count 'job starts')" == 1 && "$(count 'job ends')" == 0 && ! -s "$root/logs/job.log" ]] || fail 'two polls must end before the job is stopped, and the second must start no other'
  wait
  [[ "$(count 'job ends')" == 0 ]] || fail 'nothing has stopped the job'
  grep -q 'Z The job took longer than 110 seconds, so it was stopped.$' "$root/logs/job.log" || fail 'the log must say that it was stopped'
  echo : > "$root/job"; run poll; [[ "$(count 'job ends')" == 1 ]] || fail 'the next job must run'
done
passed 'a job that hangs is stopped, and no release waits for it'

reset 'sleep 0.5'
for _ in {1..4}; do run poll & done; wait
[[ "$(count 'job starts')" == 1 ]] || fail 'polls at the same moment must start one job'
reset 'sleep 0.2'
for _ in {1..4}; do run job & done; wait
[[ "$(ran | cut -d ' ' -f 1,2 | paste -sd ' ')" == 'job starts job ends job starts job ends job starts job ends job starts job ends' ]] || fail "one job must wait for the other: $(ran)"
passed 'two jobs never run at the same time'

# shellcheck disable=SC2016 # The job's own folder
reset 'sleep 0.5; echo "$PWD"'
run poll & until_ran 'job starts'
ln -sfn "$root/releases/two" "$root/current"
wait; run poll
[[ "$(cut -d ' ' -f 2 "$root/logs/job.log" | xargs -n 1 basename | paste -sd ' ')" == 'one two' ]] || fail 'a job must keep its release until it ends'
passed 'a job keeps its release when another one goes online'

# Each write to this device fails as on a full disk.
reset 'echo a line'; ln -s /dev/full "$root/logs/job.log"
run poll
[[ "$(count 'job ends')$(count 'poll ends')" == 11 ]] || fail 'a full disk must stop neither'
rm "$root/logs/job.log"; head -c 1000001 /dev/zero > "$root/logs/job.log"; run job
[[ "$(wc -l < "$root/logs/job.log")" == 1 && -s "$root/logs/job.log.previous" ]] || fail 'the log must not grow without end'
passed 'the log can be full'
[[ ! -s "$work/said" ]] || fail "cron would mail this to the owner: $(cat "$work/said")"
echo 'The job and the releases passed.'
