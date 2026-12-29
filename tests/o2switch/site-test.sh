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
site="darwins-drones-site-test-$$"
cleanup() {
  docker rm -f "$site" >/dev/null 2>&1 || true
  chmod -R u+rwX "$work" 2>/dev/null || true
  rm -rf -- "$work"
}
trap cleanup EXIT
php_bin=$(command -v php)
export GIT_AUTHOR_NAME='Site Test' GIT_AUTHOR_EMAIL=test@localhost GIT_COMMITTER_NAME='Site Test' GIT_COMMITTER_EMAIL=test@localhost

# A local origin whose develop and main hold the tracked and new files of this worktree.
mkdir -p "$seed"
git ls-files -coz --exclude-standard | while IFS= read -r -d '' file; do [[ ! -e "$file" ]] || printf '%s\0' "$file"; done \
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
sha=$(commit 'Disposable test source')
publish "$branch" "$sha"
if git -C "$origin" rev-parse -q --verify "refs/heads/deploy-$other_target" >/dev/null; then fail "publishing $branch must not touch $other_target"; fi
if publish feature "$sha" >/dev/null 2>&1; then fail 'only develop and main may be published'; fi

git -C "$seed" remote set-url origin "$work/unreachable.git"
if publish "$branch" "$sha" >/dev/null 2>&1; then fail 'an unreachable origin must fail CI, not pass as nothing to publish'; fi
git -C "$seed" remote set-url origin "$origin"

# The documented installation, next to the holding page that is already on the host.
mkdir -p "$root/holding/public"
printf 'holding\n' > "$root/holding/public/index.html"
git clone -q --no-tags --single-branch --branch "deploy-$target" "$origin" "$checkout"
HOME="$work" bash "$checkout/installer/install.sh" "$target" "$php_bin"

# Everything the host has received, including Git history.
check_received() {
  local received expected
  received=$(git -C "$checkout" rev-list --objects --all "$@" | cut -s -d' ' -f2- | sed '/^$/d' | LC_ALL=C sort -u)
  expected=$(printf '%s\n' installer installer/{build.sh,controller.php,deploy.php,install.sh,run.sh,target.php} \
    public public/{.htaccess,index.html} source.json)
  [[ "$received" == "$expected" ]] || fail "unexpected files in the artifact: $(diff <(echo "$expected") <(echo "$received"))"
}
check_received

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
docker run -d --name "$site" -p 127.0.0.1::80 \
  -v "$root:$root:ro" -v "$work/httpd.conf:/usr/local/apache2/conf/httpd.conf:ro" httpd:2.4 >/dev/null
base="http://$(docker port "$site" 80/tcp)"
for _ in {1..30}; do
  curl --silent --output /dev/null "$base/" && break
  sleep 1
done
curl --silent "$base/" | grep -q 'Awaiting first deployment' || fail 'a fresh installation must serve the bootstrap page'

control() { php tests/o2switch/site-command.php "$root/control/config.json" "$base" "$@"; }
must() { control "$@" || { tail -n 40 "$root"/logs/*.log; fail "$1 failed"; }; }
current() { basename "$(readlink "$root/current")"; }
must check
must deploy
first=$(current)
public="$root/current/public"
[[ "$first" == "$sha"-* && "$(curl --silent "$base/release.txt")" == "$first" ]] || fail 'the release must be named after the source commit and served through current'
[[ "$(cd "$public" && find . -mindepth 1 | LC_ALL=C sort)" == $'./.htaccess\n./index.html\n./release.txt' ]] || fail 'the release must hold only the placeholder'
[[ "$(ls -A "$root/releases/$first")" == $'deployment.json\npublic' ]] || fail 'a release must hold only its record and public/'
cmp site/.htaccess "$public/.htaccess"
curl --silent "$base/" | cmp - site/index.html
[[ "$(cat "$root/holding/public/index.html")" == holding ]] || fail 'the existing holding page must stay'

status() { curl --silent --output /dev/null --write-out '%{http_code}' "$base$1"; }
header() { curl --silent --head "$base$1" | tr -d '\r' | sed -n "s/^$2: //Ip"; }
expect_status() { [[ "$(status "$2")" == "$1" ]] || fail "$2 should answer $1, got $(status "$2")"; }
for path in / /release.txt; do
  expect_status 200 "$path"
  [[ "$(header "$path" Cache-Control)" == no-cache ]] || fail "$path must be rechecked on every visit"
  [[ "$(header "$path" X-Robots-Tag)" == 'noindex, nofollow' ]] || fail "$path must not be indexed"
done
for path in /missing /installer/ /source.json; do expect_status 404 "$path"; done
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

# A second release, a late re-run of the first one's CI, then a rollback.
sed -i 's/not open yet/still not open/' "$seed/site/index.html"
second=$(commit 'Second release')
publish "$branch" "$sha" | grep -q 'nothing published' || fail 'an old commit must not be published again'
must enable
must poll
[[ "$(current)" == "$first" ]] || fail 'a commit without a published artifact must not deploy'
publish "$branch" "$second"
must poll
[[ "$(current)" == "$second"-* ]] || fail 'polling must deploy a newly published commit'
check_received FETCH_HEAD
curl --silent "$base/" | grep -q 'still not open' || fail 'Apache must serve the second release'
publish "$branch" "$second" | grep -q 'already published' || fail 'publishing twice must change nothing'
must rollback "$first"
[[ "$(curl --silent "$base/release.txt")" == "$first" && ! -e "$root/state/enabled" ]] || fail 'rollback must restore the first release and pause polling'
curl --silent "$base/" | cmp - site/index.html

# The other target's artifact on this target's branch must be refused.
publish "$other" "$second"
git -C "$origin" update-ref "refs/heads/deploy-$target" "refs/heads/deploy-$other_target"
if control retry > "$work/refusal.log" 2>&1; then fail "a $other artifact must not deploy to $target"; fi
grep -q "not built from this target's source branch" "$work/refusal.log" || fail 'the refusal must name its reason'
[[ "$(current)" == "$first" ]] || fail 'a refused artifact must leave the live release alone'
echo "Publishing, installation, Apache and rollback checks passed for $target."
