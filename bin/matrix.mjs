import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export const sections = {
  accounts: "账号", content: "内容", create: "创作", publish: "发布",
  inbox: "消息", analytics: "数据", phones: "云手机", team: "团队",
};

// This closed catalog drives both discovery and dispatch. A user cannot supply a route or verb.
const commands = new Map();
const words = s => s ? s.split(" ") : [];
function add(name, method, route, options = {}) {
  const { query, fields, filter, required, ...rest } = options;
  commands.set(name, {
    name, method, route, query: words(query), fields: words(fields),
    filter: words(filter), required: words(required), ...rest,
  });
}
function crud(section, prefix, route, fields, required, options = {}) {
  const name = section + " " + (prefix ? prefix + "-" : "");
  add(name + "create", "POST", route, { fields, required });
  add(name + "update", "PATCH", route + "/:id", { fields, ...options });
  add(name + "delete", "DELETE", route + "/:id");
}
const download = { download: true };
const charged = { charge: true };
const range = "days start end platform";
const proxy = "proxy_override proxy_region";

add("workspaces", "GET", "/workspaces");
add("bootstrap", "GET", "/bootstrap");
add("accounts list", "GET", "/bootstrap", { pick: "accounts", filter: "q platform status group_id owner_member_id operator_id limit" });
for (const key of ["groups", "platforms", "city_nodes", "fingerprints", "proxies", "share_links", "summary"]) {
  add("accounts " + key.replace("_", "-"), "GET", "/bootstrap", { pick: key });
}
crud("accounts", "", "/accounts", "nickname platform remark group_ids owner_member_id operators proxy_id fingerprint_id", "platform nickname", { fields: "nickname remark group_ids owner_member_id operators proxy_id fingerprint_id" });
add("accounts check", "POST", "/accounts/check", { fields: "account_ids" });
add("accounts batch", "POST", "/accounts/batch", { fields: "account_ids action group_ids owner_member_id operators auth_track proxy_mode proxy_id proxy_region", required: "account_ids action" });
add("accounts import", "POST", "/accounts/import", { required: "items" });
add("accounts export", "GET", "/accounts/export.csv", download);
crud("accounts", "group", "/groups", "name color visibility description member_ids", "name");
add("accounts group-reorder", "POST", "/groups/reorder", { fields: "ordered_ids", required: "ordered_ids" });
crud("accounts", "fingerprint", "/fingerprints", "name os_type", "name");
add("accounts fingerprint-randomize", "GET", "/fingerprints/randomize", { query: "os" });
crud("accounts", "proxy", "/proxies", "name host port protocol region", "name host port");
add("accounts proxy-check", "POST", "/proxies/:id/check");
crud("accounts", "share", "/share-links", "name note ttl account_ids", "name account_ids", { fields: "name" });
add("accounts bookmarks", "GET", "/bookmarks", { query: "account_id" });
add("accounts bookmark-create", "POST", "/bookmarks", { fields: "account_id label url group_id", required: "account_id label url" });
add("accounts bookmark-delete", "DELETE", "/bookmarks/:id");
crud("accounts", "bookmark-group", "/bookmark-groups", "name bookmark_ids", "name");
add("accounts qr-start", "POST", "/qr/start", { fields: "platform " + proxy, required: "platform", qr: true });
add("accounts qr-poll", "GET", "/qr/:session", { qr: true });
add("accounts qr-cancel", "POST", "/qr/:session/cancel");
add("accounts rescan-start", "POST", "/accounts/:id/qr/start", { fields: proxy, qr: true });
add("accounts rescan-poll", "GET", "/accounts/:id/qr/:session", { qr: true });
add("accounts rescan-cancel", "POST", "/accounts/:id/qr/:session/cancel");
add("accounts verify", "POST", "/accounts/:id/session/verify", { fields: "proxy_override" });
add("accounts clear-session", "DELETE", "/accounts/:id/session");
add("accounts connectors", "GET", "/connectors");
add("accounts sandbox-status", "GET", "/sandbox/status");

