#!/usr/bin/env bash
# Builds gRPC Inspector for Apple Silicon and Intel and installs it in /Applications.
#
# The app is signed ad hoc, but with a designated requirement of its bundle identifier
# instead of the default code hash. macOS keeps folder permissions (Desktop, Documents…)
# against that requirement, so access granted once survives later builds.
set -euo pipefail

cd "$(dirname "$0")/.."
APP_NAME="gRPC Inspector"
BUNDLE_ID="dev.husnain.grpc-inspector"
BUILT="build/bin/${APP_NAME}.app"
TARGET="/Applications/${APP_NAME}.app"

wails build -clean -platform darwin/universal -trimpath

codesign --force --deep --sign - \
  --identifier "$BUNDLE_ID" \
  --requirements "=designated => identifier \"$BUNDLE_ID\"" \
  "$BUILT"
codesign --verify --deep --strict "$BUILT"

pkill -f "${APP_NAME}.app/Contents/MacOS" 2>/dev/null || true
rm -rf "$TARGET"
ditto "$BUILT" "$TARGET"
xattr -dr com.apple.quarantine "$TARGET" 2>/dev/null || true
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$TARGET"
mdimport "$TARGET" 2>/dev/null || true

echo "Installed $TARGET"
codesign -d -r- "$TARGET" 2>&1 | tail -1
