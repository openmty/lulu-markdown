#!/usr/bin/env bash
# macOS packaging: build renderer, then run electron-builder for --mac.
set -euo pipefail

cd "$(dirname "$0")/.."

node scripts/dist.mjs --mac "$@"
