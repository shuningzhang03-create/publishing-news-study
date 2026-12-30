#!/bin/bash
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
NODE_BIN="$(command -v node || true)"
if [ -z "$NODE_BIN" ] && [ -x "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node" ]; then
  NODE_BIN="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
fi
if [ -z "$NODE_BIN" ]; then
  echo "请先安装 Node.js 24 或更高版本，再按 README 安装依赖。"
  read -r -p "按回车退出…"
  exit 1
fi
if [ ! -d "$PROJECT_DIR/backend/node_modules" ] || [ ! -f "$PROJECT_DIR/frontend/dist/index.html" ]; then
  echo "首次使用请按照 README 安装依赖，并在 frontend 目录执行 pnpm build。"
  read -r -p "按回车退出…"
  exit 1
fi
cd "$PROJECT_DIR/backend"
echo "网站地址：http://127.0.0.1:${PUBLISHING_PORT:-8011}"
echo "请保持此窗口打开。按 Ctrl+C 可停止服务。"
exec "$NODE_BIN" src/server.js
