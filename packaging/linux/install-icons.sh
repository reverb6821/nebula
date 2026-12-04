#!/usr/bin/env bash
# Installa icone e voce di menu di Nebula Dock per l'utente corrente (GNOME / Nobara).
# Non serve per i pacchetti deb/rpm/AppImage, che installano gia' icone e .desktop:
# utile per provare l'eseguibile compilato (src-tauri/target/release/nebula-dock).
set -euo pipefail
cd "$(dirname "$0")"
DEST="${XDG_DATA_HOME:-$HOME/.local/share}"
mkdir -p "$DEST/icons/hicolor" "$DEST/applications"
cp -r hicolor/. "$DEST/icons/hicolor/"
install -m 644 com.nebula.dock.desktop "$DEST/applications/"
gtk-update-icon-cache -f -t "$DEST/icons/hicolor" 2>/dev/null || true
update-desktop-database "$DEST/applications" 2>/dev/null || true
echo "Icone installate in $DEST/icons/hicolor"
