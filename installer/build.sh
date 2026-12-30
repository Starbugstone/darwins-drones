#!/usr/bin/env bash
# The controller's custom build step: arguments are the unpacked artifact and the new release.
# CI already built the files, so nothing from the artifact runs here.
set -euo pipefail
mkdir -p "$2"
# -P keeps links as links. The controller then refuses them.
cp -RP "$1/public" "$2/public"
