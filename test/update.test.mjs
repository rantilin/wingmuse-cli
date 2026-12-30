import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(__dirname, "..", "bin", "wingmuse.mjs");

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function runCli(args, entry = CLI, env = process.env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [entry, ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d.toString("utf8"); });
    child.stderr.on("data", (d) => { stderr += d.toString("utf8"); });
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

function startMockServer(tamperKey = "", version = "9.9.9", realEntry = false) {
  const files = {
    "orchestrate.mjs": Buffer.from("// orchestrate 9.9.9\n"),
    "singing.mjs": Buffer.from("// singing 9.9.9\n"),
    "matrix.mjs": Buffer.from("// matrix 9.9.9\n"),
    "speech.mjs": Buffer.from("// speech 9.9.9\n"),
    "wingmuse.mjs": Buffer.from("// wingmuse 9.9.9\n"),
    "skill.md": Buffer.from("# Skill 9.9.9\n"),
    "commands.md": Buffer.from("# Commands 9.9.9\n"),
  };
  if (realEntry) files["wingmuse.mjs"] = fs.readFileSync(CLI);
  const requests = [];
  const metaFiles = {};
  for (const [name, buf] of Object.entries(files)) {
    const hash = sha256(buf);
    metaFiles[name] = {
      size: buf.length,
      sha256: hash,
      url: `/agent-studio/api/cli/downloads/${name}`,
      sha256_url: `/agent-studio/api/cli/downloads/sha256/${hash}/${name}`,
    };
  }
  const server = http.createServer((req, res) => {
    const url = req.url || "/";
    if (url === "/agent-studio/api/cli/downloads/meta") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          version,
          signature: { signed: false, mode: "sha256_verified" },
          files: metaFiles,
        }),
      );
      return;
    }
    const m = url.match(/^\/agent-studio\/api\/cli\/downloads\/sha256\/([a-f0-9]{64})\/([^/]+)$/);
    if (m && files[m[2]]) {
      const name = m[2];
      requests.push(name);
      const payload = name === tamperKey ? Buffer.from("// tampered payload\n") : files[name];
      res.writeHead(200, { "Content-Type": "application/octet-stream" });
      res.end(payload);
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        server,
        site: `http://127.0.0.1:${addr.port}`,
        files, requests,
        close: () => {
          server.closeAllConnections?.();
          server.close();
        },
      });
    });
  });
}

test("update --check is read-only and reports signing status", async () => {
  const mock = await startMockServer();
  try {
    const res = await runCli(["update", "--check", "--site", mock.site]);
    assert.equal(res.status, 0, res.stderr || res.stdout);
    const json = JSON.parse(res.stdout);
    assert.equal(json.update_available, true);
    assert.equal(json.updated, false);
    assert.equal(json.latest_version, "9.9.9");
    assert.equal(json.signed, false);
    assert.equal(json.signing_status, "sha256_verified");
  } finally {
    mock.close();
  }
});

