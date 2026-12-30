#!/usr/bin/env sh
# WingMuse CLI (v0.6.0) — One-Click Installer & Auto-Onboarding (macOS / Linux)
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

echo "🦋 正在安装 WingMuse CLI 0.6.0（SHA-256 完整性校验，暂未附加系统代码签名）..."

META_JSON="$(curl -fsSL "${WM_SITE}/agent-studio/api/cli/downloads/meta")"
TMP_DL="$(mktemp -d)"
trap 'rm -rf "$TMP_DL"' EXIT

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print tolower($1)}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print tolower($1)}'
  elif command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha256 "$1" | awk '{print tolower($NF)}'
  fi
}

expected_sha() {
  esc="$(printf '%s' "$1" | sed 's/[.[\*^$()+?{|]/\\&/g')"
  printf '%s' "$META_JSON" | tr -d '\r\n' | sed -n "s/.*\"${esc}\"[[:space:]]*:[[:space:]]*{[^}]*\"sha256\"[[:space:]]*:[[:space:]]*\"\([0-9a-fA-F]\{64\}\)\".*/\1/p" | tr 'A-F' 'a-f'
}

download_verified() {
  meta_key="$1"
  primary_url="$2"
  fallback_url="$3"
  dest="$4"
  exp="$(expected_sha "$meta_key")"
  if [ -z "$exp" ]; then
    echo "❌ 未获取到 ${meta_key} 的有效 SHA-256 校验值，已中止安装。" >&2
    exit 1
  fi
  tmp_file="${TMP_DL}/${meta_key}"
  ok="0"
  if [ -n "$primary_url" ] && curl -fsSL "$primary_url" -o "$tmp_file" 2>/dev/null; then
    act="$(sha256_file "$tmp_file")"
    if [ -z "$act" ]; then
      echo "❌ 当前环境缺少 SHA-256 校验工具（sha256sum / shasum / openssl），已中止安装。" >&2
      exit 1
    fi
    if [ "$act" = "$exp" ]; then
      ok="1"
    else
      echo "ℹ️ ${meta_key} 主源哈希与站点版本不一致，切换至站点校验镜像..." >&2
    fi
  fi
  if [ "$ok" != "1" ]; then
    curl -fsSL "${WM_SITE}/agent-studio/api/cli/downloads/sha256/${exp}/${meta_key}" -o "$tmp_file" \
      || curl -fsSL "$fallback_url" -o "$tmp_file"
    act="$(sha256_file "$tmp_file")"
    if [ -z "$act" ]; then
      echo "❌ 当前环境缺少 SHA-256 校验工具（sha256sum / shasum / openssl），已中止安装。" >&2
      exit 1
    fi
    if [ "$act" != "$exp" ]; then
      echo "❌ ${meta_key} SHA-256 校验失败（期望 ${exp}，实际 ${act}）" >&2
      exit 1
    fi
  fi
  mv "$tmp_file" "$dest"
}

HAS_NODE18="0"
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  if [ "$NODE_MAJOR" -ge 18 ] 2>/dev/null; then
    HAS_NODE18="1"
  fi
fi

# Download Skill & Command Reference (verified against official WingMuse SHA-256 meta)
download_verified "skill.md" "${WM_REPO_RAW}/skills/wingmuse-cli/SKILL.md" "${WM_SITE}/agent-studio/api/cli/downloads/skill.md" "${WM_RUNTIME}/skills/wingmuse-cli/SKILL.md"
download_verified "commands.md" "${WM_REPO_RAW}/skills/wingmuse-cli/references/commands.md" "${WM_SITE}/agent-studio/api/cli/downloads/commands.md" "${WM_RUNTIME}/skills/wingmuse-cli/references/commands.md"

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
  for mjs in orchestrate.mjs singing.mjs speech.mjs matrix.mjs wingmuse.mjs; do
    download_verified "$mjs" "${WM_REPO_RAW}/bin/${mjs}" "${WM_SITE}/agent-studio/api/cli/downloads/${mjs}" "${WM_RUNTIME}/bin/${mjs}"
  done
  chmod +x "${WM_RUNTIME}/bin/wingmuse.mjs"
  cat > "${BIN_DIR}/wingmuse" <<EOF
#!/usr/bin/env sh
exec node "${WM_RUNTIME}/bin/wingmuse.mjs" "\$@"
EOF
  chmod +x "${BIN_DIR}/wingmuse"
else
  echo "ℹ️ 未检测到 Node.js >= 18，启用零依赖 POSIX Shell 版 WingMuse CLI..."
  download_verified "wingmuse.sh" "" "${WM_SITE}/agent-studio/api/cli/downloads/wingmuse.sh" "${BIN_DIR}/wingmuse"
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
