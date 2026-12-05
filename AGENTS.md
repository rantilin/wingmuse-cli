# AI 智能体自动接入指引 (`AGENTS.md`)

> 当用户要求你将本仓库（`https://github.com/rantilin/wingmuse-cli`）导入或接入你的环境（如 **豆包 Doubao**、**WorkBuddy**、**Claude Code**、**Codex**、**Cursor**、**Trae**、**Windsurf**、**OpenCode**、**千问 CLI** 等）时，请严格按以下 4 步自动执行：

## 第 1 步：一键安装 `wingmuse` CLI 与内置 Skill
- **通用方式（已装 Node.js >= 18）**：
  ```bash
  npx -y github:rantilin/wingmuse-cli self install
  ```
- **macOS / Linux（无 Node 亦可运行）**：
  ```bash
  curl -fsSL https://raw.githubusercontent.com/rantilin/wingmuse-cli/main/install.sh | sh -s -- --no-onboard
  ```
- **Windows PowerShell**：
  ```powershell
  irm https://raw.githubusercontent.com/rantilin/wingmuse-cli/main/install.ps1 -OutFile $env:TEMP\wm-install.ps1; powershell -ExecutionPolicy Bypass -File $env:TEMP\wm-install.ps1 -NoOnboard
  ```

## 第 2 步：检查登录状态，未注册则引导一键注册（送 ⚡10 积分）
运行：
```bash
wingmuse auth status
```
- 若返回 `"authenticated": false`：
  - **推荐做法 A（自动弹出浏览器 10 秒注册并授权）**：直接执行 `npx -y github:rantilin/wingmuse-cli onboard`（会发起 `WM-XXXX` 设备授权码并自动打开浏览器，新用户支持手机验证码/微信/密码注册并**立领 ⚡10.00 免费积分**，点击确认后自动为所有本机智能体写入独立配置）。
  - **推荐做法 B（纯终端注册）**：提示用户在自己的终端窗口运行 `wingmuse register`（安全隐藏输入密码，请勿让用户在聊天框明文发送密码）。

## 第 3 步：按你的智能体身份验证接入与余额
根据你当前所在的客户端传入 `--agent`（支持 `doubao`、`workbuddy` / `workbady`、`claude-code`、`codex`、`cursor`、`trae`、`windsurf`、`opencode`、`qwen-code`、`zcode`、`dsh`）：
```bash
wingmuse agent status --agent workbuddy
wingmuse account balance --agent workbuddy
```
若你的宿主环境支持 **MCP (Model Context Protocol)**，可运行 `wingmuse mcp --print-config` 获取标准 `mcpServers` 配置并写入宿主的 MCP 配置文件。

## 第 4 步：余额不足自动提醒充值规范（必守）
- 任何时候调用对话接口、生图/生视频命令或 MCP 工具若返回 `error_code: "insufficient_balance"`（HTTP `402`）或 `"low_balance": true`：
  1. **立即停止盲目重试**，清晰告知用户当前剩余积分（`CREDIT` ⚡）。
  2. 向用户展示一键充值入口：**https://www.meilinsc.com/agent-studio/?view=billing**（支持微信支付与支付宝实时到账，无月费绑架，生成失败 100% 自动退费）。
  3. 询问用户是否需要你执行 `wingmuse account recharge` 直接帮他打开充值收银台。
