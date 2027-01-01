#!/usr/bin/env bash
# Use a fresh Compose project. Never wipe a developer's own test accounts.
set -euo pipefail
cd "$(dirname "$0")/../../.."
test -f frontend/dist-accounts/index.html
scratch=$(mktemp -d)
git ls-files -z -- backend | tar --null -T - -cf - | tar -xf - -C "$scratch"
server="$scratch/backend/bin/local"
cleanup() {
  bash "$server" wipe --yes && rm -rf -- "$scratch"
}
trap cleanup EXIT
export SERVER_PORT="${SERVER_PORT:-18763}"
export ACCOUNT_TEST_EMAIL
ACCOUNT_TEST_EMAIL="pilot-$(node -p 'crypto.randomUUID()')@example.test"
bash "$server" up | tee "$scratch/started"
mail=$(sed -n 's/^Every email that it sends: //p' "$scratch/started")
project="dd-server-$(cd "$scratch/backend" && pwd -P | sha256sum | cut -c1-8)"
docker cp frontend/dist-accounts/. "$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=api)":/app/public/
CHROME_BIN='' PLAYWRIGHT_ROOT="$PWD/arcade-tests" node frontend/verification/accounts/run.mjs "http://localhost:$SERVER_PORT" "$mail"
