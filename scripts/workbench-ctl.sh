#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
NODE_BIN="${NODE_BIN:-$(command -v node 2>/dev/null || true)}"
if [ -z "$NODE_BIN" ] && [ -d "$HOME/.nvm/versions/node" ]; then
  NODE_BIN="$(find "$HOME/.nvm/versions/node" -maxdepth 3 -type f -name node 2>/dev/null | sort -V | tail -n 1 || true)"
fi
if [ -z "$NODE_BIN" ] || [ ! -x "$NODE_BIN" ]; then
  echo "Error: Node.js (>=20) not found in PATH or ~/.nvm" >&2
  exit 1
fi
NODE_DIR="$(dirname "$NODE_BIN")"
PLIST="$HOME/Library/LaunchAgents/com.allinone.workbench-hub.plist"
LOG_DIR="$HOME/.harness/logs"
PID_FILE="$LOG_DIR/workbench-hub.pid"
mkdir -p "$LOG_DIR"

cmd="${1:-status}"

install_launchd() {
  mkdir -p "$HOME/Library/LaunchAgents"
  cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.allinone.workbench-hub</string>
  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN}</string>
    <string>${ROOT}/server/web-server.mjs</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>WORKBENCH_PORT</key>
    <string>4310</string>
    <key>PATH</key>
    <string>${HOME}/.local/bin:${HOME}/.gemini/bin:${NODE_DIR}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${LOG_DIR}/workbench-hub.out.log</string>
  <key>StandardErrorPath</key>
  <string>${LOG_DIR}/workbench-hub.err.log</string>
</dict>
</plist>
EOF
  launchctl bootout "gui/$(id -u)/com.allinone.workbench-hub" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null || launchctl load -w "$PLIST"
  echo "Installed & started launchd service: com.allinone.workbench-hub (http://127.0.0.1:4310)"
}

start_bg() {
  if curl -s --max-time 1 http://127.0.0.1:4310/api/health >/dev/null 2>&1; then
    echo "workbench-hub already running on http://127.0.0.1:4310"
    return 0
  fi
  nohup "$NODE_BIN" "$ROOT/server/web-server.mjs" >"$LOG_DIR/workbench-hub.out.log" 2>"$LOG_DIR/workbench-hub.err.log" &
  echo $! > "$PID_FILE"
  for _ in $(seq 1 15); do
    if curl -s --max-time 1 http://127.0.0.1:4310/api/health >/dev/null 2>&1; then
      echo "Started workbench-hub (PID $(cat "$PID_FILE")) at http://127.0.0.1:4310"
      return 0
    fi
    sleep 0.2
  done
  echo "Failed to start workbench-hub; see $LOG_DIR/workbench-hub.err.log" >&2
  return 1
}

stop_svc() {
  launchctl bootout "gui/$(id -u)/com.allinone.workbench-hub" 2>/dev/null || true
  if [ -f "$PID_FILE" ]; then
    kill "$(cat "$PID_FILE")" 2>/dev/null || true
    rm -f "$PID_FILE"
  fi
  pkill -f "server/web-server.mjs" 2>/dev/null || true
  echo "Stopped workbench-hub"
}

case "$cmd" in
  install-launchd) install_launchd ;;
  start) start_bg ;;
  stop) stop_svc ;;
  restart) stop_svc; start_bg ;;
  status)
    if curl -s --max-time 2 http://127.0.0.1:4310/api/health; then
      echo ""
    else
      echo '{"ok":false,"status":"stopped"}'
      exit 1
    fi
    ;;
  sync) "$NODE_BIN" "$ROOT/harness/sync-harness.mjs" ;;
  *)
    echo "Usage: $0 {start|stop|restart|status|install-launchd|sync}"
    exit 2
    ;;
esac