add("content list", "GET", "/assets", { query: "source kind status include_covers", filter: "q group_name limit", list: "assets" });
add("content groups", "GET", "/assets", { pick: "groups" });
add("content get", "GET", "/assets/:id");
crud("content", "", "/assets", "title kind content_text summary url group_name tags status", "title");
crud("content", "group", "/content-groups", "name color", "name");
add("content upload", "POST", "/assets/upload", { fields: "kind title group_name purpose", required: "kind", upload: true });
add("content download", "GET", "/assets/:id/file", download);
add("content import-work", "POST", "/assets/import-work", { fields: "job_id job_ids title group_name tags" });
add("content from-variant", "POST", "/assets/from-variant", { fields: "variant_id variant_ids group_name blueprint_id" });
add("content batch", "POST", "/assets/batch", { fields: "ids action group_name status tags", required: "ids action" });
add("content scan", "POST", "/assets/:id/scan");
add("content duplicate", "POST", "/assets/:id/duplicate");
add("content to-variant", "POST", "/assets/:id/to-variant", { fields: "blueprint_id hook_tag persona_tag" });
add("content trash", "GET", "/assets/trash");
add("content restore", "POST", "/assets/trash/:id/restore");
add("content purge", "DELETE", "/assets/trash/:id");
add("content works", "GET", "/works", { query: "kind q" });
add("content lookup", "POST", "/works/lookup", { fields: "job_ids", required: "job_ids" });

add("create list", "GET", "/factory");
add("create blueprints", "GET", "/factory", { pick: "blueprints" });
add("create variants", "GET", "/factory", { pick: "variants" });
add("create feed", "GET", "/factory/viral-feed", { query: "source q refresh" });
add("create cover", "GET", "/factory/viral-cover/:id", download);
add("create resolve", "POST", "/factory/resolve-url", { fields: "url", required: "url" });
add("create import", "POST", "/factory/import-viral");
add("create clear-samples", "DELETE", "/factory/samples");
add("create check-sources", "POST", "/sources/check-exists", { fields: "source_item_ids" });
crud("create", "blueprint", "/blueprints", "name mode description engine_key", "name");
add("create fanout", "POST", "/blueprints/:id/fanout", { fields: "base_title base_script media_kind hooks personas ratios engine_key", required: "base_title" });
crud("create", "variant", "/variants", "title script_text media_kind media_url blueprint_id tags", "title");
add("create variant-batch", "POST", "/variants/batch", { fields: "ids action", required: "ids action" });
add("create from-work", "POST", "/variants/from-work", { fields: "job_id title script_text blueprint_id", required: "job_id" });
add("create estimate", "GET", "/ai/estimate", { query: "mode count" });
add("create rewrite", "POST", "/ai/rewrite", { ...charged, fields: "mode topic platforms idempotency_key", required: "topic" });
add("create plan", "POST", "/orchestrate/plan", { ...charged, fields: "goal variants_per_item preferred_engine_key", required: "hotspots" });
add("create run", "POST", "/orchestrate/run", { ...charged, fields: "client_request_id max_budget_micro batch_mode dispatch_target", required: "approved_plan client_request_id" });
add("create batch", "GET", "/orchestrate/batches/:id");
add("create status", "GET", "/orchestrate/runs/:id");
add("create retry", "POST", "/orchestrate/runs/:id/retry", charged);
add("create cancel", "POST", "/orchestrate/runs/:id/cancel");
add("create ack", "POST", "/orchestrate/runs/:id/ack-dispatch", { fields: "variant_ids", required: "variant_ids" });

add("publish list", "GET", "/tasks", { list: "tasks", filter: "q platform account_id status approval_state limit" });
add("publish reports", "GET", "/compliance/reports");
add("publish scan", "POST", "/compliance/scan", { fields: "title text platform publish_type" });
add("publish patrol", "POST", "/compliance/patrol");
add("publish preflight", "POST", "/tasks/preflight-batch", { required: "items" });
const post = "title caption tags visibility scheduled_at category location_name";
add("publish create", "POST", "/tasks", { fields: post + " account_ids account_id publish_type media_url cover_url content_id variant_id stagger_minutes", required: "title" });
add("publish update", "PATCH", "/tasks/:id", { fields: post });
add("publish delete", "DELETE", "/tasks/:id");
add("publish approve", "POST", "/tasks/:id/approve", { fields: "decision note", required: "decision" });
add("publish batch", "POST", "/tasks/batch", { fields: "ids action", required: "ids action" });
add("publish bulk", "POST", "/tasks/bulk", { required: "items" });
add("publish republish", "POST", "/tasks/:id/republish");
add("publish republish-failed", "POST", "/tasks/republish-failed");
add("publish execute", "POST", "/tasks/:id/execute", { fields: "mode proxy_override" });
add("publish check", "POST", "/tasks/:id/check", { fields: "proxy_override" });
add("publish receipt", "POST", "/tasks/:id/receipt", { fields: "status remote_post_id remote_url delivery_id" });
add("publish shot", "GET", "/tasks/:id/shot", download);
add("publish cover", "GET", "/tasks/:id/cover", download);
add("publish export", "GET", "/tasks/export.csv", download);
add("publish presets", "GET", "/publish-presets");
add("publish preset-save", "POST", "/publish-presets", { fields: "kind group_name", required: "kind group_name items" });
add("publish preset-delete", "DELETE", "/publish-presets/:id");

