#!/usr/bin/env bash
# Static checks only: never pulls an image or starts a container.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
unset ARCADE_PORT COMPOSE_FILE COMPOSE_PROFILES

config() { docker compose --env-file /dev/null "$@" config --format json; }

verify() {
  python3 -I -c '
import json, os, sys
root, port = os.path.realpath(sys.argv[1]), sys.argv[2]
services = json.load(sys.stdin)["services"]
assert list(services) == ["web"], "expected only the web service"
web = services["web"]
ports = [(p.get("host_ip"), p["published"], p["target"]) for p in web["ports"]]
assert ports == [("127.0.0.1", port, 80)], f"unexpected ports: {ports}"
mounts = {v["target"]: v for v in web["volumes"]}
assert len(mounts) == len(web["volumes"]) == 3, "unexpected mounts"
assert all(v["type"] == "bind" and v.get("read_only") for v in mounts.values()), "writable mount"
source = os.path.realpath(mounts["/var/www/html"]["source"])
assert source == root, f"unexpected web root: {source}"
assert web["read_only"] and web["healthcheck"]["test"], "missing read_only or healthcheck"
' "$@"
}

config -f compose.yaml | verify placeholder 8080
config -f compose.yaml -f compose.arcade.yaml | verify ../arcade 8080
ARCADE_PORT=9090 config -f compose.yaml | verify placeholder 9090
echo "compose: ok"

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
