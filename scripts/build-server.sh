#!/usr/bin/env bash
# Build the server's part of a release twice from clean copies of one commit, and package it only if
# every byte matches. It has no tests and no development packages. Run only in a read-only job.
# ENGINE is the folder with the game's own dd_web.js and dd_web_bg.wasm, such as frontend/generated. The server flies
# official attempts with exactly these files, so take them from the same build as the game.
# Needs Node, and Docker for the Composer that backend/Dockerfile names.
# Usage: build-server.sh NEW_DIRECTORY ENGINE [COMMIT]
set -euo pipefail
cd "$(dirname "$0")/.."
usage='Usage: build-server.sh NEW_DIRECTORY ENGINE [COMMIT]'
out=${1:?$usage}
engine=$(realpath "${2:?$usage}")
commit=$(git rev-parse --verify "${3:-HEAD}^{commit}")
composer=$(git show "$commit:backend/Dockerfile" | sed -nE 's/^FROM (composer:[^ ]+@sha256:[a-f0-9]{64}) AS vendor$/\1/p')
umask 022
mkdir -- "$out"
out=$(realpath "$out")

build() {
  mkdir "$out/$1" "$out/$1/server"
  git archive "$commit" -- backend | tar -xf - -C "$out/$1"
  cd "$out/$1"
  # Without a fixed version, Composer would write each commit's ID into its list of packages.
  # Composer's image has no MySQL driver. The host has one.
  docker run --rm --user "$(id -u):$(id -g)" --env COMPOSER_HOME=/tmp/composer --env COMPOSER_ROOT_VERSION=1.0.0 \
    --volume "$PWD/backend:/app" --workdir /app "${composer:?No Composer image in backend/Dockerfile}" \
    composer install --no-dev --no-scripts --prefer-dist --optimize-autoloader --ignore-platform-req=ext-pdo_mysql --no-interaction --no-progress
  mkdir server/bin server/engine
  cp backend/bin/{console,fly.mjs} server/bin/ # bin/local is for a developer's computer.
  # Node takes a file for a module only by this ending.
  cp "$engine/dd_web.js" server/engine/dd_web.mjs
  cp "$engine/dd_web_bg.wasm" server/engine/
  # What the practice flights must give on the host too. See Engine::practice().
  (cd server/engine && node ../bin/fly.mjs practice) | sed -nE 's/.*"digest":"([a-f0-9]{64})".*/\1/p' > server/engine/practice.txt
  cp -R backend/{.env,composer.json,config,migrations,public,src,vendor} server/
  # The packages' own hidden files and folders are for their developers, and so are the tools in vendor/bin.
  find server/vendor -name '.*' -prune -exec rm -r {} +
  rm -r server/vendor/bin
  find server -type d -empty -delete # Git keeps no empty folders, so the host wouldn't get them.
}
# The folder names differ in length, so a path that leaks into the output also shows as a difference.
(build one 2>&1 | sed -u 's/^/[one] /') & one=$!
(build second-build 2>&1 | sed -u 's/^/[second-build] /') & second=$!
status=0
wait "$one" || status=1
wait "$second" || status=1
((status == 0)) || { echo 'A build failed.' >&2; exit 1; }

for name in one second-build; do
  tar --format=ustar --sort=name --owner=0 --group=0 --numeric-owner --mtime=@0 --mode='u=rwX,go=rX,a-x+X' \
    -cf "$out/$name.tar" -C "$out/$name/server" .
done
cmp "$out/one.tar" "$out/second-build.tar" || { echo 'Two clean builds of the same commit differ.' >&2; exit 1; }
bash scripts/check-server-archive.sh "$out/one.tar"
mv "$out/one.tar" "$out/server.tar"
echo "Built the server of $commit twice. SHA-256 $(sha256sum < "$out/server.tar" | cut -d ' ' -f 1)."