add("inbox list", "GET", "/inbox");
add("inbox leads", "GET", "/inbox", { pick: "leads", filter: "q status account_id limit" });
add("inbox rules", "GET", "/inbox", { pick: "rules" });
add("inbox accounts", "POST", "/inbox/accounts", { fields: "account_ids", required: "account_ids" });
add("inbox sync", "POST", "/inbox/sync", { fields: "account_id proxy_override" });
crud("inbox", "lead", "/leads", "contact_name message_text source_channel account_id", "contact_name message_text", { fields: "status reply_text crm_sync_status" });
crud("inbox", "rule", "/rules", "name trigger_type action_type trigger_expr template_text account_ids", "name");
add("inbox scripts", "GET", "/scripts");
crud("inbox", "script", "/scripts", "group_name content", "group_name content");
add("inbox notifications", "GET", "/notify-prefs");
add("inbox notifications-update", "PUT", "/notify-prefs");
add("inbox export", "GET", "/leads/export.csv", download);

add("analytics overview", "GET", "/analytics/overview", { query: range });
add("analytics attribution", "GET", "/analytics/attribution", { query: range + " dim" });
add("analytics export", "GET", "/analytics/export.csv", { ...download, query: "scope platform ranking_sub ranking_metric" });
add("analytics sync", "POST", "/analytics/sync", { fields: "account_id proxy_override" });
add("analytics metric", "POST", "/metrics", { fields: "account_id" });
add("analytics push", "GET", "/analytics/push");
add("analytics push-update", "PUT", "/analytics/push");
add("analytics push-test", "POST", "/analytics/push/test");
add("analytics fields", "GET", "/field-prefs", { query: "scope platform" });
add("analytics fields-update", "PUT", "/field-prefs", { fields: "scope platform fields", required: "scope fields" });

add("phones list", "GET", "/phones", { query: "cursor limit state q" });
add("phones sync", "POST", "/phones/sync");
add("phones bind", "PUT", "/phones/:id/binding", { fields: "account_id expected_version", required: "account_id expected_version" });
add("phones unbind", "DELETE", "/phones/:id/binding", { query: "expected_version account_id", required: "expected_version account_id" });
add("phones plans", "GET", "/phones/plans");
add("phones orders", "GET", "/phones/orders");
add("phones provision", "POST", "/phones/provision", { ...charged, fields: "spec_code billing_mode units idempotency_key alias account_id platform auto_renew", required: "spec_code idempotency_key" });
add("phones renew", "POST", "/phones/:id/renew", { ...charged, fields: "units idempotency_key", required: "units idempotency_key" });
add("phones subscription", "PATCH", "/phones/:id/subscription", { ...charged, fields: "auto_renew", required: "auto_renew" });
add("phones release", "POST", "/phones/:id/release");
add("phones default-apps", "GET", "/phones/default-apps");
add("phones apps", "GET", "/phones/:id/apps");
add("phones install", "POST", "/phones/:id/apps/install", { fields: "app_ids" });
add("phones launch", "POST", "/phones/:id/launch-app", { fields: "app_id platform" });
add("phones detect-login", "POST", "/phones/:id/detect-login", { fields: "account_id", required: "account_id" });
add("phones region", "GET", "/phones/:id/region");
add("phones sync-region", "POST", "/phones/:id/sync-region", { fields: "region" });
add("phones deliver", "POST", "/tasks/:id/phone-deliveries", { fields: "device_id binding_id expected_task_version idempotency_key", required: "device_id binding_id expected_task_version idempotency_key" });
add("phones delivery", "GET", "/phone-deliveries/:id");
add("phones delivery-retry", "POST", "/phone-deliveries/:id/retry", { fields: "role idempotency_key", required: "role idempotency_key" });
add("phones delivery-cancel", "POST", "/phone-deliveries/:id/cancel");
add("phones delivery-reconcile", "POST", "/phone-deliveries/:id/reconcile", { fields: "decision reason", required: "decision" });

