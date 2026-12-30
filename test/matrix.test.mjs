import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../bin/wingmuse.mjs", import.meta.url));
const site = "https://matrix.invalid";
const base = site + "/agent-studio/api/cli/matrix";
const task = "a".repeat(32);

// Run the shipped parser, credential lookup and transport without opening a socket.
function fixture(t, signedIn = true) {
  const home = mkdtempSync(join(tmpdir(), "wm-matrix-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const config = join(home, ".wingmuse");
  if (signedIn) {
    mkdirSync(join(config, "agents"), { recursive: true });
    writeFileSync(join(config, "session.json"), JSON.stringify({ site, session_token: "fixture-session" }));
    writeFileSync(join(config, "agents", "codex-desktop.json"), JSON.stringify({ site, tool_token: "fixture-agent" }));
  }
  const mock = join(home, "mock.cjs");
  const log = join(home, "requests.ndjson");
  writeFileSync(mock, `
    const fs = require("node:fs");
    global.fetch = async (url, options) => {
      const headers = Object.fromEntries(new Headers(options.headers));
      const body = options.body instanceof FormData
        ? { ...Object.fromEntries(options.body), file: options.body.get("file").size }
        : options.body && JSON.parse(options.body);
      const line = JSON.stringify({ url, method: options.method, redirect: options.redirect, headers, body });
      fs.appendFileSync(process.env.REQUEST_LOG, line + "\\n");
      if (options.body instanceof FormData && Number(body.offset) + body.file < Number(body.total))
        return Response.json({ ok: true, received: Number(body.offset) + body.file });
      const data = JSON.parse(process.env.REPLY);
      const status = Number(process.env.STATUS);
      return typeof data === "string"
        ? new Response(data, { status, headers: { "content-type": "text/csv" } })
        : Response.json(data, { status });
    };
  `);
  function run(args, data = { ok: true }, status = 200) {
    writeFileSync(log, "");
    const command = args[0] === "capabilities" ? args : ["matrix", ...args];
    const proc = spawnSync(process.execPath, ["--require", mock, cli, ...command], {
      encoding: "utf8", timeout: 10000,
      env: { ...process.env, HOME: home, USERPROFILE: home, WINGMUSE_SITE: site,
        REQUEST_LOG: log, REPLY: JSON.stringify(data), STATUS: String(status) }
    });
    assert.ifError(proc.error);
    assert.doesNotMatch(proc.stdout + proc.stderr, /fixture-(agent|session)/);
    const requests = readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line));
    return { code: proc.status, json: JSON.parse(proc.stdout), requests };
  }
  function reject(args, error = "invalid_arguments") {
    const { code, json, requests } = run(args);
    assert.deepEqual(requests, [], args.join(" "));
    assert.notEqual(code, 0, args.join(" "));
    assert.equal(json.error_code, error, args.join(" "));
  }
  return { home, run, reject };
}

test("matrix routes all eight sections with the selected agent and workspace", t => {
  const { run, reject } = fixture(t);
  reject(["accounts", "list", "--agent", "claude-code"], "tools_not_authorized");
  const access = { role: "manager" };
  const bootstrap = { ok: true, access, accounts: [{ id: "a" }], members: [{ id: "m" }], proxies: [{ id: "p" }] };
  for (const [section, action, path] of [
    ["accounts", "list", "/bootstrap"], ["content", "list", "/assets"],
    ["create", "list", "/factory"], ["publish", "list", "/tasks"],
    ["inbox", "list", "/inbox"], ["analytics", "overview", "/analytics/overview"],
    ["phones", "list", "/phones"], ["team", "list", "/bootstrap"]
  ]) {
    const { code, json, requests } = run([section, action, "--agent", "codex-desktop", "--workspace", "ws_1"],
      path === "/bootstrap" ? bootstrap : { ok: true, section });
    assert.equal(code, 0, JSON.stringify(json));
    assert.equal(requests.length, 1);
    const [{ method, url, redirect, headers }] = requests;
    assert.equal(method, "GET");
    assert.equal(redirect, "error");
    assert.equal(url.split("?")[0], base + path);
    assert.equal(headers.authorization, "Bearer fixture-agent");
    assert.equal(headers["x-matrix-workspace"], "ws_1");
    assert.equal(headers["x-matrix-confirm"], undefined);
    if (path === "/bootstrap") {
      const key = section === "accounts" ? "accounts" : "members";
      assert.deepEqual(json[key], bootstrap[key]);
      assert.deepEqual(json.access, access);
      assert.equal(json.proxies, undefined);
      assert.equal(json[key === "members" ? "accounts" : "members"], undefined);
    } else assert.equal(json.section, section);
  }
});

