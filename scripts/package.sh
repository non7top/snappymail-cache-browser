#!/usr/bin/env bash
# Usage: package.sh <version>. Writes dist/cache-browser-<version>.tgz and dist/SHA256SUMS.
set -euo pipefail
version=${1:?version}
cd "$(dirname "$0")/.."

rm -rf dist
mkdir -p dist/cache-browser
cp cache-browser/index.php cache-browser/cache-browser.js LICENSE NOTICE dist/cache-browser/
# fixed order, owner and time, so the same commit gives the same bytes
tar -C dist --sort=name --owner=0 --group=0 --numeric-owner --mtime="@$(git log -1 --format=%ct)" \
    -cf - cache-browser | gzip -n > "dist/cache-browser-$version.tgz"
rm -rf dist/cache-browser
(cd dist && sha256sum ./*.tgz > SHA256SUMS)
