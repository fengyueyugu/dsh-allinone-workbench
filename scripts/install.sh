#!/usr/bin/env bash
# All-in-One Workbench for DeepSeek Harness — One-Command Out-of-Tree Installer
# Zero Fork · Automatic Backups · Cross-Machine Portable (macOS / Linux)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PLUGIN_DIR="$ROOT/adapters/allinone-workbench"
BACKUP_DIR="$HOME/.workbench-backups/install-$(date +%Y%m%d-%H%M%S)"

SYNC_HARNESS=0
SKIP_VERIFY=0
for arg in "$@"; do
  case "$arg" in
    --sync-harness) SYNC_HARNESS=1 ;;
    --no-verify) SKIP_VERIFY=1 ;;
    -h|--help)
      cat <<EOF
Usage: ./scripts/install.sh [options]

Options:
  --sync-harness   Also link ~/.harness and sync global AGENTS.md / skills across AI CLIs
                   (existing files are automatically backed up to ~/.workbench-backups/)
  --no-verify      Skip post-install smoke-test
  -h, --help       Show this help message
EOF
      exit 0
      ;;
  esac
done

echo "==> [1/5] Checking runtime prerequisites..."
NODE_BIN="${NODE_BIN:-$(command -v node 2>/dev/null || true)}"
if [ -z "$NODE_BIN" ] && [ -d "$HOME/.nvm/versions/node" ]; then
  NODE_BIN="$(find "$HOME/.nvm/versions/node" -maxdepth 3 -type f -name node 2>/dev/null | sort -V | tail -n 1 || true)"
fi
if [ -z "$NODE_BIN" ] || [ ! -x "$NODE_BIN" ]; then
  echo "ERROR: Node.js (>= 20) is required. Please install Node.js first." >&2
  exit 1
fi
NODE_VER="$("$NODE_BIN" -v)"
echo "    Node.js : $NODE_VER ($NODE_BIN)"
if command -v dsh >/dev/null 2>&1; then
  echo "    dsh CLI : $(dsh --version) ($(command -v dsh))"
else
  echo "    WARNING : 'dsh' CLI not found in PATH yet. Plugin files will still be staged into ~/.dsh/profiles/."
fi

echo "==> [2/5] Initializing local runtime state & quota template..."
mkdir -p "$ROOT/harness/state" "$ROOT/harness/logs"
if [ ! -f "$ROOT/harness/quota/subscriptions.json" ] && [ -f "$ROOT/harness/quota/subscriptions.example.json" ]; then
  cp "$ROOT/harness/quota/subscriptions.example.json" "$ROOT/harness/quota/subscriptions.json"
  echo "    Created harness/quota/subscriptions.json from template"
else
  echo "    Preserved existing harness/quota/subscriptions.json"
fi