add("team list", "GET", "/bootstrap", { pick: "members", filter: "q role status limit" });
add("team workspace", "GET", "/bootstrap", { pick: "workspace" });
add("team workspace-update", "PUT", "/workspace", { fields: "name" });
crud("team", "", "/members", "display_name role department contact group_id", "display_name", { fields: "display_name role department contact group_id status" });
add("team groups", "GET", "/member-groups");
add("team group-create", "POST", "/member-groups", { fields: "name", required: "name" });
add("team group-delete", "DELETE", "/member-groups/:id");
add("team batch", "POST", "/members/batch", { fields: "ids group_id", required: "ids group_id" });
add("team bind", "POST", "/members/:id/bind-user", { fields: "contact" });
add("team assign", "POST", "/members/:id/assign-accounts", { fields: "operator_account_ids owner_account_ids", required: "operator_account_ids owner_account_ids" });
add("team invite", "POST", "/members/invite-account", { fields: "contact role group_id", required: "contact" });
add("team regenerate-code", "POST", "/team/invite-code/regenerate");
add("team requests", "GET", "/team/requests");
add("team review", "POST", "/team/requests/:id/review", { fields: "decision role", required: "decision" });
add("team audit", "GET", "/team/audit-logs");
add("team protocol", "GET", "/protocol");
add("team skill", "GET", "/protocol/skill.md", download);

const basePath = "/agent-studio/api/cli/matrix";
const flagName = key => key.replaceAll("_", "-");
const pathKeys = op => [...op.route.matchAll(/:(\w+)/g)].map(m => m[1]);
const bodyMethod = op => ["POST", "PUT", "PATCH"].includes(op.method);
const listFields = new Set(words("ids tags operators platforms hooks personas ratios fields"));
const integerFields = new Set(words("port count stagger_minutes variants_per_item max_budget_micro units expected_version days cursor limit"));
const switches = new Set(words("yes dry-run force help include-covers refresh skip-approval confirm-charge confirm-publish confirm-release confirm-published"));
const isList = key => listFields.has(key) || key.endsWith("_ids");

function approvals(op, body) {
  const required = op.method === "GET" ? [] : ["--yes"];
  if (op.charge) required.push("--confirm-charge");
  if (op.name === "phones release") required.push("--confirm-release");
  if (op.name === "publish receipt") required.push("--confirm-published");
  if (op.name === "publish execute" && body.mode === "publish") required.push("--confirm-publish");
  return required;
}

function options(op) {
  return [
    ...pathKeys(op), ...[...op.query, ...op.filter, ...op.fields].map(flagName),
    ...(op.upload ? ["file"] : []),
    ...(op.name === "publish bulk" ? ["skip-approval"] : []),
    ...(op.download || op.qr ? ["out", "output", "force"] : []),
    ...(bodyMethod(op) && !op.upload && op.name !== "publish check" ? ["params", "params-file"] : []),
    ...approvals(op, { mode: "publish" }).map(s => s.slice(2)),
  ];
}

const notes = {
  "accounts check": "省略 account_ids 时会检查全部可见账号。",
  "accounts qr-start": "使用返回的 session_id 轮询 qr-poll，--out 可保存待扫码图片。",
  "accounts qr-poll": "使用 --session SESSION_ID --out FILE 获取待扫码图片。二维码仅供本人使用。",
  "accounts batch": "action 可选 set_groups、set_operators、set_owner、set_proxy、set_track、pause、resume、delete。分组或运营人数组为全量替换。",
  "create run": "approved_plan 传入已审核的规划对象。建议明确设置正整数 max_budget_micro。重试时沿用原 client_request_id。",
  "publish create": "需要 account_id 或 account_ids。scheduled_at 使用带时区的 ISO 8601 时间。",
  "publish preflight": "items 为 1 到 80 个发布任务，每项提供 account_id、title 和对应素材。",
  "publish bulk": "先逐项核对预检结果。仅获授权时用 --skip-approval 申请免审，仍受团队权限和内容安全检查限制。",
  "publish execute": "默认存平台草稿。仅在审批通过后使用 --mode publish --confirm-publish 正式发布。",
  "publish check": "只读核对快手或视频号作品，不发布、不改任务。matched 为匹配候选，not_found 或 unknown 不能证明未发布。请核对平台后处理回执。",
  "publish receipt": "请在平台核实真实发布结果后再填写回执。",
  "inbox accounts": "传入完整的 account_ids，列表外的账号将关闭消息接收。",
  "inbox sync": "省略 account_id 时会同步多个账号。",
  "inbox lead-update": "reply_text 只保存内部草稿。",
  "analytics sync": "省略 account_id 时会同步多个账号。",
  "phones deliver": "--id 指发布任务，需提供最新任务版本及绑定记录。素材传输后仍需本人在官方应用内发布。",
  "phones delivery": "--id 指投递记录。",
  "phones subscription": "CLI 仅可用 --auto-renew false 关闭自动续费。开启请在网页确认。",
  "phones release": "释放设备会清除机内数据，无法恢复。",
  "team assign": "两份账号列表均为全量替换，空数组会清空相应分工。",
  "team workspace-update": "brand_rules 为整份替换，请保留仍需使用的原有配置。",
};

