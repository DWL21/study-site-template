/* 따라하기 코드가 실행기에서 기대 출력대로 도는지 검증.
 *   RUNNER=https://ssp-runner.simplyimg.com/run RUNNER_SECRET=$(cat .runner-secret) npx --yes tsx scripts/verify-follow.mts */
import { FOLLOWS } from "../content/follow";
import { followCode } from "../web/src/data/followTypes";
import { judge, type RunResult } from "../web/src/labGrade";

const url = process.env.RUNNER || "http://127.0.0.1:8087/run";
const secret = process.env.RUNNER_SECRET || "local";
let bad = 0;
for (const f of FOLLOWS) {
  const files: Record<string, string> = {};
  for (const x of f.files || []) files[x.name] = x.content;
  files[f.lang === "sh" ? "main.sh" : "main.c"] = followCode(f);
  const body = { files, cases: f.tests.map((t) => ({ stdin: t.stdin ?? "", args: t.args ?? [] })), timeout: 3 };
  const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const r = (await res.json()) as RunResult;
  if (!r.compile.ok) { bad++; console.log(`✗ ${f.id} 컴파일 실패\n${r.compile.output}`); continue; }
  const v = f.tests.map((t, i) => judge(t, r.cases[i]));
  const ok = v.every((x) => x.ok);
  if (!ok) bad++;
  // 빈칸 토큰이 실제로 그 단계 코드에 있는지
  for (const s of f.steps) for (const b of s.blanks || []) if (!s.code.includes(b)) { bad++; console.log(`✗ ${f.id} blank 없음: ${b}`); }
  // 코드에 비ASCII 금지
  if (/[^\x00-\x7f]/.test(followCode(f))) { bad++; console.log(`✗ ${f.id} 비ASCII 문자`); }
  console.log(`${ok ? "✓" : "✗"} ${f.id}${r.compile.output ? "  (경고)\n" + r.compile.output : ""}${ok ? "" : "  " + v.map((x) => x.reason).join(", ") + " stdout=" + JSON.stringify(r.cases[0]?.stdout) + " stderr=" + JSON.stringify(r.cases[0]?.stderr)}`);
}
process.exit(bad ? 1 : 0);
