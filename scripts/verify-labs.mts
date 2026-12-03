/* 모든 실습의 모범 풀이가 테스트를 통과하는지 실행기로 검증한다.
 *   RUNNER=http://127.0.0.1:8087/run RUNNER_SECRET=local npx --yes tsx scripts/verify-labs.mts */
import { LABS } from "../web/src/data/labs";
import { judge, runRequest, type RunResult } from "../web/src/labGrade";

const url = process.env.RUNNER || "http://127.0.0.1:8087/run";
const secret = process.env.RUNNER_SECRET || "local";
let bad = 0;
for (const lab of LABS) {
  const files: Record<string, string> = {};
  for (const f of lab.files) files[f.name] = f.content;
  for (const which of ["solution", "starter"] as const) {
    if (which === "solution") files[lab.lang === "sh" ? "main.sh" : "main.c"] = lab.solution;
    else files[lab.lang === "sh" ? "main.sh" : "main.c"] = lab.files[0].content;
    const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, body: JSON.stringify(runRequest(lab, files, lab.tests)) });
    const r = (await res.json()) as RunResult;
    if (!r.compile.ok) { console.log(`✗ ${lab.id} ${which}: 컴파일 실패\n${r.compile.output}`); if (which === "solution") bad++; continue; }
    const v = lab.tests.map((t, i) => judge(t, r.cases[i]));
    const pass = v.filter((x) => x.ok).length;
    if (which === "solution" && pass !== v.length) {
      bad++;
      console.log(`✗ ${lab.id} solution ${pass}/${v.length}`);
      v.forEach((x, i) => !x.ok && console.log(`   - ${lab.tests[i].name}: ${x.reason}\n     stdout=${JSON.stringify(r.cases[i].stdout)} stderr=${JSON.stringify(r.cases[i].stderr)}`));
    } else console.log(`${which === "solution" ? "✓" : " "} ${lab.id} ${which} ${pass}/${v.length}${r.compile.output ? "  (경고 있음)" : ""}`);
  }
}
process.exit(bad ? 1 : 0);
