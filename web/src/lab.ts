import { apiBase, authHeader } from "./sync";
import type { Lab } from "./data/labTypes";
import { judge, runRequest, type RunResult, type Verdict } from "./labGrade";
import { getState, update } from "./progress";
import { LS } from "./site";

/** 실행기 호출 (Worker /api/run → pahidc docker) */
export async function runOnServer(body: unknown, signal?: AbortSignal): Promise<RunResult> {
  const res = await fetch(`${apiBase}/run`, {
    method: "POST",
    signal,
    headers: { ...authHeader(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 429) throw new Error("실행기가 바빠요. 잠시 후 다시 실행해 주세요.");
  if (res.status === 503) throw new Error("실행기가 아직 연결되지 않았어요 (RUNNER_SECRET 미설정).");
  if (!res.ok) throw new Error(`실행 실패 (${res.status})`);
  return res.json();
}

/** 실습 파일 내용: 저장된 코드(이 기기 → 동기화된 기록) 또는 시작 코드 */
const LSKEY = (id: string) => `${LS}lab.${id}`;
export function loadCode(lab: Lab): string {
  try {
    const local = localStorage.getItem(LSKEY(lab.id));
    if (local !== null) return local;
  } catch { /* noop */ }
  return getState().labs[lab.id]?.code ?? starter(lab);
}
/** 학생이 고치는 파일 이름 */
export const mainName = (lab: Lab) => (lab.lang === "sh" ? "main.sh" : "main.c");
export const starter = (lab: Lab) => lab.files.find((f) => f.name === mainName(lab))!.content;
export function saveLocal(lab: Lab, code: string) {
  try { localStorage.setItem(LSKEY(lab.id), code); } catch { /* noop */ }
}
/** 동기화용 기록에 코드 반영 (자주 부르지 않도록 호출 쪽에서 debounce) */
export function saveSynced(lab: Lab, code: string) {
  update((s) => {
    const r = s.labs[lab.id] || { passed: false, best: 0, total: lab.tests.length, tries: 0, at: 0 };
    s.labs[lab.id] = { ...r, code };
  });
}

export function filesFor(lab: Lab, code: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const f of lab.files) files[f.name] = f.content;
  files[mainName(lab)] = code;
  return files;
}

/** 테스트 채점 → 기록 */
export async function submit(lab: Lab, code: string, signal?: AbortSignal): Promise<{ result: RunResult; verdicts: Verdict[] }> {
  const result = await runOnServer(runRequest(lab, filesFor(lab, code), lab.tests), signal);
  const verdicts = result.compile.ok ? lab.tests.map((t, i) => (result.cases[i] ? judge(t, result.cases[i]) : { ok: false, reason: "실행 안 됨" })) : lab.tests.map(() => ({ ok: false, reason: "컴파일 실패" }));
  const pass = verdicts.filter((v) => v.ok).length;
  update((s) => {
    const r = s.labs[lab.id] || { passed: false, best: 0, total: lab.tests.length, tries: 0, at: 0 };
    const passed = pass === lab.tests.length;
    const first = passed && !r.passed;
    s.labs[lab.id] = { ...r, code, passed: r.passed || passed, best: Math.max(r.best, pass), total: lab.tests.length, tries: r.tries + 1, at: Date.now() };
    if (first) {
      s.xp += 20;
      const d = new Date();
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      s.days[k] = (s.days[k] || 0) + 20;
    }
  });
  return { result, verdicts };
}
