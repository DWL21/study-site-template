#!/usr/bin/env node
/*
 * 실습 코드 실행기 (Docker 가 있는 서버에서 돈다). 의존성 없음(Node 18+).
 *
 *   Worker ─HTTPS─▶ Cloudflare Tunnel(<id>-runner.<zone>) ─▶ 127.0.0.1:8087 ─▶ docker run <id>-c-runner
 *
 * - Authorization: Bearer <RUNNER_SECRET> 가 맞는 요청만 받는다.
 * - 실행마다 일회용 컨테이너: 네트워크 없음, 메모리 256MB, 프로세스 64개, CPU 1개, 읽기 전용 루트, 권한 없는 uid,
 *   모든 capability 제거. fork·pipe·signal·pthread·mmap 은 그 안에서 진짜로 돈다.
 * - 동시 2개, 대기 8개. 넘치면 429.
 *
 * POST /run   {"files": {"main.c" 또는 "main.sh": "...", "input.txt": "..."}, "cases": [{"stdin": "", "args": []}], "timeout": 3}
 *          →  {"compile": {"ok": true, "output": ""}, "cases": [{"stdout","stderr","exit","signal","ms","timeout","files"}]}
 * GET  /health
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile, readFile, rm, chmod, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const PORT = Number(process.env.PORT || 8087);
const SECRET = process.env.RUNNER_SECRET || "";
const IMAGE = process.env.RUNNER_IMAGE || "study-c-runner";
const MAX_RUNNING = Number(process.env.RUNNER_MAX_RUNNING || 2);
const MAX_WAITING = Number(process.env.RUNNER_MAX_WAITING || 8);
const MAX_CASES = 10;
// docker 데몬이 볼 수 있는 호스트 경로여야 한다 (systemd PrivateTmp 의 /tmp 는 안 됨)
const WORK_ROOT = process.env.RUNNER_WORK_ROOT || "/var/lib/study-runner";
const MAX_BYTES = 256 * 1024;

if (!SECRET) { console.error("RUNNER_SECRET 가 비어 있습니다"); process.exit(1); }

const digest = (s) => createHash("sha256").update(s).digest();
const authorized = (req) => {
  const h = req.headers.authorization || "";
  const key = h.startsWith("Bearer ") ? h.slice(7) : "";
  return key.length > 0 && timingSafeEqual(digest(key), digest(SECRET));
};

let running = 0;
const waiting = [];
const acquire = () => new Promise((resolve, reject) => {
  if (running < MAX_RUNNING) { running++; return resolve(); }
  if (waiting.length >= MAX_WAITING) return reject(Object.assign(new Error("busy"), { status: 429 }));
  waiting.push(resolve);
});
const release = () => { const next = waiting.shift(); if (next) next(); else running--; };

const safeName = (n) => /^[A-Za-z0-9_.-]{1,40}$/.test(n) && !n.startsWith(".");

function docker(args, killAfterMs) {
  return new Promise((resolve) => {
    const p = spawn("docker", args, { stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => { if (err.length < 4000) err += d; });
    p.stdout.resume();
    const t = setTimeout(() => { p.kill("SIGKILL"); }, killAfterMs);
    p.on("close", (code) => { clearTimeout(t); resolve({ code, err }); });
  });
}

const read = async (f, fallback = "") => (existsSync(f) ? (await readFile(f, "utf8")) : fallback);

async function run(job) {
  const dir = await mkdtemp(join(WORK_ROOT, "job-"));
  const name = "study-run-" + randomBytes(6).toString("hex");
  try {
    await mkdir(join(dir, "src"));
    await mkdir(join(dir, "cases"));
    for (const [n, content] of Object.entries(job.files)) await writeFile(join(dir, "src", n), content);
    for (let i = 0; i < job.cases.length; i++) {
      const c = job.cases[i];
      const cd = join(dir, "cases", String(i).padStart(2, "0"));
      await mkdir(cd);
      await writeFile(join(cd, "stdin"), String(c.stdin ?? ""));
      await writeFile(join(cd, "args"), (c.args || []).map(String).join("\n"));
      await chmod(cd, 0o777);
    }
    await chmod(join(dir, "cases"), 0o777);
    await chmod(join(dir, "src"), 0o755);
    await chmod(dir, 0o777);
    const timeout = Math.min(Math.max(Number(job.timeout) || 3, 1), 10);
    const wall = 15_000 + timeout * 1000 * job.cases.length;
    const r = await docker([
      "run", "--rm", "--name", name,
      "--network", "none",
      "--memory", "256m", "--memory-swap", "256m",
      "--pids-limit", "64", "--cpus", "1",
      "--read-only", "--tmpfs", "/tmp:rw,exec,nosuid,size=32m",
      "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
      "--ulimit", "fsize=4194304:4194304",
      "-e", `RUN_TIMEOUT=${timeout}`,
      "-v", `${dir}:/work`,
      IMAGE,
    ], wall);
    if (r.code !== 0 && !existsSync(join(dir, "compile.code"))) {
      await docker(["kill", name], 5000);
      throw Object.assign(new Error("runner failed: " + r.err.slice(0, 300)), { status: 500 });
    }
    const compileOk = (await read(join(dir, "compile.code"), "1")).trim() === "0";
    const compile = { ok: compileOk, output: (await read(join(dir, "compile.txt"))).slice(0, 20000) };
    const cases = [];
    if (compileOk) {
      const names = (await readdir(join(dir, "cases"))).sort();
      for (const n of names) {
        const cd = join(dir, "cases", n);
        const code = Number((await read(join(cd, "code"), "-1")).trim());
        cases.push({
          stdout: await read(join(cd, "out")),
          stderr: await read(join(cd, "err")),
          exit: code >= 128 ? null : code,
          signal: code > 128 ? code - 128 : null,
          ms: Number((await read(join(cd, "ms"), "0")).trim()),
          timeout: existsSync(join(cd, "timeout")),
          files: (await read(join(cd, "files"))).split("\n").filter(Boolean),
        });
      }
    }
    return { compile, cases };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true, running, waiting: waiting.length });
  if (!authorized(req)) return send(res, 401, { error: "unauthorized" });
  if (req.method !== "POST" || req.url !== "/run") return send(res, 404, { error: "not found" });
  let size = 0;
  const chunks = [];
  for await (const ch of req) {
    size += ch.length;
    if (size > MAX_BYTES) return send(res, 413, { error: "too large" });
    chunks.push(ch);
  }
  let job;
  try { job = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return send(res, 400, { error: "bad json" }); }
  const files = job && typeof job.files === "object" ? job.files : null;
  if (!files || (typeof files["main.c"] !== "string" && typeof files["main.sh"] !== "string") || Object.keys(files).length > 8 || !Object.keys(files).every(safeName))
    return send(res, 400, { error: "files.main.c or files.main.sh required" });
  const cases = Array.isArray(job.cases) && job.cases.length ? job.cases.slice(0, MAX_CASES) : [{ stdin: "", args: [] }];
  try {
    await acquire();
  } catch (e) {
    return send(res, e.status || 500, { error: e.message });
  }
  const started = Date.now();
  try {
    const out = await run({ files, cases, timeout: job.timeout });
    send(res, 200, { ...out, totalMs: Date.now() - started });
  } catch (e) {
    send(res, e.status || 500, { error: e.message });
  } finally {
    release();
  }
}).listen(PORT, "127.0.0.1", () => console.log(`study runner :${PORT}`));
