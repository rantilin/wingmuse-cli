import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.resolve(__dirname, "..", "bin", "wingmuse.mjs");

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function runCli(args, entry = CLI) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [entry, ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d.toString("utf8"); });
    child.stderr.on("data", (d) => { stderr += d.toString("utf8"); });
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

function startMockServer(tamperKey = "", version = "9.9.9") {
  const files = {
    "orchestrate.mjs": Buffer.from("// orchestrate 9.9.9\n"),
    "singing.mjs": Buffer.from("// singing 9.9.9\n"),
    "matrix.mjs": Buffer.from("// matrix 9.9.9\n"),
    "speech.mjs": Buffer.from("// speech 9.9.9\n"),
    "wingmuse.mjs": Buffer.from("// wingmuse 9.9.9\n"),
    "skill.md": Buffer.from("# Skill 9.9.9\n"),
    "commands.md": Buffer.from("# Commands 9.9.9\n"),
  };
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
        files,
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
  const mock = await startMockServer("matrix.mjs");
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
    assert.deepEqual(fs.readFileSync(path.join(tmpDir, "bin", "matrix.mjs")), mock.files["matrix.mjs"]);
    assert.equal(fs.readFileSync(path.join(tmpDir, "bin", "wingmuse.mjs"), "utf8"), mock.files["wingmuse.mjs"].toString("utf8"));
    assert.equal(fs.readFileSync(path.join(tmpDir, "skills", "wingmuse-cli", "SKILL.md"), "utf8"), mock.files["skill.md"].toString("utf8"));
  } finally {
    mock.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("a legacy upgrade that omitted the matrix runtime can repair the same version", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "wm-upd-repair-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const entry = path.join(root, "bin", "wingmuse.mjs");
  fs.mkdirSync(path.dirname(entry));
  fs.copyFileSync(CLI, entry);
  const { version } = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json")));
  const mock = await startMockServer("", version);
  t.after(mock.close);
  const result = await runCli(["matrix", "help"], entry);
  assert.equal(JSON.parse(result.stdout).error_code, "update_required");
  const apply = await runCli(["update", "--site", mock.site], entry);
  assert.equal(apply.status, 0, apply.stderr || apply.stdout);
  assert.deepEqual(fs.readFileSync(path.join(root, "bin", "matrix.mjs")), mock.files["matrix.mjs"]);
});
