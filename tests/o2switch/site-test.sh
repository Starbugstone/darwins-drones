#!/usr/bin/env bash
# Follows a release from CI to the browser in a disposable home: publishes the artifact, clones
# and installs it as docs/deployment.md says, deploys with the real controller, serves the
# document root with Apache, then rolls back.
# Needs Git, PHP and Docker. For the preprod build and Chromium setup see docs/deployment.md.
set -euo pipefail
cd "$(dirname "$0")/../.."
fail() { echo "FAIL: $*" >&2; exit 1; }

target=${1:?Usage: site-test.sh production | preprod GAME_DIRECTORY}
case "$target" in
  preprod)
    branch=develop other=main other_target=production host=preprod.darwins-drones.starbugstone.com
    game=$(realpath "${2:?Build preprod first (see docs/deployment.md)}")
    archive="$game/web.tar"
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
cleanup() {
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
inputs=(site scripts/o2switch scripts/publish-artifact.sh)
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

# Seed the mock and previous game independently of the new publisher. Production only needs a
# deliberately mislabelled artifact for the cross-target refusal at the end.
legacy_preprod() {
  local legacy="$work/legacy"
  if [[ ! -d "$legacy" ]]; then
    git init -q "$legacy"
    cp -R "$seed/scripts/o2switch" "$legacy/installer"
  else
    mv "$legacy/public" "$work/first-public"
  fi
  if [[ "$target" == preprod ]]; then
    cp -R "$game/$1/public" "$game/$1/source.json" "$legacy/"
  else
    cp -R "$seed/site" "$legacy/public"
    printf '{"branch":"develop","commit":"%s"}\n' "$1" > "$legacy/source.json"
  fi
  git -C "$legacy" add -f public installer source.json
  git -C "$legacy" -c commit.gpgsign=false commit -qm 'Previous preprod artifact'
  git -C "$legacy" push -q "$origin" HEAD:refs/heads/deploy-preprod
}
sha=$(commit 'Disposable test source')
holding=d1901b4a097e4cde675937e3cb06ed4c123602b7
if [[ "$target" == preprod ]]; then
  initial=914cf3692be9328b257d3c8c479bc3e7add41040
  previous=7cab5eb01a2896a7580956974b9d6fe5068cf9fa
  prior_tree=227e6387603cd162880a993dfa3df9e47f34b760
  payload=e2213f59ae5baf48c1f73625ff4a11530e7b56af
  legacy_preprod mock
else
  initial=$sha
  previous=$holding
  payload=$holding
  publish "$branch" "$sha"
fi
if git -C "$origin" rev-parse -q --verify "refs/heads/deploy-$other_target" >/dev/null; then fail "publishing $branch must not touch $other_target"; fi
if publish feature "$sha" >/dev/null 2>&1; then fail 'only develop and main may be published'; fi

git -C "$seed" remote set-url origin "$work/unreachable.git"
if publish "$branch" "$sha" >/dev/null 2>&1; then fail 'an unreachable origin must fail CI, not pass as nothing to publish'; fi
git -C "$seed" remote set-url origin "$origin"

# The documented installation, next to the holding page that is already on the host.
mkdir -p "$root/holding/public"
printf 'holding\n' > "$root/holding/public/index.html"
git clone -q --no-local --no-tags --single-branch --branch "deploy-$target" "$origin" "$checkout"
HOME="$work" bash "$checkout/installer/install.sh" "$target" "$php_bin"

# Check each complete artifact tree and its only possible parent. No source history,
# private manifest, host-generated marker or unlisted installer file may travel with it.
installer=$(git -C "$seed" rev-parse "$sha:scripts/o2switch")
[[ "$(git -C "$seed" ls-tree -r --name-only "$installer")" == "$(printf '%s\n' build.sh controller.php deploy.php install.sh run.sh target.php)" ]] || fail 'unexpected installer inventory'
check_received() {
  local ref=$1 source=$2 payload=$3 parent=${4:-} record expected
  record=$(printf '{"branch":"%s","commit":"%s"}\n' "$branch" "$source" | git hash-object --stdin)
  expected=$(printf '040000 tree %s\tinstaller\n040000 tree %s\tpublic\n100644 blob %s\tsource.json\n' "$installer" "$payload" "$record")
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
site=$(docker run --rm -d -p 127.0.0.1::80 \
  -v "$root:$root:ro" -v "$work/httpd.conf:/usr/local/apache2/conf/httpd.conf:ro" httpd:2.4)
base="http://$(docker port "$site" 80/tcp)"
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
  local ref=$1 source=$2 id expected path
  id=$(current)
  [[ "$id" == "$source"-* ]] || fail 'the release must be named after the source commit'
  [[ "$(ls -A "$root/releases/$id")" == $'deployment.json\npublic' ]] || fail 'a release must hold only its record and public/'
  [[ "$(stat -c %a "$root/releases/$id/deployment.json")" == 640 ]] || fail 'deployment record must be private'
  grep -Fq "\"sha\": \"$source\"" "$root/releases/$id/deployment.json"
  grep -Fq "\"id\": \"$id\"" "$root/releases/$id/deployment.json"
  expected=$(mktemp -d "$work/expected-XXXXXX")
  git -C "$checkout" archive "$ref:public" | tar -xf - -C "$expected"
  printf '%s\n' "$id" > "$expected/release.txt"
  diff -r --no-dereference "$expected" "$public"
  find "$public" ! \( -type d -perm 0755 -o -type f -perm 0644 \) -print | cmp - /dev/null || fail 'unexpected release types or permissions'
  cmp site/.htaccess "$public/.htaccess"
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
check_previous() {
  check_release HEAD "$initial"
  if [[ "$target" == production ]]; then
    curl --silent "$base/" | cmp - site/index.html
    expect_status 404 /app.js
    expect_status 404 /club/
  else
    (cd "$public" && find . -type f ! -path ./.htaccess ! -path ./release.txt -printf '%P\0' \
      | LC_ALL=C sort -z | xargs -0 sha256sum) > "$work/mock.sha256"
    echo "76a98788804847b059040ede40da2b56aa3f0c46f64c1eb8c24e772c55c5c204  $work/mock.sha256" | sha256sum -c -
    while read -r _ path; do
      curl --fail --silent "$base/$path" | cmp - "$public/$path"
    done < "$work/mock.sha256"
    for path in club tiles; do curl --fail --silent "$base/$path/" | cmp - "$public/$path/index.html"; done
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
  reject 'requires web.tar' "$sha"
  ln -s "$archive" "$work/link.tar"
  reject 'regular web.tar' "$sha" "$work/link.tar"
  for change in missing worker extra hidden changed executable directory symlink account api template private; do
    dist="$work/$change"
    cp -a "$game/frontend/dist" "$dist"
    case "$change" in
      missing) rm "$dist"/assets/index-*.js ;;
      worker)
        if grep -q '  assets/training\.worker-' tests/o2switch/preprod.sha256; then
          rm "$dist"/assets/training.worker-*.js
        else
          touch "$dist/assets/training.worker-extra.js"
        fi ;;
      extra) touch "$dist/assets/index.js.map" ;;
      hidden) touch "$dist/.env" ;;
      changed) echo 'draft' >> "$dist/index.html" ;;
      executable) chmod +x "$dist/index.html" ;;
      directory) chmod 0750 "$dist/assets" ;;
      symlink) ln -s ../index.html "$dist/assets/.link" ;;
      account) echo 'account-submit' > "$dist/assets/unloaded.js" ;;
      api) echo 'fetch("/api/session")' >> "$dist/index.html" ;;
      template) echo "fetch(\`/api/saves\`)" >> "$dist"/assets/index-*.js ;;
      private) echo 'darwins-drones-private-test' > "$dist/assets/unloaded.js" ;;
    esac
    if [[ "$change" =~ ^(symlink|account|api|template|private)$ ]]; then
      if bash scripts/package-preprod.sh "$dist" > /dev/null 2>"$work/pack.log"; then fail "packaged $change"; fi
      if [[ "$change" != symlink ]]; then grep -Fq 'Local account code' "$work/pack.log"; fi
      tar -cf "$work/bad.tar" -C "$dist" .
    else
      bash scripts/package-preprod.sh "$dist" > "$work/bad.tar"
    fi
    reject 'reviewed web archive' "$sha" "$work/bad.tar"
  done
