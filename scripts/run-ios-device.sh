#!/usr/bin/env bash
# Build and run on a connected iPhone (debug, uses Metro for fast reload).

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ ! -f .env.local ]]; then
  echo "Missing .env.local — run: npm run env:pull"
  exit 1
fi

if [[ ! -d ios ]]; then
  echo "Missing ios/ — run: bash scripts/setup-local-ios.sh"
  exit 1
fi

echo "==> Building and installing on connected iPhone..."
npx expo run:ios --device

echo ""
echo "==> Starting Metro for fast refresh (keep this running while you test)"
echo "    Press r in this terminal to reload after code changes."
npx expo start --clear
