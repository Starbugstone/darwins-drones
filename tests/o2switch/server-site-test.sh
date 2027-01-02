#!/usr/bin/env bash
# The server from CI to a visitor, on a host that exists only for this test: the real publisher, installer
# and controller, then Apache with PHP, MariaDB and Exim, and at the end LiteSpeed. The first part follows the
# owner's lists in docs/deployment.md, step by step. The rest is what can go wrong afterwards.
# Both switches are on here. Nothing leaves this computer.
# Usage: server-site-test.sh SERVER_TAR     (from scripts/build-server.sh)
# It starts with the server that preprod has at that moment. After a merge, that is another one, so what passes today can
# fail then. With FIRST_SERVER=own in front, it starts with SERVER_TAR instead, as it will after the merge.
# Needs Git, PHP, Node and Docker. It reads preprod's present artifact and two old commits from origin.
set -euo pipefail
cd "$(dirname "$0")/../.."
fail() { echo "FAIL: $*" >&2; exit 1; }
archive=$(realpath "${1:?Usage: server-site-test.sh SERVER_TAR}")
hash_of() { sha256sum < "$1" | cut -d ' ' -f 1; }
random() { od -An -N16 -tx1 /dev/urandom | tr -d ' \n'; }
work=$(mktemp -d "$HOME/darwins-drones-host-XXXXXX") # The installer wants a home below /home.
# shellcheck source=tests/o2switch/server-host.sh
. tests/o2switch/server-host.sh
trap 'stop_host; chmod -R u+rwX "$work"; rm -rf -- "$work"' EXIT
export GIT_AUTHOR_NAME='Host Test' GIT_AUTHOR_EMAIL=test@localhost GIT_COMMITTER_NAME='Host Test' GIT_COMMITTER_EMAIL=test@localhost
done_with() { echo "Passed: $*"; }

# What exists outside this commit: the server that preprod has now, and what its owner did on 31 December 2026. They
# filled in the settings file, then installed the control files. All of it must go on working. In a repository of its
# own, because a shallow fetch would cut the history of this one.
real="$work/real.git"
git init -q --bare "$real"
git -C "$real" remote add origin "$(git remote get-url origin)"
filled_in=0631cf34ef4ce2bd71309c00bd28ac0a668dafd7
git -C "$real" fetch -q --no-tags --depth=1 --filter=blob:none origin "$filled_in"
git -C "$real" show "$filled_in:backend/.env.example" > "$work/env.example"
installed=8b4dd3d74112a2d7bf7690fc5806b80a42f237e1
git -C "$real" fetch -q --no-tags --depth=1 --filter=blob:none origin "$installed"
mkdir "$work/installed"
git -C "$real" archive "$installed:scripts/o2switch" | tar -xf - -C "$work/installed"
git -C "$real" fetch -q --no-tags --depth=1 --no-filter origin refs/heads/deploy-preprod
preprod_server=$(git -C "$real" rev-parse --verify --quiet FETCH_HEAD:server || true)
[[ "${FIRST_SERVER:-preprod}" != own ]] || preprod_server=''
export GIT_ALLOW_PROTOCOL=file

# CI's side.
seed="$work/seed" origin="$work/origin.git"
mkdir "$seed"
git ls-files -coz --exclude-standard -- site scripts | while IFS= read -r -d '' file; do [[ ! -e "$file" ]] || printf '%s\0' "$file"; done \
  | tar --null -T - -cf - | tar -xf - -C "$seed"
git init -q --bare "$origin"
echo "$real/objects" > "$origin/objects/info/alternates"
git -C "$seed" init -q --initial-branch=develop
git -C "$seed" remote add origin "$origin"
switch_in_repository() { echo "$1" > "$seed/scripts/server-release.txt"; }
deployed() { git -C "$origin" rev-parse --verify --quiet refs/heads/deploy-preprod || echo none; }
count=100
# ship NAME [SERVER_TAR]: a push to develop with another game. CI publishes it.
ship() {
  local sha
  count=$((count + 1))
  rm -rf "$work/dist"
  mkdir -p "$work/dist/assets"
  echo "<!doctype html><html lang=en><title>Game $count</title><script src=/assets/index-game.js></script></html>" > "$work/dist/index.html"
  echo "document.title += ' Game $count'" > "$work/dist/assets/index-game.js"
  bash scripts/package-preprod.sh "$work/dist" > "$work/web.tar"
  echo "$1" > "$seed/change.txt"
  git -C "$seed" add -A
  git -C "$seed" -c commit.gpgsign=false commit -qm "$1"
  git -C "$seed" push -q origin HEAD:develop
  sha=$(git -C "$seed" rev-parse HEAD)
  bash "$seed/scripts/publish-artifact.sh" develop "$sha" "$work/web.tar" "$(hash_of "$work/web.tar")" "$(deployed)" ${2:+"$2" "$(hash_of "$2")"} > "$work/published.txt" 2>&1 \
    || { cat "$work/published.txt"; fail "publishing $1 failed"; }
  grep -q '^Published ' "$work/published.txt" || { cat "$work/published.txt"; fail "$1 was not published"; }
}