test("matrix account filters combine platform, group, operator, status and a local limit", t => {
  const { run } = fixture(t);
  const row = { platform: "douyin", nickname: "Studio", group_ids: ["g1"], operators: ["m1"], login_status: "active" };
  const { code, json, requests } = run(["accounts", "list", "--platform", "douyin", "--status", "active",
    "--operator-id", "m1", "--group-id", "g1", "--q", "studio", "--limit", "1"],
    { ok: true, accounts: [{ ...row, operators: ["m2"] }, { ...row, login_status: "expired" }, row, row] });
  assert.equal(code, 0);
  assert.equal(json.matched, 2);
  assert.deepEqual(json.accounts, [row]);
  assert.equal(requests[0].url, base + "/bootstrap");
});

test("matrix QR output saves only the scan step, keeping browser screenshots off stdout", t => {
  const { home, run } = fixture(t);
  const args = ["accounts", "qr-poll", "--session", task];
  const image = { ok: true, qr_data_url: "data:image/png;base64,cXI=", full_data_url: "private-screen" };
  const file = join(home, "scan.png");
  const challenge = run([...args, "--out", file], { ...image, status: "sms_code_required" });
  assert.equal(challenge.json.qr_ready, false);
  assert.equal(existsSync(file), false);
  const scan = run([...args, "--out", file], { ...image, status: "waiting_scan" });
  assert.equal(scan.json.qr_ready, true);
  assert.equal(readFileSync(file, "utf8"), "qr");
  assert.doesNotMatch(JSON.stringify([scan.json, challenge.json]), /private-screen|data:image/);
});

test("matrix supports offline discovery and private previews without credentials", t => {
  const { run, reject } = fixture(t, false);
  reject(["accounts", "list"], "unauthenticated");
  reject(["team", "list", "--agent", "codex-desktop"], "tools_not_authorized");
  const help = run(["help"]);
  assert.equal(help.code, 0);
  assert.deepEqual(help.requests, []);
  const caps = run(["capabilities"]);
  assert.ok(caps.json.commands.includes("matrix"));
  assert.deepEqual(caps.requests, []);
  for (const name of ["accounts", "content", "create", "publish", "inbox", "analytics", "phones", "team"]) {
    assert.ok(Object.hasOwn(help.json.sections, name));
    assert.ok(JSON.stringify(caps.json.matrix.sections).includes(name));
    assert.ok(help.json.commands.some(c => c.name.startsWith(name + " ")));
  }
  const paid = new Set(["create rewrite", "create plan", "create run", "create retry", "phones provision", "phones renew", "phones subscription"]);
  for (const command of help.json.commands) {
    assert.equal(command.required_flags.includes("--yes"), command.method !== "GET", command.name);
    assert.equal(command.required_flags.includes("--confirm-charge"), paid.has(command.name), command.name);
    assert.doesNotMatch(command.route, /\/suppliers\/|\/worker\/|\/sessions\b|\/interact$/);
  }
  const { code, json, requests } = run(["publish", "execute", "--mode", "publish", "--id", task,
    "--params", '{"proxy_override":"private-value"}', "--dry-run"]);
  assert.equal(code, 0);
  assert.deepEqual(requests, []);
  assert.equal(json.dry_run, true);
  assert.equal(json.method, "POST");
  assert.ok(json.path.endsWith("/tasks/" + task + "/execute"));
  assert.ok(json.required_flags.includes("--yes") && json.required_flags.includes("--confirm-publish"));
  assert.ok(json.body_keys.includes("proxy_override"));
  assert.doesNotMatch(JSON.stringify(json), /private-value/);
});

