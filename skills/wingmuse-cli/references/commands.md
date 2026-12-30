# WingMuse CLI Command Reference (`0.6.2`)

Set `<cli>` to `wingmuse` (or `npx -y github:rantilin/wingmuse-cli`). Default site: `https://www.meilinsc.com`.

## Upgrade with Node.js 18+

Choose one command to install the latest CLI with Matrix support.

- For a CLI with self-update support, run `wingmuse update` once.
- For an older CLI that only reports available updates, or if you’re unsure, run `npx -y github:rantilin/wingmuse-cli self install` directly. No preliminary update is needed.

Use `wingmuse version` to verify the installed version. `wingmuse update --check` only checks for available updates.

## Matrix management

```text
<cli> matrix help [SECTION] [ACTION]
<cli> matrix workspaces [--agent AGENT_ID]
<cli> matrix bootstrap --workspace WS
<cli> matrix accounts list --workspace WS [--platform douyin] [--status active] [--q TEXT]
<cli> matrix content list --workspace WS [--source SOURCE] [--kind video]
<cli> matrix content upload --workspace WS --file PATH --kind video --dry-run
<cli> matrix create list --workspace WS
<cli> matrix create estimate --workspace WS --mode gen_hooks --count 2
<cli> matrix publish preflight --workspace WS --params-file posts.json --dry-run
<cli> matrix publish list --workspace WS [--approval-state pending]
<cli> matrix publish execute --workspace WS --id TASK_ID --dry-run
<cli> matrix inbox leads --workspace WS [--account-id ID]
<cli> matrix analytics overview --workspace WS --days 7
<cli> matrix phones list --workspace WS --limit 20
<cli> matrix team list --workspace WS
```

Use Node.js 18+ with a server supporting the Matrix CLI. Omit `--workspace` for the personal workspace. An explicit `--agent` uses that agent's tool token. For JSON payloads supply `--params` or `--params-file FILE` (use `-` for stdin). Preflight and bulk task files contain an object with an `items` array of up to 80 posts. Each post has its own `account_id`, `title`, `publish_type` and media fields. For downloads specify `--out FILE`. Files are protected from overwrite unless `--force` is given.

`--dry-run` checks local parameters only. All non-GET requests need `--yes`, including preflight. Bulk tasks follow team approval rules. Only use `publish bulk --skip-approval` with explicit authorization. Execution defaults to a draft. After approval, actual publication additionally needs `--mode publish --confirm-publish`. Charges, posting receipts and device release require `--confirm-charge`, `--confirm-published` and `--confirm-release` respectively. Use the web app for SMS challenges, remote device control and enabling recurring charges.

## 1. One-Click Install, Onboarding, Register & MCP
```text
<cli> version
<cli> self install
<cli> update [--check]
<cli> onboard [--agent doubao,workbuddy,claude-code] [--site https://www.meilinsc.com]
<cli> register [--username USER_OR_EMAIL --password-stdin --agree-terms] [--invite CODE]
<cli> auth register | login [--username USER | --auth-key-stdin] | status | logout
<cli> mcp [--agent AGENT_ID] [--print-config]
```

## 2. Local Agent Setup, Model Switching & Restore
Supported `AGENT_ID`: `doubao` (alias `豆包`), `workbuddy` (alias `workbady`), `claude-code`, `codex`, `codex-desktop`, `cursor`, `trae`, `windsurf`, `opencode`, `cline`, `qwen-code` (alias `qwen`), `zcode`, `dsh`.
```text
<cli> agent list
<cli> agent connect --agent AGENT_ID [--code tgc_ONE_TIME_CODE | --auth-key-stdin]
<cli> agent authorize-tools --agent AGENT_ID [--code tgc_ONE_TIME_CODE | --auth-key-stdin]
<cli> agent status --agent AGENT_ID
<cli> agent model list --agent AGENT_ID
<cli> agent model current --agent AGENT_ID
<cli> agent model set --agent AGENT_ID --model MODEL_ID [--small-model SMALL_MODEL_ID]
<cli> agent restore --agent AGENT_ID [--whole-file]
<cli> agent disconnect --agent AGENT_ID
```

