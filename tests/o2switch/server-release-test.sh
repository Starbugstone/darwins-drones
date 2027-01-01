#!/usr/bin/env bash
# Publishes the server beside the game with the real publisher, and gives the result to hosts that
# still run older copies of the scripts. Nothing leaves this computer.
# Usage: server-release-test.sh SERVER_TAR     (from scripts/build-server.sh)
# Needs Git, PHP and the two artifacts below from origin.
set -euo pipefail
cd "$(dirname "$0")/../.."
fail() { echo "FAIL: $*" >&2; exit 1; }
archive=$(realpath "${1:?Usage: server-release-test.sh SERVER_TAR}")
hash_of() { sha256sum < "$1" | cut -d ' ' -f 1; }
work=$(mktemp -d "$HOME/darwins-drones-server-XXXXXX") # The installer wants a home below /home.
trap '[[ -z "${web_server:-}" ]] || kill "$web_server"; chmod -R u+rwX "$work"; rm -rf -- "$work"' EXIT
export GIT_AUTHOR_NAME='Server Test' GIT_AUTHOR_EMAIL=test@localhost GIT_COMMITTER_NAME='Server Test' GIT_COMMITTER_EMAIL=test@localhost

# The two versions of the scripts that a host has ever installed.
old=(4e344f077fed4daf57d5cf254b0ccfdf857af5d4 cddbbafeb43cd215f75423e26d9fb43afdddf93e)
# In a repository of its own, because a shallow fetch would cut the history of this one.
git init -q --bare "$work/old.git"
git -C "$work/old.git" fetch --quiet --no-tags --depth=1 "$(git remote get-url origin)" "${old[@]}"
export GIT_ALLOW_PROTOCOL=file

seed="$work/seed" origin="$work/origin.git"
mkdir -p "$seed"
git ls-files -coz --exclude-standard -- site scripts | while IFS= read -r -d '' file; do [[ ! -e "$file" ]] || printf '%s\0' "$file"; done \
  | tar --null -T - -cf - | tar -xf - -C "$seed"
git init -q --bare "$origin"
echo "$work/old.git/objects" > "$origin/objects/info/alternates"
git -C "$seed" init -q --initial-branch=develop
git -C "$seed" remote add origin "$origin"
commit() {
  git -C "$seed" add -A
  git -C "$seed" -c commit.gpgsign=false commit -qm "$1" --allow-empty
  git -C "$seed" push -q origin HEAD:develop HEAD:main
  git -C "$seed" rev-parse HEAD
}
deployed() { git -C "$origin" rev-parse --verify -q "refs/heads/deploy-preprod${1:-}" || true; }
publish() { bash "$seed/scripts/publish-artifact.sh" develop "$1" "$web" "$(hash_of "$web")" "${2:-$(deployed)}" "${@:3}" 2>&1; }
says() { [[ "$2" == *"$1"* ]] || fail "expected '$1', got: $2"; }
game() {
  rm -rf "$work/dist" && mkdir -p "$work/dist/assets"
  echo "<html>$1" > "$work/dist/index.html"; echo "$1" > "$work/dist/assets/index-game.js"
  bash scripts/package-preprod.sh "$work/dist" > "$work/web.tar"
}
web="$work/web.tar"

# Off: the artifact is what it would be without any of this, even if an archive is there.
game one
rm "$seed/scripts/server-release.txt"
publish "$(commit 'Before the switch')" none > /dev/null
without=$(git -C "$origin" ls-tree deploy-preprod public installer)
git -C "$origin" update-ref -d refs/heads/deploy-preprod
echo off > "$seed/scripts/server-release.txt"
sha=$(commit 'The switch is there, and off')
publish "$sha" none "$archive" "$(hash_of "$archive")" > /dev/null
[[ "$(git -C "$origin" ls-tree deploy-preprod)" == "$without"$'\n'"$(git -C "$origin" ls-tree deploy-preprod source.json)" ]] || fail 'with the switch off, the artifact must not change'
static=$(deployed ':public') installer=$(deployed ':installer')

