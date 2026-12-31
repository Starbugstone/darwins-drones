#!/usr/bin/env bash
# The server from CI to a visitor, on a host that exists only for this test: the real publisher, installer
# and controller, then Apache with PHP, and MariaDB, and at the end LiteSpeed. The first part follows the owner's list in
# docs/deployment.md, step by step. The rest is what can go wrong afterwards.
# Both switches are on here only. Nothing leaves this computer.
# Usage: server-site-test.sh SERVER_TAR     (from scripts/build-server.sh)
# Needs Git, PHP and Docker. It reads preprod's present artifact and an old commit from origin.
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

# What exists outside this commit: the server that preprod has now, and the settings file that the owner
# filled in on 31 December 2026. Both must go on working. In a repository of its own, because a shallow
# fetch would cut the history of this one.
real="$work/real.git"
git init -q --bare "$real"
git -C "$real" remote add origin "$(git remote get-url origin)"
filled_in=0631cf34ef4ce2bd71309c00bd28ac0a668dafd7
git -C "$real" fetch -q --no-tags --depth=1 --filter=blob:none origin "$filled_in"
git -C "$real" show "$filled_in:backend/.env.example" > "$work/env.example"
git -C "$real" fetch -q --no-tags --depth=1 --no-filter origin refs/heads/deploy-preprod
preprod_server=$(git -C "$real" rev-parse --verify --quiet FETCH_HEAD:server || true)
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
control() { on_host php tests/o2switch/site-command.php "$root/control/config.json" "$(host_base)" "$@" > "$work/said.txt" 2>&1; }
said() { tr -s '[:space:]' ' ' < "$work/said.txt" | grep -qF -- "$1" || { cat "$work/said.txt"; fail "expected it to say: $1"; }; }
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
comes_back() { player sign-in "${account[@]}" > /dev/null || fail "$1: the player can't sign in"; }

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
on_host bash "$checkout/installer/install.sh" preprod /usr/local/bin/php > /dev/null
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
  echo "Preprod has no server yet, so this commit's own is also the first one."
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
fill_in "$settings" MAIL_HOST mail.example.test
fill_in "$settings" MAIL_PASSWORD "$(random)"
read -r -a account < <(player sign-up)
[[ ${#account[@]} == 2 ]] || fail 'nobody could sign up'
ship 'The next night' "$archive"
must poll
healthy 'the next release'
comes_back 'the next release'
second=$(online)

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
comes_back 'after a failed change'
rm "$work/server/migrations/Version20991231000000.php"
migration 20991231000001 'CREATE TABLE IF NOT EXISTS later (id INT PRIMARY KEY)' 'ALTER TABLE player ADD COLUMN IF NOT EXISTS later INT DEFAULT NULL'
ship 'Corrected under a new name' "$work/changed.tar"
must poll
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

# The game never waits for the server.
must retry
newest=$(online)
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
for release in "${older:?No other release with the server is left}" "$newest"; do
  must rollback "$release"
  healthy 'another release on LiteSpeed'
  comes_back 'another release on LiteSpeed'
done
docker pause "$host_db" > /dev/null
[[ "$(status /)" == 200 && "$(status /api/health)" == 503 ]] || fail 'LiteSpeed must serve the game while the database hangs'
docker unpause "$host_db" > /dev/null
done_with 'the same on LiteSpeed'

if grep -rlF -e "$password" -e "$secret" -e "${account[0]}" "$root/logs" "$work/said.txt"; then fail 'a log on the host holds a setting or a player'; fi
echo 'The server passed on hosts with Apache and LiteSpeed.'