function help(name, fail) {
  const entries = [...commands.values()].filter(op => !name || op.name === name || op.name.startsWith(name + " "));
  if (!entries.length) fail("invalid_arguments", "没有这个矩阵命令，请运行 wingmuse matrix help。", 2);
  return {
    ok: true, sections,
    usage: "wingmuse matrix <section> <action> [--workspace ID] [--agent ID] [--dry-run]",
    input: "写入可用 --params JSON 或 --params-file FILE，- 从标准输入读取。数组选项用逗号分隔。用 --dry-run 查看所需确认，不发送请求。",
    safety: "执行默认存草稿。正式发布另需 --mode publish --confirm-publish。计费另需 --confirm-charge。下载需 --out FILE。",
    commands: entries.map(op => ({
      name: op.name, method: op.method, route: op.route, flags: options(op).map(k => "--" + k),
      required_flags: [...pathKeys(op).map(k => "--" + k), ...approvals(op, {}),
        ...(op.download ? ["--out"] : []), ...(op.upload ? ["--file"] : [])],
      required_fields: op.required, note: notes[op.name],
      ...(op.filter.length ? { local_filters: op.filter } : {}),
    })),
  };
}

function inputData(flags, invalid) {
  if (flags.params && flags["params-file"]) invalid("--params 与 --params-file 只能使用一个。");
  if (!flags.params && !flags["params-file"]) return {};
  let text = flags.params;
  if (!text) {
    const file = flags["params-file"];
    try { text = fs.readFileSync(file === "-" ? 0 : file, "utf8"); }
    catch { invalid("无法读取矩阵参数文件。"); }
  }
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, "")); }
  catch { invalid("矩阵参数不是有效的 JSON。"); }
  if (!data || typeof data !== "object" || Array.isArray(data)) invalid("矩阵参数必须是 JSON 对象。");
  return data;
}

function fieldValue(key, value, invalid) {
  if (integerFields.has(key)) {
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(+value)) invalid("--" + flagName(key) + " 需要整数。");
    const min = ["cursor", "stagger_minutes"].includes(key) ? 0 : 1;
    if (+value < min || (key === "days" && +value > 365)) invalid("--" + flagName(key) + " 超出有效范围。");
    return +value;
  }
  if (isList(key)) {
    const items = value.split(",").map(x => x.trim());
    if (items.includes("")) invalid("--" + flagName(key) + " 不能包含空项。");
    return items;
  }
  if (key === "auto_renew") {
    if (value !== "false") invalid("开启自动续费请在矩阵管理网页确认。");
    return false;
  }
  return value;
}

function validatePost(item, invalid) {
  if (!item || typeof item !== "object" || Array.isArray(item)) invalid("发布任务必须是对象。");
  if (item.visibility !== undefined && !["public", "private", "draft"].includes(item.visibility))
    invalid("visibility 仅支持 public、private 或 draft。");
  if (item.publish_type !== undefined && !words("image video audio article wechat_mp").includes(item.publish_type))
    invalid("无效的 publish_type。");
  if (item.media_urls != null) {
    const urls = item.media_urls;
    if (!Array.isArray(urls) || urls.length > 9 || urls.some(url => typeof url !== "string" || !url.trim()))
      invalid("media_urls 需要有效的图片地址数组，微博最多 9 张。");
    if (urls.length && (item.publish_type !== "image" || urls[0] !== item.media_url))
      invalid("图文请用 publish_type=image，media_url 必须与 media_urls 首图一致。");
  }
  if (item.scheduled_at && (typeof item.scheduled_at !== "string" || !Number.isFinite(Date.parse(item.scheduled_at))))
    invalid("请指定有效的 ISO 8601 排期时间。");
}