test("update rejects tampered file without overwriting existing install", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wm-upd-tamper-"));
  const sentinelPath = path.join(tmpDir, "bin", "wingmuse.mjs");
  fs.mkdirSync(path.dirname(sentinelPath), { recursive: true });
  fs.writeFileSync(sentinelPath, "// original intact\n");
  const mock = await startMockServer("commands.md");
  try {
    const res = await runCli(["update", "--site", mock.site, "--target-dir", tmpDir]);
    assert.notEqual(res.status, 0);
    const json = JSON.parse(res.stdout);
    assert.equal(json.error_code, "integrity_check_failed");
    assert.equal(fs.readFileSync(sentinelPath, "utf8"), "// original intact\n");
  } finally {
    mock.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("update applies all SHA-256 verified files cleanly", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wm-upd-ok-"));
  const mock = await startMockServer();
  try {
    const res = await runCli(["update", "--site", mock.site, "--target-dir", tmpDir]);
    assert.equal(res.status, 0, res.stderr || res.stdout);
    const json = JSON.parse(res.stdout);
    assert.equal(json.updated, true);
    assert.equal(json.sha256_verified, true);
    assert.equal(json.signing_status, "sha256_verified");
    assert.deepEqual(mock.requests, ["wingmuse.mjs", "skill.md", "commands.md"]);
    assert.equal(fs.readFileSync(path.join(tmpDir, "bin", "wingmuse.mjs"), "utf8"), mock.files["wingmuse.mjs"].toString("utf8"));
    assert.equal(fs.readFileSync(path.join(tmpDir, "skills", "wingmuse-cli", "SKILL.md"), "utf8"), mock.files["skill.md"].toString("utf8"));
  } finally {
    mock.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

const { version } = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json")));

function isolatedHome(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "wm-one-step-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const env = { ...process.env, HOME: home, USERPROFILE: home, LOCALAPPDATA: home, WINGMUSE_SITE: "http://127.0.0.1:1" };
  const root = path.join(home, ".wingmuse", "cli-runtime");
  const entry = path.join(root, "bin", "wingmuse.mjs");
  fs.mkdirSync(path.dirname(entry), { recursive: true });
  const session = path.join(home, ".wingmuse", "session.json");
  fs.writeFileSync(session, '{"session_token":"fixture-only"}');
  return { env, root, entry, session };
}

async function assertComplete(entry, env) {
  const run = async (...args) => {
    const res = await runCli(args, entry, env);
    assert.equal(res.status, 0, res.stderr || res.stdout);
    return JSON.parse(res.stdout);
  };
  const caps = await run("capabilities");
  assert.equal(caps.version, version);
  assert.equal(caps.matrix.installed, true);
  const help = await run("matrix", "help");
  assert.equal(Object.keys(help.sections).length, 8);
  assert.ok(help.commands.length >= 187);
  const preview = await run("matrix", "publish", "execute", "--id", "demo", "--mode", "publish", "--dry-run");
  assert.ok(preview.required_flags.includes("--confirm-publish"));
  const plan = await run("flow", "plan", "--type", "digital-human", "--prompt", "测试口播");
  assert.equal(plan.steps.at(-1).id, "present");
}

test("the shipped entry and self install work offline without any sibling modules", async t => {
  const { env, entry, session } = isolatedHome(t);
  const single = path.join(env.HOME, "wingmuse.mjs");
  fs.copyFileSync(CLI, single);
  const install = await runCli(["self", "install"], single, env);
  assert.equal(install.status, 0, install.stderr || install.stdout);
  assert.deepEqual(fs.readFileSync(entry), fs.readFileSync(CLI));
  await assertComplete(entry, env);
  assert.equal(fs.readFileSync(session, "utf8"), '{"session_token":"fixture-only"}');
});

test("an invalid entry hash leaves all existing files untouched", async t => {
  const { root, entry, env } = isolatedHome(t);
  fs.writeFileSync(entry, "// previous version");
  const mock = await startMockServer("wingmuse.mjs");
  t.after(mock.close);
  const result = await runCli(["update", "--site", mock.site, "--target-dir", root], CLI, env);
  assert.equal(JSON.parse(result.stdout).error_code, "integrity_check_failed");
  assert.equal(fs.readFileSync(entry, "utf8"), "// previous version");
  assert.equal(fs.existsSync(path.join(root, "skills")), false);
});

test("flat installation updates in place and never writes to the parent bin directory", async t => {
  const { root, env } = isolatedHome(t);
  const entry = path.join(root, "wingmuse.mjs");
  fs.copyFileSync(CLI, entry);
  fs.writeFileSync(path.join(root, "wingmuse.ps1"), "");
  const mock = await startMockServer();
  t.after(mock.close);
  const result = await runCli(["update", "--site", mock.site], entry, env);
  assert.equal(result.status, 0, result.stdout);
  assert.deepEqual(fs.readFileSync(entry), mock.files["wingmuse.mjs"]);
  assert.equal(fs.existsSync(path.join(root, "..", "bin")), false);
});

// In a full Git checkout run the actual old binary, including its hard-coded
// download list. The standalone regression above also runs in source archives.
for (const [from, rev] of [["0.5.1", "7af58d139b86bb770c6f8ce6d519b49e5a6c852e"], ["0.6.0", "144aca5c6eef50829caab4a082d110de2a7702f1"]]) {
  test("one native update from " + from + " is immediately usable without a repair", async t => {
    const old = spawnSync("git", ["show", rev + ":packages/wingmuse-cli/bin/wingmuse.mjs"], { cwd: __dirname });
    if (old.status !== 0) return t.skip("Historical platform commit not in this checkout");
    const { env, entry, session } = isolatedHome(t);
    fs.writeFileSync(entry, old.stdout);
    const mock = await startMockServer("", version, true);
    t.after(mock.close);
    const upgraded = await runCli(["update", "--site", mock.site], entry, env);
    assert.equal(upgraded.status, 0, upgraded.stdout);
    assert.equal(JSON.parse(upgraded.stdout).sha256_verified, true);
    assert.equal(mock.requests.includes("matrix.mjs"), from !== "0.5.1");
    await assertComplete(entry, env);
    const check = await runCli(["update", "--check", "--site", mock.site], entry, env);
    assert.equal(JSON.parse(check.stdout).update_available, false);
    assert.equal(fs.readFileSync(session, "utf8"), '{"session_token":"fixture-only"}');
  });
}
