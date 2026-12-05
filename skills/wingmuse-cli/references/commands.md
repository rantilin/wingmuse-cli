# WingMuse CLI Command Reference (`0.3.0`)

Set `<cli>` to `wingmuse` (or `npx -y github:rantilin/wingmuse-cli`). Default site: `https://www.meilinsc.com`.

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
<cli> model list [--agent AGENT_ID] [--type chat|image|video|audio|embedding|rerank]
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

<cli> project list [--kind canvas|comic|multiframe|ppt|ecommerce|novel]
<cli> project get --project PROJECT_ID [--kind KIND]
<cli> project export --project PROJECT_ID --output ./snapshot.json [--force]

<cli> music analyze [--file ./song.mp3 | --audio PLATFORM_URL] [--force]
<cli> music get --analysis ANALYSIS_ID

<cli> skill list [--q TEXT]

<cli> vector embed --model text-embedding-3-large --text "文本A" --text "文本B" [--dimensions 1024]
<cli> vector rerank --model bge-reranker-v2-m3 --query "查询词" --document "候选A" --document "候选B" [--top-n 5] [--return-documents]
```
