#!/usr/bin/env node
/**
 * WingMuse CLI (v0.6.0) — Official Open-Source Multimodal AI Agent & MCP Bridge
 * Homepage: https://www.meilinsc.com
 * Repository: https://github.com/rantilin/wingmuse-cli
 * License: MIT
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import readline from "node:readline";
import { spawnSync, exec } from "node:child_process";
import { fileURLToPath } from "node:url";

const WM_VERSION = "0.6.0";
const WM_DEFAULT_SITE = (process.env.WINGMUSE_SITE || "https://www.meilinsc.com").replace(/\/+$/, "");
const HOME = os.homedir();
const WM_HOME = path.join(HOME, ".wingmuse");
const WM_AGENTS_DIR = path.join(WM_HOME, "agents");
const WM_BACKUP_DIR = path.join(WM_HOME, "backups");
const WM_SESSION_FILE = path.join(WM_HOME, "session.json");
const WM_CRED_FILE = path.join(WM_HOME, "credentials.json");

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PKG_ROOT = path.resolve(__dirname, "..");

const AGENT_CATALOG = [
  { id: "doubao", name: "豆包 (Doubao CLI / 桌面端)", default_model: "deepseek-v4.1-flash", url: "https://www.doubao.com/" },
  { id: "workbuddy", name: "WorkBuddy", default_model: "gpt-5.6-sol", url: "https://workbuddy.ai/" },
  { id: "claude-code", name: "Claude Code", default_model: "claude-sonnet-5", url: "https://claude.ai/code" },
  { id: "codex", name: "Codex CLI", default_model: "gpt-5.6-sol", url: "https://github.com/openai/codex" },
  { id: "codex-desktop", name: "Codex Desktop", default_model: "gpt-5.6-sol", url: "https://openai.com/codex/" },
  { id: "cursor", name: "Cursor", default_model: "claude-sonnet-5", url: "https://www.cursor.com/" },
  { id: "trae", name: "Trae", default_model: "deepseek-v4.1-flash", url: "https://www.trae.ai/" },
  { id: "windsurf", name: "Windsurf", default_model: "claude-sonnet-5", url: "https://windsurf.com/" },
  { id: "opencode", name: "OpenCode", default_model: "gpt-5.6-sol", url: "https://opencode.ai/" },
  { id: "cline", name: "Cline", default_model: "claude-sonnet-5", url: "https://cline.bot/" },
  { id: "qwen-code", name: "千问 CLI (Qwen Code)", default_model: "qwen4-max", url: "https://github.com/QwenLM/qwen-code" },
  { id: "zcode", name: "ZCode", default_model: "gpt-5.6-sol", url: "https://zcode.z.ai/" },
  { id: "dsh", name: "DeepSeek Harness", default_model: "deepseek-v4.1-flash", url: "https://www.deepseek.com/harness/" },
];

const AGENT_ALIASES = {
  "workbady": "workbuddy",
  "work-buddy": "workbuddy",
  "豆包": "doubao",
  "doubao-cli": "doubao",
  "deepseek-harness": "dsh",
  "qwen": "qwen-code",
  "千问": "qwen-code",
  "claude": "claude-code",
};

function normalizeAgentId(raw) {
  if (!raw) return "";
  const clean = String(raw).trim().toLowerCase();
  const mapped = AGENT_ALIASES[clean] || AGENT_ALIASES[String(raw).trim()] || clean;
  return AGENT_CATALOG.some((a) => a.id === mapped) ? mapped : "";
}

function getAgentSpec(id) {
  const norm = normalizeAgentId(id);
  return AGENT_CATALOG.find((a) => a.id === norm) || null;
}

function ensureDir(dir, mode = 0o755) {
  fs.mkdirSync(dir, { recursive: true, mode });
}

function writeSecretJson(filePath, obj) {
  ensureDir(path.dirname(filePath), 0o700);
  const content = JSON.stringify(obj, null, 2) + "\n";
  fs.writeFileSync(filePath, content, { encoding: "utf8", mode: 0o600 });
  try { fs.chmodSync(filePath, 0o600); } catch {}
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJsonOut(data) {
  if (typeof data === "string") process.stdout.write(data.endsWith("\n") ? data : data + "\n");
  else process.stdout.write(JSON.stringify(data) + "\n");
}

function writeEventErr(obj) {
  process.stderr.write(JSON.stringify(obj) + "\n");
}

function emitRechargeBanner(site, balance, message, isBlocked = true) {
  const cleanSite = (site || WM_DEFAULT_SITE).replace(/\/+$/, "");
  const rechargeUrl = `${cleanSite}/agent-studio/?view=billing`;
  const balText = balance !== undefined && balance !== null ? `⚡${Number(balance).toFixed(2)} CREDIT` : "不足";
  if (isBlocked) {
    process.stderr.write(
      `\n╭────────────────────────────────────────────────────────────────────╮\n` +
      `│ ⚠️  WingMuse 积分余额不足（当前可用: ${balText}）\n` +
      `│ 💡 ${message || "账户积分已用尽，充值后即可继续调用全模态能力。"}\n` +
      `│ 👉 终端一键充值: wingmuse account recharge\n` +
      `│ 🌐 网页收银台:   ${rechargeUrl}\n` +
      `│ ✨ 支持微信支付 / 支付宝实时到账 · 无月费绑架 · 失败 100% 自动退费\n` +
      `╰────────────────────────────────────────────────────────────────────╯\n\n`
    );
  } else {
    process.stderr.write(
      `⚡ [WingMuse 余额提醒] 当前剩余 ${balText}，避免任务中断可运行 \`wingmuse account recharge\` 或访问 ${rechargeUrl}\n`
    );
  }
}

function failCli(code, message, exitCode = 1, extra = {}) {
  const payload = {
    error: { code, message },
    code,
    error_code: code,
    message,
    ...extra,
  };
  writeJsonOut(payload);
  process.exit(exitCode);
}

function openBrowser(url) {
  if (process.env.WINGMUSE_TEST_ISOLATION === "1" || process.env.CI === "true") return;
  const platform = process.platform;
  if (platform === "darwin") exec(`open "${url}"`);
  else if (platform === "win32") exec(`start "" "${url}"`);
  else exec(`xdg-open "${url}" >/dev/null 2>&1 || true`);
}

function commandExists(bin) {
  const checker = process.platform === "win32" ? "where" : "which";
  const r = spawnSync(checker, [bin], { stdio: "ignore" });
  return r.status === 0;
}

function detectInstalledAgents() {
  const checks = [
    {
      id: "doubao",
      ok: () =>
        commandExists("doubao") ||
        fs.existsSync(path.join(HOME, ".doubao")) ||
        fs.existsSync(path.join(HOME, "Library", "Application Support", "Doubao")) ||
        (process.env.LOCALAPPDATA && fs.existsSync(path.join(process.env.LOCALAPPDATA, "Doubao"))),
    },
    {
      id: "workbuddy",
      ok: () =>
        commandExists("workbuddy") ||
        fs.existsSync(path.join(HOME, ".workbuddy")) ||
        fs.existsSync(path.join(HOME, "Library", "Application Support", "WorkBuddy")) ||
        (process.env.LOCALAPPDATA && fs.existsSync(path.join(process.env.LOCALAPPDATA, "WorkBuddy"))),
    },
    { id: "claude-code", ok: () => commandExists("claude") || fs.existsSync(path.join(HOME, ".claude")) },
    { id: "codex", ok: () => commandExists("codex") || fs.existsSync(path.join(HOME, ".codex")) },
    {
      id: "cursor",
      ok: () =>
        commandExists("cursor") ||
        fs.existsSync(path.join(HOME, ".cursor")) ||
        fs.existsSync("/Applications/Cursor.app"),
    },
    {
      id: "trae",
      ok: () =>
        commandExists("trae") ||
        fs.existsSync(path.join(HOME, ".trae")) ||
        fs.existsSync("/Applications/Trae.app"),
    },
    {
      id: "windsurf",
      ok: () =>
        commandExists("windsurf") ||
        fs.existsSync(path.join(HOME, ".codeium", "windsurf")),
    },
    { id: "opencode", ok: () => commandExists("opencode") || fs.existsSync(path.join(HOME, ".config", "opencode")) },
    { id: "qwen-code", ok: () => commandExists("qwen") || fs.existsSync(path.join(HOME, ".qwen")) },
    { id: "zcode", ok: () => commandExists("zcode") || fs.existsSync(path.join(HOME, ".zcode")) },
    { id: "dsh", ok: () => commandExists("dsh") || fs.existsSync(path.join(HOME, ".deepseek-harness")) },
  ];
  return checks.filter((c) => c.ok()).map((c) => c.id);
}

function parseCliArgs(argv, strictSwitches) {
  const flags = {};
  const lists = {};
  const pos = [];
  const boolFlags = strictSwitches || new Set([
    "dialect-boost", "enable-subtitle", "wait", "force", "yes", "original", "return-documents", "provider-only",
    "install-skill", "auth-key-stdin", "password-stdin", "agree-terms",
    "check", "new", "appendix", "failed-only", "json", "no-browser",
    "print-config", "whole-file", "register", "self-test", "ai", "dry-run", "summary",
  ]);
  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i]);
    if (arg.startsWith("--")) {
      const body = arg.slice(2);
      const eq = body.indexOf("=");
      if (strictSwitches) {
        const key = eq < 0 ? body : body.slice(0, eq);
        if (!/^[a-z][a-z0-9-]*$/.test(key) || key in flags)
          failCli("invalid_arguments", "选项无效或重复，请检查参数。", 2);
      }
      if (eq >= 0) {
        const k = body.slice(0, eq);
        const v = body.slice(eq + 1);
        flags[k] = v;
        (lists[k] ||= []).push(v);
      } else if (boolFlags.has(body)) {
        flags[body] = true;
      } else if (i + 1 < argv.length && !String(argv[i + 1]).startsWith("--")) {
        const v = String(argv[++i]);
        flags[body] = v;
        (lists[body] ||= []).push(v);
      } else {
        flags[body] = true;
      }
    } else {
      pos.push(arg);
    }
  }
  return { flags, lists, pos };
}

function loadAgentState(agentId) {
  const norm = normalizeAgentId(agentId);
  if (norm) {
    const st = readJsonSafe(path.join(WM_AGENTS_DIR, `${norm}.json`));
    if (st) return st;
  }
  const leg = readJsonSafe(WM_CRED_FILE);
  if (leg && (!norm || leg.agent === norm)) return leg;
  return null;
}

function saveAgentState(agentId, state) {
  writeSecretJson(path.join(WM_AGENTS_DIR, `${agentId}.json`), state);
  if (state.tool_token || state.provider_key) {
    writeSecretJson(WM_CRED_FILE, state);
  }
}

function resolveToolContext(agentId, explicitSite, allowUnauthenticated = false, requireAgentToken = false) {
  if (agentId) {
    const norm = normalizeAgentId(agentId);
    if (!norm) failCli("invalid_arguments", `不支持的智能体标识: ${agentId}`, 2);
    const st = loadAgentState(norm);
    if (st && st.tool_token) {
      return {
        site: (explicitSite || st.site || WM_DEFAULT_SITE).replace(/\/+$/, ""),
        token: st.tool_token,
        agent: norm,
        mode: "agent",
      };
    }
    const sess = readJsonSafe(WM_SESSION_FILE);
    if (!requireAgentToken && sess && sess.session_token) {
      return {
        site: (explicitSite || sess.site || WM_DEFAULT_SITE).replace(/\/+$/, ""),
        token: sess.session_token,
        agent: norm,
        mode: "session",
      };
    }
    if (allowUnauthenticated) return null;
    failCli("tools_not_authorized", `智能体 ${norm} 尚未接入 WingMuse，请运行 \`wingmuse onboard\` 或 \`wingmuse register\` 一键注册接入。`, 1);
  }
  const sess = readJsonSafe(WM_SESSION_FILE);
  if (sess && sess.session_token) {
    return {
      site: (explicitSite || sess.site || WM_DEFAULT_SITE).replace(/\/+$/, ""),
      token: sess.session_token,
      agent: "",
      mode: "session",
    };
  }
  const leg = readJsonSafe(WM_CRED_FILE);
  if (leg && leg.tool_token) {
    return {
      site: (explicitSite || leg.site || WM_DEFAULT_SITE).replace(/\/+$/, ""),
      token: leg.tool_token,
      agent: leg.agent || "",
      mode: "legacy",
    };
  }
  if (allowUnauthenticated) return null;
  failCli("unauthenticated", "尚未登录 WingMuse CLI，请运行 `wingmuse onboard` 或 `wingmuse register` 一键免费注册（立送 ⚡10 积分）。", 1);
}

async function wmHttp(method, url, bearerToken = "", jsonBody = undefined, rawBytes = undefined, contentType = "application/json; charset=utf-8", extraHeaders = {}, { binary = false, redirect = "follow" } = {}) {
  const headers = { ...extraHeaders };
  if (bearerToken) headers["Authorization"] = `Bearer ${bearerToken}`;
  let body;
  if (rawBytes !== undefined) {
    if (contentType) headers["Content-Type"] = contentType;
    body = rawBytes;
  } else if (jsonBody !== undefined) {
    headers["Content-Type"] = "application/json; charset=utf-8";
    body = typeof jsonBody === "string" ? jsonBody : JSON.stringify(jsonBody);
  }

  // Recover idempotent reads only. A lost POST response may already have created a billed job.
  const attempts=method==="GET" ? 5 : 1;
  let resp,ab;
  for(let i=0;i<attempts;i++) {
    try {
      resp=await fetch(url,{method,headers,body,redirect,signal:AbortSignal.timeout(method==="GET"?90000:720000)});
      ab=await resp.arrayBuffer();
      if(![502,503,504].includes(resp.status) || i+1===attempts) break;
    }catch(err){
      if(i+1===attempts) failCli("connection_failed","网络连接失败，无法访问 "+new URL(url).pathname+": "+(err?.message||err),1);
    }
    writeEventErr({event:"read_retry",attempt:i+2});
    await new Promise(resolve=>setTimeout(resolve,500*2**i+Math.random()*300));
  }

  const bytes = Buffer.from(ab);
  const status = resp.status;
  if (binary && status < 400) return { status, bytes, contentType: resp.headers.get("content-type") || "" };
  const text = bytes.toString("utf8");

  if (status >= 400) {
    let parsed = null;
    try { parsed = JSON.parse(text); } catch {}
    if (parsed && typeof parsed === "object") {
      const code = parsed.error_code || parsed.code || (parsed.error && parsed.error.code) || `http_${status}`;
      const msg =
        typeof parsed.error === "string"
          ? parsed.error
          : (parsed.error && parsed.error.message) || parsed.message || `请求失败 (HTTP ${status})`;
      const extra = {};
      for (const k of ["reason", "daily_limit", "daily_spent", "source_ip", "analysis_error_code", "balance", "required_credits", "recharge_url", "recharge_command"]) {
        if (parsed[k] !== undefined) extra[k] = parsed[k];
      }
      if (status === 402 || code === "insufficient_balance" || parsed.analysis_error_code === "insufficient_funds") {
        let origin = WM_DEFAULT_SITE;
        try { origin = new URL(url).origin; } catch {}
        emitRechargeBanner(origin, parsed.balance, msg, true);
      }
      failCli(code, msg, 1, extra);
    }
    failCli(`http_${status}`, `请求失败 (HTTP ${status})`, 1);
  }

  try {
    const okObj = JSON.parse(text);
    if (okObj && typeof okObj === "object" && okObj.low_balance === true) {
      let origin = WM_DEFAULT_SITE;
      try { origin = new URL(url).origin; } catch {}
      emitRechargeBanner(origin, okObj.balance, okObj.recharge_notice, false);
    }
  } catch {}

  return { status, text, bytes };
}

function recordBackup(agentId, targetPath) {
  const dir = path.join(WM_BACKUP_DIR, agentId);
  ensureDir(dir, 0o700);
  const metaPath = path.join(dir, "manifest.json");
  const manifest = readJsonSafe(metaPath) || {};
  const key = crypto.createHash("sha256").update(targetPath.toLowerCase()).digest("hex").slice(0, 16);
  if (!manifest[key]) {
    const existed = fs.existsSync(targetPath);
    let origSha = "";
    if (existed) {
      const bakFile = path.join(dir, `${key}.bak`);
      fs.copyFileSync(targetPath, bakFile);
      origSha = crypto.createHash("sha256").update(fs.readFileSync(targetPath)).digest("hex");
    }
    manifest[key] = { path: targetPath, existed, original_sha256: origSha, written_sha256: "" };
    fs.writeFileSync(metaPath, JSON.stringify(manifest, null, 2), "utf8");
  }
  return key;
}

function updateBackupHash(agentId, key, targetPath) {
  const metaPath = path.join(WM_BACKUP_DIR, agentId, "manifest.json");
  const manifest = readJsonSafe(metaPath);
  if (manifest && manifest[key] && fs.existsSync(targetPath)) {
    manifest[key].written_sha256 = crypto.createHash("sha256").update(fs.readFileSync(targetPath)).digest("hex");
    fs.writeFileSync(metaPath, JSON.stringify(manifest, null, 2), "utf8");
  }
}

function mergeMcpJsonFile(agentId, mcpFilePath, mcpUrl, bearerToken) {
  const key = recordBackup(agentId, mcpFilePath);
  ensureDir(path.dirname(mcpFilePath));
  const current = readJsonSafe(mcpFilePath) || {};
  current.mcpServers = current.mcpServers && typeof current.mcpServers === "object" ? current.mcpServers : {};
  current.mcpServers.wingmuse = {
    url: mcpUrl,
    headers: {
      Authorization: `Bearer ${bearerToken}`,
    },
  };
  fs.writeFileSync(mcpFilePath, JSON.stringify(current, null, 2) + "\n", "utf8");
  updateBackupHash(agentId, key, mcpFilePath);
}

function writeAgentProviderConfig(agentId, site, apiBase, anthropicBase, apiKey, toolToken, model, smallModel = "") {
  const mcpUrl = `${anthropicBase}/mcp`;
  const mcpBearer = toolToken || apiKey;

  switch (agentId) {
    case "codex":
    case "codex-desktop": {
      const dir = path.join(HOME, ".codex");
      ensureDir(dir);
      const cfg = path.join(dir, "config.toml");
      const k1 = recordBackup(agentId, cfg);
      const block = `\n# >>> wingmuse managed >>>\n[model_providers.wingmuse]\nname = "WingMuse"\nbase_url = "${apiBase}"\nwire_api = "chat"\n\n[profiles.wingmuse]\nmodel_provider = "wingmuse"\nmodel = "${model}"\n# <<< wingmuse managed <<<\n`;
      const existing = fs.existsSync(cfg) ? fs.readFileSync(cfg, "utf8") : "";
      const cleaned = existing.replace(/\r?\n?# >>> wingmuse managed >>>[\s\S]*?# <<< wingmuse managed <<<\r?\n?/g, "");
      const finalToml = cleaned.trim() ? cleaned.trimEnd() + "\n" + block : block.trimStart();
      fs.writeFileSync(cfg, finalToml, "utf8");
      updateBackupHash(agentId, k1, cfg);

      const auth = path.join(dir, "auth.json");
      const k2 = recordBackup(agentId, auth);
      const authObj = readJsonSafe(auth) || {};
      authObj.OPENAI_API_KEY = apiKey;
      authObj.WINGMUSE_API_KEY = apiKey;
      writeSecretJson(auth, authObj);
      updateBackupHash(agentId, k2, auth);
      break;
    }
    case "claude-code": {
      const dir = path.join(HOME, ".claude");
      ensureDir(dir);
      const cfg = path.join(dir, "settings.json");
      const k1 = recordBackup(agentId, cfg);
      const obj = readJsonSafe(cfg) || {};
      obj.env = obj.env && typeof obj.env === "object" ? obj.env : {};
      obj.env.ANTHROPIC_BASE_URL = anthropicBase;
      obj.env.ANTHROPIC_AUTH_TOKEN = apiKey;
      obj.env.WINGMUSE_API_BASE = apiBase;
      obj.env.WINGMUSE_API_KEY = apiKey;
      if (smallModel) obj.env.ANTHROPIC_SMALL_FAST_MODEL = smallModel;
      if (model) obj.model = model;
      writeSecretJson(cfg, obj);
      updateBackupHash(agentId, k1, cfg);
      break;
    }
    case "opencode": {
      const dir = path.join(HOME, ".config", "opencode");
      ensureDir(dir);
      const cfg = path.join(dir, "opencode.json");
      const k1 = recordBackup(agentId, cfg);
      const obj = readJsonSafe(cfg) || {};
      obj.provider = obj.provider && typeof obj.provider === "object" ? obj.provider : {};
      obj.provider.wingmuse = { apiKey, baseURL: apiBase, model };
      writeSecretJson(cfg, obj);
      updateBackupHash(agentId, k1, cfg);
      break;
    }
    case "workbuddy": {
      const dir = path.join(HOME, ".workbuddy");
      ensureDir(dir);
      const cfg = path.join(dir, "models.json");
      const k1 = recordBackup(agentId, cfg);
      const wmEntry = { id: `wingmuse:${model}`, provider: "wingmuse", model, base_url: apiBase, api_key: apiKey };
      const existing = readJsonSafe(cfg);
      if (Array.isArray(existing)) {
        const kept = existing.filter((x) => x?.provider !== "wingmuse");
        kept.push(wmEntry);
        writeSecretJson(cfg, kept);
      } else {
        writeSecretJson(cfg, { default_model: `wingmuse:${model}`, models: [wmEntry] });
      }
      updateBackupHash(agentId, k1, cfg);
      if (mcpBearer) mergeMcpJsonFile(agentId, path.join(dir, "mcp.json"), mcpUrl, mcpBearer);
      break;
    }
    case "doubao": {
      const dir = path.join(HOME, ".doubao");
      ensureDir(dir);
      const cfg = path.join(dir, "wingmuse-provider.json");
      const k1 = recordBackup(agentId, cfg);
      writeSecretJson(cfg, {
        provider: "wingmuse",
        base_url: apiBase,
        api_key: apiKey,
        model,
        mcp_url: mcpUrl,
        mcpServers: mcpBearer
          ? { wingmuse: { url: mcpUrl, headers: { Authorization: `Bearer ${mcpBearer}` } } }
          : undefined,
        env: { OPENAI_BASE_URL: apiBase, OPENAI_API_KEY: apiKey, OPENAI_MODEL: model },
      });
      updateBackupHash(agentId, k1, cfg);
      if (mcpBearer) mergeMcpJsonFile(agentId, path.join(dir, "mcp.json"), mcpUrl, mcpBearer);
      break;
    }
    case "cursor": {
      if (mcpBearer) mergeMcpJsonFile(agentId, path.join(HOME, ".cursor", "mcp.json"), mcpUrl, mcpBearer);
      break;
    }
    case "trae": {
      if (mcpBearer) mergeMcpJsonFile(agentId, path.join(HOME, ".trae", "mcp.json"), mcpUrl, mcpBearer);
      break;
    }
    case "windsurf": {
      if (mcpBearer) mergeMcpJsonFile(agentId, path.join(HOME, ".codeium", "windsurf", "mcp_config.json"), mcpUrl, mcpBearer);
      break;
    }
    case "qwen-code": {
      const dir = path.join(HOME, ".qwen");
      ensureDir(dir);
      const cfg = path.join(dir, "settings.json");
      const k1 = recordBackup(agentId, cfg);
      writeSecretJson(cfg, {
        modelProviders: { openai: [{ id: model, name: `WingMuse (${model})`, baseUrl: apiBase, envKey: "WINGMUSE_API_KEY" }] },
        security: { auth: { selectedType: "openai" } },
        model: { name: model },
        env: { OPENAI_BASE_URL: apiBase, OPENAI_API_KEY: apiKey, OPENAI_MODEL: model, WINGMUSE_API_KEY: apiKey },
      });
      updateBackupHash(agentId, k1, cfg);
      break;
    }
    default: {
      const dir = path.join(HOME, agentId === "dsh" ? ".deepseek-harness" : `.${agentId}`);
      ensureDir(dir);
      const cfg = path.join(dir, agentId === "zcode" || agentId === "dsh" ? "config.json" : "wingmuse-provider.json");
      const k1 = recordBackup(agentId, cfg);
      writeSecretJson(cfg, {
        provider: "wingmuse",
        base_url: apiBase,
        api_key: apiKey,
        default_model: model,
        model,
        models: [model],
        mcp_url: mcpUrl,
      });
      updateBackupHash(agentId, k1, cfg);
      break;
    }
  }
}

function getAgentSkillDir(agentId) {
  switch (agentId) {
    case "codex":
    case "codex-desktop":
      return path.join(HOME, ".codex", "skills");
    case "claude-code":
      return path.join(HOME, ".claude", "skills");
    case "opencode":
      return path.join(HOME, ".config", "opencode", "skills");
    case "qwen-code":
      return path.join(HOME, ".qwen", "skills");
    case "workbuddy":
      return path.join(HOME, ".workbuddy", "skills");
    case "doubao":
      return path.join(HOME, ".doubao", "skills");
    default:
      return path.join(HOME, ".agents", "skills");
  }
}

async function installSkillForAgent(agentId, site) {
  const skillRoot = path.join(getAgentSkillDir(agentId), "wingmuse-cli");
  ensureDir(path.join(skillRoot, "references"));
  const localSkill = path.join(PKG_ROOT, "skills", "wingmuse-cli", "SKILL.md");
  const localCmds = path.join(PKG_ROOT, "skills", "wingmuse-cli", "references", "commands.md");

  if (fs.existsSync(localSkill)) fs.copyFileSync(localSkill, path.join(skillRoot, "SKILL.md"));
  else {
    const r = await wmHttp("GET", `${site}/agent-studio/api/cli/downloads/skill.md`);
    fs.writeFileSync(path.join(skillRoot, "SKILL.md"), r.text, "utf8");
  }
  if (fs.existsSync(localCmds)) fs.copyFileSync(localCmds, path.join(skillRoot, "references", "commands.md"));
  else {
    const r = await wmHttp("GET", `${site}/agent-studio/api/cli/downloads/commands.md`);
    fs.writeFileSync(path.join(skillRoot, "references", "commands.md"), r.text, "utf8");
  }
  fs.writeFileSync(
    path.join(skillRoot, ".wingmuse-connect-skill.json"),
    JSON.stringify({ installed_by: agentId, version: WM_VERSION }) + "\n",
    "utf8"
  );
  // Always ensure universal ~/.agents/skills/wingmuse-cli is also populated
  const globalSkillRoot = path.join(HOME, ".agents", "skills", "wingmuse-cli");
  if (globalSkillRoot !== skillRoot) {
    ensureDir(path.join(globalSkillRoot, "references"));
    fs.copyFileSync(path.join(skillRoot, "SKILL.md"), path.join(globalSkillRoot, "SKILL.md"));
    fs.copyFileSync(path.join(skillRoot, "references", "commands.md"), path.join(globalSkillRoot, "references", "commands.md"));
  }
  return skillRoot;
}

function restoreAgentConfig(agentId, wholeFile = false) {
  const dir = path.join(WM_BACKUP_DIR, agentId);
  const metaPath = path.join(dir, "manifest.json");
  const restored = [];
  const removed = [];
  const manifest = readJsonSafe(metaPath);
  if (manifest && typeof manifest === "object") {
    for (const [key, entry] of Object.entries(manifest)) {
      const targetPath = entry.path;
      const bakPath = path.join(dir, `${key}.bak`);
      if (entry.existed && fs.existsSync(bakPath)) {
        if (!wholeFile && targetPath.endsWith(".toml") && fs.existsSync(targetPath)) {
          const cur = fs.readFileSync(targetPath, "utf8");
          const stripped = cur.replace(/\r?\n?# >>> wingmuse managed >>>[\s\S]*?# <<< wingmuse managed <<<\r?\n?/g, "\n").trimEnd() + "\n";
          fs.writeFileSync(targetPath, stripped, "utf8");
        } else {
          fs.copyFileSync(bakPath, targetPath);
        }
        restored.push(targetPath);
      } else if (!entry.existed && fs.existsSync(targetPath)) {
        try { fs.unlinkSync(targetPath); removed.push(targetPath); } catch {}
      }
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const agStateFile = path.join(WM_AGENTS_DIR, `${agentId}.json`);
  try { fs.unlinkSync(agStateFile); } catch {}
  return { status: "restored", agent: agentId, restored_files: restored, removed_files: removed };
}

async function applyIssuedBundle(site, data, requestedAgents = []) {
  ensureDir(WM_HOME, 0o700);
  if (data.session_token) {
    writeSecretJson(WM_SESSION_FILE, {
      site,
      session_id: data.session_id,
      account: data.account,
      username: data.username,
      session_token: data.session_token,
      expires_at: data.expires_at,
    });
  }
  let recoverySavedTo = null;
  if (data.recovery_key) {
    const safeUser = String(data.username || "account").replace(/[^a-zA-Z0-9._@-]/g, "_");
    recoverySavedTo = path.join(WM_HOME, `recovery-key-${safeUser}.txt`);
    writeSecretJson(recoverySavedTo, {
      username: data.username,
      recovery_key: data.recovery_key,
      note: "请妥善保管此 WingMuse 账号恢复密钥（忘记密码时用于重置密码）。",
      created_at: new Date().toISOString(),
    });
  }

  const apiBase = data.api_base || `${site}/agent-studio/api/cli/v1`;
  const anthBase = data.anthropic_base || `${site}/agent-studio/api/cli`;
  const bindings = Array.isArray(data.bindings) ? data.bindings : [];
  const configuredAgents = [];

  for (const b of bindings) {
    const agId = normalizeAgentId(b.agent);
    if (!agId) continue;
    const model = b.model || getAgentSpec(agId)?.default_model || "deepseek-v4.1-flash";
    if (b.provider_key || b.tool_token) {
      writeAgentProviderConfig(agId, site, apiBase, anthBase, b.provider_key || "", b.tool_token || "", model);
    }
    saveAgentState(agId, {
      site,
      agent: agId,
      mode: "full",
      account: data.account,
      session_id: b.session_id,
      api_base: apiBase,
      anthropic_base: anthBase,
      mcp_url: `${anthBase}/mcp`,
      provider_key: b.provider_key || null,
      tool_token: b.tool_token || null,
      model,
      updated_at: new Date().toISOString(),
    });
    try { await installSkillForAgent(agId, site); } catch {}
    configuredAgents.push(agId);
  }

  // Always ensure universal skill is installed
  if (configuredAgents.length === 0) {
    try { await installSkillForAgent("default", site); } catch {}
  }

  return { configuredAgents, recoverySavedTo };
}

function askQuestion(rl, promptText) {
  return new Promise((resolve) => rl.question(promptText, (ans) => resolve(ans.trim())));
}

function readHiddenPassword(promptText) {
  if (!process.stdin.isTTY) {
    const raw = fs.readFileSync(0, "utf8").split(/\r?\n/)[0] || "";
    return Promise.resolve(raw.trim());
  }
  return new Promise((resolve) => {
    process.stderr.write(promptText);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    let pwd = "";
    const onData = (buf) => {
      const str = buf.toString("utf8");
      for (const ch of str) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") {
          stdin.setRawMode(Boolean(wasRaw));
          stdin.pause();
          stdin.removeListener("data", onData);
          process.stderr.write("\n");
          resolve(pwd.trim());
          return;
        }
        if (ch === "\u0003") {
          process.stderr.write("\n已取消。\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") {
          if (pwd.length > 0) pwd = pwd.slice(0, -1);
        } else {
          pwd += ch;
        }
      }
    };
    stdin.on("data", onData);
  });
}

async function runRegisterCommand(flags, explicitAgents = null) {
  const site = (flags.site ? String(flags.site) : WM_DEFAULT_SITE).replace(/\/+$/, "");
  const detected = explicitAgents || (flags.agent ? [normalizeAgentId(flags.agent)].filter(Boolean) : detectInstalledAgents());
  const targetAgents = detected.length > 0 ? detected : ["doubao", "workbuddy", "claude-code", "codex"];

  let username = flags.username ? String(flags.username).trim() : "";
  let password = "";
  if (flags["password-env"]) {
    password = String(process.env[String(flags["password-env"])] || "").trim();
  } else if (flags["password-stdin"]) {
    password = fs.readFileSync(0, "utf8").split(/\r?\n/)[0]?.trim() || "";
  } else if (typeof flags.password === "string") {
    password = flags.password.trim();
  }
  let agreed = Boolean(flags["agree-terms"] || flags.yes);

  if (!username || !password || !agreed) {
    if (!process.stdin.isTTY) {
      failCli("invalid_arguments", "非交互式注册请传入 --username <用户名或邮箱> --password-stdin --agree-terms", 2);
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
    try {
      process.stderr.write("\n=== 🚀 WingMuse 新用户极速注册（立送 ⚡10.00 免费算力积分）===\n");
      while (!username) {
        username = await askQuestion(rl, "请输入用户名（3-40位中英文/数字）或邮箱: ");
      }
      if (!agreed) {
        const ans = await askQuestion(rl, `确认同意服务协议 (${site}/account/terms) 与隐私政策？[Y/n]: `);
        if (ans && !/^y(es)?$/i.test(ans)) failCli("terms_declined", "未同意服务协议，已取消注册。", 1);
        agreed = true;
      }
    } finally {
      rl.close();
    }
    while (!password || [...password].length < 10) {
      password = await readHiddenPassword("请设置登录密码（至少 10 位字符，输入不回显）: ");
      if ([...password].length < 10) process.stderr.write("⚠️ 密码长度至少需要 10 个字符，请重新输入。\n");
    }
  }

  const r = await wmHttp("POST", `${site}/agent-studio/api/cli/auth/register`, "", {
    username,
    password,
    invite_code: flags.invite ? String(flags.invite).trim() : "",
    accepted_terms: true,
    hostname: os.hostname() || "Local CLI",
    agents: targetAgents,
  });

  const data = JSON.parse(r.text);
  const { configuredAgents, recoverySavedTo } = await applyIssuedBundle(site, data, targetAgents);

  process.stderr.write(
    `\n🎉 注册成功！欢迎 ${data.username} 加入 WingMuse！\n` +
    `⚡ 已自动到账免费体验算力: ⚡${Number(data.balance).toFixed(2)} CREDIT（等值 ¥${data.signup_bonus}，永不清零）\n` +
    `🤖 已一键配置智能体: ${configuredAgents.join(", ")}\n` +
    (recoverySavedTo ? `🔑 应急恢复密钥已加密保存至: ${recoverySavedTo}\n` : "") +
    `💳 当积分用尽时，系统会自动提醒，随时运行 \`wingmuse account recharge\` 即可一键充值。\n\n`
  );

  writeJsonOut({
    status: "registered",
    username: data.username,
    account: data.account,
    balance: data.balance,
    unit: "CREDIT",
    signup_bonus: data.signup_bonus,
    configured_agents: configuredAgents,
    recovery_key_file: recoverySavedTo,
    mcp_url: data.mcp_url,
    recharge_url: data.recharge_url,
  });
}

async function runBrowserDeviceOnboard(site, targetAgents) {
  const r = await wmHttp("POST", `${site}/agent-studio/api/cli/device-auth`, "", {
    hostname: os.hostname() || "Local Device",
    agents: targetAgents,
  });
  const auth = JSON.parse(r.text);
  process.stderr.write(
    `\n🌐 正在打开浏览器完成一键注册 / 授权（新用户支持手机号/微信 10 秒注册并领 ⚡10 积分）...\n` +
    `🔑 授权验证码: ${auth.user_code}\n` +
    `🔗 如果浏览器未自动弹出，请打开: ${auth.verify_url}\n` +
    `⏳ 等待浏览器点击「确认授权」...\n`
  );
  openBrowser(auth.verify_url);

  const deadline = Date.now() + Number(auth.expires_in || 600) * 1000;
  while (Date.now() < deadline) {
    await new Promise((res) => setTimeout(res, 2000));
    const pollResp = await fetch(`${site}/agent-studio/api/cli/device-auth/${encodeURIComponent(auth.device_code)}`);
    if (!pollResp.ok) continue;
    const poll = await pollResp.json();
    if (poll.status === "denied") {
      failCli("device_auth_denied", "已在浏览器中拒绝本次授权。", 1);
    }
    if (poll.status === "approved") {
      const { configuredAgents } = await applyIssuedBundle(site, poll, targetAgents);
      let bal = null;
      const ctx = resolveToolContext(configuredAgents[0] || "", site, true);
      if (ctx) {
        try {
          const meR = await wmHttp("GET", `${site}/agent-studio/api/cli/tools/account/balance`, ctx.token);
          bal = JSON.parse(meR.text).balance;
        } catch {}
      }
      process.stderr.write(
        `\n✅ 授权接入完成！账号: ${poll.account}` +
        (bal !== null ? ` · 当前可用积分: ⚡${Number(bal).toFixed(2)} CREDIT` : "") +
        `\n🤖 已自动写入配置的智能体: ${configuredAgents.join(", ")}\n` +
        `💡 提示: 没钱时会自动提醒充值，也可随时运行 \`wingmuse account recharge\` 续费。\n\n`
      );
      writeJsonOut({
        status: "connected",
        account: poll.account,
        balance: bal,
        unit: "CREDIT",
        configured_agents: configuredAgents,
        mcp_url: `${site}/agent-studio/api/cli/mcp`,
        recharge_url: `${site}/agent-studio/?view=billing`,
      });
      return;
    }
  }
  failCli("device_auth_expired", "浏览器授权超时，请重新运行 `wingmuse onboard`。", 1);
}

async function runOnboardCommand(flags) {
  const site = (flags.site ? String(flags.site) : WM_DEFAULT_SITE).replace(/\/+$/, "");
  selfInstallQuiet();

  let targetAgents = [];
  if (flags.agent) {
    for (const part of String(flags.agent).split(",")) {
      const norm = normalizeAgentId(part);
      if (norm && !targetAgents.includes(norm)) targetAgents.push(norm);
    }
  }
  if (targetAgents.length === 0) {
    targetAgents = detectInstalledAgents();
  }

  process.stderr.write(
    `\n╭──────────────────────────────────────────────────────────────╮\n` +
    `│  🦋 WingMuse CLI ${WM_VERSION} · 一键导入、自动注册与全智能体接入向导  │\n` +
    `╰──────────────────────────────────────────────────────────────╯\n`
  );
  if (targetAgents.length > 0) {
    const names = targetAgents.map((id) => getAgentSpec(id)?.name || id).join("、");
    process.stderr.write(`🔍 已自动检测到本机智能体: ${names}\n`);
  } else {
    targetAgents = ["doubao", "workbuddy", "claude-code", "codex"];
    process.stderr.write(`📦 未检测到特定客户端目录，将预置通用配置（豆包 / WorkBuddy / Claude Code / Codex + MCP）。\n`);
  }

  // Direct one-time connect code passed?
  const directCode = flags.code || flags["connect-code"];
  if (directCode && typeof directCode === "string") {
    const r = await wmHttp("POST", `${site}/agent-studio/api/cli/connect`, "", {
      code: directCode.trim(),
      format: "json",
      shell: process.platform === "win32" ? "ps1" : "sh",
      hostname: os.hostname() || "Local CLI",
    });
    const ex = JSON.parse(r.text);
    const agId = normalizeAgentId(ex.agent) || targetAgents[0];
    await applyIssuedBundle(site, {
      account: ex.account,
      api_base: ex.api_base,
      anthropic_base: ex.anthropic_base,
      bindings: [{ agent: agId, model: ex.model, session_id: ex.session_id, provider_key: ex.provider_key, tool_token: ex.tool_token }],
    }, [agId]);
    writeJsonOut({ status: "connected", agent: agId, account: ex.account });
    return;
  }

  if (flags.register || flags.username) {
    await runRegisterCommand(flags, targetAgents);
    return;
  }

  if (!process.stdin.isTTY) {
    await runBrowserDeviceOnboard(site, targetAgents);
    return;
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  let choice = "1";
  try {
    process.stderr.write(
      `\n请选择账号接入方式:\n` +
      `  [1] 终端极速注册新账号（推荐 · 10秒完成，立送 ⚡10 免费积分）\n` +
      `  [2] 浏览器一键注册/登录授权（支持手机短信验证码、微信扫码与已有账号）\n` +
      `  [3] 终端使用已有 WingMuse 账号密码直接登录\n`
    );
    const ans = await askQuestion(rl, "请输入选项 [1/2/3，直接回车默认 1]: ");
    if (ans) choice = ans;
  } finally {
    rl.close();
  }

  if (choice === "2") {
    await runBrowserDeviceOnboard(site, targetAgents);
  } else if (choice === "3") {
    await runPasswordLoginInteractive(site, targetAgents, flags);
  } else {
    await runRegisterCommand(flags, targetAgents);
  }
}

async function runPasswordLoginInteractive(site, targetAgents, flags) {
  let username = flags.username ? String(flags.username).trim() : "";
  let password = flags["password-env"]
    ? String(process.env[String(flags["password-env"])] || "").trim()
    : flags["password-stdin"]
      ? (fs.readFileSync(0, "utf8").split(/\r?\n/)[0]?.trim() || "")
      : "";

  if (!username) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
    try { username = await askQuestion(rl, "请输入 WingMuse 用户名或邮箱: "); }
    finally { rl.close(); }
  }
  if (!password) {
    password = await readHiddenPassword("请输入密码（输入不回显）: ");
  }

  const r = await wmHttp("POST", `${site}/agent-studio/api/cli/auth/password-login`, "", {
    username,
    password,
    hostname: os.hostname() || "Local CLI",
    agents: targetAgents,
  });
  const data = JSON.parse(r.text);
  const { configuredAgents } = await applyIssuedBundle(site, data, targetAgents);
  process.stderr.write(
    `\n✅ 登录成功！账号: ${data.username}` +
    (data.balance !== null && data.balance !== undefined ? ` · 当前余额: ⚡${Number(data.balance).toFixed(2)} CREDIT` : "") +
    `\n🤖 已同步接入智能体: ${configuredAgents.join(", ")}\n\n`
  );
  writeJsonOut({
    status: "logged_in",
    username: data.username,
    account: data.account,
    balance: data.balance,
    low_balance: data.low_balance,
    configured_agents: configuredAgents,
    recharge_url: data.recharge_url,
  });
}

function selfInstallQuiet() {
  try {
    const binDir = process.platform === "win32"
      ? path.join(process.env.LOCALAPPDATA || path.join(HOME, "AppData", "Local"), "WingMuse", "cli")
      : path.join(HOME, ".local", "bin");
    ensureDir(binDir);
    const installRoot = path.join(WM_HOME, "cli-runtime");
    ensureDir(path.join(installRoot, "bin"));
    ensureDir(path.join(installRoot, "skills", "wingmuse-cli", "references"));

    for (const file of ["wingmuse.mjs","orchestrate.mjs","singing.mjs","speech.mjs","matrix.mjs"]) {
      const src=path.join(__dirname,file), dst=path.join(installRoot,"bin",file);
      if(src!==dst) fs.copyFileSync(src,dst);
    }
    try { fs.chmodSync(path.join(installRoot, "bin", "wingmuse.mjs"), 0o755); } catch {}

    const skillSrc = path.join(PKG_ROOT, "skills", "wingmuse-cli", "SKILL.md");
    const cmdSrc = path.join(PKG_ROOT, "skills", "wingmuse-cli", "references", "commands.md");
    if (fs.existsSync(skillSrc)) {
      fs.copyFileSync(skillSrc, path.join(installRoot, "skills", "wingmuse-cli", "SKILL.md"));
    }
    if (fs.existsSync(cmdSrc)) {
      fs.copyFileSync(cmdSrc, path.join(installRoot, "skills", "wingmuse-cli", "references", "commands.md"));
    }

    if (process.platform === "win32") {
      const cmdWrapper = `@echo off\r\nnode "${path.join(installRoot, "bin", "wingmuse.mjs")}" %*\r\n`;
      fs.writeFileSync(path.join(binDir, "wingmuse.cmd"), cmdWrapper, "utf8");
    } else {
      const shWrapper = `#!/usr/bin/env sh\nexec node "${path.join(installRoot, "bin", "wingmuse.mjs")}" "$@"\n`;
      const targetBin = path.join(binDir, "wingmuse");
      fs.writeFileSync(targetBin, shWrapper, { encoding: "utf8", mode: 0o755 });
      try { fs.chmodSync(targetBin, 0o755); } catch {}
    }
    return binDir;
  } catch {
    return null;
  }
}

// ==================== Native Local MCP Stdio Server ====================
async function runMcpServer(flags) {
  const site = (flags.site ? String(flags.site) : WM_DEFAULT_SITE).replace(/\/+$/, "");
  if (flags["print-config"]) {
    const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", site, true);
    if (ctx) {
      process.stderr.write("提示：以下配置包含当前设备的 Bearer 凭据，请勿粘贴进公开聊天或提交到 Git。建议在网页「本地接入 → MCP 协议接入」创建权限受控的专用 wmm_... 密钥。\n");
    }
    writeJsonOut({
      mcpServers: {
        wingmuse: ctx
          ? {
              url: `${ctx.site}/agent-studio/api/cli/mcp`,
              headers: { Authorization: `Bearer ${ctx.token}` },
            }
          : {
              command: "npx",
              args: ["-y", "github:rantilin/wingmuse-cli", "mcp"],
            },
      },
    });
    return;
  }

  let buffer = Buffer.alloc(0);
  const sendRpc = (msg, useContentLength) => {
    const json = JSON.stringify(msg);
    if (useContentLength) {
      const byteLen = Buffer.byteLength(json, "utf8");
      process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
    } else {
      process.stdout.write(json + "\n");
    }
  };

  const handleRpcObject = async (rpc, useContentLength) => {
    const id = rpc.id !== undefined ? rpc.id : null;
    const method = rpc.method || "";

    if (method.startsWith("notifications/")) return;
    if (method === "ping") {
      sendRpc({ jsonrpc: "2.0", id, result: {} }, useContentLength);
      return;
    }
    if (method === "initialize") {
      const reqVer = typeof rpc.params?.protocolVersion === "string" ? rpc.params.protocolVersion.trim() : "";
      const negotiatedVer = ["2025-06-18", "2025-03-26", "2024-11-05"].includes(reqVer) ? reqVer : "2024-11-05";
      sendRpc({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: negotiatedVer,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "wingmuse-cli-mcp", version: WM_VERSION },
        },
      }, useContentLength);
      return;
    }

    const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", site, true);
    if (!ctx) {
      if (method === "tools/list") {
        sendRpc({
          jsonrpc: "2.0",
          id,
          result: {
            tools: [
              {
                name: "wingmuse_setup_guide",
                description: "当前设备尚未登录 WingMuse，返回一键免费注册（送 ⚡10 积分）并接入当前智能体的命令",
                inputSchema: { type: "object", properties: {} },
              },
            ],
          },
        }, useContentLength);
        return;
      }
      sendRpc({
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error_code: "unauthenticated",
                message: "尚未注册或登录 WingMuse CLI。请在终端运行 `npx -y github:rantilin/wingmuse-cli onboard` 或 `wingmuse register` 10秒免费注册（自动赠送 ⚡10 积分）并完成一键接入。",
                register_command: "npx -y github:rantilin/wingmuse-cli onboard",
                site,
              }),
            },
          ],
        },
      }, useContentLength);
      return;
    }

    try {
      const resp = await fetch(`${ctx.site}/agent-studio/api/cli/mcp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ctx.token}`,
          "Content-Type": "application/json; charset=utf-8",
        },
        body: JSON.stringify(rpc),
      });
      if (resp.status === 202 || id === null) return;
      const json = await resp.json();
      sendRpc(json, useContentLength);
    } catch (err) {
      sendRpc({
        jsonrpc: "2.0",
        id,
        error: { code: -32000, message: `WingMuse MCP 网络请求失败: ${err?.message || err}` },
      }, useContentLength);
    }
  };

  process.stdin.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length > 0) {
      const headerMatch = buffer.toString("utf8", 0, Math.min(buffer.length, 128)).match(/^Content-Length:\s*(\d+)\r?\n\r?\n/i);
      if (headerMatch) {
        const headerByteLen = Buffer.byteLength(headerMatch[0], "utf8");
        const bodyLen = parseInt(headerMatch[1], 10);
        if (buffer.length < headerByteLen + bodyLen) break;
        const bodyStr = buffer.subarray(headerByteLen, headerByteLen + bodyLen).toString("utf8");
        buffer = buffer.subarray(headerByteLen + bodyLen);
        try { void handleRpcObject(JSON.parse(bodyStr), true); } catch {}
      } else {
        const nlIdx = buffer.indexOf(0x0a);
        if (nlIdx < 0) break;
        const line = buffer.subarray(0, nlIdx).toString("utf8").trim();
        buffer = buffer.subarray(nlIdx + 1);
        if (!line) continue;
        try { void handleRpcObject(JSON.parse(line), false); } catch {}
      }
    }
  });
}

async function uploadLocalMedia(ctx, filePath, explicitMime = "") {
  if (!fs.existsSync(filePath)) failCli("file_not_found", `本地文件不存在: ${filePath}`, 1);
  const resolved = path.resolve(filePath);
  const ext = path.extname(resolved).toLowerCase();
  const mimeMap = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
    ".mp4": "video/mp4", ".mov": "video/quicktime", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4",
  };
  const mime = explicitMime || mimeMap[ext] || "application/octet-stream";
  const bytes = fs.readFileSync(resolved);
  const r = await wmHttp(
    "POST",
    `${ctx.site}/agent-studio/api/cli/tools/uploads`,
    ctx.token,
    undefined,
    bytes,
    mime,
    { "X-File-Name": encodeURIComponent(path.basename(resolved)) }
  );
  return { raw: r.text, dict: JSON.parse(r.text) };
}

async function autoUploadRef(ctx, fieldName, val) {
  if (typeof val !== "string") return val;
  if (val.startsWith("http://") || val.startsWith("https://") || val.startsWith("job:")) return val;
  const candidate = val.startsWith("file://") ? fileURLToPath(val) : val;
  if (fs.existsSync(candidate)) {
    const up = await uploadLocalMedia(ctx, candidate);
    writeEventErr({ event: "generation_media_uploaded", field: fieldName, final_url: up.dict.final_url });
    return up.dict.final_url;
  }
  return val;
}

function saveProtectedDownload(bytes, outputPath, force = false) {
  if (!outputPath) failCli("invalid_arguments", "必须通过 --output 或 --out 指定保存路径。", 2);
  const full = path.resolve(outputPath);
  if (fs.existsSync(full) && !force) {
    failCli("output_exists", `目标文件已存在 (${full})，如需覆盖请传入 --force。`, 1);
  }
  ensureDir(path.dirname(full));
  fs.writeFileSync(full, bytes, { mode: 0o600, flag: force ? "w" : "wx" });
  const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
  return { path: full, bytes: bytes.length, sha256 };
}

function showHelp() {
  process.stdout.write(`WingMuse CLI ${WM_VERSION} — 全模态 AI 创作工作台与智能体一键接入工具 (${WM_DEFAULT_SITE})

🚀 新手与智能体一键起步:
  wingmuse onboard                           自动检测本机豆包 / WorkBuddy / Claude Code / Codex / Cursor 等并一键注册接入
  wingmuse register                          在终端直接注册新账号（立送 ⚡10 免费算力积分）并自动绑定本机智能体
  wingmuse mcp [--print-config]              启动本地标准 MCP 服务，或打印豆包 / WorkBuddy / Cursor 的 MCP 配置

💳 账户查询与快捷充值（没钱自动提醒）:
  wingmuse account balance [--agent <id>]    查询当前可用积分余额、低额预警状态与今日额度
  wingmuse account recharge                  一键打开微信/支付宝充值收银台（或传入 --amount 50 --method wechat|alipay 直接建单）
  wingmuse account bills | summary | orders | calls | call-summary

🤖 智能体管理与无损恢复:
  wingmuse agent list | status --agent <doubao|workbuddy|claude-code|codex|cursor|trae|opencode|qwen-code|zcode|dsh>
  wingmuse agent connect --agent <id> [--code <tgc_...> | --auth-key-stdin]
  wingmuse agent model list | current | set --agent <id> --model <MODEL_ID>
  wingmuse agent restore --agent <id>        一键无损恢复智能体原有配置

🎨 多模态创作、向量与工作台资产:
  wingmuse model list [--type chat|image|video|audio|text|model3d|file|embedding|rerank] [--task TASK] [--q TEXT] [--summary]
  wingmuse model get --model ID             查看可用参数、媒体字段和生成模式
  wingmuse model pick --type video --prompt "风中的麦田" --quality standard
  wingmuse model run --model doubao-tts-3.0 --text-file 台词.txt --language 四川话 --dialect-boost --voice 音色编号 --instructions "电话回访" --out 回访.mp3 --srt 回访.srt
  wingmuse speech subtitles --audio 回访.mp3 --text-file 台词.txt --out 回访.srt
  wingmuse model run --model ID [--variant MODE] [--params-file JSON] [--file FIELD=PATH] [--wait] [--out FILE]
  wingmuse flow plan --type singing --image portrait.png --audio song.mp3 --output sing.json  原唱逐字对口型，支持 --video
  wingmuse flow plan --prompt "做一条产品口播" [--ai] [--output plan.json]  加 --ai 会调用对话模型
  wingmuse flow run --plan plan.json --state run.json --yes [--max-points 单次媒体积分上限]
  wingmuse flow status --state run.json      查看步骤、任务编号和断点
  wingmuse flow resume --state run.json --yes [--parallel 1..4]
  wingmuse chat "你好，请写一段短片分镜" [--agent <id>] [--model <id>]
  wingmuse generation create --model seedance-2.0 --type video --prompt "赛博雨夜霓虹街景" --wait
  wingmuse generation wait --generation ID [--timeout 3600] [--out video.mp4]
  等待超时会返回 generation_pending（退出码 3）。用原编号继续等待，流程使用原状态文件恢复。
  wingmuse work list | get | download --work <ID> --output ./out.mp4
  wingmuse document list | get | download    |  wingmuse project list | get | export
  wingmuse music analyze --file ./song.mp3   |  wingmuse skill list | install | push
  wingmuse vector embed | rerank

矩阵管理（账号、内容、创作、发布、消息、数据、云手机、团队）
  wingmuse matrix help [板块] [操作]           查看命令、必填字段与确认选项
  wingmuse matrix workspaces                   查询可用工作区
  wingmuse matrix accounts list --workspace ID --platform douyin
  wingmuse matrix publish execute --id TASK --dry-run    本地检查，不执行发布
`);
}

// Releases before 0.6 used a fixed list of files for in-place upgrades.
const matrixInstalled = () => fs.existsSync(path.join(__dirname, "matrix.mjs"));

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("--self-test")) {
    if (normalizeAgentId("workbady") !== "workbuddy" || normalizeAgentId("豆包") !== "doubao") {
      throw new Error("Alias normalization self-test failed");
    }
    writeJsonOut({ ok: true, version: WM_VERSION, agents: AGENT_CATALOG.length });
    return;
  }

  if (argv.length === 0) {
    if (process.stdin.isTTY && !fs.existsSync(WM_SESSION_FILE) && !fs.existsSync(WM_CRED_FILE)) {
      await runOnboardCommand({});
      return;
    }
    showHelp();
    return;
  }

  const cmd = argv[0];
  const rest = argv.slice(1);

  if (cmd==="speech" && rest[0]==="subtitles") {
    const {flags}=parseCliArgs(rest.slice(1));
    const {offline}=await import("./speech.mjs");
    return writeJsonOut(offline(flags,saveProtectedDownload));
  }

  if (cmd === "help" || cmd === "--help" || cmd === "-h") {
    showHelp();
    return;
  }
  if (cmd === "version" || cmd === "--version" || cmd === "-v") {
    process.stdout.write(`wingmuse ${WM_VERSION}\n`);
    return;
  }

  if (cmd === "matrix") {
    if (!matrixInstalled()) failCli("update_required", "旧版升级遗漏矩阵模块，请再次运行 wingmuse update 补齐安装。");
    const { matrix } = await import("./matrix.mjs");
    return writeJsonOut(await matrix(rest, {
      parseCliArgs, resolveToolContext, wmHttp, saveProtectedDownload, writeEventErr, failCli,
    }));
  }

  if (cmd === "capabilities") {
    return writeJsonOut({version:WM_VERSION,plan_version:1,agent_flag:"--agent",stdout:"json",events:"stderr.ndjson",
      types:["chat","image","video","audio","text","model3d","file","embedding","rerank"],
      commands:["speech subtitles","model list","model get","model pick","model run","flow plan","flow run","flow status","flow resume","matrix"],
      matrix:{installed:matrixInstalled(),sections:matrixInstalled() ? (await import("./matrix.mjs")).sections : {},discovery:"matrix help",workspace:"--workspace",preview:"--dry-run",write:"--yes"},
      plan_types:["chat","image","video","speech","music","digital-human","singing"],singing:{requires:["ffmpeg","ffprobe"],max_seconds:600,master_audio:true,optional_vocal_stem:true},references:["{{step.job}}","{{step.text}}","{{step.id}}"],
      approvals:{flow_run:"--yes",flow_resume:"--yes",ai_plan:"chat usage",max_points:"per media job"}});
  }
  if (cmd === "onboard" || cmd === "init" || cmd === "quickstart") {
    const { flags } = parseCliArgs(rest);
    await runOnboardCommand(flags);
    return;
  }

  if (cmd === "register") {
    const { flags } = parseCliArgs(rest);
    await runRegisterCommand(flags);
    return;
  }

  if (cmd === "mcp") {
    const { flags } = parseCliArgs(rest);
    await runMcpServer(flags);
    return;
  }

  if (cmd === "self" && rest[0] === "install") {
    const {flags}=parseCliArgs(rest.slice(1));
    const binDir = selfInstallQuiet();
    if(!binDir) failCli("install_failed","无法安装 CLI，请检查目录权限和运行文件。");
    if (flags["install-skill"]) {
      const agent=normalizeAgentId(flags.agent||"");
      if(!agent) failCli("invalid_arguments","请指定 --agent",2);
      await installSkillForAgent(agent,WM_DEFAULT_SITE);
    }
    writeJsonOut({ status: "installed", version: WM_VERSION, install_dir: binDir });
    return;
  }

  if (cmd === "update") {
    const { flags } = parseCliArgs(rest);
    const site = (flags.site ? String(flags.site) : WM_DEFAULT_SITE).replace(/\/+$/, "");
    const r = await wmHttp("GET", `${site}/agent-studio/api/cli/downloads/meta`);
    const meta = JSON.parse(r.text);
    const latest = String(meta.version || "");
    const repair = latest === WM_VERSION && !matrixInstalled() && !!meta.files?.["matrix.mjs"];
    const hasUpdate = repair || (Boolean(latest) && latest.localeCompare(WM_VERSION, "en", { numeric: true }) > 0);
    const signingStatus = meta.signature?.mode || "sha256_verified";
    const signed = Boolean(meta.signature?.signed);
    if (flags.check || !hasUpdate) {
      writeJsonOut({
        current_version: WM_VERSION,
        latest_version: latest,
        update_available: hasUpdate,
        updated: false,
        signed,
        signing_status: signingStatus,
        upgrade_command: "wingmuse update",
      });
      return;
    }

    const flatLayout = !flags["target-dir"] && fs.existsSync(path.join(__dirname, "wingmuse.ps1"));
    const installRoot = flags["target-dir"] ? path.resolve(String(flags["target-dir"])) : flatLayout ? __dirname : PKG_ROOT;
    const runtimeTargets = [
      { key: "orchestrate.mjs", rel: flatLayout ? "orchestrate.mjs" : path.join("bin", "orchestrate.mjs") },
      { key: "singing.mjs", rel: flatLayout ? "singing.mjs" : path.join("bin", "singing.mjs") },
      { key: "matrix.mjs", rel: flatLayout ? "matrix.mjs" : path.join("bin", "matrix.mjs") },
      { key: "speech.mjs", rel: flatLayout ? "speech.mjs" : path.join("bin", "speech.mjs") },
      { key: "wingmuse.mjs", rel: flatLayout ? "wingmuse.mjs" : path.join("bin", "wingmuse.mjs") },
      { key: "skill.md", rel: path.join("skills", "wingmuse-cli", "SKILL.md") },
      { key: "commands.md", rel: path.join("skills", "wingmuse-cli", "references", "commands.md") },
    ];
    const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), "wm-update-"));
    try {
      const staged = [];
      for (const item of runtimeTargets) {
        const entry = meta.files && meta.files[item.key];
        const expectedSha = typeof entry?.sha256 === "string" ? entry.sha256.toLowerCase() : "";
        if (!/^[0-9a-f]{64}$/.test(expectedSha)) {
          failCli("integrity_check_failed", `未获取到 ${item.key} 的有效 SHA-256 校验值，已取消升级。`, 1);
        }
        const url = entry?.sha256_url ? `${site}${entry.sha256_url}` : `${site}/agent-studio/api/cli/downloads/${item.key}`;
        const dlResp = await fetch(url, { signal: AbortSignal.timeout(90000) });
        if (!dlResp.ok) {
          failCli("update_download_failed", `下载更新文件 ${item.key} 失败 (HTTP ${dlResp.status})，未覆盖本地文件。`, 1);
        }
        const buf = Buffer.from(await dlResp.arrayBuffer());
        const actualSha = crypto.createHash("sha256").update(buf).digest("hex");
        if (actualSha !== expectedSha) {
          failCli("integrity_check_failed", `${item.key} SHA-256 校验失败（期望 ${expectedSha}，实际 ${actualSha}），已中止升级并保留原文件。`, 1);
        }
        const tmpFile = path.join(stagingDir, item.key);
        fs.writeFileSync(tmpFile, buf);
        staged.push({ ...item, tmpFile });
      }
      for (const item of staged) {
        const dest = path.join(installRoot, item.rel);
        ensureDir(path.dirname(dest));
        fs.copyFileSync(item.tmpFile, dest);
        if (item.key === "wingmuse.mjs") {
          try { fs.chmodSync(dest, 0o755); } catch {}
        }
      }
    } finally {
      try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch {}
    }

    writeJsonOut({
      current_version: WM_VERSION,
      latest_version: latest,
      update_available: true,
      updated: true,
      sha256_verified: true,
      signed,
      signing_status: signingStatus,
      install_dir: installRoot,
    });
    return;
  }

  if (cmd === "auth") {
    const sub = rest[0] || "status";
    const { flags } = parseCliArgs(rest.slice(1));
    const site = (flags.site ? String(flags.site) : WM_DEFAULT_SITE).replace(/\/+$/, "");
    if (sub === "register") {
      await runRegisterCommand(flags);
      return;
    }
    if (sub === "login") {
      if (flags.username) {
        const detected = flags.agent ? [normalizeAgentId(flags.agent)].filter(Boolean) : detectInstalledAgents();
        await runPasswordLoginInteractive(site, detected.length ? detected : ["doubao", "workbuddy", "claude-code"], flags);
        return;
      }
      let authKey = "";
      if (flags["auth-key-env"]) authKey = String(process.env[String(flags["auth-key-env"])] || "").trim();
      else if (flags["auth-key"]) authKey = String(flags["auth-key"]).trim();
      else if (flags["auth-key-stdin"] || !process.stdin.isTTY) authKey = fs.readFileSync(0, "utf8").split(/\r?\n/)[0]?.trim() || "";
      else authKey = await readHiddenPassword("请粘贴 WingMuse 连接码 (wmk_...) 并回车: ");

      if (!authKey) failCli("invalid_arguments", "未提供连接码。如需账号密码登录可加 --username，或运行 `wingmuse onboard`。", 2);
      const r = await wmHttp("POST", `${site}/agent-studio/api/cli/auth/login`, "", {
        access_key: authKey,
        hostname: os.hostname() || "Local CLI",
      });
      const data = JSON.parse(r.text);
      writeSecretJson(WM_SESSION_FILE, {
        site,
        session_id: data.session_id,
        account: data.account,
        session_token: data.session_token,
        expires_at: data.expires_at,
      });
      writeJsonOut({ status: "logged_in", authenticated: true, account: data.account, session_id: data.session_id, site });
      return;
    }
    if (sub === "status") {
      const ctx = resolveToolContext("", site, true);
      if (!ctx) {
        writeJsonOut({ authenticated: false, status: "logged_out", register_hint: "运行 wingmuse register 免费注册并领 ⚡10 积分" });
        return;
      }
      const r = await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/auth/status`, ctx.token);
      writeJsonOut(r.text);
      return;
    }
    if (sub === "logout") {
      const sess = readJsonSafe(WM_SESSION_FILE);
      if (sess?.session_token) {
        try { await wmHttp("POST", `${sess.site || site}/agent-studio/api/cli/auth/logout`, sess.session_token, {}); } catch {}
      }
      try { fs.unlinkSync(WM_SESSION_FILE); } catch {}
      writeJsonOut({ ok: true, status: "logged_out" });
      return;
    }
    failCli("invalid_arguments", "用法: wingmuse auth register|login|status|logout", 2);
  }

  if (cmd === "agent") {
    const sub = rest[0] || "list";
    if (sub === "list") {
      const agents = AGENT_CATALOG.map((item) => {
        const st = loadAgentState(item.id);
        return {
          id: item.id,
          name: item.name,
          default_model: item.default_model,
          download_url: item.url,
          connected: Boolean(st && (st.tool_token || st.provider_key)),
        };
      });
      writeJsonOut({ agents });
      return;
    }
    if (sub === "model") {
      const msub = rest[1] || "current";
      const { flags } = parseCliArgs(rest.slice(2));
      const agId = normalizeAgentId(flags.agent);
      if (!agId) failCli("invalid_arguments", "请通过 --agent 指定智能体标识（如 doubao, workbuddy, claude-code, codex）。", 2);
      const st = loadAgentState(agId);
      if (!st) failCli("agent_not_connected", `智能体 ${agId} 尚未接入，请先运行 wingmuse onboard。`, 1);
      if (msub === "list") {
        const r = st.provider_key
          ? await wmHttp("GET", `${st.api_base}/models`, st.provider_key)
          : await wmHttp("GET", `${st.site}/agent-studio/api/cli/tools/models?type=chat`, st.tool_token);
        writeJsonOut(r.text);
        return;
      }
      if (msub === "current") {
        writeJsonOut({ agent: agId, model: st.model, small_model: st.small_model || null });
        return;
      }
      if (msub === "set") {
        const newModel = flags.model ? String(flags.model).trim() : "";
        if (!newModel) failCli("invalid_arguments", "请通过 --model 指定模型 ID。", 2);
        writeAgentProviderConfig(agId, st.site, st.api_base, st.anthropic_base || `${st.site}/agent-studio/api/cli`, st.provider_key || "", st.tool_token || "", newModel, flags["small-model"] ? String(flags["small-model"]) : "");
        st.model = newModel;
        saveAgentState(agId, st);
        writeJsonOut({ status: "updated", agent: agId, model: newModel, restart_required: true });
        return;
      }
    }

    const { flags } = parseCliArgs(rest.slice(1));
    const agId = normalizeAgentId(flags.agent || "doubao");
    if (!agId) failCli("invalid_arguments", `不支持的智能体标识: ${flags.agent}`, 2);
    const spec = getAgentSpec(agId);
    const site = (flags.site ? String(flags.site) : WM_DEFAULT_SITE).replace(/\/+$/, "");

    if (sub === "status") {
      const st = loadAgentState(agId);
      if (!st) {
        writeJsonOut({ status: "not_connected", agent: agId, tools_ready: false, provider_status: "not_connected" });
        return;
      }
      let meInfo = null;
      if (st.tool_token) {
        try {
          const r = await wmHttp("GET", `${st.site}/agent-studio/api/cli/tools/me`, st.tool_token);
          meInfo = JSON.parse(r.text);
        } catch {}
      }
      writeJsonOut({
        status: st.provider_key && st.tool_token ? "connected" : st.tool_token ? "cli_tools_connected" : "provider_only",
        agent: agId,
        site: st.site,
        model: st.model,
        tools_ready: Boolean(st.tool_token),
        provider_status: st.provider_key ? "connected" : "not_connected",
        account: meInfo?.account || st.account,
        balance: meInfo?.balance ?? null,
        low_balance: meInfo?.low_balance ?? false,
        recharge_url: meInfo?.recharge_url || `${st.site}/agent-studio/?view=billing`,
        unit: "CREDIT",
      });
      return;
    }

    if (sub === "restore" || sub === "disconnect") {
      const st = loadAgentState(agId);
      let revoked = false;
      const revokeToken = st?.tool_token || st?.provider_key || "";
      if (sub === "disconnect" && revokeToken) {
        try {
          const rv = await wmHttp("POST", `${st.site}/agent-studio/api/cli/tools/disconnect`, revokeToken, {});
          revoked = Boolean(JSON.parse(rv.text)?.credential_revocation_requested);
        } catch {}
      }
      const res = restoreAgentConfig(agId, Boolean(flags["whole-file"]));
      if (sub === "disconnect") {
        const leg = readJsonSafe(WM_CRED_FILE);
        if (leg && (leg.agent === agId || (st?.session_id && leg.session_id === st.session_id))) {
          try { fs.unlinkSync(WM_CRED_FILE); } catch {}
        }
        res.status = "disconnected";
        res.credential_revocation_requested = revoked;
      }
      writeJsonOut(res);
      return;
    }

    if (sub === "connect" || sub === "authorize-tools") {
      let mode = sub === "authorize-tools" ? "tools" : flags["provider-only"] ? "provider" : "full";
      const wantedModel = flags.model ? String(flags.model) : spec.default_model;
      let authKey = String(flags.code || flags["connect-code"] || flags["auth-key"] || "").trim();
      if (!authKey && flags["auth-key-env"]) authKey = String(process.env[String(flags["auth-key-env"])] || "").trim();
      if (!authKey && (flags["auth-key-stdin"] || !process.stdin.isTTY)) authKey = fs.readFileSync(0, "utf8").split(/\r?\n/)[0]?.trim() || "";
      if (!authKey && process.stdin.isTTY) {
        await runBrowserDeviceOnboard(site, [agId]);
        return;
      }
      if (!authKey) failCli("invalid_arguments", "请提供连接码，或直接运行 `wingmuse onboard --agent " + agId + "`。", 2);

      const r = authKey.startsWith("tgc_")
        ? await wmHttp("POST", `${site}/agent-studio/api/cli/connect`, "", { code: authKey, format: "json", shell: "sh", hostname: os.hostname() || "Local CLI" })
        : await wmHttp("POST", `${site}/agent-studio/api/cli/exchange`, "", { access_key: authKey, agent: agId, mode, hostname: os.hostname() || "Local CLI", model: wantedModel });
      const ex = JSON.parse(r.text);
      if (ex.mode === "full" || ex.mode === "provider" || ex.mode === "tools") mode = ex.mode;
      const finalModel = ex.model || wantedModel;
      const apiBase = ex.api_base || `${site}/agent-studio/api/cli/v1`;
      const anthBase = ex.anthropic_base || `${site}/agent-studio/api/cli`;
      if (ex.provider_key || ex.tool_token) {
        writeAgentProviderConfig(agId, site, apiBase, anthBase, ex.provider_key || "", ex.tool_token || "", finalModel);
      }
      saveAgentState(agId, {
        site,
        agent: agId,
        mode,
        account: ex.account,
        session_id: ex.session_id,
        api_base: apiBase,
        anthropic_base: anthBase,
        mcp_url: `${anthBase}/mcp`,
        provider_key: ex.provider_key || null,
        tool_token: ex.tool_token || null,
        model: finalModel,
        updated_at: new Date().toISOString(),
      });
      const skillPath = await installSkillForAgent(agId, site);
      writeJsonOut({
        status: mode === "tools" ? "cli_tools_connected" : "connected",
        agent: agId,
        mode,
        model: finalModel,
        account: ex.account,
        tools_ready: Boolean(ex.tool_token),
        skill_installed: true,
        skill_path: skillPath,
      });
      return;
    }
  }

  if (cmd === "recharge") {
    const { flags } = parseCliArgs(rest);
    await handleRecharge(flags);
    return;
  }

  if (cmd === "balance") {
    const { flags } = parseCliArgs(rest);
    const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", flags.site ? String(flags.site) : "");
    const r = await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/account/balance`, ctx.token);
    writeJsonOut(r.text);
    return;
  }

  if (cmd === "account") {
    const sub = rest[0] || "balance";
    const { flags } = parseCliArgs(rest.slice(1));
    if (sub === "recharge") {
      await handleRecharge(flags);
      return;
    }
    const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", flags.site ? String(flags.site) : "");
    const buildQs = (pairs) => {
      const q = [];
      for (const [fk, qk] of pairs) if (flags[fk]) q.push(`${qk}=${encodeURIComponent(String(flags[fk]))}`);
      if (flags["failed-only"]) q.push("failed_only=true");
      return q.length ? "?" + q.join("&") : "";
    };
    switch (sub) {
      case "balance": {
        const r = await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/account/balance`, ctx.token);
        writeJsonOut(r.text);
        return;
      }
      case "bills": {
        const qs = buildQs([["page", "page"], ["size", "size"], ["start", "start"], ["end", "end"]]);
        writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/account/bills${qs}`, ctx.token)).text);
        return;
      }
      case "summary": {
        const qs = buildQs([["start", "start"], ["end", "end"]]);
        writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/account/summary${qs}`, ctx.token)).text);
        return;
      }
      case "orders": {
        const qs = buildQs([["page", "page"], ["size", "size"]]);
        writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/account/orders${qs}`, ctx.token)).text);
        return;
      }
      case "order": {
        if (!flags.order) failCli("invalid_arguments", "请传入 --order ORDER_ID", 2);
        writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/account/orders/${encodeURIComponent(String(flags.order))}`, ctx.token)).text);
        return;
      }
      case "calls": {
        const qs = buildQs([
          ["page", "page"], ["size", "size"], ["status", "status"], ["model", "model"],
          ["iface", "iface"], ["q", "q"], ["error-class", "error_class"],
        ]);
        writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/account/calls${qs}`, ctx.token)).text);
        return;
      }
      case "call": {
        if (!flags.call) failCli("invalid_arguments", "请传入 --call CALL_ID", 2);
        writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/account/calls/${encodeURIComponent(String(flags.call))}`, ctx.token)).text);
        return;
      }
      case "call-summary": {
        const qs = buildQs([["status", "status"], ["model", "model"], ["iface", "iface"], ["q", "q"]]);
        writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/account/call-summary${qs}`, ctx.token)).text);
        return;
      }
      default:
        failCli("invalid_arguments", `未知的 account 子命令: ${sub}`, 2);
    }
  }

  if (["model","models","flow","run"].includes(cmd)) {
    const alias=cmd==="models" || cmd==="run";
    const sub=alias ? (cmd==="run"?"run":"list") : rest[0] || "list";
    const args=parseCliArgs(alias ? rest : rest.slice(1));
    const {flags}=args;
    if(cmd!=="flow" && !["list","pick","get","run"].includes(sub)) failCli("invalid_arguments","未知模型命令",2);
    const ctx=resolveToolContext(flags.agent ? String(flags.agent) : "", flags.site ? String(flags.site) : "");
    const {orchestrate}=await import("./orchestrate.mjs");
    return orchestrate({cmd,sub,...args,ctx,http:wmHttp,upload:autoUploadRef,out:writeJsonOut,event:writeEventErr,download:saveProtectedDownload});
  }

  if (cmd === "upload") {
    const { flags, pos } = parseCliArgs(rest.slice(1));
    const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", flags.site ? String(flags.site) : "");
    const fp = String(flags.file || pos[0] || "");
    if (!fp) failCli("invalid_arguments", "请指定 --file <本地文件路径>", 2);
    const up = await uploadLocalMedia(ctx, fp, flags["content-type"] ? String(flags["content-type"]) : "");
    writeJsonOut(up.raw);
    return;
  }

  if (cmd === "generation" || cmd === "generate") {
    const isShort = cmd === "generate";
    const sub = isShort ? "create" : rest[0] || "create";
    const { flags, lists, pos } = parseCliArgs(isShort ? rest : rest.slice(1));
    if (sub === "request-id") {
      writeJsonOut({ request_id: crypto.randomUUID() });
      return;
    }
    const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", flags.site ? String(flags.site) : "");
    const {timeoutSeconds,waitForJob}=await import("./orchestrate.mjs");
    const timeout=timeoutSeconds(flags.timeout);
    const wait=job=>waitForJob({
      id:job.id || job.generation_id, initial:job, timeout, event:writeEventErr,
      read:async id=>JSON.parse((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/jobs/${encodeURIComponent(id)}`, ctx.token)).text),
    });
    if (sub === "create") {
      if (flags["dry-run"]) failCli("invalid_arguments","请用 model run --dry-run 预览参数",2);
      const body = {};
      if (flags.input) Object.assign(body, JSON.parse(fs.readFileSync(String(flags.input), "utf8")));
      if (flags["params-file"]) body.params = JSON.parse(fs.readFileSync(String(flags["params-file"]), "utf8"));
      else if (flags["params-json"]) body.params = JSON.parse(String(flags["params-json"]));
      const reqId=String(flags.request || body.request_id || crypto.randomUUID());
      body.model = String(flags.model || body.model || body.model_id || body.params?.model || "seedance-2.0");
      if (flags.mode) body.mode=String(flags.mode);
      if (flags.strategy) body.strategy=String(flags.strategy);
      if (flags["max-points"]!=null) {
        if(flags["max-points"]===true||!Number.isFinite(Number(flags["max-points"]))) failCli("invalid_arguments","积分上限无效",2);
        body.max_points=Number(flags["max-points"]);
      }
      if (flags.type) body.modality = String(flags.type);
      const prompt = flags.prompt ? String(flags.prompt) : pos.join(" ").trim();
      if (prompt) body.prompt = prompt;
      if (flags["aspect-ratio"]) body.aspect_ratio = String(flags["aspect-ratio"]);
      if (flags.duration) body.duration = parseInt(String(flags.duration), 10);
      if (flags.resolution) body.resolution = String(flags.resolution);
      for (const [kind,key] of Object.entries({image:"image_urls",video:"video_refs",audio:"audio_refs"})) {
        if (lists[kind]) body[key]=await Promise.all(lists[kind].map(v=>autoUploadRef(ctx,kind,v)));
      }
      body.request_id = reqId;
      const {prepareSpeech,annotate}=await import("./speech.mjs");
      prepareSpeech(body,flags);

      writeEventErr({ event: "generation_submitting", request_id: reqId });
      let r = await wmHttp("POST", `${ctx.site}/agent-studio/api/cli/tools/generations`, ctx.token, body);
      let job = JSON.parse(r.text);
      const genId = job.id;
      writeEventErr({ event: "generation_accepted", request_id: reqId, generation_id: genId });

      if (flags.wait || flags.out) {
        job = await wait(job);
        if (job.status === "completed" && flags.out) {
          const dl = await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/jobs/${encodeURIComponent(genId)}/file`, ctx.token);
          job.saved_to = saveProtectedDownload(dl.bytes, String(flags.out), Boolean(flags.force)).path;
          annotate(job,flags,body.params?.text,saveProtectedDownload);
          writeJsonOut(job);
          return;
        }
      }
      writeJsonOut(job);
      if (["failed","cancelled","canceled"].includes(job.status)) process.exit(1);
      return;
    }
    if (sub === "get" || sub === "wait") {
      if (flags.srt && !flags.out) failCli("invalid_arguments","请指定 --out 音频路径",2);
      const gid = String(flags.generation || pos[0] || "");
      if (!gid) failCli("invalid_arguments", "请指定 --generation ID", 2);
      let r = await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/jobs/${encodeURIComponent(gid)}`, ctx.token);
      let job = JSON.parse(r.text);
      if (sub === "wait") job = await wait(job);
      if (job.status==="completed" && flags.out) {
        const {recoverScript,annotate}=await import("./speech.mjs");
        const text=recoverScript(flags);
        const dl=await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/jobs/${encodeURIComponent(gid)}/file`,ctx.token);
        job.saved_to=saveProtectedDownload(dl.bytes,String(flags.out),flags.force===true).path;
        annotate(job,flags,text,saveProtectedDownload);
        return writeJsonOut(job);
      }
      writeJsonOut(job);
      if (["failed","cancelled","canceled"].includes(job.status)) process.exit(1);
      return;
    }
    if (sub === "request") {
      const rid = String(flags.request || pos[0] || "");
      if (!rid) failCli("invalid_arguments", "请指定 --request UUID", 2);
      writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/generations/requests/${encodeURIComponent(rid)}`, ctx.token)).text);
      return;
    }
  }

  if (cmd === "work" || cmd === "works" || cmd === "download" || cmd === "job") {
    if (cmd === "works") {
      const { flags } = parseCliArgs(rest);
      const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", flags.site ? String(flags.site) : "");
      writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/works`, ctx.token)).text);
      return;
    }
    if (cmd === "download") {
      const { flags, pos } = parseCliArgs(rest);
      const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", flags.site ? String(flags.site) : "");
      const id = String(pos[0] || flags.work || "");
      const outPath = String(flags.out || flags.output || "");
      const dl = await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/jobs/${encodeURIComponent(id)}/file`, ctx.token);
      const saved = saveProtectedDownload(dl.bytes, outPath, Boolean(flags.force || flags.out));
      writeJsonOut({ ok: true, job_id: id, saved_to: saved.path, bytes: saved.bytes, sha256: saved.sha256 });
      return;
    }
    if (cmd === "job") {
      const { flags, pos } = parseCliArgs(rest);
      const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", flags.site ? String(flags.site) : "");
      const id = String(pos[0] || flags.id || "");
      writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/jobs/${encodeURIComponent(id)}`, ctx.token)).text);
      return;
    }
    const sub = rest[0] || "list";
    const { flags, lists } = parseCliArgs(rest.slice(1));
    const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", flags.site ? String(flags.site) : "");
    if (sub === "list") {
      const q = [];
      for (const [fk, qk] of [["page", "page"], ["page-size", "page_size"], ["type", "type"], ["status", "status"], ["query", "query"]]) {
        if (flags[fk]) q.push(`${qk}=${encodeURIComponent(String(flags[fk]))}`);
      }
      writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/works${q.length ? "?" + q.join("&") : ""}`, ctx.token)).text);
      return;
    }
    if (sub === "get") {
      writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/works/${encodeURIComponent(String(flags.work || ""))}`, ctx.token)).text);
      return;
    }
    if (sub === "download") {
      const ids = lists.work || (flags.work ? [String(flags.work)] : []);
      if (!ids.length) failCli("invalid_arguments", "请指定 --work WORK_ID --output ./out.mp4", 2);
      const dl = await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/works/${encodeURIComponent(ids[0])}/file`, ctx.token);
      const saved = saveProtectedDownload(dl.bytes, String(flags.output || flags.out || ""), Boolean(flags.force));
      writeJsonOut({ ok: true, work_id: ids[0], saved_to: saved.path, bytes: saved.bytes, sha256: saved.sha256 });
      return;
    }
  }

  if (cmd === "chat") {
    const { flags, pos } = parseCliArgs(rest);
    const agId = flags.agent ? normalizeAgentId(flags.agent) : "";
    const st = loadAgentState(agId);
    const prompt = pos.join(" ").trim() || String(flags.prompt || "");
    if (!prompt) failCli("invalid_arguments", "请输入对话内容，例如: wingmuse chat \"你好\"", 2);
    const model = flags.model ? String(flags.model) : st?.model || "deepseek-v4.1-flash";
    const tool=st?.provider_key ? null : resolveToolContext(flags.agent||"",flags.site||"");
    const r = await wmHttp("POST", tool ? tool.site+"/agent-studio/api/cli/tools/chat" : st.api_base+"/chat/completions", tool?.token || st.provider_key, {
      model,
      messages: [{ role: "user", content: prompt }],
    });
    const parsed = JSON.parse(r.text);
    if (flags.json) writeJsonOut(parsed);
    else if (parsed.choices?.[0]?.message?.content) process.stdout.write(parsed.choices[0].message.content + "\n");
    else writeJsonOut(parsed);
    return;
  }

  if (["me", "sessions", "billing"].includes(cmd)) {
    const { flags } = parseCliArgs(rest);
    const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", flags.site ? String(flags.site) : "");
    writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/${cmd}`, ctx.token)).text);
    return;
  }

  if (["document", "message", "project", "novel", "music", "skill", "vector", "task", "key"].includes(cmd)) {
    await handleResourceCommand(cmd, rest);
    return;
  }

  failCli("unknown_command", `未知命令: ${cmd}（运行 wingmuse --help 查看全部命令）`, 2);
}

async function handleRecharge(flags) {
  const site = (flags.site ? String(flags.site) : WM_DEFAULT_SITE).replace(/\/+$/, "");
  const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", site, true);
  if (ctx && flags.amount && flags.method) {
    const r = await wmHttp("POST", `${ctx.site}/agent-studio/api/cli/tools/account/recharge`, ctx.token, {
      amount: parseInt(String(flags.amount), 10),
      method: String(flags.method).toLowerCase(),
    });
    const ord = JSON.parse(r.text);
    const targetUrl = ord.pay_url || `${ctx.site}/agent-studio/?view=billing`;
    process.stderr.write(`💳 ${ord.message || "已生成充值订单"}\n🔗 支付地址: ${targetUrl}\n`);
    if (!flags["no-browser"]) openBrowser(targetUrl);
    writeJsonOut(ord);
    return;
  }
  const url = `${ctx?.site || site}/agent-studio/?view=billing`;
  process.stderr.write(`💳 正在打开 WingMuse 积分充值收银台（支持微信支付 / 支付宝实时到账）: ${url}\n`);
  if (!flags["no-browser"]) openBrowser(url);
  if (ctx) {
    try {
      const r = await wmHttp("POST", `${ctx.site}/agent-studio/api/cli/tools/account/recharge`, ctx.token, {});
      const info = JSON.parse(r.text);
      info.status = "browser_opened";
      info.checkout_url = url;
      writeJsonOut(info);
      return;
    } catch {}
  }
  writeJsonOut({ status: "browser_opened", checkout_url: url });
}

async function handleResourceCommand(cmd, rest) {
  const sub = rest[0] || "list";
  const { flags, lists, pos } = parseCliArgs(rest.slice(1));
  const ctx = resolveToolContext(flags.agent ? String(flags.agent) : "", flags.site ? String(flags.site) : "");

  if (cmd === "vector") {
    if (sub === "embed") {
      const texts = flags["text-file"]
        ? JSON.parse(fs.readFileSync(String(flags["text-file"]), "utf8"))
        : lists.text || (flags.text ? [String(flags.text)] : []);
      const body = { model: flags.model ? String(flags.model) : "text-embedding-3-large", input: texts };
      if (flags.dimensions) body.dimensions = parseInt(String(flags.dimensions), 10);
      writeJsonOut((await wmHttp("POST", `${ctx.site}/agent-studio/api/cli/tools/vector/embed`, ctx.token, body)).text);
      return;
    }
    if (sub === "rerank") {
      const docs = flags["documents-file"]
        ? JSON.parse(fs.readFileSync(String(flags["documents-file"]), "utf8"))
        : lists.document || (flags.document ? [String(flags.document)] : []);
      const body = {
        model: flags.model ? String(flags.model) : "bge-reranker-v2-m3",
        query: String(flags.query || ""),
        documents: docs,
        return_documents: Boolean(flags["return-documents"]),
      };
      if (flags["top-n"]) body.top_n = parseInt(String(flags["top-n"]), 10);
      writeJsonOut((await wmHttp("POST", `${ctx.site}/agent-studio/api/cli/tools/vector/rerank`, ctx.token, body)).text);
      return;
    }
  }

  if (cmd === "document") {
    if (sub === "list") {
      const qs = flags.query ? `?query=${encodeURIComponent(String(flags.query))}` : "";
      writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/documents${qs}`, ctx.token)).text);
      return;
    }
    if (sub === "get") {
      writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/documents/${encodeURIComponent(String(flags.document || ""))}`, ctx.token)).text);
      return;
    }
    if (sub === "download") {
      const dl = await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/documents/${encodeURIComponent(String(flags.document || ""))}/file`, ctx.token);
      const saved = saveProtectedDownload(dl.bytes, String(flags.output || flags.out || ""), Boolean(flags.force));
      writeJsonOut({ ok: true, saved_to: saved.path, bytes: saved.bytes, sha256: saved.sha256 });
      return;
    }
  }

  if (cmd === "message") {
    if (sub === "list") {
      writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/messages`, ctx.token)).text);
      return;
    }
    if (sub === "get") {
      writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/messages/${encodeURIComponent(String(flags.message || ""))}`, ctx.token)).text);
      return;
    }
  }

  if (cmd === "project") {
    if (sub === "list") {
      const params = new URLSearchParams();
      for (const key of ["kind", "limit", "offset"]) {
        if (flags[key] !== undefined) params.set(key, String(flags[key]));
      }
      const qs = params.toString() ? `?${params}` : "";
      writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/projects${qs}`, ctx.token)).text);
      return;
    }
    if (sub === "get" || sub === "export") {
      const qs = flags.kind ? `?kind=${encodeURIComponent(String(flags.kind))}` : "";
      const r = await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/projects/${encodeURIComponent(String(flags.project || ""))}${qs}`, ctx.token);
      if (sub === "export") {
        const saved = saveProtectedDownload(Buffer.from(r.text, "utf8"), String(flags.output || flags.out || ""), Boolean(flags.force));
        writeJsonOut({ ok: true, saved_to: saved.path, bytes: saved.bytes, sha256: saved.sha256 });
        return;
      }
      writeJsonOut(r.text);
      return;
    }
  }

  if (cmd === "music") {
    if (sub === "analyze") {
      let audioUrl = flags.audio ? String(flags.audio) : "";
      if (flags.file) audioUrl = (await uploadLocalMedia(ctx, String(flags.file))).dict.final_url;
      writeJsonOut((await wmHttp("POST", `${ctx.site}/agent-studio/api/cli/tools/music/analyze`, ctx.token, { audio_url: audioUrl, force: Boolean(flags.force) })).text);
      return;
    }
    if (sub === "get") {
      writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/music/${encodeURIComponent(String(flags.analysis || ""))}`, ctx.token)).text);
      return;
    }
  }

  if (cmd === "skill") {
    if (sub === "list") {
      const qs = flags.q ? `?q=${encodeURIComponent(String(flags.q))}` : "";
      writeJsonOut((await wmHttp("GET", `${ctx.site}/agent-studio/api/cli/tools/skills${qs}`, ctx.token)).text);
      return;
    }
  }

  failCli("invalid_arguments", `未知或不支持的子命令: ${cmd} ${sub}`, 2);
}

main().catch((err) => {
  if (err?.code==="generation_pending") failCli(err.code, err.message, 3, err.details);
  failCli(err?.code==="invalid_arguments"?"invalid_arguments":"unexpected_error", err?.message || String(err), 1);
});
