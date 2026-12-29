#!/bin/sh
# LuCI Mullvad WireGuard Manager - Installation Script
# Installs the release package with apk (OpenWrt 25.12+) or opkg (24.10 and older)
# Usage: wget -O - https://raw.githubusercontent.com/KnightCraftDev/luci-app-mullvad/release/install.sh | sh

set -e

VERSION="1.0.2"
BASE_URL="https://github.com/KnightCraftDev/luci-app-mullvad/releases/download/v${VERSION}"

if [ "$(id -u)" != "0" ]; then
    echo "ERROR: This script must be run as root" >&2
    exit 1
fi

if command -v apk >/dev/null 2>&1; then
    PKG_MANAGER="apk"
    PKG_FILE="luci-app-mullvad-${VERSION}-r1.apk"
elif command -v opkg >/dev/null 2>&1; then
    PKG_MANAGER="opkg"
    PKG_FILE="luci-app-mullvad_${VERSION}-r1_all.ipk"
else
    echo "ERROR: Neither apk nor opkg found. Is this an OpenWrt system?" >&2
    exit 1
fi

TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT

echo "Downloading ${PKG_FILE}..."
wget -O "$TMP_DIR/$PKG_FILE" "$BASE_URL/$PKG_FILE"

echo "Installing with ${PKG_MANAGER}..."
if [ "$PKG_MANAGER" = "apk" ]; then
    apk update
    # The package is not signed with an OpenWrt key
    apk add --allow-untrusted "$TMP_DIR/$PKG_FILE"
else
    opkg update
    opkg install "$TMP_DIR/$PKG_FILE"
fi

echo ""
echo "Installation complete. Open LuCI and go to Services -> Mullvad WireGuard."
echo "If the menu entry is missing, log out of LuCI and log in again."
