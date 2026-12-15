#!/usr/bin/env sh
# Installs gRPC Inspector for the current user: the app in ~/.local/bin, plus a menu entry and icon.
# Needs GTK 3 and WebKitGTK 4.1, e.g. on Ubuntu/Debian: sudo apt install libgtk-3-0 libwebkit2gtk-4.1-0
set -eu
cd "$(dirname "$0")"

BIN="${HOME}/.local/bin"
APPS="${HOME}/.local/share/applications"
ICONS="${HOME}/.local/share/icons/hicolor/512x512/apps"
mkdir -p "$BIN" "$APPS" "$ICONS"

install -m 755 grpc-inspector "$BIN/grpc-inspector"
install -m 644 grpc-inspector.png "$ICONS/grpc-inspector.png"
sed "s|^Exec=.*|Exec=${BIN}/grpc-inspector|" grpc-inspector.desktop > "$APPS/grpc-inspector.desktop"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS" || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q "${HOME}/.local/share/icons/hicolor" || true

echo "Installed. Open gRPC Inspector from your app menu, or run: $BIN/grpc-inspector"