test("matrix validates routes, ids, JSON and incompatible flags before transport", t => {
  const { reject } = fixture(t);
  for (const args of [
    ["anything", "list"], ["accounts", "unknown"], ["publish", "execute", "--yes"],
    ["accounts", "list", "--site", "https://other.invalid"], ["content", "list", "--limit", "-1"],
    ["accounts", "list", "--workspace", "a", "--workspace", "b"],
    ["phones", "subscription", "--id", task, "--params", '{"auto_renew":true}', "--yes", "--confirm-charge"],
    ["publish", "execute", "--id", "../other", "--yes"], ["publish", "execute", "--mode", "publsih", "--id", task, "--yes"],
    ["team", "review", "--id", task, "--decision", "rejectd", "--yes"],
    ["publish", "approve", "--id", task, "--decision", "rejectd", "--yes"],
    ["content", "create", "--params", "{", "--yes"], ["content", "create", "--params", "[]", "--yes"],
    ["content", "create", "--params", "{}", "--params-file", "missing", "--yes"],
    ["phones", "list", "--workspace", "bad\nvalue"], ["accounts", "export"]
  ]) reject(args);
});

test("matrix bulk approval exceptions require a separate switch and never authorize publishing", t => {
  const { run, reject } = fixture(t);
  const items = [{ account_id: task, title: "草稿" }];
  const args = ["publish", "bulk", "--yes", "--params"];
  reject([...args, JSON.stringify({ items, skip_approval: true })]);
  const batch = [...args, JSON.stringify({ items })];
  reject([...batch, "--skip-approval=false"]);
  const normal = run(batch).requests[0];
  assert.equal(normal.body.skip_approval, undefined);
  assert.equal(normal.headers["x-matrix-skip-approval"], undefined);
  const explicit = run([...batch, "--skip-approval"]).requests[0];
  assert.equal(explicit.body.skip_approval, true);
  assert.equal(explicit.headers["x-matrix-skip-approval"], "yes");
  assert.equal(explicit.body.confirm_publish, undefined);
});

test("matrix blocks unconfirmed changes and confirmations embedded in JSON", t => {
  const { reject } = fixture(t);
  for (const args of [
    ["content", "create", "--params", '{"title":"草稿"}'],
    ["content", "create", "--params", '{"title":"草稿"}', "--yes=false"],
    ["create", "plan", "--params", '{"hotspots":[{"title":"测试"}]}', "--yes"],
    ["publish", "execute", "--id", task, "--mode", "publish", "--yes", "--params", '{"confirm_publish":true}'],
    ["publish", "execute", "--id", task, "--yes", "--params", '{"mode":"publish","confirm_publish":true}'],
    ["publish", "receipt", "--id", task, "--yes", "--params", '{"status":"published","confirm_published":true}'],
    ["phones", "provision", "--params", '{"spec_code":"test","idempotency_key":"test-key","confirm_charge":true}', "--yes"],
    ["phones", "release", "--id", task, "--params", '{"confirm_release":true}', "--yes"]
  ]) reject(args, "confirmation_required");
});

