#!/usr/bin/env bash
# Installs both targets in a disposable home and proves neither can act as, or block, the other.
set -euo pipefail
cd "$(dirname "$0")/../.."
fixture=$(mktemp -d "$HOME/darwins-drones-install-XXXXXX")
trap 'rm -rf -- "$fixture"' EXIT
export HOME="$fixture"
php_bin=$(command -v php)
fail() { echo "FAIL: $*" >&2; exit 1; }
# The owner compares this ID before installing these files.
id=$(git rev-parse HEAD:scripts/o2switch)
grep -qF "$id" docs/deployment.md || fail "docs/deployment.md must name the ID of today's control files, $id"
for target in preprod production; do
  root="$HOME/apps/darwins-drones-$target"
  if bash scripts/o2switch/install.sh "$target" "$php_bin" >/dev/null 2>&1; then fail 'a missing checkout must be refused'; fi
  [[ ! -e "$root" ]] || fail 'a refused install must leave nothing behind'
  git init -q "$HOME/repositories/darwins-drones-$target"
  bash scripts/o2switch/install.sh "$target" "$php_bin"
  [[ -L "$root/current" && -r "$root/current/public/index.html" && ! -e "$root/state/enabled" ]] || fail "$target must start with a placeholder and polling off"
  [[ $(stat -c %a "$root/control/config.json") == 600 && $(stat -c %a "$root/shared") == 700 ]] || fail "$target files must be private"
done

# shellcheck disable=SC2016 # PHP variables
php -r '
  require "scripts/o2switch/deploy.php";
  $home = getenv("HOME");
  $configs = [];
  foreach (["preprod" => ["deploy-preprod", "develop", "https://preprod.darwins-drones.starbugstone.com"], "production" => ["deploy-production", "main", "https://darwins-drones.starbugstone.com"]] as $target => [$branch, $source, $url]) {
      $root = "$home/apps/darwins-drones-$target";
      $c = $configs[$target] = HostingDeployer::readJson("$root/control/config.json");
      new ArtifactDeployer($c);
      if ([$c["root"], $c["repository_path"], $c["branch"], $c["source_branch"], $c["url"]]
          !== [$root, "$home/repositories/darwins-drones-$target", $branch, $source, $url]) throw new RuntimeException("Wrong $target configuration");
  }
  foreach (["root", "repository_path", "branch", "source_branch", "url"] as $key) {
      if ($configs["preprod"][$key] === $configs["production"][$key]) throw new RuntimeException("Targets share $key");
  }
'

# Locks, polling state and logs are per target.
preprod="$HOME/apps/darwins-drones-preprod"
production="$HOME/apps/darwins-drones-production"
exec 7>"$production/poll.lock"; flock 7
exec 6>"$production/deploy.lock"; flock 6
bash "$preprod/control/run.sh" "$php_bin" enable
grep -q 'Automatic polling enabled' "$preprod/logs/cron.log" || fail 'a busy production must not block preprod'
exec 6>&- 7>&-
[[ -f "$preprod/state/enabled" && ! -e "$production/state/enabled" && ! -e "$production/logs/cron.log" ]] || fail 'enabling preprod must not touch production'

for target in preprod production; do
  root="$HOME/apps/darwins-drones-$target"
  touch "$root/state/enabled"
  cp "$root/control/config.json" "$fixture/config.before"
  bash scripts/o2switch/install.sh "$target" "$php_bin"
  cmp "$fixture/config.before" "$root/control/config.json"
  [[ -f "$root/state/enabled" ]] || fail 'reinstalling must keep the polling state'
  sed -i 's/"branch": ".*"/"branch": "wrong"/' "$root/control/config.json"
  printf 'preserve\n' > "$root/control/deploy.php"
  if bash scripts/o2switch/install.sh "$target" "$php_bin" >"$fixture/rejection.log" 2>&1; then fail 'a misrouted configuration must be refused'; fi
  grep -Fq 'does not match this target' "$fixture/rejection.log"
  [[ $(cat "$root/control/deploy.php") == preserve ]] || fail 'a refused install must not replace the controller'
done
if bash scripts/o2switch/install.sh staging "$php_bin" >/dev/null 2>&1; then fail 'unknown targets must be refused'; fi
echo 'Both installations passed.'
