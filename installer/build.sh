#!/usr/bin/env bash
# The controller's custom build step: arguments are the unpacked artifact and the new release.
# CI already built the files, so nothing from the artifact runs here.
set -euo pipefail
mkdir -p "$2"
cp -R "$1/public" "$2/public"