test("matrix rejects missing targets and ambiguous write defaults before changing a workspace", t => {
  const { reject, run } = fixture(t);
  for (const args of [
    ["accounts", "batch", "--action", "set_groups", "--account-ids", "A", "--yes"],
    ["publish", "create", "--title", "test", "--account-id", "a", "--visibility", "typo", "--yes"],
    ["publish", "bulk", "--params", '{"items":[{"account_id":"a","title":"test","visibility":"typo"}]}', "--yes"],
    ["team", "update", "--id", task, "--status", "typo", "--yes"],
    ["phones", "unbind", "--id", task, "--expected-version", "1", "--yes"],
    ["phones", "unbind", "--id", task, "--expected-version", "1", "--account-id", "bad/id", "--yes"],
    ["accounts", "list", "--workspace", "w".repeat(65)]
  ]) reject(args);
  const { code, json, requests } = run(["phones", "unbind", "--id", task, "--account-id", "abc", "--expected-version", "3", "--yes"]);
  assert.equal(code, 0, JSON.stringify(json));
  assert.equal(requests[0].method, "DELETE");
  const url = new URL(requests[0].url);
  assert.equal(url.searchParams.get("account_id"), "abc");
  assert.equal(url.searchParams.get("expected_version"), "3");
});

test("matrix forwards confirmed account, creative, messaging, analytics, phone and team writes", t => {
  const { run } = fixture(t);
  for (const [args, path, method, key, value] of [
    [["accounts", "check", "--params", JSON.stringify({ account_ids: [task] })], "/accounts/check", "POST", "account_ids", [task]],
    [["create", "plan", "--params", '{"hotspots":[{"title":"选题"}]}', "--confirm-charge"], "/orchestrate/plan", "POST", "hotspots", [{ title: "选题" }]],
    [["inbox", "sync", "--account-id", task], "/inbox/sync", "POST", "account_id", task],
    [["analytics", "sync", "--account-id", task], "/analytics/sync", "POST", "account_id", task],
    [["phones", "bind", "--id", task, "--account-id", task, "--expected-version", "1"], "/phones/" + task + "/binding", "PUT", "expected_version", 1],
    [["phones", "provision", "--spec-code", "trial", "--idempotency-key", "test-key", "--confirm-charge"], "/phones/provision", "POST", "confirm_charge", true],
    [["phones", "release", "--id", task, "--confirm-release"], "/phones/" + task + "/release", "POST", "confirm_release", true],
    [["team", "review", "--id", task, "--decision", "rejected"], "/team/requests/" + task + "/review", "POST", "decision", "rejected"]
  ]) {
    const { code, json, requests } = run([...args, "--yes"]);
    assert.equal(code, 0, JSON.stringify({ args, json }));
    assert.equal(requests.length, 1);
    const [req] = requests;
    assert.equal(req.url, base + path);
    assert.equal(req.method, method);
    assert.equal(req.headers["x-matrix-confirm"], "yes");
    assert.equal(req.headers["x-matrix-confirm-charge"], args.includes("--confirm-charge") ? "yes" : undefined);
    assert.deepEqual(req.body[key], value);
  }
});

test("matrix uploads in 8 MiB parts under one ID with the same workspace and approval", t => {
  const { home, run, reject } = fixture(t);
  const file = join(home, "样片.mp4");
  const partSize = 8 * 1024 * 1024;
  const data = Buffer.alloc(partSize + 37);
  data.write("ftypisom", 4);
  writeFileSync(file, data);
  const args = ["content", "upload", "--file", file, "--kind", "video", "--workspace", "ws1"];
  reject(args, "confirmation_required");
  const { code, json, requests } = run([...args, "--yes"], { ok: true, id: task, url: "/assets/" + task + "/file" }, 201);
  assert.equal(code, 0, JSON.stringify(json));
  assert.equal(json.id, task);
  assert.deepEqual(requests.map(r => [r.body.offset, r.body.file]), [["0", partSize], [String(partSize), 37]]);
  assert.match(requests[0].body.upload_id, /^[a-f0-9]{32}$/);
  for (const req of requests) {
    assert.equal(req.body.upload_id, requests[0].body.upload_id);
    assert.equal(req.body.total, String(data.length));
    assert.equal(req.url, base + "/assets/upload");
    assert.equal(req.headers["x-matrix-workspace"], "ws1");
    assert.equal(req.headers["x-matrix-confirm"], "yes");
    assert.equal(req.headers.authorization, "Bearer fixture-session");
  }
});

