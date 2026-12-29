#!/usr/bin/env bash
# Follows a release from CI to the browser in a disposable home: publishes the artifact, clones
# and installs it as docs/deployment.md says, deploys with the real controller, serves the
# document root with Apache, then rolls back.
# Needs Git, PHP and Docker. Run: site-test.sh preprod|production
set -euo pipefail
cd "$(dirname "$0")/../.."
fail() { echo "FAIL: $*" >&2; exit 1; }

target=${1:?Usage: site-test.sh preprod|production}
case "$target" in
  preprod) branch=develop other=main other_target=production host=preprod.darwins-drones.starbugstone.com ;;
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
if [[ "$target" == preprod ]]; then inputs+=(arcade); fi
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

# The previous deploy-preprod carried the same holding page as production. Recreate it
# independently so the controller has a successful release it can really roll back to.
legacy_preprod() {
  local legacy="$work/legacy"
  if [[ ! -d "$legacy" ]]; then
    git init -q "$legacy"
    cp -R "$seed/site" "$legacy/public"
    cp -R "$seed/scripts/o2switch" "$legacy/installer"
  fi
  printf '{"branch":"develop","commit":"%s"}\n' "$1" > "$legacy/source.json"
  git -C "$legacy" add -f public installer source.json
  git -C "$legacy" -c commit.gpgsign=false commit -qm 'Previous preprod holding page'
  git -C "$legacy" push -q "$origin" HEAD:refs/heads/deploy-preprod
}
sha=$(commit 'Disposable test source')
if [[ "$target" == preprod ]]; then legacy_preprod "$sha"; else publish "$branch" "$sha"; fi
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
holding=d1901b4a097e4cde675937e3cb06ed4c123602b7
installer=$(git -C "$seed" rev-parse "$sha:scripts/o2switch")
[[ "$(git -C "$seed" ls-tree -r --name-only "$installer")" == "$(printf '%s\n' build.sh controller.php deploy.php install.sh run.sh target.php)" ]] || fail 'unexpected installer inventory'
check_received() {
  local ref=$1 source=$2 payload=$3 parent=${4:-} record expected
  record=$(printf '{"branch":"%s","commit":"%s"}\n' "$branch" "$source" | git hash-object --stdin)
  expected=$(printf '040000 tree %s\tinstaller\n040000 tree %s\tpublic\n100644 blob %s\tsource.json\n' "$installer" "$payload" "$record")
  [[ "$(git -C "$checkout" ls-tree "$ref")" == "$expected" ]] || fail "unexpected $target artifact tree"
  [[ "$(git -C "$checkout" show -s --format=%P "$ref")" == "$parent" ]] || fail "unexpected $target history"
}
check_received HEAD "$sha" "$holding"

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
  cmp site/.htaccess "$public/.htaccess"
  curl --fail --silent "$base/" | cmp - "$expected/index.html"
  curl --fail --silent "$base/release.txt" | cmp - "$expected/release.txt"
  [[ "$(cat "$root/holding/public/index.html")" == holding ]] || fail 'the existing holding page must stay'
  for path in / /release.txt; do
    expect_status 200 "$path"
    [[ "$(header "$path" Cache-Control)" == no-cache ]] || fail "$path must be rechecked on every visit"
    [[ "$(header "$path" X-Robots-Tag)" == 'noindex, nofollow' ]] || fail "$path must not be indexed"
  done
  for path in /missing /installer/ /source.json /deployment.json /arcade/ /scripts/ /reviewed.sha256; do expect_status 404 "$path"; done
}
must check
must deploy
first=$(current)
check_release HEAD "$sha"
curl --silent "$base/" | cmp - site/index.html