function validateBody(op, data, invalid) {
  for (const key of op.required) {
    if (data[key] == null || (typeof data[key] === "string" && !data[key].trim()))
      invalid("缺少必填字段 " + key + "，请运行 wingmuse matrix help " + op.name + "。");
  }
  for (const [key, val] of Object.entries(data)) {
    if (isList(key) || ["items", "hotspots"].includes(key)) {
      if (!Array.isArray(val)) invalid(key + " 需要数组。");
      if (isList(key) && val.some(x => typeof x !== "string" || !x.trim())) invalid(key + " 需要有效字符串列表。");
    }
    if (integerFields.has(key) && !Number.isSafeInteger(val)) invalid(key + " 需要整数。");
    if (["account_id", "owner_member_id", "group_id"].includes(key) && val !== "" &&
        (typeof val !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(val))) invalid(key + " 不是有效编号。");
    if (["account_ids", "owner_account_ids", "operator_account_ids", "operators", "group_ids"].includes(key) &&
        val.some(id => !/^[A-Za-z0-9_-]{1,64}$/.test(id))) invalid(key + " 存在无效编号。");
  }
  if (op.name === "phones unbind" && !data.account_id) invalid("请明确指定要解绑的 --account-id。");
  if (op.name.startsWith("phones ") && data.auto_renew !== undefined && data.auto_renew !== false)
    invalid("开启自动续费请在矩阵管理网页确认。");
  if (["phones renew", "phones provision"].includes(op.name) && !/^[A-Za-z0-9_.:-]{8,80}$/.test(data.idempotency_key))
    invalid("idempotency_key 需为 8 到 80 位字母、数字或 _.:- 组合。");
  if (op.name === "create run" && !/^[A-Za-z0-9_.:-]{6,80}$/.test(data.client_request_id))
    invalid("client_request_id 需为 6 到 80 位字母、数字或 _.:- 组合。");
  if (op.name === "publish create" && !data.account_id && !data.account_ids?.length) invalid("请指定发布账号 --account-id 或 --account-ids。");
  if (op.name === "publish check" && data.proxy_override != null && !["account", "direct"].includes(data.proxy_override))
    invalid("回执核对仅支持 --proxy-override account 或 direct。");
  if (op.name === "publish execute" && !["draft", "publish"].includes(data.mode)) invalid("--mode 仅支持 draft 或 publish。");
  if (["publish approve", "team review"].includes(op.name) && !["approved", "rejected"].includes(data.decision))
    invalid("--decision 仅支持 approved 或 rejected。");
  if (op.name === "publish receipt" && data.status && !words("draft scheduled queued awaiting_channel published failed cancelled").includes(data.status))
    invalid("无效的回执状态。");
  if (op.name.startsWith("team ") && data.role && !words("admin manager operator viewer").includes(data.role))
    invalid("无效的团队角色。");
  if (op.name === "team update" && data.status !== undefined && !["active", "offboarded"].includes(data.status))
    invalid("成员状态仅支持 active 或 offboarded。");
  if (op.name === "create run" && data.max_budget_micro !== undefined && data.max_budget_micro <= 0)
    invalid("已指定的 max_budget_micro 必须为正整数。");
  if (op.name === "accounts batch") {
    const key = new Map([
      ["set_groups", "group_ids"], ["set_operators", "operators"], ["set_owner", "owner_member_id"],
      ["set_track", "auth_track"], ["set_proxy", "proxy_mode"],
    ]).get(data.action);
    if (key && data[key] == null) invalid("此批量操作必须指定 " + key + "。");
    if (!key && !["pause", "resume", "delete"].includes(data.action)) invalid("未知的账号批量操作。");
  }
  if (op.name === "publish create" || op.name === "publish update") validatePost(data, invalid);
  if (op.name === "publish bulk" || op.name === "publish preflight") {
    if (!data.items.length || data.items.length > 80) invalid("每批需要提供 1 到 80 个发布任务。");
    for (const item of data.items) {
      validatePost(item, invalid);
      if (!item.account_id) invalid("每个发布任务都需要 account_id。");
    }
  }
  if (["PATCH", "PUT"].includes(op.method) && !Object.keys(data).length) invalid("请提供要修改的字段。");
}