## 3. Account, Balance & Recharge ("没钱提醒充值")
```text
<cli> account balance [--agent AGENT_ID]
<cli> account recharge [--amount 50 --method wechat|alipay] [--no-browser]
<cli> account bills [--agent AGENT_ID] [--page 1] [--size 20] [--start YYYY-MM-DD] [--end YYYY-MM-DD]
<cli> account summary [--agent AGENT_ID] [--start YYYY-MM-DD] [--end YYYY-MM-DD]
<cli> account orders [--agent AGENT_ID] [--page 1] [--size 20]
<cli> account order --order ORDER_ID
<cli> account calls [--agent AGENT_ID] [--page 1] [--size 20] [--status STATUS] [--model FRAG] [--failed-only]
<cli> account call --call CALL_ID
<cli> account call-summary [--agent AGENT_ID] [--failed-only]
```

## 4. Models, Uploads & Multimodal Media Generation
```text
<cli> model list [--agent AGENT_ID] [--type chat|image|video|audio|text|model3d|file|embedding|rerank]
<cli> model get --model MODEL_ID [--type TYPE]
<cli> chat "写一段分镜脚本" [--agent AGENT_ID] [--model MODEL_ID] [--json]
<cli> upload file --file ./ref.png [--agent AGENT_ID]

<cli> generation request-id
<cli> generation create --model seedance-2.0 --type video --prompt "PROMPT" [--aspect-ratio 16:9] [--duration 5] [--image ./ref.png] [--wait] [--out ./video.mp4]
<cli> generation get --generation GENERATION_ID
<cli> generation wait --generation GENERATION_ID
<cli> generation request --request REQUEST_UUID
```

## 5. Works, Documents, Mailbox, Projects, Music, Skills & Vectors
```text
<cli> work list [--type image|video|audio] [--status completed] [--query TEXT]
<cli> work get --work WORK_ID
<cli> work download --work WORK_ID --output ./out.mp4 [--force]

<cli> document list [--query TEXT]
<cli> document get --document DOC_ID
<cli> document download --document DOC_ID --output ./report.md [--force]

<cli> message list
<cli> message get --message MSG_ID

<cli> project list [--kind canvas|comic|multiframe|ppt|ecommerce|novel] [--limit 20] [--offset 0]
<cli> project get --project PROJECT_ID [--kind KIND]
<cli> project export --project PROJECT_ID [--kind KIND] --output ./snapshot.json [--force]

<cli> music analyze [--file ./song.mp3 | --audio PLATFORM_URL] [--force]
<cli> music get --analysis ANALYSIS_ID

<cli> skill list [--q TEXT]

<cli> vector embed --model text-embedding-3-large --text "文本A" --text "文本B" [--dimensions 1024]
<cli> vector rerank --model bge-reranker-v2-m3 --query "查询词" --document "候选A" --document "候选B" [--top-n 5] [--return-documents]
```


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

## Seed Speech 3.0 and SRT

```text
<cli> model run --agent AGENT_ID --model doubao-tts-3.0 --text-file lines.txt --voice VOICE_ID --language 四川话 --dialect-boost --instructions TEXT --speed 1 --out call.mp3 --srt call.srt --dry-run
<cli> generation wait --agent AGENT_ID --generation ID --out call.mp3 --text-file lines.txt --srt call.srt
<cli> speech subtitles --audio call.mp3 --text-file lines.txt --out local.srt
```

Remove `--dry-run` after authorization. `generation create` also accepts these speech controls. The CLI maps `language_code`, `instructions`, and `response_format` to `language`, `voice_instruction`, and `output_format`. Sichuan `dialect_boost` adds acting guidance. `enable_subtitle: true` requires explicit audio and SRT paths. Timings are local waveform estimates, up to 1 hour and 10,000 script characters. Provide the full script when recovering jobs. FFmpeg and ffprobe must be on PATH for SRT export. Successful exports include `duration_seconds`, `subtitle_path`, `subtitle_count` and `alignment`.

## 长任务等待和恢复

`generation wait`、`generation create --wait`、`model run --wait` 和 `flow run/resume` 支持 `--timeout 秒数`。默认每个任务等待 3600 秒。等待期间，stderr 的 `generation_waiting` 事件提供任务编号、状态和本次已等待秒数。

退出码 3 和 `generation_pending` 表示本机停止等待，服务端仍有任务。不要重新提交。单个任务按返回的 `generation_id` 运行 `wingmuse generation wait --agent codex-desktop --generation ID --out video.mp4`。流程按原状态文件运行 `wingmuse flow resume --agent codex-desktop --state progress.json --yes --out video.mp4`，保留原有素材参数。离线 `flow status` 的 `checked_at` 表示最近一次写入状态文件的时间。
