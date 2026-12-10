#!/usr/bin/env bash
# Optional macOS helper: build Ardia from upstream and install a local
# "Chrome Engine" packaging alias beside /Applications.
#
# This does NOT claim ownership of Ardia. Upstream is
# https://github.com/ardia-browser/ardia — as distributed, Ardia is GPL-3.0
# (engine patches). If you redistribute a bundled chrome-engine binary you
# must comply with GPL-3.0 (offer corresponding source, etc.). Prefer the
# default path: install Ardia yourself and point Debate AI at it via
# CHROME_ENGINE_PATH or /Applications/Ardia.app.
#
# Requirements (from Ardia README): macOS, Xcode 26+, Rust (rust-toolchain.toml),
# Node 24, pnpm 12. Apple Silicon for the prebuilt engine download.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="${CHROME_ENGINE_OUT:-$ROOT/vendor/chrome-engine}"
ARDIA_REPO="${ARDIA_REPO:-https://github.com/ardia-browser/ardia.git}"
ARDIA_REF="${ARDIA_REF:-main}"
SRC_DIR="${ARDIA_SRC:-$OUT_DIR/src}"
BUNDLE_NAME="${CHROME_ENGINE_BUNDLE_NAME:-Chrome Engine.app}"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "build-chrome-engine.sh is macOS-only (Ardia Linux/Windows GPUI builds are paused)." >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
if [[ ! -d "$SRC_DIR/.git" ]]; then
  echo "Cloning $ARDIA_REPO ($ARDIA_REF) → $SRC_DIR"
  git clone --depth 1 --branch "$ARDIA_REF" "$ARDIA_REPO" "$SRC_DIR"
else
  echo "Updating $SRC_DIR"
  git -C "$SRC_DIR" fetch --depth 1 origin "$ARDIA_REF"
  git -C "$SRC_DIR" checkout "$ARDIA_REF"
  git -C "$SRC_DIR" pull --ff-only origin "$ARDIA_REF" || true
fi

echo "Building Ardia GPUI macOS app…"
(
  cd "$SRC_DIR"
  # Upstream build: downloads the matching prebuilt engine (~110 MB once).
  bash scripts/build-gpui-macos.sh --out "$OUT_DIR/build"
)

BUILT_APP="$OUT_DIR/build/Ardia.app"
if [[ ! -d "$BUILT_APP" ]]; then
  echo "Expected $BUILT_APP after build; check Ardia's scripts/build-gpui-macos.sh output." >&2
  exit 1
fi

PACKAGED="$OUT_DIR/$BUNDLE_NAME"
rm -rf "$PACKAGED"
cp -R "$BUILT_APP" "$PACKAGED"

# Packaging alias: keep the real ardia binary, add a chrome-engine exec wrapper
# so Debate AI's resolver and shell:allow-spawn scopes can find it by name.
MACOS_DIR="$PACKAGED/Contents/MacOS"
if [[ -x "$MACOS_DIR/ardia" && ! -e "$MACOS_DIR/chrome-engine" ]]; then
  cat > "$MACOS_DIR/chrome-engine" <<'EOF'
#!/bin/bash
# chrome-engine packaging alias for Ardia (GPL-3.0 as distributed).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
exec "$HERE/ardia" "$@"
EOF
  chmod +x "$MACOS_DIR/chrome-engine"
fi

# Optional install into /Applications (skipped unless CHROME_ENGINE_INSTALL=1).
if [[ "${CHROME_ENGINE_INSTALL:-0}" == "1" ]]; then
  echo "Installing $PACKAGED → /Applications/$BUNDLE_NAME"
  rm -rf "/Applications/$BUNDLE_NAME"
  cp -R "$PACKAGED" "/Applications/$BUNDLE_NAME"
fi

cat <<EOF
chrome-engine package ready:
  $PACKAGED
  binary: $MACOS_DIR/chrome-engine (wraps ardia)

License: Ardia as distributed is GPL-3.0 — see $SRC_DIR/LICENSE.
Debate AI does not claim ownership of Ardia.

Point the wrapper at it:
  export CHROME_ENGINE_PATH="$MACOS_DIR/chrome-engine"
or install with CHROME_ENGINE_INSTALL=1 and use /Applications/$BUNDLE_NAME.
EOF
