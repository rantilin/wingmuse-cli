#!/usr/bin/env sh
# WingMuse CLI (v0.3.0) — One-Click Installer & Auto-Onboarding (macOS / Linux)
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/rantilin/wingmuse-cli/main/install.sh | sh
#   curl -fsSL https://raw.githubusercontent.com/rantilin/wingmuse-cli/main/install.sh | sh -s -- --no-onboard
set -eu

WM_SITE="${WINGMUSE_SITE:-https://www.meilinsc.com}"
WM_REPO_RAW="https://raw.githubusercontent.com/rantilin/wingmuse-cli/main"
WM_HOME="${HOME}/.wingmuse"
WM_RUNTIME="${WM_HOME}/cli-runtime"
BIN_DIR="${HOME}/.local/bin"
SKILL_DIR="${HOME}/.agents/skills/wingmuse-cli"

NO_ONBOARD="0"
FORWARD_ARGS=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --no-onboard) NO_ONBOARD="1"; shift ;;
    --site) WM_SITE="$2"; FORWARD_ARGS="${FORWARD_ARGS} --site $2"; shift 2 ;;
    *) FORWARD_ARGS="${FORWARD_ARGS} $1"; shift ;;
  esac
done

WM_SITE="${WM_SITE%/}"
mkdir -p "$BIN_DIR" "$WM_RUNTIME/bin" "$WM_RUNTIME/skills/wingmuse-cli/references" "$SKILL_DIR/references"

echo "🦋 正在安装 WingMuse CLI 0.3.0..."

HAS_NODE18="0"
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  if [ "$NODE_MAJOR" -ge 18 ] 2>/dev/null; then
    HAS_NODE18="1"
  fi
fi

# Download Skill & Command Reference (with automatic fallback to official WingMuse mirror)
curl -fsSL "${WM_REPO_RAW}/skills/wingmuse-cli/SKILL.md" -o "${WM_RUNTIME}/skills/wingmuse-cli/SKILL.md" 2>/dev/null \
  || curl -fsSL "${WM_SITE}/agent-studio/api/cli/downloads/skill.md" -o "${WM_RUNTIME}/skills/wingmuse-cli/SKILL.md"
curl -fsSL "${WM_REPO_RAW}/skills/wingmuse-cli/references/commands.md" -o "${WM_RUNTIME}/skills/wingmuse-cli/references/commands.md" 2>/dev/null \
  || curl -fsSL "${WM_SITE}/agent-studio/api/cli/downloads/commands.md" -o "${WM_RUNTIME}/skills/wingmuse-cli/references/commands.md"

cp "${WM_RUNTIME}/skills/wingmuse-cli/SKILL.md" "${SKILL_DIR}/SKILL.md"
cp "${WM_RUNTIME}/skills/wingmuse-cli/references/commands.md" "${SKILL_DIR}/references/commands.md"

# Sync Skill into mainstream local Agents if present
for ag_dir in "${HOME}/.doubao" "${HOME}/.workbuddy" "${HOME}/.claude" "${HOME}/.codex" "${HOME}/.qwen" "${HOME}/.config/opencode"; do
  if [ -d "$ag_dir" ]; then
    mkdir -p "${ag_dir}/skills/wingmuse-cli/references"
    cp "${SKILL_DIR}/SKILL.md" "${ag_dir}/skills/wingmuse-cli/SKILL.md"
    cp "${SKILL_DIR}/references/commands.md" "${ag_dir}/skills/wingmuse-cli/references/commands.md"
  fi
done

if [ "$HAS_NODE18" = "1" ]; then
  curl -fsSL "${WM_REPO_RAW}/bin/orchestrate.mjs" -o "${WM_RUNTIME}/bin/orchestrate.mjs"
  curl -fsSL "${WM_REPO_RAW}/bin/singing.mjs" -o "${WM_RUNTIME}/bin/singing.mjs"
  curl -fsSL "${WM_REPO_RAW}/bin/wingmuse.mjs" -o "${WM_RUNTIME}/bin/wingmuse.mjs"
  chmod +x "${WM_RUNTIME}/bin/wingmuse.mjs"
  cat > "${BIN_DIR}/wingmuse" <<EOF
#!/usr/bin/env sh
exec node "${WM_RUNTIME}/bin/wingmuse.mjs" "\$@"
EOF
  chmod +x "${BIN_DIR}/wingmuse"
else
  echo "ℹ️ 未检测到 Node.js >= 18，启用零依赖 POSIX Shell 版 WingMuse CLI..."
  curl -fsSL "${WM_SITE}/agent-studio/api/cli/downloads/wingmuse.sh" -o "${BIN_DIR}/wingmuse"
  chmod +x "${BIN_DIR}/wingmuse"
fi

case ":${PATH}:" in
  *":${BIN_DIR}:"*) ;;
  *)
    for rc in "${HOME}/.zshrc" "${HOME}/.bashrc" "${HOME}/.profile"; do
      if [ -f "$rc" ] && ! grep -q "$BIN_DIR" "$rc" 2>/dev/null; then
        printf '\nexport PATH="%s:$PATH"\n' "$BIN_DIR" >> "$rc"
      fi
    done
    export PATH="${BIN_DIR}:${PATH}"
    ;;
esac

echo "✅ WingMuse CLI 已安装至 ${BIN_DIR}/wingmuse"

if [ "$NO_ONBOARD" = "0" ] && [ "$HAS_NODE18" = "1" ]; then
  if [ -n "$FORWARD_ARGS" ]; then
    # shellcheck disable=SC2086
    "${BIN_DIR}/wingmuse" onboard $FORWARD_ARGS
  elif [ -r /dev/tty ] && [ "${CI:-}" != "true" ]; then
    "${BIN_DIR}/wingmuse" onboard </dev/tty
  fi
fi
