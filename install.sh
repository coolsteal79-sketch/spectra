#!/usr/bin/env bash
set -euo pipefail

echo ""
echo "  ◈ Spectra v3.0 — Installer"
echo "  Downloading full Spectra package..."
echo ""

INSTALL_ROOT="$HOME/.spectra"
APP_DIR="$INSTALL_ROOT/app"
BIN_DIR="$HOME/.local/bin"
SITE_ZIP="https://coolsteal79-sketch.github.io/spectra/downloads/spectra-full.zip"
RAW_ZIP="https://github.com/coolsteal79-sketch/spectra/raw/main/website/downloads/spectra-full.zip"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 18+ is required. Install from https://nodejs.org/"
  exit 1
fi

TMP_ZIP="$(mktemp /tmp/spectra-XXXXXX.zip)"
mkdir -p "$APP_DIR" "$BIN_DIR"

if ! curl -fsSL "$SITE_ZIP" -o "$TMP_ZIP"; then
  curl -fsSL "$RAW_ZIP" -o "$TMP_ZIP"
fi

rm -rf "$APP_DIR/dist" "$APP_DIR/assets"
unzip -oq "$TMP_ZIP" -d "$APP_DIR"
rm -f "$TMP_ZIP"

chmod +x "$APP_DIR/spectra.sh" "$APP_DIR/dist/index.js" || true
ln -sf "$APP_DIR/spectra.sh" "$BIN_DIR/spectra"

echo "  ✓ Installed Spectra to $APP_DIR"
echo "  ✓ Linked command: $BIN_DIR/spectra"
echo "  Run: spectra  (or spectra --gui)"
