#!/usr/bin/env node
/*
 * site.config.json → worker/wrangler.toml, worker/schema.sql 생성.
 * 사이트 설정(id·도메인·프로젝트 이름·D1)을 바꾼 뒤 한 번 돌린다:  node scripts/configure.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("..", import.meta.url);
const site = JSON.parse(readFileSync(new URL("site.config.json", root), "utf8"));
const need = ["id", "domain", "zone", "pagesProject", "workerName", "d1", "codexProxyUrl", "contentBucket"];
for (const k of need) if (!site[k]) { console.error(`site.config.json 에 ${k} 가 없습니다`); process.exit(1); }
if (!/^[a-z][a-z0-9]*$/.test(site.id)) { console.error("id 는 영문 소문자·숫자만 (테이블 접두어로 씀)"); process.exit(1); }

writeFileSync(new URL("worker/wrangler.toml", root), `# scripts/configure.mjs 가 site.config.json 으로 만든 파일. 직접 고치지 말고 설정을 바꾼 뒤 다시 생성.
name = "${site.workerName}"
main = "src/index.ts"
compatibility_date = "2025-06-01"
# 브라우저가 꼬리 질문·채점을 취소하면 request.signal 이 끊겨 프록시 요청도 끊는다
compatibility_flags = ["enable_request_signal"]
# 프론트(정적)는 Pages 커스텀 도메인 ${site.domain}, API 경로만 Worker 라우트
routes = [
  { pattern = "${site.domain}/api/*", zone_name = "${site.zone}" }
]
workers_dev = true

[vars]
ALLOWED_ORIGINS = "https://${site.domain},https://${site.pagesProject}.pages.dev"
# Codex 프록시 (DWL21/oracle 의 proxy/, Cloudflare Tunnel)
CODEX_PROXY_URL = "${site.codexProxyUrl}"
# 실습 코드 실행기 (runner/, 서버의 docker, Cloudflare Tunnel)
RUNNER_URL = "${site.runnerUrl || ""}"

[[d1_databases]]
binding = "DB"
database_name = "${site.d1.name}"
database_id = "${site.d1.id}"

# 강의·문제(콘텐츠)는 git 이 아니라 R2 에: <bucket>/${site.id}/content.js (scripts/content.mjs 가 올림)
[[r2_buckets]]
binding = "CONTENT"
bucket_name = "${site.contentBucket}"

# 비밀값: npx wrangler secret put SYNC_KEY / CODEX_PROXY_SECRET / RUNNER_SECRET
`);

const p = site.id;
writeFileSync(new URL("worker/schema.sql", root), `-- scripts/configure.mjs 가 만든 파일. D1 ${site.d1.name} 을 다른 앱과 함께 쓰므로 ${p}_ 접두어.
-- 학습 진도 한 덩어리(JSON). 혼자 쓰므로 행은 하나(id = 'me').
CREATE TABLE IF NOT EXISTS ${p}_progress (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 꼬리 질문 기록. ref = 문제("q:<id>") 또는 강의 슬라이드("lesson:<unit>:<n>")
CREATE TABLE IF NOT EXISTS ${p}_qa (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL,
  title TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  ms INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ${p}_qa_ref ON ${p}_qa(ref, created_at);

-- 서술형 GPT 채점 기록
CREATE TABLE IF NOT EXISTS ${p}_grades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  qid TEXT NOT NULL,
  answer TEXT NOT NULL,
  score INTEGER NOT NULL,
  feedback TEXT NOT NULL,
  ms INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ${p}_grades_qid ON ${p}_grades(qid, created_at);
`);

const pkgUrl = new URL("worker/package.json", root);
const pkg = JSON.parse(readFileSync(pkgUrl, "utf8"));
pkg.name = site.workerName;
writeFileSync(pkgUrl, JSON.stringify(pkg, null, 2) + "\n");

console.log(`✓ worker/wrangler.toml, worker/schema.sql (${p}_*), worker/package.json 갱신`);