fi
chmod +x "$seed/site/index.html"
reject 'reviewed site/' "$(commit 'Changed holding page mode')" "${archive:-}"
chmod -x "$seed/site/index.html"
mkdir "$seed/arcade"
echo 'unreviewed' > "$seed/arcade/index.html"

parent=$(git -C "$checkout" rev-parse HEAD)
prior=$first
if [[ "$target" == preprod ]]; then
  # Keep all three slots: the original mock, the deployed game and the candidate.
  prior_source=33957660231099fe33436a8b448808e0d001c036
  legacy_preprod previous
  must deploy
  check_received FETCH_HEAD "$prior_source" "$prior_tree" "$parent"
  parent=$(git -C "$checkout" rev-parse FETCH_HEAD)
  prior=$(current)
  check_release "$parent" "$prior_source"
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
  TEST_ORIGIN="$origin" NEWER_SOURCE="$newer" publish develop "$second" "$archive" > "$work/race.log"
  rm "$hook"
  grep -Fq 'nothing published' "$work/race.log" || fail 'published a superseded game'
  [[ "$(git -C "$origin" rev-parse deploy-preprod)" == "$parent" ]] || fail 'stale build moved preprod'
  second=$newer
fi
publish "$branch" "$second" "${archive:-$work/missing.tar}"
publish "$branch" "$second" "${archive:-$work/missing.tar}" | grep -q 'already published' || fail 'publishing twice must change nothing'
if git -C "$origin" rev-parse -q --verify "refs/heads/deploy-$other_target" >/dev/null; then fail "publishing $branch must not touch $other_target"; fi
must poll
check_received FETCH_HEAD "$second" "$payload" "$parent"
check_release FETCH_HEAD "$second"
if [[ "$payload" == "$holding" ]]; then
  curl --silent "$base/" | cmp - site/index.html
  expect_status 404 /app.js
