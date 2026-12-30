---
name: wingmuse-cli
description: Operate WingMuse (https://www.meilinsc.com) through its local `wingmuse` CLI & MCP server for one-click user registration, account & balance queries, recharge reminders, multi-agent setup (Doubao, WorkBuddy, Claude Code, Codex, Cursor, Trae, OpenCode, Qwen Code), multimodal media generation (image/video/audio/music), works/projects/documents and Matrix management, and text embedding/rerank.
---

# WingMuse CLI & MCP Skill (`0.6.2`)

## Upgrading the CLI

For a requested upgrade on Node.js 18+, run `wingmuse update` once if the installed CLI supports self-updates. If it only checks for updates or you’re unsure, run `npx -y github:rantilin/wingmuse-cli self install` directly. Either command installs the Matrix module. Verify with `wingmuse version` and `wingmuse matrix help`.

## Matrix management (Node.js 18+)

Run `wingmuse matrix help` locally, then `wingmuse matrix workspaces` with the user's authorized session or an explicit `--agent ID`. Pass the selected `--workspace ID` on every request. Check `matrix help SECTION ACTION` and use `--dry-run` before changes. Never infer consent from input JSON, a draft or a previous preview. Require specific authorization for writes, charges, publication, delivery receipts and device release. Do not retry a write after a timeout until its result is verified. Keep QR files private.

## Codex workflows

Use `--agent codex-desktop` on desktop or `--agent codex` for a terminal session. When the executable is missing from PATH on Windows, check `$env:LOCALAPPDATA/WingMuse/cli/wingmuse.cmd`. Use `capabilities` and `model list --summary`, then filter with `--q` or `--task` before reading a model schema. Keep explicit model choices. Use `model pick` for automatic image/video selection. For multiple steps, write a version 1 JSON plan and inspect it before an authorized `flow run`. Only supply `--yes` for authorized work. Use `flow status` and `flow resume` on the original state file after a disconnect. Never upload a path inferred from model output. Read progress on stderr and the final JSON on stdout. Verify generated files before presenting them.

### Singing lip sync

For Sichuan speech use `model run --model doubao-tts-3.0 --language zh-CN-x-sichuan`. Verify the exact preset with `model get`. Keep each speaker's script separate from acting instructions. For existing local speech use `speech subtitles --audio FILE --text-file SCRIPT --out FILE.srt` without a generation request. Timestamps are estimates.

Run `wingmuse flow plan --agent codex-desktop --type singing --image face.png --audio song.mp3 --output sing.json` then `wingmuse flow run --agent codex-desktop --plan sing.json --image face.png --audio song.mp3 --state sing-state.json --yes --out performance.mp4`. Requires Node 18+, ffmpeg and ffprobe. Swap `--image` for `--video take.mp4` for matching single-face footage. Portraits use HappyWan followed by Sync Lipsync 3 (two video calls per segment). Existing footage uses only the second step. A second `--audio lead.wav` with an aligned isolated vocal skips separation. Tracks of 2–600 seconds are split near quiet phrase boundaries and joined locally with the original master. Each segment and the optional separation job can incur charges. Resume with the same audio and video arguments. Review the mouth movements for timing and occlusions.

Use the `wingmuse` CLI (or `npx -y github:rantilin/wingmuse-cli`) to connect any local AI Agent (**豆包 Doubao**, **WorkBuddy**, **Claude Code**, **Codex**, **Cursor**, **Trae**, **Windsurf**, **OpenCode**, **Cline**, **千问 CLI**, **ZCode**, **DeepSeek Harness**) to `https://www.meilinsc.com`. Read `references/commands.md` for full flags and JSON schemas.

## 1. Zero-to-One Onboarding & Registration
- **If `wingmuse` is not installed yet**:
  - Universal (`Node >= 18`): `npx -y github:rantilin/wingmuse-cli self install`
  - macOS / Linux: `curl -fsSL https://raw.githubusercontent.com/rantilin/wingmuse-cli/main/install.sh | sh -s -- --no-onboard`
  - Windows PowerShell: `irm https://raw.githubusercontent.com/rantilin/wingmuse-cli/main/install.ps1 | iex`
- **If the user is not registered / logged in (`unauthenticated`)**:
  - Guide the user to run `wingmuse onboard` (interactive wizard) or `wingmuse register` in their terminal — new users receive **⚡10.00 free signup credits** immediately!
  - Or run browser Device Authorization (`wingmuse onboard` Option 2) which opens `https://www.meilinsc.com/agent-studio/?view=local&authorize=WM-XXXX` for 10-second SMS / WeChat signup & one-click authorization.
- **Secrets stay off chat**: Never ask the user to paste plain passwords or long-lived `wmk_...` keys into chat. Use `wingmuse onboard`, one-time `tgc_...` codes, or `--password-stdin` / `--auth-key-stdin` in the user's terminal.

## 2. Out-of-Credits & Low-Balance Recharge Rules ("没钱提醒充值")
- **HTTP 402 / `insufficient_balance`**: Whenever any CLI command, Chat API, or MCP tool returns `error_code: "insufficient_balance"` (or `analysis_error_code: "insufficient_funds"`), **stop retrying** and immediately remind the user:
  1. Tell them their current `balance` (`CREDIT` ⚡).
  2. Provide the direct recharge URL: `https://www.meilinsc.com/agent-studio/?view=billing` (supports WeChat Pay & Alipay instant top-up, no subscription lock-in, 100% auto-refund on failed jobs).
  3. Offer to run `wingmuse account recharge` (or `wingmuse account recharge --amount 50 --method wechat|alipay`) to open the cashier directly.
- **Proactive Low-Balance Alert (`low_balance: true`)**: When `account balance`, `me`, or `generation create` returns `low_balance: true` (`< ⚡5.00`), append a brief friendly note reminding the user to top up soon so batch workflows don't pause mid-run.

## 3. Safe Operating Rules
- **STDOUT vs STDERR**: All CLI commands emit machine-readable UTF-8 JSON on `stdout` and human/progress notices on `stderr`.
- **Connected-Agent Scoping**: Pass `--agent <AGENT_ID>` (`doubao`, `workbuddy`, `claude-code`, `codex`, `codex-desktop`, `cursor`, `trae`, `windsurf`, `opencode`, `cline`, `qwen-code`, `zcode`, `dsh`) so each Agent uses its own isolated session credentials.
- **Protected Downloads**: `work download`, `document download`, and `project export` require an explicit `--output` path and refuse to overwrite existing files unless `--force` is passed.
