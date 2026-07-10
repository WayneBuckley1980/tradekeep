#!/usr/bin/env bash
# Local iPhone dev setup for TradeKeep (Expo SDK 56).
# Run once from project root: bash scripts/setup-local-ios.sh

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> TradeKeep local iOS setup"

if ! command -v brew >/dev/null 2>&1; then
  echo ""
  echo "Homebrew is required (Expo SDK 56 needs a recent CocoaPods + Ruby)."
  echo "Install it from https://brew.sh then re-run this script:"
  echo '  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"'
  echo ""
  exit 1
fi

if ! command -v pod >/dev/null 2>&1; then
  echo "==> Installing CocoaPods via Homebrew"
  brew install cocoapods
fi

echo "==> Pulling EAS production env to .env.local"
npx eas-cli env:pull --environment production

echo "==> Generating ios/ native project"
npx expo prebuild --platform ios

echo "==> Installing iOS pods"
cd ios
pod install
cd ..

echo ""
echo "Setup complete."
echo ""
echo "Next steps:"
echo "  1. Plug in your iPhone and trust this Mac"
echo "  2. First install (5–10 min):  npm run ios:device"
echo "  3. Daily dev (seconds to reload):  npm run dev"
echo "     Then open the app on your phone — JS changes reload automatically."
echo ""
echo "Or open in Xcode:"
echo "  open ios/TradeKeepCRM.xcworkspace"
echo "  Select your iPhone as run destination, set Team to W4SXQN72XM, press Run."