test("matrix uses the session when requested, encodes filters and preserves JSON types", t => {
  const { home, run } = fixture(t);
  const q = "成都 & 海外+1";
  const list = run(["phones", "list", "--q", q, "--limit", "8"]);
  assert.equal(list.code, 0, JSON.stringify(list.json));
  const params = new URL(list.requests[0].url).searchParams;
  assert.equal(params.get("q"), q);
  assert.equal(params.get("limit"), "8");
  const input = join(home, "内容.json");
  const body = { title: "测试", tags: ["封面", "首发"], metadata: { count: 3, ready: false } };
  writeFileSync(input, JSON.stringify(body));
  const saved = run(["content", "create", "--params-file", input, "--yes", "--workspace", "w2"]);
  assert.equal(saved.code, 0, JSON.stringify(saved.json));
  assert.equal(saved.requests.length, 1);
  const [req] = saved.requests;
  assert.equal(req.url, base + "/assets");
  assert.equal(req.method, "POST");
  assert.equal(req.headers.authorization, "Bearer fixture-session");
  assert.equal(req.headers["x-matrix-confirm"], "yes");
  assert.equal(req.headers["x-matrix-workspace"], "w2");
  assert.deepEqual(req.body, body);
});

test("matrix publish defaults to draft and does not retry a failed submission", t => {
  const { run } = fixture(t);
  const execute = ["publish", "execute", "--id", task, "--yes"];
  const draft = run(execute);
  assert.equal(draft.code, 0, JSON.stringify(draft.json));
  assert.equal(draft.requests[0].body.mode, "draft");
  assert.ok(!draft.requests[0].body.confirm_publish);
  const publish = run([...execute, "--mode", "publish", "--confirm-publish"], { error_code: "unavailable" }, 503);
  assert.notEqual(publish.code, 0);
  assert.equal(publish.json.error_code, "unavailable");
  assert.equal(publish.requests.length, 1);
  assert.equal(publish.requests[0].url, base + "/tasks/" + task + "/execute");
  assert.equal(publish.requests[0].body.mode, "publish");
  assert.equal(publish.requests[0].body.confirm_publish, true);
  const noSession = run(execute, { ok: false, status: "no_session", message: "请登录" });
  assert.notEqual(noSession.code, 0);
  assert.equal(noSession.requests.length, 1);
  const denied = run(["team", "list"], { error_code: "forbidden", message: "无权限" }, 403);
  assert.notEqual(denied.code, 0);
  assert.equal(denied.json.error_code, "forbidden");
});

test("matrix publish check requests exactly one read-only verification and never submits a receipt", t => {
  const { run, reject } = fixture(t);
  const cmd = ["publish", "check", "--id", task, "--workspace", "w2", "--proxy-override", "direct"];
  reject(cmd, "confirmation_required");
  reject([...cmd, "--yes", "--mode", "publish"]);
  reject([...cmd, "--yes", "--params", '{"confirm_publish":true}']);
  reject(["publish", "check", "--id", task, "--proxy-override", "any", "--yes"]);
  const dry = run([...cmd, "--dry-run"]);
  assert.equal(dry.requests.length, 0);
  assert.deepEqual(dry.json.required_flags, ["--yes"]);
  for (const status of ["matched", "not_found", "unknown"]) {
    const reply = { ok: true, status };
    const checked = run([...cmd, "--yes"], reply);
    assert.equal(checked.code, 0);
    assert.deepEqual(checked.json, reply);
    assert.equal(checked.requests.length, 1);
    const [req] = checked.requests;
    assert.equal(req.method, "POST");
    assert.equal(req.url, base + "/tasks/" + task + "/check");
    assert.equal(req.headers["x-matrix-workspace"], "w2");
    assert.equal(req.headers["x-matrix-confirm"], "yes");
    assert.deepEqual(req.body, { proxy_override: "direct" });
  }
  const other = run([...cmd, "--yes"], { ok: true, status: "published" });
  assert.equal(other.json.error_code, "invalid_response");
  assert.equal(other.requests.length, 1);
});