echo "==> [3/5] Installing allinone-workbench plugin into DeepSeek Harness profiles (desktop & web)..."
mkdir -p "$BACKUP_DIR"
for profile in desktop web; do
  PDIR="$HOME/.dsh/profiles/$profile"
  mkdir -p "$PDIR/node_modules"

  # 3a. Symlink plugin into node_modules/allinone-workbench
  TARGET_LINK="$PDIR/node_modules/allinone-workbench"
  if [ -e "$TARGET_LINK" ] && [ ! -L "$TARGET_LINK" ]; then
    mv "$TARGET_LINK" "$BACKUP_DIR/${profile}-allinone-workbench"
  fi
  ln -sfn "$PLUGIN_DIR" "$TARGET_LINK"

  # 3b. Register plugin in profile package.json (non-destructive, preserves all existing plugins)
  PKG_FILE="$PDIR/package.json"
  if [ -f "$PKG_FILE" ]; then
    cp "$PKG_FILE" "$BACKUP_DIR/${profile}-package.json"
  fi
  "$NODE_BIN" -e '
    const fs = require("node:fs");
    const [pkgPath, pluginDir, profile] = process.argv.slice(1);
    let pkg = {
      name: `dsh-profile-${profile}`,
      private: true,
      dependencies: {},
      dsh: { profile: { bundles: ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app"] } }
    };
    if (fs.existsSync(pkgPath)) {
      try { pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")); } catch {}
    }
    pkg.dependencies = pkg.dependencies || {};
    pkg.dependencies["allinone-workbench"] = `link:${pluginDir}`;
    pkg.dsh = pkg.dsh || {};
    pkg.dsh.profile = pkg.dsh.profile || {};
    const bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app"];
    if (!bundles.includes("allinone-workbench")) bundles.push("allinone-workbench");
    pkg.dsh.profile.bundles = bundles;
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");
  ' "$PKG_FILE" "$PLUGIN_DIR" "$profile"

  # 3c. Optionally append workbench-hub MCP server into cordis.patch.yml if absent
  PATCH_FILE="$PDIR/cordis.patch.yml"
  if [ -f "$PATCH_FILE" ]; then
    cp "$PATCH_FILE" "$BACKUP_DIR/${profile}-cordis.patch.yml"
    if ! grep -q "workbench-hub:" "$PATCH_FILE" 2>/dev/null; then
      if grep -q "id: mcp-manager" "$PATCH_FILE" 2>/dev/null; then
        echo "    Note: $profile/cordis.patch.yml already defines mcp-manager; you may add workbench-hub MCP manually if desired."
      else
        cat >> "$PATCH_FILE" <<EOF

- id: mcp-manager
  name: "@deepseek-ai/dsh-mcp-manager"
  config:
    servers:
      workbench-hub:
        transport: stdio
        command: ${NODE_BIN}
        args:
          - ${ROOT}/server/mcp-server.mjs
        enabled: true
EOF
        echo "    Added workbench-hub MCP server to $profile/cordis.patch.yml"
      fi
    fi
  fi
  echo "    Wired profile: $profile -> $PLUGIN_DIR"
done

echo "==> [4/5] Detecting local AI model engines..."
for spec in \
  "omlx:oMLX Local" \
  "agy:Antigravity CLI" \
  "codex:OpenAI Codex CLI" \
  "kiro-cli:AWS Kiro CLI" \
  "claude:Claude Code CLI" \
  "codebuddy:WorkBuddy / CodeBuddy CLI" \
  "opencode:OpenCode CLI" \
  "devin:Devin CLI" \
  "codexbar:CodexBar (live quota probe)"; do
  bin="${spec%%:*}"
  label="${spec#*:}"
  if PATH="$HOME/.local/bin:$HOME/.gemini/bin:$HOME/.volta/bin:/opt/homebrew/bin:/usr/local/bin:$PATH" command -v "$bin" >/dev/null 2>&1; then
    echo "    [FOUND] $label ($bin)"
  else
    echo "    [  -  ] $label ($bin not installed — optional)"
  fi
done

if [ "$SYNC_HARNESS" -eq 1 ]; then
  echo "    Syncing ~/.harness SSOT rules & skills..."
  "$NODE_BIN" "$ROOT/harness/sync-harness.mjs"
else
  if [ ! -e "$HOME/.harness" ]; then
    ln -s "$ROOT/harness" "$HOME/.harness"
    echo "    Linked ~/.harness -> $ROOT/harness"
  fi
  echo "    Tip: Run './scripts/install.sh --sync-harness' if you also want to sync global AGENTS.md & skills across all AI CLIs."
fi

echo "==> [5/5] Running verification smoke-test..."
if [ "$SKIP_VERIFY" -eq 0 ]; then
  "$NODE_BIN" "$PLUGIN_DIR/smoke-test.cjs"
fi

echo ""
echo "Installation complete!"
echo "Next step: Completely quit (Cmd + Q) and reopen DeepSeek Harness, or run 'dsh web'."
echo "Backups saved to: $BACKUP_DIR"
