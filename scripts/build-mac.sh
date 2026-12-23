#!/usr/bin/env bash
# macOS packaging: build renderer, then run electron-builder for --mac.
set -euo pipefail

cd "$(dirname "$0")/.."

echo "[build-mac] Building renderer…"
node scripts/build-app.mjs
echo "[build-mac] Running electron-builder for macOS (x86 + arm64)…"
node node_modules/electron-builder/cli.js --mac
echo "[build-mac] Done. Artifacts in release/"
