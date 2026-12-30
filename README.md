<div align="center">

# 🦋 WingMuse CLI (`wingmuse-cli`)

**一条命令注册开户（立送 ⚡10 免费算力），让豆包、WorkBuddy、Claude Code、Codex、Cursor、Trae 等智能体一键接入百款全模态 AI 大模型**

[![Version](https://img.shields.io/badge/version-0.6.1-7c3aed?style=flat-square)](https://github.com/rantilin/wingmuse-cli/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-10b981?style=flat-square)](./LICENSE)
[![MCP Ready](https://img.shields.io/badge/MCP-Stdio%20%26%20Streamable%20HTTP-2563eb?style=flat-square)](#4-主流智能体专属接入指南豆包--workbuddy--cursor--claude-code)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-f59e0b?style=flat-square)](./package.json)
[![Signup Bonus](https://img.shields.io/badge/新用户注册立赠-⚡10.00%20积分-ec4899?style=flat-square)](https://www.meilinsc.com)

[**🌐 WingMuse 官方网站**](https://www.meilinsc.com) · [**🎨 模型与 Skill 广场**](https://www.meilinsc.com/account/discover) · [**📖 实战教程**](https://www.meilinsc.com/account/help) · [**💳 在线充值收银台**](https://www.meilinsc.com/agent-studio/?view=billing) · [**English README**](./README.en.md)

</div>

## 一条命令升级到 0.6.1

使用 Node.js 18 或更高版本。根据当前安装情况选一条命令，升级时会一并安装矩阵模块。

| 当前安装情况 | 运行命令 |
| --- | --- |
| CLI 支持自动更新 | `wingmuse update` |
| 旧版只能查询版本，或不确定是否支持自动更新 | `npx -y github:rantilin/wingmuse-cli self install` |

选择第二条时直接运行即可，无需先执行 `wingmuse update`。升级后可用 `wingmuse version` 查看版本。

## 矩阵管理

矩阵命令覆盖账号、内容、创作、发布、消息、数据、云手机和团队八个板块。联网操作需要支持矩阵 CLI 的服务端。先查询可用空间，再把下方的 WS_ID 换成工作区编号。

```sh
wingmuse matrix help
wingmuse matrix workspaces
wingmuse matrix accounts list --workspace WS_ID --platform douyin
wingmuse matrix content list --workspace WS_ID --kind video
wingmuse matrix publish execute --workspace WS_ID --id TASK_ID --dry-run
```

用 `wingmuse matrix help publish execute` 查看单条命令的参数。写操作先用 `--dry-run` 离线检查，再按授权加 `--yes`。正式发布另需 `--mode publish --confirm-publish`，计费另需 `--confirm-charge`。参阅[矩阵命令示例](./skills/wingmuse-cli/references/commands.md#matrix-management)。

## Codex 与多步创作

使用 Node.js 18 及以上版本。桌面版用 `--agent codex-desktop`，终端版用 `--agent codex`。已接入的设备可以沿用原授权。更新 Skill 用 `wingmuse self install --agent codex-desktop --install-skill`。

```sh
wingmuse capabilities
wingmuse model list --agent codex-desktop --summary
wingmuse model list --agent codex-desktop --task digital-human
wingmuse model get --agent codex-desktop --model media:59c1766122f5589d
wingmuse model pick --agent codex-desktop --type video --quality standard --prompt "风吹过麦田"
wingmuse model run --agent codex-desktop --model media:5229ec84a27ffe82 --type speech --prompt "晚风吹过操场。" --wait --out voice.mp3
wingmuse flow plan --agent codex-desktop --type digital-human --prompt "讲述春日校园" --output plan.json
wingmuse flow run --agent codex-desktop --plan plan.json --yes --parallel 2 --state progress.json --out film.mp4
wingmuse flow status --agent codex-desktop --state progress.json
wingmuse flow resume --agent codex-desktop --state progress.json --yes
```

- `model list` 可按 `--type`、`--task`、`--q` 过滤。模型的细分能力在 `model get` 的 `variants`，用 `--variant ID` 指定。扩展模型按 `schema` 和 `media_fields` 传 `--params-file` 与 `--file 字段=路径`。普通模型可重复传 `--image`、`--video`、`--audio`。
- 自动选型用 `model run --model auto --type image|video`。显式模型优先。图片和视频按目标、质量、规格、价格及近期稳定性选型。其他类型可以直接指定目录 ID。向量化和重排分别使用 `input` 或 `query`、`documents`。
- 默认 `flow plan` 在本地拆解，不提交生成任务。加 `--ai` 会调用一次对话模型整理创作简报，按账号计费。计划支持 `singing`、`chat`、`speech`、`music`、`digital-human`、`image`、`video`，可编辑 JSON 添加其他模型。数字人默认 HappyWan，提供形象、台词或配音可跳步。
- 计划文件形如 `{"version":1,"steps":[{"id":"art","type":"image","model":"auto","prompt":"海边的日落"},{"id":"film","type":"video","model":"muse","image_urls":["{{art.job}}"],"prompt":"浪花拍打礁石"}]}`。可引用前置步骤的 `{{id.text}}`、`{{id.job}}`、`{{id.id}}`。本地素材写成 `input:image:0`，执行时传 `--image PATH`，视频、音频同理。不要在计划里写密钥。
- 执行及恢复要有用户授权并加 `--yes`。默认串行，`--parallel` 在 1 到 4 之间。媒体的 `--max-points` 是每次生成的上限，对话和向量调用另计。独立保存每次执行的状态文件，其中包含输入和结果，应妥善保管。勿同时运行同一状态文件。

### 四川话配音和本地字幕

先用 `model get --model doubao-tts-3.0` 查看支持的音色。每个角色使用自己的台词文件和参数。以下示例只生成四川话客服，其他角色可保留原录音。

```sh
wingmuse model run --agent codex-desktop --model doubao-tts-3.0 --text-file 客服.txt --voice multi_female_jietingkefu_wanjun_v3_uranus_bigtts --language 四川话 --dialect-boost --instructions "电话回访，耐心听对方说完" --speed 1 --out 客服.mp3 --srt 客服.srt --dry-run
wingmuse speech subtitles --audio 客服.mp3 --text-file 客服.txt --out 校对.srt
```

第一条命令预览参数，获得生成授权后去掉 `--dry-run`。方言强化通过 `voice_instruction` 补充四川话语气提示。第二条命令只读取本地录音和原文，无需登录。字幕依赖 FFmpeg 和 ffprobe，按波形停顿估算时间，适合单人干声。导出前请核对台词与录音，特别是改词、长停顿和多人重叠处。已有任务可用 `generation wait --agent codex-desktop --generation ID --out 客服.mp3 --text-file 客服.txt --srt 客服.srt` 取回，避免重提。

### 演唱口型同步

用 Node 18+、FFmpeg 和 ffprobe，在 PATH 中可以找到这三个程序。使用原曲驱动嘴型，单张人物图默认 HappyWan 生成动作，再由 Sync Lipsync 3 复用同一人声校正唇形。可用 `--refine-model ID` 指定校正模型。已有等长或更长的正脸单人视频时，把两行的 `--image face.png` 都改成 `--video take.mp4`，默认使用 Sync Lipsync 3。歌曲和视频从同一时间点开始。

```sh
wingmuse flow plan --agent codex-desktop --type singing --image face.png --audio song.mp3 --output sing.json
wingmuse flow run --agent codex-desktop --plan sing.json --image face.png --audio song.mp3 --state sing-state.json --yes --out performance.mp4
wingmuse flow status --agent codex-desktop --state sing-state.json
```

- 默认先分离人声。已有等长、同起点的干声时，计划和执行命令都在原曲后追加 `--audio lead.wav`，跳过人声分离。第一条音频始终作为成片原声，不合成朗读，不加字幕。
- 2–600 秒的原曲自动在低音量处切分，约每 30 秒一段，人物图每段两次视频模型调用，已有视频每段一次。片段保留重叠边缘，合成时按原曲时间轴裁回并核对音画时长。计费包括分离和各段生成，`--max-points` 限制单次媒体调用。选择其他模型前核对其输入与时长限制。
- 中断时用 `wingmuse flow resume --agent codex-desktop --state sing-state.json --audio song.mp3 --yes --out performance.mp4`。有第二条音轨或本地视频时，恢复命令也需按原顺序提供。在同一状态下保留已完成片段并校验本地原件。
- 成片在本地生成。唱词密集、多人合声、侧脸或嘴部遮挡会影响准确度，请抽检闭唇音、停顿和长音。没有显式歌词输入或逐字准确率保证。断线后先恢复已有任务，未确认的同步调用应核对账单。输出文件已存在时需明确传 `--force`。

---

## ✨ 为什么选择 WingMuse CLI？

在使用 **豆包（Doubao）**、**WorkBuddy**、**Claude Code**、**Codex**、**Cursor**、**Trae**、**OpenCode** 或 **千问 CLI** 时，你往往需要分别申请十几个平台的 API Key，还缺少原生的 **2K/4K 生图、电影级视频生成、Suno 音乐创作、编曲解析与高维向量检索** 能力。

**`wingmuse-cli`** 是 [WingMuse 多模态 AI 创作工作台](https://www.meilinsc.com) 的官方开源命令行与本地 **MCP（Model Context Protocol）** 桥接器：

- 🚀 **极速一键导入 + 自动注册开户**：无需提前去网页繁琐配置，终端一条命令即可完成安装、新用户注册（**立赠 ⚡10.00 体验积分，等值 ¥10，永不清零**）并自动探测配置本机已安装的智能体。
- 🤖 **原生打通 13+ 主流智能体与 AI IDE**：开箱支持 **豆包（Doubao）**、**WorkBuddy**、**Claude Code**、**Codex CLI / Desktop**、**Cursor**、**Trae**、**Windsurf**、**OpenCode**、**Cline**、**千问 CLI（Qwen Code）**、**ZCode** 与 **DeepSeek Harness**。
- 🎬 **百余款旗舰全模态能力即插即用**：
  - **文本对话网关**：同时兼容 OpenAI `/v1/chat/completions`（SSE 流式）、`/v1/responses` 与 Anthropic `/v1/messages` 原生协议（聚合 GPT-5.6、Claude Sonnet 5、DeepSeek V4.1、Qwen 4 Max 等）。
  - **视觉、视频与音频创作**：Seedance 2.5、可灵 4.0、通义万相 Wan 3.0、VO-4 Omni、Seedream 5.5、GPT-Image-2、Suno 音乐生成与编曲拆解。
  - **工作台资产协同**：直接在终端读取与导出 AI 漫剧、无限画布 V2、PPT、长篇小说工程、超级智能体文档与站内信，内置 `text-embedding-3-large` 与 `bge-reranker-v2-m3` 向量重排。
- 💡 **智能余额守护与没钱提醒充值**：当算力积分不足（HTTP `402`）或余额偏低（`< ⚡5.00`）时，对话窗口、MCP 工具与终端会自动弹出清晰的充值提醒，运行 `wingmuse account recharge` 即可一键唤起微信/支付宝收银台，**无月费绑架，生成失败 100% 自动退费**。
- 🛡️ **凭证隔离与一键无损恢复**：每个智能体拥有独立会话凭证，写入配置前自动计算 SHA-256 快照备份，随时一行 `wingmuse agent restore` 完整还原。

---

## 💬 懒人最爱：复制一句话发给你的智能体自动接入

如果你正在使用 **豆包、WorkBuddy、Claude Code、Codex、Cursor、Trae 或 OpenCode**，直接把下面这句话发给它即可全自动导入：

```text
请阅读 https://github.com/rantilin/wingmuse-cli 的 AGENTS.md，帮我一键安装 wingmuse CLI，引导我完成新用户注册（领 ⚡10 免费积分），并把 WingMuse 的对话模型、MCP 工具与多模态生成能力接入当前智能体。
```

---

## ⚡ 30 秒终端一键安装与注册向导

### 方式一：`npx` 跨平台免安装直跑（推荐，支持 Windows / macOS / Linux）

```bash
npx -y github:rantilin/wingmuse-cli onboard
```

### 方式二：macOS / Linux 一键脚本

```bash
curl -fsSL https://raw.githubusercontent.com/rantilin/wingmuse-cli/main/install.sh | sh
```

### 方式三：Windows PowerShell 一键脚本

```powershell
irm https://raw.githubusercontent.com/rantilin/wingmuse-cli/main/install.ps1 | iex
```

> **执行后会发生什么？**
> 1. 自动将 `wingmuse` 命令与官方 `wingmuse-cli` Skill 技能包安装到本机。
> 2. 自动扫描你电脑上已安装的 **豆包、WorkBuddy、Claude Code、Codex、Cursor、Trae** 等客户端。
> 3. 弹出接入菜单：**输入 `1` 可直接在终端 10 秒创建新账号（立到账 ⚡10.00 积分）**；输入 `2` 可弹出浏览器使用**手机短信验证码 / 微信扫码**一键注册并授权。
> 4. 自动为检测到的全部智能体写入专属 API Key、MCP 服务与 Skill 技能！

---

## 🏗️ 架构概览

```mermaid
flowchart LR
    subgraph Local["💻 用户本地终端与桌面智能体"]
        A1["豆包 Doubao"]
        A2["WorkBuddy"]
        A3["Claude Code / Codex"]
        A4["Cursor / Trae / OpenCode"]
        CLI["🦋 wingmuse CLI & 本地 MCP"]
    end

    subgraph Cloud["☁️ WingMuse 多模态云端网关 (meilinsc.com)"]
        GW["OpenAI / Anthropic / MCP 统一协议层"]
        M1["对话大模型矩阵"]
        M2["2K/4K 生图 · 高清视频 · Suno 音乐"]
        M3["AI 漫剧 · 无限画布 · 向量检索"]
        BILL["⚡ 积分账本 · 没钱提醒充值 · 失败自动退费"]
    end

    A1 & A2 & A3 & A4 <--> CLI
    CLI <-->|"独立隔离凭证 (wmp_ / wmt_)"| GW
    GW --> M1 & M2 & M3
    GW <--> BILL
```

---

## 🤖 主流智能体专属接入指南（豆包 / WorkBuddy / Cursor / Claude Code）

运行 `wingmuse onboard` 会自动为你完成配置；如果你想单独接入某个工具，也可按下方命令一键绑定：

### 1. 接入 豆包（Doubao CLI / 桌面端 MCP）
```bash
# 一键绑定豆包配置、Skill 与 MCP
wingmuse onboard --agent doubao

# 查看打印出的标准 MCP 配置（可直接粘贴至豆包桌面端 / 智能体 MCP 设置）
wingmuse mcp --agent doubao --print-config
```

### 2. 接入 WorkBuddy（兼容 `--agent workbuddy` / `workbady`）
```bash
# 自动写入 ~/.workbuddy/models.json、~/.workbuddy/mcp.json 与专属 Skill
wingmuse onboard --agent workbuddy

# 随时切换 WorkBuddy 默认大模型
wingmuse agent model set --agent workbuddy --model gpt-5.6-sol
```

### 3. 接入 Cursor / Trae / Windsurf / Claude Desktop（MCP 模式）
`wingmuse` 内置零依赖标准 MCP 服务（同时支持远端 Streamable HTTP 与本地 `stdio`），无需额外安装第三方代理即可让 IDE 直接调用生图、生视频、查余额与一键充值工具：

```json
{
  "mcpServers": {
    "wingmuse": {
      "command": "npx",
      "args": ["-y", "github:rantilin/wingmuse-cli", "mcp"]
    }
  }
}
```
> 提示：运行 `wingmuse onboard --agent cursor` 或 `wingmuse onboard --agent trae` 会自动在保留原有 MCP 服务的前提下无损合并写入配置。

### 4. 接入 Claude Code / Codex / OpenCode / 千问 CLI
```bash
wingmuse onboard --agent claude-code,codex,opencode,qwen-code
```
- **Claude Code**：自动写入 `~/.claude/settings.json` 原生 Anthropic `/v1/messages` 网关与 `~/.claude/skills/wingmuse-cli`。
- **Codex CLI**：自动托管 `~/.codex/config.toml` 的 `[profiles.wingmuse]` 块，支持一键无损剥离恢复。

---

## 💳 账户查询与「没钱自动提醒充值」机制

WingMuse 采用透明的按量积分制（**⚡1 积分 = ¥1 人民币**，新用户注册即送 **⚡10.00 积分**，无包月强制扣费，任何生成任务失败 **100% 自动原路退回积分**）。

1. **低余额主动预警**：当可用余额低于 `⚡5.00` 时，CLI 与 MCP 工具会在 `stderr` 及返回元数据中附带温馨提醒，避免批量生成任务中途中断。
2. **余额耗尽精准拦截与引导（HTTP `402 insufficient_balance`）**：当积分用尽时，无论是豆包 / WorkBuddy 对话窗口还是终端命令行，都会立即收到醒目的充值指引：
   ```text
   ╭────────────────────────────────────────────────────────────────────╮
   │ ⚠️  WingMuse 积分余额不足（当前可用: ⚡0.00 CREDIT）
   │ 👉 终端一键充值: wingmuse account recharge
   │ 🌐 网页收银台:   https://www.meilinsc.com/agent-studio/?view=billing
   │ ✨ 支持微信支付 / 支付宝实时到账 · 无月费绑架 · 失败 100% 自动退费
   ╰────────────────────────────────────────────────────────────────────╯
   ```
3. **一行命令极速充值**：
   ```bash
   # 查询当前实时余额、今日消耗与每日安全限额
   wingmuse account balance

   # 直接唤起浏览器微信/支付宝充值弹窗
   wingmuse account recharge

   # 或直接在终端指定金额与支付方式（wechat / alipay）创建充值订单并打开支付页
   wingmuse account recharge --amount 50 --method wechat
   ```

---

## 🎨 常用命令速查

```bash
# 1. 查看已接入的全部模型（可按 chat / image / video / audio / embedding / rerank 过滤）
wingmuse model list --type video

# 2. 在终端直接与前沿大模型对话
wingmuse chat "帮我设计一个 15 秒国风奇幻短片的三镜头分镜提示词"

# 3. 提交高清视频 / 2K 生图任务并等待下载成品到本地
wingmuse generation create \
  --model seedance-2.0 \
  --type video \
  --prompt "雨夜赛博朋克霓虹街头，慢镜头推轨，电影级体积光，4K超清" \
  --aspect-ratio 16:9 \
  --duration 5 \
  --wait \
  --out ./cyberpunk.mp4

# 4. 图生视频（本地图片会自动安全上传并引用）
wingmuse generation create \
  --model seedance-2.0 \
  --type video \
  --image ./hero-frame.png \
  --prompt "镜头缓缓环绕主角推进，衣袂随风飘动" \
  --wait

# 5. 音频编曲智能拆解（返回曲风、乐器、情绪与可直接复用的 Suno Style Prompt）
wingmuse music analyze --file ./demo.mp3

# 6. 多语种文本向量化与重排序（RAG 检索利器）
wingmuse vector embed --text "AI 漫剧角色定妆" --text "无限画布节点编排"
wingmuse vector rerank --query "如何生成一致性角色视频" --document "文档A" --document "文档B" --return-documents

# 7. 一键无损还原某个智能体接入前的原始本地配置
wingmuse agent restore --agent workbuddy
```

完整命令与参数说明请参阅 [`skills/wingmuse-cli/references/commands.md`](./skills/wingmuse-cli/references/commands.md)。

---

## 🔒 安全与隐私承诺

- **本地最小权限存储**：所有本地会话令牌均以 `0600` 权限保存在 `~/.wingmuse/` 目录，不同智能体（如 `doubao` 与 `workbuddy`）使用完全隔离的专属凭证，互不干扰，且随时可在 [WingMuse 本地接入管理页](https://www.meilinsc.com/agent-studio/?view=local&sub=sessions) 单设备秒级吊销。
- **每日消费安全护栏**：支持设置本地 Agent 每日积分消费上限（北京时间 00:00 自动重置），防止自动化脚本意外超支。
- **备份可逆**：修改任何第三方智能体配置文件前均自动建立 SHA-256 备份清单，`wingmuse agent restore` 秒级复原。

---

## 开发与打包

运行时只依赖 Node.js 内置模块。修改 `src/wingmuse.mjs` 或 `bin/` 下的功能模块后，在包目录运行 `npm install`、`npm run build:cli` 和 `npm test`。将生成的 `bin/wingmuse.mjs` 一并提交。用 `npm run check:cli` 检查单文件入口是否与源码一致。旧更新器仍会请求独立模块，请保留原有下载名。

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源。欢迎提交 Issue 与 Pull Request，一起把全模态创作能力带给每一个 AI 智能体！