# On: the archive that the build job tested travels in server/, and nothing else changes.
echo on > "$seed/scripts/server-release.txt"
sha=$(commit 'On')
says 'requires server.tar' "$(publish "$sha" || true)"
says 'requires the SHA-256 of server.tar' "$(publish "$sha" '' "$archive" || true)"
says 'server.tar is not the archive' "$(publish "$sha" '' "$archive" "$(hash_of "$web")" || true)"
added() { git -C "$origin" rev-list --objects "$2" "^$1" | cut -d ' ' -f 1 | git -C "$origin" pack-objects --quiet --stdout | wc -c; }
before=$(deployed)
publish "$sha" '' "$archive" "$(hash_of "$archive")" > /dev/null
[[ "$(deployed ':public') $(deployed ':installer')" == "$static $installer" ]] || fail 'the server must not change the game'
mkdir "$work/unpacked" "$work/received"
tar -xf "$archive" -C "$work/unpacked"
git -C "$origin" archive deploy-preprod:server | tar -xf - -C "$work/received"
diff -r "$work/unpacked" "$work/received" || fail 'the host must get every file of the archive'
echo "The first artifact with the server adds $(added "$before" deploy-preprod) bytes to the branch."
server=$(deployed ':server')

# What the host received has to start by itself, although it lacks the development packages. A
# database isn't needed for this. The tests in backend/ cover the rest.
release="$work/site/releases/one"
mkdir -p "$work/site/shared"
mkdir "$work/site/releases"
cp -R "$work/received" "$release"
sed "s/change-me/$(head -c 32 /dev/urandom | sha256sum | cut -c 1-48)/; s/^ACCOUNTS_ENABLED=0/ACCOUNTS_ENABLED=1/; s/^SITE_URL=/SITE_URL=http:\/\/localhost/" backend/.env.example > "$release/.env.local"
(cd "$release" && php bin/console cache:clear --quiet) || fail 'the server on the deploy branch must be able to prepare its cache'
port=$(php -r 'echo parse_url("tcp://".stream_socket_get_name(stream_socket_server("tcp://127.0.0.1:0"), false), PHP_URL_PORT);')
php -S "127.0.0.1:$port" -t "$release/public" "$release/public/index.php" > "$work/web.log" 2>&1 & web_server=$!
answer=$(curl --silent --retry 20 --retry-delay 1 --retry-connrefused "http://127.0.0.1:$port/api/session")
kill "$web_server"; web_server=
[[ "$answer" == '{"user":null,"csrfToken":"'* ]] || fail "the server on the deploy branch answered: $answer $(cat "$release/var/error.log")"

# The next night. Only a change that a host can see is worth a release.
sha=$(commit 'Only documents')
says 'leaves the published game unchanged' "$(publish "$sha" '' "$archive" "$(hash_of "$archive")")"
[[ "$(deployed ':server')" == "$server" ]] || fail 'an unchanged server must not be published again'
repack() { tar --format=ustar --sort=name --owner=0 --group=0 --numeric-owner --mtime=@0 -cf "$work/$1.tar" -C "$work/unpacked" .; }
echo '// A change' >> "$work/unpacked/src/Kernel.php"
repack changed
before=$(deployed)
publish "$sha" '' "$work/changed.tar" "$(hash_of "$work/changed.tar")" > /dev/null
[[ "$(deployed ':public')" == "$static" && "$(deployed ':server')" != "$server" ]] || fail 'a change in the server alone must lead to a new release'
[[ "$(deployed ':server/vendor')" == "$(git -C "$origin" rev-parse "$server:vendor")" ]] || fail 'the packages have not changed'
echo "A night with one changed file of the server adds $(added "$before" deploy-preprod) bytes."