function requestFor(op, flags, fail) {
  const invalid = message => fail("invalid_arguments", message, 2);
  const allowed = new Set(["workspace", "agent", "site", "dry-run", ...options(op)]);
  for (const [flag, value] of Object.entries(flags)) {
    if (!allowed.has(flag)) invalid("此操作不支持 --" + flag + "。");
    if (switches.has(flag)) {
      if (value !== true && flag !== "yes" && !flag.startsWith("confirm-")) invalid("--" + flag + " 无需参数。");
    } else if (typeof value !== "string" || !value.trim()) invalid("--" + flag + " 需要参数。");
  }
  const safeId = key => {
    const value = flags[key];
    if (!value || !/^[a-zA-Z0-9_-]{1,128}$/.test(value) || (key === "workspace" && value.length > 64)) invalid("请指定有效的 --" + key + "。");
    return value;
  };
  const workspace = flags.workspace ? safeId("workspace") : "";
  const route = op.route.replace(/:(\w+)/g, (_, key) => safeId(key));
  const query = {};
  const filter = {};
  const body = inputData(flags, invalid);
  for (const key of [...op.query, ...op.filter, ...op.fields]) {
    const value = flags[flagName(key)];
    if (value === undefined) continue;
    const parsed = fieldValue(key, value, invalid);
    if (op.query.includes(key)) query[key] = parsed === true ? 1 : parsed;
    else if (op.filter.includes(key)) filter[key] = parsed;
    else {
      if (Object.hasOwn(body, key)) invalid("请勿同时在 JSON 与命令行指定 " + key + "。");
      body[key] = parsed;
    }
  }
  // Never accept an approval from model-generated JSON or a truthy string such as --yes=false.
  for (const key of ["confirm_charge", "confirm_publish", "confirm_release", "confirm_published"]) delete body[key];
  if (op.name === "publish bulk") {
    if (Object.hasOwn(body, "skip_approval") && body.skip_approval !== false)
      invalid("免审需要在命令行明确指定 --skip-approval，请移除 JSON 中的 skip_approval。");
    if (flags["skip-approval"] === true) body.skip_approval = true;
  }
  if (op.name === "publish execute") body.mode ??= "draft";
  const required = approvals(op, body);
  if (!flags["dry-run"] && required.some(flag => flags[flag.slice(2)] !== true))
    fail("confirmation_required", "请核对目标和操作后显式传入 " + required.join(" ") + "。", 2, { required_flags: required });
  if (op.name === "publish execute" && flags["confirm-publish"] && body.mode !== "publish")
    invalid("正式发布还需要 --mode publish。");
  if (op.name === "publish execute" && body.mode === "publish") body.confirm_publish = true;
  if (op.name === "phones provision") body.confirm_charge = true;
  if (op.name === "phones release") body.confirm_release = true;
  if (op.name === "publish receipt") body.confirm_published = true;
  validateBody(op, op.query.length ? query : body, invalid);
  if (op.upload && !flags.file) invalid("请用 --file 指定要上传的本地文件。");
  if (flags.output && flags.out) invalid("--output 与 --out 不能同时使用。");
  const output = flags.output || flags.out;
  if ((op.download || flags.force) && !output) invalid("请用 --out 或 --output 指定保存路径。");
  const qs = new URLSearchParams(query).toString();
  const path = basePath + route + (qs ? "?" + qs : "");
  const headers = {};
  if (workspace) headers["X-Matrix-Workspace"] = workspace;
  if (op.method !== "GET") headers["X-Matrix-Confirm"] = "yes";
  if (op.charge) headers["X-Matrix-Confirm-Charge"] = "yes";
  if (flags["skip-approval"] === true) headers["X-Matrix-Skip-Approval"] = "yes";
  return { path, workspace, headers, filter, body, output, required };
}

function projectResult(op, data, filter, fail) {
  if (op.pick) {
    if (!Object.hasOwn(data, op.pick)) fail("invalid_response", "响应缺少 " + op.pick + "。");
    data = { ok: true, access: data.access, [op.pick]: data[op.pick] };
  }
  const key = op.list || op.pick;
  if (key && Object.keys(filter).length) {
    if (!Array.isArray(data[key])) fail("invalid_response", "响应缺少列表 " + key + "。");
    const { q, limit, group_id, operator_id, ...equals } = filter;
    const matches = data[key].filter(row => {
      if (group_id && !row.group_ids?.includes(group_id)) return false;
      if (operator_id && !row.operators?.includes(operator_id)) return false;
      if (q && ![row.nickname, row.title, row.display_name, row.contact_name, row.message_text, row.remark]
        .some(value => typeof value === "string" && value.toLowerCase().includes(q.toLowerCase()))) return false;
      return Object.entries(equals).every(([k, v]) => row[k === "status" && key === "accounts" ? "login_status" : k] === v);
    });
    data.matched = matches.length;
    data[key] = matches.slice(0, limit);
  }
  return data;
}

function parseResponse(response, fail) {
  let result;
  try { result = JSON.parse(response.text); } catch {}
  if (!result || typeof result !== "object" || Array.isArray(result)) fail("invalid_response", "矩阵服务没有返回有效 JSON，请检查服务版本。");
  if (result.ok === false || result.error_code) {
    const message = result.message || result.error?.message || (typeof result.error === "string" ? result.error : "矩阵操作未成功。");
    fail(result.error_code || result.code || result.status || "matrix_failed", message, 1, { status: result.status });
  }
  return result;
}

