#!/usr/bin/env node
/*
 * 강의·문제 콘텐츠(content/, git 제외)를 ESM 모듈 하나로 묶어 R2 에 올린다.
 *   node scripts/content.mjs                 # 묶기만 → content/dist/content.js (타입 검사 포함)
 *   node scripts/content.mjs --local         # 묶고 로컬 R2(wrangler dev)에 올리기
 *   node scripts/content.mjs --remote        # 묶고 운영 R2 에 올리기 (+ 원본 TS 백업 content-src.tar.gz)
 *   node scripts/content.mjs --pull-src      # 운영 R2 의 원본 백업을 content/ 로 복원 (새 컴퓨터에서)
 * 앱은 Worker /api/content(입장 비밀번호 필요)로 받아 실행한다(web/src/content.ts).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const site = JSON.parse(readFileSync(`${root}site.config.json`, "utf8"));
const dir = `${root}content/`;
const args = new Set(process.argv.slice(2));
const r2 = (...a) => execFileSync("npx", ["wrangler", "r2", "object", ...a], { cwd: `${root}worker`, stdio: "inherit" });
const SRC_KEY = `${site.contentBucket}/${site.id}/content-src.tar.gz`;

if (args.has("--pull-src")) {
  mkdirSync(dir, { recursive: true });
  r2("get", SRC_KEY, "--file", `${root}.content-src.tar.gz`, "--remote");
  execFileSync("tar", ["-xzf", `${root}.content-src.tar.gz`, "-C", root], { stdio: "inherit" });
  console.log("✓ content/ 복원");
  process.exit(0);
}
if (!existsSync(`${dir}units`)) {
  console.error("content/units 가 없습니다. 강의·문제 콘텐츠는 git 에 없습니다: node scripts/content.mjs --pull-src 로 R2 백업에서 복원하거나 새로 작성하세요.");
  process.exit(1);
}

const units = readdirSync(`${dir}units`).filter((f) => /^\d+-.*\.ts$/.test(f)).sort();
const opt = (f) => existsSync(`${dir}${f}.ts`);
const entry = [
  "// scripts/content.mjs 가 만든 파일 (git 제외)",
  ...units.map((f, i) => `import u${i} from "./units/${f.replace(/\.ts$/, "")}";`),
  opt("extraMc") ? 'import { EXTRA_MC } from "./extraMc";' : "const EXTRA_MC = {};",
  opt("labs") ? 'import { LABS } from "./labs";' : "const LABS = [];",
  opt("follow") ? 'import { FOLLOWS } from "./follow";' : "const FOLLOWS = [];",
  opt("gens") ? 'import { GEN_TOPICS } from "./gens";' : "const GEN_TOPICS = [];",
  opt("meta") ? 'import { META } from "./meta";' : "const META = {};",
  `export default { units: [${units.map((_, i) => `u${i}`).join(", ")}], extraMc: EXTRA_MC, labs: LABS, follows: FOLLOWS, gens: GEN_TOPICS, ...META };`,
  "",
].join("\n");
writeFileSync(`${dir}index.ts`, entry);

// 타입 검사 (web 의 타입을 그대로 씀)
const tsc = `${root}web/node_modules/.bin/tsc`;
execFileSync(tsc, ["--noEmit", "-p", `${root}scripts/content.tsconfig.json`], { stdio: "inherit" });

mkdirSync(`${dir}dist`, { recursive: true });
const out = `${dir}dist/content.js`;
execFileSync(`${root}web/node_modules/.bin/rolldown`, [`${dir}index.ts`, "--format", "esm", "--minify", "--file", out], { stdio: ["ignore", "ignore", "inherit"] });
console.log(`✓ ${out} (${Math.round(statSync(out).size / 1024)} KB, 강의 ${units.length}개)`);

const where = args.has("--remote") ? "--remote" : args.has("--local") ? "--local" : null;
if (where) {
  const key = `${site.contentBucket}/${site.id}/content.js`;
  r2("put", key, "--file", out, "--content-type", "text/javascript; charset=utf-8", where);
  console.log(`✓ R2 ${where.slice(2)}: ${key}`);
  if (where === "--remote") {
    // 원본 TS 백업 (콘텐츠의 유일한 원본이 이 컴퓨터에만 있지 않게)
    execFileSync("tar", ["--exclude", "content/dist", "-czf", `${root}.content-src.tar.gz`, "-C", root, "content"], { stdio: "inherit" });
    r2("put", SRC_KEY, "--file", `${root}.content-src.tar.gz`, "--content-type", "application/gzip", "--remote");
    console.log(`✓ R2 원본 백업: ${SRC_KEY}`);
  }
}
