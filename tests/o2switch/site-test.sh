#!/usr/bin/env bash
# Follows a release from CI to the browser in a disposable home: publishes the artifact, clones
# and installs it as docs/deployment.md says, deploys with the real controller, serves the
# document root with Apache, then rolls back.
# If this commit's scripts/server-release.txt says "on", preprod's new release has the server in it.
# server-site-test.sh has the rest of what the server needs. This shows that the game and its saves don't notice.
# Needs Git, PHP and Docker. Preprod also needs PLAYWRIGHT_ROOT. See docs/deployment.md.
set -euo pipefail
cd "$(dirname "$0")/../.."
fail() { echo "FAIL: $*" >&2; exit 1; }

target=${1:?Usage: site-test.sh production | preprod GAME_DIRECTORY [SERVER_TAR]}
server=()
case "$target" in
  preprod)
    branch=develop other=main other_target=production host=preprod.darwins-drones.starbugstone.com
    game=$(realpath "${2:?Build preprod first (see docs/deployment.md)}")
    archive="$game/web.tar"
    : "${PLAYWRIGHT_ROOT:?Install Playwright first (see docs/deployment.md)}"
    if [[ "$(cat scripts/server-release.txt)" == on ]]; then
      server=("$(realpath "${3:?With the server on, preprod also needs SERVER_TAR, from scripts/build-server.sh}")")
      server+=("$(sha256sum < "${server[0]}" | cut -d ' ' -f 1)")
    fi
    ;;
  production) branch=main other=develop other_target=preprod host=darwins-drones.starbugstone.com ;;
  *) fail 'choose preprod or production' ;;
esac
work=$(mktemp -d "$HOME/darwins-drones-site-XXXXXX")
root="$work/apps/darwins-drones-$target"
checkout="$work/repositories/darwins-drones-$target"
seed="$work/seed"
origin="$work/origin.git"
site=
# shellcheck source=tests/o2switch/server-host.sh
. tests/o2switch/server-host.sh
cleanup() {
  stop_host
  if [[ -n "$site" ]]; then docker rm -f "$site" >/dev/null 2>&1 || true; fi
  chmod -R u+rwX "$work" 2>/dev/null || true
  rm -rf -- "$work"
}
trap cleanup EXIT
php_bin=$(command -v php)
export GIT_AUTHOR_NAME='Site Test' GIT_AUTHOR_EMAIL=test@localhost GIT_COMMITTER_NAME='Site Test' GIT_COMMITTER_EMAIL=test@localhost

# Only local Git transports. Production must work even with no arcade/ at all.
export GIT_ALLOW_PROTOCOL=file
mkdir -p "$seed"
inputs=(site scripts/o2switch scripts/publish-artifact.sh scripts/check-web-archive.sh scripts/check-server-archive.sh scripts/server-release.txt)
git ls-files -coz --exclude-standard -- "${inputs[@]}" | while IFS= read -r -d '' file; do [[ ! -e "$file" && ! -L "$file" ]] || printf '%s\0' "$file"; done \
  | tar --null -T - -cf - | tar -xf - -C "$seed"
git init -q --bare "$origin"
git -C "$seed" init -q --initial-branch="$branch"
git -C "$seed" remote add origin "$origin"
commit() {
  git -C "$seed" add -A
  git -C "$seed" -c commit.gpgsign=false commit -qm "$1"
  git -C "$seed" push -q origin "HEAD:$branch" "HEAD:$other"
  git -C "$seed" rev-parse HEAD
}
publish() { bash "$seed/scripts/publish-artifact.sh" "$@"; }