else
  # Compare every path and response against the independently reviewed inventory.
  (cd "$public" && find . -type f ! -path ./release.txt -printf '%P\0' \
    | LC_ALL=C sort -z | xargs -0 sha256sum) | cmp - tests/o2switch/preprod.sha256
  while read -r _ path; do
    [[ "$path" != .htaccess ]] || continue
    curl --fail --silent "$base/$path" | cmp - "$public/$path"
    [[ "$(header "/$path" X-Robots-Tag)" == 'noindex, nofollow' ]] || fail "$path may be indexed"
  done < tests/o2switch/preprod.sha256
  expect_status 404 /app.js
  expect_status 404 /club/
  for path in /api/session /api/account /api/saves /dist-accounts/; do expect_status 404 "$path"; done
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
  # Only an exact reissue of the old game has no guest limit to exercise.
  upgrade=()
  if [[ "$payload" != "$prior_tree" ]]; then
    [[ -z "$(find "$public" -name '*.wasm' -print -quit)" ]] || fail 'the engine must be embedded only'
    expect_status 404 /assets/dd_web_bg-Yo1lHAEC.wasm
    upgrade=("$root" "$prior" "$(current)")
  fi
  PLAYWRIGHT_ROOT="$game/arcade-tests" node tests/o2switch/play-preprod.mjs "$base" "${upgrade[@]}"
  if [[ "$payload" == "$prior_tree" ]]; then must rollback "$prior"; fi
  [[ "$(current)" == "$prior" && ! -e "$root/state/enabled" ]] || fail 'expected the previous game with polling paused'
  check_release "$parent" "$prior_source"
fi
must rollback "$first"
[[ "$(curl --silent "$base/release.txt")" == "$first" && ! -e "$root/state/enabled" ]] || fail 'rollback must restore the first release and pause polling'
check_previous
if [[ "$target" == preprod ]]; then
  while read -r _ path; do
    if [[ "$path" == assets/* ]]; then expect_status 404 "/$path"; fi
  done < tests/o2switch/preprod.sha256
fi

# The other target's artifact on this target's branch must be refused.
if [[ "$other" == develop ]]; then
  legacy_preprod "$second"
else
  publish main "$second"
  [[ "$(git -C "$origin" rev-parse deploy-production:public)" == "$holding" ]] || fail 'main must ignore the preview'
fi
git -C "$origin" update-ref "refs/heads/deploy-$target" "refs/heads/deploy-$other_target"
if control retry > "$work/refusal.log" 2>&1; then fail "a $other artifact must not deploy to $target"; fi
grep -q "not built from this target's source branch" "$work/refusal.log" || fail 'the refusal must name its reason'
[[ "$(current)" == "$first" ]] || fail 'a refused artifact must leave the live release alone'
echo "Publishing, installation, Apache and rollback checks passed for $target."