for fault in link settings hidden package tests developer secret url unnamed elsewhere missing engine digest cave executable; do
  bad="$work/unpacked" undo=
  case "$fault" in
    link) ln -s /etc/passwd "$bad/src/link"; undo="$bad/src/link" reason='Unexpected entry' ;;
    settings) touch "$bad/.env.local"; undo="$bad/.env.local" reason='Unexpected name' ;;
    hidden) touch "$bad/vendor/.gitattributes"; undo="$bad/vendor/.gitattributes" reason='Unexpected name' ;;
    package) mkdir "$bad/vendor/phpunit"; undo="$bad/vendor/phpunit" reason='development package' ;;
    tests) mkdir "$bad/tests"; undo="$bad/tests" reason='Unexpected name' ;;
    developer) touch "$bad/bin/local"; undo="$bad/bin/local" reason='Unexpected name' ;;
    secret) cp "$bad/.env" "$work/env"; echo 'DATABASE_PASSWORD=marmalade' >> "$bad/.env"; reason=$'value in .env in server.tar:\nDATABASE_PASSWORD' ;;
    url) echo 'DATABASE_URL=mysql://u:marmalade@localhost/d' >> "$bad/.env"; reason=$'value in .env in server.tar:\nDATABASE_URL' ;;
    unnamed) echo 'marmalade' >> "$bad/.env"; reason='a line without a name' ;;
    elsewhere) touch "$bad/config/settings.env"; undo="$bad/config/settings.env" reason='settings file' ;;
    missing) mv "$bad/public/index.php" "$work/index.php"; reason='public/index.php is missing' ;;
    engine) mv "$bad/engine/dd_web_bg.wasm" "$work/engine"; reason='engine/dd_web_bg.wasm is missing' ;;
    digest) mv "$bad/engine/practice.txt" "$work/practice.txt"; : > "$bad/engine/practice.txt"; reason='engine/practice.txt has no digest' ;;
    cave) touch "$bad/engine/cave.json"; undo="$bad/engine/cave.json" reason='Unexpected name' ;; # It belongs to one race, on the host.
    executable) chmod +x "$bad/bin/console"; reason='Unexpected entry' ;;
  esac
  repack bad
  said=$(publish "$sha" '' "$work/bad.tar" "$(hash_of "$work/bad.tar")" || true)
  says "$reason" "$said"
  [[ "$said" != *marmalade* ]] || fail 'a refusal must not repeat a value'
  case "$fault" in
    secret|url|unnamed) cp "$work/env" "$bad/.env" ;;
    missing) mv "$work/index.php" "$bad/public/index.php" ;;
    engine) mv "$work/engine" "$bad/engine/dd_web_bg.wasm" ;;
    digest) mv "$work/practice.txt" "$bad/engine/practice.txt" ;;
    executable) chmod -x "$bad/bin/console" ;;
    *) rm -r "$undo" ;;
  esac
done
repack restored
cmp "$work/restored.tar" "$work/changed.tar" || fail 'a fault stayed in the next archive'

# A migration that preprod may have run stays as it is. A new one may come, and leave again with a revert.
first="$work/unpacked/migrations/Version20261231100000.php" new="$work/unpacked/migrations/Version20270101000000.php"
migrations() { repack migrations; publish "$sha" '' "$work/migrations.tar" "$(hash_of "$work/migrations.tar")" || true; }
cp "$first" "$work/first.php"; echo '// Another column' >> "$first"
says 'add a new migration instead' "$(migrations)"
cp "$work/first.php" "$first"; echo '<?php // One' > "$new"
says 'Published' "$(migrations)"
rm "$new"
says 'Published' "$(migrations)"
echo '<?php // Two' > "$new"
says 'server/migrations/Version20270101000000.php' "$(migrations)"
rm "$new"
# One that can never work would stop every later one, so it has to go.
echo '<?php // It fails' > "$new"
says 'under a new name' "$(migrations)"
mv "$new" "${new/000000/000001}"
says 'Published' "$(migrations)"
rm "${new/000000/000001}"
echo '// Another column' >> "$first"
says 'server/migrations/Version20261231100000.php' "$(migrations)"
cp "$work/first.php" "$first"

echo maybe > "$seed/scripts/server-release.txt"
says 'must say on or off' "$(publish "$(commit 'A typing mistake')" '' "$archive" "$(hash_of "$archive")" || true)"
bash "$seed/scripts/publish-artifact.sh" main "$(git -C "$seed" rev-parse HEAD)" > /dev/null
[[ "$(git -C "$origin" ls-tree --name-only deploy-production | tr '\n' ' ')" == 'installer public source.json ' ]] || fail 'production must never get the server'
echo off > "$seed/scripts/server-release.txt"
publish "$(commit 'Off again')" > /dev/null
[[ -z "$(git -C "$origin" ls-tree deploy-preprod server)" && "$(deployed ':public')" == "$static" ]] || fail 'switching off must publish the game alone'

