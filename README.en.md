<div align="center">

# 🦋 WingMuse CLI (`wingmuse-cli`)

**One-command signup (with ⚡10 free credits) & instant multimodal AI bridge for Doubao, WorkBuddy, Claude Code, Codex, Cursor, Trae, and OpenCode.**

[![Version](https://img.shields.io/badge/version-0.6.1-7c3aed?style=flat-square)](https://github.com/rantilin/wingmuse-cli/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-10b981?style=flat-square)](./LICENSE)
[![MCP Ready](https://img.shields.io/badge/MCP-Stdio%20%26%20Streamable%20HTTP-2563eb?style=flat-square)](./README.md)

[**🌐 WingMuse Official Site**](https://www.meilinsc.com) · [**📖 中文文档 (Chinese README)**](./README.md) · [**📋 Full Command Reference**](./skills/wingmuse-cli/references/commands.md)

</div>

---

## Upgrade to 0.6.1 with one command

Use Node.js 18+ and choose one command. Both options include the Matrix module.

| Current installation | Command |
| --- | --- |
| Your CLI can install updates | `wingmuse update` |
| Your CLI only checks for updates, or you’re unsure | `npx -y github:rantilin/wingmuse-cli self install` |

You can run the second command directly without a preliminary update. To verify the installed version, run `wingmuse version`.

## Matrix management

With Node.js 18+ and a compatible server, run `wingmuse matrix help` to explore accounts, content, creation, publishing, inbox, analytics, cloud phones and team management. Select a workspace with `wingmuse matrix workspaces`, then pass `--workspace ID`. Preview changes locally with `--dry-run`. See the [Matrix command examples](./skills/wingmuse-cli/references/commands.md#matrix-management).

## Quick Start (Install + Register + Connect Agents in 30s)

```bash
# Universal (Windows / macOS / Linux with Node >= 18)
npx -y github:rantilin/wingmuse-cli onboard

# macOS / Linux shell installer
curl -fsSL https://raw.githubusercontent.com/rantilin/wingmuse-cli/main/install.sh | sh

# Windows PowerShell installer
irm https://raw.githubusercontent.com/rantilin/wingmuse-cli/main/install.ps1 | iex
```

## Key Highlights

1. **Instant Onboarding & Signup (`⚡10.00` Free Credits)**: Register directly in your terminal (`wingmuse register`) or via 1-click browser Device Auth (`WM-XXXX` with SMS/WeChat/Email).
2. **13+ Native Agent Integrations**: Automatically configures **Doubao (豆包)**, **WorkBuddy**, **Claude Code**, **Codex CLI & Desktop**, **Cursor**, **Trae**, **Windsurf**, **OpenCode**, **Cline**, **Qwen Code**, **ZCode**, and **DeepSeek Harness** with isolated credentials and automatic SHA-256 backups (`wingmuse agent restore`).
3. **Built-in Local MCP Server**: Run `wingmuse mcp` (stdio) or connect via Streamable HTTP (`https://www.meilinsc.com/agent-studio/api/cli/mcp`) to unlock 100+ chat, 4K image, cinema video, Suno music, and vector embedding/rerank models.
4. **Smart Low-Balance & Recharge Alerts**: Automatically notifies users and AI Agents when credits run low (`< ⚡5.00`) or hit `402 insufficient_balance`, with one-command top-up via `wingmuse account recharge` (WeChat Pay & Alipay supported, 100% auto-refund on failed jobs).

## License

Released under the [MIT License](./LICENSE).


## Codex and model workflows

On Node 18+, run `wingmuse capabilities` for the command contract. Pass `--agent codex-desktop` for Codex Desktop or `--agent codex` for the terminal. Use `model list --summary`, `model get --model ID`, and `model run --model ID` for any available modality. Inspect `schema`, `variants` and `media_fields` before supplying a parameter file. Use `flow plan --prompt TEXT --output plan.json` for a local preview. Adding `--ai` consumes a chat call. Run reviewed workflows with `flow run --plan plan.json --state run.json --yes`. Resume interrupted jobs with `flow resume --state run.json --yes`. The optional `--max-points` cap applies to each media call. Keep state files private.

### Singing lip sync

Run `wingmuse flow plan --agent codex-desktop --type singing --image face.png --audio song.mp3 --output sing.json` then `wingmuse flow run --agent codex-desktop --plan sing.json --image face.png --audio song.mp3 --state sing-state.json --yes --out performance.mp4`. Requires Node 18+, ffmpeg and ffprobe. Swap `--image` for `--video take.mp4` for matching single-face footage. Portraits use HappyWan followed by Sync Lipsync 3 (two video calls per segment). Existing footage uses only the second step. A second `--audio lead.wav` with an aligned isolated vocal skips separation. Tracks of 2–600 seconds are split near quiet phrase boundaries and joined locally with the original master. Each segment and the optional separation job can incur charges. Resume with the same audio and video arguments. Review the mouth movements for timing and occlusions.

### Speech and local subtitles

Use `wingmuse model get --agent codex-desktop --model doubao-tts-3.0` to inspect supported voices. Pass `--language zh-CN-x-sichuan --dialect-boost` for Sichuan acting guidance. Keep `--instructions` separate from `--text-file`. Preview with `model run --dry-run` before submitting. Add `--out call.mp3 --srt call.srt` to save both files. For an existing recording run `wingmuse speech subtitles --audio call.mp3 --text-file lines.txt --out call.srt` offline. FFmpeg and ffprobe are required for local subtitles. Timing is estimated from pauses.