# Exercise the pin against committed changes, including modes that a byte-only check misses.
payload=$holding
if [[ "$target" == preprod ]]; then
  reject_preview() {
    if publish develop "$1" > "$work/refusal.log" 2>&1; then fail 'an unreviewed tree must fail publication'; fi
    grep -Fq 'requires the reviewed arcade/ tree' "$work/refusal.log"
    [[ "$(git -C "$origin" rev-parse deploy-preprod)" == "$(git -C "$checkout" rev-parse HEAD)" ]] || fail 'refusal moved preprod'
  }
  if [[ "$(git -C "$seed" ls-tree "$sha" arcade)" == $'040000 tree 622ecbaf4024811f9a4763c1fd88a7befdcd3815\tarcade' ]]; then
    payload=$({ git -C "$seed" ls-tree "$sha:site" .htaccess; git -C "$seed" ls-tree "$sha:arcade"; } | git -C "$seed" mktree)
    for change in missing extra changed executable symlink; do
      file="$seed/arcade/replay/view.js"
      case "$change" in
        missing) rm "$file" ;;
        extra) touch "$seed/arcade/extra.txt" ;;
        changed) echo 'draft' >> "$file" ;;
        executable) chmod +x "$file" ;;
        symlink) ln -sf ../app.js "$file" ;;
      esac
      reject_preview "$(commit "$change preview file")"
      git -C "$seed" restore --source="$sha" --worktree arcade
    done
  fi
else
  mkdir "$seed/arcade"
  echo 'unreviewed' > "$seed/arcade/index.html"
fi

# A second release, a late re-run of the first one's CI, then a rollback.
echo 'private source file' > "$seed/draft.txt"
second=$(commit 'Second release')
publish "$branch" "$sha" | grep -q 'nothing published' || fail 'an old commit must not be published again'
must enable
must poll
[[ "$(current)" == "$first" ]] || fail 'a commit without a published artifact must not deploy'
if [[ "$target" == preprod && "$payload" == "$holding" ]]; then
  # Both tests also run on main. If the draft has moved, prove refusal and exercise
  # the full controller cycle with a second legacy fixture on that branch only.
  reject_preview "$second"
  [[ ${GITHUB_BASE_REF:-${GITHUB_REF_NAME:-}} == main ]] || fail 'the preprod preview needs a reviewed tree'
  echo 'Preprod correctly refused the draft. Checking holding-page rollback for main.'
  legacy_preprod "$second"
else
  publish "$branch" "$second"
  publish "$branch" "$second" | grep -q 'already published' || fail 'publishing twice must change nothing'
fi
if git -C "$origin" rev-parse -q --verify "refs/heads/deploy-$other_target" >/dev/null; then fail "publishing $branch must not touch $other_target"; fi
must poll
check_received FETCH_HEAD "$second" "$payload" "$(git -C "$checkout" rev-parse HEAD)"
check_release FETCH_HEAD "$second"
if [[ "$payload" == "$holding" ]]; then
  curl --silent "$base/" | cmp - site/index.html
  expect_status 404 /app.js
else
  # Recompute the approved SHA-256 inventory independently of the Git tree pin.
  (cd "$public" && find . -type f ! -path ./.htaccess ! -path ./release.txt -printf '%P\0' \
    | LC_ALL=C sort -z | xargs -0 sha256sum) > "$work/reviewed.sha256"
  echo "76a98788804847b059040ede40da2b56aa3f0c46f64c1eb8c24e772c55c5c204  $work/reviewed.sha256" | sha256sum -c -
  while read -r _ path; do
    curl --fail --silent "$base/$path" | cmp - "$public/$path"
  done < "$work/reviewed.sha256"
  for path in club tiles; do curl --fail --silent "$base/$path/" | cmp - "$public/$path/index.html"; done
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

must rollback "$first"
[[ "$(curl --silent "$base/release.txt")" == "$first" && ! -e "$root/state/enabled" ]] || fail 'rollback must restore the first release and pause polling'
check_release HEAD "$sha"
curl --silent "$base/" | cmp - site/index.html
expect_status 404 /app.js
expect_status 404 /club/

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