test("matrix preserves article covers and ordered gallery images, rejects unsupported counts and mismatched primary", t => {
  const { run, reject } = fixture(t);
  const urls = Array.from({ length: 9 }, (_, n) => "/agent-studio/api/matrix/assets/img" + n + "/file");
  const post = { account_id: task, title: "图文", publish_type: "image", media_url: urls[0], media_urls: urls };
  const article = { account_id: task, title: "文章", publish_type: "article", caption: "正文", cover_url: urls[1] };
  const args = items => ["publish", "preflight", "--params", JSON.stringify({ items }), "--yes"];
  const result = run(args([post, article]));
  assert.equal(result.code, 0);
  assert.deepEqual(result.requests[0].body.items, [post, article]);
  reject(args([{ ...post, media_urls: [...urls, urls[0]] }]));
  reject(args([{ ...post, media_url: urls[3] }]));
  reject(args([{ ...post, media_urls: [null] }]));
});

test("formal execution requires an explicit published result even after HTTP success", t => {
  const { run } = fixture(t);
  const cmd = ["publish", "execute", "--id", task, "--mode", "publish", "--yes", "--confirm-publish"];
  for (const status of ["draft", "preview", "publish_unconfirmed", "matched"]) {
    const result = run(cmd, { ok: true, status });
    assert.notEqual(result.code, 0);
    assert.equal(result.json.error_code, "publish_unconfirmed");
    assert.equal(result.requests.length, 1);
  }
  assert.equal(run(cmd, { ok: true, status: "published" }).code, 0);
});

test("matrix exports CSV byte-for-byte and refuses to overwrite existing files", t => {
  const { home, run } = fixture(t);
  const file = join(home, "账号.csv");
  const args = ["accounts", "export", "--output", file];
  const csv = "\uFEFF昵称,粉丝\r\n测试,10\r\n";
  const saved = run(args, csv);
  assert.equal(saved.code, 0, JSON.stringify(saved.json));
  assert.equal(saved.requests[0].url, base + "/accounts/export.csv");
  assert.equal(readFileSync(file, "utf8"), csv);
  const blocked = run(args, "overwritten");
  assert.notEqual(blocked.code, 0);
  assert.equal(readFileSync(file, "utf8"), csv);
});

// In the platform repository, keep every shared business endpoint reachable in the CLI.
const studioRoutes = new URL("../../../server/Studio/StudioRoutes.cs", import.meta.url);
test("matrix help and the shared ASP.NET routes have the same operations", { skip: !existsSync(studioRoutes) }, t => {
  const { run } = fixture(t, false);
  const { commands } = run(["help"]).json;
  const catalog = new Set(commands.map(op => op.method + " " + op.route.replace(/:\w+/g, "{}")));
  const source = readFileSync(studioRoutes, "utf8").split("private static void MapMatrixOperations(")[1];
  const expected = new Set();
  for (const match of source.matchAll(/matrixGroup\.Map(Methods|Post|Delete|Put|Patch|Get)\("([^"]+)",\s*([^,\n]+)/g)) {
    const [, type, route, methods] = match;
    const verb = type !== "Methods" ? type.toUpperCase() : methods === "reads" ? "GET" : methods.match(/"([A-Z]+)"/)[1];
    expected.add(verb + " " + route.replace(/\{\w+\}/g, "{}"));
  }
  assert.ok(expected.size > 0);
  assert.deepEqual(catalog, expected);
});