# A host never updates its scripts by itself. Whatever version it has, nothing of the server may show.
php=$(command -v php)
for artifact in "${old[@]}"; do
  home="$work/host-${artifact:0:8}"
  root="$home/apps/darwins-drones-preprod" checkout="$home/repositories/darwins-drones-preprod" branch="refs/heads/host-${artifact:0:8}"
  count=0
  ship() { # INSTALLER_TREE [SERVER_TREE]
    local record tree parent=()
    count=$((count + 1))
    source=$(printf '%040x' "$count")
    game "$count"
    public=$(GIT_INDEX_FILE="$work/index-$count" sh -c 'git --git-dir="$1" --work-tree="$2" add -A -f . && git --git-dir="$1" write-tree' _ "$origin" "$work/dist")
    rm "$work/index-$count"
    record=$(printf '{"branch":"develop","commit":"%s"}\n' "$source" | git -C "$origin" hash-object -w --stdin)
    tree=$({ printf '040000 tree %s\tinstaller\n040000 tree %s\tpublic\n' "$1" "$public"; [[ -z "${2:-}" ]] || printf '040000 tree %s\tserver\n' "$2"; printf '100644 blob %s\tsource.json\n' "$record"; } | git -C "$origin" mktree)
    ! deployed >/dev/null || [[ -z "$(git -C "$origin" for-each-ref "$branch")" ]] || parent=(-p "$branch")
    git -C "$origin" update-ref "$branch" "$(git -C "$origin" commit-tree "$tree" "${parent[@]}" -m "Artifact $count")"
    [[ ! -d "$checkout" ]] || git -C "$origin" update-ref refs/heads/deploy-preprod "$branch"
  }
  control() { php tests/o2switch/installed-command.php "$root/control/config.json" "$@" > "$work/control.log" 2>&1 || { cat "$work/control.log"; fail "$* failed"; }; }
  only_the_game() {
    local id copy
    id=$(basename "$(readlink "$root/current")")
    [[ "$id" == "$source"-* ]] || fail "$1: the release is $id"
    [[ "$(ls -A "$root/current/")" == $'deployment.json\npublic' ]] || fail "$1: the release holds more than the game"
    copy=$(mktemp -d "$work/copy-XXXXXX")
    cp -R "$root/current/public/." "$copy"
    [[ "$(cat "$copy/release.txt")" == "$id" ]] && rm "$copy/release.txt"
    diff -r "$work/dist" "$copy" || fail "$1: the site differs from the artifact"
    [[ -z "$(ls -A "$root/builds")" ]] || fail "$1: work is left behind"
    echo "Host with scripts from ${artifact:0:8}: $1."
  }
  before=$(git -C "$work/old.git" rev-parse "$artifact:installer")
  ship "$before"
  git -C "$origin" update-ref refs/heads/deploy-preprod "$branch"
  git clone -q --no-local --no-tags --single-branch --branch deploy-preprod "$origin" "$checkout"
  HOME="$home" bash "$checkout/installer/install.sh" preprod "$php" > "$work/install.log"
  for script in controller.php deploy.php build.sh run.sh; do git -C "$origin" cat-file blob "$before:$script" | cmp - "$root/control/$script" || fail "not the old $script"; done
  control enable
  control poll; only_the_game 'the game as before'
  ship "$installer"; control poll; only_the_game 'the game, with changed scripts beside it'
  kept=$(basename "$(readlink "$root/current")") kept_source=$source
  cp -R "$work/dist" "$work/kept"
  ship "$installer" "$server"; control poll; only_the_game 'a server beside the game stays out'
  ship "$installer"; control poll; only_the_game 'the game alone again'
  control rollback "$kept"
  rm -rf "$work/dist"; mv "$work/kept" "$work/dist"
  source=$kept_source only_the_game 'a rollback'
  # The owner updates the scripts, as docs/deployment.md says.
  cp "$root/control/config.json" "$work/config.json"
  git -C "$checkout" pull -q --ff-only
  HOME="$home" bash "$checkout/installer/install.sh" preprod "$php" > "$work/install.log"
  cmp "$work/config.json" "$root/control/config.json" || fail 'the update changed the settings of the scripts'
  cmp scripts/o2switch/deploy.php "$root/control/deploy.php" || fail 'the update did not install the new scripts'
  control enable
  ship "$installer"; control poll; only_the_game 'updated scripts, the game as before'
  ship "$installer" "$server"; control poll; only_the_game 'updated scripts with their switch off, a server stays out'
done
echo 'Publishing the server and older hosts passed.'