# Put a preprod artifact on its branch without the publisher: the earlier games, a game that the
# publisher has nothing to do for, and a mislabelled one for the cross-target refusal at the end.
artifact="$work/artifact"
place_artifact() {
  local source=$1 public=$2
  if [[ ! -d "$artifact" ]]; then
    git init -q "$artifact"
    cp -R "$seed/scripts/o2switch" "$artifact/installer"
  fi
  rm -rf -- "$artifact/public"
  cp -R "$public" "$artifact/public"
  printf '{"branch":"develop","commit":"%s"}\n' "$source" > "$artifact/source.json"
  git -C "$artifact" add -A -f public installer source.json
  git -C "$artifact" -c commit.gpgsign=false commit -qm "Artifact of develop at $source"
  git -C "$artifact" push -q "$origin" HEAD:refs/heads/deploy-preprod
}
source_of() { sed -nE 's/^\{"branch":"develop","commit":"([a-f0-9]{40})"\}$/\1/p' "$game/$1/source.json"; }
sha=$(commit 'Disposable test source')
holding=6b2b89199b829b3144c28e879047d65d70617e69
if [[ "$target" == preprod ]]; then
  built=$(sha256sum < "$archive" | cut -d ' ' -f 1)
  # What a visitor must receive, from the build that wasn't packaged.
  mkdir "$work/expected"
  cp -R "$game/second-build/frontend/dist" "$work/expected/public"
  cp site/.htaccess "$work/expected/public/"
  chmod -R u=rwX,go=rX "$work/expected/public"
  # The Git tree that the publisher should make of a folder in there.
  tree_of() {(
    export GIT_INDEX_FILE="$work/expected/index-$1"
    git -C "$seed" --work-tree="$work/expected" add -f "$1"
    git -C "$seed" write-tree --prefix="$1/"
  )}
  payload=$(tree_of public)
  if ((${#server[@]})); then
    mkdir "$work/expected/server"
    tar -xf "${server[0]}" -C "$work/expected/server"
    # An official flight has to be the same as in the browser, so the server must fly with the game's own engine. The page
    # holds that as text.
    grep -ohE 'application/wasm;base64,[A-Za-z0-9+/=]+' "$work/expected/public/assets/"*.js | sort -u | cut -d , -f 2 | base64 -d \
      | cmp - "$work/expected/server/engine/dd_web_bg.wasm" || fail "the server's engine isn't the game's"
    server_tree=$(tree_of server)
    # Both parts bring an .htaccess, and the release takes the server's.
    cp "$work/expected/server/public/"{.htaccess,index.php} "$work/expected/public/"
  fi
  initial=$(source_of first)
  place_artifact "$initial" "$game/first/public"
  previous=$(git -C "$artifact" rev-parse HEAD:public)
else
  initial=$sha
  previous=$holding
  payload=$holding
  publish "$branch" "$sha"
fi
if git -C "$origin" rev-parse -q --verify "refs/heads/deploy-$other_target" >/dev/null; then fail "publishing $branch must not touch $other_target"; fi
if publish feature "$sha" >/dev/null 2>&1; then fail 'only develop and main may be published'; fi

git -C "$seed" remote set-url origin "$work/unreachable.git"
if publish "$branch" "$sha" "${archive:-}" "${built:-}" "$sha" >/dev/null 2>&1; then fail 'an unreachable origin must fail CI, not pass as nothing to publish'; fi
git -C "$seed" remote set-url origin "$origin"

# The documented installation, next to the holding page that is already on the host.
mkdir -p "$root/holding/public"
printf 'holding\n' > "$root/holding/public/index.html"
git clone -q --no-local --no-tags --single-branch --branch "deploy-$target" "$origin" "$checkout"
HOME="$work" bash "$checkout/installer/install.sh" "$target" "$php_bin"

# Check each complete artifact tree and its only possible parent. No source history,
# private manifest, host-generated marker or unlisted installer file may travel with it.
installer=$(git -C "$seed" rev-parse "$sha:scripts/o2switch")
[[ "$(git -C "$seed" ls-tree -r --name-only "$installer")" == "$(printf '%s\n' build-server.sh build.sh controller.php deploy.php install.sh run.sh target.php)" ]] || fail 'unexpected installer inventory'
check_received() {
  local ref=$1 source=$2 payload=$3 parent=${4:-} server_tree=${5:-} record expected
  record=$(printf '{"branch":"%s","commit":"%s"}\n' "$branch" "$source" | git hash-object --stdin)
  expected=$(
    printf '040000 tree %s\tinstaller\n040000 tree %s\tpublic\n' "$installer" "$payload"
    [[ -z "$server_tree" ]] || printf '040000 tree %s\tserver\n' "$server_tree"
    printf '100644 blob %s\tsource.json\n' "$record"
  )
  [[ "$(git -C "$checkout" ls-tree "$ref")" == "$expected" ]] || fail "unexpected $target artifact tree"
  [[ "$(git -C "$checkout" show -s --format=%P "$ref")" == "$parent" ]] || fail "unexpected $target history"
}
check_received HEAD "$initial" "$previous"

cat > "$work/httpd.conf" <<CONF
ServerRoot /usr/local/apache2
ServerName localhost
Listen 80
LoadModule mpm_event_module modules/mod_mpm_event.so
LoadModule unixd_module modules/mod_unixd.so
LoadModule authz_core_module modules/mod_authz_core.so
LoadModule dir_module modules/mod_dir.so
LoadModule mime_module modules/mod_mime.so
LoadModule rewrite_module modules/mod_rewrite.so
LoadModule headers_module modules/mod_headers.so
User www-data
Group www-data
TypesConfig conf/mime.types
ErrorLog /proc/self/fd/2
DocumentRoot $root/current/public
<Directory $root>
  AllowOverride All
  Require all granted
</Directory>
CONF
if ((${#server[@]})); then
  start_host "$root"
  use_php_of_host
  base=$(host_base)
else
  site=$(docker run --rm -d -p 127.0.0.1::80 \
    -v "$root:$root:ro" -v "$work/httpd.conf:/usr/local/apache2/conf/httpd.conf:ro" httpd:2.4)
  base="http://$(docker port "$site" 80/tcp)"
fi
for _ in {1..30}; do
  curl --silent --output /dev/null "$base/" && break
  sleep 1
done
curl --silent "$base/" | grep -q 'Awaiting first deployment' || fail 'a fresh installation must serve the bootstrap page'

control() { php tests/o2switch/site-command.php "$root/control/config.json" "$base" "$@"; }
must() { control "$@" || { tail -n 40 "$root"/logs/*.log; fail "$1 failed"; }; }
current() { basename "$(readlink "$root/current")"; }
public="$root/current/public"
status() { curl --silent --output /dev/null --write-out '%{http_code}' "$base$1"; }
header() { curl --silent --head "$base$1" | tr -d '\r' | sed -n "s/^$2: //Ip"; }
expect_status() { [[ "$(status "$2")" == "$1" ]] || fail "$2 should answer $1, got $(status "$2")"; }
check_release() {
  local ref=$1 source=$2 id expected path files=$'deployment.json\npublic'
  id=$(current)
  [[ "$id" == "$source"-* ]] || fail 'the release must be named after the source commit'
  if git -C "$checkout" cat-file -e "$ref:server" 2> /dev/null; then
    files=$({ git -C "$checkout" ls-tree --name-only "$ref:server"; printf '%s\n' .env.local deployment.json var; } | LC_ALL=C sort)
  fi
  [[ "$(LC_ALL=C ls -A "$root/releases/$id")" == "$files" ]] || fail 'a release must hold only its record, public/ and the parts of the server, if it has one'
  [[ "$(stat -c %a "$root/releases/$id/deployment.json")" == 640 ]] || fail 'deployment record must be private'
  grep -Fq "\"sha\": \"$source\"" "$root/releases/$id/deployment.json"
  grep -Fq "\"id\": \"$id\"" "$root/releases/$id/deployment.json"
  expected=$(mktemp -d "$work/expected-XXXXXX")
  git -C "$checkout" archive "$ref:public" | tar -xf - -C "$expected"
  [[ "$files" != *vendor* ]] || git -C "$checkout" archive "$ref:server/public" | tar -xf - -C "$expected"
  printf '%s\n' "$id" > "$expected/release.txt"
  diff -r --no-dereference "$expected" "$public"
  find "$public" ! \( -type d -perm 0755 -o -type f -perm 0644 \) -print | cmp - /dev/null || fail 'unexpected release types or permissions'
  curl --fail --silent "$base/" | cmp - "$expected/index.html"
  curl --fail --silent "$base/release.txt" | cmp - "$expected/release.txt"
  [[ "$(cat "$root/holding/public/index.html")" == holding ]] || fail 'the existing holding page must stay'
  for path in / /release.txt; do
    expect_status 200 "$path"
    [[ "$(header "$path" Cache-Control)" == no-cache ]] || fail "$path must be rechecked on every visit"
    [[ "$(header "$path" X-Robots-Tag)" == 'noindex, nofollow' ]] || fail "$path must not be indexed"
  done
  for path in /missing /installer/ /source.json /deployment.json /arcade/ /scripts/ /reviewed.sha256 /preprod.sha256 /web.tar /src/main.ts /index.html.map; do expect_status 404 "$path"; done
}
# Only for the new release. Earlier artifacts carry their own .htaccess.
check_headers() {
  [[ "$(header "$1" X-Content-Type-Options)" == nosniff ]] || fail "$1 must keep its declared type"
  [[ "$(header "$1" Referrer-Policy)" == same-origin ]] || fail "$1 must not send its address to other sites"
  [[ "$(header "$1" X-Frame-Options)" == DENY ]] || fail "$1 must not open in a frame"
}
check_previous() {
  check_release HEAD "$initial"
  if [[ "$target" == production ]]; then
    curl --silent "$base/" | cmp - site/index.html
    expect_status 404 /app.js
    expect_status 404 /club/
  else
    # check_release compared these files with the published tree. Compare what Apache serves too.
    while IFS= read -r path; do
      curl --fail --silent "$base/$path" | cmp - "$public/$path"
    done < <(cd "$public" && find assets -type f)
  fi
}
must check
must deploy
first=$(current)
check_previous

reject() {
  local reason=$1
  shift
  if publish "$branch" "$@" > "$work/refusal.log" 2>&1; then fail 'unexpected publication'; fi
  grep -Fq "$reason" "$work/refusal.log" || { cat "$work/refusal.log"; fail "expected $reason"; }
  [[ "$(git -C "$origin" rev-parse "deploy-$target")" == "$(git -C "$checkout" rev-parse HEAD)" ]] || fail 'refusal moved the artifact'
}
if [[ "$target" == preprod ]]; then
  head=$(git -C "$checkout" rev-parse HEAD)
  reject 'requires web.tar' "$sha"
  reject 'requires the SHA-256' "$sha" "$archive"
  reject 'requires the artifact' "$sha" "$archive" "$built"
  reject 'moved since the save rehearsal' "$sha" "$archive" "$built" "$sha" "${server[@]}"
  ln -s "$archive" "$work/link.tar"
  reject 'regular web.tar' "$sha" "$work/link.tar" "$built" "$head"
  # Each bad archive arrives with its own correct hash, so the publisher has to see the fault itself.
  for change in changed missing worker extra hidden large executable directory owner symlink marker hardlink account api template private extra_api; do
    dist="$work/$change"
    cp -a "$game/one/frontend/dist" "$dist"
    page="$dist/index.html"
    reason='Unexpected files in web.tar'
    case "$change" in
      changed) echo 'draft' >> "$page"; reason='not the archive that the build job tested' ;;
      missing) rm "$dist"/assets/index-*.js ;;
      worker) touch "$dist/assets/training.worker-extra.js" ;;
      extra) touch "$dist/assets/index.js.map" ;;
      hidden) touch "$dist/.env" ;;
      large) head -c 1000000 /dev/zero >> "$page"; reason='Unexpected size in web.tar' ;;
      executable) chmod +x "$page" ;;
      directory) chmod 0750 "$dist/assets" ;;
      symlink) ln -s ../index.html "$dist/assets/link" ;;
      # The controller writes release.txt itself, so a link there could redirect that write.
      marker) ln -s "$root/control/config.json" "$dist/release.txt" ;;
      hardlink) ln "$page" "$dist/assets/page.html" ;;
      account) echo 'account-submit' >> "$page"; reason='Local account code' ;;
      api) echo 'fetch("/api/session")' >> "$page"; reason='Local account code' ;;
      template) echo "fetch(\`/api/saves\`)" >> "$page"; reason='Local account code' ;;
      extra_api) scripts=("$dist"/assets/index-*.js); echo 'fetch("/api/extra")' >> "${scripts[0]}"; reason='Local account code' ;;
      private) echo 'darwins-drones-private-test' >> "$page"; reason='Local account code' ;;
    esac
    # The packager refuses links and never records an owner. Go around it for those.
    if [[ "$change" =~ ^(owner|symlink|marker)$ ]]; then
      if [[ "$change" == owner ]]; then owner=(); else
        owner=(--owner=0 --group=0)
        if bash scripts/package-preprod.sh "$dist" > /dev/null 2>&1; then fail "packaged a $change"; fi
      fi
      tar --format=ustar --sort=name --numeric-owner --mtime=@0 "${owner[@]}" -cf "$work/bad.tar" -C "$dist" .
    else
      bash scripts/package-preprod.sh "$dist" > "$work/bad.tar"
    fi
    hash=$built
    [[ "$change" == changed ]] || hash=$(sha256sum < "$work/bad.tar" | cut -d ' ' -f 1)
    reject "$reason" "$sha" "$work/bad.tar" "$hash" "$head"
  done
fi
chmod +x "$seed/site/index.html"
reject 'reviewed site/' "$(commit 'Changed holding page mode')" "${archive:-}" "${built:-}" "${head:-}"
chmod -x "$seed/site/index.html"
mkdir "$seed/arcade"
echo 'unreviewed' > "$seed/arcade/index.html"

parent=$(git -C "$checkout" rev-parse HEAD)
prior=$first
if [[ "$target" == preprod ]]; then
  # The controller keeps three releases: the first game, the current one and the candidate.
  prior_source=$(source_of served)
  place_artifact "$prior_source" "$game/served/public"
  prior_tree=$(git -C "$artifact" rev-parse HEAD:public)
  must deploy
  check_received FETCH_HEAD "$prior_source" "$prior_tree" "$parent"
  parent=$(git -C "$checkout" rev-parse FETCH_HEAD)
  prior=$(current)
  check_release "$parent" "$prior_source"
  if ((${#server[@]})); then
    # The owner's part. Accounts stay closed, as on preprod.
    password=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
    add_database site_dd_preprod "$password"
    install -m 600 backend/.env.example "$root/shared/.env.local"
    for line in "APP_SECRET $password$password" 'DATABASE_NAME site_dd_preprod' 'DATABASE_USER site_dd_preprod' "DATABASE_PASSWORD $password"; do
      fill_in "$root/shared/.env.local" "${line% *}" "${line#* }"
    done
    must server on
  fi
fi

# The candidate release, a late re-run of the first one's CI, then a rollback.
echo 'private source file' > "$seed/draft.txt"
second=$(commit 'Second release')
publish "$branch" "$sha" | grep -q 'nothing published' || fail 'an old commit must not be published again'
must enable
must poll
[[ "$(current)" == "$prior" ]] || fail 'a commit without a published artifact must not deploy'
if [[ "$target" == preprod ]]; then
  # Advance the disposable source after the initial head check, during index assembly.
  echo 'newer draft' > "$seed/draft.txt"
  newer=$(commit 'Newer source')
  git -C "$origin" update-ref refs/heads/develop "$second" "$newer"
  hook="$seed/.git/hooks/post-index-change"
  cat > "$hook" <<'HOOK'
#!/bin/sh
git --git-dir="$TEST_ORIGIN" update-ref refs/heads/develop "$NEWER_SOURCE"
HOOK
  chmod +x "$hook"
  TEST_ORIGIN="$origin" NEWER_SOURCE="$newer" publish develop "$second" "$archive" "$built" "$parent" "${server[@]}" > "$work/race.log"
  rm "$hook"
  grep -Fq 'nothing published' "$work/race.log" || fail 'published a superseded game'
  [[ "$(git -C "$origin" rev-parse deploy-preprod)" == "$parent" ]] || fail 'stale build moved preprod'
  second=$newer
fi
# Production has no archive. Naming a missing one there proves that it is never read.
web=("${archive:-$work/missing.tar}" "${built:-}" "$parent" "${server[@]}")
publish_unchanged() {
  local before
  before=$(git -C "$origin" rev-parse deploy-preprod)
  publish develop "$1" "${web[@]}" | grep -q 'published game unchanged' || fail 'the same game must not be published again'
  [[ "$(git -C "$origin" rev-parse deploy-preprod)" == "$before" ]] || fail 'an unchanged game moved preprod'
}
if [[ "$payload" == "${prior_tree:-}" && ${#server[@]} == 0 ]]; then
  # This commit changes nothing for players. Release it by hand, so that saves are still rehearsed.
  publish_unchanged "$second"
  place_artifact "$second" "$work/expected/public"
else
  publish "$branch" "$second" "${web[@]}"
fi
publish "$branch" "$second" "${web[@]}" | grep -q 'already published' || fail 'publishing twice must change nothing'
if git -C "$origin" rev-parse -q --verify "refs/heads/deploy-$other_target" >/dev/null; then fail "publishing $branch must not touch $other_target"; fi
must poll
check_received FETCH_HEAD "$second" "$payload" "$parent" "${server_tree:-}"
check_release FETCH_HEAD "$second"
for path in / /release.txt /missing; do check_headers "$path"; done
if [[ "$payload" == "$holding" ]]; then
  curl --silent "$base/" | cmp - site/index.html
  expect_status 404 /app.js
else
  # Compare every file and response with the build that wasn't packaged.
  diff -r --no-dereference --exclude=release.txt "$work/expected/public" "$public"
  while IFS= read -r path; do
    curl --fail --silent "$base/$path" | cmp - "$work/expected/public/$path"
    [[ "$(header "/$path" X-Robots-Tag)" == 'noindex, nofollow' ]] || fail "$path may be indexed"
    check_headers "/$path"
  done < <(cd "$work/expected/public" && find . -type f ! -name .htaccess ! -name index.php -printf '%P\n')
  expect_status 404 /app.js
  expect_status 404 /club/
  closed=404
  if ((${#server[@]})); then
    closed=503
    expect_status 200 /api/health
  else
    expect_status 404 /api/health
  fi
  for path in /api/session /api/account /api/saves; do expect_status "$closed" "$path"; done
  for path in /index.php /dist-accounts/; do expect_status 404 "$path"; done
fi
token=check-http01
mkdir -p "$public/.well-known/acme-challenge"
printf 'http01-verification\n' > "$public/.well-known/acme-challenge/$token"
chmod -R a+rX "$public/.well-known"
[[ "$(curl --silent "$base/.well-known/acme-challenge/$token")" == http01-verification ]] || fail 'HTTP-01 token must be served'
for path in /.htaccess /.env /.git/config /.well-known/private /.well-known/acme-challenge/.env; do expect_status 403 "$path"; done

redirect() { curl --silent --output /dev/null --write-out '%{http_code} %{redirect_url}' --header "Host: $host" "$@"; }
[[ "$(redirect "$base/page?x=1%20y")" == "301 https://$host/page?x=1%20y" ]] || fail 'HTTP must redirect to HTTPS, keeping the path and query'
[[ "$(redirect --header 'X-Forwarded-Proto: https' "$base/")" == '200 ' ]] || fail 'a request already on HTTPS must not redirect, or the site loops'
[[ "$(redirect "$base/.well-known/acme-challenge/$token")" == '200 ' ]] || fail 'HTTP-01 tokens must be served without a redirect'

if [[ "$target" == preprod ]]; then
  read -r served_brains new_brains < "$game/brains.txt"
  node tests/o2switch/play-preprod.mjs "$base" "$root" "$first" "$prior" "$(current)" "$served_brains" "$new_brains"
  if [[ "$new_brains" == reset ]]; then
    # This game loses trained bots on purpose. The ordinary rehearsal must still refuse it for that.
    # Its pictures are expected, so they go with the rest of this folder.
    if RUNNER_TEMP="$work" node tests/o2switch/play-preprod.mjs "$base" "$root" "$first" "$prior" "$(current)" "$served_brains" keep > "$work/keep.log" 2>&1; then
      fail 'the ordinary rehearsal accepted a game that loses trained bots'
    fi
    for reason in 'while playing the new release.' 'A trained bot did not carry over'; do
      grep -Fq "$reason" "$work/keep.log" || { cat "$work/keep.log"; fail "expected the ordinary rehearsal to say: $reason"; }
    done
  fi
  must rollback "$prior"
  [[ "$(current)" == "$prior" && ! -e "$root/state/enabled" ]] || fail 'expected the previous game with polling paused'
  check_release "$parent" "$prior_source"
  # Polling can resume at once, because the host doesn't return to a commit it has already tried.
  must enable
  must poll
  [[ "$(current)" == "$prior" ]] || fail 'polling undid the rollback'
fi
must rollback "$first"
[[ "$(curl --silent "$base/release.txt")" == "$first" && ! -e "$root/state/enabled" ]] || fail 'rollback must restore the first release and pause polling'
check_previous

# The other target's artifact on this target's branch must be refused.
if [[ "$other" == develop ]]; then
  place_artifact "$second" "$seed/site"
else
  # A later commit that changes only documents must leave the three releases on the host alone.
  echo 'newest draft' > "$seed/draft.txt"
  second=$(commit 'Documentation only')
  publish_unchanged "$second"
  publish main "$second"
  [[ "$(git -C "$origin" rev-parse deploy-production:public)" == "$holding" ]] || fail 'main must ignore the preview'
fi
git -C "$origin" update-ref "refs/heads/deploy-$target" "refs/heads/deploy-$other_target"
if control retry > "$work/refusal.log" 2>&1; then fail "a $other artifact must not deploy to $target"; fi
grep -q "not built from this target's source branch" "$work/refusal.log" || fail 'the refusal must name its reason'
[[ "$(current)" == "$first" ]] || fail 'a refused artifact must leave the live release alone'
echo "Publishing, installation, Apache and rollback checks passed for $target."