# The host's side.
root="$work/apps/darwins-drones-preprod" checkout="$work/repositories/darwins-drones-preprod"
settings="$root/shared/.env.local"
php_of_host=/opt/alt/php83/usr/bin/php # See server-host.sh.
control() { on_host "$php_of_host" "$root/control/deploy.php" "$root/control/config.json" "$@" > "$work/said.txt" 2>&1; }
# What the host starts every minute. It would mail the owner every word.
cron() {
  on_host bash "$root/control/run.sh" "$php_of_host" poll > "$work/cron.txt" 2>&1 || { tail -n 20 "$root"/logs/*.log; fail "the cron job failed: $(cat "$work/cron.txt")"; }
  [[ ! -s "$work/cron.txt" ]] || fail "cron would mail this to the owner: $(cat "$work/cron.txt")"
  mail_arrives || fail 'an email did not arrive'
}
said() { tr -s '[:space:]' ' ' < "$work/said.txt" | grep -qF -- "$1" || { cat "$work/said.txt"; fail "expected it to say: $1"; }; }
# asks WHAT: waits until a command that runs in the meantime has asked for it.
asks() { local i; for ((i = 0; i < 300; i++)); do ! grep -qF -- "$1" "$work/said.txt" || return 0; sleep .1; done; return 1; }
must() { control "$@" || { cat "$work/said.txt"; tail -n 40 "$root"/logs/*.log; fail "$* failed"; }; }
refuses() {
  local why=$1
  shift
  if control "$@"; then cat "$work/said.txt"; fail "$* should have failed"; fi
  said "$why"
}
online() { basename "$(readlink "$root/current")"; }
details() { sed -nE 's/.* The details are in ([^ ]+\.log)\..*/\1/p' "$work/said.txt" | head -n 1; }

# The visitor's side.
get() { curl --silent --show-error --max-time 20 --path-as-is "$@"; }
status() { get --output /dev/null --write-out '%{http_code}' "$(host_base)$1"; }
# Every byte, status and header of the game, apart from times and its number. release.txt has its own check below.
game() {
  local path
  for path in / '/?x=1' /index.html /assets/index-game.js /missing /assets/ /index.php /index.php/api/health /.htaccess /.env /.env.local /.git/config; do
    echo "== $path"
    get --include "$(host_base)$path"
  done | tr -d '\r' | grep -vE '^(Date|Last-Modified|ETag): ' | sed -E 's/Game [0-9]+/Game N/'
  echo '== by its name, without HTTPS'
  get --output /dev/null --write-out '%{http_code} %{redirect_url}\n' --header 'Host: preprod.darwins-drones.starbugstone.com' "$(host_base)/?x=1"
}
# The same for another web server, which has its own headers and its own pages for errors.
answers() {
  local path status
  for path in / '/?x=1' /index.html /assets/index-game.js /missing /index.php /index.php/api/health /.htaccess /.env /.env.local /.git/config /error_log; do
    status=$(status "$path")
    echo "$path $status $([[ "$status" != 200 ]] || get "$(host_base)$path" | sha256sum)"
  done
}
same_game() { game | diff "$work/game.txt" - || fail "$1: a visitor of the game sees a difference"; }
alone() {
  [[ "$(ls -A "$root/current/")" == $'deployment.json\npublic' ]] || fail "$1: the release holds more than the game"
  [[ "$(get "$(host_base)/release.txt")" == "$(online)" ]] || fail "$1: another release answers"
  [[ "$(status /api/health)" == 404 ]] || fail "$1: something answers at /api/health"
}
healthy() {
  local answer
  [[ "$(get "$(host_base)/release.txt")" == "$(online)" ]] || fail "$1: another release answers"
  # Each process of PHP goes on with the earlier release until it notices the new one. See server-host.sh.
  for _ in {1..20}; do
    answer=$(get --include "$(host_base)/api/health" | tr -d '\r')
    ! grep -qix "X-Release-Id: $(online)" <<< "$answer" || break
    sleep 0.5
  done
  [[ "$answer" == 'HTTP/1.1 200 '* && "$answer" == *$'\n\n{"status":"ok"}' ]] || fail "$1: the server answers $answer"
  grep -qix "X-Release-Id: $(online)" <<< "$answer" || fail "$1: another release of the server answers"
  if grep -iE '^(Set-Cookie|X-Powered-By):' <<< "$answer"; then fail "$1: the health check must not send these"; fi
}
# shellcheck disable=SC2016 # The host's shell expands these.
player() { on_host sh -c 'cd "$1" && shift && exec php -d display_errors=stderr "$@"' _ "$root/current" "$PWD/tests/o2switch/player.php" "$1" "$host_address" "${@:2}"; }
comes_back() { player sign-in "${account[@]}" || fail "$1: the player can't sign in"; }
mailbox="$work/mail.pem.box"
emails_to() { mail_arrives || return; grep -ac "^To: $1" "$mailbox" || true; }
# sign_up NAME: the array NAME gets the address and the password.
sign_up() {
  local -n them=$1
  read -r -a them < <(player sign-up)
  [[ ${#them[@]} == 2 ]] || fail 'nobody could sign up'
  addresses+=(-e "${them[0]}")
}
# forgets NAME: this player gets a new password by email, and the array NAME too.
forgets() {
  local -n whose=$1
  local old=${whose[1]}
  player ask "${whose[@]}" || fail 'nobody could ask for a new password'
  cron
  whose[1]=$(random)
  player new-password "${whose[@]}" "$mailbox" || fail 'the link for a new password must work'
  if player sign-in "${whose[0]}" "$old" > /dev/null 2>&1; then fail 'the old password must not work anymore'; fi
}
# leaves NAME: this player deletes the account. Nothing on the host may name them afterwards, and no email follows.
leaves() {
  local -n gone=$1
  local sent table column
  sent=$(emails_to "${gone[0]}")
  player leave "${gone[@]}" || fail 'a player must be able to delete the account'
  for table in player.email sign_up.email waiting_email.recipient; do
    column=${table#*.} table=${table%.*}
    [[ $(host_sql "$database" -e "SELECT COUNT(*) FROM $table WHERE $column = '${gone[0]}'") == 0 ]] || fail "$table still names a deleted player"
  done
  if grep -rlF -e "${gone[0]}" "$root/shared"; then fail 'this file still names a deleted player'; fi
  cron
  [[ $(emails_to "${gone[0]}") == "$sent" ]] || fail 'a deleted player must get no email'
}
account=() newcomer=() neighbour=() another=() patient=() addresses=()

# Today: the game alone, and both switches off.
switch_in_repository off
ship 'Before the server'
start_host "$root"
database=site_dd_preprod
# A host's password can hold any of these.
# shellcheck disable=SC2016 # Nothing in it may expand.
password="$(random)% %40#\$x&@:/?\"\\="
secret="$(random)$(random)"
add_database "$database" "$password"
git clone -q --no-local --no-tags --single-branch --branch deploy-preprod "$origin" "$checkout"
on_host bash "$work/installed/install.sh" preprod "$php_of_host" > /dev/null
must enable
must poll
alone 'before the server'
game > "$work/game.txt"
grep -q '^HTTP/1.1 200 ' "$work/game.txt" || fail 'the game must answer'
refuses "CI doesn't ship the server yet" server check
switch_in_repository on
ship 'The switch in the repository is on' "$archive"
must poll
alone 'the host ignores the server that CI ships'
done_with 'the switch in the repository alone changes nothing on the site'

# The owner's list, from the settings file on.
before=$(online)
refuses 'shared/.env.local is missing' server check
install -m 600 "$work/env.example" "$settings"
refuses 'DATABASE_PASSWORD still has its example value' server check
refuses 'The server is not ready yet. Nothing has changed on this site.' server check
fill_in "$settings" APP_SECRET "$secret"
fill_in "$settings" DATABASE_NAME "$database"
fill_in "$settings" DATABASE_USER "$database"
fill_in "$settings" DATABASE_PASSWORD "$password"
chmod 644 "$settings"
refuses 'Run chmod 600' server check
chmod 600 "$settings"
must server check
said 'Site: darwins-drones-preprod Settings: ok. Database: ok. MariaDB '
said "through PHP's driver mysqlnd."
said "It's empty, so the first release will claim it for this site."
said 'Mail: not checked. These settings can wait until accounts open'
said ' Ready.'
[[ "$(online)" == "$before" && -z "$(ls -A "$root/builds")" && -z "$(host_sql -e "SHOW TABLES FROM $database")" ]] || fail 'the check must change nothing'
alone 'after the check'
done_with 'the settings file from 31 December needs no other line'
must server on
said 'The server is on.'
if [[ -n "$preprod_server" ]]; then
  # From here on, the first server is the one that preprod has now. A new migration must cope with its tables.
  tree=$(git -C "$origin" ls-tree deploy-preprod | sed "s/^040000 tree [0-9a-f]*\tserver\$/040000 tree $preprod_server\tserver/" | git -C "$origin" mktree)
  git -C "$origin" update-ref refs/heads/deploy-preprod "$(git -C "$origin" commit-tree "$tree" -p deploy-preprod -m 'The server that preprod has')"
  echo 'The first release has the server that preprod has now.'
else
  echo "This commit's own server is also the first one."
fi
must retry
[[ "$(tail -n 1 "$work/said.txt")" == "Deployed $(online)" ]] || fail 'its last line must say that it is online'
healthy 'the first release with the server'
same_game 'the first release with the server'
[[ "$(get "$(host_base)/api/session")" == '{"error":{"code":"accounts_disabled",'* && "$(status /api/session)" == 503 ]] || fail 'accounts must stay closed'
[[ "$(host_sql -e "SELECT name FROM $database.site")" == darwins-drones-preprod ]] || fail 'the database must belong to this site'
for path in /src/Kernel.php /config/services.yaml /vendor/autoload.php /var/error.log /bin/console /composer.json /deployment.json /shared/.env.local /../.env.local /api/../.env /api/..%2f.env.local; do
  [[ "$(status "$path")" =~ ^40[0134]$ ]] || fail "$path answers $(status "$path")"
done
[[ "$(get --output /dev/null --write-out '%{http_code}' --header 'Host: preprod.darwins-drones.starbugstone.com' "$(host_base)/api/health")" == 301 ]] || fail 'the server must not answer without HTTPS'
[[ ! -s "$root/current/var/error.log" ]] || { cat "$root/current/var/error.log"; fail 'a good release must have an empty log'; }
echo "One release takes $(du -sm "$root/current/" | cut -f 1) MB and has $(find "$root/current/" | wc -l) files and folders."
first=$(online)
done_with 'server on and retry publish the server, and the game stays the same'

# Later releases. Accounts are open here, although they stay closed on preprod, so that a player can come back.
fill_in "$settings" ACCOUNTS_ENABLED 1
for name in MAIL_FROM MAIL_USER; do fill_in "$settings" "$name" server@example.test; done
mail_password=$(random)
start_exim server@example.test "$mail_password"
fill_in "$settings" MAIL_HOST localhost
fill_in "$settings" MAIL_PASSWORD "$mail_password"
sign_up account
on_host env -C "$root/current" php bin/console app:work > /dev/null 2>&1 || true # The oldest server has no such command.
rm -f "$root/shared/server/job" # A newer server notes that it ran. Here only the control files count, and these don't start it.
mail_arrives || fail 'an email did not arrive'
player confirm "${account[@]}" "$mailbox" || fail 'nobody could confirm the address'
fill_in "$settings" ACCOUNTS_ENABLED 0

# The control files of 31 December don't know the job. Everything else goes on, until the owner has updated them.
ship 'The next night' "$archive"
cron
healthy 'the next release'
second=$(online)
must server check
said 'Job: not there yet. It sends the emails, and it comes with newer control files. See "Update the controller" in docs/deployment.md. Nothing needs it until accounts open. Flights: ok. '
said ' MB. Ready.'
[[ ! -e "$root/logs/job.log" && ! -e "$root/shared/server/job" ]] || fail 'the old control files must not start the job'
done_with 'a new server works with the control files of 31 December, and the check only notes that the job is missing'

# The owner's blocks, word for word. An interactive shell gets them line by line, as a terminal does.
# guide NUMBER [TITLE]: this block of "Update the controller", or of another part.
guide() { awk -v number="$1" -v title="### ${2:-Update the controller}" '/^#/ && !inside { found = $0 == title } found && $0 == "```bash" { inside = ++count == number; next } $0 == "```" { inside = 0 } inside' docs/deployment.md; }
# paste EXPECTED_WORD [LINES]
paste_in() {
  # One stream, because Docker mixes up two.
  on_host sh -c 'PS1= exec bash --norc -i 2>&1' <<< "${2:-$(guide 1)}" > "$work/said.txt" || true
  # The shell itself says "exit" after that.
  [[ $(grep -vx exit "$work/said.txt" | tail -n 1) == "$1: "* ]] || { cat "$work/said.txt"; tail -n 20 "$root"/logs/*.log; fail "the owner's block must end with $1"; }
  [[ $(grep -cE '^(GOOD|PROBLEM|STOP): ' "$work/said.txt") == 1 ]] || { cat "$work/said.txt"; fail 'the block must have one result'; }
  said '"enabled": true'
}
same_files() { # FOLDER WHY
  local file
  for file in controller.php deploy.php build.sh build-server.sh run.sh; do cmp "$1/$file" "$root/control/$file" || fail "$2"; done
}
paste_in STOP "$(guide 1 | sed 's/^files=.*/files=0000/')"
same_files "$work/installed" 'other files than expected must not be installed'
# A visitor plays all the time.
while status / && echo; do sleep 0.2; done > "$work/visits.txt" & visitor=$!
# As on a full disk, some files are copied and some are not. Without all of them there would be no way back.
ln -s nowhere "$root/control/x.sh"
paste_in PROBLEM
same_files "$work/installed" 'without a copy of the old files, no new ones may be installed'
rm "$root/control/x.sh"
# A deployment that cron has just started holds the lock. It ends well, so nobody may start it again.
state="$root/state/state.json"
cp -p "$state" "$work/state.json"
sed -i 's/"status": "success"/"status": "building"/' "$state"
grep -q '"building"' "$state" || fail 'the state has another form now'
flock "$root/deploy.lock" sh -c "sleep 4; cp '$work/state.json' '$state'" & sleep 0.5
paste_in GOOD
said 'holds the lock; skipping.'
[[ "$(online)" == "$second" ]] || fail 'the block must wait for a release that runs, not repeat it'
said 'Job: ok. It ran less than five minutes ago.'
same_files scripts/o2switch 'the block must install the new files'
paste_in GOOD
same_files scripts/o2switch 'the block must be safe to paste twice'
# The installer stops at its last file. Everything else is well.
mkdir "$root/control/run.sh.next"
paste_in PROBLEM
said 'cannot overwrite non-directory'
rm -r "$root/control/run.sh.next"
on_host env PS1= bash --norc -i <<< "$(guide 1 | sed '/^control()/q')"$'\n'"$(guide 2)" > "$work/said.txt" 2>&1
said '"enabled": true'
same_files "$work/installed" 'the way back must bring the old files back'
healthy 'after the way back'
paste_in GOOD
same_files scripts/o2switch 'after the way back, the block must work again'
kill "$visitor"; wait "$visitor" 2> /dev/null || true
[[ $(sort -u "$work/visits.txt") == 200 ]] || fail "a visitor saw the site go away: $(sort "$work/visits.txt" | uniq -c)"
done_with "the owner's block, twice, and the way back, while a visitor saw no difference"

# From here on, accounts are open and the job runs again and again, while releases come, fail and go back.
fill_in "$settings" ACCOUNTS_ENABLED 1
must server check
said 'Mail: ok.'
said ' Ready.'
comes_back 'the new control files'
sign_up newcomer
sign_up neighbour
# A typing mistake that shows only when an email names its recipient.
fill_in "$settings" MAIL_FROM sever@example.test
refuses 'The mail server accepts the sign-in, but no email from MAIL_FROM. Its error has the number 550.' server check
cron
grep -q 'Z No email can leave. The mail server takes none from MAIL_FROM. Its error has the number 550.$' "$root/logs/job.log" || { cat "$root/logs/job.log"; fail 'the log must name the setting'; }
[[ $(emails_to "${newcomer[0]}")$(emails_to "${neighbour[0]}") == 00 && $(host_sql "$database" -e 'SELECT COUNT(*) FROM waiting_email WHERE refusals = 0') == 2 ]] || fail 'both emails must wait for the right sender'
fill_in "$settings" MAIL_FROM server@example.test
rm "$root/logs/job.log"
host_sql "$database" -e 'UPDATE waiting_email SET next_try_at = next_try_at - INTERVAL 10 MINUTE'
cron
[[ $(emails_to "${newcomer[0]}")$(emails_to "${neighbour[0]}") == 11 ]] || fail 'the job must send both emails'
player confirm "${newcomer[@]}" "$mailbox" || fail 'the link in the email must work'
forgets newcomer
cron
grep -aq "^Subject: Your Darwin's Drones password has changed" "$mailbox" || fail 'the player must hear about the new password'
done_with 'a player confirms the address, forgets the password and gets a new one, through a real Exim'
while [[ ! -e "$work/enough" ]]; do on_host bash "$root/control/run.sh" "$php_of_host" job; done > "$work/jobs.txt" 2>&1 & jobs=$!

mkdir "$work/server"
tar -xf "$archive" -C "$work/server"
repack() { tar --format=ustar --sort=name --owner=0 --group=0 --numeric-owner --mtime=@0 -cf "$work/changed.tar" -C "$work/server" .; }
migration() { # VERSION STATEMENT...
  local version=$1 statement
  shift
  { echo "<?php namespace DoctrineMigrations; final class Version$version extends \\Doctrine\\Migrations\\AbstractMigration {"
    # shellcheck disable=SC2016 # PHP variables
    echo 'public function isTransactional(): bool { return false; } public function up(\Doctrine\DBAL\Schema\Schema $schema): void {'
    for statement; do echo "\$this->addSql('$statement');"; done
    echo '} }'
  } > "$work/server/migrations/Version$version.php"
  repack
}
migration 20991231000000 'CREATE TABLE IF NOT EXISTS later (id INT PRIMARY KEY)' 'ALTER TABLE no_such_table ADD x INT'
ship 'A change to the database that fails' "$work/changed.tar"
refuses 'The server part failed while changing the database: bin/console doctrine:migrations:migrate failed. The earlier release is online.' poll
grep -q no_such_table "$(details)" || fail 'the details must name the cause'
[[ "$(online)" == "$second" ]] || fail 'the earlier release must stay online'
healthy 'after a failed change'
paste_in PROBLEM # Everything else is well, but the newest release isn't online.
said '"status": "failed"'
said 'The server part failed while changing the database' # It tries once more, so the owner sees why.
comes_back 'after a failed change'
sign_up another
for _ in {1..50}; do arrived=$(emails_to "${another[0]}") || fail 'an email did not arrive'; [[ "$arrived" == 0 ]] || break; sleep 0.2; done
player confirm "${another[@]}" "$mailbox" || fail 'the job must go on after a failed release'
rm "$work/server/migrations/Version20991231000000.php"
migration 20991231000001 'CREATE TABLE IF NOT EXISTS later (id INT PRIMARY KEY)' 'ALTER TABLE player ADD COLUMN IF NOT EXISTS later INT DEFAULT NULL'
ship 'Corrected under a new name' "$work/changed.tar"
# The disk is almost full, so there is room for the control files, but not for this release. Here, no file gets larger
# than a megabyte. Then the owner makes room and pastes the block again.
with_a_full_disk="trap '' XFSZ; ulimit -f 1000"$'\n'$(guide 1)
paste_in PROBLEM "$with_a_full_disk"
said 'Command failed: git' # Unpacking is what failed.
[[ "$(online)" == "$second" ]] || fail 'on a full disk, the earlier release must stay online'
healthy 'on a full disk'
paste_in GOOD
said "Deployed $(online)"
healthy 'the corrected release'
comes_back 'the corrected release'
[[ -n "$(host_sql -e "SHOW COLUMNS FROM $database.player LIKE 'later'")" ]] || fail 'the corrected change is missing'
done_with 'a failed change to the database, and its correction'

for release in "$second" "$first"; do
  must rollback "$release"
  [[ "$(online)" == "$release" ]] || fail 'the rollback did nothing'
  healthy 'an earlier release with newer tables'
  comes_back 'an earlier release with newer tables'
done
must enable
must poll
[[ "$(online)" == "$first" ]] || fail 'polling undid the rollback'
done_with 'the earlier servers work with the newer tables'
touch "$work/enough"
wait "$jobs"
[[ ! -s "$work/jobs.txt" ]] || fail "cron would mail this to the owner: $(cat "$work/jobs.txt")"
[[ ! -s "$root/logs/job.log" ]] || { cat "$root/logs/job.log"; fail 'no job may fail because of a release'; }
[[ $(emails_to "${newcomer[0]}")$(emails_to "${neighbour[0]}")$(emails_to "${another[0]}") == 311 ]] || fail 'each player must get each email once'
done_with 'the job runs during releases, a failed one and two rollbacks, and sends each email once'

# The Terminal closes while a release is being built. Nothing tries that one again by itself.
# Until now, the first server is online. An old one knows neither emails nor the job.
before=$(online)
# shellcheck disable=SC2016 # The host's shell expands these.
on_host sh -c 'echo $$ > "$1" && shift && exec "$@"' _ "$work/pid.txt" "$php_of_host" "$root/control/deploy.php" "$root/control/config.json" retry > /dev/null 2>&1 & closed=$!
for _ in {1..100}; do ! grep -q '"building"' "$state" || break; sleep 0.05; done
on_host sh -c "kill -9 -$(cat "$work/pid.txt")"
wait "$closed" || true
grep -q '"building"' "$state" || fail 'this came too late to stop the release'
paste_in GOOD
said "Deployed $(online)"
[[ "$(online)" != "$before" ]] || fail 'the block must repeat a release that was cut off'
healthy 'after a release was cut off'
done_with 'the owner pastes the block again after a release was cut off'

# The mail server takes an email, and its answer never ends. Cron starts a release and this job together.
stop_exim
start_mail server@example.test "$mail_password"
before=$(online)
echo -n drip > "$work/mail.pem.mode"
sign_up patient
ship 'While a job hangs' "$archive"
cron & polls=$!
for _ in {1..300}; do [[ "$(online)" == "$before" ]] || break; sleep 0.2; done
for _ in {1..50}; do arrived=$(emails_to "${patient[0]}") || fail 'an email did not arrive'; [[ "$arrived" == 0 ]] || break; sleep 0.2; done
for _ in {1..20}; do [[ $(tail -n 1 "$root/logs/cron.log") != Deployed* ]] || break; sleep 0.5; done
healthy 'a release while a job hangs'
must rollback "$before"
healthy 'a rollback while a job hangs'
! flock --nonblock "$root/job.lock" true || { cat "$root/logs/job.log"; tail -n 5 "$root/logs/cron.log"; fail "the job should still hang, with $(emails_to "${patient[0]}") emails"; }
stop_mail
wait "$polls"
grep -q 'Z The connection to the mail server broke while it took an email.$' "$root/logs/job.log" || fail 'the log must say what went wrong'
start_mail server@example.test "$mail_password"
cron
[[ $(emails_to "${patient[0]}") == 1 ]] || fail 'nobody knows yet whether the email arrived, so it must wait'
host_sql "$database" -e 'UPDATE waiting_email SET next_try_at = next_try_at - INTERVAL 10 MINUTE'
cron
host_sql "$database" -e 'UPDATE waiting_email SET next_try_at = next_try_at - INTERVAL 1 DAY'
cron
[[ $(emails_to "${patient[0]}") == 2 ]] || fail 'the email must leave once more, and never again'
player confirm "${patient[@]}" "$mailbox" || fail 'the repeated email must work'
must enable
done_with 'a release and a rollback while a job hangs'

# Docker stands between the visitors and this host, and it hides them as a proxy would.
# visitors EXPECTED_WORDS ADDRESS...: the owner's search for a proxy, with a visit from each address. The addresses for
# examples don't count as public, so these are of two well-known services. Nothing asks them.
visitors() {
  local words=$1 link='' address search
  shift
  on_host "$php_of_host" "$root/control/deploy.php" "$root/control/config.json" server visitor > "$work/said.txt" 2>&1 & search=$!
  for _ in {1..50}; do
    link=$(sed -nE 's~.* https://[^/]+(/api/health\?check=[0-9a-f]{8})$~\1~p' "$work/said.txt")
    [[ -z "$link" ]] || break
    sleep 0.1
  done
  for address; do get --output /dev/null --header "X-Forwarded-For: $address" "$(host_base)$link"; done
  wait "$search" || true
  said "$words"
}
visitors 'The host has a proxy' 9.9.9.9 8.8.8.8
grep -E "^SYMFONY_TRUSTED_(PROXIES|HEADERS)='.+'$" "$work/said.txt" > "$work/proxy.txt" || fail 'it must name the lines to add'
cat "$work/proxy.txt" >> "$settings"
visitors 'No proxy of the host hides your visitors. There is nothing to change.' 9.9.9.9 8.8.8.8
healthy 'behind a proxy'
done_with 'the owner finds a proxy, and the two lines tell the visitors apart'

# The owner can also update the control files while a release waits.
ship 'The block publishes this one' "$archive"
paste_in GOOD
said "Deployed $(online)"
newest=$(online)
healthy 'the release that waited'
leaves another
done_with 'a player changes the password, reads everything about the account, and deletes it'

# An official race with the game's own engine, in a cave that is made up here.
on_host bash <<< "$(guide 1 'Before the first official flight')" > "$work/said.txt" 2>&1 || { cat "$work/said.txt"; fail "the owner's block about flights must work"; }
said '/opt/alt/alt-nodejs24/root/usr/bin/node v24.24.0 == 2.'
said 'disable_functions: none proc_open: yes proc_terminate: yes proc_close: yes == 3.'
said '== 3. What limits does the host set? RESOURCE DESCRIPTION SOFT HARD UNITS'
said 'Programs of other accounts that this one sees: '
said 'Flights: ok. Node v24.24.0 calculates exactly like the game. Three practice flights took '
grep '^Flights: ' "$work/said.txt"
if grep -qE '^NO$|: NO$' "$work/said.txt"; then cat "$work/said.txt"; fail 'this host allows everything'; fi
# Run the short check as the owner does on a host that forbids raising the core limit.
on_host /usr/bin/prlimit --core=0:0 bash <<< "$(guide 1 'Check a production release')" > "$work/said.txt" 2>&1 || { cat "$work/said.txt"; fail 'the server check must work with a zero hard core limit'; }
said 'Site: darwins-drones-preprod'
said 'Flights: ok. Node v24.24.0 calculates exactly like the game. Three practice flights took '
said 'The host sets a zero core limit. It can still receive a filtered crash report.'
done_with 'the server check runs practice flights with a zero hard core limit'
races="$root/shared/challenge"
# race NAME ENGINE: opens one. The variable NAME gets its ID.
race() {
  local -n its_id=$1
  its_id=$(cat /proc/sys/kernel/random/uuid)
  mkdir -p "$races"
  mkdir -m 700 "$races/$its_id"
  cp "$2"/dd_web* "$races/$its_id/"
  host_sql "$database" -e "INSERT INTO race (id, opens_at, closes_at, brain_kind) VALUES (0x${its_id//-/}, UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() + INTERVAL 1 DAY, 'motion 9, inputs 5, network 4')"
}
# challenge NAME look|send|choose ...: what the server answers this player. Each answer stays in a file, which the search for the cave reads too.
challenge() {
  local -n asker=$1
  # Send the engine's own kind, independently of the kind the race accepts.
  if [[ $2 == send ]]; then set -- "$@" "$brain_kind"; fi
  player "$2" "${asker[@]}" "${@:3}" | tee -a "$work/answers.txt"
}
# sees NAME TEXT: whether the player finds this in the monthly challenge.
sees() {
  local view
  view=$(challenge "$1" look)
  [[ "$view" == *"$2"* ]] || { echo "$view"; fail "$1 must see $2"; }
}
# The full minute from which on the results show. Nobody waits for it here.
minute_comes() { host_sql "$database" -e 'UPDATE attempt SET shown_at = shown_at - INTERVAL 2 MINUTE; UPDATE tries_of_a_day SET unseen_until = unseen_until - INTERVAL 2 MINUTE'; }
# enters NAME RACE BRAIN_HEX: straight into the database. No request takes the small brains of the pretend engine.
enters() {
  local -n who=$1
  host_sql "$database" <<< "INSERT INTO attempt (id, race_id, player_id, sent_at, drone, fingerprint, state, brain) SELECT 0x$(random), 0x${2//-/}, id, UTC_TIMESTAMP(), 'pip', SHA2(0x$3, 256), 'waiting', 0x$3 FROM player WHERE email = '${who[0]}'"
}
bot() { awk -v name="$1" '$1 == "bot" && $2 == name' "$work/race.txt" | cut -d ' ' -f "$2"; }
# flew NAME RACE: how this player's bot did, in the words of official-race.mjs.
flew() {
  local -n who=$1
  host_sql "$database" -e "SELECT CONCAT_WS(' ', state, outcome, hp, JSON_LENGTH(gates), IF(outcome IS NULL, NULL, IFNULL(ms, 'NULL')), IF(outcome IS NULL, NULL, IFNULL(reached, 'NULL')), SHA2(recording, 256)) FROM attempt a JOIN player p ON p.id = a.player_id WHERE p.email = '${who[0]}' AND a.race_id = 0x${2//-/} ORDER BY a.sent_at DESC, a.starts LIMIT 1"
}
# The cave may be in its own files only: in no log, answer, table, page or temporary file.
keeps_the_cave_secret() {
  local found
  found=$(grep -rlF "${marks[@]}" "$root" "$work"/*.txt | grep -vxE "$races/[0-9a-f-]{36}/cave\.json|$work/race\.txt") || true
  found+=$(docker exec --user root "$host_web" grep -rlsF "${marks[@]}" /tmp /var/tmp /dev/shm /var/log) || true
  [[ -z "$host_lite" ]] || found+=$(docker exec --user root "$host_lite" grep -rlsF "${marks[@]}" /tmp /var/tmp /dev/shm /usr/local/lsws/logs) || true
  [[ -z "$found" ]] || fail "$1: these hold the secret cave: $found"
  # Without this table, the search would find nothing for another reason.
  docker exec "$host_db" mariadb-dump --skip-extended-insert "$database" > "$work/dump.sql"
  grep -aqE '^INSERT INTO .attempt. ' "$work/dump.sql" || fail 'the copy of the database lacks the attempts'
  ! grep -aqF "${marks[@]}" "$work/dump.sql" || fail "$1: the database holds the secret cave"
  for path in "/shared/challenge/$official/cave.json" "/../shared/challenge/$official/cave.json" "/api/..%2f..%2fshared/challenge/$official/cave.json" /engine/dd_web_bg.wasm /bin/fly.mjs; do
    [[ "$(status "$path")" =~ ^40[0134]$ ]] || fail "$path answers $(status "$path")"
  done
}
official='' pretend=''
race official "$root/current/engine"
node tests/o2switch/official-race.mjs "$root/current/engine" "$races/$official" > "$work/race.txt"
brain_kind=$(sed -n 's/^kind //p' "$work/race.txt")
marks=() # what only this cave has
while read -r _ mark; do marks+=(-e "$mark"); done < <(grep '^secret ' "$work/race.txt")
[[ ${#marks[@]} == 24 && $(grep -oF "${marks[@]}" "$races/$official/cave.json" | sort -u | wc -l) == 12 ]] || fail 'the search must know the cave'
[[ "$(challenge account look) $(challenge account send "$(bot finish 3)")" == '503 challenge_closed 503 challenge_closed' ]] || fail 'the challenge must be closed'
enters account "$official" "$(bot finish 3)"
rm -f "$root/logs/job.log"
cron
[[ "$(flew account "$official")" == waiting ]] || fail 'while the challenge is closed, no bot may fly'
host_sql "$database" -e 'DELETE FROM attempt'
# The settings file is from before this line.
echo "CHALLENGE_ENABLED='1'" >> "$settings"
for pair in 'account finish' 'newcomer hover' 'patient refused'; do
  challenge "${pair% *}" send "$(bot "${pair#* }" 3)" | grep -q '"state":"waiting"}' || { tail -n 1 "$work/answers.txt"; fail "the server must take this bot: $pair"; }
done
[[ "$(challenge account send "$(bot hover 3)")" == '409 still_flying' ]] || fail 'one bot at a time'
cron
[[ ! -s "$root/logs/job.log" ]] || { cat "$root/logs/job.log"; fail 'these flights have nothing to report'; }
[[ "$(flew account "$official")" == "asks $(bot finish 4-)" ]] || fail "the host flew differently: $(flew account "$official")"
[[ "$(flew newcomer "$official")" == "asks $(bot hover 4-)" ]] || fail "the host flew differently: $(flew newcomer "$official")"
[[ "$(flew patient "$official")" == could_not_fly ]] || fail "the engine must refuse this: $(flew patient "$official")"
for name in account newcomer patient; do sees "$name" '"state":"waiting"}'; done
sees patient '"triesLeft":4'
if player export "${account[@]}" | grep '"outcome"'; then fail 'no result may show before its minute'; fi
minute_comes
sees account '"state":"asks","outcome":"finished"'
sees newcomer '"state":"asks","outcome":"'
sees patient '"state":"could_not_fly"}'
sees patient '"triesLeft":5'
challenge account choose new > /dev/null
sees account '"saved":{"id":"'
challenge newcomer choose saved > /dev/null
sees newcomer '"state":"not_saved"'
sees newcomer '"saved":null'
[[ "$(challenge newcomer choose new)" == '409 nothing_to_choose' ]] || fail 'an answer must be final'
player export "${account[@]}" > "$work/export.txt"
grep -q '"outcome":"finished"' "$work/export.txt" || fail 'the player must see the result'
keeps_the_cave_secret 'after three flights'
done_with 'three players send a bot, which flies as in Node here, and the cave stays secret'

# The same cave with a pretend engine, because the real one has no brain that breaks it. See backend/tests/engine.
race pretend backend/tests/engine
cp "$races/$official/cave.json" "$races/$pretend/"
hex() { printf '%s\0%s' "$1" "$(random)" | od -An -v -tx1 | tr -d ' \n'; }
enters account "$pretend" "$(hex throw)"
enters newcomer "$pretend" "$(hex kill)"
enters patient "$pretend" "$(hex finish)"
for _ in {1..5}; do cron; done
[[ "$(flew account "$pretend") $(flew newcomer "$pretend")" == 'crashed crashed' ]] || fail 'three crashes must end a try'
[[ "$(flew patient "$pretend")" == 'asks finished 90 2 '* ]] || fail "a crash must hold up nobody: $(flew patient "$pretend")"
[[ $(grep -c ' broke off 3 times, so this try is used up.$' "$root/logs/job.log") == 2 ]] || { cat "$root/logs/job.log"; fail 'the log must name both'; }
must server check
said ' Ready.'
keeps_the_cave_secret 'after the crashes'
chmod 755 "$races/$pretend"
enters account "$pretend" "$(hex finish)"
cron
tail -n 1 "$root/logs/job.log" | grep -qF "No bot can fly in the race $pretend, so its entries wait. Its folder in shared/challenge is missing, or others may open it." || { cat "$root/logs/job.log"; fail 'the log must name the folder'; }
[[ "$(flew account "$pretend")" == waiting ]] || fail 'a fault of the host must cost no try'
host_sql "$database" -e "DELETE FROM race WHERE id = 0x${pretend//-/}"
rm "$root/logs/job.log"
fill_in "$settings" CHALLENGE_ENABLED 0
done_with 'a crash, a job that is stopped in the air and an open folder'

# The game never waits for the server.
unwell() {
  local seconds=$SECONDS answer
  same_game "$1"
  ((SECONDS - seconds < 5)) || fail "$1: the game was slow"
  # A request must end soon too, or it would hold one of the host's processes. PHP can know the old files for a moment.
  for _ in {1..10}; do
    answer=$(get --output /dev/null --write-out '%{http_code}' --max-time 8 "$(host_base)/api/health" || true)
    [[ "$answer" != "$2" ]] || return 0
    sleep 1
  done
  fail "$1: /api/health answers $answer"
}
docker pause "$host_db" > /dev/null
unwell 'the database hangs' 503
docker unpause "$host_db" > /dev/null
healthy 'after the database hung'
docker exec "$host_db" mv /run/mysqld/mysqld.sock /run/mysqld/away.sock
unwell 'the database is away' 503
docker exec "$host_db" mv /run/mysqld/away.sock /run/mysqld/mysqld.sock
healthy 'after the database was away'
mv "$root/current/vendor" "$root/current/gone"
unwell 'the server is broken' 500
mv "$root/current/gone" "$root/current/vendor"
healthy 'after the server was broken'
done_with 'the game loads while the server or its database is away'

host_forces 'php_admin_value display_errors stderr'
unwell 'the host shows errors as stderr' 500
host_forces 'php_admin_value display_errors On'
refuses 'The server part failed while answering its first request' retry
grep -q 'The host forces display_errors on' "$(details)" || fail 'the details must name the setting'
host_forces
[[ "$(online)" == "$newest" ]] || fail 'the earlier release must stay online'
healthy 'the host shows no errors anymore'

# The owner copies the settings of production by mistake.
other=site_dd_production
add_database "$other" "$password"
host_sql "$other" -e "CREATE TABLE site (name VARCHAR(100) PRIMARY KEY) SELECT 'darwins-drones-production' AS name"
fill_in "$settings" DATABASE_NAME "$other"
fill_in "$settings" DATABASE_USER "$other"
unwell 'the wrong database' 503
refuses 'The database belongs to darwins-drones-production, but this is darwins-drones-preprod.' server check
paste_in PROBLEM
said 'NOT READY. The database belongs to darwins-drones-production'
refuses 'The server part failed while changing the database' retry
[[ "$(online)" == "$newest" && "$(host_sql -e "SHOW TABLES FROM $other")" == site ]] || fail 'the other site must not notice'
fill_in "$settings" DATABASE_NAME "$database"
fill_in "$settings" DATABASE_USER "$database"
healthy 'the right database again'
comes_back 'the right database again'
done_with 'no other database, and no host that shows errors'

# The way back, and on again.
must server off
said 'The server is off.'
must retry
alone 'the way back'
same_game 'the way back'
paste_in GOOD # As on production, which has no server.
sed -i 's/"status": "success"/"status": "failed"/' "$state"
before=$(online)
paste_in PROBLEM "$with_a_full_disk"
said '"status": "failed"'
[[ "$(online)" == "$before" ]] || fail 'the game must stay online without the server too'
must server on
must retry
healthy 'on again'
comes_back 'on again'
done_with 'the way back to the game alone, and on again'

# LiteSpeed starts PHP in its own way. The controller asks it too, so a release and a rollback have to work there.
newest=$(online)
older=
for console in "$root"/releases/*/bin/console; do
  id=$(basename "${console%/bin/console}")
  [[ "$id" == "$newest" ]] || older=$id
done
answers > "$work/apache.txt"
start_litespeed "$root"
grep -qi '^server: LiteSpeed' <(get --head "$(host_base)/") || fail 'this is not LiteSpeed'
answers | diff "$work/apache.txt" - || fail 'LiteSpeed answers differently'
healthy LiteSpeed
comes_back LiteSpeed
forgets patient
leaves patient
for release in "${older:?No other release with the server is left}" "$newest"; do
  must rollback "$release"
  healthy 'another release on LiteSpeed'
  comes_back 'another release on LiteSpeed'
done
fill_in "$settings" CHALLENGE_ENABLED 1
challenge newcomer send "$(bot finish 3)" > /dev/null
cron
[[ "$(flew newcomer "$official")" == "asks $(bot finish 4-)" ]] || fail "a bot must fly here too: $(flew newcomer "$official")"
sees newcomer '"state":"waiting"}'
minute_comes
challenge newcomer choose new > /dev/null
sees newcomer '"state":"saved","outcome":"finished"'
keeps_the_cave_secret LiteSpeed
fill_in "$settings" CHALLENGE_ENABLED 0
# The owner deletes a player while accounts are closed, with the two blocks from docs/opening-accounts.md, word for word.
owners_block() { awk -v title="$1" '$0 == title { found = 1 } found && /^ *```$/ && inside { exit } inside { sub(/^   /, ""); print } found && /^ *```bash$/ { inside = 1 }' docs/opening-accounts.md; }
fill_in "$settings" ACCOUNTS_ENABLED 0
{
  owners_block '## Prepare preprod'
  owners_block "## Answer someone who can't do it alone"
  echo "${newcomer[0]}"
  asks 'To keep it, press Enter' # What comes before the question doesn't count.
  echo "delete ${newcomer[0]}"
} | on_host bash > "$work/said.txt" 2>&1 || { cat "$work/said.txt"; fail 'the owner must be able to delete a player'; }
said '"waitingEmails": []'
said 'The account is deleted'
[[ $(host_sql "$database" -e "SELECT COUNT(*) FROM player WHERE email = '${newcomer[0]}'") == 0 ]] || fail 'the player must be gone'
: > "$work/said.txt" # It showed the owner the address.
docker pause "$host_db" > /dev/null
[[ "$(status /)" == 200 && "$(status /api/health)" == 503 ]] || fail 'LiteSpeed must serve the game while the database hangs'
docker unpause "$host_db" > /dev/null
done_with 'the same on LiteSpeed'

if grep -rlF -e "$password" -e "$secret" -e "$mail_password" "${addresses[@]}" "$root/logs" "$work/said.txt"; then fail 'a log on the host holds a setting or a player'; fi
echo 'The server passed on hosts with Apache and LiteSpeed.'