async function upload(file, fields, send, { failCli: fail, writeEventErr }) {
  const unit = 1024 * 1024;
  const sizeLimit = { image: 20, audio: 50, video: 128 };
  if (!Object.hasOwn(sizeLimit, fields.kind)) fail("invalid_arguments", "--kind 仅支持 image、audio 或 video。", 2);
  if (fields.purpose && (fields.purpose !== "work" && !(fields.purpose === "cover" && fields.kind === "image")))
    fail("invalid_arguments", "--purpose 仅支持 work 或图片封面 cover。", 2);
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size < 1 || stat.size > sizeLimit[fields.kind] * unit)
    fail("invalid_arguments", "请选择非空本地文件，当前类型最大 " + sizeLimit[fields.kind] + " MiB。", 2);
  const partSize = 8 * unit;
  const fd = fs.openSync(file, "r");
  const upload_id = randomUUID().replaceAll("-", "");
  const file_name = path.basename(file);
  let result;
  try {
    for (let offset = 0; offset < stat.size; offset += partSize) {
      const chunk = Buffer.alloc(Math.min(partSize, stat.size - offset));
      if (fs.readSync(fd, chunk, 0, chunk.length, offset) !== chunk.length) fail("upload_failed", "文件读取不完整，已停止上传。");
      const form = new FormData();
      for (const [k, v] of Object.entries({ ...fields, upload_id, file_name, total: stat.size, offset })) form.append(k, String(v));
      form.append("file", new Blob([chunk]), file_name);
      result = parseResponse(await send(form), fail);
      const received = offset + chunk.length;
      if (received < stat.size && result.received !== received) fail("upload_failed", "服务端确认的上传进度不符。");
      writeEventErr({ event: "matrix_upload", received, total: stat.size });
    }
  } finally { fs.closeSync(fd); }
  if (!result.id || !result.url) fail("upload_failed", "服务端未确认素材已入库。");
  return result;
}

export async function matrix(args, tools) {
  const { parseCliArgs, failCli: fail, resolveToolContext, wmHttp, saveProtectedDownload } = tools;
  const { flags, pos } = parseCliArgs(args, switches);
  const wantsHelp = flags.help || pos.includes("help") || pos.includes("-h");
  const name = pos.filter(p => p !== "help" && p !== "-h").join(" ");
  if (wantsHelp || !name || Object.hasOwn(sections, name)) return help(name, fail);
  const op = commands.get(name);
  if (!op) fail("invalid_arguments", "未知矩阵命令，请运行 wingmuse matrix help。", 2);
  const req = requestFor(op, flags, fail);
  if (flags["dry-run"]) {
    return {
      ok: true, dry_run: true, command: name, method: op.method, path: req.path,
      workspace: req.workspace, note: notes[name], required_flags: req.required, body_keys: Object.keys(req.body),
      ...(name === "publish execute" ? { mode: req.body.mode } : {}),
    };
  }
  const ctx = resolveToolContext(flags.agent, undefined, false, true);
  if (flags.site && flags.site.replace(/\/+$/, "") !== ctx.site)
    fail("invalid_arguments", "目标站点与本地登录凭据不一致，请先在目标站点登录。", 2);
  if (req.output && fs.existsSync(req.output) && !flags.force) fail("output_exists", "目标文件已存在，覆盖请使用 --force。");
  const url = ctx.site + req.path;
  const save = bytes => saveProtectedDownload(bytes, req.output, flags.force === true);
  const send = form => wmHttp(op.method, url, ctx.token,
    bodyMethod(op) && !form ? req.body : undefined, form, form ? null : undefined, req.headers,
    { binary: op.download, redirect: "error" });
  if (op.upload) return upload(flags.file, req.body, send, tools);
  const response = await send();
  if (op.download) {
    if (/json|text\/html/i.test(response.contentType) || !response.bytes.length) fail("invalid_response", "下载未返回预期文件。");
    return { ok: true, ...save(response.bytes) };
  }
  const data = parseResponse(response, fail);
  if (name === "publish check" && (data.ok !== true || !["matched", "not_found", "unknown"].includes(data.status)))
    fail("invalid_response", "核对结果无法识别，请前往创作者后台核实，不要重复发布。");
  if (name === "publish execute" && req.body.mode === "publish" && (data.ok !== true || data.status !== "published"))
    fail("publish_unconfirmed", "未取得正式发布成功回执，请核对平台记录，不要重复发布。", 1, { status: data.status });
  if (op.qr) {
    const qr = data.qr_data_url;
    delete data.qr_data_url;
    delete data.full_data_url;
    const match = data.status === "waiting_scan" && typeof qr === "string" && qr.match(/^data:image\/(?:png|jpeg|webp);base64,([a-zA-Z0-9+/]+=*)$/);
    data.qr_ready = Boolean(match);
    if (match && req.output) data.qr_file = save(Buffer.from(match[1], "base64"));
  }
  return projectResult(op, data, req.filter, fail);
}
