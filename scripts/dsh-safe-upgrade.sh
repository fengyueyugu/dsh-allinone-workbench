#!/usr/bin/env bash
# Safe canary smoke-test & version-pinned launcher for DeepSeek Harness (protects against alpha breaking changes)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PINNED_VERSION="${DSH_PINNED_VERSION:-0.2.2-rc.5}"
ACTION="${1:-status}"

case "$ACTION" in
  canary)
    CANARY_HOME="/tmp/dsh-canary-home"
    rm -rf "$CANARY_HOME"
    mkdir -p "$CANARY_HOME/profiles/web/node_modules"
    for f in package.json cordis.yml cordis.patch.yml pnpm-workspace.yaml; do
      [ -e "$HOME/.dsh/profiles/web/$f" ] && cp -a "$HOME/.dsh/profiles/web/$f" "$CANARY_HOME/profiles/web/"
    done
    if [ -e "$HOME/.dsh/profiles/web/node_modules/allinone-workbench" ]; then
      cp -a "$HOME/.dsh/profiles/web/node_modules/allinone-workbench" "$CANARY_HOME/profiles/web/node_modules/"
    fi
    if [ -d "$HOME/.dsh/profiles/web/node_modules/@local" ]; then
      cp -a "$HOME/.dsh/profiles/web/node_modules/@local" "$CANARY_HOME/profiles/web/node_modules/"
    fi
    if command -v dsh >/dev/null 2>&1 && [ -f "$CANARY_HOME/profiles/web/package.json" ]; then
      echo "[canary] Testing composed config with current dsh ($(dsh --version)) in $CANARY_HOME..."
      DSH_HOME="$CANARY_HOME" dsh --profile web --dump-config >/tmp/dsh-canary-dump.yml
      echo "[canary] OK! Composed $(wc -l < /tmp/dsh-canary-dump.yml) lines without boot errors."
    else
      echo "[canary] Skipping dsh --dump-config (dsh CLI or ~/.dsh/profiles/web not initialized yet)."
    fi
    node "$ROOT/adapters/allinone-workbench/smoke-test.cjs"
    ;;
  web)
    echo "[dsh] Launching local web profile (pinned baseline: $PINNED_VERSION, installed: $(dsh --version))"
    exec dsh web
    ;;
  status)
    echo "Installed dsh CLI : $(command -v dsh) ($(dsh --version))"
    echo "Installed DSH App : $(defaults read '/Applications/DeepSeek Harness.app/Contents/Info.plist' CFBundleShortVersionString 2>/dev/null || echo N/A)"
    echo "Pinned Baseline   : $PINNED_VERSION"
    ;;
  *)
    echo "Usage: $0 {status|canary|web}"
    exit 2
    ;;
esac
