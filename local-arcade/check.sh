#!/usr/bin/env bash
# Static checks only: never pulls an image or starts a container.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
unset ARCADE_PORT COMPOSE_FILE COMPOSE_PROFILES

verify() {
  python3 -I -c '
import json, os, sys
root, port = os.path.realpath(sys.argv[1]), sys.argv[2]
project = json.load(sys.stdin)
assert project["name"] == sys.argv[3], "unexpected project name"
services = project["services"]
assert list(services) == ["web"], "expected only the web service"
web = services["web"]
ports = [(p.get("host_ip"), p["published"], p["target"]) for p in web["ports"]]
assert ports == [("127.0.0.1", port, 80)], f"unexpected ports: {ports}"
mounts = {v["target"]: v for v in web["volumes"]}
assert len(mounts) == len(web["volumes"]) == 4, "unexpected mounts"
cache = mounts.pop("/var/cache/apache2")
assert cache["type"] == "volume" and cache["source"] == "web-cache"
volume = project["volumes"]["web-cache"]
assert volume["driver"] == "local" and volume["name"] == project["name"] + "_web-cache"
assert all(v["type"] == "bind" and v.get("read_only") for v in mounts.values()), "writable mount"
source = os.path.realpath(mounts["/var/www/html"]["source"])
assert source == root, f"unexpected web root: {source}"
assert web["read_only"] and web["healthcheck"]["test"], "missing read_only or healthcheck"
' "$@"
}

project_name() { "$1/preview" config | python3 -I -c 'import json, sys; print(json.load(sys.stdin)["name"])'; }

refuses() {
  if "$@" >/dev/null 2>&1; then
    echo "should have been refused: $*" >&2
    exit 1
  fi
}

name=$(project_name .)
./preview config | verify placeholder 0 "$name"
./preview config-arcade | verify ../arcade 0 "$name"
ARCADE_PORT=9090 ./preview config | verify placeholder 9090 "$name"
ARCADE_PORT=9090 ./preview config-arcade | verify ../arcade 9090 "$name"
for port in 65536 8000-8010 0.0.0.0:80 abc; do
  refuses env ARCADE_PORT="$port" ./preview config
done
# Without the launcher there is no per-checkout name, so Compose must stop.
refuses env -u ARCADE_PROJECT docker compose --env-file /dev/null -f compose.yaml config
echo "compose: ok"

copy=$(mktemp -d)
trap 'rm -rf "$copy"' EXIT
cp -R . "$copy/local-arcade"
ln -s "$PWD" "$copy/link"
[[ "$(project_name "$copy/local-arcade")" != "$name" ]] || { echo "isolation: a second checkout shares $name" >&2; exit 1; }
[[ "$(project_name "$copy/link")" == "$name" ]] || { echo "isolation: a symlink changes the project name" >&2; exit 1; }
echo "isolation: ok"

if command -v php >/dev/null; then
  php -l health/health.php >/dev/null
  [[ "$(php health/health.php)" == ok ]]
  echo "php: ok"
else
  echo "php: skipped, not installed"
fi

if grep -nEi '<script|(src|href|action)="?(https?:)?//|url\(' placeholder/index.html; then
  echo "placeholder: must have no scripts or external resources" >&2
  exit 1
fi
echo "placeholder: ok"
