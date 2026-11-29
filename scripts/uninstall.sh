#!/usr/bin/env bash
# Clean uninstaller for allinone-workbench (preserves all user data and other DSH plugins)
set -euo pipefail

NODE_BIN="${NODE_BIN:-$(command -v node 2>/dev/null || true)}"
for profile in desktop web; do
  PDIR="$HOME/.dsh/profiles/$profile"
  TARGET_LINK="$PDIR/node_modules/allinone-workbench"
  if [ -L "$TARGET_LINK" ]; then
    rm -f "$TARGET_LINK"
    echo "Removed symlink: $TARGET_LINK"
  fi
  PKG_FILE="$PDIR/package.json"
  if [ -f "$PKG_FILE" ] && [ -n "$NODE_BIN" ]; then
    "$NODE_BIN" -e '
      const fs = require("node:fs");
      const p = process.argv[1];
      const pkg = JSON.parse(fs.readFileSync(p, "utf8"));
      if (pkg.dependencies) delete pkg.dependencies["allinone-workbench"];
      if (Array.isArray(pkg.dsh?.profile?.bundles)) {
        pkg.dsh.profile.bundles = pkg.dsh.profile.bundles.filter((b) => b !== "allinone-workbench");
      }
      fs.writeFileSync(p, JSON.stringify(pkg, null, 2) + "\n", "utf8");
    ' "$PKG_FILE"
    echo "Cleaned bundle reference from: $PKG_FILE"
  fi
done
echo "Uninstalled allinone-workbench from DeepSeek Harness profiles. Restart DSH to take effect."
